# 화살표 이동 배속

`Main.unity`의 Hierarchy에서 `Pickup Arrow > Arrow Motion`을 선택하고,
`Arrow Motion Settings` 컴포넌트의 `Speed Multiplier`로 배속을 조절합니다.
씬에 저장된 기본값은 1.2입니다.

1배속은 꼬리가 빠져나갈 때까지 0.35초이며, 소요 시간은 `0.35 / 배속`입니다.
1.2배속이면 약 0.292초, 0.5배속이면 0.7초입니다.
거리와 화살표 길이에 관계없이 같은 시간에 꼬리까지 빠져나가는 기존 기준을 유지합니다.

`PickupArrowGame`은 씬에 연결한 `ArrowMotionSettings` 컴포넌트를 사용합니다.
이동 중 Inspector 값을 바꾸면 남은 이동부터 새 배속이 적용되며 현재 위치가 튀지 않습니다.
이동 배속은 소리의 피치·재생 속도, 게임 전체 시간, 클리어 후 0.55초 대기에는 적용하지 않습니다.

Unity 6.6 임시 프로젝트에서 회귀 검사 14개 묶음·522개 단언이 통과했습니다.
기본 배속·느린 배속·이동 중 변경과 실제 Main 씬의 GameObject·Inspector 참조를 확인합니다.

Linux Development 실행 파일에서도 씬의 1.2배속 설정과 전체 스테이지 제거·진행 검사가 통과했습니다.
