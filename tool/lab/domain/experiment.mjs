import {
  TUNING_MODE,
  conditionSignature,
  requestedPlan,
} from "./directional-tuning.mjs";
import { missingRuleMessage } from "./rule-readiness.mjs";
import { randomUUID } from "node:crypto";
import { boardFamily, hash } from "../../../core/contracts/content-hash.mjs";
import {
  CONFIG_BOUNDS,
  checkConfig,
  CRITERIA,
} from "../../../core/contracts/placement-learning.mjs";
export const now = () => new Date().toISOString();
export const LIMIT_DEFAULTS = {
  rounds: 20,
  calls: 120,
  generations: 100,
  candidates: 3,
  seconds: 3600,
  retries: 1,
};
export const VALIDATION_DEFAULTS = {
  samples: 8,
  tolerance: 1,
  minHitRate: 0.8,
  maxPredictionMae: 1,
  maxFailureRate: 0.25,
};
export const RULE_DEFAULTS = {
  minTraining: 4,
  minComparison: 2,
  minImprovement: 0.05,
  maxRegression: 0.1,
  minCoverage: 1,
};
export function createExperiment(input = {}) {
  const config = checkConfig(
    input.config ?? {
      width: 20,
      height: 15,
      density: 40,
      uniformity: 0,
      minLength: 2,
      maxLength: 8,
    },
  );
  return {
    schemaVersion: 4,
    id: randomUUID(),
    revision: 0,
    name: String(input.name || "새 실험").slice(0, 100),
    question: String(
      input.question || "배치 특징과 사람 평가의 관계를 확인합니다.",
    ).slice(0, 2000),
    parentId: input.parentId ?? null,
    createdAt: now(),
    status: "draft",
    config,
    comment: "",
    commentUpdatedAt: null,
    runs: [],
    rounds: [],
    rules: [],
    proposals: [],
    approvals: [],
    jobs: [],
    commands: [],
    cancelEpoch: 0,
    installedBehaviors: ["random_fill/v1"],
    confirmed: null,
  };
}
export const activeRun = (s) => s.runs.at(-1) ?? null;
export function checkScope(scope) {
  for (const [key, [min, max]] of Object.entries(CONFIG_BOUNDS)) {
    const r = scope?.[key];
    if (
      !Array.isArray(r) ||
      r.length !== 2 ||
      r.some((v) => !Number.isInteger(v)) ||
      r[0] < min ||
      r[1] > max ||
      r[0] > r[1]
    )
      throw Error(`탐색 범위 오류: ${key}`);
  }
  if (scope.minLength[0] > scope.maxLength[1])
    throw Error("길이 탐색 범위가 맞지 않습니다.");
  return scope;
}
export function withinScope(config, scope) {
  checkConfig(config);
  if (
    Object.entries(scope).some(([k, [a, b]]) => config[k] < a || config[k] > b)
  )
    throw Error("승인한 탐색 범위를 벗어났습니다.");
  return config;
}
export function checkLimits(limits) {
  for (const [key, max] of Object.entries({
    rounds: 1000,
    calls: 10000,
    generations: 10000,
    candidates: 32,
    seconds: 86400,
    retries: 3,
  })) {
    const n = limits[key];
    if (!Number.isInteger(n) || n < (key === "retries" ? 0 : 1) || n > max)
      throw Error(`실행 한도 오류: ${key}`);
  }
  return limits;
}
export function checkValidation(p) {
  if (
    !Number.isInteger(p.samples) ||
    p.samples < 1 ||
    p.samples > 1000 ||
    !Number.isInteger(p.tolerance) ||
    p.tolerance < 0 ||
    p.tolerance > 4 ||
    !["minHitRate", "maxFailureRate"].every(
      (k) => Number.isFinite(p[k]) && p[k] >= 0 && p[k] <= 1,
    ) ||
    !Number.isFinite(p.maxPredictionMae) ||
    p.maxPredictionMae < 0 ||
    p.maxPredictionMae > 4
  )
    throw Error("검증 기준을 확인해 주세요.");
  return p;
}
export function checkRulePolicy(p) {
  if (
    !["minTraining", "minComparison"].every(
      (k) => Number.isInteger(p[k]) && p[k] >= 1 && p[k] <= 10000,
    ) ||
    !["minImprovement", "maxRegression"].every(
      (k) => Number.isFinite(p[k]) && p[k] >= 0 && p[k] <= 4,
    ) ||
    !Number.isFinite(p.minCoverage) ||
    p.minCoverage < 0 ||
    p.minCoverage > 1
  )
    throw Error("규칙 채택 기준 오류");
  return p;
}
export function makePlan(state, input, connection) {
  if (!connection?.model)
    throw Error("먼저 LLM 공급자와 모델을 설정해 주세요.");
  const kind = input.kind ?? "exploration";
  if (
    !["exploration", "reinforcement", "target_tuning", "validation"].includes(
      kind,
    )
  )
    throw Error("작업 종류 오류");
  const phase = ["exploration", "reinforcement"].includes(kind) ? 1 : 2;
  const scope = checkScope(
    input.scope ??
      Object.fromEntries(
        Object.entries(state.config).map(([k, v]) => [k, [v, v]]),
      ),
  );
  const limits = checkLimits({ ...LIMIT_DEFAULTS, ...input.limits });
  const targets = phase === 2 ? input.targets : null;
  if (
    phase === 2 &&
    (!Array.isArray(targets) ||
      targets.length !== 4 ||
      !targets.every((v) => Number.isInteger(v) && v >= 1 && v <= 5))
  )
    throw Error("목표 점수 네 개를 정해 주세요.");
  const rule = state.rules.find(
    (r) => r.id === (input.ruleId ?? state.activeRuleId),
  );
  const rulePolicy = checkRulePolicy({ ...RULE_DEFAULTS, ...input.rulePolicy });
  if (phase === 2 && input.ruleId && !rule)
    throw Error(
      "선택한 실행 규칙을 찾을 수 없습니다. ‘기준 규칙’에서 현재 저장된 규칙을 다시 선택해 주세요.",
    );
  if (kind === "validation" && !rule)
    throw Error(missingRuleMessage(state, scope, rulePolicy));

  if (
    kind === "validation" &&
    Object.entries(scope).some(
      ([k, [lo, hi]]) =>
        !rule.scope?.[k] || lo < rule.scope[k][0] || hi > rule.scope[k][1],
    )
  )
    throw Error(
      "최종 검증을 준비할 수 없습니다. 실행 규칙은 있지만 요청한 탐색 범위가 이 규칙의 지원 범위를 벗어났습니다.\n‘탐색 범위’를 해당 규칙이 지원하는 범위로 맞추거나, 벗어난 조건을 ‘1단계 · 보강 실험’에서 먼저 평가해 주세요. 전체 평가 개수 부족과는 별개의 조건입니다.",
    );
  const validationPolicy = checkValidation({
    ...VALIDATION_DEFAULTS,
    ...input.validationPolicy,
  });
  if (
    kind === "validation" &&
    (scope.width[0] !== scope.width[1] || scope.height[0] !== scope.height[1])
  )
    throw Error(
      "초기 최종 검증은 하나의 맵 크기를 고정합니다. 다른 크기는 별도 검증해 주세요.",
    );
  if (kind === "validation" && !rule?.placementPolicy)
    throw Error(
      "최종 검증을 준비할 수 없습니다. 예측 규칙은 있지만 재현 가능한 배치 정책이 아직 없습니다. 먼저 ‘2단계 · 목표 배치 보정’에서 배치 정책을 준비해 주세요.",
    );
  if (kind === "validation" && limits.rounds < validationPolicy.samples * 2)
    throw Error(
      "최종 검증은 목표 배치와 비교 전략을 각각 평가합니다. 회차 한도는 표본 수의 두 배 이상이어야 합니다.",
    );
  const baseValues = Object.fromEntries(
    Object.entries(state.config).map(([key, value]) => [
      key,
      Math.max(scope[key][0], Math.min(scope[key][1], value)),
    ]),
  );
  baseValues.minLength = Math.min(baseValues.minLength, scope.maxLength[1]);
  baseValues.maxLength = Math.max(baseValues.maxLength, baseValues.minLength);
  const baseConfig = withinScope(baseValues, scope);
  const requestNote = input.requestNote ?? "";
  if (typeof requestNote !== "string" || requestNote.length > 2000)
    throw Error("보강 요청은 2,000자 이내로 입력해 주세요.");
  const plan = {
    id: randomUUID(),
    version: 1,
    experimentId: state.id,
    runId: randomUUID(),
    kind,
    phase,
    question: state.question,
    scope,
    baseConfig,
    targets,
    ...(kind === "target_tuning"
      ? {
          tuningMode: TUNING_MODE,
          requestNote,
          tuningPolicy: {
            minGapImprovement: 0.25,
            seedPolicy: "keep_reference",
            continuation: "per_request",
            targetRange: [1, 5],
          },
        }
      : {}),
    controlPolicy: kind === "validation" ? "fixed_random_fill/v1" : null,
    limits,
    validationPolicy,
    rulePolicy,
    baseRuleId: rule?.id ?? null,
    baseRuleHash: rule?.hash ?? null,
    behaviors: [...state.installedBehaviors],
    featureVersion: "visual-features/v1",
    renderSpecVersion: "board-image/v1",
    criteria: CRITERIA,
    scaleVersion: "five-point/v1",
    connectionVersion: connection.version,
    connection: {
      id: connection.id ?? null,
      name: connection.name ?? connection.model,
      provider: connection.provider,
      model: connection.model,
      effort: connection.effort ?? "default",
    },
    engineHash: connection.engineHash,
    taskContractHash: connection.taskContractHash,
    renderHash: connection.renderHash,
    promptVersion: "placement-tasks/v1",
    dataSnapshotHash: hash(
      state.rounds
        .filter((r) => r.role !== "validation" && r.evaluation)
        .map((r) => r.id),
    ),
    createdAt: now(),
  };
  if (kind === "target_tuning") {
    const previous = requestedPlan(activeRun(state));
    plan.conditionId =
      previous?.conditionId &&
      conditionSignature(previous) === conditionSignature(plan)
        ? previous.conditionId
        : randomUUID();
  }
  return { ...plan, hash: hash(plan) };
}
export function requireApproval(state, run) {
  if (
    run?.status === "paused" ||
    (state.status === "paused" &&
      ["running", "awaiting_human", "awaiting_request"].includes(run?.status))
  )
    throw Error(
      "작업이 일시 중단되어 있습니다. ‘승인한 작업 이어 하기’를 누른 뒤 현재 판의 평가를 저장해 주세요. 기존 시작 승인을 다시 받을 필요는 없습니다.",
    );
  if (run?.status === "failed")
    throw Error(
      "작업이 오류로 중단되었습니다. 오류를 확인한 뒤 ‘승인한 작업 이어 하기’를 눌러 주세요.",
    );
  if (run?.status === "ended")
    throw Error(
      "현재 단계는 종료된 상태입니다. 같은 실험에서 새 작업 계획을 준비해 주세요.",
    );
  if (run?.status === "awaiting_approval")
    throw Error(
      "작업 계획의 시작 승인을 기다리고 있습니다. 브리핑을 확인하고 시작을 승인해 주세요.",
    );

  if (
    !run ||
    !["running", "awaiting_human", "awaiting_request"].includes(run.status) ||
    state.status !== "active"
  )
    throw Error("승인된 실행 작업이 없습니다.");
  if (
    !state.approvals.some(
      (a) =>
        a.kind ===
          (run.plan.kind === "validation" ? "start_validation" : "start_run") &&
        a.subjectHash === run.plan.hash &&
        a.decision === "approved",
    )
  )
    throw Error("작업 시작 승인이 필요합니다.");
}
export function approval(state, kind, subjectHash, decision, reason = "") {
  if (!["approved", "rejected", "deferred"].includes(decision))
    throw Error("승인 결정 오류");
  const item = {
    id: randomUUID(),
    kind,
    subjectHash,
    decision,
    actor: "user",
    decidedAt: now(),
    reason: String(reason).slice(0, 2000),
  };
  state.approvals.push(item);
  return item;
}
export function legacyExperiments(data) {
  const old = data.experiments ?? [
    {
      ...data,
      id: "legacy-" + hash(data).slice(0, 24),
      name: "이전 실험 기록",
    },
  ];
  return old.map((exp) => {
    const state = createExperiment({
      config: exp.config ?? exp.current?.config,
      name: exp.name,
    });
    state.id = exp.id ?? "legacy-" + hash(exp).slice(0, 24);
    state.createdAt = exp.createdAt ?? now();
    state.status = exp.status === "discarded" ? "discarded" : "paused";
    state.comment = exp.comment ?? "";
    state.commentUpdatedAt = exp.commentUpdatedAt ?? null;
    state.parentId = exp.parentId ?? null;
    state.legacy = { sourceSchema: data.schemaVersion ?? 1, original: exp };
    for (const row of [
      ...(exp.history ?? []),
      ...(exp.skipped ?? []),
      ...(exp.current ? [exp.current] : []),
    ])
      state.rounds.push({
        id: row.id ?? randomUUID(),
        role: "legacy",
        provenance: "legacy_human_only",
        legacy: row,
        board: row.stage ?? null,
        familyId: row.stage ? boardFamily(row.stage) : null,
        imageUnavailable: true,
        scalePoints:
          row.scalePoints ??
          exp.runs?.find((r) => r.id === row.runId)?.scalePoints ??
          3,
        evaluation: row.scores
          ? {
              scores: row.scores,
              note: row.note ?? "",
              evaluatedAt: row.evaluatedAt ?? null,
            }
          : null,
      });
    return state;
  });
}
