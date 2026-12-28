#if DEVELOPMENT_BUILD || UNITY_EDITOR
using System;
using System.Linq;
using PickupArrow.Core;
using UnityEngine;
using UnityEngine.UI;

namespace PickupArrow.Runtime
{
    public sealed partial class WindJourney
    {
        internal void SmokeStep(int step)
        {
            if (!ready) throw new InvalidOperationException(fault);
            void Press(string label)
            {
                var button=page.GetComponentsInChildren<Button>().FirstOrDefault(x=>x.name.StartsWith(label,StringComparison.Ordinal));
                if (!button) throw new InvalidOperationException("Missing control: "+label);
                button.onClick.Invoke();
            }
            void Require(bool value)
            {
                if (!value) throw new InvalidOperationException("Wind smoke failed at step "+step);
            }
            switch (step)
            {
                case 0: Require(p.cleared==0 && p.gold==0 && location==0 && places && faces); break;
                case 1:
                    Require(WindGameManager.Instance.Progress == p && !manager.DevelopmentMode);
                    Require(stationery && themes.Any(t=>t.name=="Wood"));
                    string originalKey=themeKey;
                    themeKey="PickupArrow.Test."+Guid.NewGuid();
                    try
                    {
                        Require(CurrentTheme.name=="Stamp");
                        foreach(var tab in new[]{"언덕","서재","집무실"})
                        {
                            Press(tab);
                            foreach(var theme in themes.Where(Available).Reverse())
                            {
                                Press("설정");
                                Press("테마 선택");
                                var choices=themes.Where(Available).ToArray();
                                int delta=Array.IndexOf(choices,theme)/3-Array.IndexOf(choices,CurrentTheme)/3;
                                for(int i=0;i<Math.Abs(delta);i++) Press(delta>0?"다음":"이전");
                                Press(theme.displayName);
                                Require(PlayerPrefs.GetString(ThemeKey)==theme.name && CurrentTheme==theme);
                                var artwork=page.GetComponentsInChildren<RawImage>();
                                Require(artwork.Any(x=>x.texture==theme.tabBar && x.uvRect==theme.region));
                                if(tab=="집무실") Require(officeHeader && artwork.Any(x=>x.texture==officeHeader));
                                else if(theme.headerBar) Require(artwork.Any(x=>x.texture==theme.headerBar && x.uvRect==theme.headerRegion));
                                if(tab=="언덕")
                                {
                                    var landscape=artwork.Single(x=>x.texture==hill);
                                    var viewport=page.GetComponentInChildren<ScrollRect>().viewport;
                                    Require(viewport.rect.height>=1279 && landscape.rectTransform.rect.height>=viewport.rect.height);
                                }
                            }
                            Press("설정");
                            Press("돌아가기");
                            Press("상점");
                            Require(page.GetComponentsInChildren<Text>().Any(x => x.text.StartsWith("아이템 상점")));
                            Press("골드 구매");
                            Press("아이템 상점");
                            Press("돌아가기");
                            Press("0 G");
                            Require(page.GetComponentsInChildren<Text>().Any(x => x.text.StartsWith("보유 골드")));
                            Press("돌아가기");
                            if(tab=="집무실") Require(page.GetComponentsInChildren<Text>().Any(x=>x.text=="0" && x.fontSize==42));
                            else Require(page.GetComponentsInChildren<Text>().Any(x => x.text==(tab=="언덕"?world.places[0]:tab) && x.fontSize==30));
                        }
                    }
                    finally
                    {
                        PlayerPrefs.DeleteKey(ThemeKey);
                        themeKey=originalKey;
                    }
                    Press("편지 읽기");
                    Press("돌아가기");
                    manager.SelectPresentation(true);
                    Office();
                    Require(diagnostics != null && manager.DevelopmentMode);
                    manager.SelectPresentation(false);
                    Office();
                    Require(!diagnostics && !manager.DevelopmentMode);
                    break;
                case 2: Press("1판"); Require(playing && round.A.hearts==3); break;
                case 3:
                    var blocked=round.Left.First(x=>!round.Open(x.Id));
                    for(int n=0;n<3;n++) round.Tap(blocked.Id);
                    Require(round.A.Pending && Save());
                    Boot();
                    Require(round.A.Pending);
                    break;
                case 4:
                    Press("회복품 사용");
                    Require(p.items[3]==0 && round.A.hearts==1);
                    Press("멈춤");
                    Press("집무실로");
                    Press("1판");
                    Require(round.A.hearts==1);
                    while(!round.Done) Require(round.Tap(round.Left.First(x=>round.Open(x.Id)).Id));
                    Success();
                    Require(p.cleared==1 && p.gold==40);
                    break;
                case 5:
                    Press("집무실"); Press("언덕"); Press("우체국 테라스");
                    Require(location==1);
                    break;
                case 6:
                    Press("서재");
                    Require(!playing && p.cleared==1);
                    break;
                case 7:
                    Press("설정");
                    Press("효과음 끄기");
                    Press("게임 진행 초기화");
                    Press("취소");
                    Require(p.cleared==1 && p.gold==40 && p.mute);
                    break;
                case 8:
                    Press("돌아가기");
                    Press("집무실");
                    Press("설정");
                    Press("게임 진행 초기화");
                    break;
                case 9:
                    Press("초기화하고 1판으로");
                    Require(p.cleared==0 && p.gold==0 && p.normal.stage<0 && p.mute && p.items.All(i=>i==1));
                    Require(page.GetComponentsInChildren<Button>().Any(b=>b.name.StartsWith("1판 ")));
                    Boot();
                    Require(p.cleared==0 && p.gold==0 && p.mute);
                    Press("집무실");
                    Press("1판");
                    Require(playing && round.A.stage==0 && round.A.hearts==3 && round.A.removed.Count==0);
                    break;
            }
        }
    }
}
#endif
