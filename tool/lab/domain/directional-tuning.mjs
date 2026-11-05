import { hash } from "../../../core/contracts/content-hash.mjs";
import { matchesScope } from "./rule-readiness.mjs";

export const TUNING_MODE = "directional/v1";
export const isDirectional = (plan) =>
  plan?.kind === "target_tuning" && plan.tuningMode === TUNING_MODE;
export const isContinuous = (plan) =>
  isDirectional(plan) && plan.tuningPolicy?.continuation === "per_request";
export function requestedPlan(run) {
  if (!run) return null;
  if (!isContinuous(run.plan) || !run.request) return run.plan;
  const grid = run.request.grid;
  return {
    ...run.plan,
    targets: run.request.targets,
    scope: {
      ...run.plan.scope,
      ...(run.request.scope ?? {
        width: [grid[0], grid[0]],
        height: [grid[1], grid[1]],
      }),
    },
    baseConfig: { ...run.plan.baseConfig, width: grid[0], height: grid[1] },
    preferredReferenceId: run.request.referenceId,
    requestNote: run.request.note ?? "",
    conditionId: run.request.conditionId ?? run.plan.conditionId,
  };
}
export const tuningKey = (plan) =>
  hash({
    targets: plan.targets,
    scope: plan.scope,
    behaviors: plan.behaviors,
    ...(plan.conditionId ? { conditionId: plan.conditionId } : {}),
  });
export const conditionSignature = (plan) =>
  hash({
    targets: plan.targets,
    scope: plan.scope,
    behaviors: plan.behaviors,
    ruleId: plan.baseRuleId ?? null,
    engineHash: plan.engineHash ?? null,
    connectionVersion: plan.connectionVersion ?? null,
    taskContractHash: plan.taskContractHash ?? null,
    requestNote: plan.requestNote ?? "",
  });
const fullScores = (scores) =>
  Array.isArray(scores) &&
  scores.length === 4 &&
  scores.every((value) => Number.isInteger(value) && value >= 1 && value <= 5);
export const intentGap = (scores, targets) =>
  fullScores(scores)
    ? scores.reduce((sum, value, i) => sum + Math.abs(value - targets[i]), 0) /
      4
    : null;
export const recipeKey = (recipe) => hash(recipe);
const compatible = (row, plan) =>
  row.evaluation &&
  row.scalePoints !== 3 &&
  ["training", "tuning"].includes(row.role) &&
  row.recipe &&
  plan.behaviors.includes(row.recipe.behavior) &&
  matchesScope(row.recipe.config, plan.scope);

// Held-out comparison/validation rows are never used to optimize placement.
export function tuningMemory(state, plan) {
  const key = tuningKey(plan);
  const rows = state.rounds.filter((row) => compatible(row, plan));
  const learningRows = state.rounds.filter(
    (row) =>
      row.evaluation &&
      row.scalePoints !== 3 &&
      ["training", "tuning"].includes(row.role) &&
      row.recipe &&
      plan.behaviors.includes(row.recipe.behavior),
  );
  const seeds = rows.filter(
    (row) => row.tuning?.key !== key && fullScores(row.evaluation.scores),
  );
  let reference = seeds.reduce(
    (best, row) =>
      !best ||
      intentGap(row.evaluation.scores, plan.targets) <
        intentGap(best.evaluation.scores, plan.targets)
        ? row
        : best,
    null,
  );
  reference = plan.conditionId
    ? null
    : (rows.find((row) => row.id === plan.preferredReferenceId) ?? reference);
  for (const row of rows.filter((value) => value.tuning?.key === key)) {
    if (row.tuningResult?.kept) reference = row;
  }
  return { key, rows, learningRows, reference };
}

export function tuningFeedback(round, reference, plan, feedback) {
  const gap = intentGap(round.evaluation.scores, plan.targets);
  const previousGap = reference
    ? intentGap(reference.evaluation.scores, plan.targets)
    : null;
  let kept = false,
    reason;
  if (round.evaluation.acceptance === "yes") {
    kept = true;
    reason = "사람이 이 정도면 충분하다고 판단했습니다.";
  } else if (!reference) {
    kept = fullScores(round.evaluation.scores);
    reason = kept
      ? "첫 기준 판으로 보관합니다."
      : "점수 보류로 기준 판을 정하지 않았습니다.";
  } else if (feedback === "closer") {
    kept = true;
    reason = "사람이 기준 판보다 의도에 가깝다고 판단했습니다.";
  } else if (feedback === "same" || feedback === "farther") {
    reason =
      feedback === "same"
        ? "차이가 작아 기존 기준 판을 유지합니다."
        : "의도에서 멀어져 기존 기준 판을 유지합니다.";
  } else if (
    gap !== null &&
    previousGap !== null &&
    previousGap - gap >= plan.tuningPolicy.minGapImprovement
  ) {
    kept = true;
    reason = "사람 점수의 목표 차이가 줄어 기준 판을 갱신합니다.";
  } else {
    reason =
      "개선 근거가 부족하거나 점수가 보류되어 기존 기준 판을 유지합니다.";
  }
  return { kept, reason, gap, previousGap, feedback };
}

function changesBetween(before, after) {
  return Object.keys(before.config)
    .filter((key) => before.config[key] !== after.config[key])
    .map((key) => ({
      key,
      before: before.config[key],
      after: after.config[key],
    }));
}

// Learn a local response from same-condition human examples. Unknown effects remain unknown.
function estimate(recipe, reference, rows, targets) {
  if (!reference || !fullScores(reference.evaluation.scores)) return null;
  const changes = changesBetween(reference.recipe, recipe);
  if (changes.length !== 1 || recipe.behavior !== reference.recipe.behavior)
    return null;
  const { key, before, after } = changes[0];
  const matched = rows.filter(
    (row) =>
      fullScores(row.evaluation.scores) &&
      row.recipe.behavior === recipe.behavior &&
      Object.keys(recipe.config).every(
        (field) =>
          field === key || row.recipe.config[field] === recipe.config[field],
      ),
  );
  if (new Set(matched.map((row) => row.recipe.config[key])).size < 2)
    return null;
  const meanX =
    matched.reduce((sum, row) => sum + row.recipe.config[key], 0) /
    matched.length;
  const variance = matched.reduce(
    (sum, row) => sum + (row.recipe.config[key] - meanX) ** 2,
    0,
  );
  const scores = reference.evaluation.scores.map((base, i) => {
    const meanY =
      matched.reduce((sum, row) => sum + row.evaluation.scores[i], 0) /
      matched.length;
    const slope =
      matched.reduce(
        (sum, row) =>
          sum +
          (row.recipe.config[key] - meanX) * (row.evaluation.scores[i] - meanY),
        0,
      ) / variance;
    return Math.max(1, Math.min(5, base + slope * (after - before)));
  });
  return (
    scores.reduce((sum, value, i) => sum + Math.abs(value - targets[i]), 0) / 4
  );
}

export function adjustmentOptions(state, plan) {
  const memory = tuningMemory(state, plan);
  const learnedStart = memory.rows
    .filter((row) => fullScores(row.evaluation.scores))
    .sort(
      (a, b) =>
        intentGap(a.evaluation.scores, plan.targets) -
        intentGap(b.evaluation.scores, plan.targets),
    )[0];
  const base = memory.reference?.recipe ??
    (plan.conditionId ? learnedStart?.recipe : null) ?? {
      behavior: plan.behaviors[0],
      config: plan.baseConfig,
      companions: 2,
      spacing: 1,
    };
  const tried = new Set(
    memory.rows
      .filter((row) => !plan.conditionId || row.tuning?.key === memory.key)
      .map((row) => recipeKey(row.recipe)),
  );
  for (const job of state.jobs ?? []) {
    if (
      job.kind === "generation" &&
      job.status === "failed" &&
      (!plan.conditionId || job.conditionKey === memory.key) &&
      state.runs.find((run) => run.id === job.runId)?.plan.tuningMode ===
        TUNING_MODE
    )
      tried.add(recipeKey(job.recipe));
  }
  const options = [];
  for (const [key, step] of Object.entries({
    uniformity: 5,
    density: 5,
    maxLength: 1,
    minLength: 1,
    width: 1,
    height: 1,
  })) {
    for (const sign of [-1, 1]) {
      const boundary = plan.scope[key][sign < 0 ? 0 : 1];
      for (let offset = step; ; offset += step) {
        const value =
          sign < 0
            ? Math.max(boundary, base.config[key] - offset)
            : Math.min(boundary, base.config[key] + offset);
        if (value === base.config[key]) break;
        const recipe = structuredClone(base);
        recipe.config[key] = value;
        if (
          recipe.config.minLength <= recipe.config.maxLength &&
          !tried.has(recipeKey(recipe))
        ) {
          options.push({
            recipe,
            changes: changesBetween(base, recipe),
            estimatedGap: estimate(
              recipe,
              memory.reference,
              memory.rows,
              plan.targets,
            ),
          });
          break;
        }
        if (value === boundary) break;
      }
    }
  }

  if (plan.conditionId && !memory.reference) {
    const seen = new Set(options.map((option) => recipeKey(option.recipe)));
    for (const [key, [lo, hi]] of Object.entries(plan.scope)) {
      for (const value of [lo, Math.round((lo + hi) / 2), hi]) {
        const recipe = structuredClone(base);
        recipe.config[key] = value;
        const id = recipeKey(recipe);
        if (
          recipe.config.minLength > recipe.config.maxLength ||
          seen.has(id) ||
          tried.has(id)
        )
          continue;
        seen.add(id);
        options.push({ recipe, changes: [], estimatedGap: null });
      }
    }
  }
  options.sort((a, b) => (a.estimatedGap ?? 5) - (b.estimatedGap ?? 5));
  if (!memory.reference && !tried.has(recipeKey(base)))
    options.unshift({ recipe: base, changes: [], estimatedGap: null });
  return { ...memory, options };
}

export function directionalProgress(state, plan) {
  if (!isDirectional(plan)) return null;
  const memory = tuningMemory(state, plan);
  return {
    targets: plan.targets,
    totalEvaluated: state.rounds.filter((row) => row.evaluation).length,
    referenceId: memory.reference?.id ?? null,
    referenceScores: memory.reference?.evaluation.scores ?? null,
    gap: memory.reference
      ? intentGap(memory.reference.evaluation.scores, plan.targets)
      : null,
    history: (isContinuous(plan)
      ? state.rounds.filter(
          (row) =>
            row.runId === plan.runId && row.evaluation && row.tuningResult,
        )
      : memory.rows.filter(
          (row) => row.tuning?.key === memory.key && row.tuningResult,
        )
    ).map((row) => ({
      id: row.id,
      targets: row.targets ?? plan.targets,
      acceptance: row.evaluation.acceptance,
      ...row.tuningResult,
    })),
    stoppedByUser: state.runs.at(-1)?.endReason === "user_satisfied",
    exhausted: state.runs.at(-1)?.endReason === "adjustments_exhausted",
  };
}
