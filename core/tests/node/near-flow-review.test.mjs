import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FLOW_REVIEW_CRITERIA,
  flowBoardFingerprint,
  flowWeightKey,
  reviewSchedule,
  flowReviewReport,
  explorationFlowReport,
} from "../../contracts/near-flow-review.mjs";

function completeReview() {
  return {
    criteria: structuredClone(FLOW_REVIEW_CRITERIA),
    excludedBoardHashes: [],
    slots: reviewSchedule().map((slot, i) => ({
      ...slot,
      referenceHash: `reference-${i}`,
      boardHashes: [`reference-${i}`, `candidate-${i}`],
      arms: {
        baseline: { status: "rated", delta: 0 },
        candidate: { status: "rated", delta: slot.requested },
      },
    })),
  };
}
test("여섯 요청을 독립된 30개 판에서 검증하고 통과와 개선을 구분한다", () => {
  const review = completeReview(),
    report = flowReviewReport(review);
  assert.equal(report.total, 30);
  assert.equal(report.candidate.known, 30);
  assert.equal(report.candidate.meanError, 0);
  assert.equal(report.candidate.directionRate, 1);
  assert.equal(report.verdict, "pass");
  assert.equal(report.improvement, "improved");
  for (const slot of review.slots) slot.arms.baseline.delta = slot.requested;
  assert.equal(flowReviewReport(review).verdict, "pass");
  assert.equal(
    flowReviewReport(review).improvement,
    "unconfirmed",
    "초기 설정과 같으면 개선이라고 주장하지 않는다",
  );
});
test("반복 판·탐색에서 본 판·요청 단계 부족은 표본 수를 부풀리지 않는다", () => {
  for (const change of [
    (review) => {
      review.slots[1].referenceHash = review.slots[0].referenceHash;
    },
    (review) => {
      review.excludedBoardHashes.push(review.slots[0].boardHashes[1]);
    },
    (review) => {
      review.slots[0].arms.candidate.status = "skipped";
    },
    (review) => {
      review.slots[0].requested = 3;
    },
    (review) => {
      review.slots[1].boardHashes.push(review.slots[0].boardHashes[1]);
    },
  ]) {
    const review = completeReview();
    change(review);
    assert.equal(flowReviewReport(review).verdict, "insufficient");
  }
});
test("평가 없음과 후보 선택 실패를 구분하고 실패를 오차에서 숨기지 않는다", () => {
  const empty = { criteria: FLOW_REVIEW_CRITERIA, slots: reviewSchedule() };
  assert.equal(flowReviewReport(empty).candidate.meanError, null);
  const review = completeReview();
  for (const slot of review.slots) slot.arms.candidate.status = "unavailable";
  const report = flowReviewReport(review);
  assert.equal(report.verdict, "fail");
  assert.equal(report.candidate.meanError, 6);
  assert.equal(report.candidate.availability, 0);
});
test("전체 평균이 좋아도 특정 요청 단계가 실패하면 통과시키지 않는다", () => {
  const review = completeReview();
  const target = review.slots.filter((slot) => slot.requested === 1);
  for (const slot of target.slice(0, 3)) slot.arms.candidate.delta = -1;
  const report = flowReviewReport(review);
  assert.ok(report.candidate.directionRate >= 0.8);
  assert.ok(report.candidate.meanError <= 0.75);
  assert.equal(report.verdict, "fail");
});
test("반복 보류로 어려운 사례를 숨길 수 없다", () => {
  const review = completeReview();
  for (let i = 0; i < 10; i++)
    review.slots.push({
      index: 30 + i,
      requested: 1,
      referenceHash: `skip-${i}`,
      boardHashes: [`skip-${i}`],
      arms: {
        baseline: { status: "skipped" },
        candidate: { status: "skipped" },
      },
    });
  assert.equal(flowReviewReport(review).verdict, "fail");
});
test("각 설정 표본이 따로 충분해도 같은 판의 대응 비교가 부족하면 자료 부족이다", () => {
  const review = completeReview();
  for (const slot of review.slots.slice(0, 6))
    slot.arms.baseline.status = "skipped";
  for (const slot of review.slots.slice(6, 12))
    slot.arms.candidate.status = "skipped";
  for (const [i, requested] of review.criteria.requests.entries())
    review.slots.push({
      index: 30 + i,
      requested,
      referenceHash: `extra-${i}`,
      boardHashes: [`extra-${i}`],
      arms: {
        baseline: { status: "rated", delta: requested },
        candidate: { status: "rated", delta: requested },
      },
    });
  const report = flowReviewReport(review);
  assert.equal(report.baseline.known, 30);
  assert.equal(report.candidate.known, 30);
  assert.equal(report.paired, 24);
  assert.equal(report.verdict, "insufficient");
});
test("기하가 같은 판은 ID나 배열 순서가 달라도 같은 판이다", () => {
  const board = {
    grid_size: [10, 10],
    blocked_cells: [],
    arrows: [
      {
        id: "a",
        direction: "LEFT",
        cells: [
          [2, 2],
          [3, 2],
        ],
      },
      {
        id: "b",
        direction: "UP",
        cells: [
          [5, 5],
          [5, 6],
        ],
      },
    ],
  };
  const renamed = structuredClone(board);
  renamed.arrows.reverse();
  renamed.arrows.forEach((arrow) => {
    arrow.id += "changed";
  });
  assert.equal(flowBoardFingerprint(board), flowBoardFingerprint(renamed));
  assert.equal(
    flowWeightKey({ runs: 82, bends: 84 }),
    flowWeightKey({ runs: 41, bends: 42 }),
  );
});
test("탐색 재평가는 독립 판 수를 늘리지 않고 불일치로 표시한다", () => {
  const pools = [
    {
      id: "pool",
      config: { density: 65 },
      count: 8,
      candidates: [{ boardHash: "one" }],
    },
  ];
  const trial = {
    id: "t",
    poolId: "pool",
    createdAt: "1",
    requested: 2,
    weights: { runs: 70, bends: 30 },
    evaluation: { delta: 1 },
  };
  const rows = explorationFlowReport(pools, [
    trial,
    { ...trial, id: "repeat", createdAt: "2", evaluation: { delta: -1 } },
    { ...trial, id: "holdout", reviewId: "review" },
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].references, 1);
  assert.equal(rows[0].repeats, 1);
  assert.equal(rows[0].disagreements, 1);
  assert.equal(rows[0].known, 1);
});
