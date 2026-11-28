using System.Collections.Generic;
using PickupArrow.Core;
using UnityEngine;
using UnityEngine.UI;

namespace PickupArrow.Runtime
{
    [DisallowMultipleComponent]
    [AddComponentMenu("Pickup Arrow/Arrow Board Renderer")]
    public sealed class ArrowBoardRenderer : MonoBehaviour
    {
        private static readonly Color Normal = new Color32(121, 200, 255, 255);
        private static readonly Color Moving = new Color32(255, 209, 102, 255);
        private static readonly Color Blocked = new Color32(255, 107, 107, 255);
        private readonly List<ArrowGraphic> pool = new List<ArrowGraphic>();
        private readonly Dictionary<string, ArrowGraphic> arrows = new Dictionary<string, ArrowGraphic>();
        private static readonly Color HillNormal = new Color32(44, 86, 65, 255);
        private static readonly Color HillMoving = new Color32(157, 105, 39, 255);
        private static readonly Color HillBlocked = new Color32(169, 57, 49, 255);
        private bool useHillColors;
        private Color StationaryColor => useHillColors ? HillNormal : Normal;
        private Canvas boardCanvas;
        private CanvasScaler scaler;
        private RawImage paper;
        private Texture2D paperTexture;
        private RectTransform panel, stationaryRoot, movingRoot;
        private BoardBackdropGraphic backdrop;
        private ArrowGuideGraphic guide;
        private ArrowData guideArrow;
        private BoardViewport viewport;
        private IReadOnlyList<Vector2Int> blockedCells;
        private Vector2 lastOrigin, lastSize;
        private float lastCell = -1, lastScale;
        private ArrowGraphic blockedArrow;
        public int ArrowObjectCount => pool.Count;
        public int BackdropBuildCount => backdrop != null ? backdrop.GeometryBuildCount : 0;
        public ArrowGraphic GetArrow(string id) => arrows.TryGetValue(id, out var graphic) ? graphic : null;

        private void Initialize()
        {
            if (boardCanvas != null) return;
            var root = new GameObject("Board Canvas", typeof(RectTransform), typeof(Canvas), typeof(CanvasScaler));
            root.transform.SetParent(transform, false);
            boardCanvas = root.GetComponent<Canvas>();
            boardCanvas.renderMode = RenderMode.ScreenSpaceOverlay;
            boardCanvas.pixelPerfect = false;
            scaler = root.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ConstantPixelSize;
            panel = RectObject("Board Viewport", root.transform);
            panel.gameObject.AddComponent<RectMask2D>();
            var paperRect = RectObject("Grid Paper", panel);
            Stretch(paperRect);
            paper = paperRect.gameObject.AddComponent<RawImage>();
            paper.raycastTarget = false;
            var blocked = RectObject("Blocked Cells", panel);
            Stretch(blocked);
            backdrop = blocked.gameObject.AddComponent<BoardBackdropGraphic>();
            stationaryRoot = RectObject("Stationary Arrows", panel);
            Stretch(stationaryRoot); stationaryRoot.gameObject.AddComponent<Canvas>();
            movingRoot = RectObject("Moving Arrows", panel);
            Stretch(movingRoot); movingRoot.gameObject.AddComponent<Canvas>();
            var guideRect = RectObject("Arrow Hold Guide", panel);
            Stretch(guideRect); guide = guideRect.gameObject.AddComponent<ArrowGuideGraphic>();
        }
        public void LoadStage(StageData stage, BoardViewport view, float scale, bool hillColors = false)
        {
            useHillColors = hillColors;
            Initialize(); boardCanvas.gameObject.SetActive(true); viewport = view; blockedCells = stage.BlockedCells;
            arrows.Clear(); blockedArrow = null; SetGuide(null);
            for (int i = 0; i < pool.Count; i++) pool[i].gameObject.SetActive(false);
            for (int i = 0; i < stage.Arrows.Count; i++)
            {
                if (i == pool.Count)
                {
                    var rect = RectObject(stage.Arrows[i].Id, stationaryRoot);
                    Stretch(rect); pool.Add(rect.gameObject.AddComponent<ArrowGraphic>());
                }
                var graphic = pool[i];
                graphic.transform.SetParent(stationaryRoot, false);
                graphic.name = stage.Arrows[i].Id;
                graphic.Bind(stage.Arrows[i], StationaryColor);
                graphic.gameObject.SetActive(true);
                arrows.Add(stage.Arrows[i].Id, graphic);
            }
            lastCell = -1;
            SyncViewport(scale);
        }
        public void SyncViewport(float scale)
        {
            if (viewport == null || boardCanvas == null || !boardCanvas.gameObject.activeSelf) return;
            if (lastOrigin == viewport.Origin && lastSize == viewport.ViewSize && lastCell == viewport.CellSize && lastScale == scale) return;
            scaler.scaleFactor = scale;
            boardCanvas.scaleFactor = scale;
            panel.anchoredPosition = new Vector2(viewport.PlayRect.x, -viewport.PlayRect.y);
            panel.sizeDelta = viewport.PlayRect.size;
            if (lastCell != viewport.CellSize) UpdatePaperTexture(viewport.CellSize);
            Vector2 paperOrigin = viewport.Origin - viewport.PlayRect.position;
            paper.uvRect = new Rect(-paperOrigin.x / viewport.CellSize,
                (paperOrigin.y - viewport.PlayRect.height) / viewport.CellSize,
                viewport.PlayRect.width / viewport.CellSize, viewport.PlayRect.height / viewport.CellSize);
            backdrop.Configure(viewport, blockedCells);
            guide.Configure(guideArrow, viewport);
            foreach (var graphic in arrows.Values) graphic.SetViewport(viewport);
            lastOrigin = viewport.Origin; lastSize = viewport.ViewSize; lastCell = viewport.CellSize; lastScale = scale;
        }
        public void SetBlocked(string id)
        {
            var next = id == null ? null : GetArrow(id);
            if (next == blockedArrow) return;
            if (blockedArrow != null && !blockedArrow.IsMoving) blockedArrow.color = StationaryColor;
            blockedArrow = next;
            if (blockedArrow != null && !blockedArrow.IsMoving) blockedArrow.color = useHillColors ? HillBlocked : Blocked;
        }
        public void StartExtraction(string id)
        {
            var graphic = GetArrow(id); if (graphic == null) return;
            graphic.transform.SetParent(movingRoot, false);
            graphic.StartMoving(useHillColors ? HillMoving : Moving);
        }
        public void SetProgress(string id, float cells) { var graphic = GetArrow(id); if (graphic != null) graphic.SetProgress(cells); }
        public void CompleteExtraction(string id) { var graphic = GetArrow(id); if (graphic != null) graphic.gameObject.SetActive(false); }
        public void SetGuide(ArrowData arrow)
        {
            if (guideArrow == arrow) return;
            guideArrow = arrow;
            if (guide != null) guide.Configure(arrow, viewport);
        }
        public void Hide() { SetGuide(null); if (boardCanvas != null) boardCanvas.gameObject.SetActive(false); }

        private void UpdatePaperTexture(float cell)
        {
            const int side = 64;
            if (paperTexture == null)
            {
                paperTexture = new Texture2D(side, side, TextureFormat.RGBA32, false) {
                    name = "Repeating grid paper", wrapMode = TextureWrapMode.Repeat, filterMode = FilterMode.Bilinear
                };
                paper.texture = paperTexture;
            }
            Color background = useHillColors ? new Color32(238, 228, 199, 255) : new Color32(38, 52, 81, 255);
            Color dot = useHillColors ? new Color32(193, 180, 143, 255) : new Color32(67, 85, 119, 255);
            float radius = Mathf.Max(1.5f, cell * 0.025f) / cell * side;
            var pixels = new Color32[side * side];
            for (int y = 0; y < side; y++) for (int x = 0; x < side; x++)
            {
                float distance = Vector2.Distance(new Vector2(x + 0.5f, y + 0.5f), Vector2.one * (side / 2f));
                pixels[y * side + x] = Color.Lerp(background, dot, Mathf.Clamp01(radius + 0.5f - distance));
            }
            paperTexture.SetPixels32(pixels); paperTexture.Apply(false);
        }
        // Domain reload discards managed references but leaves runtime GameObjects alive.
        // Remove the old view before that happens so a restart cannot stack canvases.
        private void OnDisable()
        {
            if (boardCanvas != null)
            {
                boardCanvas.gameObject.SetActive(false);
                if (Application.isPlaying) Destroy(boardCanvas.gameObject);
                else DestroyImmediate(boardCanvas.gameObject);
            }
            if (paperTexture != null)
            {
                if (Application.isPlaying) Destroy(paperTexture);
                else DestroyImmediate(paperTexture);
            }
            boardCanvas = null; scaler = null; paper = null; paperTexture = null;
            panel = stationaryRoot = movingRoot = null; backdrop = null; viewport = null;
            blockedArrow = null; blockedCells = null; guide = null; guideArrow = null;
            pool.Clear(); arrows.Clear();
            lastCell = -1;
        }

        private static RectTransform RectObject(string name, Transform parent)
        {
            var rect = new GameObject(name, typeof(RectTransform)).GetComponent<RectTransform>();
            rect.SetParent(parent, false); rect.anchorMin = rect.anchorMax = new Vector2(0, 1); rect.pivot = new Vector2(0, 1);
            return rect;
        }
        private static void Stretch(RectTransform rect)
        {
            rect.anchorMin = Vector2.zero; rect.anchorMax = Vector2.one;
            rect.offsetMin = rect.offsetMax = Vector2.zero;
        }
    }
}
