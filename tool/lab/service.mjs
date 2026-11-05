import { runNotice } from "./domain/run-status.mjs";
import {
  isDirectional,
  isContinuous,
  requestedPlan,
  adjustmentOptions,
  tuningMemory,
  tuningFeedback,
  directionalProgress,
  recipeKey,
  tuningKey,
} from "./domain/directional-tuning.mjs";
import { learningProgress, matchesScope } from "./domain/learning-progress.mjs";
import { BOARD_SCENE_HASH } from "./board-scene.mjs";
import { randomUUID, randomInt } from "node:crypto";
import { hash, boardFamily } from "../../core/contracts/content-hash.mjs";
import {
  CRITERIA,
  FEATURE_SPECS,
  measureFeatures,
  validateRecipe,
  predictRule,
  constantRule,
  scoreRule,
  enumerateRecipes,
  targetDistance,
  validateRule,
  validatePolicy,
} from "../../core/contracts/placement-learning.mjs";
import {
  createExperiment,
  activeRun,
  makePlan,
  withinScope,
  requireApproval,
  approval,
  legacyExperiments,
  now,
} from "./domain/experiment.mjs";
import {
  TASK_SCHEMAS,
  TASK_INSTRUCTIONS,
  validateOutput,
  predictionScores,
} from "./llm/tasks.mjs";
const clone = (v) => structuredClone(v);
const TASK_CONTRACT_HASH = hash({ TASK_SCHEMAS, TASK_INSTRUCTIONS });
class LimitError extends Error {}
function usedRun(state, id) {
  const run = state.runs.find((r) => r.id === id);
  if (!run) throw Error("실행 회차를 찾을 수 없습니다.");
  return run;
}
function checkCurrent(state, run, epoch) {
  requireApproval(state, run);
  if (state.cancelEpoch !== epoch) throw Error("취소된 작업입니다.");
}
const numberScores = (values) =>
  Array.isArray(values) &&
  values.length === 4 &&
  values.every((v) => Number.isInteger(v) && v >= 0 && v <= 5);
export class LearningService {
  constructor({
    store,
    adapter,
    engine,
    renderBoard,
    connection,
    behaviorReview,
  }) {
    Object.assign(this, {
      store,
      adapter,
      engine,
      renderBoard,
      connection,
      behaviorReview,
    });
    this.workers = new Map();
    this.selectedId = null;
  }
  async init() {
    await this.store.init();
    await this.store.migrateLegacy(legacyExperiments);
    for (const s of await this.store.list()) {
      const run = activeRun(s);
      if (run && ["running", "awaiting_human"].includes(run.status)) {
        await this.store.update(s.id, undefined, null, (state) => {
          const r = activeRun(state);
          r.resumeStatus = r.status;
          r.status = "paused";
          state.status = "paused";
          state.cancelEpoch++;
          for (const job of state.jobs)
            if (job.status === "running") job.status = "interrupted";
        });
      }
    }
    this.selectedId = await this.store.selection();
    return this;
  }
  async state(id) {
    return this.store.read(id ?? this.selectedId);
  }
  async view(id = this.selectedId) {
    const list = await this.store.list();
    if (!id || !list.some((s) => s.id === id)) id = list.at(-1)?.id;
    if (!id)
      return {
        id: null,
        experiments: [],
        connection: this.connection.public(),
      };
    this.selectedId = id;
    const s = await this.state(id),
      r = activeRun(s),
      current = s.rounds.find((v) => v.id === r?.currentRoundId);
    const plan = r ? clone(r.plan) : null;
    if (current?.status === "awaiting_human" && plan && !isDirectional(plan))
      plan.targets = null;
    const publicRound =
      current?.status === "awaiting_human"
        ? {
            id: current.id,
            boardHash: current.boardHash,
            imageHash: current.imageHash,
            predictionId: current.predictionId,
            renderSpecVersion: "board-image/v1",
            grid: current.grid,
            imageData:
              "data:image/png;base64," +
              (await this.store.readImage(current.imageHash)).toString(
                "base64",
              ),
          }
        : null;
    const pending =
      r?.status === "awaiting_approval"
        ? {
            kind:
              r.plan.kind === "validation" ? "start_validation" : "start_run",
            subjectHash: r.plan.hash,
          }
        : null;
    return {
      id: s.id,
      revision: s.revision,
      name: s.name,
      question: s.question,
      status: s.status,
      config: s.config,
      comment: s.comment,
      commentUpdatedAt: s.commentUpdatedAt,
      connection: this.connection.public(),
      run: r
        ? {
            id: r.id,
            status: r.status,
            phase: r.plan.phase,
            kind: r.plan.kind,
            plan,
            pending,
            used: r.used,
            error: r.error ?? null,
            currentStep: r.currentStep ?? null,
            endReason: r.endReason ?? null,
            request: r.request ?? null,
            lastEvaluatedRoundId: r.lastEvaluatedRoundId ?? null,
            waitReason: r.waitReason ?? null,
            report: r.report ?? null,
            reportHash: r.report ? hash(r.report) : null,
          }
        : null,
      publicRound,
      activeSettings: r
        ? {
            kind: r.plan.kind,
            targets: requestedPlan(r).targets,
            scope: requestedPlan(r).scope,
            limits: r.plan.limits,
            rulePolicy: r.plan.rulePolicy,
            validationPolicy: r.plan.validationPolicy,
            ruleId: r.plan.baseRuleId ?? "",
          }
        : null,
      runNotice: runNotice(r),
      savedRound:
        isContinuous(r?.plan) &&
        r.status === "awaiting_request" &&
        r.lastEvaluatedRoundId
          ? await this.savedRound(s, r.lastEvaluatedRoundId)
          : null,
      directionalProgress: directionalProgress(s, requestedPlan(r)),
      tuningComparison:
        isDirectional(r?.plan) && current?.tuning
          ? await this.tuningComparison(s, current, requestedPlan(r))
          : null,
      experiments: list.map((v) => ({
        id: v.id,
        name: v.name,
        status: v.status,
        evaluated: v.rounds.filter((t) => t.evaluation).length,
      })),
      history: s.rounds
        .filter((v) => v.evaluation)
        .map((v) => ({
          id: v.id,
          runId: v.runId ?? null,
          role: v.role,
          scalePoints: v.scalePoints ?? 5,
          scores: v.evaluation.scores,
          note: v.evaluation.note ?? "",
          at: v.evaluation.evaluatedAt,
          targets:
            v.role === "validation" && r?.status !== "ended"
              ? null
              : (v.targets ?? null),
          prediction:
            v.role === "validation" && r?.status !== "ended"
              ? null
              : (v.predictionScores ?? null),
        })),
      rules: s.rules.map((v) => ({
        id: v.id,
        hash: v.hash,
        reason: v.reason,
        metrics: v.metrics,
        createdAt: v.createdAt,
        exportable: !!v.placementPolicy,
        definition:
          current?.status === "awaiting_human"
            ? null
            : {
                rule: v.rule,
                placementPolicy: v.placementPolicy,
                scope: v.scope,
              },
      })),
      activeRuleId: s.activeRuleId ?? null,
      learningProgress: learningProgress(s, r),
      proposals: s.proposals.map((v) => ({
        id: v.id,
        summary: v.summary,
        decision: v.decision,
        reason: v.reason,
        newBehaviors: v.newBehaviors,
        metrics: v.metrics,
      })),
      reports: s.runs
        .filter((v) => v.report)
        .map((v) => ({
          id: v.id,
          phase: v.plan.phase,
          kind: v.plan.kind,
          targets: v.plan.targets,
          report: v.report,
        })),
      legacyReports:
        s.legacy?.original?.runs
          ?.filter((r) => r.report)
          .map((r) => ({
            id: r.id,
            phase: r.phase,
            scalePoints: r.scalePoints ?? 3,
            report: r.report,
          })) ?? [],
      installedBehaviors: s.installedBehaviors,
      moduleReview: s.moduleReview ?? null,
      confirmed: s.confirmed ?? null,
      approvals: s.approvals.map((a) => ({
        kind: a.kind,
        subjectHash: a.subjectHash,
        decision: a.decision,
        decidedAt: a.decidedAt,
      })),
      allowed: {
        prepare: !this.workers.has(id) && s.status !== "discarded",
        approve: !!pending,
        pause: !!r && ["running", "awaiting_human"].includes(r.status),
        resume: r?.status === "paused" || r?.status === "failed",
        end: !!r && !["ended", "awaiting_approval"].includes(r.status),
        confirm:
          r?.report?.verdict === "pass" &&
          r?.plan.kind === "validation" &&
          !s.confirmed,
        export: !!s.confirmed,
      },
      legacy: s.legacy
        ? {
            rounds: s.rounds.filter((v) => v.role === "legacy").length,
            hasOriginal: true,
          }
        : null,
    };
  }
  async savedRound(state, id) {
    const round = state.rounds.find((row) => row.id === id && row.evaluation);
    if (!round?.imageHash) return null;
    return {
      id: round.id,
      imageData:
        "data:image/png;base64," +
        (await this.store.readImage(round.imageHash)).toString("base64"),
      targets: round.targets,
      scores: round.evaluation.scores,
      acceptance: round.evaluation.acceptance,
      recipe: round.recipe,
    };
  }
  async tuningComparison(state, current, plan) {
    const reference = state.rounds.find(
      (row) => row.id === current.tuning.referenceId,
    );
    return {
      targets: plan.targets,
      conditionId: plan.conditionId ?? null,
      changes: current.tuning.changes,
      reason: current.tuning.reason,
      referenceId: reference?.id ?? null,
      referenceScores: reference?.evaluation?.scores ?? null,
      referenceTargets: reference?.targets ?? null,
      referenceImage: reference?.imageHash
        ? "data:image/png;base64," +
          (await this.store.readImage(reference.imageHash)).toString("base64")
        : null,
    };
  }
  async command(name, payload = {}) {
    if (name === "create") {
      if (this.selectedId) {
        const old = await this.state(this.selectedId);
        if (
          activeRun(old) &&
          ["running", "awaiting_human"].includes(activeRun(old).status)
        )
          await this.command("pause", {
            id: old.id,
            expectedRevision: old.revision,
            commandId: randomUUID(),
          });
      }
      const state = createExperiment(payload);
      state.parentId = this.selectedId;
      await this.store.create(state);
      this.selectedId = state.id;
      await this.store.select(state.id);
      return this.view();
    }
    if (name === "select") {
      if (this.selectedId && this.selectedId !== payload.id) {
        const old = await this.state();
        if (
          activeRun(old) &&
          ["running", "awaiting_human"].includes(activeRun(old).status)
        )
          await this.command("pause", {
            id: old.id,
            expectedRevision: old.revision,
            commandId: randomUUID(),
          });
      }
      await this.state(payload.id);
      this.selectedId = payload.id;
      await this.store.select(payload.id);
      return this.view();
    }
    const id = payload.id ?? this.selectedId;
    if (!id) throw Error("실험을 먼저 만들어 주세요.");
    if (
      ["decide", "resume"].includes(name) &&
      payload.decision !== "rejected" &&
      payload.decision !== "deferred"
    ) {
      const others = (await this.store.list()).filter(
        (s) =>
          s.id !== id &&
          ["running", "awaiting_human"].includes(activeRun(s)?.status),
      );
      if (others.length || [...this.workers.keys()].some((key) => key !== id))
        throw Error(
          "다른 실험을 먼저 중단해 주세요. 한 번에 하나의 실험만 실행합니다.",
        );
    }
    if (
      !Number.isInteger(payload.expectedRevision) ||
      typeof payload.commandId !== "string" ||
      !/^[a-zA-Z0-9_-]{1,120}$/.test(payload.commandId)
    )
      throw Error("명령 ID와 현재 변경 번호가 필요합니다.");
    const before = await this.state(id);
    if (before.commands.includes(payload.commandId)) return this.view(id);
    if (["pause", "end", "finish", "discard", "prepare"].includes(name)) {
      if (
        payload.expectedRevision !== undefined &&
        payload.expectedRevision !== before.revision
      )
        throw Error("revision_conflict: 화면을 새로고침해 주세요.");
      if (name === "prepare" && this.workers.has(id))
        throw Error("현재 작업을 먼저 중단해 주세요.");
    }
    let schedule = false;
    await this.store.update(
      id,
      payload.expectedRevision,
      payload.commandId,
      (state) => {
        let run = activeRun(state);
        if (name === "comment") {
          if (typeof payload.text !== "string" || payload.text.length > 10000)
            throw Error("실험 메모는 10,000자 이내로 입력해 주세요.");
          state.comment = payload.text;
          state.commentUpdatedAt = now();
          return;
        }
        if (name === "restore") {
          if (state.status !== "discarded")
            throw Error("폐기한 실험이 아닙니다.");
          state.status = "paused";
          return;
        }
        if (state.status === "discarded")
          throw Error("폐기한 실험은 복원 후 진행해 주세요.");
        if (name === "prepare") {
          if (
            run &&
            ![
              "ended",
              "awaiting_approval",
              "paused",
              "failed",
              "awaiting_human",
              "awaiting_request",
            ].includes(run.status)
          )
            throw Error("현재 단계를 먼저 종료하거나 중단해 주세요.");
          const plan = makePlan(state, payload, {
            ...this.connection.public(),
            engineHash: this.engine.version,
            taskContractHash: TASK_CONTRACT_HASH,
            renderHash: BOARD_SCENE_HASH,
          });
          if (run && run.status !== "ended") {
            const pendingRound = state.rounds.find(
              (row) => row.id === run.currentRoundId,
            );
            if (pendingRound && !pendingRound.evaluation) {
              pendingRound.status = "omitted";
              pendingRound.omittedReason = "condition_change";
            }
            run.currentRoundId = null;
            run.currentStep = null;
            run.endReason = "settings_changed";
            run.status = "ended";
            run.report = this.report(state, run);
          }
          state.cancelEpoch++;
          state.confirmed = null;
          state.runs.push({
            id: plan.runId,
            plan,
            status: "awaiting_approval",
            used: { calls: 0, generations: 0, rounds: 0, ms: 0 },
            nextSeed: randomInt(1, 1_000_000_000),
            currentRoundId: null,
            request: isContinuous(plan)
              ? {
                  id: randomUUID(),
                  targets: plan.targets,
                  grid: [plan.baseConfig.width, plan.baseConfig.height],
                  note: plan.requestNote ?? "",
                  referenceId: null,
                  scope: structuredClone(plan.scope),
                  conditionId: plan.conditionId,
                }
              : null,
          });
          state.status = "draft";
          return;
        }
        if (name === "decide") {
          if (
            !run ||
            run.status !== "awaiting_approval" ||
            payload.subjectHash !== run.plan.hash
          )
            throw Error("승인할 계획이 바뀌었습니다.");
          if (this.connection.public().version !== run.plan.connectionVersion)
            throw Error("LLM 설정이 바뀌었습니다. 계획을 다시 준비해 주세요.");
          if (
            payload.decision === "approved" &&
            !this.connection.public().verified
          )
            throw Error(
              "연결 설정에서 이미지 분석 연결 검사를 먼저 승인해 주세요.",
            );
          if (
            payload.decision === "approved" &&
            this.connection.public().requiresApiKey !== false &&
            !this.connection.public().keyAvailable
          )
            throw Error("LLM API 키를 설정해 주세요.");
          approval(
            state,
            run.plan.kind === "validation" ? "start_validation" : "start_run",
            run.plan.hash,
            payload.decision,
            payload.reason,
          );
          if (payload.decision === "approved") {
            run.status = "running";
            state.status = "active";
            schedule = true;
          }
          return;
        }
        if (name === "resume") {
          if (!run || !["paused", "failed"].includes(run.status))
            throw Error("이어갈 작업이 없습니다.");
          if (this.connection.public().version !== run.plan.connectionVersion)
            throw Error("연결 설정이 바뀌어 새 계획의 승인이 필요합니다.");
          state.status = "active";
          run.error = null;
          const current = state.rounds.find((r) => r.id === run.currentRoundId);
          run.status =
            current?.status === "awaiting_human" ? "awaiting_human" : "running";
          requireApproval(state, run);
          schedule = run.status === "running";
          return;
        }
        if (
          name === "pause" ||
          name === "end" ||
          name === "finish" ||
          name === "discard"
        ) {
          if (!run && name !== "discard" && name !== "finish")
            throw Error("실행 중인 단계가 없습니다.");
          state.cancelEpoch++;
          if (run) {
            run.resumeStatus = run.status;
            run.status = name === "pause" ? "paused" : "ended";
            if (name !== "pause") {
              run.endReason = name === "discard" ? "discarded" : "user_ended";
              run.currentStep = null;
              const current = state.rounds.find(
                (r) => r.id === run.currentRoundId,
              );
              if (current && !current.evaluation) {
                current.status = "omitted";
                current.omittedReason = name;
              }
              run.currentRoundId = null;
              run.report = this.report(state, run);
            }
          }
          state.status =
            name === "discard"
              ? "discarded"
              : name === "finish"
                ? "completed"
                : "paused";
          return;
        }
        if (name === "requestNext") {
          if (
            !run ||
            !isContinuous(run.plan) ||
            run.status !== "awaiting_request"
          )
            throw Error(
              "평가를 저장한 뒤 다음 조건을 요청해 주세요. 이전 방식의 계획은 새 조절 계획이 필요합니다.",
            );
          requireApproval(state, run);
          if (this.connection.public().version !== run.plan.connectionVersion)
            throw Error("실행 연결이 바뀌었습니다. 새 계획을 준비해 주세요.");
          if (
            !Array.isArray(payload.targets) ||
            payload.targets.length !== 4 ||
            !payload.targets.every(
              (value) => Number.isInteger(value) && value >= 1 && value <= 5,
            )
          )
            throw Error("다음 판의 네 목표를 1~5점으로 선택해 주세요.");
          const grid = payload.grid ?? run.request.grid;
          if (
            !Array.isArray(grid) ||
            grid.length !== 2 ||
            !grid.every(
              (value, i) =>
                Number.isInteger(value) &&
                value >= run.plan.scope[i === 0 ? "width" : "height"][0] &&
                value <= run.plan.scope[i === 0 ? "width" : "height"][1],
            )
          )
            throw Error(
              "맵 크기는 승인한 탐색 범위 안에서 선택해 주세요. 범위 밖 크기는 새 계획이 필요합니다.",
            );
          const note = payload.note ?? run.request.note ?? "";
          if (typeof note !== "string" || note.length > 2000)
            throw Error("다음 요청 메모는 2,000자 이내로 입력해 주세요.");
          const priorRequestPlan = requestedPlan(run);
          const reference = tuningMemory(state, priorRequestPlan).reference;
          const requestedScope = payload.grid
            ? {
                ...run.plan.scope,
                width: [grid[0], grid[0]],
                height: [grid[1], grid[1]],
              }
            : priorRequestPlan.scope;
          const conditionChanged =
            hash({ targets: payload.targets, scope: requestedScope, note }) !==
            hash({
              targets: priorRequestPlan.targets,
              scope: priorRequestPlan.scope,
              note: priorRequestPlan.requestNote ?? "",
            });
          run.request = {
            id: randomUUID(),
            targets: [...payload.targets],
            grid: [...grid],
            note,
            referenceId: conditionChanged ? null : (reference?.id ?? null),
            conditionId: conditionChanged
              ? randomUUID()
              : priorRequestPlan.conditionId,
            scope: structuredClone(requestedScope),
          };
          run.waitReason = null;
          run.status = "running";
          run.error = null;
          state.status = "active";
          schedule = true;
          return;
        }
        if (name === "evaluate") {
          requireApproval(state, run);
          const round = state.rounds.find((v) => v.id === payload.roundId);
          if (
            run.status !== "awaiting_human" ||
            round?.status !== "awaiting_human" ||
            run.currentRoundId !== round.id ||
            round.imageHash !== payload.imageHash ||
            round.predictionId !== payload.predictionId
          )
            throw Error("현재 평가할 판·예측이 변경되었습니다.");
          if (
            !numberScores(payload.scores) ||
            typeof payload.note !== "string" ||
            payload.note.length > 2000 ||
            !["yes", "no", "unsure"].includes(payload.acceptance ?? "unsure") ||
            (isDirectional(run.plan) &&
              !["closer", "same", "farther", "unsure"].includes(
                payload.direction ?? "unsure",
              ))
          )
            throw Error("평가 입력을 확인해 주세요.");
          round.evaluation = {
            scores: payload.scores,
            scaleVersion: "five-point/v1",
            answers: Object.fromEntries(
              CRITERIA.map((criterionId, index) => [
                criterionId,
                payload.scores[index]
                  ? { kind: "score", value: payload.scores[index] }
                  : { kind: "hold" },
              ]),
            ),
            note: payload.note,
            acceptance: payload.acceptance ?? "unsure",
            display: payload.display ?? null,
            evaluatedAt: now(),
          };
          if (isDirectional(run.plan)) {
            const reference = tuningMemory(state, requestedPlan(run)).reference;
            round.tuningResult = tuningFeedback(
              round,
              reference,
              requestedPlan(run),
              payload.direction ?? "unsure",
            );
          }
          round.status = "evaluated";
          run.status = "running";
          run.used.rounds++;
          if (isContinuous(run.plan)) {
            run.lastEvaluatedRoundId = round.id;
            run.currentRoundId = null;
            run.currentStep = null;
            run.waitReason = "evaluation_saved";
            run.status =
              run.used.rounds >= run.plan.limits.rounds
                ? "ended"
                : "awaiting_request";
            if (run.status === "ended") {
              run.endReason = "round_limit";
              state.status = "paused";
            }
            run.report = this.report(state, run);
            return;
          }
          if (
            isDirectional(run.plan) &&
            round.evaluation.acceptance === "yes"
          ) {
            run.endReason = "user_satisfied";
            run.currentStep = null;
            run.status = "ended";
            run.currentRoundId = null;
            run.report = this.report(state, run);
            state.status = "paused";
            return;
          }
          schedule = true;
          return;
        }
        if (name === "confirm") {
          if (
            run?.plan.kind !== "validation" ||
            run.report?.verdict !== "pass" ||
            payload.subjectHash !== hash(run.report)
          )
            throw Error("통과한 최종 검증 보고서를 확인해 주세요.");
          const rule = state.rules.find((v) => v.id === run.plan.baseRuleId);
          if (!rule || rule.hash !== run.plan.baseRuleHash)
            throw Error("검증한 규칙 버전이 맞지 않습니다.");
          const decision = approval(
            state,
            "confirm_logic",
            hash(run.report),
            payload.decision,
            payload.reason,
          );
          if (payload.decision === "approved")
            state.confirmed = {
              ruleId: rule.id,
              ruleHash: rule.hash,
              reportHash: hash(run.report),
              report: run.report,
              validationPlan: run.plan,
              approvalId: decision.id,
              confirmedAt: now(),
            };
          return;
        }
        if (name === "reviewBehavior") {
          if (!this.behaviorReview) throw Error("검토할 배치 방식이 없습니다.");
          if (run && ["running", "awaiting_human"].includes(run.status))
            throw Error("단계를 중단한 뒤 코드 검토를 진행해 주세요.");
          state.moduleReview = clone(this.behaviorReview);
          return;
        }
        if (name === "installBehavior") {
          if (
            !state.moduleReview ||
            payload.subjectHash !== state.moduleReview.hash ||
            !state.moduleReview.verified
          )
            throw Error("코드와 실제 검사 결과를 확인해 주세요.");
          approval(
            state,
            "install_behavior",
            payload.subjectHash,
            payload.decision,
            payload.reason,
          );
          if (
            payload.decision === "approved" &&
            !state.installedBehaviors.includes("parallel_flow/v1")
          )
            state.installedBehaviors.push("parallel_flow/v1");
          return;
        }
        throw Error("지원하지 않는 실험 명령입니다.");
      },
    );
    if (
      ["pause", "end", "finish", "discard", "prepare"].includes(name) &&
      this.workers.has(id)
    ) {
      this.workers.get(id).controller.abort();
      this.engine.cancel?.();
    }
    if (schedule) this.kick(id);
    return this.view(id);
  }
  kick(id) {
    if (this.workers.has(id)) return;
    const controller = new AbortController();
    const task = Promise.resolve()
      .then(() => this.run(id, controller.signal))
      .catch(async (error) => {
        if (controller.signal.aborted) return;
        await this.store.update(id, undefined, null, (state) => {
          const run = activeRun(state);
          if (run && ["running", "awaiting_human"].includes(run.status)) {
            run.status = error instanceof LimitError ? "paused" : "failed";
            run.error = String(error.message).slice(0, 2000);
            state.status = "paused";
          }
        });
      })
      .finally(() => this.workers.delete(id));
    this.workers.set(id, { controller, task });
  }
  async idle(id = this.selectedId) {
    await this.workers.get(id)?.task;
  }
  async check(id, runId, epoch) {
    const state = await this.state(id),
      run = usedRun(state, runId);
    checkCurrent(state, run, epoch);
    if (
      run.plan.engineHash !== this.engine.version ||
      run.plan.taskContractHash !== TASK_CONTRACT_HASH ||
      run.plan.renderHash !== BOARD_SCENE_HASH
    )
      throw Error(
        "실행기·분석 지침·표시 규격이 바뀌었습니다. 새 계획을 승인해 주세요.",
      );
    if (this.connection.public().version !== run.plan.connectionVersion)
      throw Error("LLM 설정이 바뀌었습니다. 새 계획을 승인해 주세요.");
    if (run.used.ms >= run.plan.limits.seconds * 1000)
      throw new LimitError(
        "승인한 실행 시간에 도달했습니다. 계획 연장 승인이 필요합니다.",
      );
    return { state, run };
  }
  async task(id, runId, epoch, kind, input, signal, image) {
    let last;
    const { run: initial } = await this.check(id, runId, epoch);
    for (let retry = 0; retry <= initial.plan.limits.retries; retry++) {
      if (signal.aborted) throw Error("취소된 작업입니다.");
      let output;
      const requestInput =
        last?.code === "invalid_llm_output"
          ? {
              ...input,
              retryFeedback: {
                error: last.message,
                instruction:
                  "앞선 응답은 검증에 실패했습니다. 허용 범위와 JSON 계약에 맞게 수정해 주세요.",
              },
            }
          : input;
      const taskId = randomUUID(),
        inputHash = await this.store.put(requestInput);
      await this.check(id, runId, epoch);
      await this.store.update(id, undefined, null, (state) => {
        const run = usedRun(state, runId);
        checkCurrent(state, run, epoch);
        if (run.used.calls >= run.plan.limits.calls)
          throw new LimitError("승인한 LLM 호출 한도에 도달했습니다.");
        run.used.calls++;
        run.currentStep = kind;
        state.jobs.push({
          id: taskId,
          runId,
          kind,
          inputHash,
          planHash: run.plan.hash,
          cancelEpoch: epoch,
          status: "running",
          startedAt: now(),
        });
      });
      const start = Date.now();
      try {
        output = await this.adapter.execute(
          kind,
          requestInput,
          this.connection.public(),
          { signal, image, taskId },
        );
        if (signal.aborted) throw Error("취소된 작업입니다.");
        validateOutput(kind, output.output, requestInput);
        const responseHash = await this.store.put(output);
        await this.store.update(id, undefined, null, (state) => {
          const run = usedRun(state, runId);
          checkCurrent(state, run, epoch);
          const job = state.jobs.find((v) => v.id === taskId);
          if (
            run.resolvedModel &&
            output.audit?.actualModel &&
            run.resolvedModel !== output.audit.actualModel
          )
            throw Error(
              "응답 모델 버전이 바뀌었습니다. 새 계획으로 검증해 주세요.",
            );
          run.resolvedModel =
            output.audit?.actualModel ?? run.resolvedModel ?? null;
          job.status = "completed";
          job.responseHash = responseHash;
          job.endedAt = now();
          run.used.ms += Date.now() - start;
        });
        return output.output;
      } catch (error) {
        last = error;
        const invalidResult =
          error.code === "invalid_llm_output"
            ? (error.validationResult ?? output)
            : null;
        const responseHash = invalidResult
          ? await this.store.put(invalidResult)
          : null;
        await this.store.update(id, undefined, null, (state) => {
          const run = usedRun(state, runId),
            job = state.jobs.find((v) => v.id === taskId);
          if (job?.status === "running") {
            job.status = signal.aborted ? "cancelled" : "failed";
            job.error = String(error.message).slice(0, 1000);
            if (responseHash) job.responseHash = responseHash;
            run.used.ms += Date.now() - start;
          }
        });
        if (
          signal.aborted ||
          error instanceof LimitError ||
          error.retryable === false
        )
          throw error;
      }
    }
    throw last;
  }
  async generate(
    id,
    runId,
    epoch,
    recipe,
    signal,
    variant = null,
    referenceSeed = null,
  ) {
    validateRecipe(recipe);
    let seed,
      attemptId = randomUUID();
    const { run } = await this.check(id, runId, epoch);
    withinScope(recipe.config, run.plan.scope);
    if (!run.plan.behaviors.includes(recipe.behavior))
      throw Error(
        "새 배치 방식은 코드 검토·반영 승인 후 새 계획에서 사용할 수 있습니다.",
      );
    await this.store.update(id, undefined, null, (state) => {
      const r = usedRun(state, runId);
      checkCurrent(state, r, epoch);
      if (r.used.generations >= r.plan.limits.generations)
        throw new LimitError("승인한 생성 시도 한도에 도달했습니다.");
      seed = referenceSeed ?? r.nextSeed++;
      r.used.generations++;
      r.currentStep = "generate";
      state.jobs.push({
        id: attemptId,
        runId,
        kind: "generation",
        status: "running",
        recipe,
        seed,
        variant,
        cancelEpoch: epoch,
        conditionKey: isDirectional(run.plan)
          ? tuningKey(requestedPlan(run))
          : null,
      });
    });
    const start = Date.now();
    let generated;
    try {
      generated = await this.engine.generate(recipe, seed, signal);
      if (signal.aborted) throw Error("취소된 작업입니다.");
      if (
        !generated?.stage?.arrows?.length ||
        generated.analysis?.has_complete_solution !== true
      )
        throw Error(
          generated?.error || "유효하고 해결 가능한 판을 생성하지 못했습니다.",
        );
    } catch (error) {
      await this.store.update(id, undefined, null, (state) => {
        const r = usedRun(state, runId);
        const j = state.jobs.find((v) => v.id === attemptId);
        j.status = signal.aborted ? "cancelled" : "failed";
        j.error = String(error.message).slice(0, 1000);
        r.used.ms += Date.now() - start;
      });
      if (signal.aborted) throw error;
      return { success: false, error: error.message };
    }
    const boardHash = await this.store.put(generated.stage),
      features = measureFeatures(generated.stage, generated.analysis),
      familyId = boardFamily(generated.stage);
    const attempt = {
      success: true,
      attemptId,
      boardHash,
      features,
      familyId,
      recipe,
      seed,
      relations: generated.relations ?? [],
      componentSeeds: generated.component_seeds ?? { primary: seed },
      outcome: generated.status ?? "success",
      grid: generated.stage.grid_size,
    };
    await this.store.update(id, undefined, null, (state) => {
      const r = usedRun(state, runId);
      checkCurrent(state, r, epoch);
      const j = state.jobs.find((v) => v.id === attemptId);
      Object.assign(j, { status: "completed", result: attempt });
      r.used.ms += Date.now() - start;
    });
    return attempt;
  }
  async run(id, signal) {
    let state = await this.state(id),
      run = activeRun(state),
      epoch = state.cancelEpoch;
    await this.check(id, run.id, epoch);
    const waiting = state.rounds.find((v) => v.id === run.currentRoundId);
    if (
      waiting?.evaluation &&
      !waiting.compared &&
      waiting.role !== "validation" &&
      !isDirectional(run.plan)
    )
      await this.compare(id, run.id, epoch, waiting, signal);
    if (waiting?.evaluation)
      await this.store.update(id, undefined, null, (s) => {
        const r = usedRun(s, run.id);
        checkCurrent(s, r, epoch);
        r.currentRoundId = null;
      });
    ({ state, run } = await this.check(id, run.id, epoch));
    if (run.status === "awaiting_human") return;
    if (
      run.used.rounds >= run.plan.limits.rounds ||
      (run.plan.kind === "validation" &&
        run.used.rounds >= run.plan.validationPolicy.samples * 2)
    ) {
      await this.endAutomatically(id, run.id, epoch);
      return;
    }
    const activeRule = state.rules.find(
      (v) =>
        v.id ===
        (run.plan.kind === "validation"
          ? run.plan.baseRuleId
          : state.activeRuleId),
    );
    const evidence = state.rounds
      .filter(
        (v) =>
          v.evaluation &&
          v.role === "training" &&
          matchesScope(v.recipe?.config, run.plan.scope),
      )
      .slice(-40)
      .map((v) => ({
        id: v.id,
        features: v.features,
        scores: v.evaluation.scores,
        note: v.evaluation.note,
      }));
    const variant =
      run.plan.kind === "validation"
        ? (run.used.rounds + parseInt(run.plan.hash.at(-1), 16)) % 2 === 0
          ? "control"
          : "learned"
        : null;
    let recipes,
      tuning = null,
      referenceSeed = null;
    if (run.plan.phase === 1) {
      const selection = await this.task(
        id,
        run.id,
        epoch,
        "select_exploration",
        {
          scope: run.plan.scope,
          baseConfig: run.plan.baseConfig,
          behaviors: run.plan.behaviors,
          rules: activeRule?.rule ?? null,
          trainingEvidence: evidence,
          criteria: CRITERIA,
          featureSpecs: FEATURE_SPECS,
        },
        signal,
      );
      withinScope(selection.recipe.config, run.plan.scope);
      recipes = [selection.recipe];
    } else if (isDirectional(run.plan)) {
      const currentPlan = requestedPlan(run);
      const memory = adjustmentOptions(state, currentPlan);
      if (!memory.options.length) {
        await this.store.update(id, undefined, null, (s) => {
          const r = usedRun(s, run.id);
          checkCurrent(s, r, epoch);
          if (isContinuous(r.plan)) {
            r.status = "awaiting_request";
            r.currentStep = null;
            r.waitReason = "adjustments_exhausted";
          } else r.endReason = "adjustments_exhausted";
        });
        if (!isContinuous(run.plan))
          await this.endAutomatically(id, run.id, epoch);
        return;
      }
      const proposed = await this.task(
        id,
        run.id,
        epoch,
        "adjust_target",
        {
          targets: currentPlan.targets,
          scope: currentPlan.scope,
          behaviors: run.plan.behaviors,
          reference: memory.reference
            ? {
                id: memory.reference.id,
                recipe: memory.reference.recipe,
                scores: memory.reference.evaluation.scores,
                note: memory.reference.evaluation.note,
              }
            : null,
          options: memory.options,
          previousAdjustments: memory.rows
            .filter((row) => row.tuningResult)
            .slice(-20)
            .map((row) => ({
              recipe: row.recipe,
              targets: row.targets ?? null,
              scores: row.evaluation.scores,
              result: row.tuningResult,
              note: row.evaluation.note,
            })),
          criteria: CRITERIA,
          requestNote: run.request?.note ?? "",
          predictionRule: activeRule?.rule ?? null,
          attributeEvidence: memory.learningRows.slice(-40).map((row) => ({
            id: row.id,
            recipe: row.recipe,
            features: row.features,
            scores: row.evaluation.scores,
            targets: row.targets ?? null,
            acceptance: row.evaluation.acceptance,
            result: row.tuningResult ?? null,
            note: row.evaluation.note,
          })),
        },
        signal,
      );
      const option = memory.options.find(
        (value) => recipeKey(value.recipe) === recipeKey(proposed.recipe),
      );
      if (!option)
        throw Error("승인한 한 속성 조절 후보에서 선택하지 않은 계획입니다.");
      recipes = [
        option.recipe,
        ...memory.options
          .filter(
            (value) => recipeKey(value.recipe) !== recipeKey(option.recipe),
          )
          .map((value) => value.recipe),
      ].slice(0, run.plan.limits.candidates);
      referenceSeed = Number.isInteger(memory.reference?.seed)
        ? memory.reference.seed
        : null;
      tuning = {
        key: memory.key,
        request: isContinuous(run.plan) ? structuredClone(run.request) : null,
        evidenceIds: memory.learningRows.slice(-40).map((row) => row.id),
        referenceId: memory.reference?.id ?? null,
        changes: option.changes,
        estimatedGap: option.estimatedGap,
        reason: proposed.reason,
      };
    } else {
      if (!activeRule?.placementPolicy)
        throw Error("목표 배치용 실행 정책이 없습니다.");
      if (run.plan.kind !== "validation") {
        // The LLM proposes a target plan; the validated executable policy is the controller.
        const proposed = await this.task(
          id,
          run.id,
          epoch,
          "plan_target",
          {
            targets: run.plan.targets,
            scope: run.plan.scope,
            behaviors: run.plan.behaviors,
            rule: activeRule.rule,
            placementPolicy: activeRule.placementPolicy,
            trainingEvidence: evidence,
          },
          signal,
        );
        withinScope(proposed.recipe.config, run.plan.scope);
        await this.store.update(id, undefined, null, (s) => {
          checkCurrent(s, usedRun(s, run.id), epoch);
          usedRun(s, run.id).lastLlmPlan = proposed;
        });
        // Candidate recipes include the LLM plan during tuning. Before final validation,
        // the approved deterministic placement policy must express this choice.
        recipes = [
          proposed.recipe,
          ...enumerateRecipes(
            activeRule.placementPolicy,
            run.plan.targets,
            run.plan.scope,
            Math.max(1, run.plan.limits.candidates - 1),
          ),
        ].slice(0, run.plan.limits.candidates);
      } else
        recipes =
          variant === "control"
            ? Array.from({ length: run.plan.limits.candidates }, () => ({
                behavior: "random_fill/v1",
                config: run.plan.baseConfig,
                companions: 2,
                spacing: 1,
              }))
            : enumerateRecipes(
                activeRule.placementPolicy,
                run.plan.targets,
                run.plan.scope,
                run.plan.limits.candidates,
              );
    }
    let selected = null,
      best = Infinity;
    const failures = [];
    for (const recipe of recipes) {
      const attempt = await this.generate(
        id,
        run.id,
        epoch,
        recipe,
        signal,
        variant,
        referenceSeed,
      );
      if (!attempt.success) {
        failures.push(attempt.error);
        continue;
      }
      const recent = await this.state(id);
      if (
        run.plan.kind === "validation" &&
        recent.rounds.some((v) => v.familyId === attempt.familyId)
      ) {
        failures.push("학습·기존 평가와 같은 원본 계열");
        continue;
      }
      const ruleScores =
        activeRule && matchesScope(attempt.recipe.config, activeRule.scope)
          ? predictRule(activeRule.rule, attempt.features)
          : null;
      const distance =
        run.plan.phase === 1 || variant === "control"
          ? 0
          : targetDistance(ruleScores, run.plan.targets);
      if (!selected || distance < best) {
        selected = { ...attempt, ruleScores };
        best = distance;
      }
      if (isDirectional(run.plan)) break;
    }
    if (!selected) {
      if (run.plan.kind === "validation") {
        await this.store.update(id, undefined, null, (s) => {
          const r = usedRun(s, run.id);
          checkCurrent(s, r, epoch);
          s.rounds.push({
            id: randomUUID(),
            runId: r.id,
            role: "validation",
            variant,
            status: "generation_failed",
            failures,
            targets: r.plan.targets,
            createdAt: now(),
          });
          r.used.rounds++;
        });
        await this.endAutomatically(id, run.id, epoch);
        return;
      }
      throw Error("후보 생성에 실패했습니다. " + failures.join(" / "));
    }
    if (tuning) {
      if (recipeKey(selected.recipe) !== recipeKey(recipes[0]))
        tuning.reason =
          "첫 후보 생성에 실패하여 승인한 후보 한도 안의 다음 조건으로 생성했습니다.";
      const reference = state.rounds.find(
        (row) => row.id === tuning.referenceId,
      );
      tuning.changes = reference
        ? Object.keys(selected.recipe.config)
            .filter(
              (key) =>
                reference.recipe.config[key] !== selected.recipe.config[key],
            )
            .map((key) => ({
              key,
              before: reference.recipe.config[key],
              after: selected.recipe.config[key],
            }))
        : [];
    }
    const board = await this.store.object(selected.boardHash),
      png = await this.renderBoard(board),
      imageHash = await this.store.image(png);
    const prediction = await this.task(
      id,
      run.id,
      epoch,
      "predict_board",
      {
        board,
        boardHash: selected.boardHash,
        imageHash,
        features: selected.features,
        rule: activeRule?.rule ?? null,
        ruleScope: activeRule?.scope ?? null,
        criteria: CRITERIA,
        featureSpecs: FEATURE_SPECS,
      },
      signal,
      png,
    );
    const predictionId = await this.store.put({
      boardHash: selected.boardHash,
      imageHash,
      ruleHash: activeRule?.hash ?? null,
      items: prediction.items,
      model: this.connection.public().model,
      createdAt: now(),
    });
    await this.store.update(id, undefined, null, (s) => {
      const r = usedRun(s, run.id);
      checkCurrent(s, r, epoch);
      const role = isDirectional(r.plan)
        ? "tuning"
        : r.plan.kind === "validation"
          ? "validation"
          : parseInt(hash(selected.familyId).slice(0, 8), 16) % 3 === 0
            ? "comparison"
            : "training";
      const round = {
        id: randomUUID(),
        runId: r.id,
        role,
        variant,
        status: "awaiting_human",
        ...selected,
        imageHash,
        predictionId,
        predictionScores: predictionScores(prediction),
        predictionItems: prediction.items,
        ruleId: activeRule?.id ?? null,
        targets: requestedPlan(r).targets,
        scalePoints: 5,
        createdAt: now(),
        compared: isDirectional(r.plan),
        ...(tuning ? { tuning } : {}),
      };
      s.rounds.push(round);
      r.currentRoundId = round.id;
      r.status = "awaiting_human";
      r.currentStep = "awaiting_human";
    });
  }
  async compare(id, runId, epoch, round, signal) {
    const { state, run } = await this.check(id, runId, epoch);
    const training = state.rounds.filter(
        (v) =>
          v.evaluation &&
          v.role === "training" &&
          matchesScope(v.recipe?.config, run.plan.scope) &&
          v.features,
      ),
      comparison = state.rounds.filter(
        (v) =>
          v.evaluation &&
          v.role === "comparison" &&
          matchesScope(v.recipe?.config, run.plan.scope) &&
          v.features,
      );
    if (!training.length) {
      await this.store.update(id, undefined, null, (s) => {
        s.rounds.find((v) => v.id === round.id).compared = true;
      });
      return;
    }
    const current = state.rules.find((v) => v.id === state.activeRuleId),
      evidence = training.slice(-40);
    const proposal = await this.task(
      id,
      runId,
      epoch,
      "compare_and_propose",
      {
        currentRule: current?.rule ?? null,
        placementPolicy: current?.placementPolicy ?? null,
        scope: run.plan.scope,
        behaviors: run.plan.behaviors,
        criteria: CRITERIA,
        featureSpecs: FEATURE_SPECS,
        trainingEvidence: evidence.map((v) => ({
          id: v.id,
          features: v.features,
          scores: v.evaluation.scores,
          prediction: v.predictionScores,
          note: v.evaluation.note,
        })),
      },
      signal,
    );
    let decision = "retained",
      reason = "현재 규칙 유지",
      metrics = null;
    const allowed = new Set(evidence.map((v) => v.id));
    if (
      [...proposal.evidenceIds, ...proposal.counterexampleIds].some(
        (v) => !allowed.has(v),
      )
    )
      throw Error("규칙 후보가 제공하지 않은 근거 자료를 인용했습니다.");
    if (proposal.rule) {
      validateRule(proposal.rule);
      if (proposal.placementPolicy) {
        validatePolicy(proposal.placementPolicy);
        for (const entry of proposal.placementPolicy.entries) {
          withinScope(entry.recipe.config, run.plan.scope);
          if (!run.plan.behaviors.includes(entry.recipe.behavior))
            throw Error("승인되지 않은 배치 행태가 포함된 규칙입니다.");
        }
      }
      const baseline =
        (current && matchesScope(run.plan.baseConfig, current.scope)
          ? current.rule
          : null) ??
        constantRule(
          CRITERIA.map((_, i) => {
            const a = training
              .map((v) => v.evaluation.scores[i])
              .filter((v) => v > 0)
              .sort((a, b) => a - b);
            return a.length ? a[Math.floor((a.length - 1) / 2)] : 3;
          }),
        );
      metrics = {
        before: scoreRule(
          baseline,
          comparison.map((v) => ({
            features: v.features,
            scores: v.evaluation.scores,
          })),
        ),
        after: scoreRule(
          proposal.rule,
          comparison.map((v) => ({
            features: v.features,
            scores: v.evaluation.scores,
          })),
        ),
      };
      const p = run.plan.rulePolicy;
      if (
        training.length < p.minTraining ||
        comparison.length < p.minComparison ||
        metrics.after.some((v) => v.count < p.minComparison)
      ) {
        reason = "학습·비교 자료 부족";
      } else if (metrics.after.some((v) => v.coverage < p.minCoverage)) {
        reason = "계산 가능한 비교 자료 비율 미달";
      } else if (
        metrics.after.some(
          (v, i) => v.mae > metrics.before[i].mae + p.maxRegression,
        )
      ) {
        reason = "다른 항목의 오차 악화";
      } else if (
        !metrics.after.some(
          (v, i) => v.mae <= metrics.before[i].mae - p.minImprovement,
        )
      ) {
        reason = "기준 대비 개선 근거 부족";
      } else {
        decision = "adopted";
        reason = "고정 비교 자료에서 개선 기준 충족";
      }
    }
    if (
      run.plan.kind === "target_tuning" &&
      current &&
      proposal.placementPolicy &&
      hash(proposal.placementPolicy) !== hash(current.placementPolicy) &&
      decision !== "adopted"
    ) {
      decision = "placement_trial";
      reason =
        "기존 예측 규칙을 유지하고 새 배치 정책을 시험합니다. 효과는 아직 확정하지 않았습니다.";
    }
    const proposalId = randomUUID();
    await this.store.update(id, undefined, null, (s) => {
      checkCurrent(s, usedRun(s, runId), epoch);
      s.proposals.push({
        id: proposalId,
        ...proposal,
        decision,
        reason,
        metrics,
        createdAt: now(),
      });
      if (decision === "adopted" || decision === "placement_trial") {
        const record = {
          id: randomUUID(),
          parentId: s.activeRuleId ?? null,
          rule: decision === "placement_trial" ? current.rule : proposal.rule,
          placementPolicy: proposal.placementPolicy,
          scope: run.plan.scope,
          reason: decision === "placement_trial" ? reason : proposal.summary,
          metrics,
          evidenceIds: proposal.evidenceIds,
          createdAt: now(),
        };
        record.hash = hash(record);
        s.rules.push(record);
        s.activeRuleId = record.id;
      }
      s.rounds.find((v) => v.id === round.id).compared = true;
    });
  }
  async endAutomatically(id, runId, epoch) {
    await this.store.update(id, undefined, null, (state) => {
      const run = usedRun(state, runId);
      checkCurrent(state, run, epoch);
      run.status = "ended";
      run.endReason ??=
        run.plan.kind === "validation" ? "validation_complete" : "round_limit";
      run.currentStep = null;
      run.currentRoundId = null;
      run.report = this.report(state, run);
      state.status = "paused";
    });
  }
  report(state, run) {
    const rows = state.rounds.filter((v) => v.runId === run.id),
      allEvaluated = rows.filter((v) => v.evaluation),
      evaluated =
        run.plan.kind === "validation"
          ? allEvaluated.filter((v) => v.variant === "learned")
          : allEvaluated,
      controlRows = allEvaluated.filter((v) => v.variant === "control"),
      policy = run.plan.validationPolicy;
    const summarize = (group) =>
      CRITERIA.map((id, i) => {
        const valid = group.filter((v) => v.evaluation.scores[i] > 0),
          n = valid.length;
        const avg = (fn) =>
          n ? valid.reduce((s, v) => s + fn(v), 0) / n : null;
        return {
          criterionId: id,
          count: n,
          held: group.length - n,
          distribution: [1, 2, 3, 4, 5].map(
            (x) => valid.filter((v) => v.evaluation.scores[i] === x).length,
          ),
          mean: avg((v) => v.evaluation.scores[i]),
          llmMae: avg((v) =>
            Math.abs(v.predictionScores[i] - v.evaluation.scores[i]),
          ),
          ruleMae: valid.every((v) => v.ruleScores?.[i] != null)
            ? avg((v) => Math.abs(v.ruleScores[i] - v.evaluation.scores[i]))
            : null,
          targetMae:
            run.plan.phase === 2
              ? avg((v) =>
                  Math.abs(
                    (v.targets ?? run.plan.targets)[i] - v.evaluation.scores[i],
                  ),
                )
              : null,
          hitRate:
            run.plan.phase === 2
              ? avg((v) =>
                  Number(
                    Math.abs(
                      (v.targets ?? run.plan.targets)[i] -
                        v.evaluation.scores[i],
                    ) <= policy.tolerance,
                  ),
                )
              : null,
        };
      });
    const items = summarize(evaluated),
      controlItems = summarize(controlRows);
    const allGenerationJobs = state.jobs.filter(
        (v) => v.runId === run.id && v.kind === "generation",
      ),
      generationJobs =
        run.plan.kind === "validation"
          ? allGenerationJobs.filter((v) => v.variant === "learned")
          : allGenerationJobs,
      failed = generationJobs.filter((v) => v.status !== "completed").length,
      failureRate = generationJobs.length ? failed / generationJobs.length : 1;
    let verdict = "development";
    const reasons = [];
    if (run.plan.kind === "validation") {
      if (
        items.some((v) => v.count < policy.samples) ||
        controlItems.some((v) => v.count < policy.samples)
      ) {
        verdict = "insufficient";
        reasons.push("항목별 유효 평가 표본이 부족합니다.");
      } else if (
        items.some(
          (v) =>
            v.llmMae > policy.maxPredictionMae ||
            v.ruleMae === null ||
            v.ruleMae > policy.maxPredictionMae ||
            v.hitRate < policy.minHitRate,
        ) ||
        failureRate > policy.maxFailureRate
      ) {
        verdict = "fail";
        reasons.push("예측·목표 일치 또는 생성 실패율 기준 미달");
      } else verdict = "pass";
    }
    return {
      id: randomUUID(),
      runId: run.id,
      kind: run.plan.kind,
      phase: run.plan.phase,
      planHash: run.plan.hash,
      ruleHash: run.plan.baseRuleHash,
      directional: directionalProgress(state, requestedPlan(run)),
      items,
      controlItems: run.plan.kind === "validation" ? controlItems : null,
      controlPolicy: run.plan.controlPolicy,
      totalEvaluated: allEvaluated.length,
      controlGenerationAttempts: allGenerationJobs.filter(
        (v) => v.variant === "control",
      ).length,
      controlGenerationFailures: allGenerationJobs.filter(
        (v) => v.variant === "control" && v.status !== "completed",
      ).length,
      evaluated: evaluated.length,
      omitted: rows.filter((v) => v.status === "omitted").length,
      generationAttempts: generationJobs.length,
      generationFailures: failed,
      failureRate,
      representativeFailures: allGenerationJobs
        .filter((j) => j.status !== "completed")
        .slice(0, 10)
        .map((j) => ({
          seed: j.seed,
          variant: j.variant,
          error: j.error ?? j.status,
        })),
      verdict,
      reasons,
      policy,
      used: run.used,
      createdAt: now(),
    };
  }
  async evaluatedRound(id, roundId) {
    const state = await this.state(id),
      round = state.rounds.find((r) => r.id === roundId);
    if (!round?.evaluation)
      throw Error("평가를 저장한 판만 비교할 수 있습니다.");
    const run = state.runs.find((r) => r.id === round.runId);
    if (round.role === "validation" && run?.status !== "ended")
      throw Error("최종 검증 종료 후에 비교 근거를 공개합니다.");
    return {
      id: round.id,
      grid: round.grid ?? round.board?.grid_size ?? null,
      imageData: round.imageHash
        ? "data:image/png;base64," +
          (await this.store.readImage(round.imageHash)).toString("base64")
        : null,
      evaluation: round.evaluation,
      features: round.features ?? null,
      prediction: round.predictionItems ?? null,
      ruleScores: round.ruleScores ?? null,
      targets: round.targets ?? null,
      recipe: round.recipe ?? null,
      variant: round.variant ?? null,
      legacy: round.role === "legacy",
      scalePoints: round.scalePoints ?? 5,
    };
  }
  async exportProfile(id) {
    const s = await this.state(id),
      confirmed = s.confirmed;
    if (!confirmed) throw Error("로직 최종 확정 승인이 필요합니다.");
    const rule = s.rules.find((v) => v.id === confirmed.ruleId);
    if (!rule?.placementPolicy || rule.hash !== confirmed.ruleHash)
      throw Error("확정한 실행 정책이 없습니다.");
    const profile = {
      schemaVersion: 1,
      id: randomUUID(),
      version: 1,
      sourceExperimentId: s.id,
      engineHash: this.engine.version,
      confirmedCandidateHash: rule.hash,
      criteria: CRITERIA,
      featureVersion: "visual-features/v1",
      predictionRule: rule.rule,
      placementPolicy: rule.placementPolicy,
      supportedScope: confirmed.validationPlan.scope,
      requiredBehaviors: [
        ...new Set(rule.placementPolicy.entries.map((e) => e.recipe.behavior)),
      ],
      validationPolicy: confirmed.validationPlan.validationPolicy,
      candidateLimit: confirmed.validationPlan.limits.candidates,
      validationCoverage: {
        gridSizes: [
          [
            confirmed.validationPlan.scope.width[0],
            confirmed.validationPlan.scope.height[0],
          ],
        ],
        targetCombinations: [confirmed.validationPlan.targets],
        samplesPerStrategy: confirmed.validationPlan.validationPolicy.samples,
        scopeMeaning:
          "허용된 후보 조절 범위이며 모든 조합의 검증을 뜻하지 않습니다.",
      },
      targets: confirmed.validationPlan.targets,
      validationReport: confirmed.report,
      confirmApprovalId: confirmed.approvalId,
      createdAt: now(),
    };
    return { ...profile, packageHash: hash(profile) };
  }
  async close() {
    for (const w of this.workers.values()) w.controller.abort();
    this.engine.cancel?.();
    await Promise.allSettled([...this.workers.values()].map((v) => v.task));
  }
}
