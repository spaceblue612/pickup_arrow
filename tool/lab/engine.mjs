import path from "node:path";
import { createPlacementEngine } from "../../core/host/placement-engine.mjs";
export function createEngine(root, options = {}) {
  return createPlacementEngine(root, {
    project: path.join(root, "tool/lab/godot"),
    runnerScript: "res://scripts/bridge/cli_runner.gd",
    ...options,
  });
}
