import {
  app,
  BrowserWindow,
  ipcMain,
  session,
  dialog,
  safeStorage,
} from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mkdir, realpath, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { LabStore, durableJson } from "./store.mjs";
import { LearningService } from "./service.mjs";
import { ResponsesAdapter } from "./llm/adapter.mjs";
import { ConnectionSettings } from "./llm/config.mjs";
import { CodexClient } from "../integrations/llm/codex.mjs";
import { createBoardRenderer } from "./board-scene.mjs";
import { createEngine } from "./engine.mjs";
import {
  CRITERIA,
  FEATURE_SPECS,
  measureFeatures,
} from "../../core/contracts/placement-learning.mjs";
import { randomUUID } from "node:crypto";
import { behaviorReview } from "./behavior-review.mjs";
import { flowLabArguments, launchLab } from "../src/lab-launcher.mjs";

// Stable software compositing keeps the displayed board identical on desktop GPU backends.
app.disableHardwareAcceleration();

const root = fileURLToPath(new URL("../../", import.meta.url));
const smoke = process.argv.includes("--smoke-test");
const directory = smoke
  ? await mkdtemp(path.join(tmpdir(), "arrow-learning-smoke-"))
  : path.join(root, "tool/lab-data");
await mkdir(directory, { recursive: true });
const actual = await realpath(directory),
  authoring = await realpath(path.join(root, "tool/authoring")).catch((e) => {
    if (e.code === "ENOENT") return path.join(root, "tool/authoring");
    throw e;
  });
if (actual === authoring || actual.startsWith(authoring + path.sep))
  throw Error("실험 자료와 제작 자료의 저장 경로가 겹칩니다.");
app.setPath("userData", path.join(directory, "profile"));
const owns = app.requestSingleInstanceLock();
if (!owns) {
  if (process.send) process.send({ type: "lab:ready" }, () => app.exit(0));
  else app.exit(0);
}
let win, service, renderer;
function handle(name, operation) {
  ipcMain.handle("lab:" + name, async (event, ...args) => {
    if (
      event.sender !== win.webContents ||
      event.senderFrame !== win.webContents.mainFrame ||
      event.senderFrame.url !== new URL("./index.html", import.meta.url).href
    )
      throw Error("허용되지 않은 요청 출처");
    try {
      return { ok: true, value: await operation(...args) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });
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
  const connection = await new ConnectionSettings(
    directory,
    safeStorage,
  ).init();
  const codexClient = new CodexClient();
  let adapter = new ResponsesAdapter({
    codexClient,
    key: (snapshot) => connection.key(snapshot),
  });
  if (smoke) {
    const { FixtureAdapter, fixtureConnection } =
      await import("../tests/learning-fixture.mjs");
    adapter = new FixtureAdapter();
    Object.assign(connection, { public: () => fixtureConnection });
  }
  const engine = await createEngine(root);
  renderer = createBoardRenderer(BrowserWindow);
  service = await new LearningService({
    store: new LabStore(directory),
    adapter,
    engine,
    renderBoard: (stage) => renderer.render(stage),
    connection,
    behaviorReview: await behaviorReview(engine),
  }).init();
  win = new BrowserWindow({
    width: 1500,
    height: 1000,
    minWidth: 1100,
    minHeight: 760,
    title: "Arrow Studio · 배치 학습 실험실",
    backgroundColor: "#0a0d3a",
    webPreferences: {
      preload: fileURLToPath(new URL("./preload.cjs", import.meta.url)),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  handle("load", () => service.view());
  handle("openFlowLab", () => launchLab(process.execPath, flowLabArguments(app.commandLine)));
  handle("round", (id, roundId) => service.evaluatedRound(id, roundId));
  handle("command", (name, payload) => {
    if (connectionMutation || connectionCheck)
      throw Error("연결 작업을 마친 뒤 실험을 진행해 주세요.");
    return service.command(name, payload);
  });
  let connectionCheck = false,
    connectionMutation = false;
  handle("connections", async (action, input) => {
    if (smoke) throw Error("검사 모드에서는 실제 연결 설정을 바꾸지 않습니다.");
    if (connectionCheck || connectionMutation)
      throw Error("연결 작업이 진행 중입니다.");
    connectionMutation = true;
    try {
      await connection.change(action, input, {
        beforeRuntimeChange: async () => {
          await service.close();
          for (const state of await service.store.list())
            if (
              state.runs.at(-1) &&
              ["running", "awaiting_human"].includes(state.runs.at(-1).status)
            )
              await service.store.update(state.id, undefined, null, (s) => {
                s.cancelEpoch++;
                s.runs.at(-1).status = "paused";
                s.status = "paused";
              });
        },
      });
      return service.view();
    } finally {
      connectionMutation = false;
    }
  });
  handle("codexStatus", async (executable) => {
    if (typeof executable !== "string" || executable.length > 1000)
      throw Error("Codex 실행 파일 경로 오류");
    return codexClient.status(executable || "codex");
  });
  handle("checkConnection", async () => {
    if (smoke) return service.view();
    if (connectionCheck || connectionMutation)
      throw Error("연결 작업이 진행 중입니다.");
    if (service.workers.size)
      throw Error("실험 작업을 중단한 뒤 연결 검사를 진행해 주세요.");
    const selected = connection.public();
    if (
      !selected.id ||
      (selected.requiresApiKey !== false && !selected.keyAvailable)
    )
      throw Error("실행할 연결과 API 키를 설정해 주세요.");
    connectionCheck = true;
    try {
      const checkId = randomUUID(),
        checkPath = path.join(
          directory,
          "connection-checks",
          checkId + ".json",
        );
      await durableJson(checkPath, {
        id: checkId,
        kind: "connection_check",
        version: selected.version,
        decision: "approved",
        actor: "user",
        status: "running",
        callLimit: 1,
        startedAt: new Date().toISOString(),
      });
      try {
        const board = {
          id: "STAGE-CONNECTION",
          grid_size: [4, 4],
          blocked_cells: [],
          arrows: [
            {
              id: "A",
              head_cell: [1, 1],
              cells: [
                [1, 1],
                [2, 1],
              ],
              direction: "LEFT",
            },
          ],
        };
        const image = await renderer.render(board),
          features = measureFeatures(board, {
            dependency_depth: 1,
            initial_extractable_ratio: 1,
          });
        const response = await adapter.execute(
          "predict_board",
          {
            board,
            features,
            criteria: CRITERIA,
            featureSpecs: FEATURE_SPECS,
            rule: null,
          },
          selected,
          { image },
        );
        await durableJson(checkPath, {
          id: checkId,
          version: selected.version,
          status: "completed",
          audit: response.audit,
          at: new Date().toISOString(),
        });
        await connection.markVerified(selected.version);
        return service.view();
      } catch (error) {
        await durableJson(checkPath, {
          id: checkId,
          version: selected.version,
          status: "failed",
          error: error.message,
          at: new Date().toISOString(),
        });
        throw error;
      }
    } finally {
      connectionCheck = false;
    }
  });
  handle("export", async (id) => {
    const profile = await service.exportProfile(id);
    const result = await dialog.showSaveDialog(win, {
      title: "최종 확정한 배치 로직 내보내기",
      defaultPath: `placement-${id}.json`,
      filters: [{ name: "배치 로직 프로필", extensions: ["json"] }],
    });
    if (result.canceled) return null;
    const file = path.resolve(result.filePath);
    if (
      file.includes(path.sep + ".godot" + path.sep) ||
      file.startsWith(path.join(root, "godot/game/data") + path.sep) ||
      file.startsWith(actual + path.sep)
    )
      throw Error("운영 데이터·실험 저장 파일을 덮어쓸 수 없습니다.");
    await durableJson(file, profile);
    return file;
  });
  let closing = false;
  win.on("close", (event) => {
    if (closing) return;
    event.preventDefault();
    void service.close().finally(() => {
      closing = true;
      renderer.close();
      win.destroy();
      app.quit();
    });
  });
  app.on("window-all-closed", () => app.quit());
  await win.loadFile(fileURLToPath(new URL("./index.html", import.meta.url)));
  if (process.send) process.send({ type: "lab:ready" });
  if (smoke) {
    try {
      const { runLearningSmoke } = await import("../tests/learning-smoke.mjs");
      await runLearningSmoke(win, service, directory, adapter);
      await service.close();
      closing = true;
      renderer.close();
      app.quit();
    } catch (error) {
      console.error(error);
      closing = true;
      renderer.close();
      app.exit(1);
    }
  }
}
if (owns)
  void start().catch((error) => {
    console.error(error);
    app.exit(1);
  });
