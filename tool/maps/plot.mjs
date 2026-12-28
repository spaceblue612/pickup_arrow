import { clamp } from "./curves.mjs";
import { goals } from "./goals.mjs";
export const labels = {
  size: "보드 크기",
  puzzle: "복잡도",
  mission: "미션 부담",
  volume: "진행량",
  repeat: "반복도",
  grade: "검증 난이도",
  drop: "이탈률",
};
const colors = [
  "#117d78",
  "#3559d6",
  "#d67520",
  "#9655bf",
  "#c44879",
  "#516378",
  "#bc331d",
];
const ink = (key) => colors[Object.keys(labels).indexOf(key)];
const missionColors = {
  all: "#58718b",
  ink: "#207d92",
  red: "#bd5144",
  blue: "#425abe",
  count: "#327659",
  picture: "#896134",
  parcel: "#895590",
  seal: "#475075",
  exit: "#127c7a",
};
function setup(canvas) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    d = devicePixelRatio;
  canvas.width = Math.round(w * d);
  canvas.height = Math.round(h * d);
  const c = canvas.getContext("2d");
  c.scale(d, d);
  c.font = "11px Malgun Gothic, sans-serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.lineJoin = "round";
  return { c, w, h };
}
function area(canvas, first, last, mini) {
  const left = mini ? 0 : 38,
    top = mini ? 5 : 32,
    width = canvas.clientWidth - left - (mini ? 0 : 10),
    height = canvas.clientHeight - top - (mini ? 5 : 55);
  const step = width / (last - first + 1);
  return {
    left,
    top,
    width,
    height,
    step,
    x: (i) => left + step * (i - first + 0.5),
    y: (v) => top + height * (1 - v / 100),
  };
}
export function locate(canvas, e, first, last, mini = false) {
  const box = canvas.getBoundingClientRect(),
    { left, top, height, step } = area(canvas, first, last, mini);
  const i = clamp(
    first + Math.floor((e.clientX - box.left - left) / step),
    first,
    last,
  );
  const v = Math.round(100 * (1 - (e.clientY - box.top - top) / height));
  return { i, v: clamp(v), inside: v >= -3 && v <= 103 };
}
export function plot(
  canvas,
  {
    first,
    last,
    rows,
    other,
    visible,
    metric,
    selected,
    compare,
    actual,
    themes,
    preview,
  },
  mini = false,
) {
  const { w, h, c } = setup(canvas),
    l = mini ? 0 : first,
    r = mini ? rows.length - 1 : last;
  const { x, y, left, top, width, height, step } = area(canvas, l, r, mini);
  const rect = (x, y, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  function label(s, x, y, color = "#63778c", max = Infinity) {
    c.fillStyle = color;
    if (c.measureText(s).width <= max) c.fillText(s, x, y);
  }
  const dot = (a, b, size, color) => {
    c.beginPath();
    c.arc(a, b, size, 0, 2 * Math.PI);
    c.fillStyle = color;
    c.fill();
  };
  if (!mini) {
    for (const { from, to, title } of themes) {
      const a = Math.max(l, from),
        b = Math.min(r, to);
      if (a > b) continue;
      const width = (b - a + 1) * step;
      if (a !== l) rect(x(a) - step / 2, 5, 1, h - 12, "#dde5ed");
      const short = title.length > 6 ? title.slice(0, 5) + "…" : title;
      label(
        c.measureText(title).width + 5 < width ? title : short,
        (x(a) + x(b)) / 2,
        13,
        "#50647b",
        width - 4,
      );
    }
    for (let j = 0; j <= 100; j += 25) {
      rect(left, y(j), width, 1, "#e3eaf0");
      label(j, 16, y(j));
    }
    rect(x(selected) - step / 2, top, step, height, "#087b720e");
    rect(x(selected) - 0.6, top, 1.2, height, "#78a6a2");
    label("미션", 16, h - 33);
    const every = Math.ceil(26 / step);
    for (let i = l; i <= r; i++) {
      const row = rows[i],
        key = row.plan.types[0];
      const dx = x(i) - step / 2;
      rect(dx, h - 42, Math.max(0.5, step - 1), 18, missionColors[key] ?? "#286da6");
      label(
        goals[key].slice(0, Math.floor((step - 3) / 11)),
        x(i),
        h - 33,
        "white",
        step - 2,
      );
      if (row.plan.locked) rect(dx, h - 46, step - 1, 3, "#223549");
      if (
        i === selected ||
        ((i - l) % every === 0 && Math.abs(i - selected) >= every)
      ) {
        if (i === selected) rect(x(i) - 12, h - 21, 24, 19, "#087b72");
        label(i + 1, x(i), h - 11, i === selected ? "white" : "#546983");
      }
    }
  }
  function line(key, data, kind) {
    const color = ink(key),
      base = kind === "plan";
    c.save();
    c.globalAlpha = kind === "other" ? 0.68 : base ? 1 : 0.83;
    c.lineWidth = mini ? 1 : base ? (key === metric ? 2.7 : 1.9) : 1.65;
    c.strokeStyle = color;
    c.setLineDash(base ? [] : kind === "other" ? [2, 4] : [6, 4]);
    c.beginPath();
    let pen = false;
    for (let i = l; i <= r; i++) {
      const v = data[i][kind === "actual" ? "actual" : "values"][key];
      if (!Number.isFinite(v)) {
        pen = false;
        continue;
      }
      if (!pen) c.moveTo(x(i), y(v));
      else c.lineTo(x(i), y(v));
      pen = true;
    }
    c.stroke();
    if (!mini)
      for (let i = l; i <= r; i++) {
        const v = data[i][kind === "actual" ? "actual" : "values"][key];
        if (!Number.isFinite(v)) continue;
        if (i === selected || step >= 11 || key === "grade" || key === "drop") {
          const radius =
            i === selected ? 5 : base ? (key === metric ? 3.5 : 2.6) : 2.1;
          dot(x(i), y(v), radius, color);
          if (base) dot(x(i), y(v), radius * 0.52, "#fff");
        }
      }
    c.restore();
  }
  for (const key of visible) {
    if (!mini && compare) line(key, other, "other");
    if (
      !mini &&
      actual &&
      ["size", "puzzle", "mission", "volume"].includes(key)
    )
      line(key, rows, "actual");
    line(key, rows, "plan");
  }
  if (mini) {
    const [a, b] = preview ?? [first, last],
      start = x(a) - step / 2,
      end = x(b) + step / 2;
    rect(0, 0, start, h, "#d7e0e9b0");
    rect(end, 0, w - end, h, "#d7e0e9b0");
    c.strokeStyle = "#259789";
    c.strokeRect(start + 0.5, 0.5, end - start - 1, h - 1);
    rect(start, 0, 4, h, "#087b72");
    rect(end - 4, 0, 4, h, "#087b72");
  }
}
