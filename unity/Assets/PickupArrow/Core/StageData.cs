using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using UnityEngine;

namespace PickupArrow.Core
{
    [Serializable]
    public sealed class ArrowData
    {
        public string Id;
        public Vector2Int Head;
        public string Direction;
        public List<Vector2Int> Cells = new List<Vector2Int>();
        public ArrowData Clone() => new ArrowData { Id = Id, Head = Head, Direction = Direction, Cells = new List<Vector2Int>(Cells) };
    }

    [Serializable]
    public sealed class StageData
    {
        public string Id;
        public Vector2Int GridSize;
        public List<Vector2Int> BlockedCells = new List<Vector2Int>();
        public List<ArrowData> Arrows = new List<ArrowData>();
        public StageData Clone() => new StageData { Id = Id, GridSize = GridSize,
            BlockedCells = new List<Vector2Int>(BlockedCells), Arrows = Arrows.Select(a => a.Clone()).ToList() };
    }

    public static class StageValidator
    {
        public static bool InBounds(Vector2Int p, Vector2Int size) => p.x >= 1 && p.y >= 1 && p.x <= size.x && p.y <= size.y;

        public static List<string> Validate(StageData stage, int minimumLength = 1, bool allowEmpty = false)
        {
            var errors = new List<string>();
            if (stage == null) { errors.Add("Stage is required"); return errors; }
            if (string.IsNullOrWhiteSpace(stage.Id)) errors.Add("Stage ID is required");
            var size = stage.GridSize;
            if (size.x <= 0 || size.y <= 0 || size.x > 999 || size.y > 999 || (long)size.x * size.y > 10000)
            { errors.Add("Grid must have positive sides <= 999 and at most 10000 cells"); return errors; }
            var blocked = new HashSet<Vector2Int>();
            foreach (var cell in stage.BlockedCells)
            {
                if (!InBounds(cell, size)) errors.Add("Blocked cell is outside the grid");
                if (!blocked.Add(cell)) errors.Add("Duplicate blocked cell");
            }
            if (blocked.Count >= size.x * size.y) errors.Add("At least one playable cell is required");
            if (!allowEmpty && stage.Arrows.Count == 0) errors.Add("At least one arrow is required");
            var ids = new HashSet<string>();
            var occupied = new HashSet<Vector2Int>();
            foreach (var arrow in stage.Arrows)
            {
                if (arrow == null) { errors.Add("Arrow is required"); continue; }
                if (string.IsNullOrWhiteSpace(arrow.Id) || !ids.Add(arrow.Id)) errors.Add("Invalid or duplicate arrow ID");
                if (arrow.Cells.Count < minimumLength || arrow.Cells.Count > size.x * size.y - blocked.Count)
                    errors.Add("Invalid arrow length: " + arrow.Id);
                if (arrow.Cells.Count == 0) continue;
                if (arrow.Head != arrow.Cells[0]) errors.Add("Head must be the first body cell: " + arrow.Id);
                for (int i = 0; i < arrow.Cells.Count; i++)
                {
                    var cell = arrow.Cells[i];
                    if (!InBounds(cell, size)) errors.Add("Arrow is outside the grid: " + arrow.Id);
                    if (blocked.Contains(cell)) errors.Add("Arrow occupies a blocked cell: " + arrow.Id);
                    if (!occupied.Add(cell)) errors.Add("Arrow bodies overlap: " + arrow.Id);
                    if (i > 0 && Manhattan(cell - arrow.Cells[i - 1]) != 1) errors.Add("Body must be cardinally connected: " + arrow.Id);
                }
                if (!PathRule.Directions.TryGetValue(arrow.Direction ?? "", out var direction)) errors.Add("Invalid direction: " + arrow.Id);
                else if (arrow.Cells.Count > 1 && arrow.Cells[1] != arrow.Head - direction) errors.Add("Arrow bends at head: " + arrow.Id);
            }
            return errors;
        }
        private static int Manhattan(Vector2Int p) => Math.Abs(p.x) + Math.Abs(p.y);
    }

    // The existing schema uses 1-based [x,y] pairs, with y increasing downwards.
    public static class StageCodec
    {
        public const int MaxBundleBytes = 32 * 1024 * 1024;
        public static List<StageData> DecodeBundle(string json, bool allowEmptyStages = false)
        {
            if (json == null || System.Text.Encoding.UTF8.GetByteCount(json) > MaxBundleBytes) throw new FormatException("Stage bundle exceeds 32MB");
            var root = Object(Json.Parse(json));
            if (Integer(Required(root, "schema_version")) != 1) throw new FormatException("Unsupported schema_version");
            var rawStages = Array(Required(root, "stages"));
            if (rawStages.Count < 1 || rawStages.Count > 500) throw new FormatException("Expected 1..500 stages");
            var stages = new List<StageData>();
            var ids = new HashSet<string>();
            foreach (var raw in rawStages)
            {
                var stage = DecodeStage(raw);
                var errors = StageValidator.Validate(stage, 1, allowEmptyStages);
                if (errors.Count > 0) throw new FormatException(stage.Id + ": " + string.Join(", ", errors));
                if (!ids.Add(stage.Id)) throw new FormatException("Duplicate stage: " + stage.Id);
                stages.Add(stage);
            }
            return stages;
        }

        public static StageData DecodeStage(object value)
        {
            var obj = Object(value);
            var stage = new StageData { Id = Text(Required(obj, "id")), GridSize = Cell(Required(obj, "grid_size")) };
            if (obj.TryGetValue("blocked_cells", out var blocked)) stage.BlockedCells = Array(blocked).Select(Cell).ToList();
            foreach (var item in Array(Required(obj, "arrows")))
            {
                var a = Object(item);
                stage.Arrows.Add(new ArrowData { Id = Text(Required(a, "id")), Head = Cell(Required(a, "head_cell")),
                    Direction = Text(Required(a, "direction")), Cells = Array(Required(a, "cells")).Select(Cell).ToList() });
            }
            return stage;
        }

        public static Dictionary<string, object> EncodeStage(StageData s) => new Dictionary<string, object> {
            ["id"] = s.Id, ["grid_size"] = Pair(s.GridSize), ["blocked_cells"] = s.BlockedCells.Select(Pair).ToArray(),
            ["arrows"] = s.Arrows.Select(a => new Dictionary<string, object> {
                ["id"] = a.Id, ["head_cell"] = Pair(a.Head), ["direction"] = a.Direction, ["cells"] = a.Cells.Select(Pair).ToArray()
            }).ToArray()
        };
        public static string EncodeBundle(IEnumerable<StageData> stages) => Json.Stringify(new Dictionary<string, object> {
            ["schema_version"] = 1, ["stages"] = stages.Select(EncodeStage).ToArray() });
        public static int[] Pair(Vector2Int p) => new[] { p.x, p.y };
        public static Dictionary<string, object> Object(object value) => value as Dictionary<string, object> ?? throw new FormatException("Expected an object");
        public static List<object> Array(object value) => value as List<object> ?? throw new FormatException("Expected an array");
        public static object Required(Dictionary<string, object> obj, string key) => obj.TryGetValue(key, out var value) ? value : throw new FormatException("Missing " + key);
        public static string Text(object value) => value as string ?? throw new FormatException("Expected text");
        public static int Integer(object value)
        {
            if (!(value is double n) || double.IsNaN(n) || double.IsInfinity(n) || n != Math.Truncate(n) || n < int.MinValue || n > int.MaxValue)
                throw new FormatException("Expected a 32-bit integer");
            return (int)n;
        }
        public static Vector2Int Cell(object value)
        {
            var pair = Array(value);
            if (pair.Count != 2) throw new FormatException("Expected [x,y]");
            return new Vector2Int(Integer(pair[0]), Integer(pair[1]));
        }
    }
}
