using PickupArrow.Core;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace PickupArrow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class WindHillLayout : MonoBehaviour
    {
        [SerializeField] private WindHillUiKit uiKit;
        [SerializeField] private RectTransform safeArea;
        [SerializeField] private RectTransform playHeader, playFooter;
        [SerializeField] private GameObject homePage, letterPage, playPage, resultPage;
        [SerializeField] private GameObject officePage, collectionPage, navigation;
        [SerializeField] private Text officeSummary, officeAction, closeLetterLabel;
        [SerializeField] private Button officeStart, hillTab, officeTab, placeTab;
        [SerializeField] private GameObject boardPlaceholder;
        [SerializeField] private Text homeMessage, letterTitle, letterBody, progress, feedback, resultTitle;
        [SerializeField] private Text resultScene, resultSummary, resultAction;
        [SerializeField] private Button prepare, dispatch;
        private PickupArrowGame game;
        private Font font;
        private string tab = "집무실";
        private bool bound;
        private bool showSent;
        private static readonly Color Paper = WindHillUiKit.Paper;
        private static readonly Color Ink = WindHillUiKit.Ink;
        private static readonly Color Green = WindHillUiKit.Green;
        private static readonly Color Pale = WindHillUiKit.Pale;
        public void SetUiKit(WindHillUiKit kit) => uiKit = kit;

        private void OnEnable()
        {
            game = GetComponent<PickupArrowGame>();
            if (safeArea == null || officePage == null || collectionPage == null) Build();
            Bind();
        }

        private void Bind()
        {
            if (bound || safeArea == null) return;
            bound = true;
            Wire("MeetGuest", () => game.ShowHillPanel(PickupArrowGame.HillPanel.Mailbox));
            Wire("MyLetter", () => game.ShowHillPanel(PickupArrowGame.HillPanel.Satchel));
            Wire("CloseLetter", () => game.ShowHillPanel(PickupArrowGame.HillPanel.None));
            Wire("Prepare", () => { tab = "집무실"; game.ShowHillPanel(PickupArrowGame.HillPanel.None); });
            Wire("Dispatch", () => showSent = game.SendLetter());
            Wire("ReturnHill", () => { tab = "집무실"; game.ReturnOffice(); });
            Wire("OfficeStart", OpenOfficePuzzle);
            Wire("OfficeLetter", () => game.ShowHillPanel(PickupArrowGame.HillPanel.Mailbox));
            Wire("Restart", () => game.StartStage(game.StageIndex));
            Wire("ZoomOut", () => game.ZoomBoard(1 / 1.15f));
            Wire("ZoomIn", () => game.ZoomBoard(1.15f));
            if (resultPage.transform.Find("ResultOffice") == null)
                Button("ResultOffice", resultPage.transform, "집무실로", .10f, .02f, .90f, .085f, Pale);
            Wire("ResultOffice", () => { tab = "집무실"; game.ReturnOffice(); });
            Wire("ResultDispatch", () => { tab = "집무실"; game.ContinueOffice(); });
            Wire("HillTab", () => tab = "언덕");
            Wire("OfficeTab", () => tab = "집무실");
            Wire("PlaceTab", () => tab = "나의 공간");
        }

        private void OpenOfficePuzzle()
        {
            game.StartOfficePuzzle();
        }

        private void Wire(string name, UnityAction action)
        {
            foreach (var button in GetComponentsInChildren<Button>(true))
                if (button.name == name) button.onClick.AddListener(action);
        }

        private void LateUpdate()
        {
            if (game == null || safeArea == null) return;
            Rect safe = Screen.safeArea;
            safeArea.anchorMin = new Vector2(safe.xMin / Screen.width, safe.yMin / Screen.height);
            safeArea.anchorMax = new Vector2(safe.xMax / Screen.width, safe.yMax / Screen.height);
            if (!game.IsHome)
            {
                float scale = Mathf.Max(.1f, Mathf.Min(Screen.width / 720f, Screen.height / 1280f));
                playHeader.anchorMin = new Vector2(0, Mathf.Clamp01((Screen.height - game.Viewport.PlayRect.yMin * scale - safe.yMin) / safe.height));
                playFooter.anchorMax = new Vector2(1, Mathf.Clamp01((Screen.height - game.Viewport.PlayRect.yMax * scale - safe.yMin) / safe.height));
            }
            bool home = game.IsHome;
            bool letter = home && game.OpenPanel != PickupArrowGame.HillPanel.None;
            bool complete = !home && game.Mode != PickupArrowGame.OfficeMode.Puzzle;
            bool rootPage = home && !letter && !showSent;
            homePage.SetActive(rootPage && tab == "언덕");
            officePage.SetActive(rootPage && tab == "집무실");
            collectionPage.SetActive(rootPage && tab == "나의 공간");
            navigation.SetActive(rootPage);
            SetTabColor(hillTab, tab == "언덕");
            SetTabColor(officeTab, tab == "집무실");
            SetTabColor(placeTab, tab == "나의 공간");
            letterPage.SetActive(letter);
            playPage.SetActive(!home && !complete);
            boardPlaceholder.SetActive(false);
            resultPage.SetActive(complete || showSent);
            bool sent = game.LetterState == PickupArrowGame.LetterProgress.Sent;
            bool ready = game.LetterState == PickupArrowGame.LetterProgress.Ready;
            homeMessage.text = sent ? "편지가 바람을 탔어요.\n돌아온 바람이 언덕에 머물러요." : ready ? "편지를 보낼 준비가 됐어요." : "우체통에 편지 한 통이 기다리고 있어요.";
            bool mailbox = game.OpenPanel == PickupArrowGame.HillPanel.Mailbox;
            officeSummary.text = $"{PickupArrowGame.LetterTitle}\n일반 스토리 · {game.NextStage}/{game.StageCount}판 완료";
            officeAction.text = game.StoryFinished ? "스토리 완료" : "일반 퍼즐 시작";
            officeStart.interactable = game.LoadError.Length == 0 && !game.StoryFinished;
            closeLetterLabel.text = tab == "집무실" ? "집무실로" : "언덕으로";
            letterTitle.text = mailbox ? PickupArrowGame.LetterTitle : "가방 앞주머니의 편지";
            letterBody.text = mailbox ? "네가 차려 주던 아침이 생각나.\n여긴 이제 막 봄이야. 너는 잘 지내?" :
                "봉투에는 내 이름만 남아 있다.\n…언젠가 이 바람이 닿는 곳에서, 다시 만나자.";
            prepare.gameObject.SetActive(false);
            prepare.interactable = game.LoadError.Length == 0;
            dispatch.gameObject.SetActive(mailbox && ready);
            progress.text = $"하트 {game.Hearts}/3 · {game.StageIndex + 1}판 · 모든 화살 제거  ·  남은 화살 {game.Board.Remaining.Count}개";
            feedback.text = game.LoadError.Length > 0 ? "데이터를 불러오지 못했어요.\n" + game.LoadError : game.PlayStatus;
            bool failure = game.Mode == PickupArrowGame.OfficeMode.Failure;
            bool storyClear = game.Mode == PickupArrowGame.OfficeMode.StoryClear;
            resultTitle.text = storyClear ? "스토리를 모두 마쳤어요" : failure ? "퍼즐 실패" : "퍼즐 성공";
            resultScene.text = storyClear ? "오래된 친구에게\n스토리 클리어 결과" : failure ? "하트를 모두 사용했어요" : "모든 화살을 걷었어요!";
            resultSummary.text = storyClear ? "일반 스토리의 모든 퍼즐을 완료했어요." : failure ? "같은 퍼즐에 다시 도전할 수 있어요." : $"{game.NextStage}/{game.StageCount}판 완료";
            resultAction.text = storyClear ? "집무실로" : failure ? "다시 도전" : game.StoryFinished ? "스토리 클리어 결과 보기" : "다음 퍼즐";
            resultPage.transform.Find("ResultOffice").gameObject.SetActive(!storyClear);
            if (game.LoadError.Length > 0) homeMessage.text = "데이터를 불러오지 못했어요.\n" + game.LoadError;
            if (game.LoadError.Length > 0) officeSummary.text = "데이터를 불러오지 못했어요.\n" + game.LoadError;
        }

        private void SetTabColor(Button button, bool selected)
        {
            if (uiKit.HasSkin)
            {
                ((Image)button.targetGraphic).sprite = uiKit.PanelSprite;
                ((Image)button.targetGraphic).pixelsPerUnitMultiplier = 5;
                button.targetGraphic.color = selected ? WindHillUiKit.SelectedTab : Color.white;
            }
            else button.targetGraphic.color = selected ? Pale : Paper;
            button.GetComponentInChildren<Text>().color = Ink;
        }

        [ContextMenu("Rebuild Color Layout")]
        public void Build()
        {
            if (uiKit == null) uiKit = Resources.Load<WindHillUiKit>("WindHill/UI/UiKit");
            if (uiKit == null) throw new System.InvalidOperationException("Create the UI kit with Pickup Arrow > Build Color UI Layout first.");
            var old = transform.Find("Wind Hill UI");
            if (old != null)
            {
                if (Application.isPlaying) Destroy(old.gameObject); else DestroyImmediate(old.gameObject);
            }
            bound = false;
            font = uiKit.Font;
            var canvasObject = new GameObject("Wind Hill UI", typeof(RectTransform), typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
            canvasObject.transform.SetParent(transform, false);
            var canvas = canvasObject.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = 10;
            var scaler = canvasObject.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(720, 1280);
            scaler.matchWidthOrHeight = 0.5f;
            safeArea = Box("Safe Area", canvasObject.transform, 0, 0, 1, 1);
            homePage = Page("01 Hill", safeArea, new Color32(184, 205, 185, 255));
            Title("Location", homePage.transform, "나의 바람언덕", .05f, .86f, .95f, .995f, 34);
            ArtBlock("Landscape", homePage.transform, "바람언덕\n\n큰 나무 · 우체통 · 풍차\n\n배경 리소스 영역", .06f, .35f, .94f, .85f, Green, Paper, 28);
            Button("MyLetter", homePage.transform, "내 편지 보기", .60f, .38f, .89f, .44f, Pale);
            homeMessage = Block("Notice", homePage.transform, "우체통에 편지 한 통이 기다리고 있어요.", .06f, .25f, .94f, .34f, Paper, Ink, 24);
            Button("MeetGuest", homePage.transform, "우체통 열기", .10f, .14f, .90f, .23f, Green, true);

            officePage = Page("02 Office", safeArea, Paper);
            Title("Title", officePage.transform, "집무실", .05f, .86f, .95f, .995f, 34);
            ArtBlock("Desk", officePage.transform, "일반 편지를 준비하는 곳\n\n책상 · 편지함 · 잉크\n\n집무실 배경 영역", .06f, .51f, .94f, .85f, Pale, Ink, 28);
            officeSummary = Block("CurrentLetter", officePage.transform, "오래된 친구에게\n일반 퍼즐 · 모든 화살 제거", .06f, .34f, .94f, .48f, Pale, Ink, 26);
            Button("OfficeLetter", officePage.transform, "편지 읽기", .10f, .25f, .90f, .32f, Pale);
            officeStart = Button("OfficeStart", officePage.transform, "일반 퍼즐 시작", .10f, .14f, .90f, .23f, Green, true);
            officeAction = officeStart.GetComponentInChildren<Text>();

            collectionPage = Page("05 My Space", safeArea, Paper);
            Title("Title", collectionPage.transform, "나의 공간", .05f, .875f, .95f, .995f, 34);
            Label("Description", collectionPage.transform, "이야기와 모은 물건을 보관하는 곳", .06f, .82f, .94f, .87f, 22, Ink);
            BuildCollection(collectionPage.transform);

            letterPage = Page("02 Letter", safeArea, Paper);
            letterTitle = Title("Title", letterPage.transform, PickupArrowGame.LetterTitle, .05f, .865f, .95f, .995f, 32);
            ArtBlock("Scene", letterPage.transform, "손님과 이야기\n\n대화 장소 배경 영역", .06f, .53f, .94f, .85f, Pale, Ink, 28);
            if (uiKit.HasSkin) Block("Dialogue Paper", letterPage.transform, "", .02f, .015f, .98f, .53f, Paper, Ink, 20);
            ArtBlock("Portrait", letterPage.transform, "인물", .06f, .31f, .38f, .52f, Green, Paper, 24);
            letterBody = Label("Body", letterPage.transform, "네가 차려 주던 아침이 생각나.\n여긴 이제 막 봄이야. 너는 잘 지내?", .40f, .32f, .93f, .50f, 25, Ink);
            Block("Goal", letterPage.transform, "편지 준비\n화살을 걷어 편지가 갈 길을 열어요", .08f, .19f, .92f, .29f, Pale, Ink, 24);
            prepare = Button("Prepare", letterPage.transform, "편지 준비하기", .10f, .09f, .90f, .17f, Green, true);
            dispatch = Button("Dispatch", letterPage.transform, "편지 보내기", .10f, .09f, .90f, .17f, Green, true);
            closeLetterLabel = Button("CloseLetter", letterPage.transform, "언덕으로", .24f, .02f, .76f, .075f, Pale).GetComponentInChildren<Text>();

            playPage = new GameObject("03 Puzzle", typeof(RectTransform));
            playPage.transform.SetParent(safeArea, false);
            Stretch((RectTransform)playPage.transform);
            boardPlaceholder = Block("Board Placeholder", playPage.transform, "화살 퍼즐 보드\n\n기존 화살 보드가 표시되는 영역", .04f, .10f, .96f, .87f, Pale, Ink, 28).transform.parent.gameObject;
            playHeader = Box("Header", playPage.transform, 0, .885f, 1, 1);
            var headerImage = playHeader.gameObject.AddComponent<Image>();
            headerImage.sprite = uiKit.PanelSprite; headerImage.type = Image.Type.Sliced; headerImage.color = uiKit.HasSkin ? Color.white : Paper;
            headerImage.pixelsPerUnitMultiplier = 5;
            Title("Title", playHeader, "편지 준비", .04f, .49f, .96f, 1, 30);
            progress = Label("Progress", playHeader, "모든 화살 제거", .04f, .04f, .63f, .46f, 20, Ink);
            Button("Restart", playHeader, "다시 시작", .65f, .08f, .81f, .46f, Pale);
            Button("ReturnHill", playHeader, "집무실", .83f, .08f, .97f, .46f, Pale);
            playFooter = Box("Footer", playPage.transform, 0, 0, 1, .07f);
            var footerImage = playFooter.gameObject.AddComponent<Image>();
            footerImage.sprite = uiKit.PanelSprite; footerImage.type = Image.Type.Sliced; footerImage.color = uiKit.HasSkin ? Color.white : Paper;
            footerImage.pixelsPerUnitMultiplier = 5;
            feedback = Label("Feedback", playFooter, "길이 열린 화살을 눌러 꺼내세요.", .04f, .08f, .69f, .92f, 20, Ink);
            Button("ZoomOut", playFooter, "−", .72f, .12f, .83f, .88f, Pale);
            Button("ZoomIn", playFooter, "+", .85f, .12f, .96f, .88f, Pale);

            resultPage = Page("04 Dispatch", safeArea, Paper);
            resultTitle = Title("Title", resultPage.transform, "발송 준비를 마쳤어요", .05f, .855f, .95f, .995f, 32);
            resultScene = ArtBlock("DispatchScene", resultPage.transform, "편지를 보낼 준비가 됐어요\n\n우체통 · 봉투 · 바람 영역", .06f, .46f, .94f, .84f, Pale, Ink, 28);
            resultSummary = Block("Summary", resultPage.transform, "오래된 친구에게\n\n모든 화살을 걷었어요.\n이제 마음을 바람에 실어 보내요.", .08f, .23f, .92f, .43f, Paper, Ink, 26);
            resultAction = Button("ResultDispatch", resultPage.transform, "편지 보내기", .10f, .10f, .90f, .19f, Green, true).GetComponentInChildren<Text>();
            var nav = Box("Navigation", safeArea, 0, 0, 1, .12f);
            var navImage = nav.gameObject.AddComponent<Image>(); navImage.color = Paper; navImage.raycastTarget = false;
            if (uiKit.HasSkin) { navImage.sprite = uiKit.PanelSprite; navImage.type = Image.Type.Sliced; navImage.color = Color.white; }
            navImage.pixelsPerUnitMultiplier = 5;
            navigation = nav.gameObject;
            hillTab = Button("HillTab", nav, "언덕", .04f, .14f, .33f, .88f, Green, true);
            officeTab = Button("OfficeTab", nav, "집무실", .35f, .14f, .65f, .88f, Paper);
            placeTab = Button("PlaceTab", nav, "나의 공간", .67f, .14f, .96f, .88f, Paper);
            SetTabColor(hillTab, true); SetTabColor(officeTab, false); SetTabColor(placeTab, false);
            if (uiKit.HasSkin)
            {
                homePage.transform.Find("Landscape").gameObject.SetActive(false);
                officePage.transform.Find("Desk").gameObject.SetActive(false);
                letterPage.transform.Find("Scene").gameObject.SetActive(false);
                resultPage.transform.Find("DispatchScene").gameObject.SetActive(false);
            }
            if (FindAnyObjectByType<EventSystem>() == null)
                new GameObject("UI Event System", typeof(EventSystem), typeof(StandaloneInputModule)).transform.SetParent(transform, false);
            officePage.SetActive(false); collectionPage.SetActive(false); letterPage.SetActive(false); playPage.SetActive(false); resultPage.SetActive(false);
            dispatch.gameObject.SetActive(false);
            WindHillUiKit.RecordOverrides(canvasObject);
            if (Application.isPlaying) Bind();
        }

        private void BuildCollection(Transform parent)
        {
            var scrollRoot = Box("Collection Scroll", parent, .03f, .14f, .97f, .82f);
            var scroll = scrollRoot.gameObject.AddComponent<ScrollRect>();
            var viewport = Box("Viewport", scrollRoot, 0, 0, 1, 1);
            var hit = viewport.gameObject.AddComponent<Image>(); hit.color = new Color(1, 1, 1, 0);
            viewport.gameObject.AddComponent<RectMask2D>();
            var content = Box("Content", viewport, 0, 1, 1, 1); content.pivot = new Vector2(.5f, 1);
            var column = content.gameObject.AddComponent<VerticalLayoutGroup>();
            column.padding = new RectOffset(20, 20, 10, 20); column.spacing = 16;
            column.childControlWidth = column.childControlHeight = true;
            column.childForceExpandWidth = true; column.childForceExpandHeight = false;
            content.gameObject.AddComponent<ContentSizeFitter>().verticalFit = ContentSizeFitter.FitMode.PreferredSize;
            var heading = Label("StoryHeading", content, "이야기 목록", 0, 0, 1, 1, 28, Ink);
            heading.gameObject.AddComponent<LayoutElement>().preferredHeight = 52;
            var stories = Box("Stories", content, 0, 0, 1, 1);
            var list = stories.gameObject.AddComponent<VerticalLayoutGroup>();
            list.spacing = 12; list.childControlWidth = list.childControlHeight = true;
            list.childForceExpandWidth = true; list.childForceExpandHeight = false;
            heading = Label("ItemHeading", content, "아이템 수집", 0, 0, 1, 1, 28, Ink);
            heading.gameObject.AddComponent<LayoutElement>().preferredHeight = 52;
            var items = Box("Collectibles", content, 0, 0, 1, 1);
            var grid = items.gameObject.AddComponent<ResponsiveCollectionGrid>();
            grid.spacing = new Vector2(12, 12); grid.childAlignment = TextAnchor.UpperLeft;
            var note = Label("PlaceholderNote", content, "가상 배치입니다. 이야기·수집 규칙은 기획 예정입니다.", 0, 0, 1, 1, 20, Ink);
            note.gameObject.AddComponent<LayoutElement>().preferredHeight = 64;
            scroll.viewport = viewport; scroll.content = content; scroll.horizontal = false;
            scroll.movementType = ScrollRect.MovementType.Clamped; scroll.scrollSensitivity = 32;
            var view = parent.gameObject.AddComponent<WindHillCollectionView>();
            view.Configure(uiKit, stories, items);
            view.SetEntries(new[] {
                new CollectionPreviewEntry { Title = "이야기 01 · 제목 미정", Description = "가상 이야기 목록", Status = "준비 중", Illustration = uiKit.PortraitSprite },
                new CollectionPreviewEntry { Title = "이야기 02 · 제목 미정", Description = "가상 이야기 목록", Status = "준비 중", Illustration = uiKit.PortraitSprite }
            }, new[] {
                new CollectionPreviewEntry { Title = "수집품 A", Status = "예시 · 미획득" },
                new CollectionPreviewEntry { Title = "수집품 B", Status = "예시 · 미획득" },
                new CollectionPreviewEntry { Title = "수집품 C", Status = "예시 · 미획득" }
            });
        }

        private static RectTransform Box(string name, Transform parent, float x0, float y0, float x1, float y1)
        {
            var rect = new GameObject(name, typeof(RectTransform)).GetComponent<RectTransform>();
            rect.SetParent(parent, false);
            rect.anchorMin = new Vector2(x0, y0); rect.anchorMax = new Vector2(x1, y1);
            rect.offsetMin = rect.offsetMax = Vector2.zero;
            return rect;
        }
        private static void Stretch(RectTransform rect)
        { rect.anchorMin = Vector2.zero; rect.anchorMax = Vector2.one; rect.offsetMin = rect.offsetMax = Vector2.zero; }
        private GameObject Page(string name, Transform parent, Color color)
        {
            var rect = Box(name, parent, 0, 0, 1, 1);
            ArtBlock("Background", rect, "", 0, 0, 1, 1, color, Ink, 24);
            if (uiKit.HasSkin)
            {
                var background = rect.Find("Background").GetComponent<UiArtworkSlot>();
                background.SetSprite(name == "02 Office" ? uiKit.OfficeBackground :
                    name == "05 My Space" ? uiKit.PanelSprite : uiKit.HillBackground);
            }
            return rect.gameObject;
        }
        private Text Label(string name, Transform parent, string value, float x0, float y0, float x1, float y1, int size, Color color)
        {
            var text = WindHillUiKit.Create(uiKit.TextPrefab, parent, name).GetComponent<Text>();
            Position((RectTransform)text.transform, x0, y0, x1, y1);
            StyleText(text, value, size, color);
            return text;
        }
        private void StyleText(Text text, string value, int size, Color color)
        {
            text.font = font; text.text = value; text.fontSize = size; text.color = color;
            text.alignment = TextAnchor.MiddleCenter;
            text.resizeTextForBestFit = true; text.resizeTextMinSize = 14; text.resizeTextMaxSize = size;
            text.raycastTarget = false;
        }
        private Text Block(string name, Transform parent, string value, float x0, float y0, float x1, float y1, Color color, Color ink, int size)
        {
            var panel = WindHillUiKit.Create(uiKit.PanelPrefab, parent, name);
            Position((RectTransform)panel.transform, x0, y0, x1, y1);
            panel.GetComponent<Image>().color = uiKit.HasSkin ? Color.white : color;
            var text = panel.GetComponentInChildren<Text>(true); StyleText(text, value, size, ink);
            return text;
        }
        private Text Title(string name, Transform parent, string value, float x0, float y0, float x1, float y1, int size)
        {
            if (uiKit.TitlePlaquePrefab == null) return Block(name, parent, value, x0, y0, x1, y1, Paper, Ink, size);
            var plaque = WindHillUiKit.Create(uiKit.TitlePlaquePrefab, parent, name);
            Position((RectTransform)plaque.transform, x0, y0, x1, y1);
            var text = plaque.GetComponentInChildren<Text>(true);
            StyleText(text, value, size, Ink);
            return text;
        }
        private Text ArtBlock(string name, Transform parent, string value, float x0, float y0, float x1, float y1, Color color, Color ink, int size)
        {
            var slot = WindHillUiKit.Create(uiKit.ArtworkPrefab, parent, name).GetComponent<UiArtworkSlot>();
            Position((RectTransform)slot.transform, x0, y0, x1, y1);
            slot.GetComponent<Image>().color = color;
            StyleText(slot.Placeholder, value, size, ink);
            if (uiKit.HasSkin && name == "Portrait") { slot.SetSprite(uiKit.PortraitSprite); slot.SetSizing(UiArtworkSlot.Sizing.Contain); }
            return slot.Placeholder;
        }
        private Button Button(string name, Transform parent, string value, float x0, float y0, float x1, float y1, Color color, bool primary = false)
        {
            var button = WindHillUiKit.Create(uiKit.ButtonPrefab, parent, name).GetComponent<Button>();
            Position((RectTransform)button.transform, x0, y0, x1, y1);
            if (uiKit.HasSkin)
            {
                ((Image)button.targetGraphic).sprite = primary ? uiKit.ButtonSprite : uiKit.PanelSprite;
                ((Image)button.targetGraphic).pixelsPerUnitMultiplier = primary ? 6 : 5;
            }
            button.targetGraphic.color = uiKit.HasSkin ? Color.white : color;
            StyleText(button.GetComponentInChildren<Text>(true), value, primary ? 28 : 22, primary ? Paper : Ink);
            return button;
        }
        private static void Position(RectTransform rect, float x0, float y0, float x1, float y1)
        {
            rect.anchorMin = new Vector2(x0, y0); rect.anchorMax = new Vector2(x1, y1);
            rect.offsetMin = rect.offsetMax = Vector2.zero;
        }
    }
}
