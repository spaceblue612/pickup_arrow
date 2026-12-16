using UnityEngine;

namespace PickupArrow.Runtime
{
    [CreateAssetMenu(menuName = "Pickup Arrow/Theme")]
    public sealed class WindTheme : ScriptableObject
    {
        public string displayName;
        public int order;
        public bool developmentOnly;
        public Texture2D headerBar;
        public Rect headerRegion = new Rect(0,0,1,1);
        public Texture2D tabBar;
        [Tooltip("Normalized texture region, measured from the bottom left")]
        public Rect region = new Rect(0,0,1,1);
        public Color textColor = new Color32(39,58,65,255);
        public Color selectionColor = new Color32(162,74,43,255);
        public Vector3 labelOffsets = new Vector3(98,98,79);

        public bool Usable => tabBar && !string.IsNullOrWhiteSpace(displayName)
            && region.width>0 && region.height>0 && region.x>=0 && region.y>=0
            && region.xMax<=1 && region.yMax<=1;
    }
}
