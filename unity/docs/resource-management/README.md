# 게임 리소스 관리

게임에서 쓰는 사운드와 그래픽은 `Assets/PickupArrow/` 아래 용도별 폴더에 사본을 보관하고 참조합니다. 그 밖에 임포트한 에셋은 선택을 위한 참고용이며 나중에 삭제할 수 있습니다. 사운드는 `Pickup Arrow > Sound Dashboard`에서 Sounds 폴더나 그 하위 폴더로 복사해 연결합니다. 그래픽을 선택하거나 도구를 추가할 때도 게임용 사본과 그 의존 리소스를 함께 보관합니다.

현재 Main 씬은 외부 에셋 폴더의 사운드·이미지·머티리얼을 직접 참조하지 않습니다. 추후 그래픽 리소스를 추가할 때는 텍스처, 머티리얼 등 필요한 의존 리소스까지 확인해야 합니다.

화면은 [조합형 uGUI](../composable-ui/README.md)로 구성합니다. 공통 부품은 `Assets/PickupArrow/UI/Prefabs/`,
부품 참조는 `UI/Resources/WindHill/UI/UiKit.asset`에서 관리합니다. 배경·인물·버튼·목록 그림을
개별 Sprite로 연결하며, 패널과 버튼의 9-slice Border는 각 Sprite에서 설정합니다.
