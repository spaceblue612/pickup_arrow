using System.Collections.Generic;
using PickupArrow.Core;
using UnityEngine;
using UnityEngine.UI;

namespace PickupArrow.Runtime
{
    [AddComponentMenu("Pickup Arrow/Arrow Graphic")]
    [RequireComponent(typeof(CanvasRenderer))]
    public sealed class ArrowGraphic : MaskableGraphic
    {
        private ArrowData arrow;
        private readonly List<Vector2> path = new List<Vector2>();
        private Vector2 origin;
        private float cellSize = 1, progress;
        public int GeometryBuildCount { get; private set; }
        public bool IsMoving { get; private set; }

        public void Bind(ArrowData data, Color tint)
        {
            arrow = data;
            if (path.Capacity < data.Cells.Count + 2) path.Capacity = data.Cells.Count + 2;
            progress = 0; IsMoving = false; color = tint; raycastTarget = false;
            SetVerticesDirty();
        }
        public void SetViewport(BoardViewport view)
        {
            origin = view.Origin - view.PlayRect.position; cellSize = view.CellSize;
            SetVerticesDirty();
        }
        public void StartMoving(Color tint) { IsMoving = true; color = tint; }
        public void SetProgress(float cells)
        {
            if (progress == cells) return;
            progress = cells; SetVerticesDirty();
        }
        private Vector2 Local(Vector2 p)
        {
            Vector2 screen = origin + (p - Vector2.one * 0.5f) * cellSize;
            return new Vector2(screen.x, -screen.y);
        }
        private bool Visible(Vector2 a, Vector2 b, float padding)
        {
            Rect area = rectTransform.rect;
            return Mathf.Max(a.x, b.x) >= area.xMin - padding && Mathf.Min(a.x, b.x) <= area.xMax + padding &&
                Mathf.Max(a.y, b.y) >= area.yMin - padding && Mathf.Min(a.y, b.y) <= area.yMax + padding;
        }
        protected override void OnPopulateMesh(VertexHelper mesh)
        {
            mesh.Clear();
            if (arrow == null) return;
            GeometryBuildCount++;
            ExtractionPath.WriteBody(arrow, progress, path);
            float width = Mathf.Clamp(cellSize * 0.10f, 3, 9);
            Color32 tint = color;
            for (int i = 1; i < path.Count; i++)
            {
                Vector2 a = Local(path[i - 1]), b = Local(path[i]);
                if (Visible(a, b, width)) BoardMesh.Line(mesh, a, b, width, tint);
            }
            for (int i = 0; i < path.Count; i++)
            {
                Vector2 point = Local(path[i]);
                if (Visible(point, point, width)) BoardMesh.Disc(mesh, point, width * 0.5f, tint);
            }
            Vector2 head = Local(path[0]);
            Vector2 direction = PathRule.Directions[arrow.Direction]; direction.y = -direction.y;
            Vector2 side = new Vector2(-direction.y, direction.x);
            float wing = cellSize * 0.22f;
            if (Visible(head, head, wing + width))
            {
                BoardMesh.Line(mesh, head, head - direction * wing + side * wing, width, tint);
                BoardMesh.Line(mesh, head, head - direction * wing - side * wing, width, tint);
            }
        }
    }
}
