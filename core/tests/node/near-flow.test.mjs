import { test } from "node:test";
import assert from "node:assert/strict";
import {
  measureNearFlow,
  flowScore,
  selectFlowCandidate,
} from "../../contracts/near-flow.mjs";

const board = (paths) => ({
  id: "TEST",
  grid_size: [30, 20],
  blocked_cells: [],
  arrows: paths.map((cells, i) => ({
    id: `A${i}`,
    head_cell: cells[0],
    cells,
    direction: "LEFT",
  })),
});
const line = (x, y, length) => Array.from({ length }, (_, i) => [x + i, y]);
const weights = { runs: 70, bends: 30 };

test("가까운 한 몸통을 연속해서 따라가는 구간만 측정한다", () => {
  const together = measureNearFlow(board([line(2, 2, 6), line(2, 3, 6)]));
  assert.equal(together.runRatio, 1);
  assert.equal(together.bendRatio, 0);
  assert.equal(
    measureNearFlow(board([line(2, 2, 6), line(2, 6, 6)])).runRatio,
    0,
  );
  const scattered = measureNearFlow(
    board([line(2, 2, 8), line(2, 3, 2), line(5, 3, 2), line(8, 3, 2)]),
  );
  assert.equal(
    scattered.runRatio,
    0,
    "짧은 이웃 여러 개를 하나의 긴 동행으로 세지 않는다",
  );
});
test("굴곡을 함께 따라가는 흐름과 동일 모양을 감점하지 않는다", () => {
  const shape = [
    [2, 2],
    [3, 2],
    [4, 2],
    [5, 2],
    [5, 3],
    [5, 4],
    [5, 5],
  ];
  const following = shape.map(([x, y]) => [x - 1, y + 1]);
  const metric = measureNearFlow(board([shape, following]));
  assert.equal(metric.runRatio, 1);
  assert.equal(metric.bendRatio, 1);
  assert.equal(flowScore(metric, weights), 100);
  const reversed = measureNearFlow(board([shape, [...following].reverse()]));
  assert.equal(
    reversed.bendRatio,
    1,
    "머리 방향과 무관하게 몸통 흐름을 측정한다",
  );
});
test("변화 단계는 후보 순위를 따르며 같은 방향의 후보가 없으면 선택하지 않는다", () => {
  const candidates = [0.5, 0.6, 0.7, 0.8, 0.4, 0.3, 0.2].map((runRatio) => ({
    flow: { runRatio, bendRatio: 0 },
  }));
  assert.equal(selectFlowCandidate(candidates, weights, 1).selectedIndex, 1);
  assert.equal(selectFlowCandidate(candidates, weights, 3).selectedIndex, 3);
  assert.equal(selectFlowCandidate(candidates, weights, -3).selectedIndex, 6);
  assert.equal(
    selectFlowCandidate(candidates.slice(0, 4), weights, -1).selectedIndex,
    null,
  );
  assert.throws(() => selectFlowCandidate(candidates, weights, 0));
  assert.throws(() => flowScore(candidates[0].flow, { runs: 0, bends: 0 }));
});
test("실제 점유율이 3%p 넘게 다른 후보는 선택에서 제외한다", () => {
  const candidates = [0.5, 0.9, 0.7].map((runRatio, i) => ({
    flow: { runRatio, bendRatio: 0 },
    features: { values: { occupancy_ratio: [0.6, 0.8, 0.61][i] } },
  }));
  assert.equal(selectFlowCandidate(candidates, weights, 3).selectedIndex, 2);
});
