using PickupArrow.Core;
using UnityEngine;
using UnityEngine.UI;

namespace PickupArrow.Runtime
{
    [RequireComponent(typeof(CanvasRenderer))]
    public sealed class ArrowGuideGraphic : MaskableGraphic
    {
        private BoardViewport view;
        private ArrowData arrow;
        public void Configure(ArrowData selected, BoardViewport viewport)
        {
            arrow = selected; view = viewport; raycastTarget = false;
            color = new Color32(255, 209, 102, 230); SetVerticesDirty();
        }
        protected override void OnPopulateMesh(VertexHelper mesh)
        {
            mesh.Clear();
            if (arrow == null || view == null) return;
            Vector2 head = view.ToScreen(arrow.Head) - view.PlayRect.position;
            Vector2 direction = PathRule.Directions[arrow.Direction];
            Vector2 size = view.PlayRect.size;
            bool horizontal = direction.x != 0;
            float cross = horizontal ? head.y : head.x, crossLimit = horizontal ? size.y : size.x;
            if (cross < 0 || cross > crossLimit) return;
            float position = horizontal ? head.x : head.y;
            float limit = horizontal ? size.x : size.y;
            float sign = horizontal ? direction.x : direction.y;
            float near = sign > 0 ? -position : position - limit;
            float far = sign > 0 ? limit - position : position;
            float start = Mathf.Max(0, near);
            if (far <= start) return;
            float dash = Mathf.Clamp(view.CellSize * 0.22f, 8, 20);
            for (float distance = start; distance < far; distance += dash * 1.7f)
            {
                Vector2 a = head + direction * distance;
                Vector2 b = head + direction * Mathf.Min(distance + dash, far);
                BoardMesh.Line(mesh, new Vector2(a.x, -a.y), new Vector2(b.x, -b.y), 3, color);
            }
            Vector2 tip = head + direction * far;
            Vector2 localTip = new Vector2(tip.x, -tip.y);
            Vector2 localDirection = new Vector2(direction.x, -direction.y);
            Vector2 side = new Vector2(-localDirection.y, localDirection.x);
            float wing = Mathf.Min(10, (far - start) * 0.4f);
            BoardMesh.Line(mesh, localTip, localTip - localDirection * wing + side * wing, 3, color);
            BoardMesh.Line(mesh, localTip, localTip - localDirection * wing - side * wing, 3, color);
        }
    }
}
