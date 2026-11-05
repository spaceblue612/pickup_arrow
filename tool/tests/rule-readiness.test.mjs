import { test } from "node:test";
import assert from "node:assert/strict";
import { createExperiment, makePlan } from "../lab/domain/experiment.mjs";

const config = {
  width: 30,
  height: 20,
  density: 50,
  uniformity: 0,
  minLength: 2,
  maxLength: 8,
};
const scope = Object.fromEntries(
  Object.entries(config).map(([k, v]) => [k, [v, v]]),
);
const connection = { model: "fixture-model" };
const input = { kind: "validation", scope, targets: [3, 3, 3, 3] };
function evaluated(role, scores = [1, 2, 3, 4], width = 30) {
  return {
    role,
    evaluation: { scores },
    features: { sample: 1 },
    recipe: { config: { ...config, width } },
  };
}
function enough() {
  const state = createExperiment({ config });
  state.rounds = [
    ...Array.from({ length: 4 }, () => evaluated("training")),
    ...Array.from({ length: 2 }, () => evaluated("comparison")),
  ];
  return state;
}
function message(state, request = input) {
  const before = structuredClone(state);
  let error;
  try {
    makePlan(state, request, connection);
  } catch (e) {
    error = e;
  }
  assert.ok(error instanceof Error);
  assert.deepEqual(state, before);
  return error.message;
}
test("자료 부족은 현재 요청 범위의 실제 수와 항목별 보류를 설명한다", () => {
  const state = enough();
  state.rounds[5].evaluation.scores[2] = 0;
  state.rounds.push(
    ...Array.from({ length: 20 }, () => evaluated("training", undefined, 20)),
  );
  const text = message(state);
  assert.match(text, /최소 평가 자료가 부족/);
  assert.match(text, /규칙을 만드는 자료: 4개 \/ 최소 4개/);
  assert.match(text, /경로 추적 부담 유효 비교 응답: 1개 \/ 최소 2개/);
  assert.match(text, /판단 보류/);
  assert.match(text, /1단계 · 보강 실험/);
});
test("입력한 탐색 범위와 최소 판 수를 사용하고 이전 계획의 수치로 판단하지 않는다", () => {
  const state = enough();
  state.runs = [
    { plan: { scope, rulePolicy: { minTraining: 1, minComparison: 1 } } },
  ];
  assert.match(
    message(state, { ...input, scope: { ...scope, width: [35, 35] } }),
    /규칙을 만드는 자료: 0개/,
  );
  assert.match(
    message(state, { ...input, rulePolicy: { minTraining: 10 } }),
    /4개 \/ 최소 10개/,
  );
});
for (const [reason, pattern] of [
  ["다른 항목의 오차 악화", /예측 오차가 허용 악화량을 초과/],
  ["기준 대비 개선 근거 부족", /예측이 나아졌다는 근거가 부족/],
  ["계산 가능한 비교 자료 비율 미달", /점수를 계산할 수 있는 비교 자료의 비율/],
  ["학습·비교 자료 부족", /비교 당시에는 학습·비교 자료가 부족/],
])
  test(`최소 수를 충족했지만 미채택된 경우: ${reason}`, () => {
    const state = enough();
    state.proposals.push({ reason, metrics: { before: [], after: [] } });
    const text = message(state);
    assert.match(text, /평가 개수가 부족해서 막힌 상태는 아닙니다/);
    assert.match(text, /당시 범위·기준/);
    assert.match(text, pattern);
    assert.match(text, /마지막 규칙 후보의 비교 결과/);
  });
test("비교 결과 없음과 후보 미제안을 구분한다", () => {
  const state = enough();
  assert.match(message(state), /아직 규칙 후보의 비교 결과가 없습니다/);
  state.proposals.push({ rule: null, metrics: null, reason: "현재 규칙 유지" });
  assert.match(message(state), /규칙 후보가 만들어지지 않았습니다/);
});
test("선택 규칙 없음·지원 범위 밖·최종 검증 정책 없음을 구분하고 정상 진입을 유지한다", () => {
  const state = enough();
  state.activeRuleId = "rule";
  state.rules.push({ id: "rule", hash: "rule-hash", scope });
  assert.match(
    message(state, { ...input, ruleId: "deleted-rule" }),
    /선택한 실행 규칙을 찾을 수 없습니다/,
  );
  assert.match(
    message(state, { ...input, scope: { ...scope, width: [30, 35] } }),
    /실행 규칙은 있지만.*지원 범위를 벗어/,
  );
  assert.match(
    message(state, { ...input, kind: "validation" }),
    /예측 규칙은 있지만 재현 가능한 배치 정책/,
  );
  const plan = makePlan(state, { ...input, kind: "target_tuning" }, connection);
  assert.equal(plan.baseRuleId, "rule");
  assert.equal(plan.phase, 2);
});

test("의도 조절은 자료와 예측 규칙이 없어도 새 계획을 준비한다", () => {
  const state = createExperiment({ config });
  const plan = makePlan(state, { ...input, kind: "target_tuning" }, connection);
  assert.equal(plan.baseRuleId, null);
  assert.equal(plan.tuningMode, "directional/v1");
  assert.equal(state.rules.length, 0);
});

test("길이 범위가 서로 겹치면 새 기본 길이를 그 교집합 안에서 선택한다", () => {
  const state = createExperiment({ config });
  const result = makePlan(
    state,
    {
      ...input,
      kind: "target_tuning",
      scope: { ...scope, minLength: [10, 20], maxLength: [3, 12] },
    },
    connection,
  );
  assert.ok(
    result.baseConfig.minLength >= 10 && result.baseConfig.minLength <= 12,
  );
  assert.ok(
    result.baseConfig.maxLength >= result.baseConfig.minLength &&
      result.baseConfig.maxLength <= 12,
  );
});
