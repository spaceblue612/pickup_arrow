using PickupArrow.Core;
using UnityEngine;
using System.Linq;

namespace PickupArrow.Runtime
{
    public sealed class WindGameManager : MonoBehaviour
    {
        public static WindGameManager Instance { get; private set; }
        public WindWorld World { get; private set; }
        public WindCatalog Catalog { get; private set; }
        public WindSave Progress { get; private set; }
        public bool DevelopmentMode { get; private set; }
        internal bool PresentationChosen { get; private set; }

        WindStorage storage;
        internal int StudioIndex { get; private set; } = -1;
        internal bool ThemeStart { get; private set; }
#if UNITY_EDITOR
        [System.Serializable] class Launch { public int index; public bool themeStart; }
        internal string StudioFile { get; private set; }
#endif

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
        static void ResetInstance() => Instance = null;

        internal static WindGameManager GetOrCreate()
        {
            if (Instance) return Instance;
            Instance = new GameObject("Wind Game Manager").AddComponent<WindGameManager>();
            DontDestroyOnLoad(Instance.gameObject);
            return Instance;
        }

        internal void Load(string file)
        {
            string data=Resources.Load<TextAsset>("studio-service")?.text;
#if UNITY_EDITOR
            StudioFile=UnityEditor.SessionState.GetString("PickupArrow.Studio","");
            if(StudioFile.Length>0)
            {
                data=System.IO.File.ReadAllText(StudioFile);
                var launch=JsonUtility.FromJson<Launch>(data);
                StudioIndex=launch.index;
                ThemeStart=launch.themeStart;
                file=StudioFile+".save";
            }
#endif
            var world = JsonUtility.FromJson<WindWorld>(data??Resources.Load<TextAsset>("wind-world").text);
            var catalog = new WindCatalog(data??Resources.Load<TextAsset>("stages").text);
            if(data!=null) world.CheckStudio(catalog);
            else foreach(var pack in Resources.LoadAll<TextAsset>("LetterPacks").OrderBy(a=>a.name,System.StringComparer.Ordinal))
                world.Append(pack.text,catalog);
            var nextStorage = new WindStorage(file);
            var progress = nextStorage.Load(world);
            storage = nextStorage;
            World = world;
            Catalog = catalog;
            Progress = progress;
        }

        internal void Save() => storage.Write(Progress);
#if DEVELOPMENT_BUILD || UNITY_EDITOR
        internal void ResetProgress() => Progress = storage.ResetProgress(World,Progress.mute);
#endif

        internal void SelectPresentation(bool development)
        {
            DevelopmentMode = development && Debug.isDebugBuild;
            PresentationChosen = true;
        }
    }
}
