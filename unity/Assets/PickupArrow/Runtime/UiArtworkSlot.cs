using UnityEngine;
using UnityEngine.UI;

namespace PickupArrow.Runtime
{
    [ExecuteAlways, DisallowMultipleComponent]
    public sealed class UiArtworkSlot : MonoBehaviour
    {
        public enum Sizing { Cover, Contain }
        [SerializeField] private Image artwork;
        [SerializeField] private Text placeholder;
        [SerializeField] private AspectRatioFitter aspect;
        [SerializeField] private Sizing sizing;
        public Image Artwork => artwork;
        public Text Placeholder => placeholder;

        public void Configure(Image image, Text label, AspectRatioFitter fitter, Sizing mode)
        { artwork = image; placeholder = label; aspect = fitter; sizing = mode; Refresh(); }

        public void SetSprite(Sprite sprite) { artwork.sprite = sprite; Refresh(); }
        public void SetSizing(Sizing mode) { sizing = mode; Refresh(); }
        private void OnEnable() => Refresh();
        private void LateUpdate() => Refresh();
        public void Refresh()
        {
            if (artwork == null || placeholder == null || aspect == null) return;
            bool hasArt = artwork.sprite != null;
            var backing = GetComponent<Image>();
            if (backing != null && backing.enabled == hasArt) backing.enabled = !hasArt;
            if (artwork.enabled != hasArt) artwork.enabled = hasArt;
            if (placeholder.gameObject.activeSelf == hasArt) placeholder.gameObject.SetActive(!hasArt);
            aspect.aspectMode = sizing == Sizing.Cover ? AspectRatioFitter.AspectMode.EnvelopeParent : AspectRatioFitter.AspectMode.FitInParent;
            if (hasArt) aspect.aspectRatio = artwork.sprite.rect.width / Mathf.Max(1, artwork.sprite.rect.height);
        }
    }
}
