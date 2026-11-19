import { hash } from "./content-hash.mjs";
import { checkFlowWeights } from "./near-flow.mjs";

export function flowBoardFingerprint(board) {
  const ordered = (values) =>
    values.map((value) => JSON.stringify(value)).sort();
  return hash({
    grid: board.grid_size,
    blocked: ordered(board.blocked_cells),
    arrows: ordered(
      board.arrows.map((arrow) => [arrow.direction, arrow.cells]),
    ),
  });
}
export const flowCandidateFamily = (candidate) =>
  candidate.familyHash ??
  (candidate.board
    ? flowBoardFingerprint(candidate.board)
    : candidate.boardHash);

export const FLOW_REVIEW_CRITERIA = Object.freeze({
  version: "near-flow-review/v1",
  requests: [-3, -2, -1, 1, 2, 3],
  perRequest: 5,
  minimumDirectionRate: 0.8,
  maximumMeanError: 0.75,
  minimumWithinOneRate: 0.9,
  minimumAvailability: 0.9,
  maximumSkipRate: 0.2,
  minimumStepDirectionRate: 0.6,
  maximumStepMeanError: 1.2,
  minimumImprovementError: 0.25,
  minimumImprovementDirection: 0.1,
});

export function flowWeightKey(weights) {
  checkFlowWeights(weights);
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const divisor = gcd(weights.runs, weights.bends);
  return `${weights.runs / divisor}:${weights.bends / divisor}`;
}

export function reviewSchedule(criteria = FLOW_REVIEW_CRITERIA) {
  return Array.from({ length: criteria.perRequest }, (_, repeat) =>
    criteria.requests.map((requested) => ({
      index:
        repeat * criteria.requests.length +
        criteria.requests.indexOf(requested),
      requested,
      arms: null,
    })),
  ).flat();
}

const mean = (values) =>
  values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : null;
function summarize(rows) {
  const known = rows.filter(
    (row) => row.status === "rated" || row.status === "unavailable",
  );
  const rated = known.filter((row) => row.status === "rated");
  return {
    known: known.length,
    rated: rated.length,
    unavailable: known.length - rated.length,
    directionRate: mean(
      known.map((row) =>
        row.status === "rated" &&
        Math.sign(row.delta) === Math.sign(row.requested)
          ? 1
          : 0,
      ),
    ),
    // Unavailable selections count as six steps of error, rather than disappearing from accuracy.
    meanError: mean(
      known.map((row) =>
        row.status === "rated" ? Math.abs(row.delta - row.requested) : 6,
      ),
    ),
    withinOneRate: mean(
      known.map((row) =>
        row.status === "rated" && Math.abs(row.delta - row.requested) <= 1
          ? 1
          : 0,
      ),
    ),
    availability: mean(known.map((row) => (row.status === "rated" ? 1 : 0))),
  };
}

export function explorationFlowReport(pools, trials) {
  const byPool = new Map(pools.map((pool) => [pool.id, pool]));
  const groups = new Map();
  for (const trial of [...trials].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  )) {
    if (trial.reviewId || !trial.evaluation || trial.evaluation.skipped)
      continue;
    const pool = byPool.get(trial.poolId);
    if (!pool?.candidates[0]?.boardHash) continue;
    const scope = {
      config: pool.config,
      count: pool.count,
      engineVersion: pool.engineVersion,
      version: pool.version,
      spec: pool.spec,
      selectionVersion: trial.selectionVersion,
    };
    const key = hash({ scope, weights: flowWeightKey(trial.weights) });
    if (!groups.has(key))
      groups.set(key, {
        key,
        scope,
        weights: trial.weights,
        weightKey: flowWeightKey(trial.weights),
        rows: [],
        seen: new Map(),
        repeats: 0,
        disagreements: 0,
        families: new Set(),
      });
    const group = groups.get(key),
      reference = flowCandidateFamily(pool.candidates[0]);
    const observation = `${reference}:${trial.requested}`;
    if (group.seen.has(observation)) {
      group.repeats++;
      if (group.seen.get(observation) !== trial.evaluation.delta)
        group.disagreements++;
      continue;
    }
    group.seen.set(observation, trial.evaluation.delta);
    group.families.add(reference);
    group.rows.push({
      status: "rated",
      delta: trial.evaluation.delta,
      requested: trial.requested,
    });
  }
  return [...groups.values()]
    .map((group) => ({
      key: group.key,
      scope: group.scope,
      weights: group.weights,
      weightKey: group.weightKey,
      references: group.families.size,
      repeats: group.repeats,
      disagreements: group.disagreements,
      ...summarize(group.rows),
    }))
    .sort((a, b) => b.references - a.references || a.meanError - b.meanError);
}

export function flowReviewReport(review) {
  const criteria = review.criteria;
  const arms = {};
  const excluded = new Set(review.excludedBoardHashes ?? []),
    seenReferences = new Set(),
    seenBoards = new Set();
  let invalidFamilies = 0;
  const validSlots = review.slots.map((slot) => {
    if (!slot.arms) return { ...slot, eligible: false };
    const reference = slot.referenceHash;
    const valid =
      Boolean(reference) &&
      !seenReferences.has(reference) &&
      !(slot.boardHashes ?? [reference]).some(
        (value) => excluded.has(value) || seenBoards.has(value),
      );
    if (valid) {
      seenReferences.add(reference);
      for (const board of slot.boardHashes ?? [reference])
        seenBoards.add(board);
    } else invalidFamilies++;
    return { ...slot, eligible: valid };
  });
  for (const arm of ["baseline", "candidate"]) {
    const rows = validSlots
      .filter((slot) => slot.eligible)
      .map((slot) => ({ requested: slot.requested, ...slot.arms[arm] }));
    const overall = summarize(rows);
    const steps = criteria.requests.map((requested) => ({
      requested,
      ...summarize(rows.filter((row) => row.requested === requested)),
    }));
    const completedRows = rows.filter((row) => row.status !== "pending");
    const skipRate = completedRows.length
      ? completedRows.filter((row) => row.status === "skipped").length /
        completedRows.length
      : null;
    const complete = steps.every((step) => step.known >= criteria.perRequest);
    const enough =
      complete &&
      overall.known >= criteria.requests.length * criteria.perRequest;
    const checks = [
      {
        label: "독립 검증 비교",
        actual: overall.known,
        target: criteria.requests.length * criteria.perRequest,
        pass: enough,
      },
      {
        label: "요청 방향 일치율",
        actual: overall.directionRate,
        target: criteria.minimumDirectionRate,
        pass:
          overall.directionRate !== null &&
          overall.directionRate >= criteria.minimumDirectionRate,
      },
      {
        label: "평균 단계 오차",
        actual: overall.meanError,
        target: criteria.maximumMeanError,
        pass:
          overall.meanError !== null &&
          overall.meanError <= criteria.maximumMeanError,
      },
      {
        label: "1단계 이내 일치율",
        actual: overall.withinOneRate,
        target: criteria.minimumWithinOneRate,
        pass:
          overall.withinOneRate !== null &&
          overall.withinOneRate >= criteria.minimumWithinOneRate,
      },
      {
        label: "비교 판 선택 성공률",
        actual: overall.availability,
        target: criteria.minimumAvailability,
        pass:
          overall.availability !== null &&
          overall.availability >= criteria.minimumAvailability,
      },
      {
        label: "판단 보류율",
        actual: skipRate,
        target: criteria.maximumSkipRate,
        pass: skipRate !== null && skipRate <= criteria.maximumSkipRate,
      },
      {
        label: "각 요청 단계별 방향·오차",
        actual: null,
        target: null,
        pass: steps.every(
          (step) =>
            step.known >= criteria.perRequest &&
            step.directionRate >= criteria.minimumStepDirectionRate &&
            step.meanError <= criteria.maximumStepMeanError,
        ),
      },
    ];
    arms[arm] = {
      ...overall,
      skipRate,
      steps,
      checks,
      verdict: !enough
        ? "insufficient"
        : checks.every((check) => check.pass)
          ? "pass"
          : "fail",
    };
  }
  const paired = validSlots.filter(
    (slot) =>
      slot.eligible &&
      ["baseline", "candidate"].every((arm) =>
        ["rated", "unavailable"].includes(slot.arms[arm].status),
      ),
  );
  const baseline = summarize(
    paired.map((slot) => ({
      requested: slot.requested,
      ...slot.arms.baseline,
    })),
  );
  const candidate = summarize(
    paired.map((slot) => ({
      requested: slot.requested,
      ...slot.arms.candidate,
    })),
  );
  const pairedSteps = criteria.requests.map((requested) => ({
    requested,
    count: paired.filter((slot) => slot.requested === requested).length,
  }));
  const pairedEnough = pairedSteps.every(
    (step) => step.count >= criteria.perRequest,
  );
  const errorReduction =
    baseline.meanError === null
      ? null
      : baseline.meanError - candidate.meanError;
  const directionGain =
    baseline.directionRate === null
      ? null
      : candidate.directionRate - baseline.directionRate;
  const improvement = !pairedEnough
    ? "insufficient"
    : errorReduction >= -1e-9 &&
        directionGain >= -1e-9 &&
        (errorReduction >= criteria.minimumImprovementError ||
          directionGain >= criteria.minimumImprovementDirection)
      ? "improved"
      : "unconfirmed";
  const unresolved = review.slots.filter(
    (slot) =>
      !slot.arms ||
      ["baseline", "candidate"].some(
        (arm) => slot.arms[arm].status === "pending",
      ),
  );
  const next = unresolved[0];
  return {
    criteria,
    baseline: arms.baseline,
    candidate: arms.candidate,
    paired: paired.length,
    pairedSteps,
    errorReduction,
    directionGain,
    improvement,
    invalidFamilies,
    total: review.slots.length,
    completed: review.slots.length - unresolved.length,
    finished: unresolved.length === 0,
    verdict: !pairedEnough ? "insufficient" : arms.candidate.verdict,
    nextRequested: next?.requested ?? null,
    unknown: validSlots.filter(
      (slot) =>
        slot.eligible &&
        ["baseline", "candidate"].some(
          (arm) => slot.arms[arm].status === "skipped",
        ),
    ).length,
  };
}
