import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, mkdir } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const project = fileURLToPath(new URL("../", import.meta.url));
const version = (await readFile(path.join(project, "ProjectSettings/ProjectVersion.txt"), "utf8")).match(/m_EditorVersion:\s*(\S+)/)?.[1] || "6000.6.11f1";
const command = process.argv[2] || "editor";
const candidates = [
  process.env.UNITY_EDITOR,
  path.join(homedir(), "Unity/Hub/Editor", version, "Editor/Unity"),
  path.join(homedir(), "Applications/Unity/Hub/Editor", version, "Editor/Unity"),
  `/Applications/Unity/Hub/Editor/${version}/Unity.app/Contents/MacOS/Unity`,
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, "Unity/Hub/Editor", version, "Editor/Unity.exe"),
].filter(Boolean);
const methods = {
  editor: "ProjectSetup.OpenGame",
  play: "ProjectSetup.StartPlay",
  test: "RegressionSuite.Run",
  build: "ProjectSetup.BuildLinux",
  "build-smoke": "ProjectSetup.BuildLinuxSmoke",
};
if (!(command in methods) && command !== "smoke") throw new Error("사용 가능 명령: editor, play, test, build, build-smoke, smoke");
const logs = await mkdtemp(path.join(tmpdir(), "pickup-arrow-unity-"));
const logfile = path.join(logs, command + ".log");
let executable, args;
if (command === "smoke") {
  if (process.platform !== "linux") throw new Error("이 실행 파일 검사는 Linux용입니다.");
  executable = path.join(project, "Builds/Smoke/PickupArrow.x86_64");
  if (!existsSync(executable)) throw new Error("먼저 npm run build:smoke를 실행해 주세요.");
  const output = process.env.PICKUP_SMOKE_OUTPUT || path.join(logs, "player");
  await mkdir(output, { recursive: true });
  args = ["-screen-width", "540", "-screen-height", "960", "-screen-fullscreen", "0",
    "--smoke-test", "--smoke-output", output, "-logFile", logfile];
  console.log("실행 파일 검사·화면 저장:", output);
} else {
  executable = candidates.find(existsSync);
  if (!executable) throw new Error(`Unity ${version}을 찾지 못했습니다. UNITY_EDITOR에 실행 파일을 지정해 주세요.`);
  args = ["-projectPath", project, "-executeMethod", "PickupArrow.Editor." + methods[command], "-logFile", logfile];
  if (command === "editor" || command === "play") {
    // The editor's default OpenGL context can fail on XWayland when entering Play mode.
    if (process.platform === "linux" && (process.env.WAYLAND_DISPLAY || process.env.XDG_SESSION_TYPE === "wayland"))
      args.push("-force-vulkan");
  } else {
    args.push("-batchmode", "-nographics", "-quit");
  }
  if (command === "test") args.push("-resultsPath", path.join(logs, "results.json"));
}
console.log("Unity", version, "·", command, "· 로그", logfile);
if (command === "editor" || command === "play") {
  const child = spawn(executable, args, { detached: true, stdio: "ignore" });
  child.on("error", error => { console.error(error.message); process.exitCode = 1; });
  child.unref();
} else {
  const child = spawn(executable, args, { stdio: "inherit" });
  const timer = setTimeout(() => { console.error("Unity 작업 제한 시간 초과"); child.kill("SIGTERM"); }, 600000);
  const code = await new Promise((resolve, reject) => { child.once("error", reject); child.once("close", resolve); }).finally(() => clearTimeout(timer));
  const log = await readFile(logfile, "utf8").catch(() => "");
  const failed = code !== 0 || /error CS\d+|FAIL |PLAYER SMOKE FAILED|Scripts have compiler errors/.test(log);
  if (failed) console.error(log.slice(-10000));
  else console.log(log.split("\n").filter(line => /PASS |Pickup Arrow regression:|Build completed|PLAYER SMOKE/.test(line)).join("\n"));
  process.exitCode = failed ? 1 : 0;
}
