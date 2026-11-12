# Pickup Arrow

현재 개발 프로젝트는 **Unity 6.6 (`6000.6.8f1`)** 기반의 [`unity/`](unity/)입니다.
기존 Godot 모노레포의 코드·데이터·Electron 도구·서버·문서는 [`godot/`](godot/README.md)에 보존했습니다.

## 실행

Unity Hub에서 `unity/` 폴더를 추가하고 `Assets/Scenes/Main.unity`를 열어 Play를 누르세요.
화면은 세로형이며 기본 실행 창은 540 × 960입니다. 외부 npm 패키지를 설치할 필요는 없습니다.

저장소 루트에서 실행할 수도 있습니다. 설치 경로가 다르면 `UNITY_EDITOR` 환경 변수로 Unity 실행 파일을 지정하세요.

```bash
npm run editor       # Unity 에디터에서 Main 씬 열기
npm start            # Main 씬을 열고 Play 시작
npm test             # C# 회귀 검사와 기존 규칙 결과 비교
npm run build        # Linux 실행 파일 빌드
npm run build:smoke  # 실행 검사용 Development 빌드
npm run test:player  # 실제 실행·전체 스테이지 진행·화면 저장
```

Unity 메뉴의 `Pickup Arrow > Stage Workshop`에서 스테이지를 편집합니다.
기존 `schema_version: 1` JSON을 가져오거나 내보낼 수 있으며 `Save Game Data`로 게임 데이터를 저장합니다.
Godot 실행 파일은 Unity 게임과 편집기에 필요하지 않습니다.

## 구조

| 경로 | 내용 |
|---|---|
| `unity/Assets/PickupArrow/Core/` | 데이터 계약·검증·막힘 판정·상태·분석·편집·생성 |
| `unity/Assets/PickupArrow/Runtime/` | 홈 화면·Canvas 보드와 화살표별 렌더러·마우스와 터치·확대 및 이동·제거 애니메이션과 소리 |
| `unity/Assets/PickupArrow/Editor/` | 스테이지 제작 도구·씬 구성·빌드·회귀 검사 |
| `unity/Assets/Resources/stages.json` | 기존 스테이지 3개·화살표 177개 |
| `unity/docs/` | [문서 목차](unity/docs/README.md) |
| `godot/` | 엔진 전환 전 모노레포 원본 |

기존 Electron 제작 도구·실험실·Sheets 연동·Apps Script는 `godot/`에 유지됩니다.
Unity 편집기의 생성기는 C#으로 새로 구현했으며 기존 Godot 난이도 프로필·생성 시드와 결과가 같다는 보장은 없습니다.
현재 이식 범위와 검증 기록은 [전환 문서](unity/docs/migration/README.md)를 참조하세요.
