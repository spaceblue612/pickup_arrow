# 바람 우체국 V1 실행과 검증

[Unity 목차](README.md) · [플레이 기준](../../docs/playable-v1/v1.md) · [검사표](../../docs/playable-v1/development/checks.md)

## 실행

이 작업본의 ProjectVersion.txt는 6000.7.0f1이다. Unity에서 Assets/Scenes/Main.unity를 열고 세로 화면으로 Play를 누른다. 새 진행은 언덕에서 시작한다. 집무실에서 1판을 고른다. 별도 서버와 결제가 필요 없다.

PickupArrowGame.Start에서 일반 실행을 WindJourney로 넘긴다. 이전 레이아웃은 씬에 보존하고 실행 중 기존 캔버스를 숨긴다. 새 화면은 런타임 uGUI라서 편집 모드의 씬 배치와 다르다. 개발 빌드의 --smoke-test는 임시 저장을 사용해 V1 화면을 검사한다. --legacy-smoke-test는 이전 화면용으로만 남겨 두었다.

## 수정 지점

- Assets/Resources/stages.json에 일반 30개, 사연용 화살 4개가 차례로 들어 있다. 각 mission은 목표, 직접 제거 한도, 중앙 위치, 화살 ID별 색·잉크·역할을 가진다. WindCatalog는 부스팅 없이 실제로 한 경로를 끝까지 푼다. 검사기가 찾지 못한 해법이 있을 수 있어 실패가 곧 불가능의 증명은 아니다.
- Unity StageWorkshop에서 같은 판 순서와 화살 ID로 경로를 바꿀 수 있다. StageFileStore는 기존 운영 파일의 mission을 합쳐 검증 후 저장한다. 다른 경로로 화살만 내보낸 파일이나 Electron의 구형 출력에는 V1 미션이 없다. 운영 파일 위에 덮어쓰지 않는다.
- 저장소 루트에서 node unity/tooling/author-v1.mjs는 첫 판을 유지하고 나머지 판과 목표를 다시 생성한다. 수동 수정한 배치가 대체되므로 원본 변경을 확인하고 사용한다. 일반 플레이나 테스트에 이 명령이 필요하지 않다.
- Assets/Resources/wind-world.json에서 장소 개방, 편지, 손님, 선행 사연, 목표 좌표, 화살 판 인덱스, 답장, 선물을 편집한다. 좌표는 장소별 그림의 왼쪽 위를 기준으로 한 백분율이다. WindWalk에서 그림 탐색, 화살, 답장을 차례로 연결한다. V1의 순서는 고정이다.
- WindRound가 직접 제거와 자동 제거, 보호, 지급을 맡는다. WindBoard는 기존 BoardViewport와 ArrowGraphic을 사용한다. WindOffice가 구매와 이어가기, WindJourney가 공통 UI와 저장을 맡는다.
- 저장 파일은 Application.persistentDataPath 아래 wind-v1.json과 직전 백업 .bak이다. 구매, 선택, 판정 직후 기록하고 앱을 멈출 때도 쓴다. 사연별 진행과 일반 판을 따로 보관한다. V1은 목록 위치를 사용한다. 업데이트로 판을 삽입하거나 순서를 변경하기 전에 영구 ID와 이전 저장 변환이 필요하다.

## 검사 기록

2026-12-15 Windows, 별도 복사본, Unity 6000.7.0f1. Pickup Arrow 메뉴의 Run Regression Tests로 확인한다. [결과 파일](v1-captures/regression.json) 기준 24개 묶음, 1,601개 확인 항목이 모두 통과했다. WindChecks는 일반 30판 연속 진행, 특별 사연 4편의 찾기와 화살, 보상 중복 방지, 구매와 이어가기, 마지막 수 콤보, 실패 보류 저장·손상 백업, 편집 후 미션 보존을 검사한다. 원래 파일을 변경하지 않도록 임시 폴더에서 저장 검사를 수행한다.

화면 검사는 분리한 Main 씬 Play Mode에서 진행했다. 화면 10단계와 V1 SmokeStep 7단계가 통과했다. 화면 이동은 버튼 콜백으로, 화살 선택은 규칙 호출로 검증한다. 그림은 세로 540×960 렌더로 확인한다. 중간 사연 화면을 확인할 때는 검사 전용 저장에 개방 진도를 주입한다. 실제 기기 터치·프레임·환경음·플레이 체감은 이 검사로 판단하지 않는다.

[언덕](v1-captures/hill.png) · [집무실](v1-captures/office.png) · [일반 판](v1-captures/board.png) · [이어가기](v1-captures/pending.png) · [테라스](v1-captures/terrace.png) · [사연](v1-captures/guest.png) · [숨은그림](v1-captures/find.png) · [특별 화살](v1-captures/special.png)

## 남은 확인 사항

- 실제 휴대폰에서 손가락 가림, 가장자리 스크롤, 확대, 일시정지 복귀를 확인한다. 단말별 조작과 난이도 평가는 아직 진행하지 않았다.
- 장소 원화는 V1 전용 아틀라스, 인물은 초상 중심이다. 인물의 자세 변화와 자연스러운 풍경 애니메이션, 독립된 장소별 환경음·음악은 아직 없다. 효과음은 기존 씬의 클립을 사용한다.
- 동일 프로젝트를 별도 복사해 검사했다. Play Mode 시작 중 UnityEditor.Search.SearchDatabase에서 인덱스 예외가 기록됐다. 게임 화면 진행 검사와 분리해 기록한다.

## 상단 메뉴와 하단 탭 테마

설정에서 **테마 선택**을 열면 한 화면에 세 가지씩 미리 볼 수 있다. 선택하면 원래 탭으로 돌아온다. 기본값은 우표형이다. 실제 모드와 개발 모드의 선택은 기기별로 따로 저장한다.

1. Unity에서 `Assets/PickupArrow/Art/Resources/WindHill/Themes` 폴더의 Stamp를 복제하거나 Create → Pickup Arrow → Theme를 선택한다.
2. 고유한 파일명과 표시 이름(Display Name)을 지정한다. 파일명은 저장 키로 쓰므로 출시 후 유지한다. Order가 작을수록 먼저 나온다.
3. Header Bar에 설정·장소명·상점·골드 순으로 그린 가로 그림을 연결한다. 표시 크기는 720×90이고 칸 경계는 왼쪽에서 136, 370, 510 지점이다. Header Region으로 사용할 영역을 지정한다.
4. Tab Bar에 언덕·집무실·서재 순서로 그린 그림을 연결한다. 표시 크기는 720×116이다. 글자와 선택선은 게임이 그린다.
5. 단독 이미지는 Header Region과 Region을 (0, 0, 1, 1)로 둔다. 한 이미지에 여러 그림이 있으면 왼쪽 아래를 기준으로 각 영역의 위치와 크기를 0~1 사이 비율로 입력한다.
6. Text Color와 Selection Color로 글자와 선택선 색을 정한다. Label Offsets의 X·Y·Z는 각 탭 왼쪽에서 글자 영역까지의 거리다.
7. 테스트용은 Development Only를 켠다. 개발 모드에서만 목록에 표시된다. 게임을 다시 실행해 확인한다.

상단 그림이 없으면 기본 메뉴를 표시한다. 하단 그림이나 표시 이름이 없거나 하단 영역이 잘못된 테마는 목록에서 제외한다. 저장한 테마가 사라지면 우표형으로 돌아간다.
