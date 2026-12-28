import {
  clamp,
  observed,
  initialPlan,
  change,
  shape,
  interpolate,
  curveValues,
  misses,
  sameSettings,
  mixSizes,
  sizeTiers,
  sizeWeights,
} from "./curves.mjs";
import { draw } from "./board.mjs";
import { similar } from "./layout.mjs";
import { goals } from "./goals.mjs";
import { plot, locate, labels } from "./plot.mjs";
const $ = (id) => document.getElementById(id);
const say = (msg) => ($("status").textContent = msg);
const editable = Object.keys(labels).slice(0, 4);
const visible = new Set(editable.slice(0, 3));
const opts = (el, items) =>
  el.replaceChildren(...items.map(([k, v]) => new Option(v, k)));
const number = (el) => clamp(Math.round(Number(el.value)), +el.min, +el.max);
const fmt = (v) => (Number.isFinite(v) ? v : "–");
let entries,
  keys,
  db,
  original,
  version = "B",
  first = 0,
  last,
  selected = 0,
  metric = "puzzle",
  brush = false,
  controller,
  drag,
  preview;
const variants = { A: [], B: [] },
  history = { A: [], B: [] },
  themes = [];
const current = () => variants[version],
  opposite = () => (version === "B" ? "A" : "B");
const dirty = (r) => !sameSettings(r.plan, r.applied);
const pending = (r) => !sameSettings(r.applied, r.built);
const state = (r) =>
  dirty(r)
    ? "미적용"
    : r.error
      ? "확인 필요"
      : pending(r)
        ? "생성 대기"
        : r.report
          ? "검증 완료"
          : r.out
            ? "생성 완료"
            : "원본";
const ids = () => Array.from({ length: last - first + 1 }, (_, i) => first + i);
const source = (i, r) => r.out ?? original[i];
function decorate(list) {
  const values = curveValues(list.map((r) => r.plan));
  return list.map((r, i) => ({
    ...r,
    values: {
      ...values[i],
      grade: r.report ? (r.report.focus.grade - 1) * 25 : null,
      drop: r.drop,
    },
    actual: source(i, r).actual,
  }));
}
async function api(route, body, signal) {
  const res = await fetch(
    "/" + route,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal,
        }
      : {},
  );
  const data = await res.json();
  if (!res.ok || data.error) throw Error(data.error || "요청 실패");
  return data;
}
function result(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function restore() {
  const req = indexedDB.open("stage-flow-v1", 1);
  req.onupgradeneeded = () => req.result.createObjectStore("edits");
  db = await result(req);
  keys = await Promise.all(
    entries.map(async (e) =>
      Array.from(
        new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(JSON.stringify(e)),
          ),
        ),
      ).join("-"),
    ),
  );
  const seen = new Map();
  keys = keys.map((key) => {
    const index = seen.get(key) ?? 0;
    seen.set(key, index + 1);
    return index ? key + "#" + index : key;
  });
  const store = db.transaction("edits").objectStore("edits");
  await Promise.all(
    ["A", "B"].map(async (v) => {
      variants[v] = await Promise.all(
        keys.map(async (key, i) => {
          const plan = original[i].plan;
          return (
            (await result(store.get(v + key))) ?? {
              plan,
              applied: plan,
              built: plan,
            }
          );
        }),
      );
    }),
  );
  $("save").textContent = "이 브라우저에 자동 저장";
}
function persist(indices) {
  if (!indices.length) return;
  $("save").textContent = "저장 중…";
  const tx = db.transaction("edits", "readwrite"),
    store = tx.objectStore("edits");
  for (const i of indices) store.put(current()[i], version + keys[i]);
  tx.oncomplete = () => ($("save").textContent = "이 브라우저에 저장됨");
  tx.onabort = () => ($("save").textContent = "저장 실패 · 구간을 내보내세요");
}
function finish(before) {
  const indices = before.flatMap((r, i) => (r !== current()[i] ? [i] : []));
  if (indices.length) {
    history[version].push(before);
    if (history[version].length > 40) history[version].shift();
    persist(indices);
  }
  render();
}
function set(i, key, v) {
  const r = current()[i],
    plan = change(r.plan, key, v);
  if (plan !== r.plan) current()[i] = { ...r, plan, error: null };
}
function scope(a, b) {
  first = clamp(Math.min(a, b), 0, entries.length - 1);
  last = clamp(Math.max(a, b), first, entries.length - 1);
  selected = clamp(selected, first, last);
  $("from").value = first + 1;
  $("to").value = last + 1;
  $("theme").value = String(
    themes.findIndex((t) => t.from === first && t.to === last),
  );
  $("full").classList.toggle(
    "active",
    first === 0 && last === entries.length - 1,
  );
  $("cycles").max = Math.max(1, Math.floor((last - first) / 2));
  $("cycles").value = number($("cycles"));
  render();
}
let displayed;
function chart(rows = decorate(current())) {
  const config = {
    first,
    last,
    rows,
    visible,
    selected,
    metric,
    themes,
    preview,
    actual: $("actual").checked,
    compare: $("compare").checked,
    other: $("compare").checked ? decorate(variants[opposite()]) : null,
  };
  displayed = config;
  plot($("plot"), config);
  plot($("overview"), config, true);
}
function inspect(r) {
  const i = selected,
    { stage, structure, actual } = source(i, r),
    p = r.plan;
  $("prev").disabled = i === first;
  $("next").disabled = i === last;
  $("selected").textContent = version + "안  ·  " + (i + 1) + "판";
  $("name").textContent = entries[i].title;
  $("state").textContent = state(r) + (p.locked ? " · 잠금" : "");
  $("board").replaceChildren(draw(stage));
  $("info").textContent =
    stage.grid_size.join(" × ") +
    "  ·  화살 " +
    stage.arrows.length +
    "개  ·  " +
    stage.mission.goals
      .map((g) => goals[g.type] + (g.need > 1 ? " " + g.need : ""))
      .join(" + ");
  const table = $("numbers");
  table.replaceChildren();
  for (const k of ["", ...editable]) {
    const row = document.createElement("div");
    if (misses(p, actual).includes(k)) row.className = "warn";
    for (const val of !k
      ? ["지표", "기획", "현재 보드"]
      : [
          labels[k],
          k === "size" ? p.dims.join("×") : p[k],
          k === "size" ? stage.grid_size.join("×") : actual[k],
        ]) {
      const cell = document.createElement("span");
      cell.textContent = val;
      row.append(cell);
    }
    table.append(row);
  }
  const a = r.report;
  $("retry").hidden = p.locked || dirty(r) || pending(r) || !r.out;
  $("retry").title = "화살 배치까지 새로 생성합니다.";
  $("report").textContent =
    r.error ||
    "선행 깊이 " +
      structure.depth +
      " · 첫 선택 " +
      structure.open +
      "개 · 기준 " +
      structure.required +
      "수\n" +
      (a
        ? "모의 " +
          a.focus.grade +
          "등급 · 성공 " +
          a.focus.success +
          "%\n전부 제거 " +
          a.original.grade +
          "등급 " +
          a.original.seconds +
          "초 → 목표 우선 " +
          (a.focus.success
            ? a.focus.taps + "수 " + a.focus.seconds + "초"
            : "성공 없음")
        : "현재 보드 미검증");
}
function controls(rows) {
  const list = ids().map((i) => rows[i]),
    n = list.filter((r) => !r.plan.locked && dirty(r)).length,
    m = list.filter((r) => !r.plan.locked && pending(r)).length;
  const busy = !!controller;
  const counts = sizeTiers.map(
    ([w, h]) =>
      list.filter((r) => r.plan.dims[0] === w && r.plan.dims[1] === h).length,
  );
  const extra = list.length - counts.reduce((a, b) => a + b, 0);
  $("mixCounts").textContent =
    "현재 기획 " +
    counts.join(" · ") +
    "판" +
    (extra ? "  /  기타 규격 " + extra + "판" : "");
  $("stats").textContent = list.length + "판 선택";
  for (const [id, name, test] of [
    ["repeatJump", "반복도 85 이상", (r) => r.values.repeat >= 85],
    [
      "missJump",
      "목표 차이",
      (r) => !pending(r) && !dirty(r) && misses(r.built, r.actual).length,
    ],
  ]) {
    const found = ids().filter((i) => test(rows[i]));
    $(id).hidden = !found.length;
    $(id).textContent = name + " " + found.length + "판 ›";
    $(id).onclick = () => {
      if (id === "repeatJump") {
        visible.add("repeat");
        $("show-repeat").checked = true;
      }
      choose(found.find((i) => i > selected) ?? found[0]);
    };
  }
  $("workspace").disabled = busy;
  for (const id of [
    "A",
    "B",
    "undo",
    "export",
    "copy",
    "compare",
    "apply",
    "generate",
    "verify",
  ])
    $(id).disabled = busy;
  $("cancel").hidden = !busy;
  if (busy) return;
  $("undo").disabled = !history[version].length;
  $("apply").disabled = !n;
  $("generate").disabled = !!n || !m;
  $("verify").disabled = !!(n || m);
  $("export").disabled = !!(n || m);
  $("progress").textContent =
    version +
    "안　미적용 " +
    n +
    "　생성 대기 " +
    m +
    "　검증 " +
    list.filter((r) => r.report).length +
    " / " +
    list.length;
}
function render() {
  const rows = decorate(current());
  chart(rows);
  inspect(rows[selected]);
  controls(rows);
  table(rows);
}
function choose(i) {
  selected = clamp(i, first, last);
  render();
}
const pageSize = 25;
function table(rows) {
  const start = selected - ((selected - first) % pageSize),
    end = Math.min(last, start + pageSize - 1);
  $("page").textContent = start + 1 + " – " + (end + 1);
  $("pagePrev").disabled = start === first;
  $("pageNext").disabled = end === last;
  $("pagePrev").onclick = () => choose(start - pageSize);
  $("pageNext").onclick = () => choose(end + 1);
  const body = $("rows");
  body.replaceChildren();
  for (let i = start; i <= end; i++) {
    const tr = body.insertRow(),
      r = rows[i],
      p = r.plan;
    if (i === selected) tr.className = "selected";
    function input(el, fn, cell = tr.insertCell()) {
      cell.append(el);
      el.disabled = p.locked;
      el.onchange = () => {
        const before = current().slice();
        selected = i;
        fn();
        finish(before);
      };
    }
    const lock = document.createElement("input");
    lock.type = "checkbox";
    lock.checked = p.locked;
    lock.ariaLabel = i + 1 + "판 잠금";
    input(lock, () => set(i, "locked", lock.checked));
    lock.disabled = dirty(r) || pending(r);
    if (lock.disabled)
      lock.title = "편집한 판은 생성하거나 되돌린 뒤 잠글 수 있습니다.";
    const btn = document.createElement("button");
    btn.textContent = i + 1 + "  " + entries[i].title;
    btn.onclick = () => choose(i);
    tr.insertCell().append(btn);
    function numeric(k, min, max, v, fn, cell) {
      const el = document.createElement("input");
      el.type = "number";
      el.min = min;
      el.max = max;
      el.value = v;
      el.dataset.key = k;
      el.ariaLabel = i + 1 + "판 " + (labels[k] ?? k);
      input(el, () => fn(number(el)), cell);
      return el;
    }
    const size = tr.insertCell();
    numeric(
      "가로",
      7,
      12,
      p.dims[0],
      (v) => set(i, "dims", [v, p.dims[1]]),
      size,
    );
    size.append(" × ");
    numeric(
      "세로",
      8,
      14,
      p.dims[1],
      (v) => set(i, "dims", [p.dims[0], v]),
      size,
    );
    for (const k of editable.slice(1)) {
      const el = numeric(k, 0, 100, p[k], (v) => set(i, k, v));
      if (k === "mission" && p.types[0] === "all") el.disabled = true;
    }
    for (const j of [0, 1]) {
      const el = document.createElement("select");
      el.ariaLabel = j ? "보조 미션" : "주 미션";
      opts(
        el,
        j
          ? [
              ["", "없음"],
              ...Object.entries(goals).filter(
                ([k]) => k !== "all" && k !== p.types[0],
              ),
            ]
          : Object.entries(goals),
      );
      el.value = p.types[j] ?? "";
      input(el, () => {
        const types = p.types.slice();
        types[j] = el.value;
        set(
          i,
          "types",
          types[0] === "all" ? ["all"] : [...new Set(types.filter(Boolean))],
        );
      });
      if (j && p.types[0] === "all") el.disabled = true;
    }
    numeric("limit", 0, 999, p.limit, (v) => set(i, "limit", v));
    const s = tr.insertCell();
    s.textContent = state(r);
    if (
      r.error ||
      (!pending(r) && !dirty(r) && misses(r.built, r.actual).length)
    ) {
      s.className = "warn";
      s.title = r.error || "기획값과 12점 초과 차이";
      if (!r.error) s.textContent = "목표 차이";
    }
    tr.insertCell().textContent = fmt(r.report?.focus.grade);
  }
}
function selectMetric(key) {
  metric = key;
  $("sizeMix").hidden = key !== "size";
  $("metric").value = key;
  visible.add(key);
  $("show-" + key).checked = true;
  $("hint").textContent = {
    size: "칸 수를 정수 규격으로 변환",
    puzzle: "위아래로 드래그해 복잡도 조절",
    mission: "전부 제거는 100 고정",
    volume: "기준 제거 수를 생성 목표로 사용",
  }[key];
}
function gestures() {
  const c = $("plot"),
    mini = $("overview"),
    tip = $("tooltip");
  c.onpointerdown = (e) => {
    if (controller || e.button !== 0 || drag) return;
    const { i, inside, v } = locate(c, e, first, last);
    if (inside && !brush) {
      const distance = (k) => Math.abs(current()[i].plan[k] - v);
      const closest = editable
        .filter((k) => visible.has(k))
        .sort((a, b) => distance(a) - distance(b))[0];
      if (closest && distance(closest) <= 4 && distance(metric) > 4)
        selectMetric(closest);
    }
    tip.hidden = true;
    selected = i;
    drag = {
      before: current().slice(),
      x: e.clientX,
      y: e.clientY,
      i,
      inside,
      started: false,
      v,
    };
    c.setPointerCapture(e.pointerId);
    chart();
  };
  c.onpointerleave = () => (tip.hidden = true);
  c.onpointermove = (e) => {
    if (controller) return;
    const { i, v } = locate(c, e, first, last);
    if (!drag) {
      const row = displayed.rows[i];
      tip.hidden = false;
      tip.classList.toggle("left", i > (first + last) / 2);
      tip.textContent =
        i +
        1 +
        "판 · " +
        entries[i].title +
        "\n" +
        row.plan.types.map((t) => goals[t]).join(" + ") +
        "\n기획 / 현재 보드\n" +
        [...visible]
          .map(
            (k) =>
              labels[k] +
              "  " +
              fmt(row.values[k]) +
              (editable.includes(k) ? " / " + row.actual[k] : "") +
              (displayed.compare
                ? "  ·  " + opposite() + " " + fmt(displayed.other[i].values[k])
                : ""),
          )
          .join("\n");
      return;
    }
    if (
      !drag.inside ||
      (!drag.started && Math.hypot(e.clientY - drag.y, e.clientX - drag.x) < 4)
    )
      return;
    if (!visible.has(metric)) return;
    const end = brush ? i : drag.i,
      points = [];
    interpolate(points, drag.i, end, drag.v ?? v, v);
    for (let j = Math.min(drag.i, end); j <= Math.max(drag.i, end); j++)
      set(j, metric, points[j]);
    selected = end;
    drag.i = end;
    drag.v = v;
    drag.started = true;
    chart();
    inspect(current()[selected]);
  };
  c.onpointerup = c.onlostpointercapture = () => {
    if (!drag) return;
    const { before } = drag;
    drag = null;
    finish(before);
  };
  c.onpointercancel = () => {
    if (drag) variants[version] = drag.before;
    drag = null;
    render();
  };
  let anchor;
  mini.onpointerdown = (e) => {
    if (controller || e.button !== 0) return;
    anchor = locate(mini, e, 0, entries.length - 1, true).i;
    mini.setPointerCapture(e.pointerId);
  };
  mini.onpointermove = (e) => {
    if (anchor === undefined) return;
    const b = locate(mini, e, 0, entries.length - 1, true).i;
    preview = [Math.min(anchor, b), Math.max(anchor, b)];
    chart();
  };
  mini.onlostpointercapture = () => {
    const a = preview ?? [anchor, anchor];
    preview = undefined;
    anchor = undefined;
    scope(...a);
  };
  mini.ondblclick = () => $("full").click();
  new ResizeObserver(() => chart()).observe(c);
}
function bind() {
  $("summary").textContent =
    themes.length + "개 테마 · " + entries.length + "판";
  $("from").max = $("to").max = entries.length;
  opts($("theme"), [
    [-1, "테마 선택"],
    ...themes.map((t, i) => [
      i,
      t.group + " · " + t.title + " (" + (t.to - t.from + 1) + ")",
    ]),
  ]);
  $("theme").onchange = () => {
    const t = themes[+$("theme").value];
    if (t) scope(t.from, t.to);
    else $("full").click();
  };
  $("full").onclick = () => scope(0, entries.length - 1);
  $("range").onclick = () => scope(number($("from")) - 1, number($("to")) - 1);
  $("prev").onclick = () => choose(selected - 1);
  $("next").onclick = () => choose(selected + 1);
  for (const [k, label] of Object.entries(labels)) {
    const el = document.createElement("label"),
      box = document.createElement("input");
    box.type = "checkbox";
    box.checked = visible.has(k);
    box.id = "show-" + k;
    box.onchange = () => {
      if (box.checked) {
        visible.add(k);
        if (editable.includes(k)) selectMetric(k);
      } else {
        visible.delete(k);
        if (k === metric && editable.some((m) => visible.has(m)))
          selectMetric(editable.find((m) => visible.has(m)));
      }
      if (k === "drop" && box.checked && !current().some((r) => r.drop != null))
        say(
          "이 안에 이탈 기록이 없습니다. 스테이지별 설정에서 CSV를 불러오세요.",
        );
      else if (k === "grade" && box.checked && !current().some((r) => r.report))
        say("구간 검증을 실행하면 등급이 표시됩니다.");
      else say("");
      chart();
    };
    el.append(box, label);
    $("legend").append(el);
  }
  opts(
    $("metric"),
    editable.map((k) => [k, labels[k]]),
  );
  selectMetric(metric);
  $("metric").onchange = () => {
    selectMetric($("metric").value);
    chart();
  };
  for (const id of ["point", "brush"])
    $(id).onclick = () => {
      brush = id === "brush";
      $("brush").classList.toggle("active", brush);
      $("point").classList.toggle("active", !brush);
    };
  $("shape").onchange = () => {
    const wave = $("shape").value === "wave";
    $("cycleLabel").hidden = !wave;
    $("low").parentNode.firstChild.textContent = wave ? "저점" : "시작값";
    $("high").parentNode.firstChild.textContent = wave ? "고점" : "끝값";
  };
  $("shape").onchange();
  const fields = sizeTiers.map(([w, h], j) => {
    const label = document.createElement("label"),
      input = document.createElement("input");
    input.type = "number";
    input.min = 0;
    input.max = 100;
    input.value = sizeWeights[j];
    label.append(w + "×" + h, input);
    $("weightFields").append(label);
    return input;
  });
  $("mix").onclick = () => {
    const before = current().slice();
    const weights = fields.map(number);
    fields.forEach((field, i) => (field.value = weights[i]));
    $("growth").value = number($("growth"));
    if (!weights.some(Boolean))
      return say("크기별 비중을 하나 이상 지정하세요.");
    const slots = [],
      lengths = [];
    for (const t of themes) {
      const prior = slots.length;
      for (let i = Math.max(first, t.from); i <= Math.min(last, t.to); i++) {
        if (!before[i].plan.locked && entries[i].stage.id !== "FIRST-LETTER")
          slots.push(i);
      }
      if (slots.length > prior) lengths.push(slots.length - prior);
    }
    if (!slots.length) return say("튜토리얼과 잠긴 판은 크기를 섞지 않습니다.");
    const sizes = mixSizes(lengths, {
      weights,
      growth: number($("growth")),
      seed: crypto.getRandomValues(new Uint32Array(1))[0],
    });
    slots.forEach((i, j) => set(i, "dims", sizeTiers[sizes[j] - 1]));
    selectMetric("size");
    say("");
    finish(before);
  };
  $("pattern").onclick = () => {
    const before = current().slice(),
      params = {};
    for (const key of ["low", "high", "cycles", "trend", "noise"])
      $(key).value = params[key] = number($(key));
    selectMetric(metric);
    const kind = $("shape").value;
    const values = shape(
      kind === "wave" && last - first < 2 ? "linear" : kind,
      last - first + 1,
      params,
    );
    values.forEach((v, i) => set(first + i, metric, v));
    say(
      metric === "mission" &&
        ids().some((i) => current()[i].plan.types.includes("all"))
        ? "전부 제거 미션은 부담 100으로 고정됩니다. 스테이지별 설정에서 주 미션을 바꿀 수 있습니다."
        : "",
    );
    finish(before);
  };
  $("undo").onclick = () => {
    const before = current(),
      old = history[version].pop();
    variants[version] = old;
    persist(old.flatMap((r, i) => (r !== before[i] ? [i] : [])));
    say("");
    render();
  };
  for (const v of ["A", "B"])
    $(v).onclick = () => {
      version = v;
      $("A").classList.toggle("active", v === "A");
      $("B").classList.toggle("active", v === "B");
      $("compareLabel").textContent = opposite() + "안 겹치기";
      $("otherKey").textContent = "··· " + opposite() + "안";
      $("copy").textContent = opposite() + " → " + version + " 복사";
      say("");
      render();
    };
  $("compare").onchange = () => {
    $("otherKey").hidden = !$("compare").checked;
    chart();
  };
  $("actual").onchange = () => chart();
  $("copy").onclick = () => {
    const before = current().slice();
    for (const i of ids())
      if (!current()[i].plan.locked) {
        const r = variants[opposite()][i];
        current()[i] = { ...r, plan: { ...r.plan, locked: false }, drop: null };
      }
    finish(before);
  };
  $("apply").onclick = () => {
    const before = current().slice();
    for (const i of ids()) {
      const r = current()[i];
      if (!r.plan.locked && dirty(r))
        current()[i] = { ...r, applied: r.plan, error: null };
    }
    say("");
    finish(before);
  };
  $("generate").onclick = () => run(true);
  $("retry").onclick = () => run(true, true);
  $("verify").onclick = () => run(false);
  $("cancel").onclick = () => controller?.abort();
  $("play").onclick = () => {
    const key = "flow-" + crypto.randomUUID();
    const pair = ["A", "B"].map((v) => {
      const r = variants[v][selected],
        e = entries[selected];
      return {
        ...e,
        title: v + "안 · " + e.title,
        grade: r.report?.focus.grade ?? (r.out ? undefined : e.grade),
        stage: source(selected, r).stage,
      };
    });
    try {
      for (const k of Object.keys(localStorage).filter((k) =>
        /^flow-[a-f0-9-]+$/.test(k),
      )) {
        if (
          (JSON.parse(localStorage.getItem(k)).time ?? 0) <
          Date.now() - 86400000
        )
          localStorage.removeItem(k);
      }
      localStorage.setItem(
        key,
        JSON.stringify({ entries: pair, time: Date.now() }),
      );
      window.open("/?trial=" + key + "#1/2", "_blank", "noopener");
    } catch {
      say("비교 보드를 브라우저에 저장하지 못했습니다.");
    }
  };
  $("export").onclick = () => {
    const stages = ids().map((i) => source(i, current()[i]).stage);
    if (stages.length > 500)
      return say(
        "Unity는 한 파일에 최대 500판까지 읽습니다. 구간을 좁혀 내보내세요.",
      );
    if (new Set(stages.map((s) => s.id)).size !== stages.length)
      return say(
        "원본과 사본의 판 ID가 겹칩니다. 한쪽만 포함하도록 구간을 선택하세요.",
      );
    const data = {
      schema_version: 1,
      version,
      from: first + 1,
      to: last + 1,
      stages,
      settings: ids().map((i) => ({
        title: entries[i].title,
        plan: current()[i].built,
        report: current()[i].report,
        drop: current()[i].drop,
        seed: current()[i].out?.seed,
      })),
    };
    const link = document.createElement("a");
    link.download =
      "flow-" + version + "-" + (first + 1) + "-" + (last + 1) + ".json";
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    );
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  $("csv").onclick = () => $("dropFile").click();
  $("dropFile").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const lines = (await file.text()).trim().split(/\r?\n/),
      map = new Map();
    e.target.value = "";
    const bad = () =>
      say(
        "CSV 형식 오류 · 첫 줄 stage,dropoff 다음에 중복 없는 판 번호와 0~100 사이의 이탈률을 입력하세요.",
      );
    if (lines.shift() !== "stage,dropoff" || !lines.length) return bad();
    for (const line of lines) {
      const cells = line.split(",").map((v) => v.trim());
      const [id, value] = cells.map(Number);
      if (
        cells.length !== 2 ||
        cells.includes("") ||
        !Number.isInteger(id) ||
        !entries[id - 1] ||
        !(value >= 0 && value <= 100) ||
        map.has(id)
      )
        return bad();
      map.set(id, value);
    }
    const before = current();
    variants[version] = before.map((r, i) => ({
      ...r,
      drop: map.get(i + 1) ?? null,
    }));
    visible.add("drop");
    $("show-drop").checked = true;
    say("");
    finish(before);
  };
  gestures();
}
async function run(generate, retry = false) {
  const before = current().slice(),
    todo = retry
      ? [selected]
      : ids().filter(
          (i) =>
            !generate || (!current()[i].plan.locked && pending(current()[i])),
        );
  controller = new AbortController();
  say("");
  controls(decorate(current()));
  let failed = 0,
    done = 0,
    firstFailure;
  for (const i of todo) {
    if (controller.signal.aborted) break;
    $("progress").textContent =
      (generate ? "배치 생성" : "모의 검증") +
      "  " +
      (done + 1) +
      " / " +
      todo.length +
      "　·　" +
      (i + 1) +
      "판";
    const r = current()[i],
      { stage } = source(i, r),
      plan = r.applied;
    try {
      if (generate) {
        const b = r.built;
        const mode =
          retry ||
          ["dims", "puzzle", "volume", "useVolume"].some(
            (k) => String(plan[k]) !== String(b[k]),
          )
            ? "board"
            : plan.mission !== b.mission || plan.types.join() !== b.types.join()
              ? "mission"
              : "limit";
        const out = await api(
          "shape",
          {
            stage,
            plan,
            mode,
            seed: Math.floor(Math.random() * 2147483500) + 1,
          },
          controller.signal,
        );
        if (
          mode === "board" &&
          current().some(
            (other, j) => i !== j && similar(source(j, other).stage, out.stage),
          )
        )
          throw Error("목록의 다른 판과 배치가 유사합니다. 다시 생성하세요.");
        out.actual = observed(out.stage, out.structure);
        const built = plan.useVolume
          ? plan
          : { ...plan, volume: out.actual.volume };
        current()[i] = {
          plan: built,
          applied: built,
          built,
          out,
          report: null,
          drop: null,
          error: null,
        };
      } else {
        const report = await api("verify", { stage }, controller.signal);
        current()[i] = { ...r, error: null, report };
      }
    } catch (e) {
      if (controller.signal.aborted) break;
      failed++;
      firstFailure ??= i;
      current()[i] = { ...r, error: e.message };
    }
    done++;
    persist([i]);
    if (selected === i) inspect(current()[i]);
    if (done % 5 === 0) chart();
  }
  const aborted = controller.signal.aborted;
  controller = null;
  if (failed) selected = firstFailure;
  say(
    (aborted ? "중단됨 · " : "") +
      (generate ? "배치 생성" : "검증") +
      " " +
      (done - failed) +
      "판 완료" +
      (failed
        ? " · " +
          failed +
          "판 실패 · " +
          (firstFailure + 1) +
          "판 " +
          current()[firstFailure].error
        : ""),
  );
  finish(before);
}
async function load() {
  for (const id of [
    "A",
    "B",
    "export",
    "undo",
    "apply",
    "generate",
    "verify",
    "copy",
    "compare",
  ])
    $(id).disabled = true;
  let workspace;
  if (location.pathname === "/balance") {
    workspace = await api("studio", { op: "read" });
    entries = workspace.draft.flatMap((t) =>
      t.maps.map((stage, i) => ({
        stage,
        title: t.title,
        group: "제작",
        version: t.id,
        local: i + 1,
        special: t.special,
      })),
    );
  } else entries = await api("catalog");
  original = [];
  for (let start = 0; start < entries.length; start += 24) {
    const stages = entries.slice(start, start + 24).map((e) => e.stage);
    const batch = await api("structures", { stages });
    batch.forEach((structure, j) => {
      const stage = stages[j],
        i = start + j,
        { title, group, version } = entries[i];
      if (structure.error) throw Error(i + 1 + "판 " + structure.error);
      original.push({
        stage,
        structure,
        actual: observed(stage, structure),
        plan: initialPlan(stage, structure),
      });
      const previous = themes.at(-1);
      if (
        previous &&
        title === previous.title &&
        group === previous.group &&
        version === previous.version
      )
        previous.to = i;
      else themes.push({ title, group, version, from: i, to: i });
    });
    $("progress").textContent =
      "구조 분석 " + original.length + " / " + entries.length;
  }
  await restore();
  bind();
  scope(0, entries.length - 1);
  if (workspace) {
    const index = entries.findIndex(
      (e) => e.version === sessionStorage.studioTheme,
    );
    if (index >= 0)
      scope(
        index,
        entries.findLastIndex((e) => e.version === sessionStorage.studioTheme),
      );
    const apply = document.createElement("button");
    apply.textContent = "구간 제작본 반영";
    $("export").before(apply);
    apply.onclick = async () => {
      if (
        controller ||
        !confirm(version + "안의 현재 보드를 제작본에 반영할까요?")
      )
        return;
      try {
        await api("studio", {
          op: "edit",
          revision: workspace.revision,
          maps: ids().map((i) => ({
            ...source(i, current()[i]).stage,
            id: entries[i].stage.id,
          })),
        });
        location.href = "/studio";
      } catch (e) {
        say(e.message);
      }
    };
  }
  say("");
}
load().catch((e) => {
  say(e.message);
  console.error(e);
});
