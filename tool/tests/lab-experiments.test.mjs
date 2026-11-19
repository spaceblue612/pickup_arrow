import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_CONFIG } from "../lab/generation.mjs";
import {
  assertRunning,
  briefing,
  currentRun,
  lifecycle,
  migrateExperiments,
  selectedExperiment,
} from "../lab/experiments.mjs";
function fixture() {
  const db = { schemaVersion: 2, experiments: [], selectedId: null };
  lifecycle(db, "create", { config: DEFAULT_CONFIG, name: "흐름 평가" });
  return db;
}
function score(experiment, scores, targets) {
  experiment.history.push({
    runId: currentRun(experiment).id,
    scores,
    targets,
    config: DEFAULT_CONFIG,
  });
}
test("단계 종료는 대기 맵을 보존하고 보고서를 고정하며 생성을 차단한다", () => {
  const db = fixture(),
    exp = selectedExperiment(db);
  score(exp, [1, 2, 3, 0]);
  exp.current = { id: "pending", runId: currentRun(exp).id };
  lifecycle(db, "endStage");
  assert.equal(exp.current, null);
  assert.equal(exp.skipped[0].id, "pending");
  assert.throws(() => assertRunning(exp));
  const report = structuredClone(currentRun(exp).report);
  assert.equal(report.items[3].count, 0);
  assert.equal(report.items[3].skipped, 1);
  lifecycle(db, "next", { targets: [1, 2, 3, 1] });
  score(exp, [1, 1, 3, 0], [1, 2, 3, 1]);
  lifecycle(db, "endStage");
  assert.equal(currentRun(exp).report.items[0].agreement, 1);
  assert.equal(currentRun(exp).report.items[1].agreement, 0);
  assert.equal(currentRun(exp).report.items[3].agreement, null);
  lifecycle(db, "reinforce");
  assert.equal(currentRun(exp).phase, 1);
  assert.equal(briefing(exp).evaluated, 0);
  assert.deepEqual(exp.runs[0].report, report);
});
test("다음 단계의 최소 응답과 상태를 검사한다", () => {
  const db = fixture(),
    exp = selectedExperiment(db);
  assert.throws(() => lifecycle(db, "next", { targets: [2, 2, 2, 2] }));
  score(exp, [0, 0, 0, 0]);
  lifecycle(db, "endStage");
  assert.throws(() => lifecycle(db, "next", { targets: [2, 2, 2, 2] }));
});
test("새 실험은 기존 세션을 보존하고 폐기는 취소할 수 있다", () => {
  const db = fixture(),
    first = selectedExperiment(db);
  first.current = { id: "not-lost" };
  lifecycle(db, "create", { config: { ...DEFAULT_CONFIG, density: 20 } });
  assert.equal(first.status, "paused");
  assert.equal(first.current.id, "not-lost");
  const second = selectedExperiment(db);
  assert.equal(second.parentId, first.id);
  lifecycle(db, "discard");
  assert.equal(second.status, "discarded");
  assert.throws(() => lifecycle(db, "reinforce"));
  lifecycle(db, "restore");
  assert.equal(second.status, "completed");
  lifecycle(db, "select", { id: first.id });
  lifecycle(db, "resume");
  assert.equal(first.current.id, "not-lost");
  assertRunning(first);
});
test("기존 평가·대기 보드·미평가 자료를 같은 실험으로 이관한다", () => {
  const legacy = {
    config: DEFAULT_CONFIG,
    history: [{ id: "done", scores: [1, 2, 3, 0] }],
    current: { id: "pending" },
    skipped: [{ id: "skip" }],
  };
  const db = migrateExperiments(legacy),
    exp = selectedExperiment(db);
  assert.equal(exp.history[0].id, "done");
  assert.equal(exp.current.id, "pending");
  assert.equal(exp.skipped[0].runId, exp.runs[0].id);
  assert.equal(migrateExperiments(db), db);
});

test("5점 분포와 목표는 4·5점을 포함하며 보류는 제외한다", () => {
  const db = fixture(),
    exp = selectedExperiment(db);
  score(exp, [5, 4, 3, 0]);
  lifecycle(db, "endStage");
  assert.equal(currentRun(exp).report.scalePoints, 5);
  assert.deepEqual(
    currentRun(exp).report.items[0].distribution,
    [0, 0, 0, 0, 1],
  );
  lifecycle(db, "next", { targets: [5, 4, 3, 2] });
  assert.deepEqual(currentRun(exp).targets, [5, 4, 3, 2]);
});
test("기존 3점 기록을 변환하지 않고 새 5점 회차로 분리한다", () => {
  const db = fixture(),
    exp = selectedExperiment(db);
  exp.runs[0].scalePoints = 3;
  score(exp, [1, 2, 3, 0]);
  exp.current = { id: "pending", runId: exp.runs[0].id, targets: [1, 2, 3, 1] };
  const migrated = migrateExperiments(db);
  assert.equal(migrated.schemaVersion, 3);
  assert.deepEqual(exp.history[0].scores, [1, 2, 3, 0]);
  assert.equal(exp.runs[0].report.scalePoints, 3);
  assert.equal(exp.runs[0].report.items[0].distribution.length, 3);
  assert.equal(currentRun(exp).scalePoints, 5);
  assert.equal(exp.current.id, "pending");
  assert.equal(exp.current.targets, null);
  assert.equal(exp.current.runId, currentRun(exp).id);
  assert.equal(briefing(exp).evaluated, 0);
});

test("실험 전체 메모는 실험별로 저장되고 폐기 후에도 수정할 수 있다", () => {
  const db = fixture(),
    first = selectedExperiment(db);
  lifecycle(db, "comment", {
    id: first.id,
    text: "맵이 작아 분별력이 낮음\n개인 메모",
  });
  assert.equal(first.comment, "맵이 작아 분별력이 낮음\n개인 메모");
  const stamp = first.commentUpdatedAt;
  lifecycle(db, "create", { config: DEFAULT_CONFIG });
  const second = selectedExperiment(db);
  assert.equal(second.comment, "");
  lifecycle(db, "comment", { id: first.id, text: "다음에는 큰 맵으로 비교" });
  assert.equal(second.comment, "");
  assert.equal(first.comment, "다음에는 큰 맵으로 비교");
  assert.ok(stamp);
  lifecycle(db, "discard");
  lifecycle(db, "comment", { id: second.id, text: "폐기 사유: 조건 중복" });
  assert.equal(second.comment, "폐기 사유: 조건 중복");
  assert.throws(() =>
    lifecycle(db, "comment", { id: first.id, text: "x".repeat(10001) }),
  );
  assert.throws(() =>
    lifecycle(db, "comment", { id: "missing", text: "메모" }),
  );
  lifecycle(db, "comment", { id: first.id, text: "" });
  assert.equal(first.comment, "");
});
