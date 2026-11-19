# Arrow Studio

공용 Godot 코어를 사용하는 Electron 기반 스테이지 제작 도구입니다.

저장소 루트에서 `npm ci`로 의존성과 공용 연결을 준비하고 `npm run start:tool`로 실행합니다. Godot 프로젝트 기본 경로는 `core/`, 제작 데이터는 `tool/authoring/`입니다.

- [작업별 문서 목차](docs/README.md)
- [실행·설정·개발 안내](docs/development/README.md)
- [배치 실험실 기획](docs/placement-lab/README.md)
- [공용 코어](../core/README.md)

툴 전용 문서와 화면 자료는 `tool/docs/<작업명>/`에 모아 관리합니다.

배치 학습은 [현재 사용법](docs/placement-lab/experiment_lifecycle.md)과 [구현·검증 범위](docs/placement-lab/implementation_status.md)를 참고하세요. LLM 연결을 설정·검사한 뒤 작업 계획을 승인해야 분석을 시작합니다.

도구 빌드와 검사는 루트에서 `npm run build:tool`, `npm run test:tool`로 실행합니다.
