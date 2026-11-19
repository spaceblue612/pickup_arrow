import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GameExportStore, resolveExport } from "../src/game-export.mjs";
import { checkBundle } from "../../core/contracts/stage-bundle.mjs";
const map = (id) => ({
  id,
  grid_size: [4, 4],
  blocked_cells: [],
  arrows: [
    {
      id: "A",
      head_cell: [2, 2],
      cells: [
        [2, 2],
        [2, 3],
      ],
      direction: "UP",
      role: "editor-only",
    },
  ],
  regions: ["editor-only"],
});
const library = {
  stages: ["STAGE-001", "STAGE-002"].map((id) => ({
    id,
    archived: false,
    candidates: [
      {
        id: "c",
        versions: [
          { id: "v1", draft: { stage: map(id) } },
          { id: "v2", draft: { stage: { ...map(id), grid_size: [5, 5] } } },
        ],
      },
    ],
  })),
};
const entry = (id) => ({ stage_id: id, candidate_id: "c", version_id: "v1" });
const solved = async () => ({
  validation: { valid: true },
  analysis: { solution_status: "solved" },
});
test("Default export targets Unity Resources", () => {
  const store = new GameExportStore("unused-authoring");
  assert.equal(store.target, fileURLToPath(new URL("../../unity/Assets/Resources/stages.json", import.meta.url)));
});
test("Pinned versions, explicit order, persistence and runtime-only fields", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "game-export-"));
  const store = new GameExportStore(dir, path.join(dir, "unity/Assets/Resources/stages.json"));
  await store.save({
    schema_version: 1,
    entries: [entry("STAGE-002"), entry("STAGE-001")],
  });
  const reopened = new GameExportStore(dir, store.target);
  await reopened.publish(library, solved);
  const bundle = JSON.parse(await readFile(store.target, "utf8"));
  assert.deepEqual(
    bundle.stages.map((s) => s.id),
    ["STAGE-002", "STAGE-001"],
  );
  assert.deepEqual(bundle.stages[0].grid_size, [4, 4]);
  assert.equal(bundle.stages[0].regions, undefined);
  assert.equal(bundle.stages[0].arrows[0].role, undefined);
  assert.deepEqual(await reopened.load(), await store.load());
});
test("A bad map never partially replaces the previous output; missing references and duplicates fail", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "game-export-"));
  const store = new GameExportStore(dir, path.join(dir, "stages.json"));
  await store.save({ schema_version: 1, entries: [entry("STAGE-001")] });
  await store.publish(library, solved);
  const before = await readFile(store.target, "utf8");
  await store.save({
    schema_version: 1,
    entries: [entry("STAGE-001"), entry("STAGE-002")],
  });
  await assert.rejects(
    () =>
      store.publish(library, async (stage) =>
        stage.id === "STAGE-001"
          ? solved()
          : {
              validation: { valid: true },
              analysis: { solution_status: "unsolvable" },
            },
      ),
    /STAGE-002/,
  );
  assert.equal(await readFile(store.target, "utf8"), before);
  assert.throws(
    () =>
      resolveExport({ ...entry("STAGE-001"), version_id: "deleted" }, library),
    /버전/,
  );
  assert.throws(
    () =>
      resolveExport(entry("STAGE-001"), {
        stages: [{ ...library.stages[0], archived: true }],
      }),
    /보관/,
  );
  assert.throws(
    () => checkBundle({ schema_version: 1, stages: [map("S"), map("S")] }),
    /중복/,
  );
  assert.throws(
    () => store.save({ schema_version: 1, entries: [entry("S"), entry("S")] }),
    /이미/,
  );
});
