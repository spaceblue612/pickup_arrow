const object = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value) =>
  typeof value === "string" && value.length > 0 && value.length <= 200;
function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}
export function checkStage(stage) {
  requireValue(
    object(stage) && text(stage.id),
    "스테이지 형식이 올바르지 않습니다.",
  );
  requireValue(
    Array.isArray(stage.grid_size) &&
      stage.grid_size.length === 2 &&
      stage.grid_size.every((n) => Number.isInteger(n) && n > 0 && n <= 999) &&
      stage.grid_size[0] * stage.grid_size[1] <= 10000,
    "보드 크기는 양의 정수, 최대 10,000칸이어야 합니다.",
  );
  const cell = (c) =>
    Array.isArray(c) &&
    c.length === 2 &&
    c.every((n) => Number.isInteger(n) && Math.abs(n) <= 10000);
  requireValue(
    Array.isArray(stage.blocked_cells) &&
      stage.blocked_cells.length <= 10000 &&
      stage.blocked_cells.every(cell),
    "배치 금지 칸 형식 오류",
  );
  requireValue(
    Array.isArray(stage.arrows) && stage.arrows.length <= 10000,
    "화살표 목록 형식 오류",
  );
  let total = 0;
  for (const a of stage.arrows) {
    requireValue(
      object(a) &&
        text(a.id) &&
        cell(a.head_cell) &&
        ["UP", "DOWN", "LEFT", "RIGHT"].includes(a.direction) &&
        Array.isArray(a.cells) &&
        a.cells.length > 0 &&
        a.cells.every(cell),
      "화살표 형식 오류",
    );
    total += a.cells.length;
    requireValue(total <= 50000, "초안의 좌표 수 제한을 초과했습니다.");
  }
  return stage;
}
