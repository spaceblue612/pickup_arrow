# 공용 코어

기존 Godot 게임·Electron 툴·향후 서버가 공유하는 규칙과 데이터 계약의 원본입니다.

- `scripts/`: 화면과 스테이지 운영에 독립적인 GDScript 규칙·보드 상태·생성기·분석기·JSON CLI.
- `contracts/`: 보드·화살·분석 결과 타입, 보드 입력 검증과 밸런스 snapshot 스키마.
- `host/`: Node.js에서 Godot를 실행하는 공용 호스트.
- `project.godot`: 툴·검사용 독립 헤드리스 엔진 프로젝트.
- `examples/`, `tests/`: 공용 예제와 단위·독립 실행 검사.
- `tooling/`: 워크스페이스 연결과 검사 실행 도우미.

최상위 `core/`에서 `contracts/`·`host/`·`scripts/`를 함께 관리합니다. Unity 게임은 별도로 이식한 C# 구현을 사용합니다.

GDScript 내부 참조는 파일 기준 상대 경로를 사용합니다. 게임에서는 `godot/game/addons/pickup_core` 연결을 통해 같은 소스를 불러옵니다. `BoardState`는 전달된 보드의 상태 전환을 담당하고, 스테이지 ID 로딩·다음 스테이지 진행은 게임의 `GameBoardState`에서 담당합니다.

저장소 루트에서 `npm run test:core`를 실행합니다. 게임·툴 디렉터리 없이 엔진만 복사하여 실제 행동 판정을 실행하는 회귀 검사도 포함합니다.

[문서 목차](docs/README.md) · [저장소 안내](../godot/README.md)
