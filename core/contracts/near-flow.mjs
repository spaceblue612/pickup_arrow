import { checkStage } from "./stage.mjs";

// Experimental measurements, deliberately separate from the editor's flowSimilarity.
export const NEAR_FLOW_VERSION = "near-flow/v1";
export const NEAR_FLOW_SPEC = Object.freeze({
  radius: 2,
  minimumRun: 3,
  occupancyTolerance: 0.03,
});
export const DEFAULT_FLOW_WEIGHTS = Object.freeze({ runs: 70, bends: 30 });

export function checkFlowWeights(weights) {
  if (
    !weights ||
    Object.keys(weights).length !== 2 ||
    Object.keys(DEFAULT_FLOW_WEIGHTS).some(
      (key) =>
        !Number.isInteger(weights[key]) ||
        weights[key] < 0 ||
        weights[key] > 100,
    ) ||
    Object.values(weights).every((value) => value === 0)
  )
    throw Error("두 속성은 0~100의 정수이며 하나 이상은 0보다 커야 합니다.");
  return weights;
}

export function flowScore(metrics, weights) {
  checkFlowWeights(weights);
  return (
    (100 *
      (weights.runs * metrics.runRatio + weights.bends * metrics.bendRatio)) /
    Object.values(weights).reduce((a, b) => a + b, 0)
  );
}

export function measureNearFlow(stage) {
  checkStage(stage);
  const segments = stage.arrows.map((arrow) =>
    arrow.cells.slice(1).map(([x, y], i) => {
      const [px, py] = arrow.cells[i];
      return { x: (x + px) / 2, y: (y + py) / 2, axis: x === px ? 1 : 0 };
    }),
  );
  const supported = segments.map((list) => list.map(() => new Set()));
  let totalSegments = 0,
    runSegments = 0,
    totalBends = 0,
    followedBends = 0;
  const nearby = (a, b) => {
    if (a.axis !== b.axis) return false;
    const across = a.axis === 0 ? Math.abs(a.y - b.y) : Math.abs(a.x - b.x);
    const along = a.axis === 0 ? Math.abs(a.x - b.x) : Math.abs(a.y - b.y);
    return across >= 1 && across <= NEAR_FLOW_SPEC.radius && along <= 1;
  };
  // Follow consecutive edges of ONE neighbour, in either traversal direction.
  // Isolated parallel edges and a succession of unrelated neighbours do not form a run.
  for (let ai = 0; ai < segments.length; ai++) {
    const source = segments[ai];
    totalSegments += source.length;
    for (let bi = 0; bi < segments.length; bi++) {
      if (ai === bi) continue;
      for (const direction of [-1, 1]) {
        let previous = new Map();
        for (let i = 0; i < source.length; i++) {
          const current = new Map();
          for (let j = 0; j < segments[bi].length; j++) {
            if (!nearby(source[i], segments[bi][j])) continue;
            const length = (previous.get(j - direction) ?? 0) + 1;
            current.set(j, length);
            if (length >= NEAR_FLOW_SPEC.minimumRun)
              for (let k = i - length + 1; k <= i; k++)
                supported[ai][k].add(bi);
          }
          previous = current;
        }
      }
    }
    runSegments += supported[ai].filter((set) => set.size).length;
  }
  for (let ai = 0; ai < segments.length; ai++) {
    for (let i = 1; i < segments[ai].length; i++) {
      if (segments[ai][i - 1].axis === segments[ai][i].axis) continue;
      totalBends++;
      if ([...supported[ai][i - 1]].some((bi) => supported[ai][i].has(bi)))
        followedBends++;
    }
  }
  return {
    version: NEAR_FLOW_VERSION,
    runRatio: totalSegments ? runSegments / totalSegments : 0,
    bendRatio: totalBends ? followedBends / totalBends : 0,
    totalSegments,
    runSegments,
    totalBends,
    followedBends,
  };
}

// The requested step is an EXPERIMENTAL rank, not a calibrated human score.
export function selectFlowCandidate(candidates, weights, requested) {
  checkFlowWeights(weights);
  if (
    !Number.isInteger(requested) ||
    requested === 0 ||
    Math.abs(requested) > 3
  )
    throw Error("요청 변화는 -3~-1 또는 +1~+3 단계여야 합니다.");
  if (!candidates.length) throw Error("기준 판이 없습니다.");
  const scores = candidates.map((candidate) =>
    flowScore(candidate.flow, weights),
  );
  const direction = Math.sign(requested);
  const eligible = scores
    .map((score, index) => ({
      index,
      difference: direction * (score - scores[0]),
    }))
    .filter((item) => {
      const occupancy =
        candidates[item.index].features?.values?.occupancy_ratio;
      const reference = candidates[0].features?.values?.occupancy_ratio;
      return (
        item.index > 0 &&
        item.difference > 0.000001 &&
        (occupancy === undefined ||
          reference === undefined ||
          Math.abs(occupancy - reference) <= NEAR_FLOW_SPEC.occupancyTolerance)
      );
    })
    .sort((a, b) => a.difference - b.difference || a.index - b.index);
  const rank = Math.ceil((eligible.length * Math.abs(requested)) / 3) - 1;
  return {
    selectedIndex: eligible[rank]?.index ?? null,
    scores,
    eligibleCount: eligible.length,
  };
}
