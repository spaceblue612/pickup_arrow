import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { FlowLabService } from "../flow-lab/service.mjs";
import { flowReviewReport } from "../../core/contracts/near-flow-review.mjs";

const config = {
  width: 40,
  height: 30,
  density: 30,
  uniformity: 50,
  minLength: 2,
  maxLength: 10,
};
async function fixture() {
  const directory = await mkdtemp(path.join(tmpdir(), "flow-review-"));
  const engine = {
    version: "fixture-review",
    async generate(_recipe, seed, signal) {
      if (signal.aborted) throw Error("생성을 취소했습니다.");
      const family = Math.floor(seed / 4),
        xOffset = family % 27,
        yOffset = (Math.floor(family / 27) % 2) * 13;
      const variant = (seed + family) % 4;
      const ys = [
        [2, 6, 9, 12],
        [2, 3, 9, 12],
        [2, 3, 4, 12],
        [2, 3, 4, 5],
      ][variant];
      const arrows = ys.map((y, i) => {
        const cells = Array.from({ length: 6 }, (_, x) => [
          x + 2 + xOffset,
          y + yOffset,
        ]);
        return {
          id: `${seed}-${i}`,
          cells,
          head_cell: cells[0],
          direction: "LEFT",
        };
      });
      return {
        stage: { id: "TEST", grid_size: [40, 30], blocked_cells: [], arrows },
        analysis: { has_complete_solution: true },
        status: "success",
      };
    },
  };
  const service = await new FlowLabService({ directory, engine }).init();
  await service.createPool({ config, seed: 40, count: 4 });
  return { service, engine };
}
test("검증 조건을 고정하고 새 판으로 양쪽 설정을 평가하며 정해진 횟수에서 종료한다", async () => {
  const { service, engine } = await fixture();
  await service.startReview({ weights: { runs: 70, bends: 30 } });
  const reviewId = service.selection.reviewId;
  const before = await service.record("reviews", reviewId);
  assert.equal(before.slots.length, 30);
  assert.ok(before.excludedBoardHashes.length);
  await assert.rejects(
    service.createPool({ config, seed: 2, count: 4 }),
    /고정/,
  );
  await assert.rejects(
    service.compare({ weights: { runs: 90, bends: 10 }, requested: 1 }),
    /고정/,
  );
  let count = 0;
  while (
    (await service.record("reviews", reviewId)).status === "active" &&
    count++ < 65
  ) {
    await service.nextReview();
    const view = await service.view();
    if (view.trial?.reviewId === reviewId && !view.trial.evaluation)
      await service.evaluate({
        trialId: view.trial.id,
        delta: view.trial.requested,
      });
  }
  const view = await service.view();
  assert.ok(count <= 30, "같은 비교라면 한 번의 평가를 두 설정에 공유한다");
  assert.notEqual(view.review.status, "active");
  assert.equal(view.reviewReport.finished, true);
  assert.equal(
    view.reviewReport.improvement,
    "unconfirmed",
    "같은 설정은 개선으로 세지 않는다",
  );
  assert.equal(
    view.assessment.length,
    0,
    "검증 자료를 탐색 통계에 섞지 않는다",
  );
  const reopened = await new FlowLabService({
    directory: service.directory,
    engine,
  }).init();
  assert.equal((await reopened.view()).review.id, reviewId);
  assert.equal((await reopened.exportData()).reviewReports.length, 1);
  await assert.rejects(reopened.nextReview(), /종료/);
});
test("자료 부족과 기준 미달을 구분하고 보류한 단계만 추가 검증한다", async () => {
  const { service } = await fixture();
  await service.startReview({ weights: { runs: 100, bends: 0 } });
  const review = await service.record("reviews", service.selection.reviewId);
  review.slots = review.slots.map((slot, i) => ({
    ...slot,
    referenceHash: `unseen-${i}`,
    boardHashes: [`unseen-${i}`],
    arms: {
      baseline: { status: "rated", delta: slot.requested },
      candidate: { status: "rated", delta: slot.requested },
    },
  }));
  review.slots[0].arms.candidate.status = "skipped";
  review.status = "insufficient";
  await writeFile(
    path.join(service.directory, "reviews", review.id + ".json"),
    JSON.stringify(review),
  );
  assert.equal(flowReviewReport(review).verdict, "insufficient");
  await service.extendReview();
  const extended = await service.record("reviews", review.id);
  assert.equal(extended.slots.length, 31);
  assert.equal(extended.slots[30].requested, review.slots[0].requested);
  assert.equal(extended.status, "active");
  assert.deepEqual(extended.weights, review.weights);
  assert.deepEqual(extended.criteria, review.criteria);
});
test("후보가 없더라도 실패를 기록하고 검증 진행이 멈추지 않는다", async () => {
  const { service } = await fixture();
  await service.startReview({ weights: { runs: 70, bends: 30 } });
  service.engine.generate = async () => {
    throw Error("fixture generation failure");
  };
  for (let i = 0; i < 30; i++) await service.nextReview();
  const view = await service.view();
  assert.equal(view.review.status, "fail");
  assert.equal(view.reviewReport.candidate.unavailable, 30);
  assert.equal(view.reviewReport.candidate.meanError, 6);
});
test("사람 평가는 저장됐지만 검증 진행 저장이 끊겨도 재실행에서 복원한다", async () => {
  const { service, engine } = await fixture();
  await service.startReview({ weights: { runs: 70, bends: 30 } });
  let view;
  for (let i = 0; i < 6; i++) {
    await service.nextReview();
    view = await service.view();
    if (view.trial?.reviewId && !view.trial.evaluation) break;
  }
  assert.ok(view.trial?.reviewId);
  const trial = await service.record("trials", view.trial.id);
  trial.evaluation = {
    at: new Date().toISOString(),
    delta: trial.requested,
    skipped: false,
    note: "저장 후 중단",
  };
  await writeFile(
    path.join(service.directory, "trials", trial.id + ".json"),
    JSON.stringify(trial),
  );
  const reopened = await new FlowLabService({
    directory: service.directory,
    engine,
  }).init();
  const restored = await reopened.view();
  const slot = restored.review.slots[trial.reviewSlot];
  assert.equal(slot.arms.baseline.status, "rated");
  assert.equal(slot.arms.candidate.status, "rated");
  assert.ok(restored.reviewReport.paired > 0);
});
