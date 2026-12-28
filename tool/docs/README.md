# Arrow Studio 문서 목차

[통합 제작 설계와 기능별 VNG 색인](studio/README.md)에서 구현할 기능의 규칙을 먼저 확인하세요. Godot 게임의 생성·난이도 자료는 [게임 문서](../../godot/game/docs/README.md), 공유 규칙·계약은 [코어 문서](../../core/docs/README.md)에서 확인합니다.

## 작업별 진입점

| 작업 | 문서 |
|---|---|
| 웹 맵 편집기 | [전체 판 열람, 비교, 시험 플레이와 사본 편집](maps/README.md) |
| 스테이지 흐름 | [테마별 곡선 편집, 배치 생성과 A/B 비교](maps/README.md#스테이지-흐름) |
| 편지 제작실 | [사연 작성, 가변 길이, 미션 배치와 검증](story/README.md) |
| 게임 내보내기 | [전송 대상·버전 고정·드래그 정렬·게시](game-export/README.md) |
| 실행·설정·개발 | [실행 방법과 현재 기능](development/README.md) |
| 제작 도구 기본 기획 | [전체 로드맵](stage-editor/stage_editor_roadmap.md), [기능·작업 흐름](stage-editor/stage_editor_design.md), [결정 기록](stage-editor/stage_editor_decisions.md), [첫 구현 기록](stage-editor/stage_editor_first_build.md) |
| 직접 편집 | [화살 편집 조작과 구현 범위](arrow-editing/stage_editor_arrow_editing.md) |
| 현재 스테이지 현황 | [편집 중 배치 통계와 자동 갱신](stage-status/README.md) |
| 생성·밸런싱 | [직접 흐름 조절 · 밀착·추종·굴곡](generation/direct_flow_controls.md), [단계별 추가 배치·단순 채움·롤백](generation/step_placement.md), [부분 생성 기획](generation/stage_editor_generation.md), [밸런싱과 분석](generation/stage_editor_balancing.md), [난이도 구성 조건](generation/stage_editor_difficulty_profile.md), [화살 배치 역할](generation/stage_editor_arrow_roles.md) |
| 배치 실험실 | [학습·목표 배치·생성툴 적용 기획](placement-lab/placement_learning_plan.md), [구현 설계](placement-lab/placement_learning_design.md), [구현 기록·사용법](placement-lab/implementation_status.md), [현재 구현과 관련 문서](placement-lab/README.md) |
| 가까운 흐름 전용 실험 | [독립 실행·두 선택 속성·변화 평가와 데이터 저장](placement-lab/near-flow-experiment.md) |
| LLM 연결 관리·재사용 | [공급자·모델·추론 강도 선택, 다중 연결과 모듈 사용법](llm-connections/README.md) |
| 시각 디자인 | [디자인 기준과 화면 이력](visual-design/stage_editor_visual_design.md) |
| 공용 코어 연결 | [Godot 코어와 JSON CLI 계약](../../core/docs/core-bridge/core_bridge.md) — 게임·툴 공통 문서 |
| 테스트 | [에디터 검사 안내](testing/testing_principles.md), [공통 테스트 원칙](../../core/docs/testing/testing_principles.md) |

## 조사·화면·전달 자료

- 툴 생성·난이도 조사: [조사 이력과 현재 적용기준표](generation/research/랜덤배치와_난이도/README.md), [초기 자동 배치 조사](generation/research/자동배치_채우기와_난이도_속성_조사.md).
- 게임 생성의 적용 설명과 설계 이력: [게임·공통 문서 목차](../../godot/game/docs/README.md)에서 관리합니다.
- 기능 목업과 검증 예제: [작업 화면 v0.8](stage-editor/wireframes/11-workspace-v08.html), [관문 예제 보드](../../core/examples/role_chain.json), [예제 검증 스크립트](../../core/examples/verify_role_chain.gd).
- 디자인 원본과 이미지: [Discord 참고](visual-design/assets/DESIGN-discord.reference.md), [Figma 참고](visual-design/assets/DESIGN-figma.reference.md), [실제 작업 화면](visual-design/assets/arrow-editor-editing-workspace.png).
- 초기 아키텍처 전달 자료: [전달 패키지 목차](stage-editor/handoff/README.md). 당시 설계안과 현재 구현 상태를 구분해 읽습니다.

## 문서 관리 기준

- 툴 전용 새 작업은 `tool/docs/<작업명>/` 폴더를 만든 뒤 그 안에 기획·결정·구현 기록과 관련 자료를 둡니다. `tool/docs/` 바로 아래에는 목차만 둡니다. 게임 문서는 `game/docs/`, 공유 문서는 `core/docs/`에 두고 여기에서는 링크로 참조합니다.
- 기존 작업의 후속 문서는 같은 폴더에 추가합니다. 가설·속성을 늘리는 실험실 문서도 `placement-lab/`에서 관리합니다.
- 새 작업이나 기준 문서를 추가하면 이 목차에 진입점을 연결합니다. 검토 초안·채택 기준·구현 상태를 문서에 표시합니다.
- 문서와 자료를 옮기면 상대 링크, HTML/CSS/JS 참조, 명령 예제, `res://` 경로와 테스트의 예제 참조도 함께 수정합니다.
- 저장소 전체의 기여·개발 원칙은 [AGENTS.md](../../AGENTS.md)와 [DEVELOPMENT.md](../../DEVELOPMENT.md)에 둡니다. 게임 원요구사항은 `game/docs/requirements/`, Sheets 통합은 [통합 안내](../integrations/balance-sheet/README.md)에서 관리합니다.
