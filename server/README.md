# 서버

기존 Google Sheets 기반 밸런스 게시·읽기 API와 향후 서버 코드를 관리합니다.

- `apps-script/balance-sheet/Code.gs`: Sheets 설정 메뉴, 데이터 검증·게시와 HTTP JSON 응답.
- `tests/`: Apps Script를 격리한 Node VM에서 실행하는 회귀 검사.
- `docs/balance-sheet/`: 설치·배포·게시·마이그레이션 안내.

서비스 원본은 Apps Script 환경에 설치하여 실행합니다. 별도로 실행하는 Node HTTP 서버는 아직 구현하지 않았습니다. 로컬 동기화 CLI는 `tool/integrations/balance-sheet/`, 공유 스키마는 `core/contracts/`에서 관리합니다.

저장소 루트에서 `npm run test:server`로 검사합니다. 이번 구조 변경에서 원격 배포는 수행하지 않습니다.

[문서 목차](docs/README.md) · [저장소 안내](../README.md)
