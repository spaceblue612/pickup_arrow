import { modules, contribution } from "./goals.mjs";

function svg(tag, attributes, parent) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes))
    s.setAttribute(key, value);
  if (parent) parent.append(s);
  return s;
}
export function draw(stage, state, play) {
  const [width, height] = stage.grid_size;
  const root = svg("svg", {
    viewBox: [0, 0, width + 1, height + 1].join(" "),
    class: "map",
    "aria-label": width + " × " + height + " 화살 지도",
  });
  const m = stage.mission,
    has = (type) => m.goals.some((g) => g.type === type);
  if (has("picture"))
    svg(
      "rect",
      {
        x: m.col - 1.5,
        y: m.row - 1.5,
        width: 3,
        height: 3,
        rx: 0.16,
        fill: "#ffebb1",
      },
      root,
    );
  if (has("exit"))
    for (const x of [0.25, width + 0.75])
      svg(
        "rect",
        {
          x: x - 0.16,
          y: m.row - 0.45,
          width: 0.32,
          height: 0.9,
          rx: 0.08,
          fill: "#e4a00e",
        },
        root,
      );
  const tags = new Map(m.tags.map((t) => [t.id, t]));
  for (const a of stage.arrows) {
    if (state?.removed.includes(a.id)) continue;
    const t = tags.get(a.id),
      visible =
        !play ||
        !document.getElementById("hint")?.checked ||
        state?.open.includes(a.id);
    const color = t.kind ? "#8746b1" : t.red ? "#d3543e" : "#1767a4";
    const g = svg(
      "g",
      {
        stroke: color,
        "stroke-width": play ? 0.15 : 0.18,
        "stroke-linejoin": "round",
        "stroke-linecap": "round",
        fill: "none",
        opacity: visible ? 1 : 0.22,
      },
      root,
    );
    const points = a.cells.map((c) => c.join(",")).join(" ");
    const [x, y] = a.head_cell;
    svg("polyline", { points }, g);
    svg(
      "path",
      {
        d: "M-.11 -.28 L.2 0 L-.11 .28",
        transform:
          "translate(" +
          x +
          " " +
          y +
          ") rotate(" +
          ["RIGHT", "DOWN", "LEFT", "UP"].indexOf(a.direction) * 90 +
          ")",
      },
      g,
    );
    if (play) {
      const [tx, ty] = a.cells.at(-1);
      const role = { key: "열", lock: "잠", ribbon: "끈" }[t.kind];
      const ink = m.goals.some(
        g => modules.get(g.type)?.value === "ink" && contribution(g.type, t),
      );
      if (role || ink) {
        svg(
          "circle",
          { cx: tx, cy: ty, r: 0.32, fill: color, stroke: "none" },
          g,
        );
        svg(
          "text",
          {
            x: tx,
            y: ty + 0.15,
            "font-size": 0.41,
            "text-anchor": "middle",
            fill: "white",
            stroke: "none",
            "font-weight": 700,
          },
          g,
        ).textContent = (role || "") + (ink ? t.ink : "");
      }
      svg("title", {}, g).textContent =
        (t.red ? "빨강" : "파랑") + " · 잉크 " + t.ink +
        (t.kind
          ? " · " + { key: "열쇠", lock: "봉인", ribbon: "리본" }[t.kind]
          : "");
      svg(
        "polyline",
        { points, "stroke-width": 0.89, stroke: "transparent" },
        g,
      );
      g.dataset.arrow = a.id;
      g.onclick = () => play(a.id);
    }
  }
  return root;
}
