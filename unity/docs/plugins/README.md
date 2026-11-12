# DOTween 설치 호환성

Unity 6.6에서 설치된 DOTween Pro와 Fast Script Reload의 초기 컴파일·설정창 오류를 수정했습니다.

- DOTween의 기본 활성 모듈에서 사용하는 `com.unity.ugui` 2.6.0, Physics 및 Physics 2D 내장 패키지를 추가했습니다.
- Fast Script Reload의 `AssetDatabase.GetAssetPath(obj.GetInstanceID())`를 객체를 직접 받는 `AssetDatabase.GetAssetPath(obj)`로 교체했습니다.
- Fast Script Reload 초기 안내창의 64자 버튼 제한 위반을 수정하고 배치 실행에서는 대화상자를 생략합니다.
  사용자 에디터의 자동 새로고침 환경설정을 임의로 변경하지 않습니다.

열려 있는 프로젝트와 분리한 임시 Unity 6000.6.8f1 프로젝트에서 전체 에셋을 컴파일했습니다.
`Tools > Demigiant > DOTween Utility Panel` 메뉴로 `DG.DOTweenEditor.UI.DOTweenUtilityWindow` 생성에 성공했고,
초기화 예외 없이 회귀 검사 13개 묶음·512개 단언이 통과했습니다.

설정은 메뉴에서 `Setup DOTween...`을 눌러 완료합니다.
[공식 설치 안내](https://dotween.demigiant.com/getstarted.php)를 따릅니다.
Fast Script Reload 소스 수정은 해당 에셋 재설치·업데이트 시 유지 여부를 확인해야 합니다.
