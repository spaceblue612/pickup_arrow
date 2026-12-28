import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { example, plan, validate } from "../story/plan.mjs";
import { overlay, pack, warnings, checkLayouts } from "../story/produce.mjs";
import { fillBoard, layoutStats, similar, shapeKey } from "../story/layout.mjs";
const catalog = JSON.parse(
  await readFile(
    new URL("../../unity/Assets/Resources/stages.json", import.meta.url),
  ),
).stages;
test("published layouts fill every cell without copies or near-identical boards", () => {
  checkLayouts(catalog);
  for (const stage of catalog) {
    const [w, h] = stage.grid_size;
    assert.equal(stage.arrows.flatMap((a) => a.cells).length, w * h);
    assert.ok(stage.arrows.length >= 9);
  }
});
test("layout detector ignores direction reversal, ID and serialization order", () => {
  const a = catalog[2],
    b = structuredClone(a);
  b.arrows.reverse();
  for (const arrow of b.arrows) {
    arrow.id += "new";
    arrow.cells.reverse();
    arrow.head_cell = arrow.cells[0];
  }
  assert.ok(similar(a, b));
  assert.throws(() => checkLayouts([b], [a]));
  assert.equal(shapeKey(a.arrows[0]), shapeKey(b.arrows.at(-1)));
  b.arrows.pop();
  assert.throws(() => checkLayouts([b]));
});
test("dense layouts are deterministic and respond to the seed", () => {
  const t = structuredClone(example);
  t.scenes[1].count = 29;
  for (const row of plan(t)) {
    assert.equal(row.recipe.behavior, "random_fill/v1");
    const { width, height } = row.recipe.config;
    const count = Math.round((width * height) / (5.6 - row.target * 0.18));
    const source = { id: "test", grid_size: [width, height], arrows: [] };
    const a = fillBoard(source, 154 + row.local, count);
    assert.deepEqual(a, fillBoard(source, 154 + row.local, count));
    assert.ok(!similar(a, fillBoard(source, 1987 + row.local, count)));
    assert.deepEqual(layoutStats(a), { empty: 0, copies: 0 });
    assert.equal(new Set(a.arrows.map((a) => a.direction)).size, 4);
  }
});
import { canonical } from "../../core/contracts/content-hash.mjs";

test("story lengths follow scenes, including long chapters and variable recovery", () => {
  for (const n of [7, 9, 15, 23, 31, 47]) {
    const theme = structuredClone(example);
    theme.scenes[1].count += n - 7;
    const rows = plan(theme);
    assert.equal(rows.length, n);
    assert.equal(rows[0].target, 1);
    assert.equal(rows.at(-2).target, 5);
    assert.equal(rows.at(-1).target, 2);
    assert.ok(
      rows.every(
        (r) =>
          r.types.length >= 1 &&
          r.types.length <= 2 &&
          r.target >= 1 &&
          r.target <= 5,
      ),
    );
    for (let i = 0; i <= n - 8; i++)
      assert.ok(rows.slice(i, i + 8).some((r) => r.target <= 2));
  }
  const a = structuredClone(example);
  a.scenes[1].count++;
  assert.equal(plan(a)[4].beat, "휴식");
  assert.equal(plan(a)[4].target, 2);
});
test("invalid generated text, mission or length cannot become a pack", () => {
  for (const patch of [
    { count: 0 },
    { count: 1.5 },
    { count: 501 },
    { primary: "fake" },
    { text: "" },
    { intent: "?" },
  ]) {
    const t = structuredClone(example);
    Object.assign(t.scenes[0], patch);
    assert.throws(() => validate(t));
  }
  assert.throws(() => pack(example, []));
});
test("one board supports multiple goals and two distinct tags, unchanged geometry", async () => {
  const { stages } = JSON.parse(
    await readFile(
      new URL("../../unity/Assets/Resources/stages.json", import.meta.url),
    ),
  );
  const map = stages[0],
    src = structuredClone(map);
  const out = overlay(
    map,
    map.arrows.map((a) => a.id),
    { types: ["seal", "parcel"] },
    3,
  );
  assert.deepEqual(map, src);
  assert.deepEqual(out.arrows, map.arrows);
  assert.equal(out.mission.tags.filter((t) => t.kind === "lock").length, 1);
  assert.equal(out.mission.tags.filter((t) => t.kind === "key").length, 1);
  assert.ok(out.mission.tags.some((t) => t.kind === "ribbon"));
});
test("report retains measured grades and rejects stale story changes", () => {
  const results = plan(example).map((row, i) => ({
    row,
    stage: {
      id: String(i),
      mission: { goals: row.types.map((type) => ({ type })) },
    },
    metrics: {
      original: { taps: 11 },
      focus: { success: 100, taps: 10, grade: 4 },
      fast: { instant: 1 },
    },
  }));
  const data = JSON.parse(canonical({ theme: example, results }));
  assert.equal(pack(data.theme, data.results).letter.grades[0], 4);
  const previous = plan(example, true).map((row, i) => ({
    ...results[i],
    row,
  }));
  assert.equal(pack(example, previous).letter.grades[0], 4);
  previous[0].row.recipe.config.density--;
  assert.throws(() => pack(example, previous));
  assert.ok(warnings(results)[2].includes("고난도 3연속"));
  assert.ok(warnings(results)[0].includes("순풍 즉시 완료"));
  data.theme.scenes[0].text = "다른 장면";
  assert.throws(() => pack(data.theme, data.results));
});
