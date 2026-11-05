# 서버 작업 기준

Sheets 게시·HTTP JSON 응답과 서비스별 코드는 이 모듈에서 관리합니다. 기존 Apps Script 원본은 `server/apps-script/balance-sheet/Code.gs`, 로컬 동기화 클라이언트는 `tool/integrations/balance-sheet/`에 있습니다.

공유 선언·검증은 `core/contracts/`에서 사용하고 서버 전용 구현·테스트·설정은 이 모듈에 두세요. 문서는 `server/docs/<작업명>/`에서 관리하세요. 원격 서비스 배포는 로컬 파일 변경과 구분하며 사용자 요청 없이 수행하지 마세요.

현재 Apps Script 서비스 외의 Node HTTP 서버는 구현하지 않았습니다. 서비스 검사는 루트에서 `npm run test:server`로 실행합니다.
