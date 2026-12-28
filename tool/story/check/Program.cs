using System.Text.Json;
using PickupArrow.Core;

// Standalone .NET uses managed JSON instead of Unity's native JSON binding.
namespace UnityEngine
{
    static class JsonUtility
    {
        public static T FromJson<T>(string json) =>
            JsonSerializer.Deserialize<T>(json, new JsonSerializerOptions { IncludeFields = true });
    }
}

class Program
{
    const int Runs = 48;
    record Result(int taps, double seconds, int success, int instant, int grade, int trials, double pressure);

    static bool Useful(WindRound r, ArrowData a)
    {
        return r.Rules.goals.Any(g => PuzzleModule.Get(g.type).Useful(r, a, g.need));
    }

    static Result Play(StageData map, WindMission rules, AnalysisResult graph, bool focus, bool fast)
    {
        var taps = new List<int>();
        var times = new List<double>();
        var pressure = new List<double>();
        int instant = 0;
        for (int run=0; run<Runs; run++)
        {
            var random = new Random(7919 + run);
            var save = new WindSave { streak = fast ? 2 : 0 };
            var round = new WindRound(map,rules,save,save.normal);
            round.Begin(0);
            if (round.Done) instant++;
            double time = 0;
            double search = 0;
            int count = 0;
            var removed = new HashSet<string>(round.A.removed);
            while (!round.Done && !round.A.Pending)
            {
                var open = round.Left.Where(a => !round.Locked(a.Id) &&
                    graph.Blockers[a.Id].All(removed.Contains)).ToList();
                if (open.Count == 0) break;
                var preferred = focus ? open.Where(a => Useful(round,a)).ToList() : open;
                var pool = preferred.Count > 0 ? preferred : open;
                // Estimate search separately from duration. Ignore forced clean-up of the last arrows.
                if (round.Left.Count>3)
                    search += 1d/open.Count + (preferred.Count>0 ? 1d-(double)preferred.Count/open.Count : 0);
                double interval = fast ? .8 : 1.25 + .35 * Math.Log2(1d + (double)round.Left.Count/open.Count);
                time += interval;
                save.Tick((float)interval);
                if (!round.Tap(pool[random.Next(pool.Count)].Id)) throw new FormatException("Invalid simulation move");
                foreach (var arrow in round.Pulled) removed.Add(arrow.Id);
                count++;
            }
            if (round.Done) { taps.Add(count); times.Add(time); pressure.Add(search/Math.Max(1,count)); }
        }
        taps.Sort();
        times.Sort();
        int wins = taps.Count;
        double seconds = wins == 0 ? 0 : Math.Round(times[(wins-1)/2],1);
        double pressureIndex = wins==0 ? 0 : Math.Round(pressure.Average(),2);
        double burden = (wins==0 ? 0 : taps[(wins-1)/2]) + 7*pressureIndex + 15*(1d-(double)wins/Runs);
        int grade = wins == 0 ? 5 : burden < 9 ? 1 : burden < 14 ? 2 : burden < 19 ? 3 : burden < 26 ? 4 : 5;
        return new Result(wins == 0 ? 0 : taps[(wins-1)/2], seconds, (int)Math.Round(100d*wins/Runs),instant,grade,Runs,pressureIndex);
    }

    static bool QuickWin(WindRound r, AnalysisResult graph, int remaining)
    {
        if (r.Done) return true;
        if (remaining==0) return false;
        foreach(var a in r.Left.ToArray())
        {
            if(r.Locked(a.Id)||!graph.Blockers[a.Id].All(r.A.removed.Contains))continue;
            int index=r.Left.IndexOf(a);
            r.Left.RemoveAt(index);
            r.A.removed.Add(a.Id);
            bool done=QuickWin(r,graph,remaining-1);
            r.A.removed.RemoveAt(r.A.removed.Count-1);
            r.Left.Insert(index,a);
            if(done)return true;
        }
        return false;
    }
    static object Measure(JsonElement stage, bool structureOnly)
    {
        var book = new WindCatalog("{\"schema_version\":1,\"stages\":["+stage.GetRawText()+"]}");
        var map = book.Maps[0];
        var mission = book.Data[0].mission;
        var graph = DependencyAnalyzer.Analyze(map);
        if (!graph.HasCompleteSolution) throw new FormatException("Incomplete base board");
        var streak=new WindSave { streak=2 };
        var opening=book.Round(0,streak,streak.normal);
        opening.Begin(0);
        if (structureOnly)
        {
            // Count the first winning prefix in the canonical solution. No player sampling.
            var referenceSave=new WindSave();
            var reference=book.Round(0,referenceSave,referenceSave.normal);
            var order=new List<string>();
            int required=0;
            while(reference.Left.Count>0)
            {
                  var next=reference.Left.FirstOrDefault(a=>!reference.Locked(a.Id) &&
                    graph.Blockers[a.Id].All(reference.A.removed.Contains));
                  if (next == null) throw new FormatException("Incomplete mission order");
                reference.Left.Remove(next);
                reference.A.removed.Add(next.Id);
                order.Add(next.Id);
                if(required==0 && reference.Done) required=order.Count;
            }
            return new { depth=graph.DependencyDepth, open=graph.ChoiceCounts[0],
                  swept=opening.Pulled.Count, instant=opening.Done, required, order,
                  openingIds=opening.A.removed, quick=QuickWin(opening,graph,2) };
        }
        var original = new WindMission {
            goals = new [] { new WindGoal { type="all", need=1 } },
            tags = mission.tags.Select(t => new WindTag { id=t.id, ink=1, kind="" }).ToArray()
        };
        return new {
            depth=graph.DependencyDepth,
            open=graph.ChoiceCounts[0],
            original=Play(map,original,graph,false,false),
            free=Play(map,mission,graph,false,false),
            focus=Play(map,mission,graph,true,false),
            fast=Play(map,mission,graph,true,true)
        };
    }

    // Stateless replay keeps undo, side-by-side boards and the actual save independent.
    static object Preview(JsonElement request)
    {
        var stage=request.GetProperty("stage");
        var book=new WindCatalog("{\"schema_version\":1,\"stages\":["+stage.GetRawText()+"]}");
        var save=new WindSave();
        bool special=request.GetProperty("special").GetBoolean();
        var round=book.Round(0,save,special?new WindAttempt():save.normal);
        round.Begin(0);
        string outcome="";
        foreach(var tap in request.GetProperty("taps").EnumerateArray())
        {
            if(round.Done || round.A.Pending) break;
            string id=tap.GetProperty("id").GetString();
            save.Tick(Math.Clamp(tap.GetProperty("seconds").GetSingle(),0,10));
            outcome=round.Locked(id)?"locked":round.Tap(id)?"pulled":"blocked";
        }
        return new {
            round.A.hearts, round.A.moves, round.A.removed, done=round.Done,
            pending=round.A.Pending && !round.Done, outcome,
            open=round.Left.Where(a=>round.Open(a.Id)).Select(a=>a.Id),
            scores=round.Rules.goals.Select(g=>round.Score(g.type)),
            depth=DependencyAnalyzer.Analyze(round.Map).DependencyDepth
        };
    }

    static void Main(string[] args)
    {
        if(args.Contains("--play"))
        {
            string line;
            while((line=Console.ReadLine())!=null)
            {
                try
                {
                    using var request=JsonDocument.Parse(line);
                    Console.WriteLine(JsonSerializer.Serialize(Preview(request.RootElement)));
                }
                catch (Exception e) { Console.WriteLine(JsonSerializer.Serialize(new {error=e.Message})); }
            }
            return;
        }
        using var input = JsonDocument.Parse(Console.In.ReadToEnd());
        var results = new List<object>();
        bool structureOnly = input.RootElement.TryGetProperty("structureOnly",out var option) && option.GetBoolean();
        foreach (var stage in input.RootElement.GetProperty("stages").EnumerateArray())
        {
            try { results.Add(Measure(stage,structureOnly)); }
            catch (FormatException e) { results.Add(new { error=e.Message }); }
        }
        Console.WriteLine(JsonSerializer.Serialize(results));
    }
}
