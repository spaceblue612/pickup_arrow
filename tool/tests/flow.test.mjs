import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { start } from "../maps/server.mjs";
import { layoutStats } from "../story/layout.mjs";
import {
  initialPlan,
  shape,
  interpolate,
  dimensions,
  observed,
  misses,
  change,
  sameSettings,
  curveValues,
} from "../story/curves.mjs";

test("curve interpolation, variations and locked rows", () => {
  const values = [];
  interpolate(values, 4, 0, 100, 0);
  assert.deepEqual(values, [0, 25, 50, 75, 100]);
  const p = { low: 10, high: 90, cycles: 2 };
  assert.deepEqual(shape("wave", 9, p), [10, 50, 90, 50, 10, 50, 90, 50, 10]);
  assert.ok(shape("steep", 7, p)[3] < shape("smooth", 7, p)[3]);
  const a = {
    dims: [7, 8],
    size: 0,
    types: ["all"],
    mission: 100,
    puzzle: 40,
    volume: 30,
  };
  assert.equal(change(a, "mission", 50).mission, 100);
  assert.deepEqual(change(a, "size", 100).dims, [12, 14]);
  assert.deepEqual(dimensions(0), [7, 8]);
  assert.ok(change(a, "volume", 30).useVolume);
  assert.equal(change({ ...a, locked: true }, "size", 100).size, 0);
  assert.ok(sameSettings(a, { ...a, locked: true }));
  assert.equal(curveValues([a, a])[1].repeat, 100);
  const run = curveValues([
    a,
    a,
    ...["count", "red", "ink", "blue"].map((t) => ({
      ...a,
      types: ["parcel", t],
    })),
  ]);
  assert.ok(run.at(-1).repeat >= 85);
  assert.ok(run[2].repeat < 85);
  assert.deepEqual(misses(a, { ...a, puzzle: 10, volume: 100 }), ["puzzle"]);
});
test("graph settings drive dense boards and separate mission-only changes and simulation", async (t) => {
  const folder = await mkdtemp(path.join(tmpdir(), "flow-api-"));
  const server = await start({ port: 0, folder });
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;
  const post = async (route, data) => {
    const res = await fetch(base + "/" + route, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    });
    return res.json();
  };
  const entries = await fetch(base + "/catalog").then((r) => r.json());
  const stage = entries[0].stage;
  const normal = entries
    .filter((e) => e.group === "일반")
    .slice(0, 30)
    .map((e) => e.stage);
  const short = structuredClone(normal[3]);
  short.mission.goals[0].need = 5;
  const structures = await post("structures", { stages: [...normal, short] });
  assert.equal(structures.pop().quick, true);
  assert.ok(structures.every((r) => r.quick === false));
  const [structure] = await post("structures", { stages: [stage] });
  const p = initialPlan(stage, structure);
  assert.equal(p.mission, 100);
  assert.ok(!structure.focus);
  const make = (puzzle) =>
    post("shape", {
      mode: "board",
      seed: 1234,
      stage,
      plan: {
        ...p,
        dims: [10, 12],
        size: 57,
        puzzle,
        mission: 50,
        types: ["count"],
      },
    });
  const low = await make(5),
    high = await make(90);
  for (const { stage, structure, error } of [low, high]) {
    assert.equal(error, undefined);
    assert.deepEqual(stage.grid_size, [10, 12]);
    assert.deepEqual(layoutStats(stage), { empty: 0, copies: 0 });
    assert.ok(!structure.focus);
  }
  const easy = observed(low.stage, low.structure),
    hard = observed(high.stage, high.structure);
  assert.ok(hard.puzzle > easy.puzzle + 20);
  const changed = await post("shape", {
    stage: high.stage,
    mode: "mission",
    seed: 1,
    plan: { ...initialPlan(high.stage, high.structure), mission: 80 },
  });
  assert.deepEqual(changed.stage.arrows, high.stage.arrows);
  assert.ok(observed(changed.stage, changed.structure).mission > hard.mission);
  const limit = await post("shape", {
    stage: changed.stage,
    mode: "limit",
    seed: 2,
    plan: { ...initialPlan(changed.stage, changed.structure), limit: 99 },
  });
  assert.deepEqual(limit.stage.mission, {
    ...changed.stage.mission,
    limit: 99,
  });
  const report = await post("verify", { stage: limit.stage });
  assert.equal(report.focus.trials, 48);
  assert.ok(report.original.seconds >= report.focus.seconds);
  assert.ok(
    (
      await post("shape", {
        stage,
        mode: "board",
        seed: 1,
        plan: { ...p, dims: [99, 9] },
      })
    ).error,
  );
  assert.deepEqual(
    (await fetch(base + "/catalog").then((r) => r.json()))[0].stage,
    stage,
  );
});
