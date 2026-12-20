using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using PickupArrow.Core;
using UnityEditor;
using UnityEngine;

namespace PickupArrow.Editor
{
    public static class RegressionSuite
    {
        private static int assertions;
        private static readonly List<string> passed = new List<string>();
        private static readonly List<string> failed = new List<string>();

        [MenuItem("Pickup Arrow/Run Regression Tests")]
        public static void Run()
        {
            assertions = 0; passed.Clear(); failed.Clear();
            Check("Catalog and legacy parity", CatalogParity);
            Check("Published stages load and clear", PublishedCatalog);
            Check("V1 campaign, economy, save recovery and authoring", () => WindChecks.Run(Expect));
            Check("Blocked and self-blocked rays", Rays);
            Check("State transitions and concurrent extraction", Concurrent);
            Check("Invalid stages and atomic load", Validation);
            Check("Strict JSON and round trip", JsonContract);
            Check("Pointer release, drag and zoom", Viewport);
            Check("All board edges can reach the center", PanMargins);
            Check("Long hold guide, release suppression and pan", HoldGuide);
            Check("Bent extraction follows its route", Motion);
            Check("Swept translation and reshape", Edits);
            Check("Seeded generation is valid and solvable", Generation);
            Check("Generator cancellation preserves source", Cancellation);
            Check("Atomic save, backup and invalid bundle protection", FileSave);
            Check("Original audio resources", Audio);
            Check("Inspector motion speed and scene wiring", MotionSettings);
            Check("Wind Hill scene and archived stage selector", WindHillScene);
            Check("Office hearts, failure, success and story completion", OfficeModes);
            Check("Office tab opens the general puzzle and supports return", OfficeNavigation);
            Check("Reusable UI parts, collection growth and responsive grid", ComposableUi);
            Check("Storybook artwork is connected to the playable UI", StorybookSkin);
            Check("Movement path reuses its buffer without allocations", MotionBuffer);
            Check("Native arrow renderers reuse objects and static geometry", NativeRenderer);
            string path = ResultPath("/tmp/pickup-arrow-unity-tests.json");
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(path)));
            File.WriteAllText(path, Json.Stringify(new Dictionary<string, object> {
                ["unity"] = Application.unityVersion, ["assertions"] = assertions, ["passed"] = passed, ["failed"] = failed
            }));
            Debug.Log($"Pickup Arrow regression: {passed.Count}/{passed.Count + failed.Count} suites, {assertions} assertions. Results: {path}");
            if (failed.Count > 0) throw new Exception(string.Join("\n", failed));
            ProjectSetup.EnsureProject();
        }
        public static string ResultPath(string fallback)
        {
            var args = Environment.GetCommandLineArgs();
            int index = Array.IndexOf(args, "-resultsPath");
            return index >= 0 && index + 1 < args.Length ? args[index + 1] : fallback;
        }
        private static void Check(string name, Action test)
        {
            try { test(); passed.Add(name); Debug.Log("PASS " + name); }
            catch (Exception ex) { failed.Add(name + ": " + ex.Message); Debug.LogError("FAIL " + name + ": " + ex); }
        }
        private static void Expect(bool condition, string message)
        { assertions++; if (!condition) throw new Exception(message); }
        private static ArrowData Arrow(string id, string direction, params Vector2Int[] cells) => new ArrowData {
            Id = id, Direction = direction, Head = cells[0], Cells = cells.ToList()
        };
        private static StageData Fixture() => new StageData { Id = "TEST", GridSize = new Vector2Int(9, 9), Arrows = new List<ArrowData> {
            Arrow("A", "UP", new Vector2Int(2,2), new Vector2Int(2,3)),
            Arrow("B", "LEFT", new Vector2Int(2,1), new Vector2Int(3,1)),
            Arrow("C", "UP", new Vector2Int(5,2), new Vector2Int(5,3)),
            Arrow("D", "LEFT", new Vector2Int(5,1), new Vector2Int(6,1))
        } };
        private static void CatalogParity()
        {
            string text = File.ReadAllText("Assets/PickupArrow/Editor/Fixtures/legacy-stages.json");
            var stages = StageCodec.DecodeBundle(text);
            var oracle = StageCodec.Array(StageCodec.Object(Json.Parse(File.ReadAllText("Assets/PickupArrow/Editor/Fixtures/legacy-analysis.json")))["stages"]);
            Expect(stages.Count == oracle.Count, "Stage count preserved");
            foreach (var stage in stages)
            {
                var expected = StageCodec.Object(StageCodec.Object(oracle.First(o => StageCodec.Text(StageCodec.Object(o)["id"]) == stage.Id))["analysis"]);
                var analysis = DependencyAnalyzer.Analyze(stage);
                Expect(analysis.HasCompleteSolution == (bool)expected["has_complete_solution"], stage.Id + " solvability matches Godot");
                Expect(analysis.DependencyDepth == StageCodec.Integer(expected["dependency_depth"]), stage.Id + " dependency depth");
                Expect(analysis.EdgeCount == StageCodec.Integer(expected["edge_count"]), stage.Id + " edge count");
                Expect(analysis.Solution.SequenceEqual(StageCodec.Array(expected["solution_order"]).Select(StageCodec.Text)), stage.Id + " deterministic solution");
                Expect(analysis.ChoiceCounts.SequenceEqual(StageCodec.Array(expected["choice_counts"]).Select(StageCodec.Integer)), stage.Id + " choice counts");
                foreach (var pair in StageCodec.Object(expected["blockers_by_arrow"]))
                    Expect(analysis.Blockers[pair.Key].SequenceEqual(StageCodec.Array(pair.Value).Select(StageCodec.Text)), stage.Id + " blockers: " + pair.Key);
            }
        }

        private static void PublishedCatalog()
        {
            var stages = StageCodec.DecodeBundle(File.ReadAllText("Assets/Resources/stages.json"));
            foreach (var stage in stages)
            {
                var analysis = DependencyAnalyzer.Analyze(stage);
                Expect(analysis.HasCompleteSolution, stage.Id + " has a complete solution");
                var board = new BoardState();
                Expect(board.Load(stage), "Catalog stage loads");
                foreach (string id in analysis.Solution)
                {
                    Expect(board.Select(id, false, out _) == "extraction_requested", "Solution arrow selectable: " + id);
                    board.CompleteExtraction(id);
                }
                Expect(board.Phase == BoardPhase.Cleared, "Solution clears " + stage.Id);
            }
            Expect(StageCodec.DecodeBundle(StageCodec.EncodeBundle(stages)).Count == stages.Count, "Catalog round trip");
        }
        private static void Rays()
        {
            var stage = Fixture();
            Expect(PathRule.Evaluate("A", stage.Arrows, stage.GridSize).BlockingArrowIds.SequenceEqual(new[] { "B" }), "Head ray blocks");
            Expect(PathRule.Evaluate("B", stage.Arrows, stage.GridSize).IsExtractable, "Side bodies do not block");
            var self = Arrow("SELF", "UP", new Vector2Int(2,2), new Vector2Int(2,3), new Vector2Int(3,3), new Vector2Int(3,2), new Vector2Int(3,1), new Vector2Int(2,1));
            Expect(PathRule.Evaluate("SELF", new[] { self }, stage.GridSize).BlockingArrowIds.SequenceEqual(new[] { "SELF" }), "Own head ray blocks");
            var cyclic = stage.Clone(); cyclic.Arrows = new List<ArrowData> { self };
            Expect(!DependencyAnalyzer.Analyze(cyclic).HasCompleteSolution, "Self cycle is unsolvable");
            Expect(PathRule.Evaluate("missing", stage.Arrows, stage.GridSize).Error.Length > 0, "Missing arrow is rejected");
        }
        private static void Concurrent()
        {
            var board = new BoardState(); var fixture = Fixture();
            Expect(board.Load(fixture), "Load fixture");
            Expect(board.Select("A", true, out _) == "blocked", "Stationary arrow blocks");
            Expect(board.Remaining.Count == 4 && board.Phase == BoardPhase.Ready, "Blocked is non-mutating");
            Expect(board.Select("B", true, out _) == "extraction_requested", "B starts");
            Expect(board.Select("C", true, out _) == "blocked", "Other stationary blockers remain");
            Expect(board.Select("A", true, out _) == "extraction_requested", "A follows departing B");
            Expect(board.Select("D", true, out _) == "extraction_requested", "D starts");
            Expect(board.Select("C", true, out _) == "extraction_requested", "C follows departing D");
            Expect(board.Phase == BoardPhase.Extracting && board.Extracting.Count == 4, "Wait for all animations");
            board.CompleteExtraction("C"); board.CompleteExtraction("A"); board.CompleteExtraction("D");
            Expect(board.Phase != BoardPhase.Cleared, "Out-of-order completion waits");
            Expect(board.CompleteExtraction("B") == "stage_cleared", "Last completion clears");
            Expect(board.CompleteExtraction("B") == "completion_ignored", "Duplicate completion ignored");
            Expect(board.MarkComplete() && board.Phase == BoardPhase.Complete, "Final stage completes");
            board.Load(fixture); board.Select("B", false, out _);
            Expect(board.Select("A", false, out _) == "input_ignored", "Non-immediate selection locks input");
            board.Load(fixture);
            Expect(board.CompleteExtraction("B") == "completion_ignored" && board.Remaining.Count == 4, "Reload cancels old jobs");
        }
        private static void Validation()
        {
            var stage = Fixture(); var board = new BoardState(); board.Load(stage);
            var invalid = stage.Clone(); invalid.Arrows[0].Cells[1] = new Vector2Int(4, 7);
            Expect(!board.Load(invalid) && board.Remaining.Count == 4, "Invalid load preserves board");
            invalid = stage.Clone(); invalid.Arrows[0].Head = Vector2Int.zero;
            Expect(StageValidator.Validate(invalid).Count > 0, "Head mismatch");
            invalid = stage.Clone(); invalid.BlockedCells.Add(stage.Arrows[0].Head);
            Expect(StageValidator.Validate(invalid).Count > 0, "Blocked occupancy");
            invalid = stage.Clone(); invalid.Arrows[1].Id = "A";
            Expect(StageValidator.Validate(invalid).Count > 0, "Duplicate IDs");
            invalid = stage.Clone(); invalid.GridSize = new Vector2Int(999, 999);
            Expect(StageValidator.Validate(invalid).Count > 0, "Oversize grid");
            invalid = stage.Clone(); invalid.Arrows[0].Direction = "DOWN";
            Expect(StageValidator.Validate(invalid).Count > 0, "Head bend");
            invalid = stage.Clone(); invalid.Arrows[0].Cells.Add(invalid.Arrows[0].Head);
            Expect(StageValidator.Validate(invalid).Count > 0, "Self overlap");
        }
        private static void JsonContract()
        {
            foreach (string bad in new[] { "[1,]", "{\"a\":1,}", "{\"a\":1,\"a\":2}", "01", "1e999", "\"bad\ntext\"", "true false" })
            {
                bool rejected = false; try { Json.Parse(bad); } catch (FormatException) { rejected = true; }
                Expect(rejected, "Reject malformed JSON: " + bad);
            }
            string json = StageCodec.EncodeBundle(new[] { Fixture() });
            Expect(StageCodec.DecodeBundle(json)[0].Arrows.Count == 4, "Nested coordinate round trip");
            var root = StageCodec.Object(Json.Parse(json)); root["schema_version"] = 2;
            bool failed = false; try { StageCodec.DecodeBundle(Json.Stringify(root)); } catch (FormatException) { failed = true; }
            Expect(failed, "Reject unsupported schema");
            var raw = StageCodec.Object(Json.Parse(Json.Stringify(StageCodec.EncodeStage(Fixture())))); raw["grid_size"] = new List<object> { 1.5, 9.0 };
            failed = false; try { StageCodec.DecodeStage(raw); } catch (FormatException) { failed = true; }
            Expect(failed, "Fractional coordinate rejected");
            const string text = "화살표\n\"test\"\\";
            Expect((string)Json.Parse(Json.Stringify(text)) == text, "Unicode and escaping");
        }
        private static void Viewport()
        {
            var view = new BoardViewport(); view.Configure(new Vector2Int(20, 15), new Vector2(720,1280));
            Vector2 point = view.PlayRect.center; Vector2Int cell = view.ToCell(point);
            Expect(cell != Vector2Int.zero, "Centered board is selectable");
            view.BeginPointer(point); Expect(view.EndPointer(point), "Tap selects on release");
            view.BeginPointer(point); view.MovePointer(point + Vector2.right * 50); view.MovePointer(point);
            Expect(!view.EndPointer(point), "Drag away and back cannot select");
            view.BeginPointer(point); view.CancelPointer(); Expect(!view.EndPointer(point), "Cancelled pointer ignored");
            Vector2 focusCell = (point - view.Origin) / view.CellSize;
            view.ZoomAt(1.5f, point);
            Expect(Vector2.Distance(focusCell, (point - view.Origin) / view.CellSize) < 0.001f, "Zoom focus stable");
            view.ZoomAt(100, point); Expect(view.Zoom == 2, "Maximum zoom");
            view.ZoomAt(0.001f, point); Expect(view.Zoom == 0.25f, "Minimum zoom");
            Expect(view.ToCell(new Vector2(-1,-1)) == Vector2Int.zero, "Outside play region ignored");
        }
        private static void PanMargins()
        {
            foreach (var grid in new[] { new Vector2Int(20, 15), new Vector2Int(3, 2), Vector2Int.one })
            foreach (float zoom in new[] { 0.25f, 1f, 2f })
            {
                var view = new BoardViewport(); view.Configure(grid, new Vector2(720, 1280));
                Vector2 center = view.PlayRect.center;
                view.ZoomAt(zoom, center);
                view.Pan(Vector2.one * 100000);
                Expect(Vector2.Distance(view.ToScreen(Vector2Int.one), center) < 0.001f, "Left/top edge cells reach center at " + zoom);
                Expect(view.ToCell(center - Vector2.one * view.CellSize) == Vector2Int.zero, "Empty margin is not playable");
                Vector2 origin = view.Origin;
                view.Pan(Vector2.one * 100000);
                Expect(view.Origin == origin, "Cannot move first cells past center");
                view.Pan(-Vector2.one * 100000);
                Expect(Vector2.Distance(view.ToScreen(grid), center) < 0.001f, "Right/bottom edge cells reach center at " + zoom);
                Expect(view.ToCell(center + Vector2.one * view.CellSize) == Vector2Int.zero, "Opposite empty margin is not playable");
                origin = view.Origin;
                view.Pan(-Vector2.one * 100000);
                Expect(view.Origin == origin, "Cannot move last cells past center");
            }
        }
        private static void Motion()
        {
            var arrow = Arrow("BENT", "UP", new Vector2Int(3,3), new Vector2Int(3,4), new Vector2Int(4,4), new Vector2Int(5,4));
            var path = ExtractionPath.Body(arrow, 0.5f);
            Expect(Vector2.Distance(path[0], new Vector2(3,2.5f)) < 0.001f, "Head advances straight");
            Expect(path.Contains(new Vector2(3,4)), "Body retains bend vertex");
            Expect(Vector2.Distance(path[path.Count - 1], new Vector2(4.5f,4)) < 0.001f, "Tail follows body route");
            float total = ExtractionPath.ExitProgress(arrow, new Vector2Int(9,9));
            Expect(ExtractionPath.Body(arrow, total).All(p => p.y < 1), "Entire tail exits grid");
        }
        private static void Edits()
        {
            var stage = Fixture();
            Expect(!StageAuthoring.Translate(stage, "A", new Vector2Int(3,0), out _, out _), "Cannot sweep through C");
            Expect(StageAuthoring.Translate(stage, "A", new Vector2Int(0,1), out var moved, out _), "Free translation");
            Expect(stage.Arrows[0].Head == new Vector2Int(2,2) && moved.Arrows[0].Head == new Vector2Int(2,3), "Edit is isolated");
            Expect(StageAuthoring.Reshape(stage, "A", new[] { new Vector2Int(2,2), new Vector2Int(2,3), new Vector2Int(3,3) }, out var shaped, out _), "Bend reshape");
            Expect(shaped.Arrows[0].Direction == "UP", "Reshape derives head direction");
        }
        private static void Generation()
        {
            foreach (int seed in new[] { 0, 1, 42, -12, 123456 })
            {
                var stage = StageAuthoring.Generate("GENERATED", new Vector2Int(12,9), seed, 2, 9, 0.8f, new[] { Vector2Int.one });
                Expect(StageValidator.Validate(stage, 2).Count == 0, "Generated stage valid: " + seed);
                Expect(DependencyAnalyzer.Analyze(stage).HasCompleteSolution, "Generated stage solvable: " + seed);
                var same = StageAuthoring.Generate("GENERATED", new Vector2Int(12,9), seed, 2, 9, 0.8f, new[] { Vector2Int.one });
                Expect(StageCodec.EncodeBundle(new[] { stage }) == StageCodec.EncodeBundle(new[] { same }), "Seed reproducible: " + seed);
            }
        }
        private static void Cancellation()
        {
            var stage = Fixture(); string before = StageCodec.EncodeBundle(new[] { stage }); bool cancelled = false;
            try { StageAuthoring.Generate(stage.Id, stage.GridSize, 1, 2, 8, 0.8f, stage.BlockedCells, _ => true); }
            catch (OperationCanceledException) { cancelled = true; }
            Expect(cancelled && StageCodec.EncodeBundle(new[] { stage }) == before, "Cancellation does not mutate source");
        }
        private static void FileSave()
        {
            string folder = Path.Combine(Path.GetTempPath(), "pickup-arrow-save-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(folder); string path = Path.Combine(folder, "stages.json");
            try
            {
                var stage = Fixture(); StageFileStore.Save(path, new[] { stage }); string original = File.ReadAllText(path);
                stage.Id = "EDITED"; StageFileStore.Save(path, new[] { stage });
                Expect(File.ReadAllText(path + ".bak") == original, "Previous bundle is recoverable");
                string saved = File.ReadAllText(path); bool rejected = false;
                try { StageFileStore.Save(path, new[] { stage, stage }); } catch (FormatException) { rejected = true; }
                Expect(rejected && File.ReadAllText(path) == saved, "Duplicate stage save preserves file");
                stage.Arrows.Clear(); rejected = false;
                try { StageFileStore.Save(path, new[] { stage }); } catch (FormatException) { rejected = true; }
                Expect(rejected && File.ReadAllText(path) == saved && !File.Exists(path + ".tmp"), "Empty stage save preserves file");
                Expect(StageCodec.DecodeBundle(StageCodec.EncodeBundle(new[] { stage }), true).Count == 1, "Editor can retain empty work in progress");
            }
            finally { Directory.Delete(folder, true); }
        }
        private static void MotionSettings()
        {
            var host = new GameObject("Motion settings test");
            try
            {
                var settings = host.AddComponent<PickupArrow.Runtime.ArrowMotionSettings>();
                Expect(Mathf.Abs(settings.SpeedMultiplier - 1.2f) < 0.000001f, "Default multiplier is 1.2");
                settings.SpeedMultiplier = 1;
                float shortProgress = settings.AdvanceProgress(0, 0.25f, 6);
                float longProgress = settings.AdvanceProgress(0, 0.25f, 18);
                Expect(Mathf.Abs(shortProgress * 6 - 3) < 0.000001f, "Short arrow moves three cells");
                Expect(Mathf.Abs(longProgress * 18 - 3) < 0.000001f, "Long arrow moves at the same cell speed");
                Expect(settings.AdvanceProgress(0, 0.5f, 6) == 1, "Short path completes sooner");
                Expect(settings.AdvanceProgress(0, 0.5f, 18) < 1, "Long path remains in motion");
                Expect(!PickupArrow.Runtime.PickupArrowGame.IsLongArrow(9, 10), "Nine cells do not trigger the long-arrow sound");
                Expect(PickupArrow.Runtime.PickupArrowGame.IsLongArrow(10, 10), "Ten cells trigger the long-arrow sound");
                settings.SpeedMultiplier = 2;
                Expect(Mathf.Abs(settings.AdvanceProgress(0, 0.25f, 12) - 0.5f) < 0.000001f, "Multiplier changes speed");
                settings.SpeedMultiplier = 0;
                Expect(settings.AdvanceProgress(0, 1, 0) == 1, "Zero distance completes safely");
            }
            finally { UnityEngine.Object.DestroyImmediate(host); }

            var scene = UnityEditor.SceneManagement.EditorSceneManager.OpenPreviewScene(ProjectSetup.MainScene);
            try
            {
                var game = scene.GetRootGameObjects().SelectMany(g => g.GetComponentsInChildren<PickupArrow.Runtime.PickupArrowGame>(true)).Single();
                var reference = new SerializedObject(game).FindProperty("arrowMotion").objectReferenceValue as PickupArrow.Runtime.ArrowMotionSettings;
                Expect(reference != null, "Main scene has an explicit settings reference");
                Expect(reference.transform.parent == game.transform && reference.name == "Arrow Motion", "Settings live on a dedicated child GameObject");
                Expect(Mathf.Abs(reference.SpeedMultiplier - 1.2f) < 0.000001f, "Scene stores 1.2x in Inspector");
            }
            finally { UnityEditor.SceneManagement.EditorSceneManager.ClosePreviewScene(scene); }
        }
        private static void WindHillScene()
        {
            const string legacyPath = "Assets/PickupArrow/Legacy/StagePrototype.unity";
            foreach (string path in new[] { ProjectSetup.MainScene, legacyPath })
            {
                var scene = UnityEditor.SceneManagement.EditorSceneManager.OpenPreviewScene(path);
                try
                {
                    var game = scene.GetRootGameObjects().SelectMany(g =>
                        g.GetComponentsInChildren<PickupArrow.Runtime.PickupArrowGame>(true)).Single();
                    bool legacy = new SerializedObject(game).FindProperty("legacyPrototype").boolValue;
                    Expect(legacy == (path == legacyPath), path + " starts on the expected screen");
                    if (!legacy)
                    {
                        var layout = game.GetComponent<PickupArrow.Runtime.WindHillLayout>();
                        Expect(layout != null, "Main scene serializes an editable uGUI layout");
                        var canvas = layout.GetComponentInChildren<Canvas>(true);
                        Expect(canvas != null && canvas.sortingOrder > 0, "Layout draws above the arrow board");
                        Expect(layout.GetComponentsInChildren<UnityEngine.UI.Text>(true).Length > 0 &&
                            layout.GetComponentsInChildren<UnityEngine.UI.Image>(true).All(image => image.sprite == null ||
                                AssetDatabase.GetAssetPath(image.sprite).StartsWith("Assets/PickupArrow/", StringComparison.Ordinal)),
                            "Layout retains editable text and game-owned sprite references");
                        Expect(layout.GetComponentsInChildren<UnityEngine.UI.Button>(true).Any(button => button.name == "Prepare"),
                            "Letter preparation is available through uGUI");
                    }
                }
                finally { UnityEditor.SceneManagement.EditorSceneManager.ClosePreviewScene(scene); }
            }
            var font = Resources.Load<Font>("WindHill/KoreanUI");
            Expect(font != null && "바람언덕퍼즐…·".All(font.HasCharacter), "Landing font contains Korean glyphs and letter punctuation");
            var image = Resources.Load<Texture2D>("WindHill/FloatingHillBackdrop");
            Expect(image != null && image.height > image.width, "Wind Hill has a portrait landscape");
            var firstLetter = StageCodec.DecodeBundle(Resources.Load<TextAsset>("stages").text)[0];
            Expect(firstLetter.Id == "FIRST-LETTER" && firstLetter.GridSize.x <= 9 && firstLetter.Arrows.Count < 12,
                "First letter has a dedicated introductory board");
            var prototype = StageCodec.DecodeBundle(Resources.Load<TextAsset>("stage-prototype").text);
            Expect(prototype.Count == 4 && prototype[0].Id == "STAGE-001", "Legacy scene still has its original catalog");
        }

        private static void OfficeModes()
        {
            var scene = UnityEditor.SceneManagement.EditorSceneManager.OpenPreviewScene(ProjectSetup.MainScene);
            try
            {
                var game = scene.GetRootGameObjects().SelectMany(item => item.GetComponentsInChildren<PickupArrow.Runtime.PickupArrowGame>(true)).Single();
                game.SendMessage("OnEnable");
                Expect(game.StartOfficePuzzle() && game.Hearts == 3, "Office starts directly with three hearts");
                for (int i = 2; i >= 0; i--)
                {
                    var blocked = game.Board.Remaining.First(arrow => !PathRule.Evaluate(arrow.Id, game.Board.Remaining, game.Board.GridSize).IsExtractable);
                    Expect(game.SelectArrow(blocked.Id) == "blocked" && game.Hearts == i, "Each blocked selection costs one heart");
                }
                Expect(game.Mode == PickupArrow.Runtime.PickupArrowGame.OfficeMode.Failure, "Zero hearts opens failure");
                Expect(game.SelectArrow(game.Board.Remaining.First().Id) == "input_ignored", "Failure blocks input");
                game.ContinueOffice();
                Expect(game.Hearts == 3 && game.NextStage == 0, "Retry resets hearts without progress");
                while (game.Board.Remaining.Count > 0)
                {
                    var arrow = game.Board.Remaining.First(item => PathRule.Evaluate(item.Id, game.Board.Remaining, game.Board.GridSize).IsExtractable);
                    game.Board.Select(arrow.Id, true, out _);
                    game.Board.CompleteExtraction(arrow.Id);
                }
                game.CompleteOfficeStage();
                Expect(game.Mode == PickupArrow.Runtime.PickupArrowGame.OfficeMode.Success && game.NextStage == 1, "Success advances once and waits");
                game.CompleteOfficeStage();
                Expect(game.NextStage == 1, "Repeated completion does not advance progress");
                game.ReturnOffice();
                Expect(game.IsHome && game.NextStage == 1 && game.StartOfficePuzzle(), "Success returns home and resumes the next unfinished stage");
                while (game.Board.Remaining.Count > 0)
                {
                    var arrow = game.Board.Remaining.First(item => PathRule.Evaluate(item.Id, game.Board.Remaining, game.Board.GridSize).IsExtractable);
                    game.Board.Select(arrow.Id, true, out _);
                    game.Board.CompleteExtraction(arrow.Id);
                }
                game.CompleteOfficeStage();
                game.ContinueOffice();
                while (game.Mode == PickupArrow.Runtime.PickupArrowGame.OfficeMode.Puzzle)
                {
                    foreach (string id in DependencyAnalyzer.Analyze(StageCodec.DecodeBundle(Resources.Load<TextAsset>("stages").text)[game.StageIndex]).Solution)
                    {
                        game.Board.Select(id, true, out _);
                        game.Board.CompleteExtraction(id);
                    }
                    game.CompleteOfficeStage();
                    game.ContinueOffice();
                }
                Expect(game.Mode == PickupArrow.Runtime.PickupArrowGame.OfficeMode.StoryClear, "Final success opens story event");
                game.ContinueOffice();
                Expect(game.IsHome && game.StoryFinished && !game.StartOfficePuzzle(), "Story event returns home with completed progress");
            }
            finally { UnityEditor.SceneManagement.EditorSceneManager.ClosePreviewScene(scene); }
        }

        private static void OfficeNavigation()
        {
            var scene = UnityEditor.SceneManagement.EditorSceneManager.OpenPreviewScene(ProjectSetup.MainScene);
            try
            {
                var game = scene.GetRootGameObjects().SelectMany(item => item.GetComponentsInChildren<PickupArrow.Runtime.PickupArrowGame>(true)).Single();
                var layout = game.GetComponent<PickupArrow.Runtime.WindHillLayout>();
                game.SendMessage("OnEnable");
                layout.SendMessage("OnEnable");
                var root = layout.transform.Find("Wind Hill UI/Safe Area");
                Action<string> click = name =>
                {
                    layout.GetComponentsInChildren<UnityEngine.UI.Button>(true).Single(button => button.name == name).onClick.Invoke();
                    layout.SendMessage("LateUpdate");
                };
                click("OfficeTab");
                Expect(root.Find("02 Office").gameObject.activeSelf && !root.Find("01 Hill").gameObject.activeSelf,
                    "Center tab replaces the hill with a distinct office");
                Expect(layout.GetComponentsInChildren<UnityEngine.UI.Button>(true).Single(button => button.name == "OfficeTab")
                    .GetComponentInChildren<UnityEngine.UI.Text>().text == "집무실", "Center tab is named office");
                var officeTab = root.Find("Navigation/OfficeTab").GetComponent<UnityEngine.UI.Image>();
                var hillTab = root.Find("Navigation/HillTab").GetComponent<UnityEngine.UI.Image>();
                var kit = Resources.Load<PickupArrow.Runtime.WindHillUiKit>("WindHill/UI/UiKit");
                Expect(officeTab.sprite == kit.PanelSprite && hillTab.sprite == kit.PanelSprite && officeTab.pixelsPerUnitMultiplier == hillTab.pixelsPerUnitMultiplier,
                    "Selecting a tab keeps the same light tile shape instead of switching to the primary button");
                Expect(officeTab.color == PickupArrow.Runtime.WindHillUiKit.SelectedTab && hillTab.color == Color.white,
                    "Only the selected tile color changes");
                click("OfficeStart");
                Expect(!game.IsHome && game.Board.ActiveStageId == "FIRST-LETTER" && root.Find("03 Puzzle").gameObject.activeSelf,
                    "Office action opens the authored general puzzle");
                Expect(!root.Find("Navigation").gameObject.activeSelf, "Home tabs do not cover the puzzle");
                click("ReturnHill");
                Expect(game.IsHome && root.Find("02 Office").gameObject.activeSelf, "Puzzle return restores the office");
                click("OfficeLetter");
                Expect(root.Find("02 Letter").gameObject.activeSelf, "Office can open the current letter");
                click("CloseLetter");
                Expect(root.Find("02 Office").gameObject.activeSelf, "Closing an office letter returns to the office");
                click("HillTab");
                Expect(root.Find("01 Hill").gameObject.activeSelf && !root.Find("02 Office").gameObject.activeSelf,
                    "Hill tab restores the hill independently");
                click("PlaceTab");
                Expect(root.Find("05 My Space").gameObject.activeSelf && !root.Find("01 Hill").gameObject.activeSelf &&
                    !root.Find("02 Office").gameObject.activeSelf, "My Space opens independently from hill and office");
                var collection = root.Find("05 My Space").GetComponent<PickupArrow.Runtime.WindHillCollectionView>();
                Expect(collection != null && collection.StoryList.childCount == 2 && collection.ItemGrid.childCount == 3,
                    "My Space contains placeholder stories and collectibles");
                click("OfficeTab");
                Expect(root.Find("02 Office").gameObject.activeSelf && !root.Find("05 My Space").gameObject.activeSelf,
                    "Office remains accessible after viewing My Space");
            }
            finally { UnityEditor.SceneManagement.EditorSceneManager.ClosePreviewScene(scene); }
        }

        private static void ComposableUi()
        {
            var kit = Resources.Load<PickupArrow.Runtime.WindHillUiKit>("WindHill/UI/UiKit");
            Expect(kit != null && kit.PanelPrefab.GetComponent<UnityEngine.UI.Image>().type == UnityEngine.UI.Image.Type.Sliced &&
                kit.ButtonPrefab.GetComponent<UnityEngine.UI.Image>().type == UnityEngine.UI.Image.Type.Sliced,
                "Panel and button prefab surfaces support sliced sprites independently of text");
            var scene = UnityEditor.SceneManagement.EditorSceneManager.OpenPreviewScene(ProjectSetup.MainScene);
            try
            {
                var layout = scene.GetRootGameObjects().SelectMany(item => item.GetComponentsInChildren<PickupArrow.Runtime.WindHillLayout>(true)).Single();
                var testCanvas = layout.GetComponentInChildren<Canvas>(true);
                testCanvas.renderMode = RenderMode.WorldSpace;
                ((RectTransform)testCanvas.transform).sizeDelta = new Vector2(720, 1280);
                testCanvas.transform.localScale = Vector3.one;
                var card = layout.GetComponentsInChildren<PickupArrow.Runtime.WindHillCollectionCard>(true).First();
                Expect(PrefabUtility.GetCorrespondingObjectFromSource(card) != null, "Collection cards retain prefab connections after saving the scene");
                var button = layout.GetComponentsInChildren<UnityEngine.UI.Button>(true).First();
                Expect(PrefabUtility.GetCorrespondingObjectFromSource(button) != null && button.GetComponentInChildren<UnityEngine.UI.Text>() != null,
                    "Buttons retain separate prefab artwork and text");
                var art = layout.GetComponentsInChildren<PickupArrow.Runtime.UiArtworkSlot>(true).First();
                var sprite = Sprite.Create(Texture2D.whiteTexture, new Rect(0, 0, 1, 1), Vector2.one * .5f);
                try
                {
                    art.SetSprite(sprite);
                    Expect(art.Artwork.enabled && !art.Placeholder.gameObject.activeSelf, "Assigning artwork replaces its placeholder only");
                    art.SetSprite(null);
                    Expect(!art.Artwork.enabled && art.Placeholder.gameObject.activeSelf, "Removing artwork restores the color and placeholder");
                }
                finally { UnityEngine.Object.DestroyImmediate(sprite); }
                var view = layout.GetComponentInChildren<PickupArrow.Runtime.WindHillCollectionView>(true);
                var entries = Enumerable.Range(1, 12).Select(index => new PickupArrow.Runtime.CollectionPreviewEntry {
                    Title = "긴 이야기 제목 " + index, Description = "목록 내용이 늘어나도 카드와 텍스트는 독립적으로 배치합니다.", Status = "가상 예시"
                }).ToArray();
                view.SetEntries(entries, entries.Take(8));
                Expect(view.StoryList.childCount == 12 && view.ItemGrid.childCount == 8, "Collection size comes from entries instead of fixed slots");
                Expect(view.StoryList.GetChild(11).GetComponent<PickupArrow.Runtime.WindHillCollectionCard>().Title == "긴 이야기 제목 12",
                    "Repeated cards bind their own content in order");
                var grid = view.ItemGrid.GetComponent<UnityEngine.UI.GridLayoutGroup>();
                view.ItemGrid.anchorMin = view.ItemGrid.anchorMax = Vector2.zero;
                view.ItemGrid.sizeDelta = new Vector2(360, 100);
                view.ItemGrid.GetComponent<PickupArrow.Runtime.ResponsiveCollectionGrid>().Refresh();
                Expect(grid.constraintCount == 2 && grid.cellSize.x > 0, "Narrow collection uses two columns");
                view.ItemGrid.sizeDelta = new Vector2(720, 100);
                view.ItemGrid.GetComponent<PickupArrow.Runtime.ResponsiveCollectionGrid>().Refresh();
                Expect(grid.constraintCount == 3, "Wider collection uses three columns");
                var scroll = view.GetComponentInChildren<UnityEngine.UI.ScrollRect>(true);
                Expect(scroll.vertical && !scroll.horizontal && scroll.content.GetComponent<UnityEngine.UI.ContentSizeFitter>() != null,
                    "Growing content has a vertical scroll viewport and preferred-height content");
                view.gameObject.SetActive(true);
                Canvas.ForceUpdateCanvases();
                UnityEngine.UI.LayoutRebuilder.ForceRebuildLayoutImmediate(scroll.content);
                Expect(scroll.content.rect.height > scroll.viewport.rect.height, "Long lists expand beyond the viewport instead of overlapping fixed slots");
                scroll.verticalNormalizedPosition = 1;
                float top = scroll.content.anchoredPosition.y;
                scroll.verticalNormalizedPosition = 0;
                Expect(scroll.content.anchoredPosition.y > top, "Scroll can reach content below the visible region: " + top + " -> " + scroll.content.anchoredPosition.y);
                view.ItemGrid.sizeDelta = new Vector2(180, 100);
                view.ItemGrid.GetComponent<PickupArrow.Runtime.ResponsiveCollectionGrid>().Refresh();
                Expect(grid.constraintCount == 1, "Very narrow collection uses one column");
                ((RectTransform)testCanvas.transform).sizeDelta = new Vector2(360, 800);
                Canvas.ForceUpdateCanvases();
                UnityEngine.UI.LayoutRebuilder.ForceRebuildLayoutImmediate(scroll.content);
                Expect(view.ItemGrid.rect.width <= scroll.viewport.rect.width + .1f,
                    "Shrinking the parent viewport does not retain the old wide minimum");
                Expect(grid.constraintCount * grid.cellSize.x + (grid.constraintCount - 1) * grid.spacing.x <= view.ItemGrid.rect.width + .1f,
                    "All grid columns fit inside the resized content width");
                view.SetEntries(new PickupArrow.Runtime.CollectionPreviewEntry[0], new PickupArrow.Runtime.CollectionPreviewEntry[0]);
                Expect(view.StoryList.childCount == 0 && view.ItemGrid.childCount == 0, "Empty collections remove stale cards");
            }
            finally { UnityEditor.SceneManagement.EditorSceneManager.ClosePreviewScene(scene); }
        }

        private static void StorybookSkin()
        {
            var kit = Resources.Load<PickupArrow.Runtime.WindHillUiKit>("WindHill/UI/UiKit");
            Expect(kit.HasSkin && kit.PanelSprite.border.sqrMagnitude > 0 && kit.ButtonSprite.border.sqrMagnitude > 0,
                "Actual panel and button sprites have nine-slice borders");
            Expect(kit.StoryCardPrefab.transform.Find("Surface").GetComponent<UnityEngine.UI.LayoutElement>().ignoreLayout,
                "Decorative card artwork does not impose the source image size on list rows");
            Expect(kit.TitlePlaqueSprite != null && kit.TitlePlaqueSprite != kit.PanelSprite && kit.TitlePlaquePrefab != null,
                "Major titles have a separate wooden plaque asset");
            var scene = UnityEditor.SceneManagement.EditorSceneManager.OpenPreviewScene(ProjectSetup.MainScene);
            try
            {
                var layout = scene.GetRootGameObjects().SelectMany(item => item.GetComponentsInChildren<PickupArrow.Runtime.WindHillLayout>(true)).Single();
                var root = layout.transform.Find("Wind Hill UI/Safe Area");
                foreach (string path in new[] { "01 Hill/Location", "02 Office/Title", "05 My Space/Title", "02 Letter/Title", "03 Puzzle/Header/Title", "04 Dispatch/Title" })
                {
                    var plaque = root.Find(path).GetComponentInChildren<UnityEngine.UI.Image>(true);
                    Expect(plaque.sprite == kit.TitlePlaqueSprite && plaque.type == UnityEngine.UI.Image.Type.Simple &&
                        plaque.GetComponent<UnityEngine.UI.AspectRatioFitter>() != null, path + " uses the wooden title plaque without stretching its silhouette");
                }
                Expect(root.Find("01 Hill/Background").GetComponent<PickupArrow.Runtime.UiArtworkSlot>().Artwork.sprite == kit.HillBackground &&
                    root.Find("02 Office/Background").GetComponent<PickupArrow.Runtime.UiArtworkSlot>().Artwork.sprite == kit.OfficeBackground,
                    "Hill and office scenery are assigned to independent background images");
                var button = root.Find("02 Office/OfficeStart").GetComponent<UnityEngine.UI.Button>();
                Expect(((UnityEngine.UI.Image)button.targetGraphic).sprite == kit.ButtonSprite &&
                    button.GetComponentInChildren<UnityEngine.UI.Text>(true).text == "일반 퍼즐 시작",
                    "The general puzzle action combines a skinned button and editable text");
                Expect(root.Find("02 Letter/Portrait").GetComponent<PickupArrow.Runtime.UiArtworkSlot>().Artwork.sprite == kit.PortraitSprite,
                    "Dialogue portrait is assigned separately from the scenery and text");
            }
            finally { UnityEditor.SceneManagement.EditorSceneManager.ClosePreviewScene(scene); }
        }

        private static void MotionBuffer()
        {
            var arrow = Arrow("BENT", "UP", new Vector2Int(3,3), new Vector2Int(3,4), new Vector2Int(4,4), new Vector2Int(5,4));
            var buffer = new List<Vector2>(arrow.Cells.Count + 2);
            for (int i = 0; i < 100; i++) ExtractionPath.WriteBody(arrow, i * 0.017f, buffer);
            long before = GC.GetAllocatedBytesForCurrentThread();
            for (int i = 0; i < 1000; i++) ExtractionPath.WriteBody(arrow, i * 0.017f, buffer);
            long allocated = GC.GetAllocatedBytesForCurrentThread() - before;
            Expect(allocated == 0, "Repeated moving-path calculation allocates zero managed bytes");
            ExtractionPath.WriteBody(arrow, 0.5f, buffer);
            Expect(buffer[0] == new Vector2(3, 2.5f) && buffer[buffer.Count - 1] == new Vector2(4.5f,4), "Reusable path preserves bent head and tail geometry");
        }

        private static void HoldGuide()
        {
            var stage = Fixture(); var arrow = stage.Arrows[0];
            var view = new BoardViewport(); view.Configure(stage.GridSize, new Vector2(720,1280));
            var gesture = new ArrowPointerGesture(view);
            Vector2 point = view.ToScreen(arrow.Head);
            Expect(gesture.Begin(point, arrow, 10), "Arrow press accepted");
            gesture.Tick(10.999f);
            Expect(gesture.PreviewArrow == null, "Guide waits a full second");
            Expect(gesture.End(point, 10.999f), "Short click still fires");
            gesture.Begin(point, arrow, 20); gesture.Tick(21);
            Expect(gesture.PreviewArrow == arrow, "One second shows the selected arrow guide");
            Vector2 origin = view.Origin;
            gesture.Move(point + new Vector2(60, 40), 21.1f);
            Expect(view.Panning && view.Origin != origin && gesture.PreviewArrow == arrow,
                "Dragging pans with the same guide visible");
            Expect(!gesture.End(point + new Vector2(60, 40), 21.2f) && gesture.PreviewArrow == null,
                "Release after preview drag only clears the guide");
            point = view.ToScreen(arrow.Head);
            gesture.Begin(point, arrow, 30);
            Expect(!gesture.End(point, 31) && gesture.PreviewArrow == null,
                "Release at hold threshold never fires, even without a tick");
            gesture.Begin(point, arrow, 40); gesture.Move(point + Vector2.right * 20, 40.2f); gesture.Tick(42);
            Expect(gesture.PreviewArrow == null && !gesture.End(point, 42), "Early drag never becomes a hold or click");
            gesture.Begin(view.PlayRect.center, null, 50); gesture.Tick(52);
            Expect(gesture.PreviewArrow == null, "Empty board hold has no guide");
            gesture.Cancel();
            point = view.ToScreen(arrow.Head);
            gesture.Begin(point, arrow, 60); gesture.Tick(61); gesture.Cancel();
            Expect(gesture.PreviewArrow == null && !gesture.End(point, 62), "Focus loss or pinch cancellation cannot fire");

            var host = new GameObject("Guide geometry test", typeof(RectTransform));
            try
            {
                var graphic = host.AddComponent<PickupArrow.Runtime.ArrowGuideGraphic>();
                foreach (string direction in PathRule.Directions.Keys)
                {
                    arrow.Direction = direction; graphic.Configure(arrow, view);
                    using (var mesh = new UnityEngine.UI.VertexHelper())
                    {
                        typeof(PickupArrow.Runtime.ArrowGuideGraphic).GetMethod("OnPopulateMesh",
                            System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.DeclaredOnly)
                            .Invoke(graphic, new object[] { mesh });
                        Expect(mesh.currentVertCount > 0, direction + " has a visible guide");
                    }
                }
                graphic.Configure(null, view);
                using (var mesh = new UnityEngine.UI.VertexHelper())
                {
                    typeof(PickupArrow.Runtime.ArrowGuideGraphic).GetMethod("OnPopulateMesh",
                        System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.DeclaredOnly)
                        .Invoke(graphic, new object[] { mesh });
                    Expect(mesh.currentVertCount == 0 && !graphic.raycastTarget, "Canceled guide has no geometry and never intercepts input");
                }
            }
            finally { UnityEngine.Object.DestroyImmediate(host); }
        }

        private static void NativeRenderer()
        {
            var host = new GameObject("Native board renderer test");
            try
            {
                var stage = Fixture();
                var view = new BoardViewport(); view.Configure(stage.GridSize, new Vector2(720,1280));
                var renderer = host.AddComponent<PickupArrow.Runtime.ArrowBoardRenderer>();
                renderer.LoadStage(stage, view, 1);
                var stationary = renderer.GetArrow("A");
                var moving = renderer.GetArrow("B");
                // Build geometry explicitly; this also runs in batch mode without a display.
                stationary.Rebuild(UnityEngine.UI.CanvasUpdate.PreRender);
                moving.Rebuild(UnityEngine.UI.CanvasUpdate.PreRender);
                int built = stationary.GeometryBuildCount;
                Expect(built > 0, "Stationary arrow has native Canvas geometry");
                renderer.StartExtraction("B"); renderer.SetProgress("B", 0.25f);
                moving.Rebuild(UnityEngine.UI.CanvasUpdate.PreRender);
                stationary.Rebuild(UnityEngine.UI.CanvasUpdate.PreRender);
                Expect(stationary.GeometryBuildCount == built, "Moving B does not rebuild stationary A");
                Expect(moving.IsMoving && moving.GeometryBuildCount > 1, "Moving arrow updates its own mesh");
                Expect(moving.transform.parent != stationary.transform.parent, "Moving and stationary arrows use separate Canvases");
                int movingBuilt = moving.GeometryBuildCount;
                renderer.SyncViewport(1);
                moving.Rebuild(UnityEngine.UI.CanvasUpdate.PreRender);
                Expect(moving.GeometryBuildCount == movingBuilt, "Unchanged viewport does not invalidate meshes");
                renderer.CompleteExtraction("B");
                Expect(!moving.gameObject.activeSelf, "Completed arrow is hidden");
                renderer.LoadStage(stage, view, 1);
                Expect(renderer.ArrowObjectCount == 4 && renderer.GetArrow("B") == moving && !moving.IsMoving && moving.gameObject.activeSelf,
                    "Restart reuses arrow objects and resets moving state");
                renderer.Hide();
                Expect(!stationary.gameObject.activeInHierarchy, "Home hides native board");
                renderer.SendMessage("OnDisable");
                Expect(host.GetComponentsInChildren<Canvas>(true).Length == 0 && renderer.ArrowObjectCount == 0,
                    "Reload cleanup removes the old canvas and managed arrow state");
                renderer.LoadStage(stage, view, 1);
                Expect(renderer.ArrowObjectCount == 4 && host.GetComponentsInChildren<Canvas>(true).Length == 3,
                    "Restart after reload creates exactly one board with two arrow layers");
                renderer.SendMessage("OnDisable");
                renderer.SendMessage("OnDisable");
                Expect(host.transform.childCount == 0, "Repeated reload cleanup is safe");
            }
            finally { UnityEngine.Object.DestroyImmediate(host); }
            var scene = UnityEditor.SceneManagement.EditorSceneManager.OpenPreviewScene(ProjectSetup.MainScene);
            try
            {
                var game = scene.GetRootGameObjects().SelectMany(g => g.GetComponentsInChildren<PickupArrow.Runtime.PickupArrowGame>(true)).Single();
                var reference = new SerializedObject(game).FindProperty("boardRenderer").objectReferenceValue as PickupArrow.Runtime.ArrowBoardRenderer;
                Expect(reference != null && reference.transform.parent == game.transform, "Main scene explicitly references the Board Renderer GameObject");
            }
            finally { UnityEditor.SceneManagement.EditorSceneManager.ClosePreviewScene(scene); }
        }
        private static void Audio()
        {
            foreach (string variant in new[] { "short", "medium", "long" })
            {
                var clip = AssetDatabase.LoadAssetAtPath<AudioClip>("Assets/PickupArrow/Sounds/arrow_" + variant + ".wav");
                Expect(clip != null, "Audio imported: " + variant);
                Expect(Mathf.Abs(clip.length - 0.35f) <= 1f / 22050f, "Audio matches 350ms motion: " + variant);
            }
        }
    }
}
