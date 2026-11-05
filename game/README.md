# Godot 게임

`project.godot`이 게임을 구성하고 `main.tscn`을 시작 장면으로 사용합니다. 화면·입력·스테이지 운영은 `scripts/`, 운영 밸런스 snapshot은 `data/`에서 관리합니다.

규칙·생성·분석은 `addons/pickup_core`를 통해 `../core/scripts`의 원본을 사용합니다. 스테이지 목록을 읽고 다음 스테이지로 진행하는 동작은 `scripts/board_state.gd`의 `GameBoardState`가 공용 `BoardState`를 확장합니다.

저장소 루트에서 실행합니다.

```bash
npm run setup
npm run start:game
npm run editor:game
npm run test:game
```

단일 검사는 `node core/tooling/run-godot-tests.mjs game test_gameplay_core.gd`처럼 실행합니다. 개발용 밸런스 미리보기는 `godot --path game res://balance_preview.tscn`으로 엽니다.

[문서 목차](docs/README.md) · [저장소 안내](../README.md)
