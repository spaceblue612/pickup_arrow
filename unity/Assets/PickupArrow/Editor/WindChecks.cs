using System;
using System.IO;
using System.Linq;
using PickupArrow.Core;
using UnityEngine;

namespace PickupArrow.Editor
{
    public static class WindChecks
    {
        public static void Run(Action<bool,string> check)
        {
            string json=Resources.Load<TextAsset>("stages").text;
            var book=new WindCatalog(json);
            var sample = book.Data[0].mission;
            var original = sample.goals;
            sample.goals = new[]{new WindGoal{type="blueInk",need=2},new WindGoal{type="count",need=2}};
            var testSave = new WindSave();
            var test = book.Round(0,testSave,testSave.normal);
            var blue = sample.tags.First(t=>!t.red);
            var red = sample.tags.First(t=>t.red);
            sample.goals[0].need = blue.ink;
            test.A.removed.Add(red.id);
            check(!test.Done && test.Score("blueInk")==0,"Red does not award blue ink");
            test.A.removed.Add(blue.id);
            check(test.Done && book.Round(0,testSave,testSave.normal).Done,"Combined modules survive resume");
            sample.goals = original;
            var world=JsonUtility.FromJson<WindWorld>(Resources.Load<TextAsset>("wind-world").text);
            world.CheckStudio(book);
            world.stories[0].mapCount=2;
            bool overlap=false;
            try { world.CheckStudio(book); } catch(FormatException) { overlap=true; }
            check(overlap,"Reject overlapping studio themes");
            world.stories[0].mapCount=0;
            world.letters[0].events=new[]{new WindEvent{when="after",stage=book.Maps[world.Count].Id,text="다른 테마"}};
            bool misplaced=false;
            try { world.CheckStudio(book); } catch(FormatException) { misplaced=true; }
            check(misplaced,"Reject cross-theme studio events");
            world.letters[0].events=null;
            var service=Resources.Load<TextAsset>("studio-service");
            if(service)
            {
                var actual=new WindCatalog(service.text);
                var live=JsonUtility.FromJson<WindWorld>(service.text);
                live.CheckStudio(actual);
                check(live.Count>0,"Studio service loads");
            }
            void Invalid(int i, Action<WindMission> edit)
            {
                var entry=book.Data[i];
                var original=JsonUtility.ToJson(entry);
                edit(entry.mission);
                bool failed=false;
                try { book.Validate(i); }
                catch(FormatException) { failed=true; }
                finally { book.Data[i]=JsonUtility.FromJson<WindDefinition>(original); }
                check(failed,"invalid stage rejected "+i);
            }
            Invalid(15,m=>m.tags.First(x=>x.kind=="key").kind="");
            Invalid(3,m=>m.goals[0].need=999);
            Invalid(20,m=>m.row=0);
            var p=new WindSave();
            world.Prepare(p);
            check(world.Count==30 && book.Maps.Count==34 && world.stories.Length==4,"V1 count");
            var oldBoard=new WindSave { cleared=25, gold=77, streak=4 };
            var attempt=oldBoard.normal;
            attempt.stage=25;
            attempt.moves=2;
            attempt.hearts=2;
            attempt.paid=1;
            attempt.removed.Add("obsolete-arrow");
            var resized=book.Round(25,oldBoard,attempt);
            resized.Begin(25);
            check(!resized.Done && attempt.removed.Count==0 && attempt.moves==resized.Rules.limit &&
                attempt.hearts==2 && attempt.paid==1 && attempt.feather==0 && oldBoard.cleared==25 &&
                oldBoard.gold==77,"resized board keeps progress without stale arrow IDs");
            check(resized.Tap(resized.Left.First(x=>resized.Open(x.Id)).Id) &&
                book.Round(25,oldBoard,attempt).Left.Count==resized.Left.Count && attempt.removed.Count>0,
                "matching board resumes normally");
            foreach(var map in book.Maps)
            {
                check(map.Arrows.Sum(a=>a.Cells.Count)==map.GridSize.x*map.GridSize.y,"full layout "+map.Id);
                var shapes=map.Arrows.Select(a=>string.Join("/",a.Cells.Select(c=>
                    (c.x-a.Head.x)+","+(c.y-a.Head.y))));
                check(shapes.Distinct().Count()==map.Arrows.Count,"distinct paths "+map.Id);
                var graph=DependencyAnalyzer.Analyze(map);
                check(graph.InitialExtractableRatio<=.4f && graph.DependencyDepth>=4,"base challenge "+map.Id);
            }
            var expanded=JsonUtility.FromJson<WindWorld>(Resources.Load<TextAsset>("wind-world").text);
            var extendedBook=new WindCatalog(json);
            var maps=book.Maps.Take(3).Select((map,i)=>{
                var stage=StageCodec.EncodeStage(map);
                stage["id"]="added-"+i;
                stage["mission"]=Json.Parse(JsonUtility.ToJson(book.Data[i].mission));
                return stage;
            }).ToArray();
            var bundleText=Json.Stringify(new System.Collections.Generic.Dictionary<string,object>{
                ["schema_version"]=1,["stages"]=maps,["letter"]=Json.Parse(JsonUtility.ToJson(new WindLetter {
                    title="Test",body="Letter",scenes=new[]{"a","b","c"},grades=new[]{1,3,2}
                }))
            });
            expanded.Append(bundleText,extendedBook);
            check(expanded.Count==33 && expanded.Start(6)==30 && expanded.Sent(32)==6 &&
                expanded.Sent(33)==7 && expanded.EndsLetter(32) && !expanded.EndsLetter(31),"variable theme length");
            check(extendedBook.Maps[30].Id=="added-0" && expanded.stories.All(s=>s.map>=33)
                && extendedBook.Maps[expanded.stories[0].map].Id==book.Maps[world.stories[0].map].Id,"special maps preserved");
            bool duplicate=false;
            try { expanded.Append(bundleText,extendedBook); } catch(FormatException) { duplicate=true; }
            check(duplicate && expanded.Count==33 && extendedBook.Maps.Count==37,"no duplicate pack");
            foreach(var asset in Resources.LoadAll<TextAsset>("LetterPacks").OrderBy(a=>a.name,StringComparer.Ordinal))
            {
                int before=expanded.Count;
                expanded.Append(asset.text,extendedBook);
                check(expanded.Count>before && expanded.EndsLetter(expanded.Count-1) &&
                    extendedBook.Maps.Count==expanded.Count+4,"published story pack "+asset.name);
            }
            for(int i=0;i<world.Count;i++)
            {
                var r=book.Round(i,p,p.normal);
                r.Begin(i);
                check(r.A.feather==(i>=3?1:0) && r.A.charm==(i>=4?1:0),"starting protections");
                int starting=r.Pulled.Count;
                check(starting==(i==0?0:i==1?2:4),"starting wind "+i);
                while(!r.Done)
                {
                    var a=r.Left.First(x=>r.Open(x.Id));
                    check(r.Tap(a.Id),"tap "+i);
                    check(!r.Pulled.Skip(1).Any(x=>r.Tags[x.Id].kind=="key" || r.Tags[x.Id].kind=="ribbon"),"manual only");
                }
                int amount=r.Award(world.EndsLetter(i));
                check(amount==(i%5==4?140:40) && r.Award()==0,"unique award");
                p=JsonUtility.FromJson<WindSave>(JsonUtility.ToJson(p));
            }
            check(p.cleared==30 && p.streak==30 && p.gold==1800,"finish balance");
            p.gold=0;
            foreach(int i in new[]{0,2,1,3})
            {
                var s=world.stories[i];
                check(s.Visible(p),"guest available");
                var state=p.stories[i];
                state.step=1;
                for(int j=0;j<s.targets.Length;j++)
                    check(s.Find(state,j) && !s.Find(state,j),"find once");
                check(state.step==2,"find done");
                state.step=3;
                var r=book.Round(s.map,p,state.attempt);
                r.Begin(s.map);
                while(!r.Done) check(r.Tap(r.Left.First(x=>r.Open(x.Id)).Id),"special free path");
                state.step=4;
                check(s.Finish(p,i) && !s.Finish(p,i),"unique gift");
                p=JsonUtility.FromJson<WindSave>(JsonUtility.ToJson(p));
            }
            check(p.gold==250 && p.items.All(n=>n==2) && p.streak==30,"special balance");
            p=new WindSave();
            p.gold=119;
            check(!p.Buy(0) && !p.Buy(3),"cannot overspend");
            p.gold=120;
            check(p.Buy(0) && p.gold==0 && p.items[0]==2,"exact price");
            check(p.Collect(0,true)==30 && p.Collect(0,true)==0 && p.Collect(0,false)==10,"one discovery each");
            p.gold=900;
            p.normal.stage=0;
            foreach(int price in new[]{100,200,300,300})
            {
                p.normal.moves=0;
                check(!p.Resume(true) && p.normal.Price==price && p.Resume(false) && p.normal.moves==3 && !p.Resume(false),"resume once");
            }
            check(p.gold==0 && p.normal.hearts==3,"resume balance");
            p.normal.hearts=0;
            check(!p.Resume(false) && p.Resume(true) && p.normal.hearts==1 && p.items[3]==0,"recovery");
            p.Abandon();
            var final=book.Round(0,p,p.normal);
            final.Begin(0);
            while(final.Left.Count>2)
            {
                p.Tick(4);
                check(final.Tap(final.Left.First(x=>final.Open(x.Id)).Id),"last move setup");
            }
            p.combo=2;
            p.normal.moves=1;
            check(final.Tap(final.Left.First(x=>final.Open(x.Id)).Id) && final.Done && final.Pulled.Count==2 &&
                p.normal.moves==0 && final.Award()==40,"combo wins before failure");
            p.Tick(9);
            check(p.tier==1 && p.combo==0,"tier retained");
            var folder=Path.Combine(Path.GetTempPath(),"WindCheck-"+Guid.NewGuid());
            Directory.CreateDirectory(folder);
            try
            {
                var path=Path.Combine(folder,"wind.json");
                var store=new WindStorage(path);
                var r=book.Round(1,p,p.normal);
                r.Begin(1);
                p.normal.hearts=0;
                store.Write(p);
                var restored=store.Load(world);
                check(restored.normal.Pending && restored.normal.removed.Count==2,"pending restored");
                store.Write(p);
                File.WriteAllText(path,"{");
                check(store.Load(world).normal.Pending,"recover backup");
                store.Write(p);
                var fresh=store.ResetProgress(world,true);
                check(fresh.mute && fresh.cleared==0 && fresh.gold==0 && fresh.items.All(x=>x==1) &&
                    fresh.stories.Count==world.stories.Length && fresh.normal.stage<0,"reset initial inventory and progress");
                check(JsonUtility.ToJson(store.Load(world))==JsonUtility.ToJson(fresh),"reset persisted");
                File.WriteAllText(path,"{");
                check(JsonUtility.ToJson(store.Load(world))==JsonUtility.ToJson(fresh),"reset replaces recovery save");
                var bundle=Path.Combine(folder,"stages.json");
                File.WriteAllText(bundle,json);
                StageFileStore.Save(bundle,book.Maps);
                check(new WindCatalog(File.ReadAllText(bundle)).Maps.Count==34,"authoring preserves missions");
                string prior=File.ReadAllText(bundle);
                bool rejected=false;
                try { StageFileStore.Save(bundle,book.Maps.Take(1)); }
                catch(FormatException) { rejected=true; }
                check(rejected && File.ReadAllText(bundle)==prior,"protect published maps");
            }
            finally { Directory.Delete(folder,true); }
        }
    }
}
