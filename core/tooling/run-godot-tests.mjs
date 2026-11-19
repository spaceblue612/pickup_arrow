import { spawn } from "node:child_process";
import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repository = fileURLToPath(new URL("../../", import.meta.url));
const moduleName = process.argv[2];
if (!["core", "game"].includes(moduleName)) throw new Error("검사 대상은 core 또는 game이어야 합니다.");
if (moduleName === "game") await import("./setup-workspace.mjs");
const project = path.join(repository, moduleName === "game" ? "godot/game" : "core");
const requested = process.argv.slice(3);
const available = (await readdir(path.join(project, "tests"))).filter(name => /^test_.*\.gd$/.test(name)).sort();
if (requested.some(name => !available.includes(name))) throw new Error("알 수 없는 검사 이름입니다.");
const suites = requested.length ? requested : available;
const logs = await mkdtemp(path.join(tmpdir(), "pickup-arrow-" + moduleName + "-tests-"));
let failures = 0;
for (const suite of suites) {
  const started = Date.now();
  const child = spawn(process.env.ARROW_GODOT || "godot", [
    "--headless", "--log-file", path.join(logs, suite + ".log"),
    "--path", project, "--script", "res://tests/" + suite,
  ], { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, XDG_DATA_HOME: path.join(logs, "userdata") } });
  let output = "";
  child.stdout.on("data", chunk => { output += chunk; });
  child.stderr.on("data", chunk => { output += chunk; });
  const timeout = setTimeout(() => child.kill(), 180000);
  const code = await new Promise((resolve, reject) => { child.once("error", reject); child.once("close", resolve); }).finally(() => clearTimeout(timeout));
  const failed = code !== 0 || /SCRIPT ERROR:|^ERROR:/m.test(output);
  if (failed) failures++;
  console.log(`${failed ? "FAIL" : "PASS"} ${moduleName}/${suite} (${Date.now() - started}ms)`);
  if (failed) console.log(output.slice(-5000));
}
console.log(`${moduleName}: ${suites.length - failures}/${suites.length} 통과 · 로그 ${logs}`);
process.exitCode = failures ? 1 : 0;
