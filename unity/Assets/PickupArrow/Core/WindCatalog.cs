using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace PickupArrow.Core
{
    public class WindCatalog
    {
        public readonly List<StageData> Maps;
        public WindDefinition[] Data { get; private set; }
        public void Insert(int offset, WindCatalog extra)
        {
            var ids=Maps.Select(m=>m.Id).ToHashSet();
            if(extra.Maps.Any(m=>!ids.Add(m.Id))) throw new FormatException("Duplicate story stage");
            Maps.InsertRange(offset,extra.Maps);
            Data=Data.Take(offset).Concat(extra.Data).Concat(Data.Skip(offset)).ToArray();
        }
        public WindCatalog(string json)
        {
            Maps = StageCodec.DecodeBundle(json);
            Data = JsonUtility.FromJson<WindBook>(json).stages;
            for (int i=0; i<Maps.Count; i++)
            {
                try { Validate(i); }
                catch (Exception ex) { throw new FormatException(Maps[i].Id + " / " + ex.Message, ex); }
            }
        }
        public WindRound Round(int i, WindSave save, WindAttempt attempt) => new WindRound(Maps[i],Data[i].mission,save,attempt);
        public void Validate(int i)
        {
            var p = new WindSave();
            var r = Round(i,p,p.normal);
            var m = r.Rules;
            if (m.limit < 0 || m.goals.Length == 0 || m.goals.Any(g=>g.need<1) ||
                r.Map.Arrows.Count != r.Tags.Count || r.Map.Arrows.Any(a=>!r.Tags.ContainsKey(a.Id)) ||
                m.tags.Any(t=>t.ink<1 || t.ink>3 || !new[]{"","key","lock","ribbon"}.Contains(t.kind)))
                throw new FormatException("invalid mission");
            if (r.Has("seal") && (!m.tags.Any(t=>t.kind=="key") || !m.tags.Any(t=>t.kind=="lock")))
                throw new FormatException("missing key or lock");
            if (r.Has("exit") && (m.row<1 || m.row>r.Map.GridSize.y || r.PathOpen())) throw new FormatException("invalid exit");
            r.Begin(i);
            if (r.Done || r.Has("picture") && !r.Left.Any(r.Covers) || r.Has("parcel") && !m.tags.Any(t=>t.kind=="ribbon"))
                throw new FormatException("missing target");
            var required = new HashSet<string>();
            var index = PathRule.Index(r.Left);
            void Include(ArrowData arrow)
            {
                if (!required.Add(arrow.Id)) return;
                foreach (string id in PathRule.Blockers(arrow,index,r.Map.GridSize))
                    Include(r.Left.First(x=>x.Id==id));
            }
            if (r.Has("picture")) foreach (var a in r.Left.Where(r.Covers)) Include(a);
            while (!r.Done)
            {
                var a = r.Left.OrderByDescending(x => required.Contains(x.Id)).FirstOrDefault(x=>r.Open(x.Id));
                p.Tick(3);
                if (a == null || !r.Tap(a.Id)) throw new FormatException("cannot solve without boosts, removed " + r.A.removed.Count);
            }
        }
    }
}
