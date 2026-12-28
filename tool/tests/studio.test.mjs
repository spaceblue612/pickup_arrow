import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, copyFile, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { studio, compile } from "../maps/studio-store.mjs";
import { resources } from "../story/produce.mjs";
test("제작 사본, 독립 검증본, 선택 이관과 복원", async () => {
  const home = await mkdtemp(join(tmpdir(), "studio-test-"));
  for (const file of ["wind-world.json", "stages.json"])
    await copyFile(join(resources, file), join(home, file));
  const api = studio(
    home,
    () => {},
    home,
    async (maps) => maps.map(() => ({ focus: { grade: 3, success: 100 } })),
  );
  const read = () => api({ op: "read" });
  const run = async (op, q = {}) =>
    api({ revision: (await read()).revision, op, ...q });
  const first = await read(),
    map = first.draft[0].maps[0];
  await run("reference", { stage: map.id, type: "구조", reason: "기준" });
  await run("theme", { title: "새 특수", body: "도입", special: true });
  const { refs, draft } = await read(),
    theme = draft.at(-1).id;
  for (let i = 0; i < 2; i++) await run("append", { theme, ref: refs[0].id });
  const next = await read();
  assert.notEqual(next.draft.at(-1).maps[0].id, map.id);
  assert.deepEqual(next.refs[0].map, map);
  assert.equal(next.uses.length, 2);
  await assert.rejects(
    api({ op: "edit", revision: first.revision }),
    /다른 작업/,
  );
  await run("prepare", { name: "특수", scope: { themes: [theme] } });
  const special = (await read()).versions[0].id;
  await run("play", { version: special });
  const ticket = (await read()).versions[0].ticket;
  const data = JSON.parse(
    await readFile(join(home, "studio", ticket + ".json")),
  );
  assert.equal(data.stories.at(-1).mapCount, 2);
  assert.equal(data.stages.length, 36);
  await run("edit", {
    maps: [{ ...map, mission: { ...map.mission, limit: 90 } }],
  });
  await run("prepare", { name: "한 판", scope: { stage: map.id } });
  const version = (await read()).versions[0].id;
  await assert.rejects(run("publish", { version }), /검증/);
  await run("play", { version, stage: map.id });
  await assert.rejects(run("approve", { version }), /Unity/);
  const loaded = async (id) => {
    const v = (await read()).versions.find((v) => v.id === id);
    await writeFile(join(home, "studio", v.ticket + ".loaded"), "true");
    await run("approve", { version: id });
  };
  await loaded(version);
  await loaded(special);
  await run("publish", { version });
  const live = await read();
  assert.equal(live.service.length, first.service.length);
  assert.equal(live.service[0].maps[0].mission.limit, 90);
  await assert.rejects(run("publish", { version: special }), /재검증/);
  await run("restore", { file: live.history[0] });
  assert.deepEqual((await read()).service, first.service);
});
