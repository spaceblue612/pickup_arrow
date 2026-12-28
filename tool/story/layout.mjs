// Complete the placement seed in extraction order. A head may only point
// through earlier paths. Backtrack on isolated cells or repeated shapes.
export function fillBoard(
  source,
  seed,
  count = source.arrows.length,
  attempts = 120,
  complexity = 50,
) {
  const [width, height] = source.grid_size,
    stride = width + 2;
  const steps = [-stride, 1, stride, -1],
    names = ["UP", "RIGHT", "DOWN", "LEFT"];
  const area = width * height,
    board = new Int16Array(stride * (height + 2));
  const index = ([x, y]) => x + y * stride,
    cell = (p) => [p % stride, Math.floor(p / stride)];
  const follow = new Map(),
    heads = new Map();
  for (const a of source.arrows) {
    heads.set(index(a.head_cell), a.direction);
    a.cells.slice(1).forEach((c, i) => follow.set(index(a.cells[i]), index(c)));
  }
  const random = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const paths = [],
    shapes = new Set(),
    positions = [];
  for (let y = 1; y <= height; y++)
    for (let x = 1; x <= width; x++) {
      const p = x + y * stride;
      board[p] = -1;
      positions.push(p);
    }
  const maxLength = 10;
  let budget = 0;
  function carve(left) {
    const remaining = count - paths.length;
    if (!remaining) return left === 0;
    if (--budget < 0) return false;
    const min = Math.max(2, left - (remaining - 1) * maxLength);
    const max = Math.min(maxLength, left - 2 * (remaining - 1));
    if (min > max) return false;
    const starts = [];
    for (const p of positions) {
      if (board[p] !== -1) continue;
      const exits = steps.filter((d) => board[p + d] === -1).length;
      if (!exits) return false;
      for (const [k, d] of steps.entries()) {
        if (board[p - d] !== -1) continue;
        let q = p + d,
          latest = 0;
        while (board[q] > 0) {
          latest = Math.max(latest, board[q]);
          q += d;
        }
        if (board[q] === -1) continue;
        const score =
          random() * 4 +
          (latest ? 3 + (complexity - 50) * 0.045 : 0) +
          (latest === paths.length ? 1 + (complexity - 50) * 0.055 : 0) +
          (heads.get(p) === names[k] ? 3 : 0) +
          (exits === 1 ? 5 : 0);
        starts.push({ p, k, score });
      }
    }
    starts.sort((a, b) => b.score - a.score);
    for (
      let trial = 0;
      trial < Math.min(60, starts.length * 5) && budget > 0;
      trial++
    ) {
      const { p, k } = starts[trial % starts.length],
        d = steps[k];
      const len = Math.min(
        max,
        Math.max(min, Math.round(left / remaining + random() * 4 - 2)),
      );
      const path = [p, p - d];
      board[p] = board[p - d] = paths.length + 1;
      let shape = String(k);
      while (path.length < len) {
        const tail = path.at(-1);
        let best = -Infinity,
          next;
        for (const step of steps) {
          const v = tail + step;
          if (board[v] !== -1) continue;
          const score =
            random() * 3 +
            (follow.get(tail) === v ? 2 : 0) +
            (steps.every((s) => board[v + s] !== -1) ? 4 : 0);
          if (score > best) {
            next = v;
            best = score;
          }
        }
        if (next === undefined) break;
        board[next] = paths.length + 1;
        path.push(next);
        shape += steps.indexOf(tail - next);
      }
      const reverse = [...shape]
        .reverse()
        .map((n) => (Number(n) + 2) % 4)
        .join("");
      if (path.length >= min && !shapes.has(shape) && !shapes.has(reverse)) {
        paths.push({ path, k });
        shapes.add(shape);
        if (carve(left - path.length)) return true;
        paths.pop();
        shapes.delete(shape);
      }
      for (const v of path) board[v] = -1;
    }
    return false;
  }
  if (count < 4 || count * 2 > area || count * maxLength < area)
    throw Error("화살 수와 보드 크기를 확인하세요.");
  for (let attempt = 0; attempt < attempts; attempt++) {
    budget = 320;
    if (!carve(area)) continue;
    const arrows = paths.map(({ path, k }, i) => ({
      id: source.arrows[i]?.id ?? "dense-" + i,
      head_cell: cell(path[0]),
      direction: names[k],
      cells: path.map(cell),
    }));
    const first = arrows.filter((a) => {
      const [x, y] = a.head_cell;
      return {
        UP: y === 1,
        DOWN: y === height,
        LEFT: x === 1,
        RIGHT: x === width,
      }[a.direction];
    }).length;
    const bent = arrows.filter((a) =>
      a.cells.some(
        ([x, y], i) =>
          i > 1 && x !== a.cells[i - 2][0] && y !== a.cells[i - 2][1],
      ),
    ).length;
    if (
      first <= Math.ceil(count * 0.3) &&
      bent >= count * 0.5 &&
      new Set(arrows.map((a) => a.direction)).size === 4
    )
      return { id: source.id, grid_size: source.grid_size, arrows };
    paths.length = 0;
    shapes.clear();
    for (const p of positions) board[p] = -1;
  }
  return null;
}

export function shapeKey(a) {
  const forward = a.cells
    .slice(1)
    .map(([x, y], i) => [x - a.cells[i][0], y - a.cells[i][1]]);
  const backward = forward
    .slice()
    .reverse()
    .map(([x, y]) => [-x, -y]);
  return [forward.join("/"), backward.join("/")].sort()[0];
}
export function layoutStats(map) {
  const shapes = map.arrows.map(shapeKey);
  const coords = map.arrows.flatMap((a) => a.cells.map((c) => c.join(",")));
  const [w, h] = map.grid_size;
  return {
    empty: w * h - new Set(coords).size,
    copies: shapes.length - new Set(shapes).size,
  };
}
export function similar(a, b) {
  if (a.grid_size.join() !== b.grid_size.join()) return false;
  const location = (x) =>
    x.cells
      .map((c) => c.join(","))
      .sort()
      .join("/");
  const at = new Set(a.arrows.map(location));
  const shared = b.arrows.filter((x) => at.has(location(x))).length;
  return shared >= 0.7 * Math.min(a.arrows.length, b.arrows.length);
}
