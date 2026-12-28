using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace PickupArrow.Editor
{
    [InitializeOnLoad]
    static class StudioPlay
    {
        [Serializable] class Request { public string ticket; public long expires; }
        const string Key="PickupArrow.Studio";
        static double next;
        static StudioPlay()
        {
            if(Application.isBatchMode) return;
            EditorApplication.update+=Poll;
            EditorApplication.playModeStateChanged+=state=>{
                if(state==PlayModeStateChange.EnteredEditMode) SessionState.EraseString(Key);
            };
        }
        static void Poll()
        {
            if(EditorApplication.timeSinceStartup<next || EditorApplication.isCompiling ||
                EditorApplication.isPlayingOrWillChangePlaymode || EditorApplication.isUpdating) return;
            next=EditorApplication.timeSinceStartup+1;
            string folder=Path.GetFullPath("../tool/authoring/studio");
            string file=Path.Combine(folder,"play.json");
            if(!File.Exists(file)) return;
            try
            {
                var request=JsonUtility.FromJson<Request>(File.ReadAllText(file));
                if(!Guid.TryParseExact(request.ticket,"D",out _) ||
                    DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()>request.expires) return;
                if(!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) { File.Delete(file); return; }
                File.Delete(file);
                if(SceneManager.GetActiveScene().path!=ProjectSetup.MainScene)
                    EditorSceneManager.OpenScene(ProjectSetup.MainScene);
                SessionState.SetString(Key,Path.Combine(folder,request.ticket+".json"));
                EditorApplication.EnterPlaymode();
            }
            catch(Exception ex) { Debug.LogException(ex); }
        }
    }
}
