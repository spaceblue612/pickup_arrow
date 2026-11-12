새 컨텍스트 지침 시작에는 항상 "동탄야호~" 를 외쳐

# 저장소 기여 가이드

설명과 결과는 간결한 한국어 존댓말로 작성하세요.
현재 개발 대상은 Unity 6.6 (6000.6.8f1) 프로젝트 `unity/`입니다.
기존 Godot 모노레포 전체는 사용자의 엔진 전환 요청에 따라 `godot/`에 보존했습니다.
Godot 전용 지침은 `godot/AGENTS.md`에 있으며 Unity 작업에는 적용하지 않습니다.
공용 게임 규칙은 `unity/Assets/PickupArrow/Core/`, 화면과 입력은 `Runtime/`,
에디터 도구와 검증은 `Editor/`, 운영 데이터는 `Assets/Resources/stages.json`에 둡니다.
문서는 `unity/docs/`에 두고 목차에 연결하세요.
Unity의 Library/, Temp/, Logs/, obj/는 생성 파일이므로 수정하거나 커밋하지 마세요.
규칙·상태 전환·데이터 검증 변경 시 회귀 검증을 추가하고 Unity 배치 검사를 실행하세요.
C#은 기존 스타일을 따르며 공용 코드는 복제하지 마세요.
