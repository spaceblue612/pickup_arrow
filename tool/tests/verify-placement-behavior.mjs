import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createEngine } from "../lab/engine.mjs";
import { hash } from "../../core/contracts/content-hash.mjs";
const root = fileURLToPath(new URL("../../", import.meta.url)),
  engine = await createEngine(root),
  samples = [];
for (const behavior of ["random_fill/v1", "parallel_flow/v1"])
  for (const seed of [42, 135]) {
    const recipe = {
      behavior,
      config: {
        width: 20,
        height: 15,
        density: 35,
        uniformity: 0,
        minLength: 2,
        maxLength: 8,
      },
      companions: 3,
      spacing: 1,
    };
    const first = await engine.generate(recipe, seed),
      second = await engine.generate(recipe, seed);
    assert.equal(first.analysis.has_complete_solution, true);
    assert.equal(hash(first.stage), hash(second.stage));
    if (behavior === "parallel_flow/v1") assert.ok(first.relations.length > 0);
    samples.push({
      behavior,
      seed,
      solvable: true,
      reproducible: true,
      arrows: first.stage.arrows.length,
      relations: first.relations.length,
    });
  }
await writeFile(
  new URL("../lab/behavior-verification.json", import.meta.url),
  JSON.stringify(
    {
      engineHash: engine.version,
      pass: true,
      samples,
      verifiedAt: new Date().toISOString(),
      command: "node tool/tests/verify-placement-behavior.mjs",
    },
    null,
    2,
  ) + "\n",
);
console.log(
  JSON.stringify({
    engineHash: engine.version,
    samples: samples.length,
    pass: true,
  }),
);
