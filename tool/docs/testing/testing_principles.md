# 에디터 검사 안내

검사 범위 선택·모듈 구성·게임플레이 회귀·결과 보고는 [저장소 공통 테스트 원칙](../../../core/docs/testing/testing_principles.md)을 따릅니다. 이 문서는 Electron 편집기의 기능별 검사 명령을 관리합니다.

## 에디터 검사 선택표

아래 명령은 `tool/`에서 실행합니다. 화면 검사 명령에는 빌드·타입 검사가 포함됩니다.

| 변경 범위 | 먼저 선택할 검사 |
|---|---|
| 경량 웹 맵 편집기 | 루트에서 `node --test tool/tests/map-browser.test.mjs`, `npm.cmd run smoke:maps --workspace pickup-arrow-editor` |
| 스테이지 흐름 | 루트에서 `node --test tool/tests/flow.test.mjs`, `npm.cmd run smoke:flow --workspace pickup-arrow-editor` |
| 보드 크기 비율 | 루트에서 `node --test tool/tests/size-mix.test.mjs`로 비율·잠금·재현성·미션 보존을 검사한다. |
| 게임 전송 목록·순서·내보내기 | 루트에서 `node --test tool/tests/game-export.test.mjs tool/tests/export-selection.test.mjs`, 빌드 후 `tool/`에서 `npm exec -- electron . --smoke-test=game-export,game-export-updates` |
| 가까운 흐름 독립 실험 | 루트에서 `npm run test:flow-lab --workspace pickup-arrow-editor`, `npm run smoke:flow-lab --workspace pickup-arrow-editor` — 실제 생성·평가·복원과 기존 데이터 격리 |
| LLM 공급자·모델·키·연결 선택 | 루트에서 `node --test tool/tests/codex-connection.test.mjs tool/tests/llm-connections.test.mjs tool/tests/learning-adapter.test.mjs tool/tests/learning-store.test.mjs tool/tests/learning-service.test.mjs`, `./tool/node_modules/.bin/electron tool/tests/llm-connections-smoke.mjs`; 실험 연결부 변경 시 실험실 검사 추가 |
| 현재 스테이지 배치 현황·자동 갱신 | `node --test tests/live-board-stats.test.mjs`, 빌드 후 `npm exec -- electron . --smoke-test=stats` |
| 자동 배치 설정 UI·대상 선택·접이식 설정표 | `npm run smoke:placement` |
| 공통 화면 배치·인스펙터·반응형 크기 | `npm run smoke:layout`와 영향을 받는 UI 모듈 |
| 글자 크기·환경설정 | `npm run test:settings`, `npm run smoke:preferences` |
| 화살 모양 계산 | `npm run test:geometry`; 입력 동작도 바뀌면 `smoke:editing` 추가 |
| 영역 이동·경계 계산 | `npm run test:regions`; 관련 화면 검사 추가 |
| 보드 확대·축소·좌표 변환 | `npm run test:camera`; 관련 입력 또는 배치 검사 추가 |
| 점유율 등 보드 수치 계산 | `npm run test:metrics` |
| 알림 표시 | `npm run test:notice`; 화면 배치도 바뀌면 `smoke:layout` 추가 |
| 후보·버전·복구 저장 | `npm run test:library`, `npm run smoke:workflow` |
| Godot 연결·요청 처리 | `npm run test:core`, `npm run smoke:workflow` |
| 수동 편집·드래그·회전·복제 | `npm run smoke:editing` |
| 화면 테스트 선택기·준비 데이터 | `npm run test:smoke-runner`와 변경한 실행 경로의 대표 모듈 |

`npm run smoke`는 앱 시작과 권한 격리만 확인하는 짧은 검사입니다. 기능 검사나 전체 검사를 통과했다는 의미로 사용하지 않습니다. 단위 검사 전체는 `npm test`, 화면 검사 전체는 **명시적으로** `npm run smoke:all`로 실행합니다.

빌드 후 여러 모듈만 한 번에 선택할 수도 있습니다.

```bash
npm run build
npm exec -- electron . --smoke-test=placement,layout
```

잘못된 모듈 이름은 오류로 종료하며 전체 검사로 대체하지 않습니다. 모듈별 시작·완료와 소요 시간은 `EDITOR_SUITE_START`, `EDITOR_SUITE_DONE`에, 실제 실행한 목록과 결과는 `EDITOR_SMOKE`에 남습니다.

