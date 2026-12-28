export const clamp = (v, min = 0, max = 100) => Math.max(min, Math.min(max, v));

export const sizeTiers = [
  [7, 9],
  [8, 10],
  [9, 11],
  [10, 12],
  [11, 13],
];
export const sizeWeights = [20, 25, 20, 20, 15];

// Allocate the quota once for the full range. Short themes need not share a template.
export function mixSizes(
  lengths,
  { weights = sizeWeights, growth = 65, seed = 1 } = {},
) {
  if (
    !Array.isArray(weights) ||
    weights.length !== sizeTiers.length ||
    weights.some((w) => !Number.isInteger(w) || w < 0 || w > 100) ||
    !weights.some(Boolean) ||
    !Number.isInteger(growth) ||
    growth < 0 ||
    growth > 100 ||
    !Number.isInteger(seed) ||
    !Array.isArray(lengths) ||
    !lengths.length ||
    lengths.some((n) => !Number.isInteger(n) || n < 1)
  )
    throw Error("크기별 비중, 증가 강도, 구간 길이와 섞기 번호를 확인하세요.");
  const n = lengths.reduce((a, b) => a + b, 0);
  const total = weights.reduce((a, b) => a + b, 0);
  const counts = weights.map((w) => Math.floor((n * w) / total));
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const remainder = weights
    .map((w, k) => ({ k, part: (n * w) % total, tie: random() }))
    .sort((a, b) => b.part - a.part || a.tie - b.tie);
  const spare = n - counts.reduce((a, b) => a + b, 0);
  for (let i = 0; i < spare; i++) counts[remainder[i].k]++;
  const bag = counts.flatMap((count, k) => Array(count).fill(k + 1));
  const lowest = bag[0],
    highest = bag.at(-1),
    spread = highest - lowest;
  if (!spread) return bag;
  // Sort by a noisy position, then rank possible orders. No period or fixed peak index.
  let best,
    score = Infinity;
  for (let trial = 0; trial < 64; trial++) {
    const order = bag
      .map((_, i) => ({ i, rank: random() + ((growth / 100) * i) / (n - 1) }))
      .sort((a, b) => a.rank - b.rank);
    const sequence = [];
    order.forEach(({ i }, j) => (sequence[i] = bag[j]));
    let cost = 0,
      offset = 0;
    for (const len of lengths) {
      const local = sequence.slice(offset, offset + len);
      if (len >= 4 && new Set(local).size < 3) cost += 9;
      if (
        len >= 4 &&
        !local.some((v, j) => j && Math.abs(v - local[j - 1]) >= 2)
      )
        cost += 6;
      offset += len;
    }
    let jumps = 0;
    for (let i = 1; i < n; i++) {
      const gap = Math.abs(sequence[i] - sequence[i - 1]);
      if (gap >= 2) jumps++;
      if (!gap && sequence[i] === sequence[i - 2]) cost += 18;
      if (
        i >= 3 &&
        sequence[i] === sequence[i - 2] &&
        sequence[i - 1] === sequence[i - 3]
      )
        cost += 7;
      if (
        i >= 5 &&
        sequence[i] === sequence[i - 3] &&
        sequence[i - 1] === sequence[i - 4] &&
        sequence[i - 2] === sequence[i - 5]
      )
        cost += 15;
    }
    cost += Math.max(0, (n - 1) * 0.48 - jumps) * 2;
    if (growth) {
      const width = Math.max(1, Math.floor(n / 3));
      const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
      const head = sequence.slice(0, width),
        tail = sequence.slice(-width);
      cost += Math.abs(avg(tail) - avg(head) - (spread * growth) / 150) * 5;
      if (n >= 7 && sequence[0] > (lowest + highest) / 2) cost += 8;
      if (width >= 5 && Math.max(...head) < highest - 1) cost += 8;
      if (width >= 5 && Math.min(...tail) > lowest + 1) cost += 8;
    }
    if (cost < score) {
      best = sequence;
      score = cost;
    }
  }
  return best;
}
const score = (v) => Math.round(clamp(v));
export const sizeScore = ([w, h]) => score((100 * (w * h - 56)) / 112);
export function dimensions(value) {
  let result,
    cost = Infinity;
  for (let w = 7; w <= 12; w++)
    for (let h = Math.max(8, w); h <= 14; h++) {
      const d =
        Math.abs(value - sizeScore([w, h])) + Math.abs(h - w - 2) * 0.65;
      if (d < cost) {
        cost = d;
        result = [w, h];
      }
    }
  return result;
}
export function complexity(stage, structure) {
  const n = stage.arrows.length;
  return score(
    (70 * (structure.depth / n - 0.18)) / 0.54 +
      (30 * (0.38 - structure.open / n)) / 0.32,
  );
}
export function observed(stage, structure) {
  const n = stage.arrows.length,
    required = structure.required;
  return {
    size: sizeScore(stage.grid_size),
    puzzle: complexity(stage, structure),
    mission: score((100 * required) / n),
    volume: score(required * 2.5),
  };
}
export function initialPlan(stage, structure) {
  return {
    ...observed(stage, structure),
    dims: stage.grid_size,
    types: stage.mission.goals.map((g) => g.type),
    limit: stage.mission.limit,
    locked: false,
  };
}
export function change(plan, key, value) {
  if (plan.locked && key !== "locked") return plan;
  const next = { ...plan, [key]: value };
  if (key === "size") next.dims = dimensions(value);
  if (key === "dims") next.size = sizeScore(value);
  if (key === "volume") next.useVolume = true;
  if (key === "mission" && next.types.includes("all")) next.mission = 100;
  if (key === "types" && value.includes("all")) next.mission = 100;
  return next;
}
export function shape(
  kind,
  length,
  { low, high, cycles, trend = 0, noise = 0 },
  rng = Math.random,
) {
  return Array.from({ length }, (_, i) => {
    const t = length === 1 ? 0 : i / (length - 1);
    let f = t;
    if (kind === "smooth") f = t * t * (3 - 2 * t);
    if (kind === "steep") f = t ** 3;
    if (kind === "wave") f = 0.5 - 0.5 * Math.cos(2 * Math.PI * t * cycles);
    if (kind === "random") f = rng();
    if (kind === "stairs") f = Math.min(1, Math.floor(t * 5) / 4);
    return score(
      low + (high - low) * f + trend * (t - 0.5) + (rng() * 2 - 1) * noise,
    );
  });
}
export function interpolate(points, first, last, a, b) {
  const start = Math.min(first, last),
    end = Math.max(first, last);
  for (let i = start; i <= end; i++)
    points[i] = score(
      first === last ? b : a + ((b - a) * (i - first)) / (last - first),
    );
}
export function similarity(rows, index) {
  if (!index) return null;
  const a = rows[index],
    before = rows.slice(Math.max(0, index - 5), index);
  const diff = (b) =>
    ["size", "puzzle", "mission", "volume"].reduce(
      (n, k) => n + Math.abs(a[k] - b[k]),
      0,
    ) / 4;
  // A new secondary goal should not hide a run of the same primary mission.
  const weighted = before.reduce((sum, b, i) => {
    const primary = a.types[0] === b.types[0];
    const mission = primary ? (a.types[1] === b.types[1] ? 35 : 28) : 0;
    return sum + 2 ** i * (0.65 * (100 - diff(b)) + mission);
  }, 0);
  return score(weighted / (2 ** before.length - 1));
}
export function curveValues(rows) {
  return rows.map((r, i) => ({ ...r, repeat: similarity(rows, i) }));
}
export function misses(plan, actual) {
  return ["puzzle", "mission", ...(plan.useVolume ? ["volume"] : [])].filter(
    (k) => Math.abs(actual[k] - plan[k]) > 12,
  );
}
export function sameSettings(a, b) {
  return [
    "dims",
    "puzzle",
    "mission",
    "volume",
    "types",
    "limit",
    "useVolume",
  ].every((k) => String(a[k]) === String(b[k]));
}
