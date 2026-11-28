using UnityEngine;

namespace PickupArrow.Runtime
{
    internal sealed class WindHillLanding
    {
        internal static readonly Color Paper = new Color32(249, 242, 220, 255);
        internal static readonly Color Ink = new Color32(39, 64, 49, 255);
        private static readonly Color Green = new Color32(44, 86, 65, 255);
        private static readonly Color LightGreen = new Color32(226, 235, 209, 255);
        private static readonly Color Muted = new Color32(84, 99, 75, 255);
        private static readonly Color Sky = new Color32(181, 206, 187, 255);
        private readonly Texture2D landscape = Resources.Load<Texture2D>("WindHill/FloatingHillBackdrop");
        internal readonly Font Font = Resources.Load<Font>("WindHill/KoreanUI");
        private readonly HillWindmill windmill = new HillWindmill();
        private GUIStyle heading, label, description, letterBody, button;

        internal static Rect SafeRect(float scale)
        {
            Rect safe = Screen.safeArea;
            return new Rect(safe.x / scale, (Screen.height - safe.yMax) / scale, safe.width / scale, safe.height / scale);
        }

        internal void Draw(Vector2 size, Rect safe, PickupArrowGame game)
        {
            InitializeStyles();
            var screen = new Rect(Vector2.zero, size);
            Rounded(screen, Sky, 0);
            float pictureWidth = Mathf.Min(size.x, Mathf.Max(720, size.y * 0.72f));
            var picture = new Rect((size.x - pictureWidth) * 0.5f, 0, pictureWidth, size.y);
            if (landscape != null) GUI.DrawTexture(picture, landscape, ScaleMode.ScaleAndCrop);
            float imageWidth = landscape == null ? picture.width :
                Mathf.Max(picture.width, picture.height * landscape.width / landscape.height);
            float imageHeight = landscape == null ? picture.height : imageWidth * landscape.height / landscape.width;
            var imageCenter = picture.center;
            Vector2 mailbox = imageCenter + new Vector2(-0.245f * imageWidth, 0.015f * imageHeight);
            Vector2 mill = imageCenter + new Vector2(0.3f * imageWidth, -0.346f * imageHeight);
            bool sent = game.LetterState == PickupArrowGame.LetterProgress.Sent;
            float sinceDispatch = Time.unscaledTime - game.DispatchTime;
            float sailRadius = Mathf.Min(imageWidth * 0.18f, Mathf.Max(54, mill.y - 12));
            windmill.Draw(mill, mailbox, sailRadius, sent, sinceDispatch);

            var location = new Rect(safe.center.x - 132, safe.y + 38, 264, 80);
            Rounded(location, Paper, 26);
            GUI.Label(location, "바람언덕", heading);

            var modal = game.OpenPanel;
            if (modal != PickupArrowGame.HillPanel.None)
            {
                Rounded(screen, new Color32(29, 48, 38, 150), 0);
                DrawLetter(safe, game, modal);
                return;
            }

            // Position the mailbox label in image space so it follows the painted postbox when cropped.
            var postbox = new Rect(mailbox.x - 64, mailbox.y - 72, 128, 140);
            var marker = new Rect(mailbox.x - 71, mailbox.y + 84, 142, 56);
            bool selectedMailbox = GUI.Button(postbox, GUIContent.none, GUIStyle.none);
            if (DrawButton(marker, "우체통", true) || selectedMailbox)
                game.ShowHillPanel(PickupArrowGame.HillPanel.Mailbox);

            Vector2 satchel = imageCenter + new Vector2(-0.086f * imageWidth, 0.046f * imageHeight);
            if (GUI.Button(new Rect(satchel.x - 40, satchel.y - 35, 90, 80), GUIContent.none, GUIStyle.none))
                game.ShowHillPanel(PickupArrowGame.HillPanel.Satchel);

            var panel = BottomCard(safe, 234);
            DrawPaper(panel);
            bool ready = game.LetterState == PickupArrowGame.LetterProgress.Ready;
            string title = sent ? "첫 편지를 보냈어요" : ready ? "편지를 보낼 준비가 됐어요" : "보내지 못한 편지 한 통";
            GUI.Label(new Rect(panel.x + 30, panel.y + 21, panel.width - 60, 54), title, label);
            string summary = sent ? (sinceDispatch >= HillWindmill.FlightDuration ?
                "돌아온 바람이 풍차를 다시 돌려요." : "편지가 바람을 타고 떠나요.") :
                ready ? PickupArrowGame.LetterTitle : "풍차의 바람이 약해 편지가 우체통에 남아 있어요.";
            GUI.Label(new Rect(panel.x + 30, panel.y + 79, panel.width - 60, 40), summary, description);
            float width = (panel.width - 76) * 0.5f;
            if (DrawButton(new Rect(panel.x + 30, panel.y + 142, width, 62), "우체통 열기", true))
                game.ShowHillPanel(PickupArrowGame.HillPanel.Mailbox);
            if (DrawButton(new Rect(panel.x + 46 + width, panel.y + 142, width, 62), "내 편지 보기"))
                game.ShowHillPanel(PickupArrowGame.HillPanel.Satchel);
        }

        private void DrawLetter(Rect safe, PickupArrowGame game, PickupArrowGame.HillPanel modal)
        {
            bool mailbox = modal == PickupArrowGame.HillPanel.Mailbox;
            var panel = BottomCard(safe, 430);
            DrawPaper(panel);
            float left = panel.x + 32, width = panel.width - 64;
            GUI.Label(new Rect(left, panel.y + 28, width - 80, 58),
                mailbox ? PickupArrowGame.LetterTitle : "가방 앞주머니의 편지", label);
            if (DrawButton(new Rect(panel.xMax - 104, panel.y + 30, 72, 52), "닫기"))
                game.ShowHillPanel(PickupArrowGame.HillPanel.None);

            bool sent = game.LetterState == PickupArrowGame.LetterProgress.Sent;
            string context = mailbox ? (sent ? "보낸 편지" : "보낼 편지") : "내 앞으로 온 편지  ·  보낸 사람을 알 수 없음";
            GUI.Label(new Rect(left, panel.y + 91, width, 38), context, description);
            string body = mailbox ?
                "네가 차려 주던 아침이 생각나.\n여긴 이제 막 봄이야. 너는 잘 지내?" :
                "봉투에는 내 이름만 남아 있다.\n…언젠가 이 바람이 닿는 곳에서, 다시 만나자.";
            Rounded(new Rect(left, panel.y + 143, width, 140), new Color32(244, 231, 193, 255), 14);
            GUI.Label(new Rect(left + 18, panel.y + 156, width - 36, 122), body, letterBody);

            if (!mailbox)
            {
                GUI.Label(new Rect(left, panel.y + 306, width, 75), "바람이 멀리 닿으면 그 사람을 찾을 수 있을까?", letterBody);
                return;
            }

            if (sent)
            {
                GUI.Label(new Rect(left, panel.y + 304, width, 74), "편지를 띄웠어요. 돌아온 바람이 풍차를 다시 돌려요.", letterBody);
                return;
            }

            var action = new Rect(left, panel.y + 340, width, 62);
            if (game.LetterState == PickupArrowGame.LetterProgress.Ready)
            {
                GUI.Label(new Rect(left, panel.y + 288, width, 41), "편지가 떠날 길을 열었어요.", description);
                if (DrawButton(action, "편지 보내기", true)) game.SendLetter();
                return;
            }

            bool unavailable = game.LoadError.Length > 0;
            GUI.Label(new Rect(left, panel.y + 288, width, 41),
                unavailable ? "퍼즐을 불러오지 못했어요." : "모든 화살을 걷어 편지가 갈 길을 열어요.", description);
            if (DrawButton(action, unavailable ? "다시 불러오기" : "발송 준비하기", true))
            {
                if (unavailable) game.ReloadHome();
                else game.StartLetterPuzzle();
            }
        }

        private static Rect BottomCard(Rect safe, float height)
        {
            float width = Mathf.Min(610, safe.width - 72);
            return new Rect(safe.center.x - width * 0.5f, safe.yMax - height - 44, width, height);
        }

        private static void DrawPaper(Rect panel)
        {
            Rounded(new Rect(panel.x, panel.y + 8, panel.width, panel.height), new Color32(29, 48, 30, 95), 25);
            Rounded(panel, Paper, 25);
        }

        internal bool DrawButton(Rect rect, string text, bool primary = false)
        {
            InitializeStyles();
            bool hovered = rect.Contains(Event.current.mousePosition);
            Color color = primary ? Green : LightGreen;
            Rounded(rect, hovered ? Color.Lerp(color, primary ? Color.white : Green, 0.12f) : color, 15);
            Color foreground = primary ? Color.white : Ink;
            button.normal.textColor = foreground;
            button.hover.textColor = foreground;
            button.active.textColor = foreground;
            button.focused.textColor = foreground;
            return GUI.Button(rect, text, button);
        }

        internal static void Rounded(Rect rect, Color color, float radius)
        {
            if (Event.current.type == EventType.Repaint)
                GUI.DrawTexture(rect, Texture2D.whiteTexture, ScaleMode.StretchToFill, true, 0, color, 0f, radius);
        }

        private void InitializeStyles()
        {
            if (heading != null) return;
            heading = new GUIStyle(GUI.skin.label) {
                font = Font, fontSize = 40, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleCenter
            };
            heading.normal.textColor = Ink;
            label = new GUIStyle(heading) { alignment = TextAnchor.MiddleLeft, fontSize = 33, padding = new RectOffset() };
            description = new GUIStyle(label) { fontStyle = FontStyle.Normal, fontSize = 24 };
            description.normal.textColor = Muted;
            letterBody = new GUIStyle(description) {
                fontSize = 27, wordWrap = true, alignment = TextAnchor.UpperLeft
            };
            letterBody.normal.textColor = Ink;
            button = new GUIStyle(heading) { fontSize = 25 };
        }
    }
}
