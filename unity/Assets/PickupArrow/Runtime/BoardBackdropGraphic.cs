using System.Collections.Generic;
using PickupArrow.Core;
using UnityEngine;
using UnityEngine.UI;

namespace PickupArrow.Runtime
{
    [RequireComponent(typeof(CanvasRenderer))]
    public sealed class BoardBackdropGraphic : MaskableGraphic
    {
        private static readonly Color32 Blocked = new Color32(24, 32, 51, 255);
        private BoardViewport view;
        private IReadOnlyList<Vector2Int> blockedCells;
        public int GeometryBuildCount { get; private set; }
        public void Configure(BoardViewport viewport, IReadOnlyList<Vector2Int> blocked)
        {
            view = viewport; blockedCells = blocked; raycastTarget = false;
            SetVerticesDirty();
        }
        protected override void OnPopulateMesh(VertexHelper mesh)
        {
            mesh.Clear(); if (view == null) return;
            GeometryBuildCount++;
            float cell = view.CellSize;
            Vector2 origin = view.Origin - view.PlayRect.position;
            if (blockedCells == null) return;
            foreach (Vector2Int blocked in blockedCells)
            {
                Vector2 p = origin + ((Vector2)blocked - Vector2.one) * cell;
                BoardMesh.Rect(mesh, new Vector2(p.x, -p.y), Vector2.one * cell, Blocked);
            }
        }
    }
}
