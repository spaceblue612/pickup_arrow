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
            if (!args.Contains("--smoke-test")) return;
            var runner = new GameObject("Player verification").AddComponent<PlayerSmoke>();
            int index = Array.IndexOf(args, "--smoke-output");
            runner.output = index >= 0 && index + 1 < args.Length ? args[index + 1] : Path.Combine(Application.temporaryCachePath, "pickup-arrow-smoke");
            Directory.CreateDirectory(runner.output);
            Application.logMessageReceived += runner.CaptureError;
            runner.StartCoroutine(runner.Run());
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
        private IEnumerator Run()
        {
            yield return null;
            var game = FindAnyObjectByType<PickupArrowGame>();
            if (!Check(game != null && game.IsHillLanding && game.LoadError == "" &&
                !game.StartLetterPuzzle() && !game.SendLetter(), "Main opens on Wind Hill and an unprepared letter cannot be sent")) yield break;
            yield return Capture("home");
            game.ShowHillPanel(PickupArrowGame.HillPanel.Satchel);
            if (!Check(game.OpenPanel == PickupArrowGame.HillPanel.Satchel &&
                !game.StartLetterPuzzle(), "The apprentice's own letter can be read without starting work")) yield break;
            yield return Capture("satchel");
            game.ShowHillPanel(PickupArrowGame.HillPanel.None);
            game.ShowHillPanel(PickupArrowGame.HillPanel.Mailbox);
            yield return Capture("first-letter");
            if (!Check(game.StartLetterPuzzle() && !game.IsHome && game.Board.ActiveStageId == "FIRST-LETTER",
                "Opening the mailbox letter leads to its authored puzzle")) yield break;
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
            if (!Check(game.Board.Phase == BoardPhase.Complete && game.ActiveExtractionCount == 0 &&
                game.LetterState == PickupArrowGame.LetterProgress.Ready,
                "Finishing the required puzzle prepares the letter after its animations finish")) yield break;
            yield return Capture("complete");
            game.ReloadHome();
            if (!Check(game.IsHillLanding && game.LetterState == PickupArrowGame.LetterProgress.Ready && !game.SendLetter(),
                "A prepared letter survives leaving the puzzle and waits in the mailbox")) yield break;
            game.ShowHillPanel(PickupArrowGame.HillPanel.Mailbox);
            if (!Check(!game.StartLetterPuzzle(), "Returning to the mailbox does not reset a prepared letter")) yield break;
            yield return Capture("letter-ready");
            if (!Check(game.SendLetter() && game.IsHillLanding && game.OpenPanel == PickupArrowGame.HillPanel.None &&
                game.LetterState == PickupArrowGame.LetterProgress.Sent, "Sending the letter returns to Wind Hill and records dispatch")) yield break;
            yield return new WaitForSecondsRealtime(HillWindmill.FlightDuration / 2);
            yield return Capture("letter-in-flight");
            yield return new WaitForSecondsRealtime(HillWindmill.FlightDuration / 2 + 0.7f);
            float timeSinceDispatch = Time.unscaledTime - game.DispatchTime;
            if (!Check(HillWindmill.DegreesPerSecond(true, 0) == HillWindmill.DegreesPerSecond(false, 0) &&
                HillWindmill.DegreesPerSecond(true, timeSinceDispatch) > HillWindmill.DegreesPerSecond(false, 0),
                "The windmill speeds up when the wind returns after dispatch")) yield break;
            yield return Capture("wind-returns");
            game.ShowHillPanel(PickupArrowGame.HillPanel.Mailbox);
            if (!Check(!game.SendLetter() && !game.StartLetterPuzzle(), "A sent letter can be read again and cannot be sent twice")) yield break;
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
