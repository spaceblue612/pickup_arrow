import { RULE_DEFAULTS } from "./experiment.mjs";

import { ruleEvidence } from "./rule-readiness.mjs";
export { matchesScope } from "./rule-readiness.mjs";

export function learningProgress(state, run) {
  const policy = run?.plan.rulePolicy ?? RULE_DEFAULTS;
  const { evaluated, eligible, training, comparison, items, enoughSamples } =
    ruleEvidence(state, run?.plan.scope, policy);
  const rule = state.rules.find((value) => value.id === state.activeRuleId);
  const ruleInScope =
    !!rule &&
    !!run &&
    Object.entries(run.plan.scope).every(
      ([key, [lo, hi]]) =>
        rule.scope?.[key] &&
        lo >= rule.scope[key][0] &&
        hi <= rule.scope[key][1],
    );
  const latest = state.proposals.at(-1);
  const advice = "예측 규칙과 관계없이 목표 조절 가능";
  return {
    total: evaluated.length,
    eligible: eligible.length,
    excluded: evaluated.length - eligible.length,
    legacy: evaluated.filter((row) => row.role === "legacy").length,
    training: training.length,
    comparison: comparison.length,
    policy,
    scope: run?.plan.scope ?? null,
    enoughSamples,
    ruleInScope,
    advice,
    items,
    latest: latest
      ? {
          reason: latest.reason,
          decision: latest.decision,
          metrics: latest.metrics ?? null,
        }
      : null,
    batches: state.runs
      .map((value, i) => ({
        label: `${i + 1}차`,
        count: evaluated.filter((row) => row.runId === value.id).length,
      }))
      .filter((batch) => batch.count > 0),
  };
}
