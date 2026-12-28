import { createServer } from "node:http";
import { studio } from "./studio-store.mjs";
import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import { randomUUID, randomInt } from "node:crypto";
import path from "node:path";
import {
  build,
  resources,
  root,
  generateOne,
  changeMission,
  playSession,
  measure,
  overlay,
} from "../story/produce.mjs";
import { goals, boardRecipe, modules } from "../story/plan.mjs";
import { checkStage } from "../../core/contracts/stage.mjs";

const read = async (f) => JSON.parse(await readFile(f, "utf8"));
async function files(dir) {
  const names = await readdir(dir).catch((e) => {
    if (e.code === "ENOENT") return [];
    throw e;
  });
  return names
    .filter((s) => s.endsWith(".json"))
    .sort()
    .map((s) => path.join(dir, s));
}
const authoring = path.join(root, "tool/authoring");
const requireValue = (ok, message) => {
  if (!ok) throw Error(message);
};
export async function catalog(folder = authoring) {
  const list = [];
  const { stages } = await read(path.join(resources, "stages.json"));
  const { letters, stories } = await read(
    path.join(resources, "wind-world.json"),
  );
  function append(letter, maps) {
    maps.forEach((stage, i) =>
      list.push({
        group: "일반",
        title: letter.title,
        local: i + 1,
        grade: letter.grades[i],
        stage,
      }),
    );
  }
  let index = 0;
  for (const letter of letters) {
    append(letter, stages.slice(index, index + letter.grades.length));
    index += letter.grades.length;
  }
  for (const f of await files(path.join(resources, "LetterPacks"))) {
    const pack = await read(f);
    append(pack.letter, pack.stages);
  }
  stages.slice(index).forEach((stage, i) =>
    list.push({
      group: "특별",
      special: true,
      title: stories.find((s) => s.map === index + i)?.title ?? "특별 판",
      stage,
    }),
  );
  for (const f of await files(path.join(folder, "stories"))) {
    const story = await read(f);
    story.results?.forEach(({ stage, metrics }, i) =>
      list.push({
        group: "제작실",
        title: story.themes[0].title,
        local: i + 1,
        grade: metrics?.focus?.grade,
        stage,
        version: path.basename(f).split("-")[0],
      }),
    );
  }
  for (const f of await files(path.join(folder, "maps")))
    list.push(await read(f));
  return list;
}
function validate(stage) {
  checkStage({ blocked_cells: [], ...stage });
  requireValue(
    stage.arrows.length > 0 && stage.arrows.length <= 200,
    "화살 수를 확인하세요.",
  );
  const m = stage.mission;
  requireValue(
    m?.goals?.length >= 1 &&
      m.goals.length <= 2 &&
      m.goals.every(
        (g) =>
          Object.hasOwn(goals, g.type) &&
          Number.isInteger(g.need) &&
          g.need >= 1,
      ),
    "목표를 확인하세요.",
  );
  requireValue(
    Number.isInteger(m.limit) && m.limit >= 0 && m.limit <= 999,
    "제거 한도를 확인하세요.",
  );
}
function friendly(message) {
  if (message.includes("cannot solve"))
    return "현재 조건으로 기본 풀이에 실패했습니다. 목표량이나 제거 한도를 조절하세요.";
  if (message.includes("invalid exit"))
    return "출구가 이미 열려 있습니다. 다른 행을 선택하세요.";
  if (message.includes("missing target"))
    return "미션 대상이 있는 위치로 옮기세요.";
  return message;
}
function topMenu(pathname) {
  const links = [
    ["/studio", "제작실 홈"],
    ["/draft", "판 편집"],
    ["/balance", "흐름 관리"],
    ["/", "기존 자료"],
    ["/flow", "기존 자료 흐름"],
  ];
  return (
    '<nav class="studio-menu" aria-label="제작실 메뉴">' +
    links
      .map(
        ([href, label]) =>
          `<a href="${href}"${pathname === href ? ' aria-current="page"' : ""}>${label}</a>`,
      )
      .join("") +
    "</nav>"
  );
}

export async function start({ port = 4176, folder = authoring } = {}) {
  await build();
  const workspace = studio(folder, validate);
  const assets = new Map([
    ["/menu.css", "menu.css"],
    ["/studio", "studio.html"],
    ["/studio.mjs", "studio.mjs"],
    ["/studio.css", "studio.css"],
    ["/draft", "index.html"],
    ["/draw-edit.mjs", "draw-edit.mjs"],
    ["/balance", "flow.html"],
    ["/", "index.html"],
    ["/app.mjs", "app.mjs"],
    ["/style.css", "style.css"],
    ["/goals.mjs", "../story/plan.mjs"],
    ["/flow", "flow.html"],
    ["/flow.css", "flow.css"],
    ["/flow.mjs", "flow.mjs"],
    ["/plot.mjs", "plot.mjs"],
    ["/board.mjs", "board.mjs"],
    ["/curves.mjs", "../story/curves.mjs"],
    ["/layout.mjs", "../story/layout.mjs"],
  ]);
  const server = createServer(async (req, res) => {
    const send = (data, status = 200, type = "application/json") => {
      res.writeHead(status, {
        "content-type": type + "; charset=utf-8",
        "cache-control": "no-store",
        "content-security-policy":
          "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
      });
      res.end(type === "application/json" ? JSON.stringify(data) : data);
    };
    try {
      const host = "127.0.0.1:" + server.address().port;
      if (
        req.headers.host !== host ||
        (req.headers.origin && req.headers.origin !== "http://" + host)
      )
        return send({}, 403);
      const asset = /^\/\?trial=flow-[a-f0-9-]+$/.test(req.url) ? "/" : req.url;
      if (req.method === "GET" && asset === "/unity/Assets/Resources/puzzle-modules.json")
        return send({ modules: [...modules.values()] });
      if (req.method === "GET" && assets.has(asset)) {
        const file = assets.get(asset);
        if (file.endsWith("html")) {
          const html = await readFile(new URL(file, import.meta.url), "utf8");
          return send(
            html.replace(
              '<a class="studio-home" href="/studio">제작실 홈</a>',
              '<link rel="stylesheet" href="/menu.css">' + topMenu(req.url),
            ),
            200,
            "text/html",
          );
        }
        return send(
          await readFile(new URL(file, import.meta.url)),
          200,
          file.endsWith("css") ? "text/css" : "text/javascript",
        );
      }
      if (req.method === "GET" && req.url === "/catalog")
        return send(await catalog(folder));
      if (
        req.method !== "POST" ||
        req.headers["content-type"] !== "application/json"
      )
        return send({}, 404);
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        requireValue(
          size < (req.url === "/studio" ? 16000000 : 500000),
          "입력 크기를 확인하세요.",
        );
        chunks.push(chunk);
      }
      const data = JSON.parse(Buffer.concat(chunks).toString());
      if (req.url === "/studio") return send(await workspace(data));
      if (req.url === "/structures") {
        requireValue(
          Array.isArray(data.stages) && data.stages.length <= 40,
          "묶음 크기 오류",
        );
        data.stages.forEach(validate);
        return send(await measure(data.stages, undefined, true));
      }
      const { stage, taps = [], special = false } = data;
      validate(stage);
      if (req.url === "/shape") {
        const { plan, mode, seed } = data;
        requireValue(
          ["limit", "mission", "board"].includes(mode),
          "생성 방식을 선택하세요.",
        );
        requireValue(
          ["size", "puzzle", "mission", "volume"].every(
            (k) => Number.isInteger(plan[k]) && plan[k] >= 0 && plan[k] <= 100,
          ) &&
            Number.isInteger(plan.limit) &&
            plan.limit >= 0 &&
            plan.limit <= 999 &&
            Number.isInteger(seed) &&
            seed > 0 &&
            seed < 2147483600,
          "그래프 조건 오류",
        );
        const [width, height] = plan.dims;
        requireValue(
          Number.isInteger(width) &&
            Number.isInteger(height) &&
            width >= 7 &&
            width <= 12 &&
            height >= 8 &&
            height <= 14,
          "보드 크기 오류",
        );
        const types = plan.types;
        requireValue(
          Array.isArray(types) &&
            types.length >= 1 &&
            types.length <= 2 &&
            types.every((t) => Object.hasOwn(goals, t)) &&
            new Set(types).size === types.length &&
            (!types.includes("all") || types.length === 1),
          "미션 조합 오류",
        );
        const controller = new AbortController();
        res.on("close", () => {
          if (!res.writableEnded) controller.abort();
        });
        if (mode === "mission" || mode === "limit")
          return send(
            await changeMission(
              stage,
              plan,
              mode === "limit",
              controller.signal,
            ),
          );
        const target = 1 + Math.round(plan.puzzle / 25);
        const recipe = boardRecipe(width, height, target);
        const generated = await generateOne(
          { recipe, target, types },
          {
            flow: plan,
            id: stage.id,
            seed,
            existing: [stage],
            signal: controller.signal,
          },
        );
        return send({
          stage: generated.stage,
          structure: generated.structure,
          seed: generated.seed,
        });
      }
      requireValue(
        Array.isArray(taps) &&
          taps.length <= 500 &&
          taps.every(
            (t) =>
              stage.arrows.some((a) => a.id === t.id) &&
              Number.isFinite(t.seconds),
          ),
        "선택 이력을 확인하세요.",
      );
      const preview = async (map) => {
        const result = await replay({ stage: map, special: !!special, taps });
        if (result.error) throw Error(result.error);
        return result;
      };
      if (req.url === "/play") return send(await preview(stage));
      if (req.url === "/verify") return send((await measure([stage]))[0]);
      if (req.url === "/save") {
        await preview(stage);
        const title = String(data.title ?? "")
          .trim()
          .slice(0, 48);
        requireValue(title, "저장할 이름을 입력하세요.");
        const value = { title, stage, group: "내 사본", special: !!special };
        const dir = path.join(folder, "maps");
        await mkdir(dir, { recursive: true });
        await writeFile(
          path.join(dir, Date.now() + "-" + randomUUID() + ".json"),
          JSON.stringify(value) + "\n",
          { flag: "wx" },
        );
        return send(value);
      }
      if (req.url === "/edit") {
        const { width, height, target, generate } = data;
        requireValue(
          [width, height, target].every(Number.isInteger) &&
            width >= 7 &&
            width <= 12 &&
            height >= 8 &&
            height <= 14 &&
            target >= 1 &&
            target <= 5,
          "가로 7~12, 세로 8~14, 배치 강도 1~5를 입력하세요.",
        );
        const mission = stage.mission,
          types = mission.goals.map((g) => g.type);
        requireValue(
          new Set(types).size === types.length &&
            (!types.includes("all") || types.length === 1),
          "전체 제거는 단독으로 사용하고 중복 목표는 제외하세요.",
        );
        let map = stage;
        if (generate) {
          const recipe = boardRecipe(width, height, target);
          map = (
            await generateOne(
              { recipe, target, types },
              { seed: randomInt(1e9), id: stage.id, existing: [stage] },
            )
          ).stage;
        } else {
          const has = (kind) => mission.tags.some((t) => t.kind === kind);
          if (
            has("ribbon") !== types.includes("parcel") ||
            has("lock") !== types.includes("seal")
          ) {
            const tags = overlay(
              map,
              map.arrows.map((a) => a.id),
              { types },
              target - 1,
            ).mission.tags;
            for (const t of mission.tags)
              t.kind = tags.find((a) => a.id === t.id).kind;
          }
        }
        map.mission.goals = mission.goals;
        map.mission.limit = mission.limit;
        if (types.includes("picture") || types.includes("exit")) {
          requireValue(
            mission.row >= 1 &&
              mission.row <= map.grid_size[1] &&
              mission.col >= 1 &&
              mission.col <= map.grid_size[0],
            "목표 위치가 보드 밖입니다.",
          );
          map.mission.row = mission.row;
          map.mission.col = mission.col;
        }
        return send({ stage: map, state: await preview(map) });
      }
      send({}, 404);
    } catch (e) {
      send({ error: friendly(e.message) }, 400);
    }
  });
  const replay = playSession(server);
  await new Promise((resolve, reject) =>
    server.once("error", reject).listen(port, "127.0.0.1", resolve),
  );
  return server;
}
if (import.meta.main) {
  const server = await start({
    port: process.argv.includes("--studio") ? 4177 : 4176,
  });
  console.log(
    "통합 제작 도구 http://127.0.0.1:" + server.address().port + "/studio",
  );
}
