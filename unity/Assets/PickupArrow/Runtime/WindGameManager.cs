using PickupArrow.Core;
using UnityEngine;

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
            var world = JsonUtility.FromJson<WindWorld>(Resources.Load<TextAsset>("wind-world").text);
            var catalog = new WindCatalog(Resources.Load<TextAsset>("stages").text);
            var nextStorage = new WindStorage(file);
            var progress = nextStorage.Load(world);
            storage = nextStorage;
            World = world;
            Catalog = catalog;
            Progress = progress;
        }

        internal void Save() => storage.Write(Progress);

        internal void SelectPresentation(bool development)
        {
            DevelopmentMode = development && Debug.isDebugBuild;
            PresentationChosen = true;
        }
    }
}
