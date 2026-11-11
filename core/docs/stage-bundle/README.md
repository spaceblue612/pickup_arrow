# 고정 맵 묶음 계약 v1

`core/contracts/stage-bundle.mjs`가 게시 계약을 검사합니다. 게임은 `game/scripts/stage_catalog.gd`에서 같은 계약으로 읽습니다.

파일은 `{ "schema_version": 1, "stages": [맵, ...] }`입니다. 배열 순서가 진행 순서이고 스테이지 ID는 순번과 독립적입니다. 1~500개, UTF-8 JSON 파일 32MiB 이하이며 중복 ID를 허용하지 않습니다.

개별 맵은 기존 [JSON CLI 계약](../core-bridge/core_bridge.md)의 `id`, `grid_size`, `blocked_cells`, `arrows`를 사용합니다. 화살표는 `id`, `head_cell`, `cells`, `direction`만 전송합니다. 좌표는 1부터 시작하며 몸체는 머리부터 이어지는 순서입니다. `head_cell`은 기존 계약 호환을 위해 유지합니다. 편집 정보·seed·분석 결과·풀이 순서는 전송하지 않습니다.

툴은 공용 코어의 authoring 규칙(최소 길이 2)과 전체 풀이 가능성을 검사한 뒤 모든 맵을 한 번에 게시합니다. 게임은 JSON 변환과 플레이 규칙 검사 후에만 카탈로그 전체를 교체합니다. 실패하면 이전 정상 파일·목록을 보존하며 맵을 재생성하지 않습니다.
