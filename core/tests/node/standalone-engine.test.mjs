import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

test("shared engine applies gameplay rules without a game or tool directory", async () => {
  const source = fileURLToPath(new URL("../../", import.meta.url));
  const isolated = await mkdtemp(path.join(tmpdir(), "pickup-arrow-core-alone-"));
  try {
    await cp(path.join(source, "scripts"), path.join(isolated, "scripts"), { recursive: true });
    await cp(path.join(source, "project.godot"), path.join(isolated, "project.godot"));
    await cp(path.join(source, "host"), path.join(isolated, "host"), { recursive: true });
    await cp(path.join(source, "contracts"), path.join(isolated, "contracts"), { recursive: true });
    const { CoreHost } = await import(pathToFileURL(path.join(isolated, "host/godot-host.mjs")).href);
    const { checkStage } = await import(pathToFileURL(path.join(isolated, "contracts/stage.mjs")).href);
    const stage = checkStage({
      id: "STAGE-ISOLATED", grid_size: [5, 5], blocked_cells: [],
      arrows: [{ id: "A", head_cell: [2, 2], direction: "UP", cells: [[2, 2], [2, 3]] }],
    });
    const response = await new CoreHost().run({ operation: "apply_action", stage, arrow_id: "A" }, {
      godot: process.env.ARROW_GODOT || "godot", project: isolated, timeoutMs: 15000,
    });
    assert.equal(response.validation.valid, true);
    assert.equal(response.action.event, "stage_cleared");
    assert.deepEqual(response.action.stage.arrows, []);
    assert.equal(stage.arrows.length, 1);
  } finally {
    await rm(isolated, { recursive: true, force: true });
  }
});
