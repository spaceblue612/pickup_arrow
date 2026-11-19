# 게임 전송 목록과 내보내기

툴 상단의 **게임 내보내기**를 엽니다. 왼쪽 제작 목록에서 후보·저장 버전을 선택해 추가하고, 오른쪽 전송 목록의 손잡이를 마우스로 끌거나 위·아래 버튼으로 게임 순서를 정합니다. Esc 또는 목록 밖에 놓기로 드래그를 취소할 수 있고 가장자리에서는 자동 스크롤합니다.

선택한 후보·버전을 고정합니다. 이후 편집·대표 후보 변경이 기존 전송 내용에 자동 반영되지 않습니다. 에디터에서 선택한 저장 후보·과거 버전 재개·새 저장을 인식합니다. 왼쪽에서 후보와 버전을 직접 바꿀 수도 있습니다. 전송 대상과 다르면 오른쪽의 **선택한 저장 맵으로 갱신**이 활성화되며 순서를 유지한 채 교체합니다. 버전의 생성 시각이나 최신 여부 대신 저장된 스테이지·후보·버전의 식별값을 비교합니다. 미저장 초안 자체는 전송하지 않고, 저장 버전이 전혀 없는 스테이지는 제작 맵 목록에서 제외합니다.

목록은 `tool/authoring/game-export.json`에 `schema_version: 1`, `entries: [{stage_id,candidate_id,version_id}]`로 저장합니다. 배열 순서가 게임 순서입니다. 제작 목록 정렬은 변경하지 않습니다. 삭제·보관되거나 버전이 사라진 맵은 자동 대체하지 않고 오류로 표시합니다.

**검증 후 게임으로 내보내기**는 고정된 저장 버전을 읽어 규칙·클리어 가능성을 검사한 뒤 `unity/Assets/Resources/stages.json`을 원자적으로 교체합니다. 하나라도 실패하면 기존 게임 파일을 유지합니다. 성공하면 개수·순서·출력 경로와 Unity 반영 안내를 완료 팝업으로 표시하며 **확인**으로 닫습니다. Unity 에디터에서 데이터 임포트가 끝난 뒤 Play를 다시 실행하세요. 배포 게임에는 다시 빌드해야 반영됩니다. `Application.persistentDataPath/stages.json`에 별도 파일이 있으면 해당 파일이 우선합니다.

실제 게임 파일은 버전 관리 대상이지만 개인 제작 저장소·전송 목록은 기존처럼 Git에서 제외합니다. 최초 연결용으로 STAGE-005 → 006 → 002 → 003 → 001을 게시했습니다. 빈 STAGE-004는 포함하지 않았습니다.

데이터 형식은 [공용 묶음 계약](../../../core/docs/stage-bundle/README.md), Unity 반영 방법은 [Unity 게임 데이터 내보내기](../../../unity/docs/game-export/README.md)을 참고하세요.

검사: 루트에서 `node --test tool/tests/game-export.test.mjs tool/tests/smoke-selection.test.mjs`, 빌드 후 `cd tool`에서 `npm exec -- electron . --smoke-test=game-export`. 화면 검사는 임시 제작 저장소와 임시 게임 파일을 사용합니다.

![전송 목록](transfer-list.png)

![게임 내보내기 완료 팝업](completion-popup.png)

후보·과거/현재 저장 버전의 모든 조합은 `export-selection.test.mjs`에서 검사합니다. `game-export-updates` 화면 검사는 후보 미리보기·후보 확정·과거 버전 재개·새 저장·미저장 화살 편집을 수행하고, 실제 출력 JSON의 크기와 화살 개수를 비교합니다. `npm exec -- electron . --smoke-test=game-export-updates`로 독립 실행할 수 있습니다.

![저장 후보·버전 변경 반영](saved-selection-update.png)
