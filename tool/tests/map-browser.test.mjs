import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { start } from "../maps/server.mjs";

test("map browser uses the live rules without progress or shared state", async (t) => {
  const folder = await mkdtemp(path.join(tmpdir(), "maps-api-"));
  const server = await start({ port: 0, folder });
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port;
  const list = () => fetch(url + "/catalog").then((r) => r.json());
  const post = async (route, body) => {
    const response = await fetch(url + route, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return response.json();
  };
  const entries = await list();
  assert.ok(entries.length >= 34);
  assert.equal(entries.filter((e) => e.special).length, 4);
  const initial = await Promise.all(
    entries.map(({ stage, special }) => post("/play", { stage, special })),
  );
  assert.ok(
    initial.every(
      (r) =>
        r.hearts === 3 && r.open.length > 0 && !r.done && !r.removed.length,
    ),
  );
  const stage = entries[0].stage;
  const blocked = stage.arrows.find((a) => !initial[0].open.includes(a.id));
  const failure = await post("/play", {
    stage,
    taps: Array(3).fill({ id: blocked.id, seconds: 3 }),
  });
  assert.ok(failure.pending && failure.hearts === 0);
  const taps = [];
  let state = initial[0];
  while (!state.done) {
    assert.ok(state.open.length);
    taps.push({ id: state.open[0], seconds: 3 });
    state = await post("/play", { stage, taps });
  }
  assert.equal(state.removed.length, stage.arrows.length);
  assert.deepEqual(await post("/play", { stage }), initial[0]);
  const catalog = await fetch(url + "/unity/Assets/Resources/puzzle-modules.json").then(r => r.json());
  assert.ok(catalog.modules.some(m => m.id === "blueInk"));
  const trial = structuredClone(stage);
  trial.mission.goals = [{ type: "blueInk", need: 2 }, { type: "count", need: 2 }];
  for (const [i, tap] of taps.slice(0, 2).entries()) {
    const tag = trial.mission.tags.find(t => t.id === tap.id);
    tag.red = i === 0;
    tag.ink = 2;
  }
  assert.equal((await post("/play", { stage: trial, taps: taps.slice(0, 1) })).done, false);
  assert.equal((await post("/play", { stage: trial, taps: taps.slice(0, 2) })).done, true);
  const combined = await post("/edit", {stage: trial, width: 7, height: 8, target: 2});
  assert.deepEqual(combined.stage.mission.goals, trial.mission.goals);
  const impossible = structuredClone(trial);
  impossible.mission.goals[0].need = 999;
  assert.ok((await post("/edit", {stage: impossible, width: 7, height: 8, target: 2})).error);
  trial.mission.goals[0].type = "missingModule";
  assert.ok((await post("/play", { stage: trial })).error);
  const copy = structuredClone(stage);
  copy.mission.goals = [{ type: "count", need: 3 }];
  const params = { stage: copy, width: 7, height: 8, target: 2 };
  const edited = await post("/edit", params);
  assert.deepEqual(edited.stage.arrows, stage.arrows);
  assert.equal(
    (await post("/play", { stage: edited.stage, taps: taps.slice(0, 3) })).done,
    true,
  );
  copy.mission.limit = 2;
  assert.ok((await post("/edit", params)).error);
  await post("/save", { stage: edited.stage, title: "세 개" });
  const saved = await list();
  assert.equal(saved.length, entries.length + 1);
  assert.deepEqual(saved.at(-1).stage, edited.stage);
  assert.deepEqual(saved[0].stage, stage);
  await post("/save", {stage: combined.stage, title: "파랑 잉크와 화살"});
  const restored = (await list()).at(-1).stage;
  assert.deepEqual(restored.mission.goals, combined.stage.mission.goals);
  assert.equal((await post("/play", {stage: restored, taps: taps.slice(0, 2)})).done, true);
});
