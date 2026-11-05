import { CRITERIA } from "../../../core/contracts/placement-learning.mjs";

export const CRITERION_LABELS = [
  "공간 분포",
  "흐름 유사성",
  "경로 추적 부담",
  "머리 구별성",
];
export const matchesScope = (config, scope) =>
  !!config &&
  !!scope &&
  Object.entries(scope).every(
    ([key, [lo, hi]]) => config[key] >= lo && config[key] <= hi,
  );

export function ruleEvidence(state, scope, policy) {
  const evaluated = state.rounds.filter((row) => row.evaluation);
  const eligible = evaluated.filter(
    (row) =>
      ["training", "comparison"].includes(row.role) &&
      row.features &&
      matchesScope(row.recipe?.config, scope),
  );
  const training = eligible.filter((row) => row.role === "training");
  const comparison = eligible.filter((row) => row.role === "comparison");
  const items = CRITERIA.map((criterionId, i) => ({
    criterionId,
    distribution: [1, 2, 3, 4, 5].map(
      (score) =>
        eligible.filter((row) => row.evaluation.scores[i] === score).length,
    ),
    held: eligible.filter((row) => !row.evaluation.scores[i]).length,
    comparisonCount: comparison.filter((row) => row.evaluation.scores[i] > 0)
      .length,
  }));
  return {
    evaluated,
    eligible,
    training,
    comparison,
    items,
    enoughSamples:
      training.length >= policy.minTraining &&
      comparison.length >= policy.minComparison &&
      items.every((item) => item.comparisonCount >= policy.minComparison),
  };
}

export function missingRuleMessage(state, scope, policy) {
  const evidence = ruleEvidence(state, scope, policy);
  const lines = [
    "최종 검증을 준비할 수 없습니다. 아직 검증에 사용할 예측 규칙이 없습니다.",
  ];
  if (!evidence.enoughSamples) {
    lines.push(
      "현재 요청한 탐색 범위의 최소 평가 자료가 부족합니다.",
      `규칙을 만드는 자료: ${evidence.training.length}개 / 최소 ${policy.minTraining}개`,
      `비교 자료: ${evidence.comparison.length}개 / 최소 ${policy.minComparison}개`,
    );
    evidence.items.forEach((item, i) => {
      if (item.comparisonCount < policy.minComparison)
        lines.push(
          `${CRITERION_LABELS[i]} 유효 비교 응답: ${item.comparisonCount}개 / 최소 ${policy.minComparison}개`,
        );
    });
    lines.push(
      "범위 밖의 평가와 항목별 판단 보류는 해당 유효 자료 수에 포함되지 않습니다.",
      "‘1단계 · 보강 실험’에서 이 범위를 포함한 계획으로 추가 평가해 주세요.",
    );
  } else {
    lines.push(
      "현재 요청한 탐색 범위의 최소 평가 자료 수는 충족했습니다. 평가 개수가 부족해서 막힌 상태는 아닙니다.",
    );
    const latest = state.proposals.at(-1);
    if (!latest) {
      lines.push(
        "아직 규칙 후보의 비교 결과가 없습니다. 현재 작업의 비교 진행 상태나 오류를 확인해 주세요.",
      );
    } else if (!latest.rule && !latest.metrics) {
      lines.push(
        "마지막 제안에서는 채택을 검토할 규칙 후보가 만들어지지 않았습니다.",
      );
    } else {
      const reasons = {
        "다른 항목의 오차 악화":
          "일부 항목의 예측 오차가 허용 악화량을 초과했습니다.",
        "기준 대비 개선 근거 부족":
          "기준 규칙보다 예측이 나아졌다는 근거가 부족합니다.",
        "계산 가능한 비교 자료 비율 미달":
          "후보 규칙으로 점수를 계산할 수 있는 비교 자료의 비율이 기준에 미달했습니다.",
        "학습·비교 자료 부족": "비교 당시에는 학습·비교 자료가 부족했습니다.",
      };
      lines.push(
        "마지막 제안 기록의 판단(당시 범위·기준): " +
          (reasons[latest.reason] ?? latest.reason),
      );
    }
    lines.push(
      "결과 브리핑의 점수 분포와 ‘마지막 규칙 후보의 비교 결과’를 확인해 주세요. 추가 평가만으로 규칙 채택이 보장되지는 않습니다.",
    );
  }
  lines.push(
    "‘2단계 · 의도에 맞춰 조절’은 예측 규칙 없이도 진행할 수 있습니다.",
  );
  return lines.join("\n");
}
