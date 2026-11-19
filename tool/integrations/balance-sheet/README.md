# Sheets 로컬 동기화

게시된 밸런스 snapshot을 검증하고 `tool/authoring/balance-snapshot.json`에 반영하는 제작용 CLI입니다. 실제 요청 URL은 환경 변수로 전달합니다.

서버 설치·게시·구조 마이그레이션은 [Apps Script 운영 안내](../../../godot/server/docs/balance-sheet/README.md)를 따릅니다. 서버 원본은 `server/apps-script/balance-sheet/Code.gs`, 공유 스키마는 `core/contracts/balance-schema.mjs`입니다.

저장소 루트에서 실행합니다.

```bash
export PICKUP_ARROW_SHEETS_URL="https://script.google.com/macros/s/.../exec"
node tool/integrations/balance-sheet/cli.mjs sync
```

기본 출력은 실행한 디렉터리와 관계없이 이 저장소의 `tool/authoring/balance-snapshot.json`입니다. `--output`으로 다른 경로를 명시할 수 있습니다. 요청·JSON·검증에 실패하면 마지막 정상 snapshot을 유지합니다. URL과 자격 증명은 커밋하지 않습니다.

검사는 루트에서 `npm run test:integrations`로 실행합니다. 게임은 이 생성 실험 snapshot을 사용하지 않습니다. 게임 데이터는 툴의 게임 내보내기로 전달합니다.
