새 컨텍스트 지침 시작에는 항상 "동탄야호~" 를 외쳐

# 저장소 기여 가이드

설명과 결과는 간결한 한국어 존댓말로 작성하세요.
현재 개발 대상은 Unity 6.6 (6000.6.8f1) 프로젝트 `unity/`입니다.
Electron 화살·맵 제작 도구와 제작 데이터는 게임과 같은 최상위 `tool/`에서 관리합니다.
공용 데이터 계약·Node 호스트·Godot 규칙 엔진은 최상위 `core/`에서 관리합니다.
기존 Godot 게임·서버는 사용자의 엔진 전환 요청에 따라 `godot/`에 보존했습니다.
Godot 전용 지침은 `godot/AGENTS.md`에 있으며 Unity 작업에는 적용하지 않습니다.
공용 게임 규칙은 `unity/Assets/PickupArrow/Core/`, 화면과 입력은 `Runtime/`,
에디터 도구와 검증은 `Editor/`, 운영 데이터는 `Assets/Resources/stages.json`에 둡니다.
게임에서 사용할 사운드와 그래픽은 참고용 에셋을 직접 참조하지 말고 `unity/Assets/PickupArrow/` 안의 용도별 폴더에 사본을 두어 관리하세요.
엔진과 무관한 게임 공통 문서는 루트 `docs/`에 두고 목차에 연결하세요. 컨셉·아이디어는 `docs/concept/`, 게임 기획 항목과 정의는 `docs/game-design/`에서 관리합니다.
Unity 구현·검증·개발 도구 문서는 `unity/docs/`에 두고 해당 목차에 연결하세요.
Unity의 Library/, Temp/, Logs/, obj/는 생성 파일이므로 수정하거나 커밋하지 마세요.
규칙·상태 전환·데이터 검증 변경 시 회귀 검증을 추가하고 Unity 배치 검사를 실행하세요.
C#은 기존 스타일을 따르며 공용 코드는 복제하지 마세요.

`docs/node-graph/pickup-arrow.vng`는 전용 Vello Node Graph 도구와 MCP를 이용해 처리 로직과 상태 정보를 기록하고 이슈를 관리합니다.
