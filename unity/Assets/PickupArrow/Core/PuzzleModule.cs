using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace PickupArrow.Core
{
    [Serializable]
    public class PuzzleModule
    {
        public string id, label, rule, color, value;
        public int Contribution(WindTag tag)
        {
            if (rule != "collect" || (color != "any" && tag.red != (color == "red"))) return 0;
            return value == "ink" ? tag.ink : 1;
        }

        // Handlers are stateless. Read the current board so retries, undo and save restores agree.
        sealed class Rule
        {
            public Func<WindRound, int> Score;
            public Func<WindRound, ArrowData, bool> Useful;
            public Func<WindRound, string, bool> Locked;
        }

        static readonly Dictionary<string, Rule> Rules = new Dictionary<string, Rule>
        {
            ["all"] = new Rule { Score = r => r.Left.Count == 0 ? 1 : 0 },
            ["parcel"] = new Rule
            {
                Score = r => r.Left.Any(x => r.Tags[x.Id].kind == "ribbon") ? 0 : 1,
                Useful = (r, a) => r.Tags[a.Id].kind == "ribbon"
            },
            ["seal"] = new Rule
            {
                Score = r => r.Left.Any(x => r.Tags[x.Id].kind == "lock") ? 0 : 1,
                Useful = (r, a) => r.Tags[a.Id].kind == "key" || r.Tags[a.Id].kind == "lock",
                Locked = (r, id) => r.Tags[id].kind == "lock" && r.Left.Any(x => r.Tags[x.Id].kind == "key")
            },
            ["picture"] = new Rule
            {
                Score = r => r.Left.Any(r.Covers) ? 0 : 1,
                Useful = (r, a) => r.Covers(a)
            },
            ["exit"] = new Rule
            {
                Score = r => r.PathOpen() ? 1 : 0,
                Useful = (r, a) => a.Cells.Any(c => c.y == r.Rules.row)
            }
        };

        public int Score(WindRound round) => rule == "collect"
            ? round.A.removed.Sum(id => Contribution(round.Tags[id]))
            : Rules[rule].Score(round);

        public bool Useful(WindRound round, ArrowData arrow, int need) => rule == "collect"
            ? color != "any" && Contribution(round.Tags[arrow.Id]) > 0 && Score(round) < need
            : Rules[rule].Useful?.Invoke(round, arrow) == true;

        public bool Locked(WindRound round, string arrowId) =>
            rule != "collect" && Rules[rule].Locked?.Invoke(round, arrowId) == true;

        [Serializable] class Catalog { public PuzzleModule[] modules = null; }
        static Dictionary<string,PuzzleModule> registry;
        static Dictionary<string,PuzzleModule> Load()
        {
#if UNITY_5_3_OR_NEWER
            string json = Resources.Load<TextAsset>("puzzle-modules").text;
#else
            string json = System.IO.File.ReadAllText(System.IO.Path.Combine(AppContext.BaseDirectory, "puzzle-modules.json"));
#endif
            var modules = JsonUtility.FromJson<Catalog>(json).modules;
            foreach (var m in modules)
            {
                if (string.IsNullOrWhiteSpace(m.id) || string.IsNullOrWhiteSpace(m.label) ||
                    (m.rule == "collect" ? !(m.color == "red" || m.color == "blue" || m.color == "any") ||
                        !(m.value == "one" || m.value == "ink") : !Rules.ContainsKey(m.rule) || m.id != m.rule))
                    throw new FormatException("Invalid puzzle module " + m.id);
            }
            return modules.ToDictionary(m => m.id);
        }

        public static PuzzleModule Get(string id)
        {
            registry ??= Load();
            if (!registry.TryGetValue(id, out var module)) throw new FormatException("Unknown puzzle module " + id);
            return module;
        }
    }

}
