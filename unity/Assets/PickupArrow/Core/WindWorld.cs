using System;
using System.IO;
using UnityEngine;

namespace PickupArrow.Core
{
    [Serializable] public class WindTarget { public string name; public int x,y; }
    [Serializable] public class WindLetter { public string title,body; }
    [Serializable] public class WindStory
    {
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
        public int Count => letters.Length * 5;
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
        public void Write(WindSave p)
        {
            string temp = path+".tmp";
            File.WriteAllText(temp,JsonUtility.ToJson(p));
            if (File.Exists(path)) File.Replace(temp,path,path+".bak");
            else File.Move(temp,path);
        }
    }
}
