using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using PickupArrow.Core;
using UnityEditor;
using UnityEngine;

namespace PickupArrow.Editor
{
    public sealed class StageWorkshop : EditorWindow
    {
        private enum Tool { Select, Draw, Reshape, Block, Erase }
        [SerializeField] private string bundle;
        [SerializeField] private int selectedStage;
        [SerializeField] private string selectedArrow = "";
        [SerializeField] private Tool tool;
        private List<StageData> stages;
        private Vector2 scroll;
        private float zoom = 1;
        private readonly List<Vector2Int> stroke = new List<Vector2Int>();
        private string message = "";
        private AnalysisResult analysis;
        private int seed = 42, minLength = 2, maxLength = 8;
        private float fill = 0.75f;
        private Vector2Int newSize = new Vector2Int(9, 9);
        private bool drawing;
        private const string DataPath = "Assets/Resources/stages.json";

        [MenuItem("Pickup Arrow/Stage Workshop")]
        public static void Open() => GetWindow<StageWorkshop>("Stage Workshop");

        private void OnEnable()
        {
            minSize = new Vector2(700, 600);
            saveChangesMessage = "Save stage changes to the Unity stage catalog?";
            Undo.undoRedoPerformed += OnUndo;
            if (string.IsNullOrEmpty(bundle)) LoadFile(DataPath); else Parse();
        }
        private void OnDisable() { Undo.undoRedoPerformed -= OnUndo; }
        private void OnUndo() { Parse(); hasUnsavedChanges = true; Repaint(); }
        private void Parse()
        {
            try { stages = StageCodec.DecodeBundle(bundle, true); selectedStage = Mathf.Clamp(selectedStage, 0, stages.Count - 1); analysis = null; }
            catch (Exception ex) { message = ex.Message; }
        }
        private void LoadFile(string path)
        {
            try
            {
                if (new FileInfo(path).Length > StageCodec.MaxBundleBytes) throw new FormatException("Stage bundle exceeds 32MB");
                string json = File.ReadAllText(path);
                var next = StageCodec.DecodeBundle(json);
                Undo.RecordObject(this, "Import stages"); bundle = json; stages = next; selectedStage = 0;
                selectedArrow = ""; analysis = null; message = "Loaded " + stages.Count + " stages";
            }
            catch (Exception ex) { message = ex.Message; }
        }
        public override void SaveChanges()
        {
            if (SaveFile(DataPath)) base.SaveChanges();
        }
        private bool SaveFile(string path)
        {
            try
            {
                StageFileStore.Save(path, stages);
                AssetDatabase.Refresh(); message = "Saved " + path; hasUnsavedChanges = false; return true;
            }
            catch (Exception ex) { message = ex.Message; return false; }
        }
        private void Commit(List<StageData> next, string label)
        {
            Undo.RecordObject(this, label); bundle = StageCodec.EncodeBundle(next); stages = next;
            hasUnsavedChanges = true; analysis = null; EditorUtility.SetDirty(this); Repaint();
        }
        private void CommitStage(StageData stage, string label)
        {
            var errors = StageValidator.Validate(stage, 1, true);
            if (errors.Count > 0) { message = string.Join(", ", errors); return; }
            var next = new List<StageData>(stages); next[selectedStage] = stage; Commit(next, label); message = label;
        }

        private void OnGUI()
        {
            using (new EditorGUILayout.HorizontalScope(EditorStyles.toolbar))
            {
                if (GUILayout.Button("Import JSON", EditorStyles.toolbarButton))
                {
                    string path = EditorUtility.OpenFilePanel("Import stage bundle", "", "json");
                    if (path.Length > 0) { LoadFile(path); hasUnsavedChanges = true; }
                }
                if (GUILayout.Button("Save Game Data", EditorStyles.toolbarButton)) SaveChanges();
                if (GUILayout.Button("Export JSON", EditorStyles.toolbarButton))
                {
                    string path = EditorUtility.SaveFilePanel("Export stage bundle", "", "stages.json", "json");
                    if (path.Length > 0) { bool dirty = hasUnsavedChanges; SaveFile(path); hasUnsavedChanges = dirty; }
                }
                if (GUILayout.Button("Open Game", EditorStyles.toolbarButton)) ProjectSetup.OpenGame();
            }
            if (stages == null || stages.Count == 0) { EditorGUILayout.HelpBox(message, MessageType.Error); return; }
            int picked = EditorGUILayout.Popup("Stage", selectedStage, stages.Select(s => s.Id).ToArray());
            if (picked != selectedStage) { selectedStage = picked; selectedArrow = ""; analysis = null; drawing = false; }
            StageData stage = stages[selectedStage];
            using (new EditorGUILayout.HorizontalScope())
            {
                newSize = EditorGUILayout.Vector2IntField("New grid", newSize);
                if (GUILayout.Button("New Stage", GUILayout.Width(100)))
                {
                    string id = NextStageId();
                    try
                    {
                        var created = StageAuthoring.Generate(id, newSize, seed, minLength, maxLength, fill);
                        var next = new List<StageData>(stages) { created }; Commit(next, "New stage"); selectedStage = next.Count - 1;
                    }
                    catch (Exception ex) { message = ex.Message; }
                }
                using (new EditorGUI.DisabledScope(stages.Count == 1))
                    if (GUILayout.Button("Delete Stage", GUILayout.Width(100)) && EditorUtility.DisplayDialog("Delete stage", stage.Id, "Delete", "Cancel"))
                    { var next = new List<StageData>(stages); next.RemoveAt(selectedStage); Commit(next, "Delete stage"); selectedStage = Mathf.Min(selectedStage, next.Count - 1); return; }
            }
            tool = (Tool)GUILayout.Toolbar((int)tool, new[] { "Select / Move", "Draw", "Reshape selected", "Blocked cells", "Erase" });
            EditorGUILayout.LabelField("Draw from head to tail. Drag across adjacent cells. Right-click cancels. Undo: Ctrl+Z.", EditorStyles.miniLabel);
            using (new EditorGUILayout.HorizontalScope())
            {
                seed = EditorGUILayout.IntField("Seed", seed);
                minLength = EditorGUILayout.IntField("Min length", minLength);
                maxLength = EditorGUILayout.IntField("Max length", maxLength);
            }
            using (new EditorGUILayout.HorizontalScope())
            {
                fill = EditorGUILayout.Slider("Fill", fill, 0.05f, 1);
                if (GUILayout.Button("Generate", GUILayout.Width(100))) Generate(stage);
                if (GUILayout.Button("Analyze", GUILayout.Width(100)))
                {
                    try { analysis = DependencyAnalyzer.Analyze(stage); message = analysis.HasCompleteSolution ? "Solvable" : "Unsolvable / cyclic"; }
                    catch (Exception ex) { message = ex.Message; }
                }
            }
            using (new EditorGUILayout.HorizontalScope())
            {
                EditorGUILayout.LabelField("Selected: " + selectedArrow);
                using (new EditorGUI.DisabledScope(string.IsNullOrEmpty(selectedArrow)))
                {
                    if (GUILayout.Button("Left")) Move(stage, Vector2Int.left);
                    if (GUILayout.Button("Right")) Move(stage, Vector2Int.right);
                    if (GUILayout.Button("Up")) Move(stage, Vector2Int.down);
                    if (GUILayout.Button("Down")) Move(stage, Vector2Int.up);
                    if (GUILayout.Button("Delete")) { var next = stage.Clone(); next.Arrows.RemoveAll(a => a.Id == selectedArrow); CommitStage(next, "Delete arrow"); selectedArrow = ""; }
                }
            }
            if (analysis != null)
                EditorGUILayout.LabelField($"Depth {analysis.DependencyDepth}  |  Edges {analysis.EdgeCount}  |  Initial choices {analysis.InitialExtractableRatio:P0}  |  Forced {analysis.ForcedStateRatio:P0}");
            zoom = EditorGUILayout.Slider("Board zoom", zoom, 0.4f, 3);
            EditorGUILayout.HelpBox(message.Length == 0 ? "Ready" : message, MessageType.Info);
            DrawBoard(stage);
        }
        private string NextStageId()
        {
            int i = 1; while (stages.Any(s => s.Id == "STAGE-" + i.ToString("D3"))) i++;
            return "STAGE-" + i.ToString("D3");
        }
        private void Move(StageData stage, Vector2Int delta)
        {
            if (StageAuthoring.Translate(stage, selectedArrow, delta, out var next, out var errors)) CommitStage(next, "Move arrow");
            else message = string.Join(", ", errors);
        }
        private void Generate(StageData stage)
        {
            try
            {
                var next = StageAuthoring.Generate(stage.Id, stage.GridSize, seed, minLength, maxLength, fill, stage.BlockedCells,
                    p => EditorUtility.DisplayCancelableProgressBar("Generate stage", "Placing arrows", p));
                CommitStage(next, "Generate stage"); selectedArrow = "";
                analysis = DependencyAnalyzer.Analyze(next);
            }
            catch (OperationCanceledException) { message = "Generation cancelled; stage preserved"; }
            catch (Exception ex) { message = ex.Message; }
            finally { EditorUtility.ClearProgressBar(); }
        }
        private void DrawBoard(StageData stage)
        {
            float cell = 32 * zoom;
            scroll = EditorGUILayout.BeginScrollView(scroll);
            Rect rect = GUILayoutUtility.GetRect(stage.GridSize.x * cell, stage.GridSize.y * cell, GUILayout.ExpandWidth(false), GUILayout.ExpandHeight(false));
            EditorGUI.DrawRect(rect, new Color32(38, 52, 81, 255));
            Vector2 Center(Vector2Int p) => rect.position + ((Vector2)p - Vector2.one * 0.5f) * cell;
            foreach (var blocked in stage.BlockedCells)
                EditorGUI.DrawRect(new Rect(Center(blocked) - Vector2.one * cell / 2, Vector2.one * cell), new Color32(20, 25, 39, 255));
            Handles.BeginGUI(); Handles.color = new Color32(67, 85, 119, 255);
            for (int x = 0; x <= stage.GridSize.x; x++) Handles.DrawLine(rect.position + new Vector2(x * cell, 0), rect.position + new Vector2(x * cell, rect.height));
            for (int y = 0; y <= stage.GridSize.y; y++) Handles.DrawLine(rect.position + new Vector2(0, y * cell), rect.position + new Vector2(rect.width, y * cell));
            foreach (var arrow in stage.Arrows)
            {
                Handles.color = arrow.Id == selectedArrow ? Color.yellow : new Color32(121, 200, 255, 255);
                Handles.DrawAAPolyLine(Mathf.Max(2, cell * 0.10f), arrow.Cells.Select(Center).Select(p => (Vector3)p).ToArray());
                Vector2 head = Center(arrow.Head), dir = PathRule.Directions[arrow.Direction], side = new Vector2(-dir.y, dir.x);
                Handles.DrawAAPolyLine(3, head - dir * cell * 0.25f + side * cell * 0.20f, head, head - dir * cell * 0.25f - side * cell * 0.20f);
            }
            if (stroke.Count > 1) { Handles.color = Color.green; Handles.DrawAAPolyLine(4, stroke.Select(Center).Select(p => (Vector3)p).ToArray()); }
            Handles.EndGUI();
            Event e = Event.current;
            Vector2 local = (e.mousePosition - rect.position) / cell;
            var selectedCell = new Vector2Int(Mathf.FloorToInt(local.x) + 1, Mathf.FloorToInt(local.y) + 1);
            bool inside = rect.Contains(e.mousePosition);
            if (e.type == EventType.MouseDown && e.button == 1) { stroke.Clear(); drawing = false; e.Use(); }
            if (e.type == EventType.MouseDown && e.button == 0 && inside)
            {
                var hit = stage.Arrows.FirstOrDefault(a => a.Cells.Contains(selectedCell));
                if (tool == Tool.Select) selectedArrow = hit?.Id ?? "";
                else if (tool == Tool.Draw || tool == Tool.Reshape) { stroke.Clear(); stroke.Add(selectedCell); drawing = true; }
                else if (tool == Tool.Erase)
                {
                    var next = stage.Clone();
                    if (hit != null) next.Arrows.RemoveAll(a => a.Id == hit.Id); else next.BlockedCells.Remove(selectedCell);
                    CommitStage(next, "Erase cell");
                }
                else if (tool == Tool.Block && hit == null)
                {
                    var next = stage.Clone();
                    if (!next.BlockedCells.Remove(selectedCell)) next.BlockedCells.Add(selectedCell);
                    CommitStage(next, "Toggle blocked cell");
                }
                e.Use(); Repaint();
            }
            if (e.type == EventType.MouseDrag && drawing && inside)
            {
                Vector2Int delta = selectedCell - stroke[stroke.Count - 1];
                if (Math.Abs(delta.x) + Math.Abs(delta.y) == 1 && !stroke.Contains(selectedCell)) stroke.Add(selectedCell);
                e.Use(); Repaint();
            }
            if (e.type == EventType.MouseUp && drawing)
            {
                drawing = false;
                if (stroke.Count >= 2)
                {
                    if (tool == Tool.Reshape)
                    {
                        if (StageAuthoring.Reshape(stage, selectedArrow, stroke, out var reshaped, out var errors)) CommitStage(reshaped, "Reshape arrow");
                        else message = string.Join(", ", errors);
                    }
                    else
                    {
                        var next = stage.Clone(); string id = "ARROW-" + Guid.NewGuid().ToString("N").Substring(0, 10);
                        Vector2Int direction = stroke[0] - stroke[1];
                        next.Arrows.Add(new ArrowData { Id = id, Head = stroke[0], Cells = new List<Vector2Int>(stroke),
                            Direction = PathRule.Directions.First(p => p.Value == direction).Key });
                        CommitStage(next, "Draw arrow"); selectedArrow = id;
                    }
                }
                stroke.Clear(); e.Use(); Repaint();
            }
            EditorGUILayout.EndScrollView();
        }
    }
}
