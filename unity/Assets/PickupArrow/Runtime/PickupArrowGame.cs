using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using PickupArrow.Core;
using UnityEngine;

namespace PickupArrow.Runtime
{
    public sealed class PickupArrowGame : MonoBehaviour
    {
        [SerializeField] private bool legacyPrototype;
        [SerializeField] private ArrowMotionSettings arrowMotion;
        [SerializeField] private ArrowBoardRenderer boardRenderer;
        [SerializeField] private bool extractionAudio = true;
        [SerializeField] private AudioClip movementTailClip;
        [SerializeField] private bool movementTailEnabled = true;
        [SerializeField, Min(1)] private int longArrowMinCells = 10;
        [SerializeField, Min(0)] private float movementTailDelay = 0.1f;
        private static readonly Color Background = new Color32(24, 32, 51, 255);
        private static readonly Color BoardColor = new Color32(38, 52, 81, 255);
        private static readonly Color ArrowColor = new Color32(121, 200, 255, 255);
        private readonly BoardState board = new BoardState();
        private readonly BoardViewport viewport = new BoardViewport();
        private ArrowPointerGesture pointer;
        private List<StageData> stages = new List<StageData>();
        private readonly List<Extraction> extractions = new List<Extraction>();
        private bool home = true;
        public enum OfficeMode { Story, Puzzle, Success, Failure, StoryClear }
        public OfficeMode Mode { get; private set; }
        public int Hearts { get; private set; } = 3;
        public int NextStage { get; private set; }
        public int StageCount => stages.Count;
        public bool StoryFinished => stages.Count > 0 && NextStage >= stages.Count;
        public bool StartOfficePuzzle() => !StoryFinished && StartStage(NextStage);
        public void CompleteOfficeStage()
        {
            if (Mode != OfficeMode.Puzzle || board.Phase != BoardPhase.Cleared) return;
            NextStage = stageIndex + 1; Mode = OfficeMode.Success;
            board.MarkComplete(); boardRenderer.Hide(); CancelBoardPointer();
            status = "퍼즐을 풀었어요!";
        }
        public void ContinueOffice()
        {
            if (Mode == OfficeMode.Failure) StartStage(stageIndex);
            else if (Mode == OfficeMode.Success)
            {
                if (StoryFinished) Mode = OfficeMode.StoryClear;
                else StartOfficePuzzle();
            }
            else if (Mode == OfficeMode.StoryClear) ReloadHome();
        }
        public void ReturnOffice()
        {
            if (Mode == OfficeMode.Success && StoryFinished) Mode = OfficeMode.StoryClear;
            else ReloadHome();
        }
        internal enum HillPanel { None, Mailbox, Satchel }
        internal enum LetterProgress { Waiting, Ready, Sent }
        internal const string LetterTitle = "오래된 친구에게";
        internal HillPanel OpenPanel { get; private set; }
        internal LetterProgress LetterState { get; private set; }
        internal float DispatchTime { get; private set; }
        private WindHillLanding windHill;
        private int stageIndex;
        private string error = "", status = "", blockedId = "";
        private float blockedUntil, advanceAt = -1;
        private float homeScroll;
        private bool homePointer, homeDragged, wasPinching;
        private Vector2 homeStart, homeLast;
        private float lastPinchDistance;
        private Vector2 lastPinchCenter;
        private GUIStyle titleStyle, textStyle, smallStyle, buttonStyle;
        private readonly List<AudioSource> audioSources = new List<AudioSource>();
        [SerializeField] private AudioClip shortClip, mediumClip, longClip, blockedClip;
        private float Scale => Mathf.Max(0.1f, Mathf.Min(Screen.width / 720f, Screen.height / 1280f));
        private Vector2 ViewSize => new Vector2(Screen.width / Scale, Screen.height / Scale);
        public BoardState Board => board;
        public bool IsHome => home;
        internal bool IsHillLanding => home && !legacyPrototype;
        public string LoadError => error;
        public int ActiveExtractionCount => extractions.Count;
        public int StageIndex => stageIndex;
        internal string PlayStatus => status;
        internal void ZoomBoard(float factor) => viewport.ZoomAt(viewport.Zoom * factor, viewport.PlayRect.center);
        internal BoardViewport Viewport => viewport;
        internal ArrowMotionSettings MotionSettings => arrowMotion;
        internal ArrowBoardRenderer BoardRenderer => boardRenderer;

        private sealed class Extraction
        {
            public ArrowData Arrow;
            public float Progress, Target;
            public AudioSource Audio;
            public bool TailPending;
            public float TailRemaining;
        }

        private void Start()
        {
            if (legacyPrototype) return;
            string savePath = Path.Combine(Application.persistentDataPath, "wind-v1.json");
#if DEVELOPMENT_BUILD || UNITY_EDITOR
            if (Environment.GetCommandLineArgs().Contains("--legacy-smoke-test")) return;
            if (Environment.GetCommandLineArgs().Contains("--smoke-test"))
                savePath = Path.Combine(Application.temporaryCachePath, "wind-test-" + Guid.NewGuid() + ".json");
#endif
            var layout = GetComponent<WindHillLayout>();
            if (layout != null) layout.enabled = false;
            foreach (var canvas in GetComponentsInChildren<Canvas>(true)) canvas.gameObject.SetActive(false);
            enabled = false;
            gameObject.AddComponent<WindJourney>().Open(shortClip, blockedClip, mediumClip,
                savePath);
        }

        private void OnEnable()
        {
            pointer = new ArrowPointerGesture(viewport);
            Application.targetFrameRate = Application.isMobilePlatform
                ? Mathf.Max(60, Mathf.RoundToInt((float)Screen.currentResolution.refreshRateRatio.value)) : -1;
            Input.simulateMouseWithTouches = true;
            if (arrowMotion == null) arrowMotion = GetComponentInChildren<ArrowMotionSettings>(true);
            if (arrowMotion == null)
            {
                var settings = new GameObject("Arrow Motion");
                settings.transform.SetParent(transform, false);
                arrowMotion = settings.AddComponent<ArrowMotionSettings>();
            }
            if (boardRenderer == null) boardRenderer = GetComponentInChildren<ArrowBoardRenderer>(true);
            if (boardRenderer == null)
            {
                var rendererObject = new GameObject("Board Renderer");
                rendererObject.transform.SetParent(transform, false);
                boardRenderer = rendererObject.AddComponent<ArrowBoardRenderer>();
            }
            ReloadHome();
            if (!legacyPrototype && GetComponent<WindHillLayout>() == null) gameObject.AddComponent<WindHillLayout>();
        }

        public void ReloadHome()
        {
            StopExtractionAudio();
            extractions.Clear(); advanceAt = -1; home = true;
            OpenPanel = HillPanel.None;
            Mode = OfficeMode.Story;
            if (boardRenderer != null) boardRenderer.Hide();
            homeScroll = 0;
            homePointer = homeDragged = wasPinching = false; CancelBoardPointer();
            try
            {
                // An optional runtime override supports exported authoring data without rebuilding.
                string external = Path.Combine(Application.persistentDataPath, "stages.json");
                string json;
                if (File.Exists(external))
                {
                    if (new FileInfo(external).Length > StageCodec.MaxBundleBytes) throw new FormatException("Stage bundle exceeds 32MB");
                    json = File.ReadAllText(external);
                }
                else
                {
                    string resource = legacyPrototype ? "stage-prototype" : "stages";
                    var asset = Resources.Load<TextAsset>(resource);
                    if (asset == null) throw new FileNotFoundException(resource + ".json is missing from Resources");
                    json = asset.text;
                }
                var next = StageCodec.DecodeBundle(json);
                stages = next; error = "";
            }
            catch (Exception ex) { stages.Clear(); error = ex.Message; Debug.LogError("Stage catalog: " + error); }
        }

        internal void ShowHillPanel(HillPanel panel)
        {
            if (IsHillLanding) OpenPanel = panel;
        }

        internal bool StartLetterPuzzle() =>
            false; // General puzzles start directly from the office.

        internal bool SendLetter()
        {
            if (legacyPrototype || LetterState != LetterProgress.Ready) return false;
            if (home ? OpenPanel != HillPanel.Mailbox : board.Phase != BoardPhase.Complete) return false;
            LetterState = LetterProgress.Sent;
            DispatchTime = Time.unscaledTime;
            ReloadHome();
            return true;
        }

        public bool StartStage(int index)
        {
            if (!legacyPrototype && (index != NextStage || StoryFinished)) return false;
            if (index < 0 || index >= stages.Count || !board.Load(stages[index])) return false;
            CancelBoardPointer();
            StopExtractionAudio();
            OpenPanel = HillPanel.None;
            stageIndex = index; home = false; extractions.Clear(); advanceAt = -1;
            Mode = OfficeMode.Puzzle; Hearts = 3;
            blockedId = ""; status = legacyPrototype ? "Tap an arrow to pull it out" : "길이 열린 화살을 눌러 꺼내세요.";
            viewport.Configure(board.GridSize, ViewSize); wasPinching = false;
            boardRenderer.LoadStage(stages[index], viewport, Scale, !legacyPrototype);
            return true;
        }

        public string SelectArrow(string id)
        {
            if (home || (!legacyPrototype && Mode != OfficeMode.Puzzle)) return "input_ignored";
            var arrow = board.Remaining.FirstOrDefault(a => a.Id == id)?.Clone();
            string result = board.Select(id, true, out _);
            if (result == "blocked")
            {
                blockedId = id; blockedUntil = Time.unscaledTime + 0.28f; status = legacyPrototype ? "That arrow is blocked" : "앞에 다른 화살이 있어요.";
                boardRenderer.SetBlocked(id);
                PlayEffect(blockedClip);
                if (!legacyPrototype && --Hearts == 0)
                {
                    Mode = OfficeMode.Failure;
                    CancelBoardPointer(); StopExtractionAudio(); extractions.Clear();
                    boardRenderer.Hide();
                }
            }
            if (result == "extraction_requested" && arrow != null)
            {
                var extraction = new Extraction { Arrow = arrow, Target = ExtractionPath.ExitProgress(arrow, board.GridSize) };
                extractions.Add(extraction);
                boardRenderer.StartExtraction(id);
                status = "";
                extraction.Audio = PlayEffect(longClip);
                extraction.TailPending = extractionAudio && movementTailEnabled && movementTailClip != null && IsLongArrow(arrow.Cells.Count, longArrowMinCells);
                extraction.TailRemaining = Mathf.Max(0, movementTailDelay);
            }
            return result;
        }

        public static bool IsLongArrow(int cells, int minimum) => cells >= Mathf.Max(1, minimum);

        private AudioSource PlayEffect(AudioClip clip)
        {
            if (!extractionAudio || clip == null) return null;
            var source = audioSources.FirstOrDefault(item => item != null && !item.isPlaying && !extractions.Any(e => e.Audio == item));
            if (source == null)
            {
                source = gameObject.AddComponent<AudioSource>();
                source.playOnAwake = false;
                audioSources.Add(source);
            }
            source.clip = clip;
            source.pitch = 1f;
            source.volume = 0.5f;
            source.Play();
            return source;
        }

        private void Update()
        {
            if (Input.GetKeyDown(KeyCode.Escape))
            {
                if (home && !legacyPrototype) ShowHillPanel(HillPanel.None);
                else if (!legacyPrototype) ReturnOffice();
                else ReloadHome();
                return;
            }
            if (home)
            {
                if (legacyPrototype) HandleHomeTouches();
                return;
            }
            if (!legacyPrototype && Mode != OfficeMode.Puzzle) return;
            if (viewport.ViewSize != ViewSize) { CancelBoardPointer(); viewport.Configure(board.GridSize, ViewSize); }
            for (int i = extractions.Count - 1; i >= 0; i--)
            {
                if (extractions[i].TailPending)
                {
                    extractions[i].TailRemaining -= Time.unscaledDeltaTime;
                    if (extractions[i].TailRemaining <= 0)
                    {
                        extractions[i].TailPending = false;
                        PlayEffect(movementTailClip);
                    }
                }
                extractions[i].Progress = arrowMotion.AdvanceProgress(extractions[i].Progress, Time.unscaledDeltaTime, extractions[i].Target);
                boardRenderer.SetProgress(extractions[i].Arrow.Id, extractions[i].Progress * extractions[i].Target);
                if (extractions[i].Progress < 1) continue;
                boardRenderer.CompleteExtraction(extractions[i].Arrow.Id);
                string result = board.CompleteExtraction(extractions[i].Arrow.Id);
                extractions.RemoveAt(i);
                if (result == "stage_cleared")
                {
                    if (!legacyPrototype)
                    {
                        CompleteOfficeStage();
                        continue;
                    }
                    status = legacyPrototype ? "Stage clear!" : "퍼즐을 풀었어요!";
                    float delay = legacyPrototype || stageIndex + 1 < stages.Count ? 0.55f : 0;
                    advanceAt = Time.unscaledTime + delay;
                }
            }
            if (advanceAt > 0 && Time.unscaledTime >= advanceAt)
            {
                advanceAt = -1;
                if (stageIndex + 1 < stages.Count) StartStage(stageIndex + 1);
                else
                {
                    board.MarkComplete();
                    if (!legacyPrototype) LetterState = LetterProgress.Ready;
                    status = legacyPrototype ? "All stages cleared!" : "발송 준비를 마쳤어요.";
                }
            }
            if (blockedId.Length > 0 && Time.unscaledTime >= blockedUntil)
            { blockedId = ""; boardRenderer.SetBlocked(null); }
            HandleTouches();
            if (!legacyPrototype) HandleMouse();
            pointer.Tick(Time.unscaledTime);
        }

        private void LateUpdate()
        {
            if (!home && boardRenderer != null)
            { boardRenderer.SetGuide(pointer.PreviewArrow); boardRenderer.SyncViewport(Scale); }
        }

        private Vector2 TouchPoint(Touch touch) => new Vector2(touch.position.x / Scale, (Screen.height - touch.position.y) / Scale);
        private void HandleHomeTouches()
        {
            if (Input.touchCount != 1) { if (Input.touchCount > 1) homePointer = false; return; }
            var touch = Input.GetTouch(0); Vector2 point = TouchPoint(touch);
            Rect list = CatalogRect(ViewSize);
            float maxScroll = Mathf.Max(0, stages.Count * 134f - list.height);
            if (touch.phase == TouchPhase.Began && list.Contains(point))
            { homePointer = true; homeDragged = false; homeStart = homeLast = point; }
            else if (touch.phase == TouchPhase.Moved && homePointer)
            {
                homeDragged |= Vector2.Distance(homeStart, point) >= 12;
                if (homeDragged) homeScroll = Mathf.Clamp(homeScroll - (point.y - homeLast.y), 0, maxScroll);
                homeLast = point;
            }
            else if (touch.phase == TouchPhase.Ended && homePointer)
            {
                int start = Mathf.FloorToInt((homeStart.y - list.y + homeScroll) / 134);
                int end = Mathf.FloorToInt((point.y - list.y + homeScroll) / 134);
                homePointer = false;
                if (!homeDragged && Vector2.Distance(homeStart, point) < 12 && list.Contains(point) && start == end && (point.y - list.y + homeScroll) % 134 < 120)
                    StartStage(end);
            }
            else if (touch.phase == TouchPhase.Canceled) homePointer = false;
        }
        private void HandleTouches()
        {
            if (Input.touchCount >= 2)
            {
                Vector2 a = TouchPoint(Input.GetTouch(0)), b = TouchPoint(Input.GetTouch(1));
                Vector2 center = (a + b) / 2; float distance = Vector2.Distance(a, b);
                if (!wasPinching)
                {
                    if (!viewport.PlayRect.Contains(center)) return;
                    CancelBoardPointer(); wasPinching = true;
                }
                else if (lastPinchDistance > 0 && distance > 0)
                { viewport.Pan(center - lastPinchCenter); viewport.ZoomAt(viewport.Zoom * distance / lastPinchDistance, center); }
                lastPinchCenter = center; lastPinchDistance = distance; return;
            }
            if (wasPinching)
            {
                CancelBoardPointer();
                if (Input.touchCount == 0) { wasPinching = false; lastPinchDistance = 0; }
                return;
            }
            if (Input.touchCount != 1) return;
            var touch = Input.GetTouch(0); var point = TouchPoint(touch);
            if (touch.phase == TouchPhase.Began) BeginBoardPointer(point);
            else if (touch.phase == TouchPhase.Moved) pointer.Move(point, Time.unscaledTime);
            else if (touch.phase == TouchPhase.Ended) { if (pointer.End(point, Time.unscaledTime)) SelectAt(point); }
            else if (touch.phase == TouchPhase.Canceled) CancelBoardPointer();
        }

        private void OnGUI()
        {
            if (!legacyPrototype) return;
            InitializeStyles();
            Matrix4x4 previous = GUI.matrix;
            GUI.matrix = Matrix4x4.Scale(new Vector3(Scale, Scale, 1));
            var size = ViewSize;
            if (home)
            {
                if (legacyPrototype)
                {
                    Fill(new Rect(Vector2.zero, size), Background);
                    DrawCatalog(size);
                }
                else windHill.Draw(size, WindHillLanding.SafeRect(Scale), this);
            }
            else
            {
                Color surround = legacyPrototype ? Background : WindHillLanding.Paper;
                Fill(new Rect(0, 0, size.x, viewport.PlayRect.yMin), surround);
                Fill(new Rect(0, viewport.PlayRect.yMax, size.x, size.y - viewport.PlayRect.yMax), surround);
                DrawPlay(size);
                // UI buttons can consume MouseUp before the board sees it.
                if (Event.current.rawType == EventType.MouseUp && Event.current.button == 0) CancelBoardPointer();
            }
            GUI.matrix = previous;
        }

        private void HandleMouse()
        {
            if (Input.touchCount > 0 || wasPinching) return;
            Vector2 point = new Vector2(Input.mousePosition.x / Scale, (Screen.height - Input.mousePosition.y) / Scale);
            bool overUI = UnityEngine.EventSystems.EventSystem.current != null &&
                UnityEngine.EventSystems.EventSystem.current.IsPointerOverGameObject();
            if (Input.GetMouseButtonDown(0) && !overUI) BeginBoardPointer(point);
            if (Input.GetMouseButton(0)) pointer.Move(point, Time.unscaledTime);
            if (Input.GetMouseButtonUp(0))
            {
                if (pointer.End(point, Time.unscaledTime) && !overUI) SelectAt(point);
                CancelBoardPointer();
            }
            if (!overUI && viewport.PlayRect.Contains(point) && Input.mouseScrollDelta.y != 0)
                viewport.ZoomAt(viewport.Zoom * Mathf.Pow(1.15f, Input.mouseScrollDelta.y), point);
        }

        private void InitializeStyles()
        {
            if (titleStyle != null) return;
            titleStyle = new GUIStyle(GUI.skin.label) { fontSize = 34, fontStyle = FontStyle.Bold };
            textStyle = new GUIStyle(GUI.skin.label) { fontSize = 24, wordWrap = true };
            if (legacyPrototype)
            {
                titleStyle.normal.textColor = Color.white;
                textStyle.normal.textColor = new Color32(238, 244, 255, 255);
            }
            else
            {
                titleStyle.font = textStyle.font = windHill.Font;
                titleStyle.normal.textColor = textStyle.normal.textColor = WindHillLanding.Ink;
            }
            smallStyle = new GUIStyle(textStyle) { fontSize = 20 };
            buttonStyle = new GUIStyle(GUI.skin.button) { fontSize = 22, alignment = TextAnchor.MiddleCenter };
        }

        private static Rect CatalogRect(Vector2 size) =>
            new Rect(42, 174, size.x - 84, Mathf.Max(1, size.y - 250));

        private void DrawCatalog(Vector2 size)
        {
            Rect list = CatalogRect(size);
            GUI.Label(new Rect(42, 38, size.x - 84, 55), "PICKUP ARROW", titleStyle);
            GUI.Label(new Rect(42, 103, size.x - 84, 48), "Choose a stage", textStyle);
            if (GUI.Button(new Rect(size.x - 180, 43, 140, 48), "Refresh", buttonStyle)) ReloadHome();
            if (error.Length > 0)
            {
                GUI.Label(new Rect(42, 180, size.x - 84, size.y - 300), "Could not load stages.\n" + error, textStyle);
                if (GUI.Button(new Rect(42, size.y - 100, 180, 56), "Retry", buttonStyle)) ReloadHome();
                return;
            }
            Event e = Event.current;
            float contentHeight = stages.Count * 134f;
            float maxScroll = Mathf.Max(0, contentHeight - list.height);
            homeScroll = Mathf.Clamp(homeScroll, 0, maxScroll);
            if (e.type == EventType.ScrollWheel && list.Contains(e.mousePosition)) { homeScroll = Mathf.Clamp(homeScroll + e.delta.y * 35, 0, maxScroll); e.Use(); }
            if (Input.touchCount == 0 && e.type == EventType.MouseDown && e.button == 0 && list.Contains(e.mousePosition))
            { homePointer = true; homeDragged = false; homeStart = homeLast = e.mousePosition; e.Use(); }
            if (Input.touchCount == 0 && e.type == EventType.MouseDrag && homePointer)
            {
                homeDragged |= Vector2.Distance(homeStart, e.mousePosition) >= 12;
                if (homeDragged) homeScroll = Mathf.Clamp(homeScroll - (e.mousePosition.y - homeLast.y), 0, maxScroll);
                homeLast = e.mousePosition; e.Use();
            }
            int selected = -1;
            if (Input.touchCount == 0 && e.type == EventType.MouseUp && homePointer)
            {
                if (!homeDragged && Vector2.Distance(homeStart, e.mousePosition) < 12 && list.Contains(e.mousePosition))
                {
                    int startIndex = Mathf.FloorToInt((homeStart.y - list.y + homeScroll) / 134);
                    int endIndex = Mathf.FloorToInt((e.mousePosition.y - list.y + homeScroll) / 134);
                    if (startIndex == endIndex && (e.mousePosition.y - list.y + homeScroll) % 134 < 120) selected = endIndex;
                }
                homePointer = false; e.Use();
            }
            GUI.BeginGroup(list);
            int first = Mathf.Max(0, Mathf.FloorToInt(homeScroll / 134));
            int last = Mathf.Min(stages.Count, Mathf.CeilToInt((homeScroll + list.height) / 134));
            for (int i = first; i < last; i++)
            {
                float y = i * 134 - homeScroll;
                Fill(new Rect(0, y, list.width, 120), BoardColor);
                Fill(new Rect(0, y, 5, 120), ArrowColor);
                GUI.Label(new Rect(26, y + 14, list.width - 52, 43), stages[i].Id, textStyle);
                GUI.Label(new Rect(26, y + 65, list.width - 52, 36),
                    $"{stages[i].GridSize.x} x {stages[i].GridSize.y}  /  {stages[i].Arrows.Count} arrows", smallStyle);
            }
            GUI.EndGroup();
            if (maxScroll > 0)
            {
                float thumb = Mathf.Max(30, list.height * list.height / contentHeight);
                Fill(new Rect(list.xMax + 14, list.y + (list.height - thumb) * homeScroll / maxScroll, 4, thumb), ArrowColor);
            }
            GUI.Label(new Rect(42, size.y - 58, size.x - 84, 40), $"{stages.Count} stages  /  Unity edition", smallStyle);
            if (selected >= 0) StartStage(selected);
        }

        private bool PlayButton(Rect rect, string korean, string english) => legacyPrototype ?
            GUI.Button(rect, english, buttonStyle) : windHill.DrawButton(rect, korean);

        private void DrawPlay(Vector2 size)
        {
            string title = legacyPrototype ? "PICKUP ARROW" : LetterTitle;
            string progress = legacyPrototype ? $"STAGE {stageIndex + 1} / {stages.Count}     {board.Remaining.Count} left" :
                $"모든 화살 제거   {stages[stageIndex].Arrows.Count - board.Remaining.Count}/{stages[stageIndex].Arrows.Count}";
            GUI.Label(new Rect(32, 20, size.x - 64, 52), title, titleStyle);
            GUI.Label(new Rect(32, 78, size.x - 312, 42), progress, smallStyle);
            if ((legacyPrototype || LetterState == LetterProgress.Waiting) &&
                PlayButton(new Rect(size.x - 280, 80, 116, 48), "다시 시작", "Restart"))
            { StartStage(stageIndex); return; }
            if (PlayButton(new Rect(size.x - 152, 80, 116, 48), "바람언덕", "Stages")) { ReloadHome(); return; }
            Rect play = viewport.PlayRect;
            GUI.Label(new Rect(32, size.y - 76, size.x - 230, 66), status, smallStyle);
            if (PlayButton(new Rect(size.x - 186, size.y - 72, 58, 48), "-", "-")) viewport.ZoomAt(viewport.Zoom / 1.15f, play.center);
            if (PlayButton(new Rect(size.x - 118, size.y - 72, 58, 48), "+", "+")) viewport.ZoomAt(viewport.Zoom * 1.15f, play.center);
            if (board.Phase == BoardPhase.Complete)
            {
                Rect panel = new Rect(size.x / 2 - 310, size.y / 2 - 105, 620, 210);
                if (legacyPrototype) Fill(panel, Background);
                else WindHillLanding.Rounded(panel, WindHillLanding.Paper, 24);
                GUI.Label(new Rect(panel.x + 24, panel.y + 22, panel.width - 48, 56), status, titleStyle);
                if (PlayButton(new Rect(panel.x + 24, panel.y + 105, panel.width - 48, 65), "편지 보내기", "Back to stages"))
                {
                    if (legacyPrototype) ReloadHome();
                    else SendLetter();
                    return;
                }
            }
            Event e = Event.current;
            if (Input.touchCount > 0 || wasPinching) return;
            if (e.type == EventType.ScrollWheel && play.Contains(e.mousePosition))
            { viewport.ZoomAt(viewport.Zoom * Mathf.Pow(1.15f, -e.delta.y / 3), e.mousePosition); e.Use(); }
            if (e.type == EventType.MouseDown && e.button == 0 && BeginBoardPointer(e.mousePosition)) e.Use();
            if (e.type == EventType.MouseDrag && e.button == 0) { pointer.Move(e.mousePosition, Time.unscaledTime); e.Use(); }
            if (e.type == EventType.MouseUp && e.button == 0)
            { if (pointer.End(e.mousePosition, Time.unscaledTime)) SelectAt(e.mousePosition); e.Use(); }
        }

        private bool BeginBoardPointer(Vector2 position)
        {
            var cell = viewport.ToCell(position);
            var arrow = board.Remaining.FirstOrDefault(a => a.Cells.Contains(cell));
            return pointer.Begin(position, arrow, Time.unscaledTime);
        }
        private void CancelBoardPointer()
        {
            pointer?.Cancel();
            if (boardRenderer != null) boardRenderer.SetGuide(null);
        }
        private void StopExtractionAudio()
        {
            foreach (var source in audioSources)
            {
                if (source == null) continue;
                source.Stop();
                source.clip = null;
            }
        }

        private void OnDisable() { CancelBoardPointer(); StopExtractionAudio(); }
        private void SelectAt(Vector2 position)
        {
            Vector2Int cell = viewport.ToCell(position);
            var arrow = board.Remaining.FirstOrDefault(a => a.Cells.Contains(cell));
            if (arrow != null) SelectArrow(arrow.Id);
        }
        private static void Fill(Rect rect, Color color)
        {
            Color old = GUI.color; GUI.color = color; GUI.DrawTexture(rect, Texture2D.whiteTexture); GUI.color = old;
        }
        private void OnApplicationFocus(bool focused)
        { if (!focused) { CancelBoardPointer(); homePointer = false; wasPinching = false; } }
    }
}
