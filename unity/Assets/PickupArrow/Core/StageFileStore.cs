using System.Collections.Generic;
using System.IO;

namespace PickupArrow.Core
{
    public static class StageFileStore
    {
        public static void Save(string path, IEnumerable<StageData> stages)
        {
            string json = StageCodec.EncodeBundle(stages);
            // Validate the whole bundle, including duplicate IDs, count and byte limits, before touching disk.
            StageCodec.DecodeBundle(json);
            string temporary = path + ".tmp";
            try
            {
                File.WriteAllText(temporary, json);
                if (File.Exists(path)) File.Replace(temporary, path, path + ".bak");
                else File.Move(temporary, path);
            }
            finally { if (File.Exists(temporary)) File.Delete(temporary); }
        }
    }
}
