# 모노레포 전환 — 2026-11-02

> 2026-11-12: 공용 코어는 최상위 `core/`, Electron 제작 도구는 최상위 `tool/`로 분리했습니다. 기존 Godot 게임·서버는 `godot/game/`, `godot/server/`에 있습니다. 코어 내부 `contracts/`·`host/`·`scripts/`는 유지하며 Unity는 별도 C# 구현을 사용합니다. 이번 경로 이동 검증: 툴 타입 검사·빌드, 툴 검사 37종, 코어 Node 검사 7종, Godot 게임 필수 검사 4종, Sheets·서버 검사 2종 통과. 코어 Godot 검사는 14종 중 12종 통과했고 아래에 기록된 기존 대형 생성 검사 2종이 다시 실패했습니다. Godot 규칙·생성·검사 스크립트의 내용은 이동 전과 동일합니다. 아래는 이전 전환 당시 기록입니다.

## 소유권과 의존 방향

| 모듈 | 관리하는 내용 |
|---|---|
| `core/` | 공용 GDScript 규칙·생성·분석·보드 상태, 데이터 타입·검증·밸런스 스키마, JSON CLI와 Node 프로세스 호스트 |
| `game/` | Godot 화면·입력·스테이지 목록·진행, `project.godot`, 장면·운영 데이터·게임 검사·설계 이력 |
| `tool/` | Electron 제작 도구, 제작 원본·설정·복구, Sheets 통합, 편집기·실험실 전용 문서 |
| `server/` | 기존 Sheets 게시·HTTP 응답 Apps Script, 서비스 검사·운영 문서와 향후 서버 코드 |

앱이 `core`를 사용하며 공용 코어는 앱의 콘텐츠·UI·저장소를 참조하지 않습니다. `core/project.godot`은 독립 헤드리스 프로젝트입니다. 게임의 `addons/pickup_core`는 `core/scripts`를 연결하고, 공유 스크립트는 파일 기준 상대 preload를 사용합니다. `npm run setup`이 연결을 확인하거나 생성합니다.

`BoardState`에서 스테이지 카탈로그 의존을 분리했습니다. 공용 보드 상태 전환은 코어에, ID로 스테이지 열기·다음 스테이지 진행은 게임의 `GameBoardState`에 둡니다. 외부에 반환하는 이벤트·상태 enum과 기존 게임 동작은 회귀 검사로 확인합니다.

## 주요 경로 이행

| 이전 위치 | 현재 위치 |
|---|---|
| 루트 Godot 프로젝트·장면 | `game/project.godot`, `game/main.tscn`, `game/balance_preview.tscn` |
| 루트 `scripts/` | 공유 코드는 `core/scripts/`, 게임 전용 코드는 `game/scripts/` |
| 루트 `tests/` | 독립 코어 검사는 `core/tests/`, 게임·카탈로그 통합 검사는 `game/tests/` |
| `data/stage_balance.json` | `game/data/stage_balance.json` |
| `authoring/` | `tool/authoring/` — 원본·복구·백업 8개 파일을 체크섬으로 보존 확인 |
| `tools/balance_sheet/` | 로컬 CLI는 `tool/integrations/balance-sheet/`, Apps Script는 `server/apps-script/balance-sheet/`, 공용 스키마는 `core/contracts/` |
| `MyRequest/` | `game/docs/requirements/` — 게임 원요구사항 |
| `.vello-workspace/game-track/` | `game/docs/history/` — 설계·스프린트 이력 |
| 루트 `docs/` | 게임 문서는 `game/docs/`, 공용 계약·검사 원칙은 `core/docs/` |
| 툴의 보드 타입·검증·Godot 호스트 | `core/contracts/`, `core/host/` |
| 앱별 npm 설치 설정 | 루트 npm workspaces와 단일 `package-lock.json` |

루트에는 `README.md`, `AGENTS.md`, `DEVELOPMENT.md`, npm 설정·lockfile과 Git·환경 설정을 둡니다. 기존 `.godot/` 캐시는 직접 수정하지 않았으며 새 프로젝트 캐시도 생성 파일로 제외합니다.

툴의 기본 엔진 경로는 `core/`입니다. 저장된 설정이 이전 저장소 루트나 이 저장소의 `game/`을 가리킬 때만 `core/`로 이행하고, 외부 사용자 지정 프로젝트는 보존합니다. Sheets 동기화의 기본 출력은 호출한 작업 디렉터리와 관계없이 이 저장소의 `game/data/stage_balance.json`입니다.

## 검증 기록

아래는 관련 수정 후 재검사까지 포함한 최종 집계입니다. 모노레포 전환 전 필수 게임 회귀 4종은 모두 통과했고, 아래 대형 생성 검사 2종은 전환 전에도 실패했습니다.

| 검사 | 결과 |
|---|---|
| 공용 코어 Node 검사 | 3개 파일 통과 — 스키마, Godot 호스트, 게임·툴 없는 독립 엔진 실행 |
| 코어 Godot 검사 | 7종 중 6종 통과, 기존 대형 보드 검사 1종 실패 |
| 게임 Godot 검사 | 14종 중 13종 통과, 기존 대형 생성 검사 1종 실패 |
| 필수 게임 회귀 | 게임플레이·카탈로그·플레이 흐름·화살 배치 4종 통과 |
| 툴 Node 검사 | 17개 파일 통과 |
| Sheets 로컬 통합 Node 검사 | 1개 파일 통과 |
| Apps Script 서비스 Node 검사 | 1개 파일 통과 |
| TypeScript·Vite 빌드 | 통과 |
| Electron workflow 화면 검사 | 통과 — 실제 코어 분석·그리기·실행 취소·후보 버전·분기·3단계 풀이 재생 |
| 문서의 실제 CLI 예제 | 독립 코어에서 요청 JSON을 읽고 검증 응답 생성 확인 |
| 설치 설정 | 빈 임시 워크스페이스의 `npm ci --dry-run --offline --ignore-scripts` 통과. 기존 의존성 URL·무결성 값·다른 플랫폼의 선택 의존성을 루트 lockfile에 보존 |

기존 실패는 기준을 완화하지 않고 유지합니다.

- `core/tests/test_dependency_targeting_large_board.gd`: 12×12·15×15에서 첫 후보·기본 seed를 기대하지만 실제로 두 번째 후보와 seed 1120015·1150018을 선택합니다. 이동 전후 동일합니다.
- `core/tests/test_large_stage_generation.gd` (게임의 실시간 생성 제거 후 코어로 이동): STAGE-010의 시간 제한·의존 목표를 충족하지 못합니다. 이동 전에도 약 83초가 걸린 검사이며 실패 항목이 동일합니다.

공통 코드와 게임 프로젝트가 이동한 뒤 새 캐시에서도 미리보기가 동작하도록 전역 클래스 캐시 의존을 직접 preload 타입으로 바꿨습니다. 현재 검증 환경은 Linux이며 다른 운영체제의 실제 실행 검증은 수행하지 않았습니다.

## 후속 작업의 기준

문서는 소유 모듈의 `docs/<작업명>/`에 모읍니다. 새 앱이 공통 선언이나 규칙을 필요로 하면 `core`의 계약을 확장하고 관련 앱 검사를 함께 수행합니다. 툴 전용 실험 행태와 학습은 실험실 모듈에 남기며 검증 전에 공용 엔진 기본 동작으로 반영하지 않습니다.

[저장소 안내](../../../godot/README.md) · [코어 문서 목차](../README.md)
