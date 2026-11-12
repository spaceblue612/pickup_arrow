using UnityEngine;

namespace PickupArrow.Core
{
    public sealed class BoardViewport
    {
        public Rect PlayRect { get; private set; }
        public Vector2Int GridSize { get; private set; }
        public Vector2 ViewSize { get; private set; }
        public Vector2 Origin { get; private set; }
        public float CellSize => baseCell * Zoom;
        public float Zoom { get; private set; } = 1;
        public bool Panning { get; private set; }
        private float baseCell;
        private Vector2 pointerStart, pointerLast;
        private bool pointerActive;
        public void Configure(Vector2Int grid, Vector2 viewport)
        {
            GridSize = grid; ViewSize = viewport;
            PlayRect = new Rect(0, 150, viewport.x, Mathf.Max(1, viewport.y - 240));
            baseCell = Mathf.Max(1, viewport.x / 9);
            Zoom = 1; Origin = PlayRect.center - Vector2.Scale(grid, Vector2.one * CellSize) / 2;
            Clamp(); CancelPointer();
        }
        public Vector2 ToScreen(Vector2 cell) => Origin + (cell - Vector2.one * 0.5f) * CellSize;
        public Vector2Int ToCell(Vector2 screen)
        {
            if (!PlayRect.Contains(screen)) return Vector2Int.zero;
            var local = (screen - Origin) / CellSize;
            var cell = new Vector2Int(Mathf.FloorToInt(local.x) + 1, Mathf.FloorToInt(local.y) + 1);
            return StageValidator.InBounds(cell, GridSize) ? cell : Vector2Int.zero;
        }
        public void Pan(Vector2 delta) { Origin += delta; Clamp(); }
        public void ZoomAt(float zoom, Vector2 focus)
        {
            focus = new Vector2(Mathf.Clamp(focus.x, PlayRect.xMin, PlayRect.xMax), Mathf.Clamp(focus.y, PlayRect.yMin, PlayRect.yMax));
            Vector2 local = (focus - Origin) / CellSize;
            Zoom = Mathf.Clamp(zoom, 0.25f, 2);
            Origin = focus - local * CellSize; Clamp();
        }
        public bool BeginPointer(Vector2 point)
        {
            if (!PlayRect.Contains(point)) return false;
            pointerStart = pointerLast = point; pointerActive = true; Panning = false; return true;
        }
        public void MovePointer(Vector2 point)
        {
            if (!pointerActive) return;
            if (!Panning && Vector2.Distance(point, pointerStart) >= 12)
            { Panning = true; Pan(point - pointerStart); }
            else if (Panning) Pan(point - pointerLast);
            pointerLast = point;
        }
        public bool EndPointer(Vector2 point)
        {
            if (!pointerActive) return false;
            MovePointer(point);
            bool tap = !Panning && ToCell(pointerStart) != Vector2Int.zero && ToCell(pointerStart) == ToCell(point);
            CancelPointer(); return tap;
        }
        public void CancelPointer() { pointerActive = false; Panning = false; }
        private void Clamp()
        {
            Vector2 size = (Vector2)GridSize * CellSize;
            // Allow the first and last cell centers to reach the middle of the play area,
            // even when the board is smaller than the viewport after zooming out.
            Vector2 center = PlayRect.center;
            float halfCell = CellSize / 2;
            Origin = new Vector2(Mathf.Clamp(Origin.x, center.x - size.x + halfCell, center.x - halfCell),
                Mathf.Clamp(Origin.y, center.y - size.y + halfCell, center.y - halfCell));
        }
    }
}
