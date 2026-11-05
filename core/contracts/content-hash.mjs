import { createHash } from "node:crypto";
export function canonical(value) {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") {
    if (typeof value === "number" && !Number.isFinite(value))
      throw Error("유한한 숫자만 저장할 수 있습니다.");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  return (
    "{" +
    Object.keys(value)
      .filter((k) => value[k] !== undefined)
      .sort()
      .map((k) => JSON.stringify(k) + ":" + canonical(value[k]))
      .join(",") +
    "}"
  );
}
export const hash = (value) =>
  createHash("sha256").update(canonical(value)).digest("hex");
export const bytesHash = (value) =>
  createHash("sha256").update(value).digest("hex");
export function boardFamily(stage) {
  const [w, h] = stage.grid_size,
    forms = [];
  for (let reflect = 0; reflect < 2; reflect++)
    for (let rotation = 0; rotation < 4; rotation++) {
      const transform = ([x, y]) => {
        let a = reflect ? w + 1 - x : x,
          b = y,
          W = w,
          H = h;
        for (let i = 0; i < rotation; i++) {
          [a, b] = [H + 1 - b, a];
          [W, H] = [H, W];
        }
        return [a, b];
      };
      const dir = { UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] };
      const arrows = stage.arrows
        .map((a) => {
          const head = transform(a.head_cell),
            d = dir[a.direction],
            point = transform([a.head_cell[0] + d[0], a.head_cell[1] + d[1]]);
          return {
            cells: a.cells.map(transform),
            head,
            direction: [point[0] - head[0], point[1] - head[1]],
          };
        })
        .sort((a, b) => canonical(a).localeCompare(canonical(b)));
      forms.push(
        hash({
          grid: rotation % 2 ? [h, w] : [w, h],
          blocked: stage.blocked_cells
            .map(transform)
            .sort((a, b) => a[0] - b[0] || a[1] - b[1]),
          arrows,
        }),
      );
    }
  return forms.sort()[0];
}
