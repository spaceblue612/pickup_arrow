import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mixSizes, sizeTiers } from "../story/curves.mjs";
import { example, plan } from "../story/plan.mjs";
import { schedule, checkDraft } from "../../unity/tooling/author-v1.mjs";
const read = (name) =>
  JSON.parse(
    readFileSync(new URL("../../unity/" + name, import.meta.url), "utf8"),
  );
const request = read("tooling/size-mix.json");
const { stages } = read("Assets/Resources/stages.json");
const { letters } = read("Assets/Resources/wind-world.json");
const count = letters.reduce((n, t) => n + t.grades.length, 0);
test("size distribution uses the requested quotas, a reproducible shuffle and later growth", () => {
  const a = mixSizes([7, 15, 8, 30], request);
  assert.deepEqual(a, mixSizes([7, 15, 8, 30], request));
  assert.notDeepEqual(a, mixSizes([7, 15, 8, 30], { ...request, seed: 1415 }));
  assert.deepEqual(
    sizeTiers.map((_, i) => a.filter((k) => k === i + 1).length),
    [12, 15, 12, 12, 9],
  );
  const sum = (arr) => arr.reduce((n, k) => n + k, 0);
  assert.ok(sum(a.slice(-20)) > sum(a.slice(0, 20)));
  assert.ok(
    a.slice(0, 20).some((k) => k >= 4) && a.slice(-20).some((k) => k <= 2),
  );
  assert.deepEqual(mixSizes([3], { weights: [0, 0, 5, 0, 0] }), [3, 3, 3]);
  for (const weights of [[], [1, 2, 3, 4, -1], [0, 0, 0, 0, 0]])
    assert.throws(() => mixSizes([7], { weights }));
});
test("campaign follows the policy and keeps tutorial, missions, locked and special maps", () => {
  const sizes = schedule(stages, letters, request);
  assert.deepEqual(
    sizes,
    stages.map((s) => s.grid_size),
  );
  const normal = stages.slice(0, count);
  let start = 0;
  for (const l of letters) {
    const group = normal
      .slice(start, start + l.grades.length)
      .map((s) => s.grid_size[0]);
    assert.ok(new Set(group).size >= 3);
    assert.ok(group.some((w, i) => i && Math.abs(w - group[i - 1]) >= 2));
    start += group.length;
  }
  const codes = normal.map((s) => s.grid_size[0]).join("-");
  for (let i = 0; i + 5 < normal.length; i++)
    assert.notDeepEqual(
      sizes.slice(i, i + 3),
      sizes.slice(i + 3, i + 6),
      codes,
    );
  const custom = schedule(stages, letters, {
    ...request,
    weights: [0, 0, 0, 0, 100],
    locked: [stages[3].id],
  });
  assert.deepEqual(custom[0], stages[0].grid_size);
  assert.deepEqual(custom[3], stages[3].grid_size);
  assert.deepEqual(custom[5], [11, 13]);
  assert.deepEqual(custom.slice(count), sizes.slice(count));
  checkDraft(stages, sizes, stages);
  const wrong = structuredClone(stages);
  wrong[3].mission.goals[0].need++;
  assert.throws(() => checkDraft(stages, sizes, wrong));
});
test("changing only size weights preserves story goals and planned difficulty", () => {
  const story = structuredClone(example);
  const a = plan(story);
  const b = plan({ ...story, sizeMix: { weights: [0, 0, 0, 0, 10] } });
  assert.deepEqual(
    a.map(({ target, types }) => [target, types]),
    b.map(({ target, types }) => [target, types]),
  );
  assert.ok(b.every((r) => r.recipe.config.width === 11));
  assert.ok(new Set(a.map((r) => r.recipe.config.width)).size >= 3);
});
