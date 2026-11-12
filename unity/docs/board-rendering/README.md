# 보드 렌더링과 메시 재사용

화살표와 모눈 배경을 `PickupArrowGame.OnGUI`에서 그리던 구조를 Unity Canvas 렌더링으로 변경했습니다.
Hierarchy의 `Pickup Arrow > Board Renderer`에 `ArrowBoardRenderer`가 연결되어 있습니다.
스테이지를 시작하면 그 아래에 다음 GameObject가 만들어집니다.

- `Board Canvas / Board Viewport`: 기존 보드 표시 영역과 같은 크기의 Canvas와 `RectMask2D`입니다.
- `Grid Paper`: 반복 텍스처를 사용하는 `RawImage`입니다. 보드 밖에도 같은 빈 모눈이 이어집니다.
- `Blocked Cells`: 금지 셀을 표시하는 캐시된 메시입니다.
- `Stationary Arrows`: 정지한 화살표의 Canvas입니다.
- `Moving Arrows`: 제거 중인 화살표의 Canvas입니다.

각 화살표는 `ArrowGraphic`과 `CanvasRenderer`가 붙은 GameObject입니다.
화살표 제거 시 같은 GameObject를 이동용 Canvas로 옮기고 그 화살표의 메시만 갱신합니다.
제거가 끝나면 비활성화하며, 재시작·다음 스테이지에서는 확보한 오브젝트를 재사용합니다.
정지한 화살표는 제거 애니메이션 때문에 메시를 다시 만들지 않습니다.
보드 이동·확대·화면 크기 변경·막힘 색상 피드백 등 실제 표시 변화가 있을 때만 해당 메시를 갱신합니다.

이동 경로는 화살표마다 확보한 `List<Vector2>`를 재사용하는 `ExtractionPath.WriteBody`로 계산합니다.
매번 새 경로 리스트를 만들던 할당을 없앴습니다. 점 배경은 화면의 점마다 그리기 명령을 내리지 않고 단일 반복 텍스처로 표시합니다.
바깥 영역 선택 방지, 네 방향 끝을 중앙까지 이동, 1.2배속과 이동 중 배속 변경, 동시 제거와 재시작을 유지합니다.

데스크톱은 고정 60fps 제한을 제거하고 기존 VSync 설정을 따릅니다.
모바일은 화면 주사율을 기준으로 최소 60fps를 요청합니다.
홈 목록·상단 정보·버튼 등 기존 화면 UI는 아직 `OnGUI`를 사용하며 보드 렌더링에서 분리되어 있습니다.

## 검증

Unity 6.6 임시 프로젝트에서 16개 검사 묶음·533개 단언이 통과했습니다.
이동 경로 계산 1,000회에서 관리 힙 할당이 0바이트인 것을 확인했습니다.
이 수치는 경로 계산 부분에 대한 검사이며 Unity 전체 프레임의 할당량을 뜻하지 않습니다.
정지 메시 재사용, 이동 메시 갱신, 이동·정지 Canvas 분리, 재시작 시 GameObject 재사용과 씬 참조를 검사합니다.

실행 파일에서도 정지 화살표와 배경의 메시가 제거 중 재생성되지 않음을 확인했고,
재시작·네 방향 이동·3개 스테이지 진행·최종 완료 검사가 통과했습니다.
[보드](board.png) · [제거 중](extraction.png) · [가장자리 이동](pan-left-top.png) · [완료](complete.png)
