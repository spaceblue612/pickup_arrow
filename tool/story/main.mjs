import { app, BrowserWindow, ipcMain, safeStorage, dialog } from "electron";
import { mkdir, readFile, readdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { ConnectionSettings } from "../lab/llm/config.mjs";
import { StructuredClient } from "../integrations/llm/client.mjs";
import { validateConnection } from "../integrations/llm/catalog.mjs";
import { durableJson } from "../lab/store.mjs";
import {
  schema,
  validate,
  intents,
  goals,
  instructions,
  example,
} from "./plan.mjs";
import {
  root,
  resources,
  build,
  measure,
  produce,
  verify,
  checkLayouts,
  pack,
  warnings,
} from "./produce.mjs";

const smoke = process.argv.includes("--smoke-test");
const base = smoke
  ? await mkdtemp(path.join(tmpdir(), "story-test-"))
  : path.join(root, "tool/authoring/stories");
const packs = smoke
  ? path.join(base, "packs")
  : path.join(resources, "LetterPacks");
const url = new URL("./index.html", import.meta.url).href;
const read = async (file) => JSON.parse(await readFile(file, "utf8"));
const list = async (dir) =>
  (
    await readdir(dir).catch((e) => {
      if (e.code === "ENOENT") return [];
      throw e;
    })
  )
    .filter((f) => f.endsWith(".json"))
    .sort();
let window, task, last, active;
async function publishedMaps() {
  const { stages } = await read(path.join(resources, "stages.json"));
  for (const file of await list(packs))
    stages.push(...(await read(path.join(packs, file))).stages);
  return stages;
}
function archiveName(theme, type) {
  return (
    Date.now() +
    "-" +
    type +
    "-" +
    theme.title.replace(/[^가-힣a-zA-Z0-9 ]/g, "") +
    ".json"
  );
}
app.setPath(
  "userData",
  smoke ? base : path.join(app.getPath("userData"), "story-studio"),
);
async function start() {
  await app.whenReady();
  const profiles = await new ConnectionSettings(
    smoke ? base : path.join(root, "tool/lab-data"),
    safeStorage,
  ).init();
  const client = smoke
    ? {
        execute: async () => ({
          output: { themes: [{ ...example, title: "답장을 기다리는 아침" }] },
        }),
      }
    : new StructuredClient({ key: (c) => profiles.key(c) });
  const connection = () =>
    profiles.public().activeId
      ? profiles.public()
      : validateConnection({ provider: "codex-cli", model: "gpt-6.1-terra" });
  const status = (text) => {
    if (!window.isDestroyed()) window.webContents.send("progress", text);
  };
  async function existing() {
    const world = await read(path.join(resources, "wind-world.json"));
    const previous = world.letters.map((l) => ({
      title: l.title,
      count: l.grades.length,
    }));
    for (const f of await list(packs)) {
      const { letter } = await read(path.join(packs, f));
      previous.push({ title: letter.title, count: letter.grades.length });
    }
    return previous;
  }
  const commands = {
    async info() {
      return {
        model: connection().model,
        archives: (await list(base)).reverse(),
        published: await existing(),
      };
    },
    async draft({ brief, themes }, signal) {
      const c = connection();
      if (c.id && !c.verified)
        throw Error("배치 실험실에서 선택한 LLM 연결을 먼저 검사하세요.");
      const { output } = await client.execute({
        connection: c,
        instructions,
        schema,
        schemaName: "storyboard",
        input: {
          brief,
          goals,
          intents,
          existing: await existing(),
          planned: themes.map((t) => ({
            title: t.title,
            count: t.scenes.reduce((sum, s) => sum + s.count, 0),
          })),
        },
        signal,
      });
      if (!Array.isArray(output.themes) || !output.themes.length)
        throw Error("생성된 사연이 없습니다.");
      output.themes.forEach(validate);
      return output.themes;
    },
    async save({ themes }) {
      themes.forEach(validate);
      const name = Date.now() + "-draft.json";
      await durableJson(path.join(base, name), { themes });
      return name;
    },
    async load(name, signal) {
      if (!(await list(base)).includes(name))
        throw Error("저장본을 찾지 못했습니다.");
      const data = await read(path.join(base, name));
      data.themes.forEach(validate);
      last = null;
      active = data.results ? data : null;
      return data;
    },
    async verify(_, signal) {
      if (!active) throw Error("배치 초안을 먼저 열어주세요.");
      last = null;
      const theme = active.themes[0];
      const results = await verify(active.results, signal);
      const flags = warnings(results);
      const name = archiveName(theme, "report");
      const report = { themes: [theme], results, flags };
      let blocked = "";
      try {
        const bundle = pack(theme, results);
        checkLayouts(bundle.stages, await publishedMaps());
        last = { bundle, flags };
      } catch (error) {
        blocked = error.message;
      }
      await durableJson(path.join(base, name), report);
      active = report;
      return { ...report, name, blocked };
    },
    async replace(index, signal) {
      if (!active) throw Error("배치 초안을 먼저 열어주세요.");
      return commands.generate(
        {
          theme: active.themes[0],
          seed: Math.floor(Math.random() * 1e9),
          replace: index,
          previous: active.results,
        },
        signal,
      );
    },
    async batch({ themes }, signal) {
      themes.forEach(validate);
      const existing = await publishedMaps();
      for (const [index, theme] of themes.entries()) {
        signal.throwIfAborted();
        const data = await commands.generate(
          {
            theme,
            existing,
            seed: Math.floor(Math.random() * 1e9),
            prefix:
              index + 1 + "/" + themes.length + "편 · " + theme.title + " · ",
          },
          signal,
        );
        existing.push(...data.results.map((r) => r.stage));
      }
      return themes.length;
    },
    async generate(
      { theme, seed, prefix = "", existing, replace, previous },
      signal,
    ) {
      last = null;
      const results = await produce(theme, {
        replace,
        previous,
        existing: existing ?? (await publishedMaps()),
        seed: smoke ? 1 : seed,
        progress: (s) => status(prefix + s),
        signal,
      });
      const name = archiveName(theme, "layout");
      const draft = { themes: [theme], results };
      await durableJson(path.join(base, name), draft);
      active = draft;
      return { ...active, name };
    },
    async current(_, signal) {
      last = null;
      await build(signal);
      const { stages } = await read(path.join(resources, "stages.json"));
      const { letters } = await read(path.join(resources, "wind-world.json"));
      const sections = letters.map((l) => ({
        title: l.title,
        stages: stages.splice(0, l.grades.length),
      }));
      if (stages.length)
        sections.push({ title: "특별 판 · 일반 판 기준 비교", stages });
      for (const f of await list(packs)) {
        const data = await read(path.join(packs, f));
        sections.push({ title: data.letter.title, stages: data.stages });
      }
      for (const section of sections) {
        status(section.title + " 검사 중");
        const reports = await measure(section.stages, signal);
        section.results = section.stages.map((stage, i) => ({
          stage,
          metrics: reports[i],
          row: { types: stage.mission.goals.map((g) => g.type) },
        }));
        section.flags = warnings(section.results);
        delete section.stages;
      }
      return sections;
    },
    async publish() {
      if (!last) throw Error("먼저 사연을 생성하고 검증하세요.");
      const { bundle, flags } = last;
      checkLayouts(bundle.stages, await publishedMaps());
      const titles = await existing();
      if (titles.some((t) => t.title === bundle.letter.title))
        throw Error("이미 같은 제목이 있습니다.");
      if (!smoke) {
        const { response } = await dialog.showMessageBox(window, {
          type: "question",
          buttons: ["취소", "새 편지 추가"],
          defaultId: 0,
          cancelId: 0,
          message:
            bundle.letter.title +
            " · " +
            bundle.stages.length +
            "판을 Unity에 추가할까요?",
          detail:
            "검토 표시 " +
            flags.filter((a) => a.length).length +
            "판. 기존 순서와 저장 진행을 유지하려면 배포한 파일을 삭제하거나 순서를 바꾸지 마세요.",
        });
        if (response !== 1) return "";
      }
      await mkdir(packs, { recursive: true });
      const files = await list(packs);
      const name = Date.now() + "-letter.json";
      if (files.length && name <= files.at(-1))
        throw Error(
          "기존 편지보다 뒤에 추가할 수 없습니다. 파일 순서와 시스템 시각을 확인하세요.",
        );
      const file = path.join(packs, name);
      await writeFile(file, JSON.stringify(bundle, null, 2) + "\n", {
        flag: "wx",
      });
      last = null;
      return file;
    },
  };
  ipcMain.handle("story", async (event, op, data) => {
    if (
      event.sender !== window.webContents ||
      event.senderFrame !== window.webContents.mainFrame ||
      event.senderFrame.url !== url
    )
      throw Error("잘못된 요청");
    if (op === "cancel") {
      task?.abort();
      return;
    }
    if (task || !Object.hasOwn(commands, op))
      throw Error("진행 중인 작업을 확인하세요.");
    task = new AbortController();
    try {
      return await commands[op](data, task.signal);
    } finally {
      task = null;
    }
  });
  window = new BrowserWindow({
    width: 1450,
    height: 940,
    minWidth: 1150,
    minHeight: 730,
    show: !smoke,
    backgroundColor: "#f5f4ee",
    webPreferences: {
      preload: fileURLToPath(new URL("./preload.cjs", import.meta.url)),
      sandbox: true,
      contextIsolation: true,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (e) => e.preventDefault());
  window.on("closed", () => {
    task?.abort();
    app.quit();
  });
  window.removeMenu();
  await window.loadURL(url);
  if (smoke) {
    try {
      await window.webContents.executeJavaScript("window.smoke()");
      await new Promise((resolve) => setTimeout(resolve, 450));
      const picture = await window.webContents.capturePage();
      await writeFile(
        path.join(base, "preview.png"),
        picture.resize({ width: 1050 }).toPNG(),
      );
      console.log(base);
      const file = await commands.publish();
      if ((await read(file)).stages.length !== 7) throw Error("export");
      console.log("Story smoke OK");
      app.exit(0);
    } catch (e) {
      console.error(e);
      app.exit(1);
    }
  }
}
start().catch((error) => {
  console.error(error);
  app.exit(1);
});
