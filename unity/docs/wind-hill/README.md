# 바람언덕 첫 편지

현재 Main 씬은 [단색 uGUI 레이아웃](../color-layout/README.md)입니다.
아래 삽화·풍차·봉투 연출은 이전 시제품 설명이며, 현재는 같은 진행을 색상 패널과 텍스트로 표시합니다.

저장소 루트에서 `npm start`를 실행하면 Unity 6.6이 Main 씬을 재생합니다.

1. 기본 홈 집무실에서 일반 스토리와 완료 판 수를 확인하고 일반 퍼즐을 바로 시작합니다.
2. 하트 3개로 시작하며 막힌 화살을 잘못 선택할 때마다 1개를 차감합니다.
3. 성공 결과에서 다음 퍼즐 또는 집무실로, 실패 결과에서 재도전 또는 집무실로를 선택합니다.
4. 마지막 판 성공 후 스토리 클리어 결과를 거쳐 집무실로 돌아옵니다.

현재 데이터는 한 이야기·한 판이며 진행은 실행 중 유지합니다. 상태는 PickupArrowGame.OfficeMode의 Story, Puzzle, Success, Failure, StoryClear입니다. 공용 BoardState를 재사용하며, 일반 퍼즐 진입에는 편지 발송 과정을 사용하지 않습니다.

## CLI 검증

npm test에 하트 차감, 실패 입력 차단, 재도전, 성공 진행 갱신, 스토리 완료 복귀 검증을 추가했습니다. 에디터가 열려 있으면 임시 프로젝트 사본에서 배치 검사합니다. PlayerSmoke도 새 결과 흐름을 따릅니다.

## 리소스

배경과 한글 글꼴은 `Assets/PickupArrow/Art/Resources/WindHill/`에 있습니다. 글꼴은 Noto Sans CJK KR Regular의 한글·기본 라틴 문자 서브셋이며, 같은 폴더에 OFL 라이선스를 포함했습니다.

내장 ImageGen으로 배경을 생성한 뒤 풍차 날개를 배경에서 제거했습니다. 날개와 봉투는 Unity에서 따로 그려 움직입니다. 다음은 배경 생성 프롬프트입니다.

> Use case: illustration-story. In-game background art, vertical full-bleed 2:3 composition for the playable village hub of a cozy Korean letter-delivery game. Hand-painted gouache picture book. Show a tiny grassy island floating high over a sea of pearly mist and clouds, with a clear distant cloud horizon and a house-sized antique wooden windmill on the upper-right grassy rise, its four cloth sails distinctly separated against blue sky. Below it in the middle ground, a big broad deciduous tree to the left, a clearly visible red rural mailbox under it in the left-center of the frame (about x=32%, y=54%), and a wooden table and chair near the mailbox. A little weathered satchel with a sealed letter is on the table. Meadow flowers and a winding footpath. Soft warm morning light, cool teal fog and sunny greens, tactile gouache texture, strong silhouette, lower fifth grassy and relatively quiet for UI. No people, no text, no labels, no UI, no border.

풍차 배경 수정 프롬프트입니다.

> Remove the four sails/blades of the windmill from this image, including the sail arms extending from the center axle, while preserving the windmill building and its small round center axle so the game can animate its own separate sails. Fill the removed sail shapes with the original adjacent blue sky and the missing texture of the existing wooden tower where needed. Keep sail-free wooden tower, small axle hub position, dimensions, camera framing, landscape, tree, red postbox, satchel, foreground grass, and all colors consistent. 2:3 portrait. No text or interface elements. Make no other changes.
