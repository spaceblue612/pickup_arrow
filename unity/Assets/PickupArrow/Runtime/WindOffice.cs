using System;
using System.Linq;
using UnityEngine;

namespace PickupArrow.Runtime
{
    public sealed partial class WindJourney
    {
        int boosts;
        void Read(int index,Action close)
        {
            var l=world.letters[index];
            Desk(close,l.title);
            Art(places,205,254,310,310,index%4);
            Label(l.body,78,579,564,256,32);
            int current=Math.Max(0,Math.Min(l.Length-1,p.cleared-world.Start(index)));
            Button("판별 난이도",125,854,470,82,()=>LetterList(index,current/7*7,close));
        }
        void LetterList(int index,int first,Action close)
        {
            var l=world.letters[index];
            Desk(()=>Read(index,close),l.title);
            int current=p.cleared-world.Start(index);
            for(int i=first;i<Math.Min(first+7,l.Length);i++)
            {
                int y=255+(i-first)*81;
                Label((i+1)+"판   "+(i<current?"완료":i==current?"진행":"예정"),70,y,200,74,24,i==current?Leaf:Ink);
                Label("난이도 "+l.grades[i]+" / 5",456,y,195,74,23,Clay);
                Label(i<=current && l.scenes!=null && i<l.scenes.Length?l.scenes[i]:"",270,y,186,74,21);
            }
            if(first>0) Button("이전",78,854,240,75,()=>LetterList(index,first-7,close),Sand);
            if(first+7<l.Length) Button("다음",402,854,240,75,()=>LetterList(index,first+7,close),Sand);
        }
        Texture2D officeHeader;
        void OfficeHeader()
        {
            if (!officeHeader) officeHeader=Resources.Load<Texture2D>("WindHill/V1OfficeHeader");
            if (!officeHeader) { Header("집무실",Office); return; }

            // The portrait, coin, plus and gear are painted into one transparent strip.
            int y=manager.DevelopmentMode?12:0;
            Art(officeHeader,10,y,700,230);
            var balance=Label(p.gold.ToString("N0",System.Globalization.CultureInfo.InvariantCulture),
                339,y+77,129,76,42,new Color32(85,49,23,255));
            balance.fontStyle=FontStyle.Bold;
            balance.horizontalOverflow=HorizontalWrapMode.Wrap;
            balance.resizeTextMinSize=12;
            Bind(Fill(260,y+69,195,92,Color.clear),p.gold+" G",()=>Gold(Office));
            Bind(Fill(455,y+69,90,92,Color.clear),"상점",()=>Shop(Office));
            Bind(Fill(608,y+63,102,104,Color.clear),"설정",()=>Options(Office));
        }
        void Office()
        {
            Clear(()=>Walk(0));
            Art(office,0,0,720,1280);
            OfficeHeader();
            Stationery(32,980,16,394,688,702);
            bool finished=p.cleared>=world.Count;
            int letter=world.Sent(p.cleared);
            Label("배달 진행   "+p.cleared+" / "+world.Count+"판",70,461,580,42,24,Clay);
            Label(finished?"오늘의 편지를 모두 보냈어요":world.letters[letter].title,58,516,604,88,41);
            if (!finished)
            {
                var l=world.letters[letter];
                int local=p.cleared-world.Start(letter);
                string mission=$"편지 읽기   {local+1} / {l.Length}   ·   난이도 {l.grades[local]}";
                Bind(Stationery(1018,1256,120,603,480,98),mission,()=>Read(letter,Office));
                Label(mission,165,603,390,98,29,Leaf);
                if (p.normal.stage<0)
                {
                    Label(l.scenes!=null && local<l.scenes.Length?l.scenes[local]:"출발 전 아이템 선택",74,710,572,57,24);
                    for(int i=0;i<3;i++)
                    {
                        int k=i;
                        bool selected=(boosts & 1<<i)!=0;
                        Button((selected?"선택  ":"")+Items[i]+"\n"+p.items[i]+"개",58+203*i,769,195,90,()=>{
                            if(p.items[k]>0) { boosts^=1<<k; Office(); } else Shop(Office);
                        },selected?Leaf:Sand,24);
                    }
                }
                else Label("하트 "+p.normal.hearts+"   ·   뽑은 화살 "+p.normal.removed.Count+"개",85,732,550,91);
                string start=(p.cleared+1)+"판   "+(p.normal.stage<0?"시작하기":"이어하기");
                Bind(Stationery(1273,1516,74,882,572,135),start,StartNormal);
                Label(start,213,889,378,120,39,Paper);
            }
            else Button("보낸 편지 보기",95,785,530,100,Library);
            Tabs(1);
        }

        void Gold(Action close)
        {
            Desk(close,"골드 구매");
            Label("구매 상품을 준비하고 있어요.",78,399,564,75,29);
            Label("보유 골드   "+p.gold+" G",68,280,584,110,36,Clay);
            Label("퍼즐을 완료하거나 산책하며 우표를 찾으면 골드를 얻어요.",78,486,564,190,31);
            Button("아이템 상점",115,720,490,88,()=>Shop(close),Sand);
        }

        void Shop(Action close)
        {
            Desk(close,"아이템 상점    ·    "+p.gold+" G");
            string[] effect={"시작할 때 화살 최대 3개 제거","실수할 때 하트 1회 보호","실수할 때 콤보 1회 보호"};
            for(int i=0;i<3;i++)
            {
                int k=i,price=Core.WindSave.Prices[i];
                Label(Items[i]+"   × "+p.items[i]+"\n"+effect[i],62,284+i*162,364,129,25);
                Button(price+" G",440,298+162*i,192,93,()=>{
                    if (p.gold<price) { Message("골드가 부족해요","일반 판을 깨거나 산책하며 우표를 찾아보세요.",()=>Shop(close)); return; }
                    Desk(()=>Shop(close),Items[k]+" 구매");
                    Label(effect[k]+"\n\n"+p.gold+" G  →  "+(p.gold-price)+" G",70,340,580,267);
                    Button("1개 구매",117,710,486,99,()=>{if(p.Buy(k) && Save()) Shop(close);});
                });
            }
            Button("골드 구매",170,726,380,74,()=>Gold(close),Sand);
            Label("하트 회복   × "+p.items[3]+"   ·   보상 전용",68,805,584,105,28,Clay);
        }
        void Options(Action close)
        {
            Desk(close,"바람 우체국");
#if DEVELOPMENT_BUILD || UNITY_EDITOR
            const int soundY=630,themeY=726;
#else
            const int soundY=692,themeY=827;
#endif
            Label("길이 열린 화살을 눌러 뽑아요.\n앞이 막히면 하트가 하나 줄어요.\n두 손가락으로 확대하거나 판을 밀어 보세요.\n\n1초 안에 연달아 세 번 더 뽑으면\n콤보가 화살을 대신 뽑아 줘요.\n\n진행 기록은 이 기기에 저장돼요.",74,257,572,soundY-269,29);
            Button(p.mute?"효과음 켜기":"효과음 끄기",108,soundY,504,78,()=>{p.mute=!p.mute;sound.Stop();if(Save()) Options(close);});
            var theme=CurrentTheme;
            if(theme) Button("테마 선택   ·   "+theme.displayName,108,themeY,504,85,()=>{
                int index=Array.IndexOf(themes.Where(Available).ToArray(),theme);
                ChooseTheme(close,index/3*3);
            },Sand);
#if DEVELOPMENT_BUILD || UNITY_EDITOR
            Button("게임 진행 초기화   ·   개발용",108,855,504,78,()=>ConfirmReset(close),Clay,26);
#endif
        }
#if DEVELOPMENT_BUILD || UNITY_EDITOR
        void ConfirmReset(Action close)
        {
            Desk(null,"게임 진행 초기화");
            back=()=>Options(close);
            Label("완료한 판   "+p.cleared+" / "+world.Count,86,312,548,75,31,Leaf);
            Label("모든 판과 사연, 수집 기록을 지우고\n골드와 아이템을 처음 상태로 되돌립니다.\n\n효과음과 테마 설정은 유지됩니다.",75,407,570,231,27);
            Label("초기화한 기록은 복구할 수 없습니다.",72,662,576,71,26,Clay);
            Button("취소",85,823,209,90,back,Ink);
            Button("초기화하고 1판으로",313,823,322,90,ResetProgress,Clay,27);
        }
        void ResetProgress()
        {
            try { manager.ResetProgress(); }
            catch (Exception ex) { Error(ex,ResetProgress); return; }
            boosts=guest=location=0;
            for(int i=0;i<offset.Length;i++) offset[i]=.5f;
            round=null;
            Office();
        }
#endif
        void Pending()
        {
            if (round.Special)
            {
                Desk(ReturnWalk,"잠시 쉬어 갈까요?");
                Button("무료로 다시 풀기",93,686,534,102,()=>{State.attempt=new Core.WindAttempt(); StartSpecial();});
                return;
            }
            var a=p.normal;
            Desk(null,a.hearts==0?"하트가 다 떨어졌어요":"남은 횟수가 없어요");
            Label(Goals()+"\n\n"+p.streak+"연승     ·     "+p.gold+" G",60,258,600,182);
            Button((a.hearts==0?"하트 +1":"제거 +3회")+"    ·    "+a.Price+" G",90,472,540,93,()=>Resume(false));
            if(a.hearts==0 && p.items[3]>0)
                Button("회복품 사용    ·    "+p.items[3]+"개",90,593,540,85,()=>Resume(true),Sand);
            if(p.gold<a.Price) Label("골드가 부족해요. 무료로 다시 풀 수 있어요.",72,705,576,77,26);
            Button("포기하고 다시 풀기",90,815,540,88,()=>Confirm(true),Clay);
            Button("포기하고 집무실로",90,930,540,88,()=>Confirm(false),Ink);
        }
        void Resume(bool item)
        {
            if (!p.Resume(item)) return;
            if (Save()) PaintBoard();
        }
        void Confirm(bool retry)
        {
            Desk(Pending,"이 판을 포기할까요?");
            Label("현재 판과 연승 혜택이 초기화돼요.\n이미 끝낸 판은 그대로 남아요.",72,370,576,200);
            Button(retry?"포기 후 무료 재도전":"포기 후 집무실",98,730,524,93,()=>{
                p.Abandon();
                if(!Save()) return;
                if(retry) StartNormal(); else Office();
            },Clay);
        }
        void Success()
        {
            if(!Reveal(false,CompleteRound)) CompleteRound();
        }
        void CompleteRound()
        {
            if (round.Special)
            {
                if(State.localMap+1<Story.Length)
                {
                    State.localMap++;
                    State.attempt=new Core.WindAttempt();
                    StartSpecial();
                    return;
                }
                State.step=4;
                if(Save()) Talk();
                return;
            }
            int reward=round.Award(world.EndsLetter(p.cleared));
            if(reward==0 || !Save()) return;
            Play(chime);
            Desk(null,reward>40?"편지를 보냈어요":"배달 준비 완료");
            back=Office;
            string unlock=string.Join(" ",world.places.Where((n,i)=>world.opens[i]==p.cleared));
            Label(p.cleared+"판 성공    ·    "+p.streak+"연승\n\n판 보상 +40 G"+(reward>40?"   편지 +100 G":"")+"\n보유 "+p.gold+" G\n\n"+(p.cleared==world.Count?"모든 편지를 보냈어요":Benefit(p.streak)),65,276,590,312,31);
            if(unlock=="" && world.stories.Any(s=>s.at==p.cleared && s.Visible(p)))
                unlock=world.places[world.stories.First(s=>s.at==p.cleared && s.Visible(p)).place];
            if(unlock!="") Button(unlock+"   ·   들러 보기",92,620,536,80,()=>Walk(Array.IndexOf(world.opens,p.cleared)),Sand);
            if(p.cleared<world.Count)
            {
                int next=world.Sent(p.cleared);
                var letter=world.letters[next];
                int local=p.cleared-world.Start(next);
                string scene=letter.scenes!=null && local<letter.scenes.Length?letter.scenes[local]:"다음 판 바로 시작";
                if(reward>40 && letter.scenes!=null && letter.scenes.Length>0) Button("다음 편지 읽기",92,736,536,99,()=>Read(next,Office));
                else Button(scene+"   ·   난이도 "+letter.grades[local],92,736,536,99,StartNormal);
            }
            else Button("서재로",92,736,536,99,Library);
            Button("집무실",92,855,536,85,Office,Ink);
        }
        string Benefit(int n) => n==0?"":"순풍 "+(n==1?2:4)+"개"+(n>=3?"   깃털 +1":"")+(n>=4?"   가호 +1":"");
    }
}
