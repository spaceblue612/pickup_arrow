# 게임 작업 기준

Godot 프로젝트는 `game/project.godot`입니다. 게임 화면·입력·스테이지 진행은 `game/scripts/`, 실제 데이터는 `game/data/`에서 관리하세요. 공용 규칙은 `res://addons/pickup_core/`를 사용하며 게임 폴더에 복제하지 마세요.

게임 문서는 `game/docs/<작업명>/`에 두세요. 기존 개발 이력은 `game/docs/history/`, 원요구사항은 `game/docs/requirements/`에 있습니다. 기록의 경로를 옮겨도 당시 설계와 현재 구현의 구분을 유지하세요.

검사는 루트에서 `node core/tooling/run-godot-tests.mjs game <검사명.gd>`로 선택할 수 있습니다. Godot가 생성하는 `.godot/`은 직접 수정하거나 커밋하지 마세요.
