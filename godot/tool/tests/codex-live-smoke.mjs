// Explicit opt-in: one real Codex call; --exploration also tests condition selection and real generation.
import { app, BrowserWindow } from "electron";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createEngine } from "../lab/engine.mjs";
import { createBoardRenderer } from "../lab/board-scene.mjs";
import { ResponsesAdapter } from "../lab/llm/adapter.mjs";
import { validateConnection } from "../integrations/llm/catalog.mjs";
import {
  CRITERIA,
  FEATURE_SPECS,
  measureFeatures,
} from "../../core/contracts/placement-learning.mjs";
app.disableHardwareAcceleration();
async function run() {
  app.setPath("userData", await mkdtemp(path.join(tmpdir(), "codex-live-ui-")));
  await app.whenReady();
  const renderer = createBoardRenderer(BrowserWindow);
  try {
    let board = {
      id: "STAGE-CODEX-CHECK",
      grid_size: [4, 4],
      blocked_cells: [],
      arrows: [
        {
          id: "A",
          head_cell: [1, 1],
          cells: [
            [1, 1],
            [2, 1],
          ],
          direction: "LEFT",
        },
      ],
    };
    const connection = validateConnection({
      provider: "codex-cli",
      model: "gpt-6.1-sol",
      effort: "low",
    });
    const adapter = new ResponsesAdapter();
    if (process.argv.includes("--exploration")) {
      const config = {
        width: 12,
        height: 10,
        density: 35,
        uniformity: 0,
        minLength: 2,
        maxLength: 8,
      };
      const selection = await adapter.execute(
        "select_exploration",
        {
          scope: Object.fromEntries(
            Object.entries(config).map(([key, value]) => [key, [value, value]]),
          ),
          baseConfig: config,
          behaviors: ["random_fill/v1"],
          rules: null,
          trainingEvidence: [],
          criteria: CRITERIA,
          featureSpecs: FEATURE_SPECS,
        },
        connection,
      );
      const engine = await createEngine(
        fileURLToPath(new URL("../../", import.meta.url)),
      );
      const generated = await engine.generate(
        selection.output.recipe,
        104729,
        new AbortController().signal,
      );
      assert.ok(generated.stage?.arrows.length);
      assert.equal(generated.analysis.has_complete_solution, true);
      board = generated.stage;
      console.log(
        "CODEX_EXPLORATION_GENERATED:" +
          JSON.stringify({
            companions: selection.output.recipe.companions,
            spacing: selection.output.recipe.spacing,
            arrows: board.arrows.length,
          }),
      );
    }
    const image = await renderer.render(board);
    const result = await adapter.execute(
      "predict_board",
      {
        board,
        features: measureFeatures(board, {
          dependency_depth: 1,
          initial_extractable_ratio: 1,
        }),
        criteria: CRITERIA,
        featureSpecs: FEATURE_SPECS,
        rule: null,
      },
      connection,
      { image },
    );
    assert.equal(result.output.items.length, 4);
    console.log(
      "CODEX_LIVE_SMOKE:" +
        JSON.stringify({
          passed: true,
          image: true,
          structuredScores: 4,
          model: result.audit.actualModel,
          cliVersion: result.audit.cliVersion,
        }),
    );
  } finally {
    renderer.close();
  }
  app.quit();
}
void run().catch((error) => {
  console.error(error.message);
  app.exit(1);
});
