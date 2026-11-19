# 제작 도구에서 Unity로 게임 데이터 보내기

`tool/`의 **게임 내보내기**에서 저장 버전을 전송 목록에 추가하고 **검증 후 게임으로 내보내기**를 누르세요.

규칙·클리어 가능성 검사를 통과하면 목록 순서대로 `unity/Assets/Resources/stages.json`을 원자적으로 교체합니다. 실패하면 기존 파일을 유지합니다. 기존 Godot 게임 데이터는 변경하지 않습니다. 제작 목록과 고정 버전 선택 방식은 [도구 안내](../../../tool/docs/game-export/README.md)를 참고하세요.

Unity 에디터의 데이터 임포트가 끝난 뒤 Play를 다시 실행하세요. 배포 게임에 반영하려면 다시 빌드하세요. 실행 시 `Application.persistentDataPath/stages.json`이 있으면 Resources보다 우선하므로 별도 운영 데이터를 사용하는 환경에서는 이 점을 확인하세요.

도구의 규칙·클리어 가능성 검사는 기존 `core/` 엔진을 계속 사용하고, Unity 게임은 공용 JSON 계약을 읽습니다.
