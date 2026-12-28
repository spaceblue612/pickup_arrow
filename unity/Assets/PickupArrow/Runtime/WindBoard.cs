using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.UI;
using PickupArrow.Core;

namespace PickupArrow.Runtime
{
    public sealed partial class WindJourney
    {
        WindRound round;
        readonly BoardViewport view=new BoardViewport();
        readonly Dictionary<string,ArrowGraphic> drawings=new Dictionary<string,ArrowGraphic>();
        ArrowPointerGesture gesture;
        ArrowGuideGraphic guide;
        bool playing, pinching;
        Text status, meter;
        float pinch, until;
        RectTransform boardLayer;
        const float Top=150,Height=820;
        void StartNormal()
        {
            if (p.cleared>=world.Count) { Office(); return; }
            round=catalog.Round(p.cleared,p,p.normal);
            round.Begin(p.cleared,boosts);
            boosts=0;
            Enter();
        }
        void StartSpecial()
        {
            int index=Story.map+State.localMap;
            round=catalog.Round(index,p,State.attempt);
            round.Begin(index);
            Enter();
        }
        void Enter()
        {
            view.Configure(round.Map.GridSize,new Vector2(720,Height+240));
            view.ZoomAt(.91f,view.PlayRect.center);
            gesture=new ArrowPointerGesture(view);
            if (!Save()) return;
            if(round.Done && round.Pulled.Count==0) { Success(); return; }
            if(!round.Done && round.A.Pending) { Pending(); return; }
            if(round.A.removed.Count==round.Pulled.Count && Reveal(true,OpenBoard)) return;
            OpenBoard();
        }
        void OpenBoard()
        {
            PaintBoard();
            if(round.Pulled.Count>0) Animate("출발 순풍   ·   "+round.Pulled.Count+"개 제거",.84f);
        }
        bool Reveal(bool opening,Action next)
        {
            int index=round.A.stage;
            var letter=round.Special?null:world.letters[world.Sent(index)];
            var events=round.Special?Story.events:letter.events;
            if(events==null) return false;
            bool first=round.Special?State.localMap==0:index==world.Start(world.Sent(index));
            bool last=round.Special?State.localMap+1==Story.Length:world.EndsLetter(index);
            var lines=events.Where(e=>opening?
                (first && e.when=="enter") || (e.when=="before" && e.stage==round.Map.Id):
                (last && e.when=="finish") || (e.when=="after" && e.stage==round.Map.Id)).ToArray();
            if(lines.Length==0) return false;
            int pos=0;
            void Show()
            {
                if(pos==lines.Length) next();
                else Message(round.Special?Story.title:letter.title,lines[pos++].text,Show);
            }
            Show();
            return true;
        }
        string Goal(WindGoal g)
        {
            int n=round.Score(g.type), total=g.need;
            string name;
            switch(g.type)
            {
                case "all": name="모두 뽑기"; n=round.A.removed.Count;total=round.Map.Arrows.Count; break;
                case "seal": name="봉인 풀고 뽑기";break;
                case "parcel":
                    name="소포 리본";
                    total=round.Tags.Values.Count(t=>t.kind=="ribbon");
                    n=total-round.Left.Count(x=>round.Tags[x.Id].kind=="ribbon");
                    break;
                case "exit":name="길 잇기";break;
                case "picture":name="그림 드러내기";break;
                default:name=PuzzleModule.Get(g.type).label;break;
            }
            return name+" "+Math.Min(n,total)+"/"+total;
        }
        string Goals()=>string.Join("    ",round.Rules.goals.Select(Goal));
        string Help()
        {
            if(round.Has("exit")) return "양쪽 금빛 칸을 빈 길로 이어요. 대각선 제외";
            if(round.Has("seal")) return "‘열쇠’를 먼저 뽑고 ‘봉인’을 꺼내세요";
            if(round.Has("parcel")) return "‘끈’ 표시가 있는 화살을 모두 뽑아요";
            if(round.Has("picture")) return "그림 위에 걸친 화살을 모두 걷어 내세요";
            if(round.Rules.goals.Any(g => PuzzleModule.Get(g.type).value == "ink")) return "표시된 숫자만큼 해당 색 잉크가 모여요";
            return "앞이 빈 화살을 눌러요. 길게 누르면 길을 봐요";
        }
        void PauseBoard()
        {
            if(!playing || until>0) return;
            Desk(PaintBoard,"잠시 멈춤");
            Label(Goals()+"\n\n"+Help()+"\n\n진행은 자동 저장돼요.", 60,300,600,247,29);
            Button("계속 풀기",100,632,520,95,PaintBoard);
            Button(round.Special?"산책으로":"집무실로",100,752,520,90,()=>{if(Save()){if(round.Special) ReturnWalk(); else Office();}},Ink);
        }
        void PaintBoard()
        {
            Clear(PauseBoard);
            playing=true;
            until=0;
            pinching=false;
            gesture.Cancel();
            var a=round.A;
            Label(round.Special?Story.title+" · 2/2":(a.stage+1)+"판   ·   "+p.streak+"연승",14,8,265,61,27,Leaf);
            Label("하트 "+a.hearts+"     "+p.gold+" G",282,8,269,61,27,Clay);
            Button("멈춤",567,9,139,60,PauseBoard,Ink,25);
            Label(Goals(),10,75,700,69,34);
            var panel=Fill(0,Top,720,Height,new Color32(253,251,239,255));
            panel.gameObject.AddComponent<RectMask2D>();
            boardLayer=panel.rectTransform;
            DrawMap();
            Label(a.moves<0?"제거 제한 없음":"남은 제거 "+a.moves+" / "+round.Rules.limit,12,978,292,59,26,Clay);
            Label(round.Special?"특별 배달":"깃털 "+a.feather+"    가호 "+a.charm,310,978,398,59,27,Leaf);
            meter=Label("",12,1045,696,67,28);
            status=Label(Help(),12,1125,696,57,27,Clay);
            Button("축소",36,1191,184,72,()=>Zoom(.8f),Sand);
            Button("맞춤",258,1191,204,72,()=>{view.Configure(round.Map.GridSize,new Vector2(720,Height+240)); Zoom(.91f);},Sand);
            Button("확대",499,1191,184,72,()=>Zoom(1.25f),Sand);
            UpdateMeter();
        }
        void Reposition()
        {
            var layer=boardLayer;
            if(!layer || !playing) return;
            if(guide) { Destroy(guide.gameObject); guide=null; }
            foreach(var g in drawings.Values) g.SetViewport(view);
            float ratio=view.CellSize/baseSize;
            Vector2 delta=view.Origin-view.PlayRect.position-(baseOrigin-view.PlayRect.position)*ratio;
            foreach (var entry in markers)
            {
                var rect=entry.Key;
                rect.anchoredPosition=entry.Value*ratio+new Vector2(delta.x,-delta.y);
                rect.localScale=new Vector3(ratio,ratio,1);
            }
        }
        float baseSize;
        Vector2 baseOrigin;
        readonly Dictionary<RectTransform,Vector2> markers=new Dictionary<RectTransform,Vector2>();
        void UpdateMeter()
        {
            meter.text=round.Special?Story.request:"콤보 "+p.combo+" / 3    ·    다음 순풍 "+Math.Min(4,p.tier+1)+"개";
        }
        void Zoom(float factor)
        {
            if(until>0) return;
            view.ZoomAt(view.Zoom*factor,view.PlayRect.center);
            DrawMap();
        }
        Vector2 Local(Vector2 cell) => view.ToScreen(cell)-view.PlayRect.position;
        ArrowGraphic DrawArrow(ArrowData arrow)
        {
            var panel=Box(arrow.Id,boardLayer,0,0,720,Height);
            var graphic=panel.gameObject.AddComponent<ArrowGraphic>();
            var tag=round.Tags[arrow.Id];
            graphic.Bind(arrow,round.Locked(arrow.Id)?Color.gray:tag.red?new Color32(185,61,48,255):new Color32(35,92,146,255));
            graphic.SetViewport(view);
            drawings[arrow.Id]=graphic;
            return graphic;
        }
        void DrawMap()
        {
            foreach(Transform child in boardLayer) { child.gameObject.SetActive(false);Destroy(child.gameObject); }
            drawings.Clear();
            guide=null;
            parent=boardLayer;
            float s=view.CellSize;
            var m=round.Rules;
            if(round.Has("picture"))
            {
                var pt=Local(new Vector2(m.col,m.row))-Vector2.one*s*1.5f;
                Art(round.Special?faces:places,pt.x,pt.y,s*3,s*3,round.Special?Story.actor:round.A.stage%4);
                foreach(var arrow in round.Left)
                    foreach(var cell in arrow.Cells)
                        if(Math.Abs(cell.x-m.col)<=1 && Math.Abs(cell.y-m.row)<=1)
                        {
                            var xy=Local(cell)-Vector2.one*s*.5f;
                            Fill(xy.x,xy.y,s,s,Sand);
                        }
            }
            if(round.Has("exit"))
            {
                foreach(int col in new[]{1,round.Map.GridSize.x})
                {
                    var pt=Local(new Vector2(col,m.row))-Vector2.one*s*.5f;
                    Fill(pt.x,pt.y,s,s,new Color32(255,205,92,255));
                }
            }
            foreach(var a in round.Left)
            {
                DrawArrow(a);
                var t=round.Tags[a.Id];
                var pos=Local(a.Cells.Last());
                string badge=t.kind=="key"?"열쇠":t.kind=="ribbon"?"끈":t.kind=="lock"?(round.Locked(a.Id)?"봉인":"해제"):"";
                if(round.Rules.goals.Any(g => PuzzleModule.Get(g.type).value == "ink" && PuzzleModule.Get(g.type).Contribution(t) > 0)) badge+=t.ink;
                else if(round.Has("red") || round.Has("blue")) badge+=t.red?"빨":"파";
                if(badge=="") continue;
                float w=Math.Min(s,Math.Max(34,23*badge.Length));
                Fill(pos.x-w/2,pos.y-16,w,32,t.red?Clay:Ink);
                Label(badge,pos.x-w/2,pos.y-16,w,32,21,Color.white);
            }
            parent=page;
            baseSize=view.CellSize;
            baseOrigin=view.Origin;
            markers.Clear();
            foreach(RectTransform tr in boardLayer)
                if(!tr.GetComponent<ArrowGraphic>()) markers.Add(tr,tr.anchoredPosition);
        }
        void Animate(string text,float duration)
        {
            status.text=text;
            if (duration>.6f)
            {
                Round(Fill(55,434,610,174,Leaf));
                Label("출발 순풍   ·   "+round.Pulled.Count+"개 제거",70,448,580,73,39,Paper);
                Label("하트 보호 "+round.A.feather+"회     콤보 보호 "+round.A.charm+"회",70,518,580,73,29,Paper);
            }
            until=Time.unscaledTime+duration;
            flight=duration;
            foreach(var a in round.Pulled)
            {
                if(!drawings.TryGetValue(a.Id,out var g)) g=DrawArrow(a);
                g.StartMoving(new Color32(223,135,26,255));
            }
        }
        float flight;
        Vector2 Point(Vector2 screen)=>new Vector2(360+(screen.x-area.center.x)/scale,640-(screen.y-area.center.y)/scale);
        void BoardInput()
        {
            if(until>0)
            {
                float progress=1-(until-Time.unscaledTime)/flight;
                foreach(var a in round.Pulled) drawings[a.Id].SetProgress(progress*ExtractionPath.ExitProgress(a,round.Map.GridSize));
                if(progress<1) return;
                round.Pulled.Clear();
                until=0;
                if(round.Done) Success();
                else if(round.A.Pending) Pending();
                else PaintBoard();
                return;
            }
            if(!round.Special) { int old=p.combo; p.Tick(Time.unscaledDeltaTime); if(p.combo!=old) UpdateMeter(); }
            if(Input.touchCount>=2)
            {
                gesture.Cancel();
                var a=Input.GetTouch(0).position;
                var b=Input.GetTouch(1).position;
                float distance=Vector2.Distance(a,b);
                if(pinching && pinch>1) { view.ZoomAt(view.Zoom*distance/pinch,Point((a+b)/2)); Reposition(); }
                pinch=distance;
                pinching=true;
                return;
            }
            if(pinching) { pinching=Input.touchCount>0;return; }
            var pt=Point(Input.mousePosition);
            var cell=view.ToCell(pt);
            var target=round.Left.Find(x=>x.Cells.Contains(cell));
            float now=Time.unscaledTime;
            if(Input.GetMouseButtonDown(0)) gesture.Begin(pt,target,now);
            if(Input.GetMouseButton(0))
            {
                var origin=view.Origin;
                gesture.Move(pt,now);
                if(view.Origin!=origin) Reposition();
                if(gesture.PreviewArrow!=null && !view.Panning)
                {
                    var a=gesture.PreviewArrow;
                    if (!guide)
                    {
                        guide=Box("Ray",boardLayer,0,0,720,Height).gameObject.AddComponent<ArrowGuideGraphic>();
                        guide.Configure(a,view);
                    }
                    status.text=round.Open(a.Id)?"길이 열렸어요":"아직 막혀 있어요";
                    drawings[a.Id].color=round.Open(a.Id)?Leaf:Clay;
                }
            }
            if(!Input.GetMouseButtonUp(0)) return;
            bool preview=gesture.PreviewArrow!=null;
            if(!gesture.End(pt,now) || target==null)
            {
                if(preview) { DrawMap(); status.text=Help(); }
                return;
            }
            bool locked=round.Locked(target.Id);
            bool ok=round.Tap(target.Id);
            if(!Save()) return;
            Play(ok?good:bad);
            if(!ok) drawings[target.Id].color=Clay;
            Animate(!ok?(locked?"먼저 열쇠를 찾아요":"앞이 막혔어요"):round.Pulled.Count>1?"콤보!   +"+(round.Pulled.Count-1):Goals(),round.Pulled.Count>1?.39f:.17f);
        }
    }
}
