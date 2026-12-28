#if DEVELOPMENT_BUILD || UNITY_EDITOR
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using PickupArrow.Core;
using UnityEngine;

namespace PickupArrow.Runtime
{
    // Only development builds expose this opt-in, unattended player verification.
    public sealed class PlayerSmoke : MonoBehaviour
    {
        private readonly List<string> checks = new List<string>();
        private string output;
        private string failure;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void Launch()
        {
            string[] args = Environment.GetCommandLineArgs();
            if (!args.Contains("--smoke-test") && !args.Contains("--legacy-smoke-test")) return;
            Application.runInBackground = true;
            var runner = new GameObject("Player verification").AddComponent<PlayerSmoke>();
            int index = Array.IndexOf(args, "--smoke-output");
            runner.output = index >= 0 && index + 1 < args.Length ? args[index + 1] : Path.Combine(Application.temporaryCachePath, "pickup-arrow-smoke");
            Directory.CreateDirectory(runner.output);
            Application.logMessageReceived += runner.CaptureError;
            runner.StartCoroutine(args.Contains("--legacy-smoke-test") ? runner.Run() : runner.RunWind());
        }
        private void CaptureError(string condition, string trace, LogType type)
        {
            if (type == LogType.Error || type == LogType.Exception || type == LogType.Assert) failure = condition + "\n" + trace;
        }
        private bool Check(bool condition, string label)
        {
            if (!condition) { failure = label; Finish(false); return false; }
            checks.Add(label); Debug.Log("SMOKE PASS " + label); return true;
        }
        private IEnumerator Capture(string name)
        {
            yield return new WaitForEndOfFrame();
            string path = Path.Combine(output, name + ".png");
            ScreenCapture.CaptureScreenshot(path);
            yield return new WaitForSecondsRealtime(0.15f);
        }
        private IEnumerator RunWind()
        {
            yield return null;
            var ui = FindAnyObjectByType<WindJourney>();
            if (!Check(ui != null, "V1 starts in Main")) yield break;
            string[] scenes = { "hill", "office", "puzzle", "recovery", "success", "terrace", "library", "settings", "reset-confirm", "reset-first" };
            for (int step = 0; step < scenes.Length; step++)
            {
                try { ui.SmokeStep(step); }
                catch (Exception ex) { failure = ex.ToString(); }
                if (!Check(failure == null, failure ?? scenes[step])) yield break;
                yield return Capture(scenes[step]);
            }
            Finish(failure == null);
        }

        private IEnumerator Run()
        {
            yield return null;
            var game = FindAnyObjectByType<PickupArrowGame>();
            if (!Check(game != null && game.IsHillLanding && game.LoadError == "" &&
                !game.StartLetterPuzzle() && !game.SendLetter(), "Main opens on Wind Hill and an unprepared letter cannot be sent")) yield break;
            yield return Capture("home");
            var ui = game.GetComponent<WindHillLayout>();
            if (!Check(ui != null, "Main uses the color-only uGUI layout")) yield break;
            ui.GetComponentsInChildren<UnityEngine.UI.Button>(true).First(button => button.name == "MyLetter").onClick.Invoke();
            if (!Check(game.OpenPanel == PickupArrowGame.HillPanel.Satchel &&
                !game.StartLetterPuzzle(), "The apprentice's own letter can be read without starting work")) yield break;
            yield return Capture("satchel");
            ui.GetComponentsInChildren<UnityEngine.UI.Button>(true).First(button => button.name == "CloseLetter").onClick.Invoke();
            ui.GetComponentsInChildren<UnityEngine.UI.Button>(true).First(button => button.name == "PlaceTab").onClick.Invoke();
            yield return null;
            var collection = ui.GetComponentInChildren<WindHillCollectionView>();
            if (!Check(collection != null && collection.gameObject.activeInHierarchy, "My Space opens its collection view")) yield break;
            var previewEntries = Enumerable.Range(1, 12).Select(index => new CollectionPreviewEntry {
                Title = "가상 이야기 " + index, Description = "동적 목록 확인", Status = "준비 중"
            }).ToArray();
            collection.SetEntries(previewEntries, previewEntries.Take(8));
            yield return null;
            Canvas.ForceUpdateCanvases();
            var collectionScroll = collection.GetComponentInChildren<UnityEngine.UI.ScrollRect>();
            if (!Check(collection.StoryList.childCount == 12 && collection.ItemGrid.childCount == 8 &&
                collectionScroll.content.rect.height > collectionScroll.viewport.rect.height,
                "Runtime card rebuilding grows the scroll content and removes old entries")) yield break;
            collectionScroll.verticalNormalizedPosition = 1;
            float contentTop = collectionScroll.content.anchoredPosition.y;
            collectionScroll.verticalNormalizedPosition = 0;
            if (!Check(collectionScroll.content.anchoredPosition.y > contentTop, "Runtime collection can scroll to its final entries")) yield break;
            ui.GetComponentsInChildren<UnityEngine.UI.Button>(true).First(button => button.name == "OfficeTab").onClick.Invoke();
            yield return null;
            if (!Check(ui.transform.Find("Wind Hill UI/Safe Area/02 Office").gameObject.activeSelf &&
                !ui.transform.Find("Wind Hill UI/Safe Area/01 Hill").gameObject.activeSelf,
                "The center tab opens a separate office instead of the hill")) yield break;
            yield return Capture("office");
            ui.GetComponentsInChildren<UnityEngine.UI.Button>(true).First(button => button.name == "OfficeStart").onClick.Invoke();
            if (!Check(!game.IsHome && game.Board.ActiveStageId == "FIRST-LETTER", "Office starts the general puzzle")) yield break;
            ui.GetComponentsInChildren<UnityEngine.UI.Button>(true).First(button => button.name == "ReturnHill").onClick.Invoke();
            yield return null;
            if (!Check(game.IsHome && ui.transform.Find("Wind Hill UI/Safe Area/02 Office").gameObject.activeSelf,
                "Leaving the puzzle returns to the office")) yield break;
            ui.GetComponentsInChildren<UnityEngine.UI.Button>(true).First(button => button.name == "OfficeLetter").onClick.Invoke();
            yield return Capture("first-letter");
            ui.GetComponentsInChildren<UnityEngine.UI.Button>(true).First(button => button.name == "CloseLetter").onClick.Invoke();
            ui.GetComponentsInChildren<UnityEngine.UI.Button>(true).First(button => button.name == "OfficeStart").onClick.Invoke();
            if (!Check(!game.IsHome && game.Board.ActiveStageId == "FIRST-LETTER",
                "Office starts the puzzle without requiring a letter")) yield break;
            if (!Check(game.MotionSettings != null && Mathf.Abs(game.MotionSettings.SpeedMultiplier - 1.2f) < 0.001f,
                "Scene Inspector applies 1.2x arrow movement")) yield break;
            yield return null;
            int count = game.Board.Remaining.Count;
            if (!Check(game.BoardRenderer != null && game.BoardRenderer.ArrowObjectCount == count,
                "Every arrow has a reusable native renderer GameObject")) yield break;
            var blocked = game.Board.Remaining.FirstOrDefault(a => !PathRule.Evaluate(a.Id, game.Board.Remaining, game.Board.GridSize).IsExtractable);
            if (blocked != null && !Check(game.SelectArrow(blocked.Id) == "blocked" && game.Board.Remaining.Count == count, "Blocked selection preserves board")) yield break;
            var clear = game.Board.Remaining.First(a => PathRule.Evaluate(a.Id, game.Board.Remaining, game.Board.GridSize).IsExtractable);
            var spectator = game.Board.Remaining.FirstOrDefault(a => a.Id != clear.Id && a.Id != blocked?.Id);
            var stationaryGraphic = spectator == null ? null : game.BoardRenderer.GetArrow(spectator.Id);
            int stationaryBuilds = stationaryGraphic == null ? 0 : stationaryGraphic.GeometryBuildCount;
            int paperBuilds = game.BoardRenderer.BackdropBuildCount;
            if (!Check(game.SelectArrow(clear.Id) == "extraction_requested" && game.ActiveExtractionCount == 1, "Selection starts visible animation")) yield break;
            yield return Capture("extraction");
            if (!Check(stationaryGraphic == null || stationaryGraphic.GeometryBuildCount == stationaryBuilds,
                "Animating an arrow does not rebuild stationary arrow geometry")) yield break;
            if (!Check(game.BoardRenderer.BackdropBuildCount == paperBuilds,
                "Animating an arrow does not rebuild background geometry")) yield break;
            if (!Check(game.StartStage(0) && game.ActiveExtractionCount == 0, "Restart cancels moving arrows")) yield break;
            yield return new WaitForSecondsRealtime(0.5f);
            if (!Check(game.Board.Remaining.Count == count, "Old animations cannot mutate restarted stage")) yield break;
            yield return Capture("board");
            game.Viewport.Pan(Vector2.one * 100000);
            if (!Check(Vector2.Distance(game.Viewport.ToScreen(Vector2Int.one), game.Viewport.PlayRect.center) < 0.001f,
                "Left and top edge cells pan to center")) yield break;
            yield return Capture("pan-left-top");
            game.Viewport.Pan(-Vector2.one * 100000);
            if (!Check(Vector2.Distance(game.Viewport.ToScreen(game.Board.GridSize), game.Viewport.PlayRect.center) < 0.001f,
                "Right and bottom edge cells pan to center")) yield break;
            yield return Capture("pan-right-bottom");
            game.StartStage(0);
            float deadline = Time.realtimeSinceStartup + 45;
            int previousStage = -1;
            while (game.Board.Phase != BoardPhase.Complete && Time.realtimeSinceStartup < deadline)
            {
                if (game.StageIndex != previousStage)
                { previousStage = game.StageIndex; checks.Add("Playing stage " + (previousStage + 1)); }
                for (int i = 0; i < 24 && game.Board.Phase == BoardPhase.Ready; i++)
                {
                    var available = game.Board.Remaining.FirstOrDefault(a => PathRule.Evaluate(a.Id, game.Board.Remaining, game.Board.GridSize).IsExtractable);
                    if (available == null) { failure = "No solvable move"; Finish(false); yield break; }
                    game.SelectArrow(available.Id);
                }
                yield return null;
            }
            if (!Check(game.Mode == PickupArrowGame.OfficeMode.Success && game.ActiveExtractionCount == 0,
                "Finishing all animations opens success and waits for player choice")) yield break;
            yield return Capture("success");
            game.ContinueOffice();
            if (!Check(game.Mode == PickupArrowGame.OfficeMode.StoryClear, "Final success opens story completion")) yield break;
            yield return Capture("story-clear");
            game.ContinueOffice();
            if (!Check(game.IsHome && game.StoryFinished, "Story completion returns to office with progress")) yield break;
            yield return Capture("office-complete");
            Finish(failure == null);
        }
        private void Finish(bool ok)
        {
            Application.logMessageReceived -= CaptureError;
            File.WriteAllText(Path.Combine(output, "results.json"), Json.Stringify(new Dictionary<string, object> {
                ["unity"] = Application.unityVersion, ["passed"] = ok, ["checks"] = checks, ["error"] = failure
            }));
            Debug.Log("PLAYER SMOKE " + (ok ? "PASSED" : "FAILED") + ": " + output);
            Application.Quit(ok ? 0 : 1);
        }
    }
}
#endif
