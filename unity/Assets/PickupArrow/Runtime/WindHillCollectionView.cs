using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

namespace PickupArrow.Runtime
{
    public sealed class WindHillCollectionView : MonoBehaviour
    {
        [SerializeField] private WindHillUiKit kit;
        [SerializeField] private RectTransform storyList, itemGrid;
        [SerializeField] private List<CollectionPreviewEntry> stories = new List<CollectionPreviewEntry>();
        [SerializeField] private List<CollectionPreviewEntry> items = new List<CollectionPreviewEntry>();
        private bool dirty;
        public RectTransform StoryList => storyList;
        public RectTransform ItemGrid => itemGrid;

        public void Configure(WindHillUiKit library, RectTransform storyRoot, RectTransform itemRoot)
        { kit = library; storyList = storyRoot; itemGrid = itemRoot; }

        public void SetEntries(IEnumerable<CollectionPreviewEntry> storyEntries, IEnumerable<CollectionPreviewEntry> itemEntries)
        {
            stories = new List<CollectionPreviewEntry>(storyEntries);
            items = new List<CollectionPreviewEntry>(itemEntries);
            Rebuild();
        }

        private void OnValidate() => dirty = true;
        private void LateUpdate() { if (dirty) { dirty = false; Rebuild(); } }

        [ContextMenu("Rebuild Collection Preview")]
        public void Rebuild()
        {
            if (kit == null || storyList == null || itemGrid == null) return;
            Populate(storyList, kit.StoryCardPrefab, stories, "Story");
            Populate(itemGrid, kit.CollectibleCardPrefab, items, "Collectible");
            itemGrid.GetComponent<ResponsiveCollectionGrid>().Refresh();
            LayoutRebuilder.MarkLayoutForRebuild((RectTransform)storyList.parent);
        }

        private static void Populate(Transform root, GameObject prefab, List<CollectionPreviewEntry> entries, string prefix)
        {
            for (int i = root.childCount - 1; i >= 0; i--)
            {
                var child = root.GetChild(i).gameObject;
                child.SetActive(false);
                if (Application.isPlaying) Destroy(child); else DestroyImmediate(child);
            }
            for (int i = 0; i < entries.Count; i++)
            {
                if (entries[i] == null) continue;
                var card = WindHillUiKit.Create(prefab, root, prefix + " " + (i + 1));
                card.GetComponent<WindHillCollectionCard>().Bind(entries[i]);
                WindHillUiKit.RecordOverrides(card);
            }
        }
    }
}
