using UnityEngine;

namespace PickupArrow.Runtime
{
    [CreateAssetMenu(menuName = "Pickup Arrow/UI Kit")]
    public sealed class WindHillUiKit : ScriptableObject
    {
        public static readonly Color Paper = new Color32(249, 242, 220, 255);
        public static readonly Color Ink = new Color32(39, 64, 49, 255);
        public static readonly Color Green = new Color32(71, 103, 69, 255);
        public static readonly Color Pale = new Color32(221, 231, 206, 255);
        public static readonly Color SelectedTab = new Color32(211, 226, 178, 255);
        public Font Font;
        public GameObject TextPrefab;
        public GameObject PanelPrefab;
        public GameObject ButtonPrefab;
        public GameObject ArtworkPrefab;
        public GameObject StoryCardPrefab;
        public GameObject CollectibleCardPrefab;
        public Sprite HillBackground;
        public Sprite OfficeBackground;
        public Sprite PanelSprite;
        public Sprite ButtonSprite;
        public Sprite PortraitSprite;
        public Sprite TitlePlaqueSprite;
        public GameObject TitlePlaquePrefab;
        public bool HasSkin => PanelSprite != null && ButtonSprite != null;

        public static GameObject Create(GameObject prefab, Transform parent, string name)
        {
            GameObject instance;
#if UNITY_EDITOR
            if (!Application.isPlaying)
                instance = (GameObject)UnityEditor.PrefabUtility.InstantiatePrefab(prefab, parent);
            else
#endif
                instance = Instantiate(prefab, parent, false);
            instance.name = name;
            return instance;
        }

        public static void RecordOverrides(GameObject root)
        {
#if UNITY_EDITOR
            if (Application.isPlaying) return;
            foreach (var child in root.GetComponentsInChildren<Transform>(true))
            {
                if (!UnityEditor.PrefabUtility.IsPartOfPrefabInstance(child.gameObject)) continue;
                UnityEditor.PrefabUtility.RecordPrefabInstancePropertyModifications(child.gameObject);
                foreach (var component in child.GetComponents<Component>())
                    if (component != null) UnityEditor.PrefabUtility.RecordPrefabInstancePropertyModifications(component);
            }
#endif
        }
    }
}
