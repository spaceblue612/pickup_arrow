using System;
using System.Linq;
using UnityEngine;
using UnityEngine.UI;
using PickupArrow.Core;

namespace PickupArrow.Runtime
{
    public sealed partial class WindJourney
    {
        int location, guest;
        RectTransform walkPage;
        readonly float[] offset = { .5f,.5f,.5f,.5f,.5f };
        readonly int[] parts = { -1,0,3,1,2 };
        readonly string[] notes = {
            "벤치 한쪽이 아직 따뜻하다. 바람에 마른 풀 냄새가 섞여 온다.",
            "손잡이 옆에 키를 잰 눈금이 있다. 작년 여름보다 손가락 두 마디나 높다.",
            "돛이 하얗게 접혔다 펴진다. 물결에 흔들린 산도 따라 접힌다.",
            "우물 벽에서 한 박자 늦게 물방울 소리가 돌아온다.",
            "어제 보이지 않던 별이 굴뚝 끝에 하나 걸려 있다."
        };
        WindStory Story => world.stories[guest];
        WindStoryState State => p.stories[guest];
        void ReturnWalk() => Walk(location);
        void Walk(int index)
        {
            location=index;
            Clear(index==0?null:()=>Walk(0));
            walkPage=page;
            // Extend the landscape past the safe-area controls, including behind transparent tabs.
            float top=root.anchoredPosition.y;
            float height=Mathf.Max(1280,canvas.pixelRect.height/canvas.scaleFactor);
            float width=Mathf.Max(720,canvas.pixelRect.width/canvas.scaleFactor);
            float side=Mathf.Max(height,width);
            var frame=Fill(-root.anchoredPosition.x,top,width,height,Ink);
            frame.raycastTarget=true;
            frame.gameObject.AddComponent<RectMask2D>();
            var scroll=frame.gameObject.AddComponent<ScrollRect>();
            scroll.viewport=frame.rectTransform;
            scroll.vertical=false;
            scroll.movementType=ScrollRect.MovementType.Clamped;
            parent=Box("Panorama",frame.transform,-offset[index]*(side-width),0,side,side);
            scroll.content=parent;
            scroll.onValueChanged.AddListener(v=>offset[index]=Mathf.Clamp01(v.x));
            Art(index==0?hill:places,0,0,side,side,parts[index]);
            if (index==0 && p.display>=0)
                Art(faces,493,720,166,166,world.stories[p.display].memory=="plate"?3:world.stories[p.display].actor);
            if (index==0)
            {
                for(int i=1;i<world.places.Length;i++)
                {
                    int k=i;
                    bool open=p.cleared>=world.opens[i];
                    string name=world.places[i]+(open?"":" · "+world.opens[i]+"판");
                    Button(name, new[]{0,285,680,8,958}[i],new[]{0,530,735,855,365}[i],i>=3?207:235,78,
                        ()=>{if(open) Walk(k); else Message(world.places[k],world.opens[k]+"판을 마치면 길이 열려요.",ReturnWalk);},open?Paper:Ink,25);
                }
                if (p.display>=0) Button(world.stories[p.display].gift,455,894,262,75,Library,Sand);
                if (p.cleared>=5) Button("풍차의 편지",480,295,212,68,Library,Paper);
            }
            else Button("언덕으로",261,1004,190,75,()=>Walk(0),Paper);
            if (index==1) Button("집무실 문",29,622,182,76,Office,Paper);
            Button(new[]{"벤치","난간","잔교","우물","별자리"}[index],754,932,165,68,
                ()=>Message(world.places[index],notes[index],ReturnWalk),Paper);
            if ((p.cleaned & (1<<index))==0) Button("낙엽 쓸기",42,990,167,64,()=>Collect(false),Sand,24);
            if ((p.found & (1<<index))==0) Button("?",1055,580,68,68,()=>Collect(true),Paper,34);
            var visibleStories=Enumerable.Range(0,world.stories.Length)
                .Where(i=>world.stories[i].place==index && world.stories[i].Visible(p)).ToArray();
            foreach(int i in visibleStories.OrderBy(i=>p.stories[i].step==5).ThenByDescending(i=>i).Take(1))
            {
                var story=world.stories[i];
                int k=i;
                bool done=p.stories[i].step==5;
                if (done)
                {
                    Art(faces,465,710,162,162,story.memory=="plate"?3:story.actor);
                    Button(story.gift,420,865,257,68,()=>{guest=k; After();},Paper);
                }
                else
                {
                    Art(faces,470,392,232,232,story.actor);
                    Button(world.names[story.actor]+(p.stories[i].step>0?" · 계속":""),420,622,332,85,()=>{guest=k; Talk();});
                }
            }
            if (index==4 && (p.night || DateTime.Now.Hour>=19 || DateTime.Now.Hour<6))
                Button("작은 그림자",72,456,199,65,()=>{p.night=true;if(Save()) Message("별을 세는 새","새가 세 번 고개를 끄덕였다. 망원경 아래 작은 발자국이 별자리처럼 이어진다.",ReturnWalk,3);},Ink,25);
            var panorama=parent;
            foreach(RectTransform tr in panorama)
            {
                if(tr.sizeDelta.x>=720) continue;
                // Map the original 1172-square landmarks without scaling text or hit targets.
                var center=tr.anchoredPosition+new Vector2(tr.sizeDelta.x,-tr.sizeDelta.y)*.5f;
                // Preserve the starting view's controls on taller phones.
                float dx=center.x-586;
                float outer=Mathf.InverseLerp(360,586,Mathf.Abs(dx));
                center.x=side*.5f+dx+Mathf.Sign(dx)*outer*(side-1172)*.5f;
                // Keep controls inside the safe area and retain spacing at the bottom.
                center.y+=top-24;
                tr.anchoredPosition=center-new Vector2(tr.sizeDelta.x,-tr.sizeDelta.y)*.5f;
                tr.gameObject.AddComponent<CanvasGroup>();
            }
            void ShowWholeLabels()
            {
                float left=-panorama.anchoredPosition.x;
                foreach(RectTransform tr in panorama)
                {
                    if(tr.sizeDelta.x>=720) continue;
                    float x=tr.anchoredPosition.x;
                    var group=tr.GetComponent<CanvasGroup>();
                    group.alpha=Mathf.Clamp01(Mathf.Min(x-left,left+width-x-tr.sizeDelta.x)/18);
                    group.blocksRaycasts=group.alpha>.5f;
                }
            }
            ShowWholeLabels();
            scroll.onValueChanged.AddListener(_=>ShowWholeLabels());
            parent=page;
            Header(world.places[index],ReturnWalk);
            Round(Fill(192,1090,336,66,new Color(0,0,0,.35f)));
            Label("좌우로 밀어 둘러보세요",140,1090,440,66,26,Color.white);
            Tabs(0);
        }
        void Collect(bool find)
        {
            int gain=p.Collect(location,find);
            if (Save()) Message(find?"풀잎 사이의 우표":"바람이 지나간 자리",
                (find?"낡은 우표에 이곳의 옛 풍경이 그려져 있다.":"낙엽 밑에서 작은 동전이 나왔다.")+"\n\n+"+gain+" G",ReturnWalk);
        }
        void Ring() => Play(chime);
        void After()
        {
            if (Story.memory=="chime") { Play(chime); Invoke(nameof(Ring),.6f); }
            if (Story.memory=="plate" && !p.reply)
            {
                Desk(ReturnWalk,"빈 접시",true);
                Art(faces,165,270,390,390,3);
                Label("톡, 톡. 새가 접시를 두드린다.",70,690,580,90);
                Button("빵 한 조각 놓기",110,807,500,92,()=>{p.reply=true;if(Save()) After();});
            }
            else Message(Story.gift,Story.end+(Story.memory=="plate"?"\n새가 부리로 그린 빵 그림이 남았다.":""),ReturnWalk,Story.actor);
        }
        void Talk()
        {
            if (State.step==5) { After(); return; }
            if (State.step==3) { StartSpecial(); return; }
            Desk(ReturnWalk,Story.title,true);
            Art(faces,225,251,270,270,Story.actor);
            Label(world.names[Story.actor],85,530,550,54,26,Clay);
            int step=State.step;
            Label(step==0?Story.letter:step==1?Story.clue:step==2?Story.request:Story.end,78,585,564,225,31);
            Button(step==0?"부탁 듣기":step==1?"그림에서 찾기 · 1 / 2":step==2?"화살 풀기 · 2 / 2":"답장 보관하기",110,837,500,90,()=>{
                if (step==1) { Search(); return; }
                if (step==4)
                {
                    if (Story.Finish(p,guest) && Save())
                        Message(Story.gift,Items[Story.item]+" +1"+(Story.prior>=0?"  ·  250 G":"")+"\n서재에서 다시 볼 수 있어요.",ReturnWalk,Story.actor);
                    return;
                }
                State.step++;
                if(Save()) Talk();
            });
        }
        void Search(int hint=-1)
        {
            Clear(ReturnWalk);
            Label(Story.clue,45,32,630,139,31);
            Label(string.Join("   ",Story.targets.Select((t,i)=>(State.found & 1<<i)!=0?"[찾음] "+t.name:t.name)),15,170,690,80,27,Leaf);
            Art(places,0,260,720,720,parts[location]);
            for (int i=0;i<Story.targets.Length;i++)
            {
                int k=i;
                var t=Story.targets[i];
                float x=t.x*7.2f, y=260+t.y*7.2f;
                if ((State.found & 1<<i)!=0) Label("찾음",x-52,y-28,104,56,24,Color.white);
                else Button("",x-61,y-61,122,122,()=>{
                    if (!Story.Find(State,k) || !Save()) return;
                    Play(chime);
                    if(State.step==2) Talk(); else Search();
                },hint==i?new Color(1,.85f,.2f,.5f):Color.clear);
            }
            Button("힌트",50,1060,285,94,()=>Search(Enumerable.Range(0,Story.targets.Length).First(i=>(State.found & 1<<i)==0)));
            Button("산책으로",380,1060,285,94,ReturnWalk,Ink);
        }
        void Library()
        {
            LibraryPage(0);
        }
        void LibraryPage(int first)
        {
            int sent=world.Sent(p.cleared);
            Desk(null,"보낸 편지 "+sent+" / "+world.letters.Length);
            if (sent==0) Label("첫 편지를 보내면 여기에 보관해요.",75,310,570,160);
            int size=sent>6?4:6;
            for(int i=first;i<Math.Min(first+size,sent);i++)
            {
                int k=i;
                Button(world.letters[i].title,67+300*(i%2),264+88*((i-first)/2),285,74,()=>Read(k,()=>LibraryPage(first)),Sand,25);
            }
            if(first>0) Button("이전",67,440,285,74,()=>LibraryPage(first-size),Sand);
            if(first+size<sent) Button("다음",367,440,285,74,()=>LibraryPage(first+size),Sand);
            Label("손님들의 답장",80,535,560,68,31,Clay);
            if (!p.stories.Any(s=>s.step==5)) Label("아직 도착한 답장이 없어요.",75,632,570,85,26);
            int row=0;
            for(int i=0;i<world.stories.Length;i++)
            {
                if(p.stories[i].step!=5) continue;
                int k=i;
                var s=world.stories[k];
                Button(s.title,70,614+row*88,342,73,()=>Message(s.title,s.letter+"\n\n"+s.end,Library,s.actor),Paper,25);
                Button(p.display==i?"전시 중":s.gift+" 전시",415,614+row*88,235,73,()=>{p.display=p.display==k?-1:k;if(Save()) Library();},Leaf,23);
                row++;
            }
            if (p.night || p.reply) Button("작은 기억",130,983,460,76,()=>Message("작은 기억",(p.reply?"접시에 새가 그린 빵 그림.\n":"")+(p.night?"지붕의 별을 세던 새.":""),Library,3));
            Header("서재",Library);
            Tabs(2);
        }
    }
}
