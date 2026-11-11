import { app, BrowserWindow, ipcMain, dialog, session } from "electron";
import { mkdtemp, mkdir } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { createPlacementEngine } from "../../core/host/placement-engine.mjs";
import { durableJson } from "../lab/store.mjs";
import { FlowLabService } from "./service.mjs";

app.disableHardwareAcceleration();
const root = fileURLToPath(new URL("../../", import.meta.url));
const smoke = process.argv.includes("--smoke-test");
const directory = smoke
  ? await mkdtemp(path.join(tmpdir(), "near-flow-smoke-"))
  : path.join(root, "tool/lab-data/near-flow");
await mkdir(directory, { recursive: true });
app.setPath("userData", path.join(directory, "profile"));
const owns = app.requestSingleInstanceLock();
let win, service;
if (!owns) {
  if (process.send) process.send({ type: "lab:ready" }, () => app.exit(0));
  else app.exit(0);
}
async function start() {
  app.on("second-instance", () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });
  await app.whenReady();
  session.defaultSession.setPermissionRequestHandler((_c, _p, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  service = await new FlowLabService({
    directory,
    engine: await createPlacementEngine(root),
    onProgress: (progress) => win?.webContents.send("flow:progress", progress),
  }).init();
  win = new BrowserWindow({
    width: 1480,
    height: 980,
    minWidth: 1000,
    minHeight: 700,
    title: "Arrow Studio · 가까운 흐름 실험",
    backgroundColor: "#0c1032",
    webPreferences: {
      preload: fileURLToPath(new URL("./preload.cjs", import.meta.url)),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  const url = new URL("./index.html", import.meta.url).href;
  ipcMain.handle("flow:command", async (event, name, input) => {
    if (
      event.sender !== win.webContents ||
      event.senderFrame !== win.webContents.mainFrame ||
      event.senderFrame.url !== url
    )
      throw Error("허용되지 않은 요청 출처");
    try {
      if (name === "load") return { ok: true, value: await service.view() };
      if (name === "cancel") service.cancel();
      else if (name === "create") await service.createPool(input);
      else if (name === "compare") await service.compare(input);
      else if (name === "next") await service.next();
      else if (name === "review-start") {
        await service.startReview(input);
        await service.nextReview();
      } else if (name === "review-next") await service.nextReview();
      else if (name === "review-stop") await service.stopReview();
      else if (name === "review-extend") {
        await service.extendReview();
        await service.nextReview();
      } else if (name === "evaluate") await service.evaluate(input);
      else if (name === "open") await service.open(input);
      else if (name === "export") {
        const data = await service.exportData();
        const result = await dialog.showSaveDialog(win, {
          defaultPath: "near-flow-data.json",
          filters: [{ name: "가까운 흐름 실험 데이터", extensions: ["json"] }],
        });
        if (!result.canceled) {
          const file = path.resolve(result.filePath);
          const relative = path.relative(root, file);
          if (
            (!relative.startsWith(".." + path.sep) && relative !== "..") ||
            file.includes(path.sep + ".godot" + path.sep)
          )
            throw Error(
              "실험 원본과 제작 자료를 보호하기 위해 저장소 밖에 내보내 주세요.",
            );
          await durableJson(file, data);
        }
      } else throw Error("지원하지 않는 실험 명령입니다.");
      return { ok: true, value: await service.view() };
    } catch (error) {
      return {
        ok: false,
        error: error.message,
        value: await service.view().catch(() => null),
      };
    }
  });
  let closing = false;
  win.on("close", (event) => {
    if (closing) return;
    event.preventDefault();
    service.cancel();
    const timer = setInterval(() => {
      if (service.busy) return;
      clearInterval(timer);
      closing = true;
      win.destroy();
      app.quit();
    }, 50);
  });
  app.on("window-all-closed", () => app.quit());
  await win.loadURL(url);
  if (process.send) process.send({ type: "lab:ready" });
  if (smoke) {
    try {
      const { runFlowLabSmoke } = await import("../tests/flow-lab-smoke.mjs");
      await runFlowLabSmoke(win, service, directory);
      closing = true;
      win.destroy();
      app.quit();
    } catch (error) {
      console.error(error);
      app.exit(1);
    }
  }
}
if (owns)
  start().catch((error) => {
    console.error(error);
    app.exit(1);
  });
