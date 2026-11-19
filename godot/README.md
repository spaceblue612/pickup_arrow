# Pickup Arrow

Godot 게임, Electron 제작 도구와 공용 엔진을 한 저장소에서 관리합니다.

| 모듈 | 책임 | 안내 |
|---|---|---|
| `../core/` | 공용 GDScript 규칙·생성·분석 엔진, 데이터 선언·검증, JSON CLI와 Node 호스트 | [코어 안내](../core/README.md), [문서](../core/docs/README.md) |
| `game/` | Godot 게임 화면·입력·스테이지 진행, 실제 스테이지 데이터 | [게임 안내](game/README.md), [문서](game/docs/README.md) |
| `../tool/` | Electron 편집기, 제작 데이터와 Sheets 통합, 배치 실험실 기획 | [툴 안내](../tool/README.md), [문서](../tool/docs/README.md) |
| `server/` | Sheets 게시·HTTP 응답을 담당하는 Apps Script와 향후 서버 코드 | [서버 안내](server/README.md), [문서](server/docs/README.md) |

`game`, `tool`, `server`가 공용 엔진과 데이터 계약을 `core`에서 사용합니다. `core`는 각 앱의 화면·콘텐츠·저장소를 참조하지 않습니다. 루트에는 프로젝트 안내·공통 개발 기준·워크스페이스 설정만 둡니다.

## 준비와 실행

Node.js 22 이상, npm, Godot 4.7.1을 사용합니다. 저장소 루트에서 실행합니다.

```bash
npm ci
npm run setup
npm run start:tool    # Electron 편집기
npm --prefix godot run start:game    # Godot 게임
npm --prefix godot run editor:game   # Godot 에디터
```

저장소 루트에서 실행하는 `npm ci`의 설치 후 작업과 `npm run setup`은 `godot/game/addons/pickup_core`를 공용 원본 `core/scripts`에 연결합니다. 공용 코드를 복사해 두 벌로 관리하지 않습니다. 현재 환경은 Linux에서 검증하며, Windows에서는 설정 스크립트가 디렉터리 정션을 사용합니다.

툴의 Godot 프로젝트 기본 경로는 최상위 `core/`입니다. 게임은 `godot/game/project.godot`을 사용합니다. Godot 실행 파일이 PATH에 없으면 툴 설정 또는 검사 실행 시 `ARROW_GODOT`을 지정합니다.

## 검사

```bash
npm run build:tool
npm run test:core
npm --prefix godot run test:game
npm run test:tool
npm --prefix godot run test:integrations
npm --prefix godot run test:server
npm --prefix godot test # 위 검사 그룹을 순서대로 모두 실행
```

변경 범위에 맞는 검사 선택은 [개발 원칙](DEVELOPMENT.md)과 [테스트 원칙](../core/docs/testing/testing_principles.md)을 따릅니다. `npm --prefix godot test`는 실패한 그룹 이후에도 다음 그룹을 실행하고 최종 실패를 반환합니다.

모노레포 전환 전부터 대형 생성 관련 검사 2종이 실패하고 있습니다. 전후 비교와 현재 검증 기록은 [전환 기록](../core/docs/monorepo/README.md)에 남깁니다.

## 데이터와 문서

- 게임 운영 데이터: `game/data/`.
- 편집기 제작 원본·복구본·설정: `../tool/authoring/`이며 Git에서 제외합니다.
- 실험실 자료의 예정 위치: `../tool/lab-data/`이며 제작 데이터와 분리합니다.
- 문서는 각 모듈의 `docs/<작업명>/`에 두고 해당 `docs/README.md`에서 찾습니다.
- 엔진 캐시·의존성·빌드 결과는 생성 파일로 취급하며 커밋하지 않습니다.
