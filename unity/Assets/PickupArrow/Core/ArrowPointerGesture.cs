using UnityEngine;

namespace PickupArrow.Core
{
    // Shares release/hold behavior between mouse and touch without changing board rules.
    public sealed class ArrowPointerGesture
    {
        public const float HoldSeconds = 1;
        private readonly BoardViewport view;
        private ArrowData candidate;
        private float startedAt;
        private bool active;
        public ArrowData PreviewArrow { get; private set; }
        public ArrowPointerGesture(BoardViewport viewport) { view = viewport; }
        public bool Begin(Vector2 point, ArrowData arrow, float now)
        {
            Cancel();
            active = view.BeginPointer(point);
            if (active) { candidate = arrow; startedAt = now; }
            return active;
        }
        public void Tick(float now)
        {
            if (active && candidate != null && PreviewArrow == null && !view.Panning && now - startedAt >= HoldSeconds)
                PreviewArrow = candidate;
        }
        public void Move(Vector2 point, float now)
        {
            Tick(now); view.MovePointer(point);
        }
        public bool End(Vector2 point, float now)
        {
            Tick(now);
            bool tap = view.EndPointer(point) && PreviewArrow == null;
            Cancel(); return tap;
        }
        public void Cancel()
        {
            active = false; candidate = null; PreviewArrow = null; view.CancelPointer();
        }
    }
}
