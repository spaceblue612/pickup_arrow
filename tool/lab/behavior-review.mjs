import { readFile } from "node:fs/promises";
import { hash } from "../../core/contracts/content-hash.mjs";
export async function behaviorReview(engine) {
  let verification = null;
  try {
    verification = JSON.parse(
      await readFile(
        new URL("./behavior-verification.json", import.meta.url),
        "utf8",
      ),
    );
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  const verified =
    verification?.engineHash === engine.version && verification?.pass === true;
  const value = {
    behavior: "parallel_flow/v1",
    name: "주변 몸통 흐름을 나란히 배치",
    engineHash: engine.version,
    verified,
    verification,
    source:
      engine.sources.find((v) => v.file.endsWith("placement_engine.gd"))
        ?.source ?? "",
    notice:
      "기준 화살 주변에 동반 화살을 추가하고 전체 해결 가능성을 검사합니다. 이 승인은 실험실에서의 사용에만 해당합니다.",
  };
  return { ...value, hash: hash(value) };
}
