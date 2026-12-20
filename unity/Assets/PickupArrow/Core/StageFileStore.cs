using System.Collections.Generic;
using System.IO;
using System;
using System.Linq;

namespace PickupArrow.Core
{
    public static class StageFileStore
    {
        public static void Save(string path, IEnumerable<StageData> stages)
        {
            string json = StageCodec.EncodeBundle(stages);
            // Validate the whole bundle, including duplicate IDs, count and byte limits, before touching disk.
            StageCodec.DecodeBundle(json);
            // Editing geometry in the workshop must preserve the published mission and order.
            if (File.Exists(path))
            {
                var old = StageCodec.Array(StageCodec.Object(Json.Parse(File.ReadAllText(path)))["stages"]);
                if (old.Any(x=>StageCodec.Object(x).ContainsKey("mission")))
                {
                    var output = StageCodec.Object(Json.Parse(json));
                    var next = StageCodec.Array(output["stages"]);
                    if (next.Count != old.Count) throw new FormatException("V1 판 목록은 미션과 함께 변경하세요.");
                    for (int i=0;i<old.Count;i++)
                    {
                        var src=StageCodec.Object(old[i]);
                        var dest=StageCodec.Object(next[i]);
                        if (!Equals(src["id"],dest["id"])) throw new FormatException("V1 판 순서를 확인하세요.");
                        dest["mission"]=src["mission"];
                    }
                    json=Json.Stringify(output);
                    _ = new WindCatalog(json);
                }
            }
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
