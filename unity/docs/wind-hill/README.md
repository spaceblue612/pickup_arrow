# 바람언덕 첫 편지

저장소 루트에서 `npm start`를 실행하면 Unity 6.6이 Main 씬을 재생합니다.

1. 안개 바다 위 바람언덕에서 우체통을 엽니다. 탁자 위 가방에서는 견습 우체부 앞으로 온 발신인 미상의 편지를 따로 읽을 수 있습니다.
2. 우체통의 **오래된 친구에게**를 읽고 **발송 준비하기**를 누릅니다.
3. 종이판의 화살 9개를 모두 걷어 편지가 갈 길을 엽니다. 결과 창 또는 언덕의 우체통에서 **편지 보내기**를 누릅니다.
4. 봉투가 바람을 타고 날아가고, 돌아온 바람에 풍차가 빨라집니다. 보낸 편지는 우체통에서 다시 읽을 수 있습니다. 첫 편지 진행은 실행 중에 유지합니다.

첫 편지 사연과 한 판 구성은 [세계관 설정안](../../../docs/game-design/categories/06-scenario.md)을 바탕으로 한 시제품 선택입니다. 보드는 `Assets/Resources/stages.json`에서 편집합니다. 기존 스테이지 선택 화면과 데이터는 `Assets/PickupArrow/Legacy/`에 보존했습니다. 두 씬은 보드 규칙과 렌더러를 공유합니다.

## CLI 검증

`npm test`로 시작 씬, 한글 글꼴, 첫 편지 보드 및 기존 퍼즐 규칙을 검사합니다. Linux에서는 `npm run build:smoke` 다음에 `npm run test:player`를 실행하면 우체통, 가방 속 편지, 퍼즐 및 발송 준비, 봉투 비행과 풍차 변화의 캡처와 검증 결과를 얻습니다.

## 리소스

배경과 한글 글꼴은 `Assets/PickupArrow/Art/Resources/WindHill/`에 있습니다. 글꼴은 Noto Sans CJK KR Regular의 한글·기본 라틴 문자 서브셋이며, 같은 폴더에 OFL 라이선스를 포함했습니다.

내장 ImageGen으로 배경을 생성한 뒤 풍차 날개를 배경에서 제거했습니다. 날개와 봉투는 Unity에서 따로 그려 움직입니다. 다음은 배경 생성 프롬프트입니다.

> Use case: illustration-story. In-game background art, vertical full-bleed 2:3 composition for the playable village hub of a cozy Korean letter-delivery game. Hand-painted gouache picture book. Show a tiny grassy island floating high over a sea of pearly mist and clouds, with a clear distant cloud horizon and a house-sized antique wooden windmill on the upper-right grassy rise, its four cloth sails distinctly separated against blue sky. Below it in the middle ground, a big broad deciduous tree to the left, a clearly visible red rural mailbox under it in the left-center of the frame (about x=32%, y=54%), and a wooden table and chair near the mailbox. A little weathered satchel with a sealed letter is on the table. Meadow flowers and a winding footpath. Soft warm morning light, cool teal fog and sunny greens, tactile gouache texture, strong silhouette, lower fifth grassy and relatively quiet for UI. No people, no text, no labels, no UI, no border.

풍차 배경 수정 프롬프트입니다.

> Remove the four sails/blades of the windmill from this image, including the sail arms extending from the center axle, while preserving the windmill building and its small round center axle so the game can animate its own separate sails. Fill the removed sail shapes with the original adjacent blue sky and the missing texture of the existing wooden tower where needed. Keep sail-free wooden tower, small axle hub position, dimensions, camera framing, landscape, tree, red postbox, satchel, foreground grass, and all colors consistent. 2:3 portrait. No text or interface elements. Make no other changes.
