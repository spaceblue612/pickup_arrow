import { draw } from "./board.mjs";
export function drawEdit(source, accept) {
  const dialog = document.createElement("dialog"),
    panel = document.createElement("div"),
    note = document.createElement("p");
  dialog.className = "draw-editor";
  dialog.append(note, panel);
  let map = structuredClone(source),
    cells = [];
  const history = [];
  const occupied = (x, y) =>
    map.arrows.find((a) => a.cells.some(([i, j]) => x === i && y === j));
  function render() {
    note.textContent =
      "머리부터 인접한 칸을 누르세요. 기존 화살을 누르면 삭제합니다.";
    const svg = draw(map);
    const [w, h] = map.grid_size;
    for (let y = 1; y <= h; y++)
      for (let x = 1; x <= w; x++) {
        const point = document.createElementNS(svg.namespaceURI, "circle");
        const active = cells.some(([i, j]) => x === i && y === j);
        for (const [k, v] of Object.entries({
          cx: x,
          cy: y,
          r: active ? 0.28 : 0.06,
          fill: active ? "#d96c00" : "#9baca7",
        }))
          point.setAttribute(k, v);
        svg.append(point);
      }
    svg.onclick = (e) => {
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
        svg.getScreenCTM().inverse(),
      );
      const x = Math.round(p.x),
        y = Math.round(p.y);
      if (x < 1 || x > w || y < 1 || y > h) return;
      const a = occupied(x, y);
      if (a) {
        if (cells.length) return;
        history.push(structuredClone(map));
        map.arrows = map.arrows.filter((m) => m !== a);
        map.mission.tags = map.mission.tags.filter((t) => t.id !== a.id);
      } else {
        const last = cells.at(-1);
        if (
          last &&
          (Math.abs(last[0] - x) + Math.abs(last[1] - y) !== 1 ||
            cells.some(([i, j]) => x === i && y === j))
        )
          return;
        cells.push([x, y]);
      }
      render();
    };
    panel.replaceChildren(svg);
  }
  function button(label, action) {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = action;
    dialog.append(b);
  }
  button("화살 확정", () => {
    if (cells.length < 2) {
      note.textContent = "두 칸 이상 연결하세요.";
      return;
    }
    history.push(structuredClone(map));
    const [[x, y], [i, j]] = cells,
      id = crypto.randomUUID();
    map.arrows.push({
      id,
      head_cell: cells[0],
      direction: x > i ? "RIGHT" : x < i ? "LEFT" : y > j ? "DOWN" : "UP",
      cells,
    });
    map.mission.tags.push({
      id,
      red: map.arrows.length % 2 === 0,
      ink: 1,
      kind: "",
    });
    cells = [];
    render();
  });
  button("되돌리기", () => {
    if (cells.length) cells.pop();
    else map = history.pop() ?? map;
    render();
  });
  button("빈판부터", () => {
    history.push(map);
    map = {
      id: map.id,
      grid_size: map.grid_size,
      arrows: [],
      mission: { goals: [{ type: "all", need: 1 }], limit: 0, tags: [] },
    };
    cells = [];
    render();
  });
  button("시험 적용", async () => {
    if (cells.length) {
      note.textContent = "그리던 화살을 먼저 확정하세요.";
      return;
    }
    try {
      await accept(map);
      dialog.close();
    } catch (e) {
      note.textContent = e.message;
    }
  });
  button("취소", () => dialog.close());
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  render();
  dialog.showModal();
}
