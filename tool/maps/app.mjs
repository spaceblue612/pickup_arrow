import { draw } from "./board.mjs";
import { drawEdit } from "./draw-edit.mjs";
let workspace;
document.querySelector(".studio-menu")?.addEventListener("click", (event) => {
  if (
    event.target.closest("a") &&
    [...drafts.values()].some((b) => b.changed) &&
    !confirm("저장하지 않은 판 수정이 사라집니다. 이동할까요?")
  )
    event.preventDefault();
});
import { goals, modules } from "./goals.mjs";
const $ = (id) => document.getElementById(id);
const make = (tag, text, style) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (style) node.className = style;
  return node;
};
const button = (name, action, style) => {
  const b = make("button", name, style);
  b.onclick = action;
  return b;
};
function options(node, pairs, value) {
  node.replaceChildren(...pairs.map(([v, t]) => new Option(t, v)));
  if (value !== undefined) node.value = value;
}
let entries = [],
  view = "all",
  left,
  right,
  editing,
  saving,
  lastScroll = 0,
  timer;
const drafts = new Map();
function notice(text) {
  clearTimeout(timer);
  $("note").textContent = text;
  $("note").hidden = false;
  timer = setTimeout(() => ($("note").hidden = true), 4200);
}
async function request(name, body) {
  const response = await fetch(
    "/" + name,
    body
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const data = await response.json();
  if (!response.ok || data.error) throw Error(data.error || "요청 실패");
  return data;
}
function label(i) {
  const entry = entries[i];
  return (
    String(i + 1).padStart(2, "0") +
    "　" +
    entry.title +
    (entry.local ? " · " + entry.local + "판" : "") +
    (entry.version ? " · " + new Date(+entry.version).toLocaleString() : "")
  );
}
function missionText(stage, state) {
  return stage.mission.goals
    .map(
      (g, i) =>
        goals[g.type] +
        (state
          ? " " + state.scores[i] + "/" + g.need
          : g.need > 1
            ? " " + g.need
            : ""),
    )
    .join(" + ");
}
function gallery() {
  const filter = $("search").value.trim().toLowerCase(),
    source = $("source").value,
    goal = $("goal").value;
  const cards = [];
  entries.forEach((entry, i) => {
    const { stage, group, grade } = entry;
    if (
      (source && group !== source) ||
      (goal && !stage.mission.goals.some((g) => g.type === goal)) ||
      (filter &&
        !(/^\d+$/.test(filter)
          ? Number(filter) === i + 1
          : (label(i) + " " + stage.id).toLowerCase().includes(filter)))
    )
      return;
    const card = make("article", undefined, "tile");
    const open = button("", () => show("one", i), "open");
    open.title = label(i);
    open.append(
      make("b", String(i + 1).padStart(2, "0")),
      make("span", group + (grade ? " · 난이도 " + grade : ""), "tag"),
      draw(stage),
      make(
        "div",
        entry.title + (entry.local ? " · " + entry.local + "판" : ""),
        "name",
      ),
      make("div", stage.grid_size.join("×") + "　" + missionText(stage), "sub"),
    );
    const pin = button(
      "비교",
      () => show("two", i, i === 0 ? 1 : i - 1),
      "pin",
    );
    pin.title = "이전 판과 비교";
    card.append(open, pin);
    cards.push(card);
  });
  $("count").textContent =
    cards.length === entries.length
      ? entries.length + "판"
      : cards.length + " / " + entries.length + "판";
  $("grid").replaceChildren(
    ...(cards.length ? cards : [make("p", "일치하는 판이 없습니다.")]),
  );
}
function session(i, original = false) {
  if (!original && drafts.has(i)) return drafts.get(i);
  const board = {
    i,
    stage: entries[i].stage,
    taps: [],
    state: null,
    last: 0,
    changed: false,
    original,
  };
  if (!original) drafts.set(i, board);
  return board;
}
function show(next, i = right?.i ?? 0, pinned) {
  if (!entries.length) return;
  if (view === "all" && next !== "all") lastScroll = scrollY;
  view = next;
  $("work").hidden = next === "all";
  $("gallery").hidden = next !== "all";
  for (const mode of ["one", "two", "all"])
    $(mode).classList.toggle("active", mode === next);
  if (next === "all") {
    history.replaceState(null, "", location.pathname + location.search);
    gallery();
    window.scrollTo(0, lastScroll);
    return;
  }
  if (next === "two") {
    const j = pinned ?? (i ? i - 1 : Math.min(1, entries.length - 1));
    left = session(j, true);
  }
  right = session(i);
  render();
  window.scrollTo(0, 0);
}
async function play(board, taps) {
  if (board.busy) return;
  board.busy = true;
  try {
    const state = await request("play", {
      stage: board.stage,
      special: entries[board.i].special,
      taps,
    });
    board.taps = taps;
    board.state = state;
    board.last = performance.now();
    board.error = "";
  } catch (e) {
    board.error = e.message;
    notice(e.message);
  } finally {
    board.busy = false;
    render();
  }
}
function tap(board, id) {
  if (board.busy || !board.state || board.state.done || board.state.pending)
    return;
  const seconds =
    $("combo").checked && board.taps.length
      ? Math.min(10, (performance.now() - board.last) / 1000)
      : 3;
  play(board, [...board.taps, { id, seconds }]);
}
function panel(board, pinned) {
  const { i, stage, state, changed } = board,
    entry = entries[i];
  const card = make("article", undefined, "panel");
  const head = make("div", undefined, "line");
  const select = make("select");
  select.ariaLabel = pinned ? "기준 판" : "시험 판";
  options(
    select,
    entries.map((_, j) => [j, label(j)]),
    i,
  );
  function move(n) {
    if (pinned) left = session(n, true);
    else right = session(n);
    render();
  }
  select.onchange = () => move(+select.value);
  const prev = button("‹", () => move(i - 1), "arrow"),
    next = button("›", () => move(i + 1), "arrow");
  prev.disabled = !i;
  next.disabled = i === entries.length - 1;
  head.append(
    make("span", pinned ? "기준" : changed ? "수정 중" : "시험", "badge"),
    prev,
    select,
    next,
  );
  const info = make("div", undefined, "info");
  info.append(
    make("b", missionText(stage, state)),
    make(
      "small",
      stage.grid_size.join("×") +
        "　화살 " +
        stage.arrows.length +
        "개" +
        (state ? "　깊이 " + state.depth : "") +
        (entry.grade && !changed ? "　난이도 " + entry.grade : ""),
    ),
  );
  const map = make("div", undefined, "board");
  map.append(draw(stage, state, (id) => tap(board, id)));
  const status = make("div", undefined, "info");
  if (state) {
    const msg = state.done
      ? "완료"
      : state.pending
        ? "실패"
        : state.outcome === "locked"
          ? "열쇠가 필요합니다"
          : state.outcome === "blocked"
            ? "막힌 화살"
            : "";
    status.append(
      make("span", "하트 " + state.hearts + " / 3"),
      make("span", "제거 " + state.removed.length + "개"),
      make("span", "열림 " + state.open.length + "개"),
    );
    if (state.moves >= 0)
      status.append(make("span", "남은 횟수 " + state.moves));
    status.append(make("b", msg));
  } else status.textContent = board.error || "불러오는 중…";
  const controls = make("div", undefined, "line controls");
  const undo = button("한 수 취소", () => play(board, board.taps.slice(0, -1)));
  undo.disabled = !board.taps.length;
  controls.append(
    undo,
    button("다시 시작", () => play(board, [])),
    button("검증", () => verify(board)),
  );
  if (!pinned) {
    if (workspace)
      controls.append(
        button("직접 그리기", () =>
          drawEdit(board.stage, async (stage) => {
            const state = await request("play", {
              stage,
              special: entries[i].special,
            });
            Object.assign(board, {
              stage,
              state,
              taps: [],
              result: "",
              error: "",
              changed: true,
            });
            drafts.set(i, board);
            render();
          }),
        ),
      );
    controls.append(
      button("조건 편집", () => edit(board), "accent"),
      button(workspace ? "제작본 반영" : "사본 저장", async () => {
        if (!workspace) return save(board);
        try {
          await request("studio", {
            op: "edit",
            revision: workspace.revision,
            maps: [{ ...board.stage, id: entries[i].stage.id }],
          });
          location.href = "/studio";
        } catch (e) {
          notice(e.message);
        }
      }),
    );
    if (changed)
      controls.append(
        button("원본 복원", () => {
          drafts.delete(i);
          right = session(i);
          render();
        }),
      );
  }
  for (const b of controls.children) if (board.busy) b.disabled = true;
  card.append(head, info, status, map, controls);
  if (board.result) card.append(make("div", board.result, "result"));
  if (!state && !board.busy && !board.error) play(board, []);
  return card;
}
function render() {
  if (view === "all") return;
  $("boards").classList.toggle("split", view === "two");
  $("boards").replaceChildren(
    ...(view === "two" ? [panel(left, true)] : []),
    panel(right, false),
  );
  $("prevCompare").disabled = right.i === 0;
  if (document.activeElement !== $("number")) $("number").value = right.i + 1;
  const hash =
    view === "two"
      ? "#" + (left.i + 1) + "/" + (right.i + 1)
      : "#" + (right.i + 1);
  if (location.hash !== hash) history.replaceState(null, "", hash);
}
async function verify(board) {
  if (board.busy) return;
  board.busy = true;
  board.result = "자동 플레이 검증 중…";
  render();
  try {
    const result = await request("verify", { stage: board.stage });
    board.result =
      "일반 판 조건 · 방식별 48회 모의 검증\n" +
      Object.entries({
        original: "전체",
        free: "자유",
        focus: "목표 우선",
        fast: "순풍·콤보",
      })
        .map(([key, name]) => {
          const m = result[key];
          return (
            name +
            "　" +
            (m.success
              ? m.taps +
                "수 · " +
                m.seconds +
                "초 · 성공 " +
                m.success +
                "% · 난이도 " +
                m.grade
              : "성공 없음")
          );
        })
        .join("\n");
  } catch (e) {
    board.result = e.message;
  } finally {
    board.busy = false;
    render();
  }
}
function fields() {
  const main = $("primary").value;
  $("second").disabled = main === "all";
  if (main === "all") $("second").value = "";
  const types = [main, $("second").value];
  for (const [i, id] of ["amount", "amount2"].entries()) {
    $(id).disabled = modules.get(types[i])?.rule !== "collect";
    if ($(id).disabled) $(id).value = 1;
  }
  $("row").disabled = !types.includes("picture") && !types.includes("exit");
  $("col").disabled = !types.includes("picture");
}
function edit(board) {
  editing = board;
  const {
    mission: m,
    grid_size: [w, h],
  } = board.stage;
  for (const [k, v] of Object.entries({
    primary: m.goals[0].type,
    amount: m.goals[0].need,
    second: m.goals[1]?.type ?? "",
    amount2: m.goals[1]?.need ?? 1,
    limit: m.limit,
    width: w,
    height: h,
    target: board.target ?? entries[board.i].grade ?? 3,
    row: m.row || Math.ceil(h / 2),
    col: m.col || Math.ceil(w / 2),
  }))
    $(k).value = v;
  fields();
  $("problem").textContent = "";
  $("editor").showModal();
}
$("conditions").onsubmit = async (e) => {
  e.preventDefault();
  const generate = e.submitter === $("generate"),
    board = editing;
  const stage = structuredClone(board.stage),
    m = stage.mission;
  m.goals = [{ type: $("primary").value, need: +$("amount").value }];
  if ($("second").value)
    m.goals.push({ type: $("second").value, need: +$("amount2").value });
  for (const k of ["limit", "row", "col"]) m[k] = +$(k).value;
  const target = +$("target").value;
  $("problem").textContent = generate ? "새 배치 생성 중…" : "적용 중…";
  $("generate").disabled = $("apply").disabled = true;
  try {
    const result = await request("edit", {
      generate,
      stage,
      width: +$("width").value,
      height: +$("height").value,
      target,
      special: entries[board.i].special,
    });
    if (!$("editor").open || editing !== board) return;
    Object.assign(board, result, {
      target,
      changed: true,
      taps: [],
      result: "",
      error: "",
    });
    $("editor").close();
    render();
    notice("수정본에 적용했습니다. 게임 원본은 유지됩니다.");
  } catch (e) {
    $("problem").textContent = e.message;
  } finally {
    $("generate").disabled = $("apply").disabled = false;
  }
};
function save(board) {
  saving = board;
  $("copyName").value = entries[board.i].title + " 사본";
  $("saver").showModal();
}
$("saveForm").onsubmit = async (e) => {
  e.preventDefault();
  const entry = entries[saving.i];
  try {
    const next = await request("save", {
      title: $("copyName").value,
      stage: saving.stage,
      special: entry.special,
    });
    entries.push(next);
    $("number").max = entries.length;
    $("saver").close();
    notice("내 사본에 저장했습니다.");
    render();
  } catch (e) {
    $("saver").close();
    notice(e.message);
  }
};
async function load() {
  try {
    if (location.pathname === "/draft") {
      workspace = await request("studio", { op: "read" });
      entries = workspace.draft.flatMap((t) =>
        t.maps.map((stage, i) => ({
          stage,
          title: t.title,
          group: "제작",
          local: i + 1,
          special: t.special,
        })),
      );
    } else entries = await request("catalog");
    const flowId = new URLSearchParams(location.search).get("trial");
    if (flowId && /^flow-[a-f0-9-]+$/.test(flowId)) {
      const pair = JSON.parse(localStorage.getItem(flowId));
      if (!pair)
        throw Error("비교 세션이 만료됐습니다. 흐름 관리에서 다시 열어주세요.");
      entries = pair.entries;
    }
    $("number").max = entries.length;
    fromHash();
  } catch (e) {
    notice(e.message);
  }
}
function fromHash() {
  const ids = location.hash
    .slice(1)
    .split("/")
    .map((v) => Number(v) - 1);
  if (ids.length > 2 || ids.some((i) => !Number.isInteger(i) || !entries[i]))
    return show("all");
  if (ids.length === 2) show("two", ids[1], ids[0]);
  else show("one", ids[0]);
}
window.addEventListener("hashchange", fromHash);
$("refresh").onclick = () => {
  if (
    ![...drafts.values()].some((b) => b.changed) ||
    confirm("저장하지 않은 수정과 시험을 초기화할까요?")
  )
    location.reload();
};
$("jump").onsubmit = (e) => {
  e.preventDefault();
  const i = +$("number").value - 1;
  if (view === "two") {
    right = session(i);
    render();
  } else show("one", i);
};
for (const id of ["one", "two", "all"]) $(id).onclick = () => show(id);
$("back").onclick = () => show("all");
$("prevCompare").onclick = () => show("two", right.i, right.i - 1);
$("same").onclick = () => show("two", right.i, right.i);
$("hint").onchange = render;
$("saveCancel").onclick = () => $("saver").close();
$("close").onclick = () => $("editor").close();
for (const id of ["source", "goal", "search"]) $(id).oninput = gallery;
for (const id of ["primary", "second"]) $(id).onchange = fields;
options(
  $("source"),
  [
    ["", "모든 출처"],
    ...["일반", "특별", "제작실", "내 사본"].map((v) => [v, v]),
  ],
  "",
);
options($("goal"), [["", "모든 미션"], ...Object.entries(goals)], "");
options($("primary"), Object.entries(goals), "all");
options(
  $("second"),
  [["", "없음"], ...Object.entries(goals).filter(([k]) => k !== "all")],
  "",
);
options(
  $("target"),
  [1, 2, 3, 4, 5].map((v) => [v, v]),
  3,
);
await load();
