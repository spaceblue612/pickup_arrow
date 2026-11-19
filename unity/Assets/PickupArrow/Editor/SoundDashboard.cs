using System;
using System.IO;
using System.Linq;
using System.Reflection;
using PickupArrow.Runtime;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace PickupArrow.Editor
{
    public sealed class SoundDashboard : EditorWindow
    {
        private const string Root = "Assets/PickupArrow/Sounds";
        private static readonly string[] Fields = { "longClip", "movementTailClip", "blockedClip" };
        private static readonly string[] Labels = { "이동 시작음", "긴 화살 끌리는 소리", "막힌 화살" };
        private AudioClip source;
        private DefaultAsset targetFolder;
        private Vector2 scroll;
        private string message;
        [MenuItem("Pickup Arrow/Sound Dashboard")]
        public static void Open() => GetWindow<SoundDashboard>("Sound Dashboard");

        private static Type AudioUtil => typeof(AudioImporter).Assembly.GetType("UnityEditor.AudioUtil");

        private void OnDisable() => AudioUtil?.GetMethod("StopAllPreviewClips", BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic)?.Invoke(null, null);

        private void Preview(AudioClip clip)
        {
            if (clip == null) return;
            var method = AudioUtil?.GetMethod("PlayPreviewClip", BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic, null,
                new[] { typeof(AudioClip), typeof(int), typeof(bool) }, null);
            if (method == null) { message = "이 Unity 버전에서 미리듣기를 사용할 수 없습니다."; return; }
            OnDisable();
            method.Invoke(null, new object[] { clip, 0, false });
        }

        private static PickupArrowGame FindGame()
        {
            var scene = SceneManager.GetSceneByPath(ProjectSetup.MainScene);
            if (!scene.IsValid() || !scene.isLoaded) return null;
            return scene.GetRootGameObjects().SelectMany(g => g.GetComponentsInChildren<PickupArrowGame>(true)).FirstOrDefault();
        }

        private void OnGUI()
        {
            EditorGUILayout.LabelField("게임 사운드", EditorStyles.boldLabel);
            EditorGUILayout.HelpBox("게임에서 사용하는 음원은 Sounds 폴더와 그 하위 폴더에 보관합니다. Main 씬을 연 상태에서 용도별로 선택하세요.", MessageType.Info);
            if (EditorApplication.isPlayingOrWillChangePlaymode)
            {
                EditorGUILayout.HelpBox("플레이를 종료한 뒤 사운드를 변경하세요.", MessageType.Warning);
                return;
            }
            var game = FindGame();
            if (game == null)
            {
                EditorGUILayout.HelpBox("Assets/Scenes/Main.unity 씬을 먼저 열어 주세요.", MessageType.Warning);
                return;
            }
            var serialized = new SerializedObject(game);
            serialized.Update();
            for (int i = 0; i < Fields.Length; i++)
            {
                var property = serialized.FindProperty(Fields[i]);
                EditorGUILayout.BeginHorizontal();
                var current = property.objectReferenceValue as AudioClip;
                var selected = (AudioClip)EditorGUILayout.ObjectField(Labels[i], current, typeof(AudioClip), false);
                if (selected != current)
                {
                    if (selected == null || IsGameSound(AssetDatabase.GetAssetPath(selected)))
                    {
                        property.objectReferenceValue = selected;
                        message = "씬의 사운드가 변경되었습니다. 씬을 저장해 주세요.";
                    }
                    else
                    {
                        var copy = CopyClip(selected, Root);
                        if (copy != null)
                        {
                            property.objectReferenceValue = copy;
                            message = "참고 음원을 게임 폴더에 복사해 연결했습니다. 씬을 저장해 주세요.";
                        }
                    }
                }
                if (GUILayout.Button("듣기", GUILayout.Width(50))) Preview(current);
                EditorGUILayout.EndHorizontal();
            }
            EditorGUILayout.PropertyField(serialized.FindProperty("movementTailEnabled"), new GUIContent("끌리는 소리 사용"));
            EditorGUILayout.PropertyField(serialized.FindProperty("longArrowMinCells"), new GUIContent("긴 화살 최소 칸 수"));
            EditorGUILayout.PropertyField(serialized.FindProperty("movementTailDelay"), new GUIContent("끌리는 소리 시작 지연 (초)"));
            serialized.ApplyModifiedProperties();
            if (GUILayout.Button("씬 저장")) EditorSceneManager.SaveScene(game.gameObject.scene);

            EditorGUILayout.Space();
            EditorGUILayout.LabelField("음원 사본 추가", EditorStyles.boldLabel);
            source = (AudioClip)EditorGUILayout.ObjectField("원본 음원", source, typeof(AudioClip), false);
            targetFolder = (DefaultAsset)EditorGUILayout.ObjectField("저장 폴더 (비우면 Sounds)", targetFolder, typeof(DefaultAsset), false);
            using (new EditorGUI.DisabledScope(source == null))
                if (GUILayout.Button("게임 사운드 폴더에 복사")) CopyToGameFolder();

            EditorGUILayout.Space();
            EditorGUILayout.LabelField("게임 폴더의 음원", EditorStyles.boldLabel);
            scroll = EditorGUILayout.BeginScrollView(scroll);
            foreach (var guid in AssetDatabase.FindAssets("t:AudioClip", new[] { Root }))
            {
                string path = AssetDatabase.GUIDToAssetPath(guid);
                var clip = AssetDatabase.LoadAssetAtPath<AudioClip>(path);
                if (clip == null) continue;
                EditorGUILayout.BeginHorizontal();
                EditorGUILayout.LabelField(path.Substring(Root.Length + 1));
                if (GUILayout.Button("듣기", GUILayout.Width(45))) Preview(clip);
                if (GUILayout.Button("시작", GUILayout.Width(45))) Assign(game, Fields[0], clip);
                if (GUILayout.Button("끌림", GUILayout.Width(45))) Assign(game, Fields[1], clip);
                if (GUILayout.Button("막힘", GUILayout.Width(45))) Assign(game, Fields[2], clip);
                EditorGUILayout.EndHorizontal();
            }
            EditorGUILayout.EndScrollView();
            if (!string.IsNullOrEmpty(message)) EditorGUILayout.HelpBox(message, MessageType.Info);
        }

        private static bool IsGameSound(string path) => path.StartsWith(Root + "/", StringComparison.Ordinal);

        private void Assign(PickupArrowGame game, string field, AudioClip clip)
        {
            var settings = new SerializedObject(game);
            settings.FindProperty(field).objectReferenceValue = clip;
            settings.ApplyModifiedProperties();
            message = "씬의 사운드가 변경되었습니다. 씬을 저장해 주세요.";
        }

        private void CopyToGameFolder()
        {
            string folder = targetFolder == null ? Root : AssetDatabase.GetAssetPath(targetFolder);
            if ((folder != Root && !IsGameSound(folder)) || !AssetDatabase.IsValidFolder(folder))
            {
                message = "Sounds 폴더 또는 그 하위 폴더를 선택하세요.";
                return;
            }
            var copy = CopyClip(source, folder);
            if (copy != null) message = "복사 완료: " + AssetDatabase.GetAssetPath(copy) + " (목록에서 용도를 선택하세요)";
        }

        private AudioClip CopyClip(AudioClip clip, string folder)
        {
            string sourcePath = AssetDatabase.GetAssetPath(clip);
            string destination = AssetDatabase.GenerateUniqueAssetPath(folder + "/" + Path.GetFileName(sourcePath));
            if (!AssetDatabase.CopyAsset(sourcePath, destination))
            {
                message = "음원을 복사하지 못했습니다.";
                return null;
            }
            AssetDatabase.ImportAsset(destination);
            var result = AssetDatabase.LoadAssetAtPath<AudioClip>(destination);
            if (result == null) message = "복사한 음원을 불러오지 못했습니다.";
            return result;
        }
    }
}
