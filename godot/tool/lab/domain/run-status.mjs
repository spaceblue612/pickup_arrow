export function runNotice(run) {
  if (!run)
    return {
      title: "작업 계획 대기",
      detail: "아직 실행 중인 단계가 없습니다.",
      action: "작업 종류와 범위를 정하고 계획을 준비해 주세요.",
    };
  const count = run.used.rounds;
  if (run.status === "ended") {
    const messages = {
      adjustments_exhausted: [
        "조절 종료 · 다음 후보 없음",
        `평가 ${count}개 후, 당시 탐색에서 다음 조절 후보를 찾지 못해 종료했습니다. 충분한 결과라고 자동 판단한 것은 아닙니다.`,
        "기준 판과 평가는 보존됩니다. 같은 실험에서 ‘2단계 · 의도에 맞춰 조절’의 새 계획을 준비해 계속할 수 있습니다.",
      ],
      user_satisfied: [
        "조절 종료 · 충분함으로 판단",
        `평가 ${count}개를 저장하고 ‘이 정도면 충분함’ 판단으로 종료했습니다.`,
        "선택한 기준 판과 기록은 보존됩니다.",
      ],
      user_ended: [
        "단계 종료 · 사용자 종료",
        `평가 ${count}개를 보관하고 사용자의 종료 요청으로 단계를 마쳤습니다.`,
        "다시 실험하려면 새 작업 계획을 준비해 주세요.",
      ],
      discarded: [
        "실험 폐기",
        "사용자가 실험을 폐기하여 실행을 중단했습니다.",
        "계속하려면 먼저 실험을 복원해 주세요.",
      ],
      validation_complete: [
        "최종 검증 종료",
        `검증 회차 ${count}개를 처리했습니다.`,
        "결과 브리핑에서 통과 여부와 유효 평가 수를 확인해 주세요.",
      ],
      round_limit: [
        "단계 종료 · 평가 한도 도달",
        `승인한 평가 한도 ${run.plan.limits.rounds}개에 도달하여 종료했습니다.`,
        "더 평가하려면 같은 실험에서 한도를 정한 새 계획을 준비해 주세요.",
      ],
    };
    const inferred = count >= run.plan.limits.rounds ? "round_limit" : null;
    const [title, detail, action] = messages[run.endReason ?? inferred] ?? [
      "단계 종료",
      `평가 ${count}개를 보관한 종료 상태입니다. 저장된 종료 사유가 없습니다.`,
      "계속하려면 새 작업 계획을 준비해 주세요.",
    ];
    return { title, detail, action };
  }
  if (run.status === "awaiting_request")
    return {
      title:
        run.waitReason === "adjustments_exhausted"
          ? "다음 조건 대기 · 현재 조건의 조절 후보 없음"
          : "평가 저장 완료 · 다음 조건 요청 대기",
      detail:
        run.waitReason === "adjustments_exhausted"
          ? "현재 범위에서 바꿔 볼 속성 후보가 없습니다. 충분함 판단으로 종료한 것은 아닙니다."
          : "이번 판의 적합도를 보관했습니다. 목표를 유지하거나 높여 계속 보정할 수 있습니다.",
      action:
        "같은 조건은 ‘같은 조건으로 다음 보정 요청’, 설정 변경은 ‘변경 조건 반영’으로 진행합니다.",
    };
  if (run.status === "paused")
    return {
      title: "일시 중단",
      detail: run.error ?? "작업을 일시 중단했습니다. 종료 상태는 아닙니다.",
      action:
        "진행 상태와 한도를 확인하고 ‘승인한 작업 이어 하기’를 사용해 주세요. 한도를 소진했다면 새 계획이 필요합니다.",
    };
  if (run.status === "failed")
    return {
      title: "오류로 중단",
      detail: run.error ?? "다음 판을 준비하는 중 오류가 발생했습니다.",
      action: "오류 원인을 해결한 뒤 ‘승인한 작업 이어 하기’를 사용해 주세요.",
    };
  if (run.status === "awaiting_approval")
    return {
      title: "시작 승인 대기",
      detail: "계획은 준비되었지만 아직 생성·분석을 시작하지 않았습니다.",
      action: "브리핑을 확인하고 시작을 승인해 주세요.",
    };
  if (run.status === "awaiting_human")
    return {
      title: "사람 평가 대기",
      detail: "현재 판의 평가를 기다리고 있습니다.",
      action:
        run.plan.tuningPolicy?.continuation === "per_request"
          ? "평가를 저장하면 다음 조건 요청을 기다립니다. 저장만으로 다음 판을 자동 생성하지 않습니다."
          : "평가를 저장하면 승인 범위 안에서 다음 판을 준비합니다.",
    };
  return {
    title: "다음 판 준비 중",
    detail: "승인한 범위 안에서 조절 계획·생성·분석을 진행하고 있습니다.",
    action: "준비가 끝나면 평가할 판이 나타납니다.",
  };
}
