using PickupArrow.Runtime;
using UnityEditor;
using UnityEngine;
using UnityEngine.UI;

namespace PickupArrow.Editor
{
    public static class WindHillSkinSetup
    {
        private const string Root = "Assets/PickupArrow/Art/UI/Storybook-v1/";

        public static void Apply(WindHillUiKit kit)
        {
            kit.HillBackground = Import("hill-background.png", Vector4.zero);
            kit.OfficeBackground = Import("office-background.png", Vector4.zero);
            kit.PanelSprite = Import("paper-panel.png", new Vector4(220, 220, 220, 220));
            kit.ButtonSprite = Import("primary-button.png", new Vector4(330, 180, 330, 180));
            kit.PortraitSprite = Import("baker-portrait.png", Vector4.zero);
            kit.TitlePlaqueSprite = Import("wood-title-plaque-v1.png", Vector4.zero);
            if (!kit.HasSkin) return;
            foreach (var prefab in new[] { kit.PanelPrefab, kit.ButtonPrefab, kit.StoryCardPrefab, kit.CollectibleCardPrefab })
            {
                string path = AssetDatabase.GetAssetPath(prefab);
                var contents = PrefabUtility.LoadPrefabContents(path);
                var image = contents.GetComponent<Image>();
                if (prefab == kit.StoryCardPrefab || prefab == kit.CollectibleCardPrefab)
                {
                    var surface = contents.transform.Find("Surface");
                    if (surface == null)
                    {
                        var child = new GameObject("Surface", typeof(RectTransform), typeof(Image), typeof(LayoutElement));
                        child.transform.SetParent(contents.transform, false); child.transform.SetAsFirstSibling();
                        var rect = (RectTransform)child.transform;
                        rect.anchorMin = Vector2.zero; rect.anchorMax = Vector2.one;
                        rect.offsetMin = rect.offsetMax = Vector2.zero;
                        child.GetComponent<LayoutElement>().ignoreLayout = true;
                        if (image != null) { EditorUtility.CopySerialized(image, child.GetComponent<Image>()); Object.DestroyImmediate(image); }
                        surface = child.transform;
                    }
                    image = surface.GetComponent<Image>();
                }
                image.sprite = prefab == kit.ButtonPrefab ? kit.ButtonSprite : kit.PanelSprite;
                image.type = Image.Type.Sliced; image.color = Color.white;
                image.pixelsPerUnitMultiplier = prefab == kit.ButtonPrefab ? 6 : 5;
                PrefabUtility.SaveAsPrefabAsset(contents, path);
                PrefabUtility.UnloadPrefabContents(contents);
            }
            EditorUtility.SetDirty(kit);
            if (kit.TitlePlaqueSprite != null) ApplyTitlePlaque(kit);
            AssetDatabase.SaveAssets();
        }

        private static void ApplyTitlePlaque(WindHillUiKit kit)
        {
            const string path = "Assets/PickupArrow/UI/Prefabs/TitlePlaque.prefab";
            var existing = AssetDatabase.LoadAssetAtPath<GameObject>(path);
            var root = existing != null ? PrefabUtility.LoadPrefabContents(path) : new GameObject("TitlePlaque", typeof(RectTransform));
            if (existing == null)
            {
                ((RectTransform)root.transform).sizeDelta = new Vector2(600, 170);
                var artwork = new GameObject("Artwork", typeof(RectTransform), typeof(Image), typeof(AspectRatioFitter));
                artwork.transform.SetParent(root.transform, false);
                var fitter = artwork.GetComponent<AspectRatioFitter>(); fitter.aspectMode = AspectRatioFitter.AspectMode.FitInParent;
                var label = WindHillUiKit.Create(kit.TextPrefab, artwork.transform, "Text");
                var rect = (RectTransform)label.transform;
                rect.anchorMin = new Vector2(.16f, .15f); rect.anchorMax = new Vector2(.84f, .83f);
                rect.offsetMin = rect.offsetMax = Vector2.zero;
                label.GetComponent<Text>().fontStyle = FontStyle.Bold;
            }
            var image = root.GetComponentInChildren<Image>(true);
            image.sprite = kit.TitlePlaqueSprite; image.color = Color.white;
            image.type = Image.Type.Simple; image.raycastTarget = false;
            image.GetComponent<AspectRatioFitter>().aspectRatio = kit.TitlePlaqueSprite.rect.width / kit.TitlePlaqueSprite.rect.height;
            WindHillUiKit.RecordOverrides(root);
            kit.TitlePlaquePrefab = PrefabUtility.SaveAsPrefabAsset(root, path);
            if (existing != null) PrefabUtility.UnloadPrefabContents(root); else Object.DestroyImmediate(root);
            EditorUtility.SetDirty(kit);
        }

        private static Sprite Import(string filename, Vector4 border)
        {
            string path = Root + filename;
            var importer = AssetImporter.GetAtPath(path) as TextureImporter;
            if (importer == null) return null;
            importer.textureType = TextureImporterType.Sprite;
            importer.spriteImportMode = SpriteImportMode.Single;
            importer.spriteBorder = border;
            importer.spritePixelsPerUnit = 100;
            importer.alphaIsTransparency = true;
            importer.mipmapEnabled = false;
            importer.npotScale = TextureImporterNPOTScale.None;
            importer.maxTextureSize = 4096;
            importer.SaveAndReimport();
            return AssetDatabase.LoadAssetAtPath<Sprite>(path);
        }
    }
}
