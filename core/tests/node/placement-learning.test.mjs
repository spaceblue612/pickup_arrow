import { test } from "node:test";
import assert from "node:assert/strict";
import {
  measureFeatures,
  constantRule,
  predictRule,
  validateRule,
  enumerateRecipes,
} from "../../contracts/placement-learning.mjs";
import { boardFamily, hash } from "../../contracts/content-hash.mjs";
const stage = {
  id: "STAGE-TEST",
  grid_size: [6, 6],
  blocked_cells: [],
  arrows: [
    {
      id: "A",
      head_cell: [1, 1],
      cells: [
        [1, 1],
        [2, 1],
        [3, 1],
      ],
      direction: "LEFT",
    },
    {
      id: "B",
      head_cell: [3, 2],
      cells: [
        [3, 2],
        [2, 2],
        [1, 2],
      ],
      direction: "RIGHT",
    },
  ],
};
test("몸통 축이 같으면 반대 화살촉도 평행 흐름으로 측정한다", () => {
  const f = measureFeatures(stage, {
    dependency_depth: 2,
    initial_extractable_ratio: 0.5,
  });
  assert.equal(f.values.local_parallel_ratio, 1);
  assert.equal(f.values.occupancy_ratio, 6 / 36);
  assert.equal(f.values.head_body_crowding, 2);
  assert.equal(f.values.mean_length, 3);
  assert.equal(f.values.turns_per_step, 0);
});
test("계산할 수 없는 특징을 0으로 채우지 않는다", () => {
  const f = measureFeatures({ ...stage, arrows: [stage.arrows[0]] });
  assert.equal(f.values.local_parallel_ratio, null);
  assert.equal(f.values.dependency_depth, null);
  const rule = constantRule();
  rule.items[0].terms = [{ featureId: "local_parallel_ratio", weight: 1 }];
  assert.equal(predictRule(rule, f)[0], null);
});
test("5점 규칙과 잘못된 가중치·경계를 구분한다", () => {
  const f = measureFeatures(stage);
  assert.deepEqual(predictRule(constantRule([1, 2, 4, 5]), f), [1, 2, 4, 5]);
  const r = constantRule();
  r.items[0].thresholds = [1, 1, 2, 3];
  assert.throws(() => validateRule(r));
  r.items[0].thresholds = [1, 2, 3, 4];
  r.items[0].terms = [{ featureId: "not_real", weight: 2 }];
  assert.throws(() => validateRule(r));
});
test("보드 ID·화살 ID 변경과 좌우 반사는 같은 계열로 묶는다", () => {
  const mirrored = {
    ...stage,
    id: "OTHER",
    arrows: stage.arrows.map((a) => ({
      ...a,
      id: "new" + a.id,
      direction: a.direction === "LEFT" ? "RIGHT" : "LEFT",
      head_cell: [7 - a.head_cell[0], a.head_cell[1]],
      cells: a.cells.map(([x, y]) => [7 - x, y]),
    })),
  };
  assert.equal(boardFamily(stage), boardFamily(mirrored));
  assert.notEqual(hash(stage), hash(mirrored));
});
test("배치 후보 열거는 한도와 범위가 고정된 결정적 절차다", () => {
  const config = {
      width: 12,
      height: 10,
      density: 40,
      uniformity: 0,
      minLength: 2,
      maxLength: 8,
    },
    scope = Object.fromEntries(
      Object.entries(config).map(([k, v]) => [k, [v, v]]),
    );
  scope.density = [20, 60];
  const policy = {
    schemaVersion: 1,
    entries: [
      {
        targets: [
          [1, 5],
          [1, 5],
          [1, 5],
          [1, 5],
        ],
        priority: 0,
        recipe: {
          behavior: "random_fill/v1",
          config,
          companions: 2,
          spacing: 1,
        },
      },
    ],
  };
  const a = enumerateRecipes(policy, [3, 3, 3, 3], scope, 4);
  assert.equal(a.length, 4);
  assert.deepEqual(a, enumerateRecipes(policy, [3, 3, 3, 3], scope, 4));
  assert.equal(a[1].config.density, 30);
  assert.throws(() => enumerateRecipes(policy, [3, 3, 3, 3], scope, 0));
});

test("배치 가능한 칸이 없으면 점유율을 0이나 NaN으로 만들지 않는다", () => {
  const empty = {
    id: "STAGE-EMPTY",
    grid_size: [4, 4],
    arrows: [],
    blocked_cells: Array.from({ length: 16 }, (_, i) => [
      (i % 4) + 1,
      Math.floor(i / 4) + 1,
    ]),
  };
  assert.equal(measureFeatures(empty).values.occupancy_ratio, null);
});
