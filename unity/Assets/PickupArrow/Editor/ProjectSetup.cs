using System;
using System.IO;
using PickupArrow.Runtime;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace PickupArrow.Editor
{
    [InitializeOnLoad]
    public static class ProjectSetup
    {
        public const string MainScene = "Assets/Scenes/Main.unity";
        static ProjectSetup()
        {
            if (!File.Exists(MainScene)) EditorApplication.delayCall += EnsureProject;
        }

        [MenuItem("Pickup Arrow/Open Game")]
        public static void OpenGame()
        {
            EnsureProject();
            if (EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) EditorSceneManager.OpenScene(MainScene);
        }

        public static void StartPlay()
        {
            OpenGame();
            EditorApplication.EnterPlaymode();
        }

        public static void EnsureProject()
        {
            PlayerSettings.companyName = "PickupArrow";
            PlayerSettings.productName = "Pickup Arrow";
            PlayerSettings.defaultScreenWidth = 540;
            PlayerSettings.defaultScreenHeight = 960;
            PlayerSettings.fullScreenMode = FullScreenMode.Windowed;
            PlayerSettings.resizableWindow = true;
            PlayerSettings.defaultInterfaceOrientation = UIOrientation.Portrait;
            PlayerSettings.runInBackground = false;
            PlayerSettings.SetApplicationIdentifier(UnityEditor.Build.NamedBuildTarget.Standalone, "com.pickuparrow.game");
            PlayerSettings.SetApplicationIdentifier(UnityEditor.Build.NamedBuildTarget.Android, "com.pickuparrow.game");
            if (!File.Exists(MainScene))
            {
                if (!Application.isBatchMode && SceneManager.GetActiveScene().isDirty &&
                    !EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
                var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
                var game = new GameObject("Pickup Arrow", typeof(PickupArrowGame));
                var motion = new GameObject("Arrow Motion", typeof(ArrowMotionSettings));
                motion.transform.SetParent(game.transform, false);
                var gameSettings = new SerializedObject(game.GetComponent<PickupArrowGame>());
                gameSettings.FindProperty("arrowMotion").objectReferenceValue = motion.GetComponent<ArrowMotionSettings>();
                var rendererObject = new GameObject("Board Renderer", typeof(ArrowBoardRenderer));
                rendererObject.transform.SetParent(game.transform, false);
                gameSettings.FindProperty("boardRenderer").objectReferenceValue = rendererObject.GetComponent<ArrowBoardRenderer>();
                foreach (string variant in new[] { "short", "medium", "long" })
                    gameSettings.FindProperty(variant + "Clip").objectReferenceValue = AssetDatabase.LoadAssetAtPath<AudioClip>(variant == "long" ? "Assets/PickupArrow/Sounds/arrow_loop.wav" : "Assets/PickupArrow/Sounds/arrow_move.wav");
                gameSettings.FindProperty("blockedClip").objectReferenceValue = AssetDatabase.LoadAssetAtPath<AudioClip>("Assets/PickupArrow/Sounds/arrow_blocked.wav");
                gameSettings.ApplyModifiedPropertiesWithoutUndo();
                var camera = new GameObject("Main Camera", typeof(Camera), typeof(AudioListener));
                camera.tag = "MainCamera";
                var component = camera.GetComponent<Camera>();
                component.clearFlags = CameraClearFlags.SolidColor;
                component.backgroundColor = new Color32(24, 32, 51, 255);
                component.orthographic = true;
                component.transform.position = new Vector3(0, 0, -10);
                Directory.CreateDirectory("Assets/Scenes");
                EditorSceneManager.SaveScene(scene, MainScene);
            }
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(MainScene, true) };
            AssetDatabase.SaveAssets();
        }

        [MenuItem("Pickup Arrow/Build Linux Player")]
        public static void BuildLinux()
        {
            BuildLinuxPlayer(false);
        }

        public static void BuildLinuxSmoke()
        {
            BuildLinuxPlayer(true);
        }

        public static void BuildLinuxAll()
        {
            BuildLinuxPlayer(true);
            BuildLinuxPlayer(false);
        }

        private static void BuildLinuxPlayer(bool development)
        {
            EnsureProject();
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
                scenes = new[] { MainScene }, locationPathName = "Builds/" + (development ? "Smoke" : "Linux") + "/PickupArrow.x86_64",
                target = BuildTarget.StandaloneLinux64, options = development ? BuildOptions.Development : BuildOptions.None
            });
            if (report.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
                throw new Exception("Linux build failed: " + report.summary.result);
        }
    }
}
