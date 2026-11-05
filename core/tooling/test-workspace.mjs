import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

await import("./setup-workspace.mjs");
const repository = fileURLToPath(new URL("../../", import.meta.url));
const groups = [
  [process.execPath, ["core/tooling/test-core.mjs"]],
  [process.execPath, ["core/tooling/run-godot-tests.mjs", "game"]],
  [process.platform === "win32" ? "npm.cmd" : "npm", ["run", "test", "--workspace", "pickup-arrow-editor"]],
  [process.platform === "win32" ? "npm.cmd" : "npm", ["run", "test:integrations", "--workspace", "pickup-arrow-editor"]],
  [process.platform === "win32" ? "npm.cmd" : "npm", ["run", "test", "--workspace", "@pickup-arrow/server"]],
];
let failed = false;
for (const [command, args] of groups) {
  const child = spawn(command, args, { cwd: repository, stdio: "inherit", shell: process.platform === "win32" && command === "npm.cmd" });
  const code = await new Promise((resolve, reject) => { child.once("error", reject); child.once("close", resolve); });
  if (code !== 0) failed = true;
}
process.exitCode = failed ? 1 : 0;
