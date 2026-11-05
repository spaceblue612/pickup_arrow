import { test } from "node:test";
import assert from "node:assert/strict";
import { learningProgress } from "../lab/domain/learning-progress.mjs";

const scope = { width: [30, 30], height: [20, 20] };
function row(role, scores = [1, 2, 3, 4], width = 30) {
  return {
    role,
    runId: "run",
    evaluation: { scores },
    features: { sample: 1 },
    recipe: { config: { width, height: 20 } },
  };
}
function fixture() {
  const run = {
    id: "run",
    plan: { scope, rulePolicy: { minTraining: 4, minComparison: 2 } },
  };
  return {
    runs: [run],
    rounds: [],
    rules: [],
    proposals: [],
    activeRuleId: null,
  };
}
test("누적 평가와 현재 범위의 학습·비교 자료를 구분하고 이전 자료를 지우지 않는다", () => {
  const state = fixture();
  state.rounds = [
    row("legacy"),
    row("training", undefined, 20),
    row("validation"),
    ...Array.from({ length: 13 }, () => row("training")),
    ...Array.from({ length: 7 }, () => row("comparison")),
  ];
  const before = structuredClone(state);
  const result = learningProgress(state, state.runs[0]);
  assert.equal(result.total, 23);
  assert.equal(result.eligible, 20);
  assert.equal(result.excluded, 3);
  assert.equal(result.training, 13);
  assert.equal(result.comparison, 7);
  assert.equal(result.enoughSamples, true);
  assert.equal(result.ruleInScope, false);
  assert.equal(result.advice, "예측 규칙과 관계없이 목표 조절 가능");
  assert.deepEqual(result.items[0].distribution, [20, 0, 0, 0, 0]);
  assert.equal(result.batches[0].count, 23);
  assert.deepEqual(state, before);
});
test("비교 응답의 항목별 보류는 최소 판 수 충족으로 세지 않는다", () => {
  const state = fixture();
  state.rounds = [
    ...Array.from({ length: 4 }, () => row("training")),
    row("comparison"),
    row("comparison", [0, 2, 3, 4]),
  ];
  const result = learningProgress(state, state.runs[0]);
  assert.equal(result.comparison, 2);
  assert.equal(result.items[0].comparisonCount, 1);
  assert.equal(result.items[0].held, 1);
  assert.equal(result.enoughSamples, false);
  assert.equal(result.advice, "예측 규칙과 관계없이 목표 조절 가능");
});
test("규칙이 있어도 지원 범위를 벗어나면 2단계 준비 가능으로 안내하지 않는다", () => {
  const state = fixture();
  state.activeRuleId = "rule";
  state.rules = [{ id: "rule", scope: { width: [20, 20], height: [15, 15] } }];
  assert.equal(learningProgress(state, state.runs[0]).ruleInScope, false);
  state.rules[0].scope = scope;
  assert.equal(
    learningProgress(state, state.runs[0]).advice,
    "예측 규칙과 관계없이 목표 조절 가능",
  );
});
test("마지막 비교 성적을 보존하고 자료가 없을 때 오차나 완성도를 만들지 않는다", () => {
  const state = fixture();
  const empty = learningProgress(state, undefined);
  assert.equal(empty.total, 0);
  assert.equal(empty.latest, null);
  assert.equal(empty.enoughSamples, false);
  const metrics = { before: [{ mae: 0.8 }], after: [{ mae: 1.1 }] };
  state.proposals.push({
    decision: "retained",
    reason: "다른 항목의 오차 악화",
    metrics,
  });
  const result = learningProgress(state, state.runs[0]);
  assert.deepEqual(result.latest.metrics, metrics);
  assert.equal(result.latest.reason, "다른 항목의 오차 악화");
});
