import { readFile, writeFile } from "node:fs/promises";
import { build, measure, resources } from "../../tool/story/produce.mjs";
import { modules, contribution } from "../../tool/story/plan.mjs";
import { formatStages } from "./author-v1.mjs";

const stagePath = resources + "/stages.json",
  worldPath = resources + "/wind-world.json";
const base = await readFile(stagePath, "utf8"),
  world = await readFile(worldPath, "utf8");
const bundle = JSON.parse(base);
const n = JSON.parse(world).letters.reduce((s, t) => s + t.grades.length, 0);
const stages = bundle.stages.slice(0, n);
await build();
const before = await measure(stages, undefined, true);
for (const [i, r] of before.entries()) {
  if (!r.quick) continue;
  const stage = stages[i],
    m = stage.mission,
    goal = m.goals[0];
  const free = m.tags.filter((t) => !r.openingIds.includes(t.id) && !t.kind);
  const variants = [];
  if (modules.get(goal.type)?.rule === "collect") {
    const value = (t) => contribution(goal.type, t);
    const collected = m.tags
      .filter((t) => r.openingIds.includes(t.id))
      .reduce((s, t) => s + value(t), 0);
    const best = free.map(value).sort((a, b) => b - a);
    const need = collected + best.slice(0, 3).reduce((a, b) => a + b, 0) + 1;
    variants.push({
      ...stage,
      mission: { ...m, goals: [{ ...goal, need }, ...m.goals.slice(1)] },
    });
  } else if (["parcel", "seal"].includes(goal.type)) {
    for (const tag of free) {
      const copy = structuredClone(stage);
      const tags = copy.mission.tags;
      if (goal.type === "seal") tags.find((t) => t.kind === "lock").kind = "";
      tags.find((t) => t.id === tag.id).kind =
        goal.type === "seal" ? "lock" : "ribbon";
      variants.push(copy);
    }
  }
  const checks = await measure(variants, undefined, true);
  const good = checks
    .map((g, j) => ({ g, j }))
    .filter(({ g }) => !g.error && !g.quick && g.swept === 4)
    .sort(
      (a, b) =>
        Math.abs(a.g.required - stage.arrows.length * 0.65) -
        Math.abs(b.g.required - stage.arrows.length * 0.65),
    );
  if (!good.length) throw Error("미션 조정 실패 " + (i + 1));
  bundle.stages[i] = variants[good[0].j];
  console.log(i + 1, goal, bundle.stages[i].mission.goals);
}
const updated = bundle.stages.slice(0, n);
const checks = await measure(updated, undefined, true),
  results = await measure(updated);
if (checks.some((g, i) => g.error || g.quick || !results[i].focus?.success))
  throw Error("검증 실패");
console.log(
  "검증 완료",
  results.length,
  results
    .map((r, i) =>
      before[i].quick ? [i + 1, r.focus.taps, r.fast.taps] : null,
    )
    .filter(Boolean),
);
let index = 0;
const grades = world.replace(
  /"grades":\s*\[[^\]]*\]/g,
  (match) =>
    '"grades": [' +
    JSON.parse(match.slice(match.indexOf("[")))
      .map(() => results[index++].focus.grade)
      .join(", ") +
    "]",
);
if (process.argv.includes("--apply")) {
  if (
    base !== (await readFile(stagePath, "utf8")) ||
    world !== (await readFile(worldPath, "utf8"))
  )
    throw Error("원본 변경");
  await writeFile(stagePath, formatStages(bundle));
  try {
    await writeFile(worldPath, grades);
  } catch (e) {
    await writeFile(stagePath, base);
    throw e;
  }
}
