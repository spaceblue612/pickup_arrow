import { createPlacementEngine } from "../../core/host/placement-engine.mjs";
import { plan, contribution } from "./plan.mjs";
import { fillBoard, layoutStats, similar } from "./layout.mjs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { homedir } from "node:os";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { clamp, observed } from "./curves.mjs";

export const root = fileURLToPath(new URL("../../", import.meta.url));
export const resources = path.join(root, "unity/Assets/Resources");
const checker = path.join(root, "tool/story/check");
const local = path.join(
  homedir(),
  "workspace/sdks/Godot_v4.7.2-stable_win64.exe/Godot_v4.7.2-stable_win64_console.exe",
);
const godot = process.env.ARROW_GODOT || (existsSync(local) ? local : "godot");
function run(args, input, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn("dotnet", args, {
      cwd: checker,
      windowsHide: true,
      signal,
    });
    let out = "",
      err = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => (out += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk) => (err += chunk));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve(out)
        : reject(Error((err || out || "검증 중단").slice(-1500))),
    );
    child.stdin.on("error", reject);
    child.stdin.end(input);
  });
}
// A running preview holds Check.dll open on Windows.
const output = "bin/session-" + process.pid;
let built;
export const build = (signal) =>
  (built ??= run(["build", "-o", output, "-v:q", "--nologo"], "", signal).catch(
    (e) => {
      built = null;
      throw e;
    },
  ));
export function playSession(server) {
  // Only keep the process warm. The request contains the entire trial history.
  let worker;
  server.on("close", () => worker?.child.stdin.end());
  return (preview) =>
    new Promise((resolve, reject) => {
      if (!worker) {
        const child = spawn("dotnet", [output + "/Check.dll", "--play"], {
          cwd: checker,
          windowsHide: true,
        });
        const queue = [];
        worker = { child, queue };
        const stop = () => {
          if (worker?.child === child) worker = null;
          for (const p of queue.splice(0))
            p.reject(Error("판정기가 종료되었습니다. 다시 시도하세요."));
        };
        child.stderr.resume();
        child.on("error", stop);
        child.on("close", stop);
        child.stdin.on("error", stop);
        createInterface({ input: child.stdout }).on("line", (line) => {
          const pending = queue.shift();
          if (!pending) return;
          try {
            pending.resolve(JSON.parse(line));
          } catch (error) {
            pending.reject(error);
          }
        });
      }
      worker.queue.push({ resolve, reject });
      worker.child.stdin.write(JSON.stringify(preview) + "\n");
    });
}
export async function measure(stages, signal, structureOnly = false) {
  return JSON.parse(
    await run(
      [output + "/Check.dll"],
      JSON.stringify({ stages, structureOnly }),
      signal,
    ),
  );
}

export function overlay(map, order, row, variant, fraction) {
  const [width, height] = map.grid_size;
  const count = order.length;
  const ratio = fraction ?? [0.27, 0.45, 0.62, 0.78, 0.92][variant];
  const tags = order.map((id, i) => ({
    id,
    red: (i + variant) % 2 === 0,
    ink: 1 + ((i + variant) % 3),
    kind: "",
  }));
  if (row.types.includes("seal")) {
    tags[0].kind = "key";
    tags[Math.max(1, Math.floor((count - 1) * ratio))].kind = "lock";
  }
  if (row.types.includes("parcel")) {
    const available = tags.filter((t) => !t.kind);
    for (
      let i = 0;
      i < Math.min(available.length, 1 + Math.floor(variant / 2));
      i++
    )
      available[
        (Math.floor(available.length * ratio) + i) % available.length
      ].kind = "ribbon";
  }
  const [x, y] = map.arrows.find(
    (a) => a.id === order[Math.floor((count - 1) * ratio)],
  ).head_cell;
  const goals = row.types.map((type) => ({
    type,
    need: Math.max(1, Math.round(tags.reduce((sum, tag) => sum + contribution(type, tag), 0) * ratio)),
  }));
  return {
    ...map,
    mission: {
      tags,
      goals,
      limit: 0,
      row: Math.min(height - 1, Math.max(2, y)),
      col: Math.min(width - 1, Math.max(2, x)),
    },
  };
}
export function warnings(results) {
  return results.map(({ row, metrics }, i) => {
    const flags = [];
    if (!metrics || metrics.error) return [metrics?.error || "미검증"];
    const { focus, original, fast } = metrics;
    if (row.target && focus.grade !== row.target)
      flags.push("기획과 등급 차이");
    if (fast.instant) flags.push("순풍 즉시 완료");
    if (!row.types.includes("all") && focus.taps >= original.taps * 0.9)
      flags.push("제거 감소 10% 이하");
    if (!focus.success) flags.push("목표 우선 성공 없음");
    else if (focus.taps < 3) flags.push("세 수 미만");
    if (
      i >= 2 &&
      results.slice(i - 2, i + 1).every((r) => r.metrics?.focus?.grade >= 4)
    )
      flags.push("고난도 3연속");
    if (
      i >= 2 &&
      results
        .slice(i - 2, i + 1)
        .every((r) => r.row.types.join() === row.types.join())
    )
      flags.push("미션 3연속");
    return flags;
  });
}
function matchingPlan(theme, saved) {
  const rows = plan(theme);
  if (
    !saved ||
    theme.sizeMix ||
    saved.every((r, i) => isDeepStrictEqual(r.row, rows[i]))
  )
    return rows;
  const old = plan(theme, true);
  return saved.every((r, i) => isDeepStrictEqual(r.row, old[i])) ? old : rows;
}
// Geometry and reachability only. Simulated play belongs to verify().
export async function produce(
  theme,
  {
    signal,
    progress = () => {},
    seed = 1,
    existing = [],
    replace,
    previous,
  } = {},
) {
  const rows = matchingPlan(theme, previous);
  if (previous) {
    if (
      !Number.isInteger(replace) ||
      !rows[replace] ||
      previous.length !== rows.length ||
      previous.some((r, i) => !isDeepStrictEqual(r.row, rows[i]))
    )
      throw Error("기획이 바뀌었습니다. 전체 배치를 새로 생성하세요.");
    existing = [...existing, ...previous.map((r) => r.stage)];
  }
  await build(signal);
  const engine = await createPlacementEngine(root, { godot });
  const key = createHash("sha256")
    .update(JSON.stringify(theme))
    .digest("hex")
    .slice(0, 12);
  const results = [];
  for (const [index, row] of rows.entries()) {
    if (previous && index !== replace) {
      const { metrics, ...retained } = previous[index];
      results.push(retained);
      continue;
    }
    results.push(
      await generateOne(row, {
        engine,
        signal,
        seed: seed + index * 101,
        id: "story-" + key + "-" + (index + 1),
        existing: [...existing, ...results.map((r) => r.stage)],
        grade: previous?.[index].metrics?.focus?.grade,
        progress: (attempt) =>
          progress(
            index + 1 + " / " + rows.length + "판 · 배치 " + attempt + "차",
          ),
      }),
    );
  }
  return results;
}

export async function generateOne(
  row,
  {
    engine,
    signal,
    seed,
    id,
    existing = [],
    grade,
    progress = () => {},
    flow,
    fixedGoals,
  },
) {
  engine ??= await createPlacementEngine(root, { godot });
  const { recipe, target } = row;
  let picked,
    cost = Infinity;
  for (
    let attempt = 0;
    attempt < 3 && (!picked || (flow && cost > 12));
    attempt++
  ) {
    signal?.throwIfAborted();
    progress(attempt + 1);
    const value = (seed + attempt) % 2147483647;
    const { stage: source } = await engine.generate(recipe, value, signal);
    const area = source.grid_size[0] * source.grid_size[1];
    const baseCount = Math.round(area / (5.6 - target * 0.18));
    const candidates = [];
    for (let v = 0; v < 8; v++) {
      const count = flow?.useVolume
        ? Math.round(
            clamp(
              (flow.volume * 0.4) / Math.max(0.1, flow.mission / 100) +
                (v % 3) -
                1,
              area / 7,
              area / 4.6,
            ),
          )
        : baseCount;
      const map = fillBoard(source, value + v * 313, count, 30, flow?.puzzle);
      if (!map) continue;
      if (existing.some((a) => similar(a, map))) continue;
      map.id = id;
      const variant = Math.max(
        0,
        Math.min(4, target - 1 + Math.sign(target - (grade ?? target))),
      );
      if (flow) {
        const variants = missionCandidates(
          map,
          map.arrows.map((a) => a.id),
          flow,
        );
        if (fixedGoals)
          for (const stage of variants) stage.mission.goals = fixedGoals;
        candidates.push(...variants);
        continue;
      }
      const stage = overlay(
        map,
        map.arrows.map((a) => a.id),
        row,
        // Retry with a later objective when the opening sweep clears easy targets.
        Math.min(4, variant + attempt),
      );
      candidates.push(stage);
    }
    const structures = await measure(candidates, signal, true);
    const desired = Math.max(
      5,
      Math.round(baseCount * (0.32 + target * 0.045)),
    );
    for (const [j, structure] of structures.entries()) {
      if (
        structure.error ||
        structure.quick ||
        (fixedGoals &&
          (structure.swept !== 4 ||
            structure.open > candidates[j].arrows.length * 0.4 ||
            (flow.limit > 0 && structure.required > flow.limit))) ||
        structure.depth < Math.max(4, target + 2)
      )
        continue;
      const delta = flow
        ? flowCost(candidates[j], structure, flow)
        : Math.abs(structure.depth - desired) +
          Math.abs(structure.open - Math.max(2, Math.round(baseCount * 0.18)));
      if (delta < cost) {
        picked = {
          stage: candidates[j],
          row,
          recipe,
          seed: value,
          structure,
        };
        cost = delta;
      }
    }
  }
  if (!picked) throw Error(id + " 기본 배치 조건을 만족하지 못했습니다.");
  return picked;
}

function flowCost(stage, structure, plan) {
  const m = observed(stage, structure);
  return (
    Math.abs(m.puzzle - plan.puzzle) +
    Math.abs(m.mission - plan.mission) +
    (plan.useVolume ? 1.5 * Math.abs(m.volume - plan.volume) : 0)
  );
}
function missionCandidates(map, order, plan) {
  const fractions = plan.types.includes("all")
    ? [1]
    : [0, -0.13, 0.13, -0.26, 0.26].map((d) =>
        clamp(plan.mission / 100 + d, 0.05, 1),
      );
  return fractions.map((f) => {
    const stage = overlay(map, order, plan, Math.round(f * 4), f);
    stage.mission.limit = plan.limit;
    return stage;
  });
}
export async function changeMission(stage, plan, onlyLimit, signal) {
  const [base] = await measure([stage], signal, true);
  if (base.error) throw Error(base.error);
  const candidates = onlyLimit
    ? [{ ...stage, mission: { ...stage.mission, limit: plan.limit } }]
    : missionCandidates(stage, base.order, plan);
  const reports = await measure(candidates, signal, true);
  let best;
  for (const [i, structure] of reports.entries()) {
    if (structure.error || structure.quick) continue;
    const cost = flowCost(candidates[i], structure, plan);
    if (!best || best.cost > cost)
      best = { stage: candidates[i], structure, cost };
  }
  if (!best)
    throw Error(
      "현재 화살 배치에서 목표를 충족하지 못했습니다. 미션이나 제거 한도를 조정하세요.",
    );
  return best;
}

export async function verify(results, signal) {
  await build(signal);
  const reports = await measure(
    results.map((r) => r.stage),
    signal,
  );
  return results.map((r, i) => ({ ...r, metrics: reports[i] }));
}

export function checkLayouts(stages, previous = []) {
  const accepted = [...previous];
  for (const stage of stages) {
    const stats = layoutStats(stage);
    if (stats.empty || stats.copies)
      throw Error("빈칸이나 복제된 화살이 있습니다. 새로 생성하세요.");
    if (accepted.some((a) => similar(a, stage)))
      throw Error("이미 사용한 배열과 유사합니다. 새로 생성하세요.");
    accepted.push(stage);
  }
}
export function pack(theme, results) {
  const rows = matchingPlan(theme, results);
  if (
    results.length !== rows.length ||
    results.some(
      (r, i) =>
        !r.metrics?.focus?.success ||
        !isDeepStrictEqual(r.row, rows[i]) ||
        !isDeepStrictEqual(
          r.stage.mission.goals.map((g) => g.type),
          rows[i].types,
        ),
    )
  )
    throw Error("기획과 검증 결과를 확인하세요.");
  if (new Set(results.map((r) => r.stage.id)).size !== rows.length)
    throw Error("중복된 스테이지입니다.");
  return {
    schema_version: 1,
    letter: {
      title: theme.title,
      body: theme.body,
      grades: results.map((r) => r.metrics.focus.grade),
      scenes: rows.map((s) => s.text),
    },
    stages: results.map((r) => r.stage),
  };
}
