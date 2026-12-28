using System;
using System.IO;
using System.Linq;
using UnityEngine;

namespace PickupArrow.Core
{
    [Serializable] public class WindEvent { public string when,stage,text; }
    [Serializable] public class WindTarget { public string name; public int x,y; }
    [Serializable] public class WindLetter
    {
        public WindEvent[] events;
        public string title,body;
        public int[] grades;
        public string[] scenes;
        public int Length => grades.Length;
    }
    [Serializable] public class WindPack { public WindLetter letter; }
    [Serializable] public class WindStory
    {
        public WindEvent[] events;
        public int mapCount;
        public int Length => Math.Max(1,mapCount);
        public int place, at, actor, prior, item, map;
        public string memory,title,letter,clue,request,end,gift;
        public WindTarget[] targets;
        public bool Visible(WindSave p) => p.cleared >= at && (prior < 0 || p.stories[prior].step >= 5);
        public bool Find(WindStoryState state, int index)
        {
            if (state.step != 1 || index<0 || index>=targets.Length || (state.found & (1<<index)) != 0) return false;
            state.found |= 1<<index;
            if (state.found == (1<<targets.Length)-1) state.step = 2;
            return true;
        }
        public bool Finish(WindSave p, int index)
        {
            if (p.stories[index].step != 4) return false;
            p.stories[index].step = 5;
            p.items[item]++;
            if (prior>=0) p.gold += 250;
            return true;
        }
    }
    [Serializable] public class WindWorld
    {
        public string[] names,places;
        public int[] opens;
        public WindStory[] stories;
        public WindLetter[] letters;
        public int Count => letters.Sum(l=>l.Length);
        public void CheckStudio(WindCatalog catalog)
        {
            void CheckEvents(WindEvent[] events,int first,int length)
            {
                if(events==null) return;
                foreach(var e in events)
                {
                    if(e.when=="enter" || e.when=="finish") continue;
                    if((e.when!="before" && e.when!="after") ||
                        !catalog.Maps.Skip(first).Take(length).Any(m=>m.Id==e.stage))
                        throw new FormatException("문구 연결 오류");
                }
            }
            for(int i=0;i<letters.Length;i++)
                CheckEvents(letters[i].events,Start(i),letters[i].Length);
            int offset=Count;
            foreach(var story in stories)
            {
                if(story.map!=offset) throw new FormatException("특별 판 연결 오류");
                CheckEvents(story.events,offset,story.Length);
                offset+=story.Length;
            }
            if(offset!=catalog.Maps.Count) throw new FormatException("테마 판 수 오류");
        }
        public int Start(int letter) => letters.Take(letter).Sum(l=>l.Length);
        public int Sent(int cleared)
        {
            int i=0;
            while (i<letters.Length && cleared>=letters[i].Length)
                cleared-=letters[i++].Length;
            return i;
        }
        public bool EndsLetter(int index) => Sent(index+1)>Sent(index);
        public void Append(string json, WindCatalog catalog)
        {
            var extra=new WindCatalog(json);
            var l=JsonUtility.FromJson<WindPack>(json).letter;
            if(l==null || string.IsNullOrWhiteSpace(l.title) || string.IsNullOrWhiteSpace(l.body) ||
                l.grades==null || l.Length!=extra.Maps.Count || l.grades.Any(g=>g<1 || g>5) ||
                l.scenes==null || l.scenes.Length!=l.Length || l.scenes.Any(string.IsNullOrWhiteSpace))
                throw new FormatException("Invalid story pack");
            int offset=Count;
            catalog.Insert(offset,extra);
            foreach(var story in stories) if(story.map>=offset) story.map+=l.Length;
            letters=letters.Concat(new[]{l}).ToArray();
        }
        public void Prepare(WindSave p)
        {
            if (p.version != 1 || p.gold<0 || p.items == null || p.items.Length != 4 ||
                p.cleared < 0 || p.cleared>Count || p.normal == null || p.stories == null ||
                p.normal.stage >= 0 && p.normal.stage != p.cleared) throw new InvalidDataException("저장 형식을 확인해 주세요.");
            while (p.stories.Count < stories.Length) p.stories.Add(new WindStoryState());
        }
    }

    public class WindStorage
    {
        readonly string path;
        public WindStorage(string file) { path = file; }
        public WindSave Load(WindWorld world)
        {
            foreach (var file in new[]{path,path+".bak"})
            {
                if (!File.Exists(file)) continue;
                try
                {
                    var p = JsonUtility.FromJson<WindSave>(File.ReadAllText(file));
                    world.Prepare(p);
                    if (file != path && File.Exists(path)) File.Move(path,path+".damaged-"+DateTime.UtcNow.Ticks);
                    return p;
                }
                catch (Exception) when (file == path && File.Exists(path+".bak")) { }
            }
            var fresh = new WindSave();
            world.Prepare(fresh);
            return fresh;
        }
        public void Write(WindSave p) => Commit(p,false);
#if DEVELOPMENT_BUILD || UNITY_EDITOR
        public WindSave ResetProgress(WindWorld world, bool mute)
        {
            var fresh = new WindSave { mute = mute };
            world.Prepare(fresh);
            Commit(fresh,true);
            return fresh;
        }
#endif
        void Commit(WindSave p,bool reset)
        {
            string temp = path+".tmp";
            File.WriteAllText(temp,JsonUtility.ToJson(p));
            // Recovery must not resurrect the previous game after a reset.
            if (reset) File.Copy(temp,path+".bak",true);
            if (File.Exists(path)) File.Replace(temp,path,reset ? null : path+".bak");
            else File.Move(temp,path);
        }
    }
}
