import { test } from "node:test";
import assert from "node:assert/strict";
import { validScores } from "../lab/rating-scale.mjs";
test("5단계 점수와 별도 보류만 받고 목표에는 보류를 허용하지 않는다", () => {
  assert.equal(validScores([5, 4, 1, 0]), true);
  for (const values of [
    [6, 1, 2, 3],
    [-1, 1, 2, 3],
    [1.5, 2, 3, 4],
    [1, 2, 3],
  ])
    assert.equal(validScores(values), false);
  assert.equal(validScores([1, 2, 3, 0], 5, false), false);
  assert.equal(validScores([1, 2, 4, 5], 5, false), true);
});
