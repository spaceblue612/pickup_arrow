# 게임에 적용한 동화풍 UI

Unity `6000.6.11f1`의 `Assets/Scenes/Main.unity`에 실제 그래픽을 연결했습니다.
언덕·집무실 배경, 종이 패널, 녹색 버튼, 대화 인물은 서로 다른 Sprite입니다.
제목·본문·상태·버튼 문구는 uGUI Text이며, 카드 목록과 버튼 동작도 그대로 유지합니다.
인물과 가상 목록은 시각 확인용이며 새로운 시나리오·획득 조건을 확정하지 않습니다.

리소스는 `Assets/PickupArrow/Art/UI/Storybook-v1/`에 보관합니다.

| 파일 | 실제 적용 위치 |
|---|---|
| `hill-background.png` | 언덕·편지·발송 화면의 Background |
| `office-background.png` | 집무실 Background |
| `paper-panel.png` | 제목·안내·대화·목록 카드·보조 버튼·하단 메뉴 |
| `primary-button.png` | 시작·발송 등 주요 실행 버튼 |
| `baker-portrait.png` | 대화 인물, 가상 이야기 카드의 임시 인물 |
| `wood-title-plaque-v1.png` | 언덕·집무실·나의 공간·편지·퍼즐·발송 화면의 큰 제목 |

하단 탭은 선택 여부와 관계없이 밝은 종이 칸의 Sprite와 형태를 유지합니다.
선택된 칸만 연한 녹색으로 바뀌며 글자는 어두운 색을 유지합니다.
큰 제목은 별도 `TitlePlaque.prefab`으로 표시하고, 그림 비율을 유지한 현판 안에 별도 Text를 배치합니다.

원본 PNG, 투명도, 개별 Sprite 참조를 유지합니다. 종이 패널의 Border는 220px씩,
주요 버튼은 좌우 330px·상하 180px이며, 화면에서 장식이 과해지지 않도록 각 Image의
Pixels Per Unit Multiplier를 종이 5·버튼 6으로 적용했습니다.
카드 배경은 레이아웃 계산에서 제외되는 Surface 자식입니다.

`Pickup Arrow > Build Color UI Layout`은 현재 기본 스킨과 배치를 다시 적용합니다.
직접 수정한 배치나 개별 스킨을 유지하려면 이 메뉴를 실행하지 않습니다.

## 생성 기록

내장 `image_gen` 도구를 사용했습니다. 배경 하나·패널 하나·버튼 하나·인물 하나를
각각 생성했고 패널·버튼·인물은 투명 배경을 요청했습니다. 이미지에 글자나 완성 UI를 넣지 않았습니다.
언덕 배경은 기존 `Art/Resources/WindHill/FloatingHillBackdrop.png`의 게임용 사본을 사용했습니다.
새 PNG를 기존 이미지 위에 덮어쓰지 않았습니다.
이후 시안을 참고한 나무 현판 이미지를 별도로 생성해 큰 제목에 적용했습니다.

### 집무실 배경 프롬프트

Create ONE background illustration asset for a cozy Korean mobile letter-delivery puzzle game. Portrait 2:3 composition. Hand-painted watercolor/gouache storybook, warm morning cream and honey wood, sage foliage, subtle paper grain. Interior of a tiny wind-hill post office: wooden writing desk across lower half, a red mailbox and old wooden cubby shelves in upper left, open window in upper right overlooking sunlit green hills and a distant windmill, a small vase of daisies, closed envelopes, blue amber coral ink bottles on desk. Quiet central space, delightful handcrafted detail. No people, no readable letters, NO text, NO panels, NO buttons, NO UI, NO border or frame. This is scenery only, to sit behind independently rendered Unity UI.

### 종이 패널 프롬프트

One single reusable blank cream parchment UI panel sprite for a gentle watercolor storybook mobile game, landscape 3:2 canvas. TIGHT CROP, panel fills almost entire canvas with only 1 percent transparent margin. Rounded rectangular silhouette with softly chamfered corners, subtle ivory handmade paper grain, delicate double warm gold outline, small restrained gold corner flourishes entirely near corners, light soft ambient shadow. Large completely blank even cream center. Straight horizontal and vertical edges so center and edge segments can be stretched with Unity 9-slicing. Front view, flat UI asset, no perspective. Transparent outside the panel. No text, no lettering, no characters, no objects, no other elements. Exactly ONE panel, no sprite sheet.

### 주요 버튼 프롬프트

One single reusable primary button sprite for a cozy hand-painted storybook mobile game. VERY WIDE horizontal 3:1 aspect ratio, tight crop with at most 1 percent transparent margin around button. Rounded rectangular pill with deep olive green and sage painted surface, subtle lighter upper edge, delicate double ivory and muted gold outline, tasteful soft shadow, handmade gouache paper texture. Blank uninterrupted center, no symbols or lettering. Straight long upper and lower edges for Unity 9-slicing; rounded corners and caps stay at ends. Flat front view, no perspective, transparent outside. Exactly ONE button, NOT a sheet, NO text, NO icons, NO scene.

### 임시 인물 프롬프트

Create ONE isolated waist-up character portrait sprite for a cozy hand-painted storybook letter-delivery game. Kind middle-aged baker with soft round face, dark curled mustache, rosy cheeks, warm brown flat cap, white shirt and beige apron. Friendly slightly wistful smile, hands loosely folded near chest, simple readable silhouette, body facing slightly right and looking at viewer, head completely visible. Gouache watercolor picture-book art with cream honey and sage palette, soft fine brown outlines, warm sunlight, restrained charming detail. True transparent background, no frame, no lettering, no UI, no scenery, no extra characters. Portrait usable in a Unity dialogue card.

### 나무 현판 프롬프트

내장 ImageGen에 `docs/concept/images/v0.5/wind-post-office-gameplay.png`를 참고·편집 대상으로 전달하여
첫 화면의 현판을 글자 없는 독립 이미지로 재구성했습니다. 원본 시안은 보존했습니다.

Extract and faithfully recreate ONLY the decorative wooden title sign seen at the top of the FIRST game screen in the reference, as a separate reusable Unity UI sprite. Remove ALL writing. Keep the whimsical storybook silhouette: long horizontal wooden nameplate with softly scalloped curved sides, a slightly raised arch at the top center, warm ivory painted wood center, honey-brown carved/beveled wooden rim, fine gold inner outline, tiny restrained sage leaf decoration at the two outer ends. Light watercolor/gouache handmade feel matching the reference. Make the sign WIDE, about 4:1 overall width-to-height, with a broad empty center for separately rendered Korean text. Centered front-facing flat sign, no perspective. Tight crop with just 1 percent transparent margin. Absolutely no text, no letters, no icons in the center, no background, no other UI, no scene. Output ONLY ONE blank wooden title plaque on genuine transparent background. Preserve the reference source unchanged.

## 적용 화면

- [언덕](../color-layout/screenshots/hill.png)
- [집무실](../color-layout/screenshots/office.png)
- [편지와 인물](../color-layout/screenshots/letter.png)
- [나의 공간](../color-layout/screenshots/my-space.png)

회귀 검사는 [결과 파일](skin-tests.json)에 보관합니다. 세로 휴대폰과 태블릿 비율의 화면도
캡처하여 배경 잘림·글자·패널과 버튼 테두리를 확인합니다.
탭 색상·나무 현판 변경까지 22개 묶음·433개 단언이 통과했습니다.
앞선 기본 스킨 단계의 Windows 개발 빌드 [실행 검사](player-results.json)에서는
목록·스크롤·집무실·퍼즐·발송 동작이 통과했습니다.
