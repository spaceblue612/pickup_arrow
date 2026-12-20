using System.IO;
using PickupArrow.Runtime;
using UnityEditor;
using UnityEngine;
using UnityEngine.UI;

namespace PickupArrow.Editor
{
    public static class WindHillUiKitSetup
    {
        private const string Root = "Assets/PickupArrow/UI";
        private static readonly Color Paper = WindHillUiKit.Paper;
        private static readonly Color Ink = WindHillUiKit.Ink;
        private static readonly Color Pale = WindHillUiKit.Pale;

        public static WindHillUiKit Ensure()
        {
            const string assetPath = Root + "/Resources/WindHill/UI/UiKit.asset";
            var kit = AssetDatabase.LoadAssetAtPath<WindHillUiKit>(assetPath);
            if (kit != null && kit.TextPrefab != null && kit.PanelPrefab != null && kit.ButtonPrefab != null &&
                kit.ArtworkPrefab != null && kit.StoryCardPrefab != null && kit.CollectibleCardPrefab != null) return kit;
            Directory.CreateDirectory(Root + "/Prefabs");
            Directory.CreateDirectory(Root + "/Resources/WindHill/UI");
            AssetDatabase.Refresh();
            if (kit == null)
            {
                kit = ScriptableObject.CreateInstance<WindHillUiKit>();
                AssetDatabase.CreateAsset(kit, assetPath);
            }
            kit.Font = Resources.Load<Font>("WindHill/KoreanUI");
            kit.TextPrefab = SaveIfMissing("Text", () => CreateText(kit));
            kit.PanelPrefab = SaveIfMissing("Panel", () => CreatePanel(kit, false));
            kit.ButtonPrefab = SaveIfMissing("Button", () => CreatePanel(kit, true));
            kit.ArtworkPrefab = SaveIfMissing("ArtworkSlot", () => CreateArtwork(kit));
            kit.StoryCardPrefab = SaveIfMissing("StoryCard", () => CreateCard(kit, false));
            kit.CollectibleCardPrefab = SaveIfMissing("CollectibleCard", () => CreateCard(kit, true));
            EditorUtility.SetDirty(kit);
            AssetDatabase.SaveAssets();
            return kit;
        }

        private static GameObject SaveIfMissing(string name, System.Func<GameObject> create)
        {
            string path = Root + "/Prefabs/" + name + ".prefab";
            var existing = AssetDatabase.LoadAssetAtPath<GameObject>(path);
            if (existing != null) return existing;
            var root = create(); root.name = name;
            WindHillUiKit.RecordOverrides(root);
            var prefab = PrefabUtility.SaveAsPrefabAsset(root, path);
            Object.DestroyImmediate(root);
            return prefab;
        }

        private static GameObject Rect(string name, Transform parent = null)
        {
            var root = new GameObject(name, typeof(RectTransform)); root.layer = 5;
            root.transform.SetParent(parent, false);
            var rect = (RectTransform)root.transform;
            rect.anchorMin = Vector2.zero; rect.anchorMax = Vector2.one;
            rect.offsetMin = rect.offsetMax = Vector2.zero;
            return root;
        }

        private static GameObject CreateText(WindHillUiKit kit)
        {
            var root = Rect("Text");
            var text = root.AddComponent<Text>();
            text.font = kit.Font; text.text = "텍스트"; text.fontSize = 24; text.color = Ink;
            text.alignment = TextAnchor.MiddleCenter; text.raycastTarget = false;
            text.horizontalOverflow = HorizontalWrapMode.Wrap;
            return root;
        }

        private static Image Surface(GameObject root, Color color)
        {
            var image = root.AddComponent<Image>(); image.color = color;
            image.type = Image.Type.Sliced; image.raycastTarget = false;
            return image;
        }

        private static GameObject CreatePanel(WindHillUiKit kit, bool button)
        {
            var root = Rect(button ? "Button" : "Panel");
            var image = Surface(root, Paper);
            if (button)
            {
                image.raycastTarget = true;
                root.AddComponent<Button>().targetGraphic = image;
                var size = root.AddComponent<LayoutElement>(); size.minHeight = 56;
            }
            var label = WindHillUiKit.Create(kit.TextPrefab, root.transform, "Text");
            var rect = (RectTransform)label.transform;
            rect.anchorMin = new Vector2(.04f, .04f); rect.anchorMax = new Vector2(.96f, .96f);
            return root;
        }

        private static GameObject CreateArtwork(WindHillUiKit kit)
        {
            var root = Rect("Artwork Slot");
            Surface(root, Pale); root.AddComponent<RectMask2D>();
            var image = Rect("Artwork", root.transform).AddComponent<Image>();
            image.raycastTarget = false;
            var aspect = image.gameObject.AddComponent<AspectRatioFitter>();
            var label = WindHillUiKit.Create(kit.TextPrefab, root.transform, "Placeholder").GetComponent<Text>();
            label.text = "그림 영역";
            root.AddComponent<UiArtworkSlot>().Configure(image, label, aspect, UiArtworkSlot.Sizing.Cover);
            return root;
        }

        private static Text CardText(WindHillUiKit kit, Transform parent, string name, int fontSize)
        {
            var text = WindHillUiKit.Create(kit.TextPrefab, parent, name).GetComponent<Text>();
            text.fontSize = fontSize; text.alignment = TextAnchor.MiddleLeft;
            text.verticalOverflow = VerticalWrapMode.Overflow;
            return text;
        }

        private static GameObject CreateCard(WindHillUiKit kit, bool collectible)
        {
            var root = Rect("Card");
            var surface = Rect("Surface", root.transform); Surface(surface, Pale);
            surface.AddComponent<LayoutElement>().ignoreLayout = true;
            var minimum = root.AddComponent<LayoutElement>(); minimum.minHeight = collectible ? 240 : 148;
            HorizontalOrVerticalLayoutGroup layout = collectible ? (HorizontalOrVerticalLayoutGroup)root.AddComponent<VerticalLayoutGroup>() : root.AddComponent<HorizontalLayoutGroup>();
            layout.padding = new RectOffset(18, 18, 14, 14); layout.spacing = 12;
            layout.childControlWidth = layout.childControlHeight = true;
            layout.childForceExpandWidth = collectible; layout.childForceExpandHeight = false;
            layout.childAlignment = TextAnchor.MiddleCenter;
            var art = WindHillUiKit.Create(kit.ArtworkPrefab, root.transform, "Illustration").GetComponent<UiArtworkSlot>();
            art.Placeholder.text = collectible ? "수집품" : "이야기";
            var artSize = art.gameObject.AddComponent<LayoutElement>();
            artSize.minWidth = artSize.preferredWidth = 92;
            artSize.minHeight = artSize.preferredHeight = 92;
            Transform textRoot = root.transform;
            if (!collectible)
            {
                var textColumn = Rect("Content", root.transform);
                textColumn.AddComponent<LayoutElement>().flexibleWidth = 1;
                var column = textColumn.AddComponent<VerticalLayoutGroup>();
                column.spacing = 5; column.childControlWidth = column.childControlHeight = true;
                column.childForceExpandWidth = true; column.childForceExpandHeight = false;
                textRoot = textColumn.transform;
            }
            var title = CardText(kit, textRoot, "Title", 24); title.text = "제목";
            var description = CardText(kit, textRoot, "Description", 20); description.text = "설명";
            var status = CardText(kit, textRoot, "Status", 18); status.text = "준비 중";
            if (collectible) title.alignment = description.alignment = status.alignment = TextAnchor.MiddleCenter;
            root.AddComponent<WindHillCollectionCard>().Configure(title, description, status, art);
            return root;
        }
    }
}
