# 조합형 uGUI

화면 전체를 한 장의 그림으로 넣지 않습니다. `Main.unity`는 배경·인물·패널·텍스트·버튼을
개별 GameObject로 조합합니다. 기존 집무실 퍼즐 진입과 세 탭은 그대로 연결합니다.
현재는 [동화풍 기본 스킨](../storybook-ui/README.md)을 실제 UI에 연결했습니다.

## 공통 부품

`Assets/PickupArrow/UI/Prefabs/`에서 공통 부품을 편집합니다.

| 프리팹 | 구성과 용도 |
|---|---|
| `ArtworkSlot` | 색상 바탕 + 개별 Artwork Image + 임시 텍스트 + 비율 유지·클리핑 |
| `Panel` | 9-slice용 Image + 별도 Text |
| `Button` | 9-slice용 Image + Button + 별도 Text |
| `Text` | 공통 한글 글꼴을 사용하는 텍스트 |
| `TitlePlaque` | 비율을 유지하는 나무 현판 + 안쪽에 독립적으로 배치하는 큰 제목 |
| `StoryCard` | 배경 패널 + 삽화 슬롯 + 제목·설명·상태의 자동 배치 |
| `CollectibleCard` | 배경 패널 + 아이템 그림 + 이름·설명·수집 상태의 자동 배치 |

씬의 버튼·카드·그림 자리는 프리팹 연결을 유지합니다. 공통 디자인은 원본 프리팹에서,
개별 배치와 내용은 씬 인스턴스에서 편집합니다. 참조 묶음은
`Assets/PickupArrow/UI/Resources/WindHill/UI/UiKit.asset`에 있습니다.

## 그림 교체

1. 게임용 그림은 `Assets/PickupArrow/` 내부의 용도별 폴더에 넣고 Sprite로 임포트합니다.
2. 화면의 `Background`, `Landscape`, `Desk`, `Scene`, `Portrait`, `DispatchScene` 등 원하는
   슬롯 아래의 **Artwork > Image > Source Image**에 개별 Sprite를 지정합니다.
3. `UiArtworkSlot`의 Sizing을 Cover(영역을 채우고 바깥 부분 자르기) 또는
   Contain(전체 그림을 비율 유지해 표시)으로 정합니다. 그림이 있으면 임시 텍스트가 숨겨집니다.
4. 패널·버튼은 각 프리팹 루트 Image의 Source Image를 교체합니다. Sprite Editor에서
   Border를 설정해야 9-slice의 모서리가 보존됩니다. 현재 기본 패널과 버튼에는 개별 그림과 Border가 연결되어 있습니다.

배경에는 제목·버튼·목록을 그려 넣지 않습니다. 인물은 장소 배경과 별도로 지정합니다.
개별 이미지의 교체는 버튼 이벤트나 텍스트를 바꾸지 않습니다. 비율 유지 그림 슬롯과
늘어나는 9-slice 패널은 서로 다른 용도입니다.

## 이야기와 수집품의 개수 변경

`05 My Space`의 `WindHillCollectionView`에서 Stories·Items 배열을 편집한 뒤
컴포넌트 메뉴의 **Rebuild Collection Preview**를 실행합니다. 각 항목은 제목·설명·상태·삽화를 가집니다.
코드에서는 `SetEntries(stories, items)`로 목록을 교체합니다.

이야기는 VerticalLayoutGroup으로, 수집품은 사용 가능한 너비에 따라 1~3열 GridLayoutGroup으로
배치합니다. 내용 전체는 ScrollRect 안에서 높이가 늘어납니다. 나의 공간은 여전히 가상 콘텐츠이며
저장·보상·획득 조건이나 새 게임 규칙을 추가하지 않았습니다.

다른 화면의 큰 영역은 앵커, 전체 배율은 CanvasScaler, 가장자리는 Safe Area로 대응합니다.
퍼즐 보드는 기존 좌표 체계를 유지합니다. 세로 화면을 대상으로 하며 가로 화면은 이번 범위에 없습니다.

## 재생성과 검증

`Pickup Arrow > Build Color UI Layout`은 씬 배치를 기본값으로 다시 만듭니다.
기존 공통 프리팹은 덮어쓰지 않지만, 직접 조정한 씬 배치와 가상 목록은 기본값으로 바뀝니다.
직접 편집한 씬을 유지하려면 재생성하지 않습니다.

`npm test`는 저장 후 프리팹 연결, Sprite 교체·복귀, 목록의 증가·비우기,
스크롤, 너비별 그리드 열 수와 기존 집무실·퍼즐 흐름을 검사합니다.

Unity `6000.6.11f1`에서 [회귀 검사](../color-layout/regression-results.json) 22개 묶음·433개 단언을 통과했습니다.
Windows 개발 빌드의 [실행 검사](player-results.json)에서도 동적 목록·스크롤과 집무실·퍼즐·발송 흐름을 확인했습니다.
기본 540×960 외에 [긴 휴대폰 화면](screenshots/phone-my-space.png),
[태블릿 화면](screenshots/tablet-letter.png)의 배치를 캡처해 확인했습니다.
