# 단색 uGUI 레이아웃

현재 Main 씬에는 [동화풍 그래픽을 실제 적용](../storybook-ui/README.md)했습니다.
아래 단색 설명은 최초 배치 단계의 기록입니다.

현재 레이아웃은 [프리팹으로 분리한 조합형 uGUI](../composable-ui/README.md)입니다.
배경·인물·패널·버튼을 개별 리소스로 교체하고, 이야기·아이템 수는 데이터로 바꿀 수 있습니다.

Unity 6.6 `6000.6.11f1`의 `Assets/Scenes/Main.unity`에서 확인합니다.
시안 `docs/concept/images/v0.5/wind-post-office-gameplay.png`의 네 화면을
그림 없이 단색 패널과 한글 텍스트로 구성했습니다.

- `01 Hill`: 언덕 배경 자리, 편지 안내, 우체통과 내 편지, 하단 탭.
- `02 Office`: 일반 편지 업무 공간. 가운데 **집무실** 탭으로 열고 **일반 퍼즐 시작**으로 현재 판에 진입합니다. 편지 읽기도 제공합니다.
- `02 Letter`: 장소·인물 자리, 편지 본문, 준비 목표, 시작·발송 버튼.
- `03 Puzzle`: 제목과 실제 남은 화살 수, 재시작·집무실 복귀, 확대·축소.
- `04 Dispatch`: 발송 준비와 발송 완료 안내, 발송·언덕 복귀.
- `05 My Space`: 기본 예시는 이야기 2개·수집품 3개입니다. 개수 변경 시 카드가 자동 배치되고 스크롤됩니다. 내용·획득 조건·수집 규칙은 미정입니다.

레이아웃 캡처: [언덕](screenshots/hill.png), [집무실](screenshots/office.png), [편지](screenshots/letter.png),
[퍼즐 자리](screenshots/puzzle-layout.png), [발송 준비](screenshots/dispatch.png), [나의 공간](screenshots/my-space.png).
퍼즐 자리 캡처는 편집용 표시이며 Play 중에는 실제 보드로 교체됩니다.
최종 배치와 집무실 진입의 [배치 검사 결과](regression-results.json)를 함께 보관합니다.

`Pickup Arrow Game > Wind Hill UI > Safe Area` 아래의 GameObject를 선택해
RectTransform, Image의 Color, Text를 편집할 수 있습니다. 각 화면은 별도 자식입니다.
편집 중 다른 화면을 보려면 해당 화면을 활성화하고 나머지를 비활성화합니다.
Play 중에는 기존 편지·퍼즐 상태에 따라 화면이 바뀝니다.

`WindHillLayout`이 직렬화된 화면·텍스트 참조를 사용하며 버튼 이벤트를 연결합니다.
기본 상태는 Sprite가 비어 있으며 각 그림 슬롯과 프리팹에 개별 리소스를 연결할 수 있습니다. 기존 한글 글꼴을 사용하고,
화살 보드는 기존 uGUI 절차적 렌더러를 공유합니다. 배경 삽화·풍차·봉투 애니메이션은
이 레이아웃에서 표시하지 않습니다. 나의 공간에는 이야기 목록과 아이템 수집 예시를 배치했으며
새로운 수집·장소 시스템을 구현한 것은 아닙니다. 집무실은 실제 퍼즐 진입 화면이며,
퍼즐의 **집무실** 버튼으로 돌아올 수 있습니다. 현재 데이터는 첫 편지 한 판이며,
준비를 마치면 발송, 발송 후에는 보낸 편지 읽기를 제공합니다.

CanvasScaler와 Safe Area를 적용합니다. 퍼즐 영역은 기존 보드 좌표 체계를 유지합니다.
`Pickup Arrow > Build Color UI Layout`은 Main 씬의 UI를 기본 배치로 다시 만들고
저장하므로, 직접 조정한 배치를 유지하려면 실행하지 않습니다.

`npm test`는 Main 씬의 uGUI 연결과 그림 참조 부재 및 기존 규칙을 검사합니다.
개발 빌드의 기존 `--smoke-test`는 uGUI 버튼을 통해 편지 열기와 퍼즐 시작을 검증합니다.
CLI는 `ProjectVersion.txt`에서 Unity 버전을 읽습니다.
