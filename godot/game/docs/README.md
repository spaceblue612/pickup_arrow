# Godot 게임 문서

게임 전용 설정·운영·설계 이력을 작업별로 관리합니다. 규칙과 공통 계약은 [코어 문서](../../../core/docs/README.md), 편집기·배치 실험실은 [툴 문서](../../../tool/docs/README.md)에 있습니다.

| 작업 | 문서 |
|---|---|
| 화살 조작 체험 | [격자 선택·이동 시간 보정·효과음](arrow-experience/README.md) |
| 툴 맵 연결 | [연결 설계·일정](tool-map-integration/design.md), [구현·검증 결과](tool-map-integration/implementation.md) |
| 게임 생성·난이도 | [스테이지 설정 적용 가이드](game-generation/레벨_난이도_적용_가이드.md), [난이도 수치 항목 조사](game-generation/스테이지_난이도_수치_항목.md), [맞물림 제어 설계 이력](game-generation/요구사항2_브레인스토밍_결과.md) |
| 원요구사항 | [완료 요청 원문](requirements/03_Done/), [요청 보관함](requirements/00_inbox/) |
| 게임 개발 이력 | [현재 설계](history/current-design/current-design.yaml), [스프린트 목록](history/sprint-index.yaml), [프로젝트 상태](history/project-state.yaml) |
| 실행·검사 | [게임 실행 안내](../README.md), [공통 테스트 원칙](../../../core/docs/testing/testing_principles.md) |

생성·난이도 자료와 과거 스프린트 문서는 당시 구현 설명과 설계 이력입니다. 현재 코드와 달라진 설명을 최신 구현 사실로 간주하지 않습니다. 원요구사항은 기존 `MyRequest/`, 개발 이력은 기존 `.vello-workspace/game-track/`에서 옮겼습니다.

새 작업은 `game/docs/<작업명>/`에 기록하고 이 목차에 연결합니다.
