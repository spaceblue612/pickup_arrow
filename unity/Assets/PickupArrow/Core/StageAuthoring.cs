using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace PickupArrow.Core
{
    public static class StageAuthoring
    {
        public static bool Translate(StageData stage, string id, Vector2Int offset, out StageData edited, out List<string> errors)
        {
            edited = stage.Clone(); errors = new List<string>();
            var original = stage.Arrows.FirstOrDefault(a => a.Id == id);
            var arrow = edited.Arrows.FirstOrDefault(a => a.Id == id);
            if (arrow == null || Math.Abs((long)offset.x) > 999 || Math.Abs((long)offset.y) > 999)
            { errors.Add("Invalid arrow or offset"); edited = stage; return false; }
            Vector2Int applied = Vector2Int.zero;
            while (applied != offset)
            {
                Vector2Int left = offset - applied;
                applied += Math.Abs(left.x) >= Math.Abs(left.y) ? new Vector2Int(Math.Sign(left.x), 0) : new Vector2Int(0, Math.Sign(left.y));
                arrow.Head = original.Head + applied;
                arrow.Cells = original.Cells.Select(c => c + applied).ToList();
                errors = StageValidator.Validate(edited);
                if (errors.Count > 0) { edited = stage; return false; }
            }
            return true;
        }

        public static bool Reshape(StageData stage, string id, IReadOnlyList<Vector2Int> cells, out StageData edited, out List<string> errors)
        {
            edited = stage.Clone(); errors = new List<string>();
            var arrow = edited.Arrows.FirstOrDefault(a => a.Id == id);
            if (arrow == null || cells == null || cells.Count < 2)
            { errors.Add("An arrow requires at least two cells"); edited = stage; return false; }
            Vector2Int direction = cells[0] - cells[1];
            string name = PathRule.Directions.FirstOrDefault(p => p.Value == direction).Key;
            if (name == null) { errors.Add("Invalid head direction"); edited = stage; return false; }
            arrow.Cells = cells.ToList(); arrow.Head = cells[0]; arrow.Direction = name;
            errors = StageValidator.Validate(edited, 2);
            if (errors.Count == 0) return true;
            edited = stage; return false;
        }

        // New arrows have clear head rays and can leave first. Reverse insertion order is a solution.
        public static StageData Generate(string id, Vector2Int grid, int seed, int minLength, int maxLength,
            float fill, IEnumerable<Vector2Int> blocked = null, Func<float, bool> cancelled = null)
        {
            var stage = new StageData { Id = id, GridSize = grid,
                BlockedCells = blocked?.ToList() ?? new List<Vector2Int>() };
            var errors = StageValidator.Validate(stage, 2, true);
            if (errors.Count > 0) throw new ArgumentException(string.Join(", ", errors));
            if (minLength < 2 || maxLength < minLength || maxLength > grid.x * grid.y)
                throw new ArgumentException("Arrow lengths must be 2..board area");
            var random = new System.Random(seed);
            var occupied = new HashSet<Vector2Int>(stage.BlockedCells);
            var arrowOccupancy = new Dictionary<Vector2Int, string>();
            var directions = PathRule.Directions.ToArray();
            int playable = grid.x * grid.y - occupied.Count;
            int target = Mathf.RoundToInt(playable * Mathf.Clamp01(fill));
            int placed = 0, attempts = Math.Min(200000, grid.x * grid.y * 80);
            for (int attempt = 0; attempt < attempts && placed < target; attempt++)
            {
                if (attempt % 64 == 0 && cancelled != null && cancelled((float)attempt / attempts)) throw new OperationCanceledException();
                var head = new Vector2Int(random.Next(1, grid.x + 1), random.Next(1, grid.y + 1));
                if (occupied.Contains(head)) continue;
                var dir = directions[random.Next(directions.Length)];
                // This newly inserted arrow must be removable before the existing arrows.
                bool clear = true;
                for (Vector2Int p = head + dir.Value; StageValidator.InBounds(p, grid); p += dir.Value)
                    if (arrowOccupancy.ContainsKey(p)) { clear = false; break; }
                if (!clear) continue;
                int wanted = random.Next(minLength, maxLength + 1);
                var cells = new List<Vector2Int> { head };
                var own = new HashSet<Vector2Int> { head };
                Vector2Int first = head - dir.Value;
                if (!StageValidator.InBounds(first, grid) || occupied.Contains(first)) continue;
                cells.Add(first); own.Add(first);
                while (cells.Count < wanted)
                {
                    Vector2Int tail = cells[cells.Count - 1];
                    var next = directions.Select(d => tail + d.Value).Where(p => StageValidator.InBounds(p, grid) && !occupied.Contains(p) && !own.Contains(p)).ToList();
                    // The body cannot cross its own extraction ray.
                    next.RemoveAll(p => OnRay(p, head, dir.Value));
                    if (next.Count == 0) break;
                    Vector2Int chosen = next[random.Next(next.Count)]; cells.Add(chosen); own.Add(chosen);
                }
                if (cells.Count < minLength) continue;
                var arrow = new ArrowData { Id = "AUTO-" + (stage.Arrows.Count + 1).ToString("D5"), Head = head, Direction = dir.Key, Cells = cells };
                stage.Arrows.Add(arrow);
                foreach (var p in cells) { occupied.Add(p); arrowOccupancy.Add(p, arrow.Id); }
                placed += cells.Count;
            }
            if (stage.Arrows.Count == 0) throw new InvalidOperationException("Could not place an arrow with the requested constraints");
            stage.Arrows.Reverse();
            return stage;
        }
        private static bool OnRay(Vector2Int cell, Vector2Int head, Vector2Int direction)
        {
            Vector2Int delta = cell - head;
            return direction.x == 0 ? delta.x == 0 && delta.y * direction.y > 0 : delta.y == 0 && delta.x * direction.x > 0;
        }
    }
}
