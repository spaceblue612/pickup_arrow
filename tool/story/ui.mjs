import { plan, example, intents, goals, beats, validate } from "./plan.mjs";
import { layoutStats } from "./layout.mjs";
const $ = (id) => document.getElementById(id),
  call = window.studio.call;
let themes = [structuredClone(example)],
  current = 0,
  rows = [],
  sections = [],
  selected = 0,
  mode = "plan",
  busy = false;
const theme = () => themes[current];
const notice = (s) => ($("status").textContent = s);
window.studio.onProgress(notice);
function el(tag, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function options(node, items, value) {
  node.replaceChildren(...items.map(([id, name]) => new Option(name, id)));
  node.value = value;
}
const choose = (items, value, change) => {
  const node = el("select");
  options(node, items, value);
  node.onchange = () => change(node.value);
  return node;
};
async function refresh() {
  const info = await call("info");
  $("model").textContent = info.model;
  $("published").textContent =
    "수록 " +
    info.published.length +
    "편 · " +
    info.published.reduce((n, t) => n + t.count, 0) +
    "판";
  options(
    $("archives"),
    info.archives.map((s) => [
      s,
      new Date(Number(s.split("-")[0])).toLocaleString() +
        " " +
        (s.includes("-draft.")
          ? "기획"
          : s.includes("-layout-")
            ? "배치"
            : "검증") +
        " " +
        s.replace(/^\d+-(?:draft|layout|report)-?/, "").replace(/\.json$/, ""),
    ]),
    info.archives[0],
  );
}
function lock(value) {
  busy = value;
  document.querySelectorAll("button,select,input,textarea").forEach((n) => {
    if (n.id !== "cancel") n.disabled = value;
  });
  $("cancel").hidden = !value;
}
async function job(label, action) {
  if (busy) return;
  lock(true);
  notice(label);
  try {
    await action();
    await refresh();
  } catch (e) {
    notice(e.message);
    console.error(e);
  } finally {
    lock(false);
  }
}
function showDraft() {
  mode = "plan";
  sections = [];
  selected = 0;
  $("themes").options[current].textContent = theme().title;
  try {
    rows = plan(theme()).map((row) => ({ row }));
    $("total").textContent =
      themes.length +
      "편 · 총 " +
      themes.reduce((n, t) => n + validate(t), 0) +
      "판";
  } catch (e) {
    rows = [];
    $("total").textContent = e.message;
  }
  render();
}
function edit() {
  const t = theme();
  options(
    $("themes"),
    themes.map((v, i) => [i, v.title]),
    current,
  );
  for (const key of ["title", "body"]) {
    $(key).value = t[key];
    $(key).oninput = () => {
      t[key] = $(key).value;
      showDraft();
    };
  }
  $("scenes").replaceChildren(
    ...t.scenes.map((s, i) => {
      const block = el("div"),
        input = el("input"),
        line = el("div");
      block.className = "scene";
      line.className = "line";
      input.maxLength = 24;
      input.value = s.text;
      input.placeholder = "행동과 사연을 입력하세요";
      input.oninput = () => {
        s.text = input.value;
        showDraft();
      };
      for (const [key, items] of Object.entries({
        beat: beats.map((v) => [v, v]),
        intent: Object.keys(intents).map((v) => [v, v]),
        primary: Object.entries(goals),
      })) {
        line.append(
          choose(items, s[key], (v) => {
            s[key] = v;
            if (key === "intent") {
              s.primary = intents[v][0];
              edit();
            } else showDraft();
          }),
        );
      }
      const num = el("input");
      num.type = "number";
      num.min = 1;
      num.max = 500;
      num.value = s.count;
      num.title = "장면의 판 수";
      num.oninput = () => {
        s.count = Number(num.value);
        showDraft();
      };
      const del = el("button", "×");
      del.title = "장면 삭제";
      del.onclick = () => {
        t.scenes.splice(i, 1);
        edit();
      };
      line.append(num, "판", del);
      block.append(input, line);
      return block;
    }),
  );
  showDraft();
}
function wave() {
  const canvas = $("wave"),
    w = canvas.clientWidth;
  canvas.width = w * 2;
  canvas.height = 310;
  const c = canvas.getContext("2d");
  c.scale(2, 2);
  const x = (i) =>
      32 + (w - 54) * (rows.length <= 1 ? 0.5 : i / (rows.length - 1)),
    y = (n) => 145 - n * 26;
  for (let n = 1; n <= 5; n++) {
    c.fillStyle = "#55716b";
    c.fillText(n, 6, y(n) + 4);
    c.fillStyle = "#e6eee7";
    c.fillRect(24, y(n), w - 30, 1);
  }
  c.fillStyle = "#edb55a";
  c.fillRect(x(selected) - 1, 7, 2, 122);
  function trace(get, color, dash) {
    c.beginPath();
    c.strokeStyle = color;
    c.lineWidth = 2.5;
    c.setLineDash(dash);
    rows.forEach((r, i) => {
      const grade = get(r);
      if (grade) c.lineTo(x(i), y(grade));
    });
    c.stroke();
    rows.forEach((r, i) => {
      const grade = get(r);
      if (!grade) return;
      c.fillStyle = color;
      c.beginPath();
      c.arc(x(i), y(grade), 3, 0, Math.PI * 2);
      c.fill();
    });
  }
  trace((r) => r.row.target, "#91a1a0", [5, 4]);
  trace((r) => r.metrics?.focus?.grade, "#08705d", []);
  rows.forEach((r, i) => {
    if (i % Math.ceil(rows.length / 22) === 0) c.fillText(i + 1, x(i) - 3, 144);
  });
}
function drawMap(stage) {
  const cv = el("canvas");
  cv.width = 1240;
  cv.height = 1464;
  const c = cv.getContext("2d"),
    [w, h] = stage.grid_size,
    cell = Math.min(290 / w, 346 / h);
  c.scale(4, 4);
  c.translate((310 - w * cell) / 2 - cell / 2, (366 - h * cell) / 2 - cell / 2);
  c.scale(cell, cell);
  const m = stage.mission;
  if (m.goals.some((g) => g.type === "picture")) {
    c.fillStyle = "#e6d5a6";
    c.fillRect(m.col - 1.5, m.row - 1.5, 3, 3);
  }
  for (const a of stage.arrows) {
    const tag = m.tags.find((t) => t.id === a.id);
    c.strokeStyle = tag.kind ? "#9659ad" : tag.red ? "#cc5845" : "#266996";
    c.lineWidth = 0.18;
    c.lineCap = "round";
    c.lineJoin = "round";
    c.beginPath();
    for (const [x, y] of a.cells) c.lineTo(x, y);
    c.stroke();
    c.save();
    c.translate(...a.head_cell);
    c.rotate(
      (["RIGHT", "DOWN", "LEFT", "UP"].indexOf(a.direction) * Math.PI) / 2,
    );
    c.beginPath();
    c.moveTo(-0.12, -0.26);
    c.lineTo(0.2, 0);
    c.lineTo(-0.12, 0.26);
    c.stroke();
    c.restore();
  }
  return cv;
}
function tableRow(values, tag = "td") {
  const tr = el("tr");
  tr.append(...values.map((v) => el(tag, v)));
  return tr;
}
function detail() {
  const area = $("detail");
  area.replaceChildren();
  if (!rows.length) return;
  const { stage, row, metrics: m, flags } = rows[selected],
    box = el("div");
  if (stage) {
    const preview = drawMap(stage);
    preview.title = "배치 확대";
    preview.onclick = () => {
      $("zoom").querySelector("canvas")?.remove();
      const big = drawMap(stage);
      big.onclick = () => $("zoom").close();
      $("zoom").append(big);
      $("zoom").showModal();
    };
    area.append(preview);
  }
  box.append(el("b", selected + 1 + "판　" + (row.text || stage.id)));
  if (stage)
    box.append(
      el(
        "p",
        stage.mission.goals
          .map((g) => goals[g.type] + " × " + g.need)
          .join("  ·  ") +
          "　" +
          stage.arrows.length +
          "개" +
          (stage.mission.limit ? "　제한 " + stage.mission.limit + "회" : ""),
      ),
    );
  else
    box.append(
      el(
        "p",
        row.beat +
          " · " +
          row.intent +
          "　채움 100%　방향 균일도 " +
          row.recipe.config.uniformity +
          "%",
      ),
    );
  if (stage) {
    const info = layoutStats(stage),
      struct = m ?? rows[selected].structure;
    box.append(
      el(
        "p",
        "빈칸 " +
          info.empty +
          " · 복제 " +
          info.copies +
          " · 처음 열림 " +
          (struct?.open ?? "—") +
          " · 막힘 깊이 " +
          (struct?.depth ?? "—"),
      ),
    );
  }
  if (m && !m.error) {
    const table = el("table");
    table.append(
      tableRow(
        ["방식", "직접 제거", "예상 시간", "탐색 부담", "성공", "등급"],
        "th",
      ),
    );
    for (const [key, name] of Object.entries({
      original: "전체 제거",
      free: "자유 제거",
      focus: "목표 우선",
      fast: "순풍 + 콤보",
    })) {
      const v = m[key];
      table.append(
        tableRow([
          name,
          v.success ? v.taps + "개" : "—",
          v.success ? v.seconds + "초" : "—",
          v.success ? v.pressure.toFixed(2) : "—",
          v.success + "%",
          v.grade,
        ]),
      );
    }
    box.append(table);
  }
  if (flags?.length) {
    const msg = el("p", flags.join(" · "));
    msg.className = "flag";
    box.append(msg);
  }
  area.append(box);
}
function render() {
  $("sections").hidden = mode !== "current";
  $("reset").hidden = mode === "plan";
  $("generate").hidden = mode === "current";
  $("batch").hidden = mode === "current" || themes.length < 2;
  $("publish").hidden = mode !== "verified";
  $("verify").hidden = mode === "current" || mode === "plan";
  $("replace").hidden = $("verify").hidden;
  $("generate").textContent = mode === "plan" ? "배치 생성" : "다시 생성";
  $("heading").textContent =
    mode === "plan"
      ? "02　난이도 기획"
      : mode === "layout"
        ? "03　배치 초안"
        : "04　검증 결과";
  $("summary").textContent =
    rows.length +
    "판" +
    (mode === "plan"
      ? " · 장면별 판 수를 수정하면 다시 계산합니다."
      : mode === "layout"
        ? " · 미검증 · 지도를 누르면 확대됩니다."
        : " · 검토 " + rows.filter((r) => r.flags?.length).length + "판");
  const reduction = (a, b) => Math.round((1 - b / a) * 100) + "%";
  $("stages").replaceChildren(
    ...rows.map(({ row, stage, metrics: m, flags }, i) => {
      const cfg = row.recipe?.config,
        dim = stage?.grid_size ?? [cfg.width, cfg.height];
      const tr = tableRow([
        i + 1,
        dim.join("×"),
        row.types.map((t) => goals[t]).join(" + "),
        row.target || "—",
        m?.focus ? m.original.grade + " → " + m.focus.grade : "—",
        m?.focus?.success ? reduction(m.original.taps, m.focus.taps) : "—",
        m?.focus?.success
          ? reduction(m.original.seconds, m.focus.seconds)
          : "—",
        flags?.length || "",
      ]);
      if (flags?.length) {
        tr.lastChild.className = "flag";
        tr.title = flags.join(" · ");
      }
      tr.classList.toggle("active", i === selected);
      tr.onclick = () => {
        selected = i;
        $("stages").querySelector(".active")?.classList.remove("active");
        tr.classList.add("active");
        detail();
        wave();
      };
      return tr;
    }),
  );
  wave();
  detail();
}
function report(data, next) {
  mode = next;
  selected = 0;
  rows = data.results.map((r, i) => ({ ...r, flags: data.flags?.[i] }));
  render();
}
$("themes").onchange = () => {
  current = Number($("themes").value);
  edit();
};
$("remove").onclick = () => {
  if (themes.length < 2) {
    notice("새 사연을 먼저 추가하세요.");
    return;
  }
  themes.splice(current, 1);
  current = Math.min(current, themes.length - 1);
  edit();
};
$("scene").onclick = () => {
  theme().scenes.push({
    beat: "전개",
    text: "",
    intent: "수집",
    primary: "ink",
    count: 1,
  });
  edit();
};
$("add").onclick = () => {
  current = themes.length;
  themes.push({ title: "새 편지", body: "", scenes: [] });
  edit();
  $("scene").click();
};
$("draft").onclick = () =>
  job("사연 작성 중…", async () => {
    const added = await call("draft", { brief: $("brief").value, themes });
    current = themes.length;
    themes.push(...added);
    edit();
    notice(added.length + "편을 추가했습니다.");
  });
$("save").onclick = () =>
  job("저장 중", async () =>
    notice("기획 저장 완료 · " + (await call("save", { themes }))),
  );
$("load").onclick = () =>
  job("불러오는 중", async () => {
    const data = await call("load", $("archives").value);
    themes = data.themes;
    current = 0;
    edit();
    if (data.results) report(data, data.flags ? "saved" : "layout");
    notice("저장본을 열었습니다.");
  });
$("generate").onclick = () =>
  job("생성 준비 중", async () => {
    showDraft();
    validate(theme());
    const data = await call("generate", {
      theme: theme(),
      seed: Math.floor(Math.random() * 1e9),
    });
    report(data, "layout");
    notice("배치 초안 저장 완료 · 배치를 확인한 뒤 플레이 검증을 실행하세요.");
  });
$("close").onclick = () => $("zoom").close();
$("replace").onclick = () =>
  job("선택한 판을 다시 생성하는 중…", async () => {
    const index = selected;
    const data = await call("replace", index);
    report(data, "layout");
    $("stages").children[index].click();
    notice(index + 1 + "판만 새로 배치했습니다. 이전 저장본은 유지됩니다.");
  });
$("verify").onclick = () =>
  job("선택한 배치를 변경하지 않고 검증 중…", async () => {
    const data = await call("verify");
    report(data, data.blocked ? "saved" : "verified");
    notice(data.blocked || "플레이 검증 완료 · " + data.name);
  });
$("batch").onclick = () =>
  job("전체 기획을 저장하는 중", async () => {
    await call("save", { themes });
    showDraft();
    const done = await call("batch", { themes });
    notice(
      done + "편 생성 완료 · 상단 저장본에서 편지별 배치를 열고 검증하세요.",
    );
  });
$("publish").onclick = () =>
  job("검증본 확인 중", async () => {
    const file = await call("publish");
    if (file) $("publish").hidden = true;
    notice(file || "추가를 취소했습니다.");
  });
$("sections").onchange = () =>
  report(sections[Number($("sections").value)], "current");
$("current").onclick = () =>
  job("수록판 검사 준비 중", async () => {
    sections = await call("current");
    options(
      $("sections"),
      sections.map((v, i) => [i, v.title]),
      0,
    );
    $("sections").onchange();
    notice("검사 완료 · 편지별로 결과를 확인하세요.");
  });
$("reset").onclick = showDraft;
$("cancel").onclick = () => call("cancel");
window.addEventListener("resize", wave);
edit();
const ready = refresh().catch((e) => notice(e.message));
window.smoke = async () => {
  await ready;
  await $("draft").onclick();
  if (themes.length !== 2) throw Error("auto draft");
  $("remove").click();
  await $("current").onclick();
  if (!sections.length || !rows[0].metrics.focus) throw Error("current");
  $("reset").click();
  const input = $("scenes").querySelector("input[type=number]");
  input.value = 3;
  input.oninput();
  if (rows.length !== 9) throw Error("resize");
  input.value = 1;
  input.oninput();
  await $("save").onclick();
  await $("load").onclick();
  await $("generate").onclick();
  if (rows.some((r) => !r.stage || r.metrics) || !$("publish").hidden)
    throw Error("unverified");
  await $("load").onclick();
  if (rows.some((r) => r.metrics)) throw Error("automatic verification");
  const before = rows.map((r) => JSON.stringify(r.stage));
  $("stages").children[2].click();
  await $("replace").onclick();
  if (
    rows.some((r, i) => (before[i] === JSON.stringify(r.stage)) === (i === 2))
  )
    throw Error("single replacement");
  const draft = JSON.stringify(rows.map((r) => r.stage));
  $("detail").querySelector("canvas").click();
  $("close").click();
  await $("verify").onclick();
  if (draft !== JSON.stringify(rows.map((r) => r.stage)))
    throw Error("changed board");
  if (rows.length !== 7 || !rows[0].metrics?.focus || $("publish").hidden)
    throw Error($("status").textContent);
};
