import { checkStage } from "./stage.mjs";
export const MAX_BUNDLE_BYTES = 32 * 1024 * 1024;
export const MAX_STAGES = 500;
// Only existing runtime fields leave the authoring repository.
export function runtimeStage(stage) {
  checkStage(stage);
  return structuredClone({
    id: stage.id,
    grid_size: stage.grid_size,
    blocked_cells: stage.blocked_cells,
    arrows: stage.arrows.map(({ id, head_cell, cells, direction }) => ({
      id,
      head_cell,
      cells,
      direction,
    })),
  });
}
export function checkBundle(value) {
  if (
    !value ||
    value.schema_version !== 1 ||
    !Array.isArray(value.stages) ||
    !value.stages.length ||
    value.stages.length > MAX_STAGES
  )
    throw Error("게임 맵 묶음은 버전 1, 스테이지 1~500개여야 합니다.");
  const ids = new Set();
  for (const stage of value.stages) {
    checkStage(stage);
    if (ids.has(stage.id)) throw Error(`중복 스테이지: ${stage.id}`);
    ids.add(stage.id);
  }
  if (
    Buffer.byteLength(JSON.stringify(value, null, 2) + "\n") > MAX_BUNDLE_BYTES
  )
    throw Error("게임 맵 묶음은 32MB 이하여야 합니다.");
  return value;
}
