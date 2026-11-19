# 이미지 생성 기록

- 생성일: 2026-11-18
- 방식: 내장 `image_gen` 도구, 신규 이미지 생성, 불투명 배경
- 결과: [가상 플레이 화면](wind-post-office-gameplay.png)
- 용도: 바람 우체국의 분위기와 잉크 수집 목표를 보여주는 컨셉 검토용입니다.
- 검토: 한 장의 세로 화면에 목표 수량, 색별 병, 격자 화살, 마지막 빨강 수집 장면이 표현되었습니다. 한글 주요 문구를 확인했습니다. 실제 구현에서는 배경 장식 축소, 화살 겹침·탈출 가능성 검증, 모든 색 화살에 모양 표식 적용이 필요합니다.
- 한계: 규칙 엔진으로 만든 스테이지 또는 실제 실행 스크린샷이 아닙니다. 하단 아이템도 후보이며 출시 확정 기능이 아닙니다.
- 원본은 생성 도구 저장소에 보존하고 이 폴더에 복사했습니다. 게임 런타임에서 직접 사용하는 에셋은 아닙니다.

## 최종 생성 프롬프트

```text
Use case: ui-mockup. Create one memorable, polished portrait mobile puzzle game screenshot concept for "바람 우체국" (Wind Post Office), Korean language. NOT a promotional poster, NOT a pipe puzzle, NOT a match-three. It is a playable-looking grid arrow extraction puzzle with a small ink-collection goal above it. Tall portrait composition approx 2:3, no phone frame. Visual mood lyrical, peaceful, restrained cuteness, cozy illustrated storybook, soft cream paper, desaturated sky blue, sage green, honey yellow, coral red. Crisp readable game UI and substantial clear board. Delicate paper texture and modest wood trim. No visual clutter or heavy fantasy effects.
Layout: Top 12% a small village post office window showing distant clouds, two quiet houses, a tiny mail bird; title exactly "바람 우체국", modest stage chip "편지 024". A small envelope with a flower drawing is on a writing desk, recipient caption exactly "꽃집 할머니께". This is integrated shallow background, not dominating board.
Next 20% goal area: headline exactly "잉크를 모아 편지를 써요". On a shallow shelf show three beautiful squat ink bottles with color plus distinct icon labels: yellow SUN icon bottle full with "3/3" and tiny check mark; blue DROPLET icon bottle full with "2/2" and tiny check mark; coral red FLOWER icon bottle two-thirds full with "2/3". Thin sample colored strokes on the envelope suggest the letter to be written. One tiny red droplet flying up from the puzzle board toward the red bottle implies collection, without obscuring board. Caption small "빨강 잉크 한 방울만 더".
Middle to lower 55%: very prominent 9x10 fine cream grid puzzle board with roughly 24 separate LONG THIN BENT POLYLINE ARROWS laid FLAT on a square grid. Distinct one-headed arrows of lengths 3-8 cells, many L and stair bends and some straight arrows; each has exactly ONE triangular arrowhead and a rounded tail, right angle bends, consistent thickness, separate disjoint nonoverlapping occupied cells, no connected network. All arrow heads align with last segment direction. Most arrows muted slate teal, with 4 mustard yellow, 4 blue, 3 coral red arrows mixed in. Large enough to inspect and tap. Arrows remain the central visual subject. Many obstruct one another along their forward direction as in a real arrow-removal puzzle. Near the upper right edge, highlight one short coral right-pointing bent arrow with a very subtle cream glow, visibly free to exit the board to the right; short red translucent trail suggests it is being extracted, with small red droplet traveling toward red ink bottle. Other arrows remain still. No destination paths, no pipe connectors, no tracks, no parcels moving through board, no water, no windmills, no spatial rescue gameplay. This is collecting colors by removing arrows.
Bottom 10% understated inventory UI with three small round tactile buttons: tiny bird icon caption "도움", glass wind bottle icon caption "바람", eraser icon caption "되돌리기", with tiny stock counts. Avoid purchase buttons or gem offers. Bottom subtle progress line exactly "오늘 전한 편지 12통". Do not include victory overlay: this is one move before finishing, showing meaningful partial progress. Typography charming but clear Korean, hierarchy disciplined. Quiet delight, a real coherent gameplay screen, sophisticated casual illustration rather than exaggerated babyish cartoon. No English text, no watermark.
This is an imagined concept screenshot, not a real implemented build.
```

