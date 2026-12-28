// Supply a distribution, never an ordered list of stage sizes. Default is read-only.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual as same } from "node:util";
import {
  initialPlan,
  mixSizes,
  sizeTiers,
  sizeScore,
} from "../../tool/story/curves.mjs";
import { boardRecipe } from "../../tool/story/plan.mjs";
import {
  build,
  checkLayouts,
  generateOne,
  measure,
  resources,
  root,
} from "../../tool/story/produce.mjs";

export function schedule(stages, letters, request) {
  const { weights, growth, seed, locked = [] } = request;
  if (
    Object.keys(request).some(
      (k) => !["weights", "growth", "seed", "locked"].includes(k),
    ) ||
    !Array.isArray(locked) ||
    locked.some((id) => !stages.some((s) => s.id === id)) ||
    !Number.isSafeInteger(seed) ||
    seed < 1 ||
    seed > 2147483000
  )
    throw Error("분배 요청 항목, 잠금 ID 또는 섞기 번호를 확인하세요.");
  const keep = new Set(["FIRST-LETTER", ...locked]);
  const editable = [],
    lengths = [];
  let start = 0;
  for (const { grades } of letters) {
    let n = 0;
    for (let i = start; i < start + grades.length; i++) {
      if (!stages[i]) throw Error("테마 길이 오류");
      if (keep.has(stages[i].id)) continue;
      editable.push(i);
      n++;
    }
    if (n) lengths.push(n);
    start += grades.length;
  }
  if (!editable.length) throw Error("변경할 일반 판이 없습니다.");
  const sizes = stages.map((s) => s.grid_size);
  const mix = mixSizes(lengths, { weights, growth, seed });
  editable.forEach((index, j) => (sizes[index] = sizeTiers[mix[j] - 1]));
  return sizes;
}
const read = async (f) => JSON.parse(await readFile(f, "utf8"));
export const formatStages = (bundle) =>
  JSON.stringify(bundle, null, 2)
    .replace(/\[\s+(\d+),\s+(\d+)\s+\]/g, "[$1, $2]")
    .replace(/\{\s+"id": "[^"]+",\s+"(red|head_cell)"[^{}]+\}/g, (m) =>
      m.replace(/\s+/g, " "),
    ) + "\n";

async function generate(base, sizes, seed) {
  const stages = base.slice();
  const original = await measure(base, undefined, true);
  for (const [i, stage] of base.entries()) {
    const dims = sizes[i];
    if (same(dims, stage.grid_size)) continue;
    const plan = initialPlan(stage, original[i]);
    const target = 1 + Math.round(plan.puzzle / 25);
    const recipe = boardRecipe(...dims, target);
    const { stage: out } = await generateOne(
      { recipe, target, types: plan.types },
      {
        seed: ((seed + 101 * i) % 2147483000) + 1,
        id: stage.id,
        existing: stages,
        flow: { ...plan, dims, size: sizeScore(dims) },
        fixedGoals: stage.mission.goals,
      },
    );
    stages[i] = out;
    console.log(i + 1, stage.grid_size.join("×"), "→", out.grid_size.join("×"));
  }
  checkLayouts(stages);
  return stages;
}
export function checkDraft(base, sizes, stages) {
  if (stages.length !== base.length) throw Error("판 수 변경");
  stages.forEach((s, i) => {
    const src = base[i];
    if (
      s.id !== src.id ||
      !same(s.grid_size, sizes[i]) ||
      !same(s.mission.goals, src.mission.goals) ||
      s.mission.limit !== src.mission.limit ||
      (same(sizes[i], src.grid_size) && !same(s, src))
    )
      throw Error(i + 1 + "판의 보존 조건을 확인하세요.");
  });
  checkLayouts(stages);
}
async function run(
  command = "preview",
  file = new URL("./size-mix.json", import.meta.url),
) {
  if (!["preview", "generate", "verify", "apply"].includes(command))
    throw Error("preview | generate | verify | apply [요청.json]");
  const request = await read(file);
  const stageFile = path.join(resources, "stages.json"),
    worldFile = path.join(resources, "wind-world.json");
  const baseline = await read(stageFile),
    worldText = await readFile(worldFile, "utf8"),
    world = JSON.parse(worldText);
  const base = baseline.stages;
  const sizes = schedule(base, world.letters, request);
  let start = 0;
  for (const { title, grades } of world.letters) {
    const group = sizes.slice(start, start + grades.length);
    console.log(
      title,
      group.map(([w, h]) => w + "×" + h).join(" "),
      "평균",
      group.reduce((sum, [w, h]) => sum + w * h, 0) / group.length,
    );
    start += grades.length;
  }
  const dir = path.join(root, "tool/authoring/size-mix", String(request.seed));
  const draft = path.join(dir, "draft.json"),
    report = path.join(dir, "verified.json");
  const source = { baseline, world, request };
  if (command === "preview") return;
  if (command === "generate") {
    await build();
    const stages = await generate(base, sizes, request.seed);
    await mkdir(dir, { recursive: true });
    await writeFile(draft, JSON.stringify({ source, stages }));
    console.log(draft);
    return;
  }
  const data = await read(draft);
  if (!same(data.source, source))
    throw Error("원본 또는 요청이 변경되었습니다. 다시 생성하세요.");
  checkDraft(base, sizes, data.stages);
  if (command === "verify") {
    await build();
    const structures = await measure(data.stages, undefined, true);
    const results = await measure(data.stages);
    for (const [i, r] of results.entries()) {
      const g = structures[i];
      if (
        g.error ||
        g.depth < 4 ||
        g.open > data.stages[i].arrows.length * 0.4 ||
        g.quick ||
        g.swept !== 4 ||
        !r.focus?.success
      )
        throw Error(i + 1 + "판 검증 실패 " + JSON.stringify({ g, r }));
    }
    await writeFile(report, JSON.stringify({ data, results }));
    console.log("검증 통과", results.length, "판", report);
    return;
  }
  const verified = await read(report);
  if (!same(verified.data, data))
    throw Error("검증 후 판이 변경되었습니다. 다시 검증하세요.");
  let i = 0;
  const updated = worldText.replace(/"grades":\s*\[[^\]]*\]/g, (match) => {
    const grades = JSON.parse(match.slice(match.indexOf("["))).map(
      () => verified.results[i++].focus.grade,
    );
    return '"grades": [' + grades.join(", ") + "]";
  });
  if (i !== start) throw Error("등급 수 오류");
  const output = formatStages({ ...baseline, stages: data.stages });
  if (!same(JSON.parse(output).stages, data.stages))
    throw Error("출력 형식 오류");
  await writeFile(stageFile, output);
  try {
    await writeFile(worldFile, updated);
  } catch (err) {
    await writeFile(stageFile, formatStages(baseline));
    throw err;
  }
  console.log(
    "반영 완료",
    i,
    "판 중",
    data.stages.filter((s, j) => !same(s, base[j])).length,
    "판 변경",
  );
}
if (import.meta.main) {
  const [command, file] = process.argv.slice(2);
  if (command === "run") {
    for (const step of ["generate", "verify", "apply"]) await run(step, file);
  } else await run(command, file);
}
