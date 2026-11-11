import { readFile } from "node:fs/promises";
import path from "node:path";
import { CoreHost } from "./godot-host.mjs";
import { hash } from "../contracts/content-hash.mjs";
import { validateRecipe } from "../contracts/placement-learning.mjs";
export async function createPlacementEngine(
  root,
  {
    project = path.join(root, "core"),
    runnerScript = "res://scripts/generation_profiles/cli_runner.gd",
    godot = process.env.ARROW_GODOT || "godot",
  } = {},
) {
  const files = [
    "core/scripts/generation_profiles/placement_engine.gd",
    "core/scripts/editor_placement.gd",
    "core/scripts/near_flow_path.gd",
    "core/scripts/placement_metrics.gd",
    "core/scripts/dependency_analyzer.gd",
    "core/contracts/placement-learning.mjs",
    "core/contracts/content-hash.mjs",
    "core/scripts/stage_validator.gd",
    "core/scripts/path_rule.gd",
    "core/scripts/bridge/stage_json_codec.gd",
    "core/scripts/generation_profiles/cli_runner.gd",
  ];
  const sources = await Promise.all(
    files.map(async (file) => ({
      file,
      source: await readFile(path.join(root, file), "utf8"),
    })),
  );
  const version = hash(sources);
  const host = new CoreHost({
    runnerScript,
    additionalOperations: ["profile_placement"],
  });
  return {
    version,
    async generate(recipe, seed, signal) {
      validateRecipe(recipe);
      if (signal?.aborted) throw Error("생성을 취소했습니다.");
      const abort = () => host.cancel();
      signal?.addEventListener("abort", abort, { once: true });
      try {
        const result = await host.run(
          {
            operation: "profile_placement",
            stage_contract: "authoring_v1",
            stage: {
              id: "STAGE-LAB",
              grid_size: [recipe.config.width, recipe.config.height],
              blocked_cells: [],
              arrows: [],
            },
            recipe,
            seed,
          },
          { godot, project, timeoutMs: 30000 },
        );
        if (!result.validation.valid)
          throw Error(result.placement?.error || "생성 검증 실패");
        return result.placement;
      } finally {
        signal?.removeEventListener("abort", abort);
      }
    },
    cancel() {
      host.cancel();
    },
    sources,
  };
}
