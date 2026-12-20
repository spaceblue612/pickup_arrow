using System;
using UnityEngine;
using UnityEngine.UI;

namespace PickupArrow.Runtime
{
    [Serializable]
    public sealed class CollectionPreviewEntry
    {
        public string Title;
        [TextArea] public string Description;
        public string Status;
        public Sprite Illustration;
    }

    public sealed class WindHillCollectionCard : MonoBehaviour
    {
        [SerializeField] private Text title, description, status;
        [SerializeField] private UiArtworkSlot illustration;
        public string Title => title.text;
        public void Configure(Text heading, Text body, Text state, UiArtworkSlot art)
        { title = heading; description = body; status = state; illustration = art; }

        public void Bind(CollectionPreviewEntry entry)
        {
            title.text = entry.Title ?? "";
            description.text = entry.Description ?? "";
            description.gameObject.SetActive(description.text.Length > 0);
            status.text = entry.Status ?? "";
            illustration.SetSprite(entry.Illustration);
        }
    }
}
