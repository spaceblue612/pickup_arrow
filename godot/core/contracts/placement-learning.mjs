import { checkStage } from "./stage.mjs";
export const CRITERIA = [
  "spatial_distribution",
  "flow_similarity",
  "tracking_burden",
  "head_distinguishability",
];
export const CRITERION_LABELS = [
  "공간 분포",
  "흐름 유사성",
  "경로 추적 부담",
  "머리 구별성",
];
export const FEATURE_SPECS = Object.freeze({
  occupancy_ratio: { min: 0, max: 1 },
  local_density_cv: { min: 0, max: 3 },
  mean_length: { min: 2, max: 100 },
  max_length: { min: 2, max: 100 },
  turns_per_step: { min: 0, max: 1 },
  local_parallel_ratio: { min: 0, max: 1 },
  head_body_crowding: { min: 0, max: 8 },
  dependency_depth: { min: 0, max: 100 },
  initial_extractable_ratio: { min: 0, max: 1 },
});
export const FEATURE_VERSION = "visual-features/v1";
export function measureFeatures(stage, analysis = {}) {
  checkStage(stage);
  const [w, h] = stage.grid_size,
    blocked = new Set(stage.blocked_cells.map((c) => c.join(",")));
  const tiles = new Map(),
    bins = Array.from({ length: 9 }, () => ({ occupied: 0, available: 0 }));
  const bin = (x, y) =>
    Math.floor(((y - 1) * 3) / h) * 3 + Math.floor(((x - 1) * 3) / w);
  for (let x = 1; x <= w; x++)
    for (let y = 1; y <= h; y++)
      if (!blocked.has(`${x},${y}`)) bins[bin(x, y)].available++;
  let turns = 0,
    internal = 0,
    crowding = 0;
  const segments = [];
  for (const a of stage.arrows) {
    a.cells.forEach((c, i) => {
      tiles.set(c.join(","), { id: a.id, head: i === 0 });
      bins[bin(...c)].occupied++;
    });
    for (let i = 1; i < a.cells.length; i++) {
      const [x, y] = a.cells[i],
        [px, py] = a.cells[i - 1];
      segments.push({
        id: a.id,
        x: (x + px) / 2,
        y: (y + py) / 2,
        axis: x === px ? "V" : "H",
      });
      if (i < a.cells.length - 1) {
        internal++;
        const n = a.cells[i + 1];
        if (n[0] - x !== x - px || n[1] - y !== y - py) turns++;
      }
    }
  }
  let pairs = 0,
    parallel = 0;
  for (let i = 0; i < segments.length; i++)
    for (let j = i + 1; j < segments.length; j++) {
      const a = segments[i],
        b = segments[j];
      if (a.id !== b.id && (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= 9) {
        pairs++;
        if (a.axis === b.axis) parallel++;
      }
    }
  for (const a of stage.arrows) {
    const [x, y] = a.head_cell;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const v = tiles.get(`${x + dx},${y + dy}`);
        if (v && v.id !== a.id && !v.head) crowding++;
      }
  }
  const densities = bins
    .filter((b) => b.available > 0)
    .map((b) => b.occupied / b.available);
  const mean = densities.reduce((a, b) => a + b, 0) / densities.length;
  const lengths = stage.arrows.map((a) => a.cells.length),
    n = lengths.length;
  return {
    version: FEATURE_VERSION,
    values: {
      occupancy_ratio:
        w * h > blocked.size ? tiles.size / (w * h - blocked.size) : null,
      local_density_cv: mean
        ? Math.sqrt(
            densities.reduce((s, v) => s + (v - mean) ** 2, 0) /
              densities.length,
          ) / mean
        : null,
      mean_length: n ? lengths.reduce((a, b) => a + b, 0) / n : null,
      max_length: n ? Math.max(...lengths) : null,
      turns_per_step: internal ? turns / internal : null,
      local_parallel_ratio: pairs ? parallel / pairs : null,
      head_body_crowding: n ? crowding / n : null,
      dependency_depth: Number.isFinite(analysis.dependency_depth)
        ? analysis.dependency_depth
        : null,
      initial_extractable_ratio: Number.isFinite(
        analysis.initial_extractable_ratio,
      )
        ? analysis.initial_extractable_ratio
        : null,
    },
  };
}
function ensure(value, message) {
  if (!value) throw Error(message);
}
export function validateRule(rule) {
  ensure(
    rule?.schemaVersion === 1 && rule.featureVersion === FEATURE_VERSION,
    "규칙 버전이 맞지 않습니다.",
  );
  ensure(
    Array.isArray(rule.items) && rule.items.length === 4,
    "네 평가 항목의 규칙이 필요합니다.",
  );
  ensure(
    new Set(rule.items.map((i) => i.criterionId)).size === 4,
    "규칙 항목이 중복되었습니다.",
  );
  for (const item of rule.items) {
    ensure(CRITERIA.includes(item.criterionId), "알 수 없는 평가 항목입니다.");
    ensure(
      Number.isFinite(item.intercept) && Math.abs(item.intercept) <= 100,
      "규칙 상수 범위 오류",
    );
    ensure(
      Array.isArray(item.thresholds) &&
        item.thresholds.length === 4 &&
        item.thresholds.every(
          (v, i, a) =>
            Number.isFinite(v) &&
            Math.abs(v) <= 100 &&
            (i === 0 || v > a[i - 1]),
        ),
      "점수 경계는 오름차순 숫자 네 개여야 합니다.",
    );
    ensure(
      Array.isArray(item.terms) &&
        Array.isArray(item.interactions) &&
        item.terms.length + item.interactions.length <= 20,
      "규칙 항은 최대 20개입니다.",
    );
    for (const term of item.terms) {
      ensure(
        term &&
          Object.hasOwn(FEATURE_SPECS, term.featureId) &&
          Number.isFinite(term.weight) &&
          Math.abs(term.weight) <= 100,
        "등록되지 않은 특징 또는 가중치입니다.",
      );
    }
    for (const term of item.interactions) {
      ensure(
        term &&
          Object.hasOwn(FEATURE_SPECS, term.leftFeatureId) &&
          Object.hasOwn(FEATURE_SPECS, term.rightFeatureId) &&
          Number.isFinite(term.weight) &&
          Math.abs(term.weight) <= 100,
        "상호작용 특징 또는 가중치 오류",
      );
    }
  }
  return rule;
}
export function predictRule(rule, features) {
  if (!rule) return null;
  validateRule(rule);
  if (features.version !== rule.featureVersion) return null;
  const normalized = (id) => {
    const v = features.values[id],
      s = FEATURE_SPECS[id];
    return v === null || !Number.isFinite(v)
      ? null
      : Math.max(0, Math.min(1, (v - s.min) / (s.max - s.min)));
  };
  return CRITERIA.map((id) => {
    const item = rule.items.find((i) => i.criterionId === id);
    let z = item.intercept;
    for (const t of item.terms) {
      const v = normalized(t.featureId);
      if (v === null) return null;
      z += v * t.weight;
    }
    for (const t of item.interactions) {
      const a = normalized(t.leftFeatureId),
        b = normalized(t.rightFeatureId);
      if (a === null || b === null) return null;
      z += a * b * t.weight;
    }
    return 1 + item.thresholds.filter((t) => z >= t).length;
  });
}
export function constantRule(scores = [3, 3, 3, 3]) {
  return {
    schemaVersion: 1,
    featureVersion: FEATURE_VERSION,
    items: CRITERIA.map((id, i) => ({
      criterionId: id,
      intercept: scores[i],
      terms: [],
      interactions: [],
      thresholds: [1.5, 2.5, 3.5, 4.5],
    })),
  };
}
export const CONFIG_BOUNDS = {
  width: [4, 40],
  height: [4, 40],
  density: [5, 95],
  uniformity: [0, 100],
  minLength: [2, 100],
  maxLength: [2, 100],
};
export const BEHAVIORS = ["random_fill/v1", "parallel_flow/v1"];
export function checkConfig(config) {
  for (const [key, [min, max]] of Object.entries(CONFIG_BOUNDS))
    ensure(
      Number.isInteger(config?.[key]) &&
        config[key] >= min &&
        config[key] <= max,
      `생성 조건 오류: ${key}`,
    );
  ensure(
    config.minLength <= config.maxLength,
    "최소 길이가 최대 길이보다 큽니다.",
  );
  return config;
}
export function validateRecipe(recipe) {
  ensure(
    BEHAVIORS.includes(recipe?.behavior),
    "등록되지 않은 배치 방식입니다.",
  );
  checkConfig(recipe.config);
  ensure(
    Number.isInteger(recipe.companions) &&
      recipe.companions >= 1 &&
      recipe.companions <= 8,
    "동반 화살 수는 1~8개입니다.",
  );
  ensure(
    Number.isInteger(recipe.spacing) &&
      recipe.spacing >= 1 &&
      recipe.spacing <= 4,
    "동반 간격은 1~4칸입니다.",
  );
  return recipe;
}
export function validatePolicy(policy) {
  ensure(
    policy?.schemaVersion === 1 &&
      Array.isArray(policy.entries) &&
      policy.entries.length > 0 &&
      policy.entries.length <= 20,
    "배치 선택 규칙이 필요합니다.",
  );
  for (const e of policy.entries) {
    ensure(
      Array.isArray(e.targets) &&
        e.targets.length === 4 &&
        e.targets.every(
          (r) =>
            Array.isArray(r) &&
            r.length === 2 &&
            r.every(Number.isInteger) &&
            r[0] >= 1 &&
            r[1] <= 5 &&
            r[0] <= r[1],
        ),
      "목표 적용 범위 오류",
    );
    validateRecipe(e.recipe);
    ensure(
      Number.isInteger(e.priority) && e.priority >= 0 && e.priority <= 100,
      "우선순위 오류",
    );
  }
  return policy;
}
export function selectRecipe(policy, targets) {
  validatePolicy(policy);
  const entries = policy.entries
    .map((e, i) => ({ ...e, index: i }))
    .filter((e) =>
      e.targets.every(([lo, hi], i) => targets[i] >= lo && targets[i] <= hi),
    )
    .sort((a, b) => a.priority - b.priority || a.index - b.index);
  if (!entries.length) throw Error("이 목표는 배치 정책의 지원 범위 밖입니다.");
  return structuredClone(entries[0].recipe);
}
// A finite, reproducible controller shared by the lab and the production editor.
export function enumerateRecipes(policy, targets, scope, limit) {
  ensure(
    Number.isInteger(limit) && limit >= 1 && limit <= 32,
    "후보 한도 오류",
  );
  const base = selectRecipe(policy, targets),
    result = [];
  const add = (recipe) => {
    validateRecipe(recipe);
    if (
      Object.entries(scope).some(
        ([k, [a, b]]) => recipe.config[k] < a || recipe.config[k] > b,
      )
    )
      throw Error("배치 정책이 승인 범위를 벗어났습니다.");
    result.push(recipe);
  };
  add(base);
  for (const key of ["density", "uniformity", "maxLength"])
    for (const sign of [-1, 1]) {
      if (result.length >= limit) break;
      const next = structuredClone(base),
        [lo, hi] = scope[key];
      next.config[key] = Math.max(
        lo,
        Math.min(hi, base.config[key] + sign * (key === "maxLength" ? 2 : 10)),
      );
      if (
        next.config.minLength <= next.config.maxLength &&
        !result.some((r) => JSON.stringify(r) === JSON.stringify(next))
      )
        add(next);
    }
  while (result.length < limit) result.push(structuredClone(base));
  return result;
}
export function targetDistance(scores, targets, tolerance = 0) {
  if (!scores || scores.some((v) => v === null)) return Infinity;
  return scores.reduce(
    (sum, v, i) => sum + Math.max(0, Math.abs(v - targets[i]) - tolerance),
    0,
  );
}
export function scoreRule(rule, rows) {
  const items = CRITERIA.map((_, i) => {
    let total = 0,
      error = 0,
      supported = 0;
    for (const row of rows) {
      const human = row.scores[i];
      if (!human) continue;
      total++;
      const p = predictRule(rule, row.features)?.[i];
      if (p !== null && p !== undefined) {
        supported++;
        error += Math.abs(p - human);
      }
    }
    return {
      count: total,
      supported,
      coverage: total ? supported / total : 0,
      mae: supported ? error / supported : null,
    };
  });
  return items;
}
