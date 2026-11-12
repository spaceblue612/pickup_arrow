using UnityEngine;
using UnityEngine.UI;

namespace PickupArrow.Runtime
{
    internal static class BoardMesh
    {
        public static void Quad(VertexHelper mesh, Vector2 a, Vector2 b, Vector2 c, Vector2 d, Color32 color)
        {
            int start = mesh.currentVertCount;
            mesh.AddVert(a, color, Vector2.zero); mesh.AddVert(b, color, Vector2.zero);
            mesh.AddVert(c, color, Vector2.zero); mesh.AddVert(d, color, Vector2.zero);
            mesh.AddTriangle(start, start + 1, start + 2); mesh.AddTriangle(start, start + 2, start + 3);
        }
        public static void Rect(VertexHelper mesh, Vector2 topLeft, Vector2 size, Color32 color)
        {
            Quad(mesh, topLeft, topLeft + Vector2.right * size.x,
                topLeft + new Vector2(size.x, -size.y), topLeft + Vector2.down * size.y, color);
        }
        public static void Line(VertexHelper mesh, Vector2 a, Vector2 b, float width, Color32 color)
        {
            Vector2 delta = b - a;
            if (delta.sqrMagnitude < 0.000001f) return;
            Vector2 side = new Vector2(-delta.y, delta.x).normalized * width * 0.5f;
            Quad(mesh, a + side, b + side, b - side, a - side, color);
        }
        public static void Disc(VertexHelper mesh, Vector2 center, float radius, Color32 color)
        {
            const int sides = 12;
            int start = mesh.currentVertCount;
            mesh.AddVert(center, color, Vector2.zero);
            for (int i = 0; i < sides; i++)
            {
                float angle = i * (2 * Mathf.PI / sides);
                mesh.AddVert(center + new Vector2(Mathf.Cos(angle), Mathf.Sin(angle)) * radius, color, Vector2.zero);
            }
            for (int i = 0; i < sides; i++) mesh.AddTriangle(start, start + 1 + i, start + 1 + (i + 1) % sides);
        }
    }
}
