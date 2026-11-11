import React, { useId, useRef } from "react";

// Shared by target inputs, comparison columns, and measured result labels.
const HELP = {
  stage1: "대상: 선택한 전체 보드·영역에서 금지 칸을 제외한 전체 배치 가능 칸. 기존 화살의 점유 칸도 분모에 포함합니다. 이번 추가 목표 = 대상 전체 칸 × 입력% ÷ 100(반올림). 20%를 두 번 실행하면 대상 전체의 40% 분량을 추가합니다. 실제 추가율 = 직전 로직 추가 칸 ÷ 대상 전체 칸 × 100. 빈칸이 부족하면 요청량과 실제량을 따로 표시합니다. 기존 화살은 보존합니다.",
  fill: "대상: 실행 시점에 선택한 전체 보드·영역에 남은 빈칸. 채움 목표 = 남은 빈칸 × 입력% ÷ 100(반올림). 미입력은 70%입니다. ‘선택 대상 단순 채움’은 기초 길이와 분포 균일도를 사용하고, 로직 배치의 흐름·굴곡·막힘·지정 길이 규칙은 적용하지 않습니다. 전체 보드 채움은 대상에서 전체 보드를 선택하세요.",
  uniformity: "대상: 로직 배치와 단순 채움의 시작 위치. 값이 높을수록 주변 4칸 거리 안의 점유가 적은 위치를 우선합니다. 주변 밀착도 켜면 빈 곳으로 퍼지려는 성향과 몸통 가까이 놓으려는 성향을 함께 고려합니다.",
  proximity: "대상: 로직 배치로 추가하는 화살. 값이 높을수록 기존 화살의 몸통 가까이에 시작하고, 몸통을 늘릴 때도 이웃 가까운 빈칸을 우선합니다. 주변 3칸 안의 몸통을 참고하며 금지 칸은 끌어당기는 대상으로 삼지 않습니다. 0은 이 성향을 사용하지 않습니다. 값은 시도 강도이며 실제 접촉 비율이 아닙니다. 분포 균일도와 함께 사용하면 두 성향이 경쟁할 수 있습니다.",
  flowFollow: "대상: 로직 배치로 추가하는 화살. 값이 높을수록 가까운 이웃 몸통을 따라 한 칸씩 새 경로를 만듭니다. 따라가던 이웃이 꺾이면 그 굴곡도 참고합니다. 머리 방향은 같을 필요가 없고 길이·전체 모양을 복사하지 않습니다. 0은 이 성향을 사용하지 않습니다. 값은 시도 강도이며 체감 변화량으로 검증된 점수가 아닙니다. 흐름 추종 중에는 기본 굴곡 비율보다 이웃 경로가 우선될 수 있습니다.",
  flowSimilarity: "이전 이름은 흐름 유사성입니다. 값이 높을수록 같은 영역의 이전 화살을 길이·굴곡·방향까지 유지해 옆으로 옮기는 모양 반복을 시도합니다. 성공한 복사 배치에는 주변 밀착·흐름 추종으로 새 경로를 만드는 규칙을 적용하지 않습니다. 0은 모양 반복을 사용하지 않습니다. 입력값은 시도 강도이며 최종 반복 화살 비율이 아닙니다. 이전에 저장한 값도 모양 반복 값으로 유지됩니다.",
  bends: "대상: 이번 로직 배치로 추가한 화살. 값이 높을수록 무작위 경로에서 직선 유지를 줄입니다. 실제 굴곡% = 몸체 꺾임 횟수 ÷ 해당 화살의 점유 타일 수 × 100이며 입력값과 다를 수 있습니다. 흐름 추종이 경로를 고를 때는 이웃의 굴곡이 우선됩니다. 모양 반복이 성공하면 원본 굴곡을 그대로 사용합니다.",
  participation: "대상: 이번 로직 배치로 추가한 화살. 기존 화살을 포함한 전체 판에서 이동 경로가 막힌 새 화살 수 ÷ 새 화살 수 × 100입니다. 바로 앞 칸만 검사하지 않습니다. 토글을 켜면 목표를 사용합니다.",
  blocker: "대상: 이번 로직 배치로 추가한 화살. 기존 화살을 포함해 다른 화살을 하나 이상 막는 새 화살 수 ÷ 새 화살 수 × 100입니다. 여러 화살을 막아도 한 번만 세며 자기 몸만 막는 경우는 제외합니다.",
  arrows: "전체 보드는 모든 화살 수입니다. 영역은 머리가 영역 안에 있는 화살 수입니다. 몸체만 영역을 지나가는 화살은 화살 수에는 포함하지 않지만 점유 칸에는 포함합니다.",
  coverage: "대상: 선택한 보드·영역의 금지 칸을 제외한 모든 칸. 배치 점유율% = 기존·로직 배치·단순 채움 화살이 차지한 고유 칸 수 ÷ 배치 가능한 칸 수 × 100. 영역 밖의 몸체는 제외합니다.",
  empty: "대상: 선택한 보드·영역. 빈 배치 칸 = 배치 가능한 칸 − 화살이 차지한 고유 칸. 배치 가능한 칸 = 대상 칸 − 금지 칸. 뒤의 분모는 배치 가능한 전체 칸 수입니다.",
  size: "전체 보드는 격자의 너비 × 높이입니다. 영역은 가장 바깥 좌표를 감싸는 사각형 크기입니다. 너비 = 최대 x − 최소 x + 1, 높이 = 최대 y − 최소 y + 1. 불규칙한 영역의 실제 칸 수와 너비 × 높이는 다를 수 있습니다.",
  length: "기초 랜덤 길이는 전체 보드·영역 공통이며 로직 배치·단순 채움에 사용합니다(기본 2~4칸). 지정 길이 규칙은 로직 배치에 적용합니다. 개수는 지정 수량, 비율은 로직 배치 화살 수 기준 목표입니다. 현재 비율 생성은 예상 화살 수로 수량을 추정하고 생성 후 실제 수량과 비교합니다. 영역 수량은 전체 수량에 포함합니다.",
  contact: "대상: 로직 배치 화살. 서로 다른 화살 타일이 상하좌우로 맞닿은 경계 수입니다. 각 경계는 한 번만 세고 같은 화살 내부의 인접은 제외합니다. 목표 비율 공식은 아직 없으며 결과의 접점 수로 표시합니다.",
  actual: "현재 작업 보드에서 다시 계산한 값입니다. 생성 후 편집·삭제·실행 취소 시에도 갱신됩니다. 단계별 실제 비율은 마지막 생성의 화살 분류를 사용합니다. 분모가 0이면 0%, 단계 기록이 없으면 —를 표시합니다.",
} as const;
export type HelpTopic = keyof typeof HELP;
export function PlacementHelp({ topic, children }: { topic: HelpTopic; children: React.ReactNode }) {
  const id = useId();
  const popup = useRef<HTMLDivElement>(null);
  const pinned = useRef(false);
  function show(button: HTMLButtonElement) {
    const node = popup.current;
    if (!node) return;
    const rect = button.getBoundingClientRect();
    node.style.left = `${Math.max(12, Math.min(rect.left, innerWidth - 332))}px`;
    node.style.top = `${Math.max(12, Math.min(rect.bottom + 6, innerHeight - 250))}px`;
    if (!node.matches(":popover-open")) node.showPopover();
  }
  function hide() { if (!pinned.current) popup.current?.hidePopover(); }
  return <>
    <button type="button" className="placement-help-label" aria-label={`${typeof children === "string" ? children : topic} 계산 설명`} aria-controls={id} onMouseEnter={event => show(event.currentTarget)} onMouseLeave={hide} onFocus={event => show(event.currentTarget)} onBlur={hide} onClick={event => { pinned.current = !pinned.current; if (pinned.current) show(event.currentTarget); else popup.current?.hidePopover(); }}>{children}</button>
    <div id={id} ref={popup} popover="auto" className="placement-help-popup" onToggle={event => { if (event.newState === "closed") pinned.current = false; }}>{HELP[topic].split(/(?<=\.)\s+/).map((line, index) => <p key={index} className={line.includes("=") ? "placement-help-formula" : undefined}>{line}</p>)}</div>
  </>;
}
