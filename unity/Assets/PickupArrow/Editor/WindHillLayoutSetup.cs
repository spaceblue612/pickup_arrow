using PickupArrow.Runtime;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace PickupArrow.Editor
{
    public static class WindHillLayoutSetup
    {
        [MenuItem("Pickup Arrow/Build Color UI Layout")]
        public static void Build()
        {
            var kit = WindHillUiKitSetup.Ensure();
            WindHillSkinSetup.Apply(kit);
            EditorSceneManager.OpenScene(ProjectSetup.MainScene);
            var game = Object.FindAnyObjectByType<PickupArrowGame>();
            var layout = game.GetComponent<WindHillLayout>();
            if (layout == null) layout = game.gameObject.AddComponent<WindHillLayout>();
            layout.SetUiKit(kit);
            layout.Build();
            EditorSceneManager.MarkSceneDirty(game.gameObject.scene);
            EditorSceneManager.SaveScene(game.gameObject.scene);
            Debug.Log("Color uGUI layout saved to Main scene.");
        }
    }
}
