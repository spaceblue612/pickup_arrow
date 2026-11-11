import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

// Electron runtime switches belong before the application entry point.
export function labArguments(commandLine) {
  const args = [];
  for (const name of ["no-sandbox", "disable-gpu", "ozone-platform"]) {
    if (!commandLine.hasSwitch(name)) continue;
    const value = commandLine.getSwitchValue(name);
    args.push(`--${name}${value ? `=${value}` : ""}`);
  }
  return [...args, fileURLToPath(new URL("../lab/main.mjs", import.meta.url))];
}

export function flowLabArguments(commandLine) {
  return [...labArguments(commandLine).slice(0, -1), fileURLToPath(new URL("../flow-lab/main.mjs", import.meta.url))];
}

export function launchLab(executable, args, spawnChild = spawn) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  return new Promise((resolve, reject) => {
    const child = spawnChild(executable, args, {
      detached: true,
      stdio: ["ignore", "ignore", "pipe", "ipc"],
      env,
    });
    let errors = "";
    let settled = false;
    const timer = setTimeout(() => finish(new Error("실험실 창을 여는 데 시간이 초과되었습니다.")), 20000);
    function finish(error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (child.connected) child.disconnect();
      child.stderr?.destroy();
      child.unref();
      if (error) reject(error); else resolve();
    }
    child.stderr?.on("data", chunk => { errors = (errors + chunk.toString()).slice(-3000); });
    child.on("error", error => finish(new Error(`실험실 실행 실패: ${error.message}`)));
    child.on("exit", (code, signal) => finish(new Error(`실험실이 시작되기 전에 종료되었습니다 (${signal || code}). ${errors}`)));
    child.on("message", message => {
      if (message?.type === "lab:ready") finish();
    });
  });
}
