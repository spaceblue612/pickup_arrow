using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace PickupArrow.Core
{
    [Serializable] public class WindGoal { public string type; public int need; }
    [Serializable] public class WindTag { public string id, kind; public bool red; public int ink; }
    [Serializable] public class WindMission { public WindGoal[] goals; public WindTag[] tags; public int limit, row, col; }
    [Serializable] public class WindDefinition { public WindMission mission; }
    [Serializable] public class WindBook { public WindDefinition[] stages; }

    [Serializable]
    public class WindAttempt
    {
        public int stage = -1, hearts = 3, moves = -1, paid, feather, charm;
        public List<string> removed = new List<string>();
        public bool Pending => hearts == 0 || moves == 0;
        public int Price => 100 * Math.Min(3, paid + 1);
    }

    [Serializable]
    public class WindStoryState
    {
        public int step, found;
        public WindAttempt attempt = new WindAttempt();
    }

    [Serializable]
    public class WindSave
    {
        public int version = 1, cleared, streak, gold, combo, tier, display = -1, cleaned, found;
        public float elapsed = 10;
        public bool mute, night, reply;
        public int[] items = { 1, 1, 1, 1 };
        public WindAttempt normal = new WindAttempt();
        public List<WindStoryState> stories = new List<WindStoryState>();
        public static readonly int[] Prices = { 120, 80, 60 };
        public bool Buy(int i)
        {
            if (i < 0 || i >= Prices.Length || gold < Prices[i]) return false;
            gold -= Prices[i];
            items[i]++;
            return true;
        }
        public bool Resume(bool useHeart)
        {
            var a = normal;
            if (a.stage < 0 || !a.Pending) return false;
            if (useHeart)
            {
                if (a.hearts != 0 || items[3] == 0) return false;
                items[3]--;
            }
            else
            {
                if (gold < a.Price) return false;
                gold -= a.Price;
                a.paid++;
            }
            if (a.hearts == 0) a.hearts = 1;
            else a.moves = 3;
            return true;
        }
        public void Abandon()
        {
            normal = new WindAttempt();
            combo = tier = streak = 0;
            elapsed = 10;
        }
        public void Tick(float seconds)
        {
            float before = elapsed;
            elapsed = Math.Min(10, elapsed + seconds);
            combo = Math.Max(0, combo - Math.Max(0,(int)elapsed - 1) + Math.Max(0,(int)before - 1));
        }
        public int Collect(int place, bool discovery)
        {
            int bit = 1 << place;
            if (((discovery ? found : cleaned) & bit) != 0) return 0;
            if (discovery) found |= bit;
            else cleaned |= bit;
            int reward = discovery ? 30 : 10;
            gold += reward;
            return reward;
        }
    }

    public class WindRound
    {
        public readonly StageData Map;
        public readonly WindMission Rules;
        public readonly WindAttempt A;
        public readonly List<ArrowData> Left;
        public readonly Dictionary<string,WindTag> Tags;
        public readonly List<ArrowData> Pulled = new List<ArrowData>();
        readonly WindSave player;
        public bool Special => A != player.normal;
        public bool Has(string type) => Rules.goals.Any(g => g.type == type);
        public bool Done => Rules.goals.All(g => Score(g.type) >= g.need);
        public bool Locked(string id) => Tags[id].kind == "lock" && Left.Any(x => Tags[x.Id].kind == "key");
        public bool Open(string id) => !Locked(id) && PathRule.Evaluate(id, Left, Map.GridSize).IsExtractable;

        public WindRound(StageData map, WindMission rules, WindSave save, WindAttempt attempt)
        {
            Map = map;
            Rules = rules;
            A = attempt;
            player = save;
            Tags = rules.tags.ToDictionary(t => t.id);
            Left = map.Arrows.Where(a => !A.removed.Contains(a.Id)).ToList();
        }

        public bool Covers(ArrowData a) => a.Cells.Any(p => Math.Abs(p.x-Rules.col)<=1 && Math.Abs(p.y-Rules.row)<=1);
        public bool PathOpen()
        {
            var occupied = PathRule.Index(Left);
            var start = new Vector2Int(1, Rules.row);
            var seen = new HashSet<Vector2Int>();
            var queue = new Queue<Vector2Int>();
            queue.Enqueue(start);
            while (queue.Count > 0)
            {
                var p = queue.Dequeue();
                if (!StageValidator.InBounds(p, Map.GridSize) || !seen.Add(p) || occupied.ContainsKey(p) || Map.BlockedCells.Contains(p)) continue;
                if (p.x == Map.GridSize.x && p.y == Rules.row) return true;
                foreach (var d in PathRule.Directions.Values) queue.Enqueue(p+d);
            }
            return false;
        }
        public int Score(string goal)
        {
            switch (goal)
            {
                case "all": return Left.Count == 0 ? 1 : 0;
                case "count": return A.removed.Count;
                case "red": return A.removed.Count(id => Tags[id].red);
                case "blue": return A.removed.Count(id => !Tags[id].red);
                case "ink": return A.removed.Sum(id => Tags[id].red ? Tags[id].ink : 0);
                case "parcel": return Left.Any(x => Tags[x.Id].kind == "ribbon") ? 0 : 1;
                case "seal": return Left.Any(x => Tags[x.Id].kind == "lock") ? 0 : 1;
                case "picture": return Left.Any(Covers) ? 0 : 1;
                case "exit": return PathOpen() ? 1 : 0;
                default: throw new FormatException(Map.Id + " unknown goal " + goal);
            }
        }
        void Pull(ArrowData arrow)
        {
            Left.Remove(arrow);
            A.removed.Add(arrow.Id);
            Pulled.Add(arrow);
        }
        int Sweep(int amount)
        {
            int count = 0;
            while (count < amount)
            {
                var arrow = Left.FirstOrDefault(x => Tags[x.Id].kind != "key" && Tags[x.Id].kind != "ribbon" && Open(x.Id));
                if (arrow == null) break;
                Pull(arrow);
                count++;
            }
            return count;
        }
        public void Begin(int index, int boosts = 0)
        {
            if (A.stage >= 0) return;
            A.stage = index;
            A.moves = Rules.limit > 0 ? Rules.limit : -1;
            if (Special) return;
            if (player.streak >= 3) A.feather++;
            if (player.streak >= 4) A.charm++;
            Sweep(player.streak >= 2 ? 4 : player.streak == 1 ? 2 : 0);
            for (int i=0; i<3 && !Done; i++)
            {
                if ((boosts & (1 << i)) == 0 || player.items[i] < 1) continue;
                if (i == 0 && Sweep(3) == 0) continue;
                if (i == 1) A.feather++;
                if (i == 2) A.charm++;
                player.items[i]--;
            }
        }
        public bool Tap(string id)
        {
            Pulled.Clear();
            var arrow = Left.Find(x => x.Id == id);
            if (arrow == null || A.Pending || Done || Locked(id)) return false;
            if (!Open(id))
            {
                if (A.feather > 0) A.feather--;
                else A.hearts--;
                if (!Special)
                {
                    if (A.charm > 0 && (player.combo > 0 || player.tier > 0)) A.charm--;
                    else { player.combo = player.tier = 0; player.elapsed = 10; }
                }
                return false;
            }
            Pull(arrow);
            if (A.moves > 0) A.moves--;
            if (!Special)
            {
                if (player.elapsed <= 1) player.combo++;
                player.elapsed = 0;
                if (player.combo >= 3)
                {
                    player.combo = 0;
                    player.tier = Math.Min(4, player.tier+1);
                    Sweep(player.tier);
                }
            }
            return true;
        }
        public int Award()
        {
            if (Special || !Done || A.stage != player.cleared) return 0;
            player.cleared++;
            player.streak++;
            int reward = 40 + (player.cleared%5 == 0 ? 100 : 0);
            player.gold += reward;
            player.normal = new WindAttempt();
            return reward;
        }
    }
}
