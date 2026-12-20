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
            var world=JsonUtility.FromJson<WindWorld>(Resources.Load<TextAsset>("wind-world").text);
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
                int amount=r.Award();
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
