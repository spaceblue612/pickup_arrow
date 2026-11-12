import { spawn } from "node:child_process";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const cwd = fileURLToPath(new URL("../", import.meta.url));
const suites = (await readdir(path.join(cwd, "tests/node"))).filter(name => name.endsWith(".test.mjs")).sort().map(name => "tests/node/" + name);
const groups = [["--test", ...suites], ["tooling/run-godot-tests.mjs", "core"]];
let failed = false;
for (const args of groups) {
  const child = spawn(process.execPath, args, { cwd, stdio: "inherit" });
  const code = await new Promise((resolve, reject) => { child.once("error", reject); child.once("close", resolve); });
  if (code !== 0) failed = true;
}
process.exitCode = failed ? 1 : 0;
