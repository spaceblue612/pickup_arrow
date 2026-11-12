using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace PickupArrow.Core
{
    public sealed class PathResult
    {
        public string Error = "";
        public List<string> BlockingArrowIds = new List<string>();
        public bool IsExtractable => Error.Length == 0 && BlockingArrowIds.Count == 0;
    }

    public static class PathRule
    {
        public static readonly IReadOnlyDictionary<string, Vector2Int> Directions = new Dictionary<string, Vector2Int> {
            ["UP"] = Vector2Int.down, ["DOWN"] = Vector2Int.up, ["LEFT"] = Vector2Int.left, ["RIGHT"] = Vector2Int.right
        };
        public static Dictionary<Vector2Int, string> Index(IEnumerable<ArrowData> arrows)
        {
            var result = new Dictionary<Vector2Int, string>();
            foreach (var arrow in arrows) foreach (var cell in arrow.Cells) result[cell] = arrow.Id;
            return result;
        }
        public static List<string> Blockers(ArrowData arrow, Dictionary<Vector2Int, string> occupied, Vector2Int size)
        {
            var result = new List<string>();
            var seen = new HashSet<string>();
            Vector2Int direction = Directions[arrow.Direction];
            for (Vector2Int cell = arrow.Head + direction; StageValidator.InBounds(cell, size); cell += direction)
                if (occupied.TryGetValue(cell, out var id) && seen.Add(id)) result.Add(id);
            return result;
        }
        public static PathResult Evaluate(string id, IReadOnlyList<ArrowData> arrows, Vector2Int size)
        {
            var arrow = arrows.FirstOrDefault(a => a.Id == id);
            if (arrow == null) return new PathResult { Error = "Selected arrow is not remaining" };
            if (!Directions.ContainsKey(arrow.Direction)) return new PathResult { Error = "Invalid direction" };
            return new PathResult { BlockingArrowIds = Blockers(arrow, Index(arrows), size) };
        }
    }

    public enum BoardPhase { Loading, Ready, Extracting, Cleared, Complete }

    public sealed class BoardState
    {
        private StageData stage;
        private readonly List<ArrowData> remaining = new List<ArrowData>();
        private readonly List<string> extracting = new List<string>();
        public BoardPhase Phase { get; private set; } = BoardPhase.Loading;
        public string ActiveStageId => stage?.Id ?? "";
        public Vector2Int GridSize => stage?.GridSize ?? Vector2Int.zero;
        public IReadOnlyList<ArrowData> Remaining => remaining;
        public IReadOnlyList<string> Extracting => extracting;
        public IReadOnlyList<Vector2Int> BlockedCells => stage?.BlockedCells;
        public event Action Changed;
        public event Action<string> StageCleared;
        public event Action<string, PathResult> Blocked;

        public bool Load(StageData definition)
        {
            if (StageValidator.Validate(definition).Count != 0) return false;
            stage = definition.Clone();
            remaining.Clear(); remaining.AddRange(stage.Arrows);
            extracting.Clear(); Phase = BoardPhase.Ready; Changed?.Invoke(); return true;
        }
        public string Select(string id, bool releaseImmediately, out PathResult path)
        {
            path = new PathResult();
            if (Phase != BoardPhase.Ready) return "input_ignored";
            path = PathRule.Evaluate(id, remaining, GridSize);
            if (path.Error.Length != 0) return "selection_invalid";
            if (!path.IsExtractable) { Blocked?.Invoke(id, path); return "blocked"; }
            extracting.Add(id);
            if (releaseImmediately) remaining.RemoveAll(a => a.Id == id);
            Phase = releaseImmediately && remaining.Count > 0 ? BoardPhase.Ready : BoardPhase.Extracting;
            Changed?.Invoke(); return "extraction_requested";
        }
        public string CompleteExtraction(string id)
        {
            if (!extracting.Remove(id)) return "completion_ignored";
            remaining.RemoveAll(a => a.Id == id);
            if (remaining.Count == 0 && extracting.Count == 0)
            {
                Phase = BoardPhase.Cleared; StageCleared?.Invoke(ActiveStageId); Changed?.Invoke(); return "stage_cleared";
            }
            Phase = remaining.Count > 0 ? BoardPhase.Ready : BoardPhase.Extracting;
            Changed?.Invoke(); return "extraction_completed";
        }
        public bool MarkComplete()
        {
            if (Phase != BoardPhase.Cleared) return false;
            Phase = BoardPhase.Complete; Changed?.Invoke(); return true;
        }
    }

    public sealed class AnalysisResult
    {
        public readonly Dictionary<string, List<string>> Blockers = new Dictionary<string, List<string>>();
        public readonly List<string> Solution = new List<string>();
        public readonly List<int> ChoiceCounts = new List<int>();
        public int DependencyDepth;
        public int EdgeCount;
        public bool HasCompleteSolution;
        public float InitialExtractableRatio;
        public float ForcedStateRatio;
        public float AverageChoiceCount;
    }

    public static class DependencyAnalyzer
    {
        public static AnalysisResult Analyze(StageData stage)
        {
            var errors = StageValidator.Validate(stage);
            if (errors.Count > 0) throw new ArgumentException(string.Join(", ", errors));
            var result = new AnalysisResult();
            var occupied = PathRule.Index(stage.Arrows);
            var dependents = stage.Arrows.ToDictionary(a => a.Id, a => new List<string>());
            var degrees = new Dictionary<string, int>();
            var depths = stage.Arrows.ToDictionary(a => a.Id, a => 1);
            foreach (var arrow in stage.Arrows)
            {
                var blockers = PathRule.Blockers(arrow, occupied, stage.GridSize);
                result.Blockers[arrow.Id] = blockers; degrees[arrow.Id] = blockers.Count;
                result.EdgeCount += blockers.Count;
                foreach (var blocker in blockers) dependents[blocker].Add(arrow.Id);
            }
            var pending = stage.Arrows.Select(a => a.Id).ToList();
            int forced = 0, total = 0;
            while (pending.Count > 0)
            {
                int choices = pending.Count(id => degrees[id] == 0);
                if (choices == 0) break;
                if (result.Solution.Count == 0) result.InitialExtractableRatio = (float)choices / pending.Count;
                result.ChoiceCounts.Add(choices); total += choices; if (choices == 1) forced++;
                string selected = pending.First(id => degrees[id] == 0);
                result.Solution.Add(selected); pending.Remove(selected);
                result.DependencyDepth = Math.Max(result.DependencyDepth, depths[selected]);
                foreach (var dependent in dependents[selected])
                { degrees[dependent]--; depths[dependent] = Math.Max(depths[dependent], depths[selected] + 1); }
            }
            result.HasCompleteSolution = pending.Count == 0;
            if (!result.HasCompleteSolution) result.DependencyDepth = 0;
            int measured = result.ChoiceCounts.Count;
            result.ForcedStateRatio = measured > 0 ? (float)forced / measured : 0;
            result.AverageChoiceCount = measured > 0 ? (float)total / measured : 0;
            return result;
        }
    }

    public static class ExtractionPath
    {
        public static Vector2 Position(ArrowData arrow, float distance)
        {
            if (distance >= 0) return (Vector2)arrow.Head + (Vector2)PathRule.Directions[arrow.Direction] * distance;
            float trail = Mathf.Clamp(-distance, 0, arrow.Cells.Count - 1);
            int start = Mathf.FloorToInt(trail), end = Math.Min(start + 1, arrow.Cells.Count - 1);
            return Vector2.Lerp(arrow.Cells[start], arrow.Cells[end], trail - start);
        }
        public static List<Vector2> Body(ArrowData arrow, float progress)
        {
            var points = new List<Vector2>(arrow.Cells.Count + 2);
            WriteBody(arrow, progress, points);
            return points;
        }
        public static void WriteBody(ArrowData arrow, float progress, List<Vector2> points)
        {
            points.Clear();
            points.Add(Position(arrow, progress));
            if (arrow.Cells.Count == 1) return;
            float tail = progress - arrow.Cells.Count + 1;
            int vertex = Mathf.CeilToInt(progress) - 1;
            while (vertex > tail) { points.Add(Position(arrow, vertex)); vertex--; }
            Vector2 end = Position(arrow, tail);
            if ((points[points.Count - 1] - end).sqrMagnitude > 0.000001f) points.Add(end);
        }
        public static float ExitProgress(ArrowData a, Vector2Int size)
        {
            float exit = a.Direction == "RIGHT" ? size.x - a.Head.x + 1 : a.Direction == "LEFT" ? a.Head.x :
                a.Direction == "DOWN" ? size.y - a.Head.y + 1 : a.Head.y;
            return exit + a.Cells.Count - 1;
        }
    }
}
