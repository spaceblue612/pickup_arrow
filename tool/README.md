# Arrow Studio

통합 제작실은 루트에서 `npm.cmd run start:studio --workspace pickup-arrow-editor`로 실행합니다. [제작실 열기](http://127.0.0.1:4177/studio) · [제작부터 이관까지](docs/studio/README.md)

[통합 제작 도구 설계와 VNG 색인](docs/studio/README.md)에서 목표 흐름을 확인하세요. 아래는 현재 도구별 실행 방법입니다.

공용 Godot 코어를 사용하는 Electron 기반 스테이지 제작 도구입니다.

저장소 루트에서 `npm ci`로 의존성과 공용 연결을 준비하고 `npm run start:tool`로 실행합니다. Godot 프로젝트 기본 경로는 `core/`, 제작 데이터는 `tool/authoring/`입니다.

- [작업별 문서 목차](docs/README.md)
- [경량 웹 맵 편집기](docs/maps/README.md) · `npm.cmd run start:maps --workspace pickup-arrow-editor`
- [편지 제작실](docs/story/README.md) · 저장소 루트에서 `npm run start:story --workspace pickup-arrow-editor`
- [실행·설정·개발 안내](docs/development/README.md)
- [배치 실험실 기획](docs/placement-lab/README.md)
- [공용 코어](../core/README.md)

툴 전용 문서와 화면 자료는 `tool/docs/<작업명>/`에 모아 관리합니다.

배치 학습은 [현재 사용법](docs/placement-lab/experiment_lifecycle.md)과 [구현·검증 범위](docs/placement-lab/implementation_status.md)를 참고하세요. LLM 연결을 설정·검사한 뒤 작업 계획을 승인해야 분석을 시작합니다.

도구 빌드와 검사는 루트에서 `npm run build:tool`, `npm run test:tool`로 실행합니다.
