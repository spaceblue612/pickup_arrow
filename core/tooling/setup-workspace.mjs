import { lstat, mkdir, readFile, realpath, symlink, unlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repository = fileURLToPath(new URL("../../", import.meta.url));
const source = path.join(repository, "core/scripts");
const mount = path.join(repository, "godot/game/addons/pickup_core");
const relative = "../../../core/scripts";

await mkdir(path.dirname(mount), { recursive: true });
let entry;
try { entry = await lstat(mount); }
catch (error) { if (error.code !== "ENOENT") throw error; }
if (entry) {
  if (entry.isSymbolicLink()) {
    if (await realpath(mount) !== await realpath(source))
      throw new Error("공용 코어 연결이 다른 폴더를 가리킵니다: " + mount);
  } else if (entry.isFile() && (await readFile(mount, "utf8")).trim() === relative) {
    // Git may check out a symlink as a text file on Windows.
    await unlink(mount);
    entry = null;
  } else {
    throw new Error("공용 코어 연결 위치에 기존 파일·폴더가 있습니다: " + mount);
  }
}
if (!entry)
  await symlink(process.platform === "win32" ? source : relative, mount, process.platform === "win32" ? "junction" : "dir");
console.log("공용 코어 연결 확인: game/addons/pickup_core → core/scripts");

const labMount = path.join(repository, "tool/lab/godot/addons/pickup_core");
await mkdir(path.dirname(labMount), { recursive: true });
let labEntry;
try { labEntry = await lstat(labMount); } catch (error) { if (error.code !== "ENOENT") throw error; }
if (labEntry && (!labEntry.isSymbolicLink() || await realpath(labMount) !== await realpath(source))) throw Error("실험실 코어 연결 위치를 확인해 주세요: " + labMount);
if (!labEntry) await symlink(process.platform === "win32" ? source : path.relative(path.dirname(labMount), source), labMount, process.platform === "win32" ? "junction" : "dir");
console.log("실험실 공용 코어 연결 확인");
