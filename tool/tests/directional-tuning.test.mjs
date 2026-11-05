import { test } from "node:test";
import assert from "node:assert/strict";
import {
  adjustmentOptions,
  tuningMemory,
  tuningFeedback,
  tuningKey,
  recipeKey,
} from "../lab/domain/directional-tuning.mjs";

const config = {
  width: 20,
  height: 15,
  density: 50,
  uniformity: 50,
  minLength: 2,
  maxLength: 8,
};
const recipe = (changes = {}) => ({
  behavior: "random_fill/v1",
  config: { ...config, ...changes },
  companions: 2,
  spacing: 1,
});
const plan = {
  kind: "target_tuning",
  tuningMode: "directional/v1",
  targets: [3, 3, 3, 3],
  baseConfig: config,
  scope: Object.fromEntries(
    Object.entries(config).map(([k, v]) => [k, [v, v]]),
  ),
  behaviors: ["random_fill/v1"],
  tuningPolicy: { minGapImprovement: 0.25 },
};
plan.scope.density = [40, 60];
plan.scope.uniformity = [40, 60];
function row(id, scores, changes = {}, role = "training") {
  return {
    id,
    role,
    scalePoints: 5,
    recipe: recipe(changes),
    seed: 123,
    evaluation: { scores, acceptance: "unsure" },
  };
}
function state(rounds) {
  return { rounds, jobs: [], runs: [] };
}
test("첫 판의 속성을 유지하고 비교·검증 자료는 조절에 사용하지 않는다", () => {
  const best = row("best", [2, 2, 2, 2]);
  const s = state([
    best,
    row("held-out", [3, 3, 3, 3], {}, "comparison"),
    row("validation", [3, 3, 3, 3], {}, "validation"),
  ]);
  const memory = adjustmentOptions(s, plan);
  assert.equal(memory.reference.id, "best");
  assert.ok(memory.options.length > 0);
  for (const option of memory.options) {
    assert.equal(option.changes.length, 1);
    assert.equal(option.recipe.config.width, config.width);
    assert.notEqual(recipeKey(option.recipe), recipeKey(best.recipe));
  }
  assert.deepEqual(s.rounds[0], best);
});
test("의도에 더 가깝다는 사람 판단은 점수 차이가 커져도 우선하고 차이없음·악화는 기준을 지킨다", () => {
  const reference = row("base", [3, 3, 3, 3]);
  const next = row("next", [1, 1, 1, 1], { density: 55 }, "tuning");
  assert.equal(tuningFeedback(next, reference, plan, "closer").kept, true);
  assert.equal(tuningFeedback(next, reference, plan, "same").kept, false);
  assert.equal(tuningFeedback(next, reference, plan, "farther").kept, false);
});
test("판단 보류 시 작은 오차로 기준을 흔들지 않고 보류 점수를 0점으로 계산하지 않는다", () => {
  const reference = row("base", [2, 2, 2, 2]);
  const next = row("next", [2, 2, 2, 3], { density: 55 }, "tuning");
  assert.equal(tuningFeedback(next, reference, plan, "unsure").kept, true);
  next.evaluation.scores = [0, 3, 3, 3];
  assert.equal(tuningFeedback(next, reference, plan, "unsure").gap, null);
  assert.equal(tuningFeedback(next, reference, plan, "unsure").kept, false);
});
test("기준 갱신과 실패한 설정의 기억은 재개·새 회차에서도 유지된다", () => {
  const base = row("base", [2, 2, 2, 2]);
  const closer = row("closer", [1, 1, 1, 1], { density: 55 }, "tuning");
  closer.tuning = { key: tuningKey(plan) };
  closer.tuningResult = { kept: true };
  const farther = row("farther", [3, 3, 3, 3], { density: 60 }, "tuning");
  farther.tuning = { key: tuningKey(plan) };
  farther.tuningResult = { kept: false };
  const s = state([base, closer, farther]);
  assert.equal(tuningMemory(s, plan).reference.id, "closer");
  const restarted = structuredClone(s);
  assert.equal(tuningMemory(restarted, plan).reference.id, "closer");
  assert.equal(
    adjustmentOptions(restarted, plan).options.some(
      (option) =>
        option.recipe.config.density === 60 &&
        option.recipe.config.uniformity === 50,
    ),
    false,
  );
  assert.notEqual(
    tuningMemory(s, { ...plan, targets: [1, 1, 1, 1] }).key,
    tuningKey(plan),
  );
});
test("같은 조건의 사람 평가에서 배운 속성 반응을 다음 후보 순위에 반영한다", () => {
  const s = state([
    row("low", [1, 1, 1, 1], { density: 45 }),
    row("base", [2, 2, 2, 2]),
  ]);
  const result = adjustmentOptions(s, plan);
  assert.equal(result.options[0].recipe.config.density, 55);
  assert.ok(result.options[0].estimatedGap < 1);
});
test("범위가 모두 고정되어 조절할 수 없으면 무작위 판만 계속 만들지 않는다", () => {
  const fixed = {
    ...plan,
    scope: Object.fromEntries(
      Object.entries(config).map(([k, v]) => [k, [v, v]]),
    ),
  };
  assert.equal(adjustmentOptions(state([]), fixed).options.length, 1);
  assert.equal(
    adjustmentOptions(state([row("base", [2, 2, 2, 2])]), fixed).options.length,
    0,
  );
});

test("인접 값이 모두 평가됐어도 허용 범위 안의 다음 미평가 값을 찾는다", () => {
  const base = row("base", [3, 3, 3, 3]);
  const s = state([
    base,
    row("density-low", [1, 1, 1, 1], { density: 45 }),
    row("density-high", [1, 1, 1, 1], { density: 55 }),
    row("uniformity-low", [1, 1, 1, 1], { uniformity: 45 }),
    row("uniformity-high", [1, 1, 1, 1], { uniformity: 55 }),
  ]);
  const before = structuredClone(s);
  const result = adjustmentOptions(s, plan);
  assert.equal(result.reference.id, "base");
  assert.deepEqual(
    result.options
      .flatMap((option) =>
        option.changes.map((change) => `${change.key}:${change.after}`),
      )
      .sort(),
    ["density:40", "density:60", "uniformity:40", "uniformity:60"],
  );
  assert.ok(result.options.every((option) => option.changes.length === 1));
  assert.deepEqual(s, before);
});

test("조절 간격으로 나누어떨어지지 않는 범위 끝 값도 검사하고 소진 시 종료한다", () => {
  const bounded = {
    ...plan,
    scope: Object.fromEntries(
      Object.entries(config).map(([key, value]) => [key, [value, value]]),
    ),
  };
  bounded.scope.density = [47, 58];
  const rows = [
    row("base", [3, 3, 3, 3]),
    row("low", [1, 1, 1, 1], { density: 47 }),
    row("high", [1, 1, 1, 1], { density: 55 }),
  ];
  const result = adjustmentOptions(state(rows), bounded);
  assert.equal(result.options.length, 1);
  assert.equal(result.options[0].recipe.config.density, 58);
  rows.push(row("boundary", [1, 1, 1, 1], { density: 58 }));
  assert.equal(adjustmentOptions(state(rows), bounded).options.length, 0);
});
