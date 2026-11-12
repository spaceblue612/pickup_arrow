import { SCALE_POINTS, validScores } from "./rating-scale.mjs";
import { randomUUID } from "node:crypto";
import { DEFAULT_CONFIG, generationRequest } from "./generation.mjs";
const now = () => new Date().toISOString();
const run = (phase) => ({
  id: randomUUID(),
  phase,
  scalePoints: SCALE_POINTS,
  status: "running",
  startedAt: now(),
});
export function createExperiment(config, name, parentId = null) {
  return {
    id: randomUUID(),
    name: String(name || "새 실험")
      .trim()
      .slice(0, 100),
    parentId,
    comment: "",
    createdAt: now(),
    status: "running",
    config: generationRequest(config).config,
    current: null,
    history: [],
    skipped: [],
    runs: [run(1)],
  };
}
export function migrateExperiments(data) {
  if (data?.schemaVersion === 3) return data;
  if (data?.schemaVersion === 2) {
    for (const experiment of data.experiments) {
      for (const segment of experiment.runs) {
        segment.scalePoints = 3;
        if (segment.report) segment.report.scalePoints = 3;
      }
      const previous = currentRun(experiment);
      if (
        previous.status === "running" &&
        ["running", "paused"].includes(experiment.status)
      ) {
        previous.status = "closed";
        previous.endedAt = now();
        previous.report = briefing(experiment, previous);
        const next = run(1);
        next.reason = "5단계 평가로 변경";
        experiment.runs.push(next);
        if (experiment.current) {
          experiment.current = {
            ...experiment.current,
            sourceRunId: previous.id,
            runId: next.id,
            targets: null,
            scalePoints: SCALE_POINTS,
          };
        }
      }
    }
    data.schemaVersion = 3;
    return data;
  }
  const experiment = createExperiment(
    data?.config ?? DEFAULT_CONFIG,
    "이전 실험 기록",
  );
  Object.assign(experiment, {
    current: data?.current ?? null,
    history: data?.history ?? [],
    skipped: data?.skipped ?? [],
  });
  experiment.runs[0].scalePoints = 3;
  const runId = experiment.runs[0].id;
  for (const row of [
    ...experiment.history,
    ...experiment.skipped,
    ...(experiment.current ? [experiment.current] : []),
  ])
    row.runId = runId;
  return migrateExperiments({
    schemaVersion: 2,
    selectedId: experiment.id,
    experiments: [experiment],
  });
}
export function selectedExperiment(db) {
  return db.experiments.find((item) => item.id === db.selectedId) ?? null;
}
export function currentRun(experiment) {
  return experiment?.runs.at(-1) ?? null;
}
export function briefing(experiment, segment = currentRun(experiment)) {
  const rows = experiment.history.filter((item) => item.runId === segment.id);
  const items = [0, 1, 2, 3].map((index) => {
    const values = rows
      .map((row) => row.scores[index])
      .filter((value) => value > 0);
    const paired = rows.filter(
      (row) => row.scores[index] > 0 && row.targets?.[index],
    );
    return {
      count: values.length,
      skipped: rows.length - values.length,
      distribution: Array.from(
        { length: segment.scalePoints ?? 3 },
        (_, i) => i + 1,
      ).map((score) => values.filter((value) => value === score).length),
      mean: values.length
        ? values.reduce((a, b) => a + b, 0) / values.length
        : null,
      targetCount: paired.length,
      agreement: paired.length
        ? paired.filter((row) => row.scores[index] === row.targets[index])
            .length / paired.length
        : null,
    };
  });
  const configs = new Set(
    rows.map((row) => JSON.stringify(row.config ?? row.placement ?? null)),
  ).size;
  return {
    phase: segment.phase,
    scalePoints: segment.scalePoints ?? 3,
    evaluated: rows.length,
    omitted: experiment.skipped.filter((item) => item.runId === segment.id)
      .length,
    conditionCount: configs,
    items,
    inferenceAvailable: false,
    createdAt: now(),
  };
}
function holdCurrent(experiment, reason) {
  if (experiment.current)
    experiment.skipped.push({
      ...experiment.current,
      skippedAt: now(),
      reason,
    });
  experiment.current = null;
}
function closeRun(experiment) {
  const segment = currentRun(experiment);
  holdCurrent(experiment, "단계 종료");
  if (segment.status === "running") {
    segment.status = "closed";
    segment.endedAt = now();
    segment.report = briefing(experiment, segment);
  }
}
export function assertRunning(experiment) {
  if (
    !experiment ||
    experiment.status !== "running" ||
    currentRun(experiment)?.status !== "running"
  )
    throw Error(
      "진행 중인 실험 단계가 없습니다. 실험을 시작하거나 다음 진행을 선택해 주세요.",
    );
}
export function lifecycle(db, action, payload = {}) {
  let experiment = selectedExperiment(db);
  if (action === "comment") {
    const target = db.experiments.find((item) => item.id === payload.id);
    if (!target) throw Error("메모를 저장할 실험을 찾을 수 없습니다.");
    if (typeof payload.text !== "string" || payload.text.length > 10000)
      throw Error("실험 메모는 10,000자 이내로 입력해 주세요.");
    target.comment = payload.text;
    target.commentUpdatedAt = now();
    return;
  }
  if (action === "select") {
    if (!db.experiments.some((item) => item.id === payload.id))
      throw Error("실험을 찾을 수 없습니다.");
    db.selectedId = payload.id;
    return;
  }
  if (action === "create") {
    const next = createExperiment(
      payload.config,
      payload.name,
      experiment?.id ?? null,
    );
    if (experiment?.status === "running") experiment.status = "paused";
    db.experiments.push(next);
    db.selectedId = next.id;
    return;
  }
  if (!experiment) throw Error("선택한 실험이 없습니다.");
  if (action === "restore") {
    if (experiment.status !== "discarded")
      throw Error("폐기한 실험만 복원할 수 있습니다.");
    experiment.status = "completed";
    return;
  }
  if (experiment.status === "discarded")
    throw Error("폐기한 실험은 복원 후 사용할 수 있습니다.");
  if (action === "resume") {
    if (
      experiment.status !== "paused" ||
      currentRun(experiment).status !== "running"
    )
      throw Error("이어갈 단계가 없습니다.");
    experiment.status = "running";
    return;
  }
  if (action === "endStage") {
    assertRunning(experiment);
    closeRun(experiment);
    return;
  }
  if (action === "finish" || action === "discard") {
    closeRun(experiment);
    experiment.status = action === "finish" ? "completed" : "discarded";
    experiment.endedAt = now();
    return;
  }
  if (action === "next" || action === "reinforce") {
    if (currentRun(experiment).status !== "closed")
      throw Error("현재 단계를 먼저 종료해 주세요.");
    if (action === "next") {
      if (currentRun(experiment).phase !== 1)
        throw Error("1단계 종료 후 2단계로 이동할 수 있습니다.");
      if (
        !experiment.history.some(
          (row) =>
            row.runId === currentRun(experiment).id &&
            row.scores.some((value) => value > 0),
        )
      )
        throw Error("판단 보류를 제외한 평가를 먼저 남겨 주세요.");
      if (
        !Array.isArray(payload.targets) ||
        payload.targets.length !== 4 ||
        !validScores(payload.targets, SCALE_POINTS, false)
      )
        throw Error("네 항목의 목표 점수를 선택해 주세요.");
    }
    const segment = run(action === "next" ? 2 : 1);
    if (action === "next") segment.targets = [...payload.targets];
    experiment.runs.push(segment);
    experiment.status = "running";
    return;
  }
  throw Error("지원하지 않는 실험 작업입니다.");
}
export function experimentView(db) {
  const experiment = selectedExperiment(db);
  return {
    ...(experiment ?? { current: null, history: [], config: DEFAULT_CONFIG }),
    segment: currentRun(experiment),
    report: experiment
      ? (currentRun(experiment).report ?? briefing(experiment))
      : null,
    experiments: db.experiments.map((item) => ({
      id: item.id,
      name: item.name,
      status: item.status,
      phase: currentRun(item).phase,
      evaluated: item.history.length,
    })),
  };
}
