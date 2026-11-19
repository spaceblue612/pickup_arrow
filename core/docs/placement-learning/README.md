# 배치 학습의 공용 실행 계약

실험실의 제품 기획·화면·학습 작업은 [툴 문서](../../../tool/docs/placement-lab/README.md)에서 관리합니다. 이 문서는 실험실과 생성툴이 함께 사용하는 구현의 소유 위치와 기본 계약을 설명합니다.

- `core/contracts/placement-learning.mjs`: 네 평가 항목 ID, 시각 특징 정의와 정규화 범위, 제한된 예측 수식, recipe·배치 정책 검사, 결정적 후보 열거와 목표 거리.
- `core/contracts/content-hash.mjs`: 정렬 JSON의 SHA-256과 회전·반사한 보드의 원본 계열 판별.
- `core/scripts/generation_profiles/placement_engine.gd`: 기존 생성과 주변 흐름 배치, 전체 유효성·해결 가능성, 실제 동반 관계·하위 seed·달성량.
- `core/scripts/generation_profiles/cli_runner.gd`: 공용 CLI를 상속하고 `profile_placement`만 추가합니다.
- `core/host/placement-engine.mjs`: 실행기 지문, 요청 검사, Godot 호출과 취소.
- `core/host/profile-generator.mjs`: 확정 프로필 검사와 LLM 없이 같은 정책을 실행하는 후보 선택.

## 요청과 응답

`CoreHost`의 기본 허용 작업과 실행 경로는 그대로 유지합니다. 추가 호스트는 생성자에서 `additionalOperations: ["profile_placement"]`와 고정 `runnerScript`를 지정합니다. renderer에서 실행 경로를 받지 않습니다.

요청에는 기본 프로토콜 1과 요청 ID, 빈 authoring 보드, 정수 seed, 검증한 recipe가 필요합니다. recipe는 `behavior`, `config`(width·height·density·uniformity·minLength·maxLength), `companions`(1~8), `spacing`(1~4)을 가집니다. 현재 4~40칸, 채움 5~95%, 길이 2~100칸 범위입니다.

응답의 `placement`에는 보드, 의존 분석, 실제 seed와 `component_seeds`, 관계, 목표·실제 점유 칸, `success`/`partial`/오류를 반환합니다. 빈칸을 무조건 채우지 않으며 실패한 후보를 다른 seed로 조용히 바꾸지 않습니다.

## 규칙과 배포 프로필

특징은 `visual-features/v1`으로 버전 관리하며 계산 불가는 null입니다. 네 항목마다 상수·정규화 특징 가중치·두 특징 곱·엄격한 오름차순 경계 네 개로 1~5점을 계산합니다. 동적 표현식·스크립트는 실행하지 않습니다.

`PlacementProfile/v1`에는 프로필 해시, 통과 보고서와 확정 승인 참조, 실행기 지문, 예측 규칙과 배치 정책, 실제 검증한 목표·맵 크기와 후보 한도를 포함합니다. 해시·계약·실행기가 맞지 않거나 검증하지 않은 목표를 요청하면 실행하지 않습니다. 프로필은 코드 설치 권한을 주지 않습니다.

## 검사

```bash
node --test core/tests/node/placement-learning.test.mjs
node core/tooling/run-godot-tests.mjs core test_profile_placement.gd
```

공용 변경 시 직접 사용하는 앱 검사와 [공통 검사 원칙](../testing/testing_principles.md)을 함께 따릅니다.
