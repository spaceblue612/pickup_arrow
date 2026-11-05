import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { LabStore } from "../lab/store.mjs";
import { LearningService } from "../lab/service.mjs";
import {
  fixtureConnection,
  FixtureAdapter,
  fixtureEngine,
  fixtureImage,
  fixtureRule,
} from "./learning-fixture.mjs";
import { hash } from "../../core/contracts/content-hash.mjs";
import { predictRule } from "../../core/contracts/placement-learning.mjs";
import { ConnectionSettings } from "../lab/llm/config.mjs";
async function fixture(adapter = new FixtureAdapter()) {
  const directory = await mkdtemp(path.join(tmpdir(), "learning-service-"));
  const service = await new LearningService({
    store: new LabStore(directory),
    adapter,
    engine: fixtureEngine(),
    renderBoard: async () => fixtureImage,
    connection: { public: () => fixtureConnection },
  }).init();
  await service.command("create", {
    name: "독립 실험",
    config: {
      width: 12,
      height: 10,
      density: 40,
      uniformity: 0,
      minLength: 2,
      maxLength: 8,
    },
  });
  return { service, adapter, directory };
}
const scope = {
  width: [12, 12],
  height: [10, 10],
  density: [10, 85],
  uniformity: [0, 0],
  minLength: [2, 2],
  maxLength: [8, 8],
};
const plan = {
  scope,
  limits: {
    rounds: 100,
    calls: 500,
    generations: 500,
    candidates: 3,
    seconds: 3600,
    retries: 0,
  },
  rulePolicy: {
    minTraining: 1,
    minComparison: 1,
    minImprovement: 0.01,
    maxRegression: 0.1,
    minCoverage: 1,
  },
  validationPolicy: {
    samples: 2,
    tolerance: 1,
    minHitRate: 1,
    maxPredictionMae: 0,
    maxFailureRate: 0,
  },
};
async function cmd(s, name, p = {}) {
  const state = await s.state();
  return s.command(name, {
    id: state.id,
    expectedRevision: state.revision,
    commandId: randomUUID(),
    ...p,
  });
}
async function approve(s) {
  const view = await s.view();
  await cmd(s, "decide", {
    subjectHash: view.run.pending.subjectHash,
    decision: "approved",
  });
  await s.idle();
}
test("계획은 공급자·모델·effort를 고정하고 실행 연결 변경 뒤 오래된 시작 승인을 거부한다", async () => {
  const { service: s, adapter, directory } = await fixture();
  const connection = await new ConnectionSettings(directory).init();
  const input = {
    name: "분석 GPT",
    provider: "openai",
    model: "gpt-6.1-sol",
    effort: "high",
    apiKey: "fixture-session-key",
  };
  await connection.change("save", input);
  const id = connection.public().profiles[0].id;
  await connection.change("select", { id });
  await connection.markVerified(connection.public().version);
  s.connection = connection;
  await cmd(s, "prepare", plan);
  const approvedPlan = (await s.state()).runs.at(-1).plan;
  assert.equal(approvedPlan.connection.model, input.model);
  assert.equal(approvedPlan.connection.provider, input.provider);
  assert.equal(approvedPlan.connection.effort, "high");
  await connection.change("save", {
    name: "보관 Claude",
    provider: "anthropic",
    model: "claude-sonnet-5-5",
    effort: "low",
  });
  assert.equal(connection.public().version, approvedPlan.connectionVersion);
  await connection.change("save", {
    ...input,
    id,
    effort: "low",
    apiKey: undefined,
  });
  await assert.rejects(
    cmd(s, "decide", { subjectHash: approvedPlan.hash, decision: "approved" }),
    /LLM 설정이 바뀌었습니다/,
  );
  assert.equal(adapter.calls.length, 0);
  await cmd(s, "prepare", plan);
  assert.equal((await s.state()).runs.at(-1).plan.connection.effort, "low");
  await s.close();
});
async function evaluate(s) {
  const state = await s.state(),
    run = state.runs.at(-1),
    round = state.rounds.find((v) => v.id === run.currentRoundId);
  assert.ok(round?.predictionId);
  await cmd(s, "evaluate", {
    roundId: round.id,
    imageHash: round.imageHash,
    predictionId: round.predictionId,
    scores: predictRule(fixtureRule, round.features),
    note: "판 메모",
    acceptance: "yes",
  });
  await s.idle();
  const next = await s.view();
  if (next.run.status === "awaiting_request") {
    await cmd(s, "requestNext", { targets: next.run.request.targets });
    await s.idle();
  }
}
test("연결 검사 전 시작을 거부하고 같은 계획은 검사 성공 후 생성까지 진행한다", async () => {
  const { service: s, adapter } = await fixture();
  let verified = false;
  s.connection = { public: () => ({ ...fixtureConnection, verified }) };
  await cmd(s, "prepare", plan);
  const pending = (await s.view()).run.pending;
  await assert.rejects(
    cmd(s, "decide", {
      subjectHash: pending.subjectHash,
      decision: "approved",
    }),
    /연결 검사를 먼저/,
  );
  assert.equal(adapter.calls.length, 0);
  assert.equal((await s.state()).jobs.length, 0);
  assert.equal((await s.state()).runs.at(-1).status, "awaiting_approval");
  verified = true;
  await approve(s);
  assert.ok((await s.view()).publicRound?.imageData);
  assert.ok(
    (await s.state()).jobs.some(
      (j) => j.kind === "generation" && j.status === "completed",
    ),
  );
  await s.close();
});
test("승인 전에는 호출하지 않고 사전 예측은 공개 자료에서 분리한다", async () => {
  const { service: s, adapter } = await fixture();
  await cmd(s, "prepare", plan);
  assert.equal(adapter.calls.length, 0);
  const pending = (await s.view()).run.pending;
  await assert.rejects(
    cmd(s, "decide", { subjectHash: "old", decision: "approved" }),
    /바뀌/,
  );
  assert.equal(adapter.calls.length, 0);
  const commandId = randomUUID(),
    rev = (await s.state()).revision;
  await s.command("decide", {
    commandId,
    expectedRevision: rev,
    subjectHash: pending.subjectHash,
    decision: "approved",
  });
  await s.idle();
  const count = adapter.calls.length;
  await s.command("decide", {
    commandId,
    expectedRevision: rev,
    subjectHash: pending.subjectHash,
    decision: "approved",
  });
  assert.equal(adapter.calls.length, count);
  const view = await s.view();
  await assert.rejects(
    s.evaluatedRound(view.id, view.publicRound.id),
    /평가를 저장/,
  );
  assert.ok(view.publicRound.imageData);
  assert.equal("predictionScores" in view.publicRound, false);
  assert.equal("targets" in view.publicRound, false);
  const prediction = adapter.calls.find((v) => v.kind === "predict_board");
  assert.ok(prediction.hasImage);
  assert.equal("targets" in prediction.input, false);
  assert.equal("trainingEvidence" in prediction.input, false);
  await cmd(s, "comment", { text: "실험 메모" });
  assert.equal((await s.view()).publicRound.id, view.publicRound.id);
  await s.close();
});
test("학습·비교를 거쳐 규칙을 채택하고 별도 검증·확정 후에만 내보낸다", async () => {
  const { service: s } = await fixture();
  await cmd(s, "prepare", plan);
  await approve(s);
  for (let i = 0; i < 35 && !(await s.state()).activeRuleId; i++)
    await evaluate(s);
  let state = await s.state();
  assert.ok(state.activeRuleId, "비교 결과로 실행 규칙을 채택해야 함");
  assert.ok(state.proposals.some((v) => v.decision === "adopted"));
  await cmd(s, "end");
  await assert.rejects(s.exportProfile(state.id), /확정/);
  await cmd(s, "prepare", {
    ...plan,
    kind: "target_tuning",
    targets: [3, 3, 3, 3],
  });
  assert.equal((await s.view()).run.status, "awaiting_approval");
  await approve(s);
  await evaluate(s);
  await cmd(s, "end");
  await cmd(s, "prepare", {
    ...plan,
    kind: "validation",
    targets: [3, 3, 3, 3],
  });
  await approve(s);
  for (let i = 0; i < 4; i++) {
    const v = await s.view();
    if (v.publicRound) await evaluate(s);
  }
  const v = await s.view();
  assert.equal(v.run.report.verdict, "pass", JSON.stringify(v.run.report));
  assert.ok(v.run.report.controlItems.every((item) => item.count >= 2));
  assert.equal(
    v.run.report.controlGenerationAttempts,
    v.run.report.generationAttempts,
  );
  await cmd(s, "confirm", {
    subjectHash: v.run.reportHash,
    decision: "approved",
  });
  const profile = await s.exportProfile(v.id);
  assert.equal(profile.validationReport.verdict, "pass");
  assert.equal(profile.engineHash, "fixture-engine-v1");
  const { packageHash, ...body } = profile;
  assert.equal(hash(body), packageHash);
  await s.close();
});
test("취소 후 늦은 LLM 응답은 판과 예측에 반영하지 않는다", async () => {
  let release;
  const adapter = {
    calls: 0,
    async execute() {
      this.calls++;
      return new Promise((resolve) => {
        release = () =>
          resolve({
            output: {
              recipe: {
                behavior: "random_fill/v1",
                config: {
                  width: 12,
                  height: 10,
                  density: 40,
                  uniformity: 0,
                  minLength: 2,
                  maxLength: 8,
                },
                companions: 2,
                spacing: 1,
              },
              reason: "late",
            },
          });
      });
    },
  };
  const { service: s } = await fixture(adapter);
  await cmd(s, "prepare", plan);
  const v = await s.view();
  await cmd(s, "decide", {
    subjectHash: v.run.pending.subjectHash,
    decision: "approved",
  });
  for (let i = 0; i < 100 && !release; i++)
    await new Promise((r) => setTimeout(r, 5));
  assert.ok(release);
  await cmd(s, "pause");
  release();
  await s.idle();
  assert.equal((await s.view()).publicRound, null);
  assert.equal((await s.state()).rounds.length, 0);
  await s.close();
});
test("앱 재시작은 승인한 작업을 자동 재호출하지 않는다", async () => {
  const { service: s, adapter, directory } = await fixture();
  await cmd(s, "prepare", plan);
  await approve(s);
  const before = (await s.view()).publicRound.id;
  await s.close();
  const count = adapter.calls.length;
  const second = await new LearningService({
    store: new LabStore(directory),
    adapter,
    engine: fixtureEngine(),
    renderBoard: async () => fixtureImage,
    connection: { public: () => fixtureConnection },
  }).init();
  const v = await second.view();
  assert.equal(v.run.status, "paused");
  assert.equal(adapter.calls.length, count);
  const pendingRound = v.publicRound;
  await assert.rejects(
    cmd(second, "evaluate", {
      roundId: pendingRound.id,
      imageHash: pendingRound.imageHash,
      predictionId: pendingRound.predictionId,
      scores: [3, 3, 3, 3],
      note: "중단 중 저장",
    }),
    /일시 중단.*이어 하기/,
  );
  assert.equal(adapter.calls.length, count);
  assert.equal(
    (await second.state()).rounds.find((row) => row.id === before).evaluation,
    undefined,
  );
  await cmd(second, "resume");
  assert.equal((await second.view()).publicRound.id, before);
  assert.equal(adapter.calls.length, count);
  await second.close();
});

test("호출 예산 소진 후에는 재승인 없이 추가 호출하지 않는다", async () => {
  const { service: s, adapter } = await fixture();
  await cmd(s, "prepare", { ...plan, limits: { ...plan.limits, calls: 1 } });
  await approve(s);
  const view = await s.view();
  assert.equal(view.run.status, "paused");
  assert.equal(view.publicRound, null);
  assert.equal(adapter.calls.length, 1);
  await cmd(s, "resume");
  await s.idle();
  assert.equal(adapter.calls.length, 1);
  assert.equal((await s.view()).run.status, "paused");
  await s.close();
});
test("의도 조절은 예측 규칙 채택 검사 대신 사람 평가와 이전 기준을 이어받는다", async () => {
  const { service: s, adapter } = await fixture();
  await cmd(s, "prepare", {
    ...plan,
    kind: "target_tuning",
    targets: [3, 3, 3, 3],
  });
  await approve(s);
  const firstView = await s.view();
  const first = (await s.state()).rounds.at(-1);
  assert.equal(first.role, "tuning");
  assert.equal(firstView.run.plan.tuningMode, "directional/v1");
  assert.deepEqual(firstView.tuningComparison.targets, [3, 3, 3, 3]);
  assert.equal(firstView.tuningComparison.referenceId, null);
  await cmd(s, "evaluate", {
    roundId: first.id,
    imageHash: first.imageHash,
    predictionId: first.predictionId,
    scores: [1, 1, 1, 1],
    note: "첫 기준",
    direction: "unsure",
  });
  await s.idle();
  assert.equal((await s.view()).run.status, "awaiting_request");
  await cmd(s, "requestNext", { targets: [3, 3, 3, 3] });
  await s.idle();
  let state = await s.state();
  const second = state.rounds.at(-1);
  assert.equal(second.tuning.referenceId, first.id);
  assert.equal(second.seed, first.seed);
  assert.equal(second.tuning.changes.length, 1);
  const call = adapter.calls.filter((v) => v.kind === "adjust_target").at(-1);
  assert.equal(call.input.reference.id, first.id);
  assert.equal(call.input.previousAdjustments.length, 1);
  const beforeCalls = adapter.calls.length;
  await cmd(s, "evaluate", {
    roundId: second.id,
    imageHash: second.imageHash,
    predictionId: second.predictionId,
    scores: [1, 1, 1, 1],
    note: "이 정도면 충분",
    direction: "closer",
    acceptance: "yes",
  });
  await s.idle();
  state = await s.state();
  assert.equal(
    adapter.calls.length,
    beforeCalls,
    "적합도 저장만으로 추가 호출하지 않고 다음 조건을 기다림",
  );
  assert.equal(state.runs.at(-1).endReason, undefined);
  assert.equal(state.runs.at(-1).status, "awaiting_request");
  assert.equal(
    state.rounds.find((row) => row.id === second.id).evaluation.acceptance,
    "yes",
  );
  const originalHash = state.runs.at(-1).plan.hash;
  await assert.rejects(cmd(s, "requestNext", { targets: [3, 3, 6, 3] }), /1~5/);
  await assert.rejects(
    cmd(s, "requestNext", { targets: [3, 3, 4, 3], grid: [40, 40] }),
    /승인한 탐색 범위/,
  );
  await cmd(s, "requestNext", {
    targets: [3, 3, 4, 3],
    note: "복잡도를 한 단계 높여 보강",
  });
  await s.idle();
  state = await s.state();
  const third = state.rounds.at(-1);
  assert.deepEqual(third.targets, [3, 3, 4, 3]);
  assert.deepEqual(
    state.rounds.find((row) => row.id === second.id).targets,
    [3, 3, 3, 3],
  );
  assert.equal(third.tuning.request.note, "복잡도를 한 단계 높여 보강");
  assert.equal(third.tuning.request.referenceId, null);
  assert.equal(third.tuning.referenceId, null);
  assert.ok(
    third.tuning.evidenceIds.includes(second.id),
    "이전 조건은 학습 자료로만 사용",
  );
  assert.equal(
    state.runs.at(-1).plan.hash,
    originalHash,
    "목표 요청은 승인 계획을 덮어쓰지 않음",
  );
  assert.equal((await s.view()).directionalProgress.referenceId, null);
  assert.equal(
    state.rules.length,
    0,
    "조절을 검증된 예측 규칙으로 꾸미지 않음",
  );
  assert.equal(
    adapter.calls.some((v) => v.kind === "compare_and_propose"),
    false,
  );
  assert.equal(state.confirmed, null);
  await s.close();
});

test("잔액·권한 오류는 승인한 재시도 횟수가 남아도 반복 호출하지 않는다", async () => {
  const adapter = new FixtureAdapter();
  let requests = 0;
  adapter.execute = async () => {
    requests++;
    throw Object.assign(Error("API 크레딧 잔액이 없습니다."), {
      retryable: false,
    });
  };
  const { service: s } = await fixture(adapter);
  await cmd(s, "prepare", { ...plan, limits: { ...plan.limits, retries: 2 } });
  await approve(s);
  const run = (await s.state()).runs.at(-1);
  assert.equal(requests, 1);
  assert.equal(run.used.calls, 1);
  assert.equal(run.status, "failed");
  assert.match(run.error, /크레딧 잔액/);
  await s.close();
});

test("Codex 로그인 모드는 API 키 없이 검사된 연결로 승인·생성·평가까지 진행한다", async () => {
  const { service: s, adapter } = await fixture();
  s.connection = {
    public: () => ({
      ...fixtureConnection,
      provider: "codex-cli",
      requiresApiKey: false,
      keyAvailable: false,
      verified: true,
    }),
  };
  await cmd(s, "prepare", plan);
  await approve(s);
  assert.ok((await s.view()).publicRound?.imageData);
  assert.ok(adapter.calls.some((call) => call.kind === "predict_board"));
  await s.close();
});

test("잘못된 동반 화살 수는 근거를 보존하고 오류를 전달한 재시도로 생성까지 진행한다", async () => {
  const adapter = new FixtureAdapter(),
    execute = adapter.execute.bind(adapter);
  let first = true;
  adapter.execute = async (...args) => {
    const result = await execute(...args);
    if (args[0] === "select_exploration" && first) {
      first = false;
      result.output.recipe.companions = 0;
    }
    return result;
  };
  const { service: s } = await fixture(adapter);
  await cmd(s, "prepare", { ...plan, limits: { ...plan.limits, retries: 1 } });
  await approve(s);
  const state = await s.state(),
    run = state.runs.at(-1);
  assert.equal(run.status, "awaiting_human");
  const selectionCalls = adapter.calls.filter(
    (call) => call.kind === "select_exploration",
  );
  assert.equal(selectionCalls.length, 2);
  assert.match(selectionCalls[1].input.retryFeedback.error, /동반 화살 수/);
  const jobs = state.jobs.filter((job) => job.kind === "select_exploration");
  assert.equal(jobs[0].status, "failed");
  assert.equal(jobs[1].status, "completed");
  assert.notEqual(jobs[0].inputHash, jobs[1].inputHash);
  assert.equal(
    (await s.store.object(jobs[0].responseHash)).output.recipe.companions,
    0,
  );
  assert.ok((await s.view()).publicRound?.imageData);
  await s.close();
});

test("검증 오류 재시도에도 승인한 LLM 호출 한도를 넘지 않는다", async () => {
  const adapter = new FixtureAdapter(),
    execute = adapter.execute.bind(adapter);
  adapter.execute = async (...args) => {
    const result = await execute(...args);
    if (args[0] === "select_exploration") result.output.recipe.companions = 0;
    return result;
  };
  const { service: s } = await fixture(adapter);
  await cmd(s, "prepare", {
    ...plan,
    limits: { ...plan.limits, retries: 2, calls: 1 },
  });
  await approve(s);
  assert.equal(adapter.calls.length, 1);
  const run = (await s.state()).runs.at(-1);
  assert.equal(run.used.calls, 1);
  assert.equal(run.used.generations, 0);
  assert.equal(run.status, "paused");
  await s.close();
});

test("기준 판의 인접 값을 평가해도 더 먼 미평가 값으로 계속하고 한도 도달 때만 종료한다", async () => {
  const { service: s } = await fixture();
  await cmd(s, "prepare", {
    ...plan,
    kind: "target_tuning",
    targets: [3, 3, 3, 3],
    limits: { ...plan.limits, rounds: 4 },
  });
  await approve(s);
  let firstId;
  for (let i = 0; i < 4; i++) {
    const view = await s.view();
    assert.ok(view.publicRound, `${i + 1}번째 판이 조기에 종료되면 안 됨`);
    firstId ??= view.publicRound.id;
    if (i > 0) assert.equal(view.tuningComparison.referenceId, firstId);
    await cmd(s, "evaluate", {
      roundId: view.publicRound.id,
      imageHash: view.publicRound.imageHash,
      predictionId: view.publicRound.predictionId,
      scores: [3, 3, 3, 3],
      note: "기준 유지",
      direction: "unsure",
    });
    await s.idle();
    if (i < 3) {
      await cmd(s, "requestNext", { targets: [3, 3, 3, 3] });
      await s.idle();
    }
  }
  const view = await s.view();
  assert.equal(view.run.status, "ended");
  assert.equal(view.run.endReason, "round_limit");
  assert.equal(view.run.currentStep, null);
  assert.match(view.runNotice.title, /평가 한도 도달/);
  assert.equal(view.publicRound, null);
  await s.close();
});

test("연속 보정은 재시작 뒤에도 요청별 목표·맵 크기를 보존하며 승인 한도를 공유한다", async () => {
  const { service: s, adapter, directory } = await fixture();
  await cmd(s, "prepare", {
    ...plan,
    kind: "target_tuning",
    scope: { ...scope, width: [12, 14], height: [10, 12] },
    targets: [3, 3, 3, 3],
    limits: { ...plan.limits, rounds: 2 },
  });
  await approve(s);
  const first = (await s.view()).publicRound;
  await cmd(s, "evaluate", {
    roundId: first.id,
    imageHash: first.imageHash,
    predictionId: first.predictionId,
    scores: [3, 3, 3, 3],
    acceptance: "yes",
    note: "이번 조건은 적합",
  });
  assert.equal((await s.view()).savedRound.id, first.id);
  const calls = adapter.calls.length;
  const initialHash = (await s.view()).run.plan.hash;
  await s.close();
  const reopened = await new LearningService({
    store: new LabStore(directory),
    adapter,
    engine: fixtureEngine(),
    renderBoard: async () => fixtureImage,
    connection: { public: () => fixtureConnection },
  }).init();
  assert.equal(adapter.calls.length, calls);
  assert.equal((await reopened.view()).run.status, "awaiting_request");
  await cmd(reopened, "requestNext", {
    targets: [2, 4, 5, 3],
    grid: [14, 12],
    note: "다른 크기에서 복잡도를 높여 시험",
  });
  await reopened.idle();
  const next = (await reopened.view()).publicRound;
  assert.deepEqual(next.grid, [14, 12]);
  await cmd(reopened, "evaluate", {
    roundId: next.id,
    imageHash: next.imageHash,
    predictionId: next.predictionId,
    scores: [2, 4, 5, 3],
    acceptance: "yes",
    note: "상향 조건도 적합",
  });
  const view = await reopened.view(),
    state = await reopened.state();
  assert.equal(view.run.endReason, "round_limit");
  assert.equal(view.run.plan.hash, initialHash);
  assert.equal(view.run.used.rounds, 2);
  assert.deepEqual(
    state.rounds.find((row) => row.id === first.id).targets,
    [3, 3, 3, 3],
  );
  assert.deepEqual(
    state.rounds.find((row) => row.id === next.id).targets,
    [2, 4, 5, 3],
  );
  assert.equal(
    view.run.report.items.every((item) => item.targetMae === 0),
    true,
  );
  assert.equal(view.run.report.directional.history.length, 2);
  assert.equal(
    adapter.calls
      .filter((call) => call.kind === "predict_board")
      .every((call) => !("targets" in call.input)),
    true,
  );
  await assert.rejects(
    cmd(reopened, "requestNext", { targets: [3, 3, 3, 3] }),
    /평가를 저장한 뒤/,
  );
  await reopened.close();
});

test("목표·범위·한도를 새 회차에 반영하고 조건이 바뀔 때만 비교 기준을 초기화한다", async () => {
  const { service: s, adapter } = await fixture();
  const initial = { ...plan, kind: "target_tuning", targets: [2, 5, 2, 4] };
  await cmd(s, "prepare", initial);
  await approve(s);
  const first = (await s.view()).publicRound;
  await cmd(s, "evaluate", {
    roundId: first.id,
    imageHash: first.imageHash,
    predictionId: first.predictionId,
    scores: [2, 5, 2, 4],
    acceptance: "yes",
    note: "이전 조건 기준",
  });
  await cmd(s, "requestNext", { targets: initial.targets });
  await s.idle();
  const pending = (await s.view()).publicRound,
    oldState = await s.state();
  const saved = structuredClone(
    oldState.rounds.find((row) => row.id === first.id),
  );
  const originalCondition = oldState.runs.at(-1).plan.conditionId;
  const calls = adapter.calls.length;
  await cmd(s, "prepare", { ...initial, targets: [4, 1, 2, 4] });
  assert.equal(adapter.calls.length, calls);
  assert.deepEqual(
    (await s.view()).reports.find(
      (report) => report.id === oldState.runs.at(-1).id,
    ).targets,
    [2, 5, 2, 4],
  );
  let state = await s.state();
  assert.deepEqual(
    state.rounds.find((row) => row.id === first.id),
    saved,
  );
  assert.equal(
    state.rounds.find((row) => row.id === pending.id).omittedReason,
    "condition_change",
  );
  assert.equal(
    state.rounds.find((row) => row.id === pending.id).imageHash,
    pending.imageHash,
  );
  assert.notEqual(state.runs.at(-1).plan.conditionId, originalCondition);
  await approve(s);
  let view = await s.view();
  assert.deepEqual(view.tuningComparison.targets, [4, 1, 2, 4]);
  assert.equal(view.tuningComparison.referenceId, null);
  const call = adapter.calls
    .filter((value) => value.kind === "adjust_target")
    .at(-1);
  assert.deepEqual(call.input.targets, [4, 1, 2, 4]);
  assert.ok(call.input.attributeEvidence.some((row) => row.id === first.id));
  const current = view.publicRound;
  await cmd(s, "evaluate", {
    roundId: current.id,
    imageHash: current.imageHash,
    predictionId: current.predictionId,
    scores: [4, 1, 2, 4],
    note: "새 조건 기준",
  });
  assert.equal((await s.view()).directionalProgress.referenceId, current.id);
  const expanded = {
    ...initial,
    targets: [4, 1, 2, 4],
    scope: {
      width: [14, 14],
      height: [12, 12],
      density: [20, 60],
      uniformity: [0, 40],
      minLength: [2, 3],
      maxLength: [5, 6],
    },
    limits: {
      rounds: 7,
      calls: 40,
      generations: 12,
      candidates: 2,
      seconds: 600,
      retries: 1,
    },
  };
  const secondCondition = (await s.view()).run.plan.conditionId;
  await cmd(s, "prepare", expanded);
  assert.deepEqual((await s.view()).activeSettings.scope, expanded.scope);
  assert.deepEqual((await s.view()).run.plan.limits, expanded.limits);
  await approve(s);
  view = await s.view();
  assert.deepEqual(view.publicRound.grid, [14, 12]);
  assert.equal(view.tuningComparison.referenceId, null);
  assert.notEqual(view.run.plan.conditionId, secondCondition);
  const expandedCall = adapter.calls
    .filter((value) => value.kind === "adjust_target")
    .at(-1);
  assert.deepEqual(expandedCall.input.scope, expanded.scope);
  assert.ok(
    expandedCall.input.attributeEvidence.some((row) => row.id === first.id),
    "범위가 바뀌어도 이전 판은 속성 학습 자료로 전달",
  );
  const third = view.publicRound;
  await cmd(s, "evaluate", {
    roundId: third.id,
    imageHash: third.imageHash,
    predictionId: third.predictionId,
    scores: [4, 1, 2, 4],
    note: "범위 변경 후 기준",
  });
  const thirdCondition = (await s.view()).run.plan.conditionId;
  await cmd(s, "prepare", {
    ...expanded,
    limits: { ...expanded.limits, rounds: 9, calls: 50 },
  });
  assert.equal(
    (await s.view()).run.plan.conditionId,
    thirdCondition,
    "한도만 바뀌면 판의 비교 조건은 유지",
  );
  await approve(s);
  view = await s.view();
  assert.equal(view.tuningComparison.referenceId, third.id);
  assert.equal(view.run.plan.limits.rounds, 9);
  assert.equal(view.run.plan.limits.calls, 50);
  await s.close();
});

test("한 판 생성 후보 한도만큼 실패한 후보를 건너뛰어 재시도한다", async () => {
  for (const candidates of [1, 2]) {
    const { service: s } = await fixture();
    const original = s.engine.generate.bind(s.engine);
    let attempts = 0;
    s.engine.generate = async (...args) => {
      attempts++;
      if (attempts === 1) throw Error("첫 조건의 생성 실패");
      return original(...args);
    };
    await cmd(s, "prepare", {
      ...plan,
      kind: "target_tuning",
      targets: [3, 3, 3, 3],
      limits: { ...plan.limits, candidates },
    });
    await approve(s);
    const view = await s.view();
    assert.equal(attempts, candidates);
    assert.equal(!!view.publicRound, candidates === 2);
    if (candidates === 2)
      assert.match(
        (await s.state()).rounds.at(-1).tuning.reason,
        /첫 후보 생성에 실패/,
      );
    await s.close();
  }
});
