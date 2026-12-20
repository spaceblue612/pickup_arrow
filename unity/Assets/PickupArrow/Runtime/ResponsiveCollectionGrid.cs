using UnityEngine;
using UnityEngine.UI;

namespace PickupArrow.Runtime
{
    [AddComponentMenu("Pickup Arrow/Responsive Collection Grid")]
    public sealed class ResponsiveCollectionGrid : GridLayoutGroup
    {
        [SerializeField, Min(1)] private float minimumCellWidth = 160;
        [SerializeField, Min(1)] private float cellHeight = 240;
        [SerializeField, Min(1)] private int maximumColumns = 3;
        public override void CalculateLayoutInputHorizontal()
        {
            UpdateSizing();
            base.CalculateLayoutInputHorizontal();
            // A previous wide layout must not impose its full width as the next layout's minimum.
            SetLayoutInputForAxis(0, LayoutUtility.DefaultMaxSize, minimumCellWidth + padding.horizontal, 1, 0);
        }
        public override void CalculateLayoutInputVertical() { UpdateSizing(); base.CalculateLayoutInputVertical(); }
        public override void SetLayoutHorizontal() { UpdateSizing(); base.SetLayoutHorizontal(); }
        public void Refresh() { UpdateSizing(); SetDirty(); }
        private void UpdateSizing()
        {
            float width = rectTransform.rect.width - padding.horizontal;
            if (width <= 0) return;
            int columns = Mathf.Clamp(Mathf.FloorToInt((width + spacing.x) / (minimumCellWidth + spacing.x)), 1, maximumColumns);
            m_Constraint = Constraint.FixedColumnCount;
            m_ConstraintCount = columns;
            m_CellSize = new Vector2(Mathf.Max(1, (width - spacing.x * (columns - 1)) / columns), cellHeight);
        }
    }
}
