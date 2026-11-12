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
            if (!Check(game != null && game.IsHome && game.LoadError == "", "Home loads stage catalog")) yield break;
            yield return Capture("home");
            if (!Check(game.StartStage(0), "First stage starts")) yield break;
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
            if (!Check(game.Board.Phase == BoardPhase.Complete && game.ActiveExtractionCount == 0, "All stages advance and finish after visual completion")) yield break;
            yield return Capture("complete");
            game.ReloadHome();
            if (!Check(game.IsHome && game.LoadError.Length == 0, "Return home and reload catalog")) yield break;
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
