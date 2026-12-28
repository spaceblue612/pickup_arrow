const $ = (id) => document.getElementById(id);
const node = (tag, text) => {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
};
const opts = (id, rows) =>
  $(id).replaceChildren(
    ...rows.map(([value, label]) => new Option(label, value)),
  );
const msg = (s) => ($("notice").textContent = s);
let state,
  theme,
  library = [],
  legacy = [],
  busy = false;
const picked = () => document.querySelector("input[name=board]:checked")?.value;
const version = () => state.versions.find((x) => x.id === $("versions").value);
async function post(q, route = "studio") {
  const res = await fetch("/" + route, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ revision: state?.revision, ...q }),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  return data;
}
function tab(id) {
  sessionStorage.studioTab = id;
  for (const [btn, part] of Object.entries({
    work: "editing",
    dev: "testing",
    live: "releases",
  })) {
    $(part).hidden = id !== btn;
    $(btn).classList.toggle("active", id === btn);
  }
}
let unsaved = false;
for (const id of ["title", "body", "events", "specialStory", "kind"])
  $(id).addEventListener("input", () => {
    unsaved = true;
  });
window.addEventListener("beforeunload", (event) => {
  if (unsaved) {
    event.preventDefault();
    event.returnValue = true;
  }
});
function canLeave() {
  if (unsaved) msg("이야기 변경을 먼저 저장하거나 취소하세요.");
  return !busy && !unsaved;
}
for (const id of ["work", "dev", "live"])
  $(id).onclick = () => canLeave() && tab(id);
function addEvent(e = {}) {
  const row = node("div", "");
  row.className = "row";
  const when = node("select", ""),
    stage = node("select", ""),
    txt = node("input", ""),
    del = node("button", "삭제");
  for (const [key, name] of Object.entries({
    enter: "테마 진입",
    before: "판 시작 전",
    after: "판 완료 후",
    finish: "테마 완료",
  }))
    when.add(new Option(name, key));
  theme.maps.forEach((m, i) => stage.add(new Option(i + 1 + "판", m.id)));
  when.value = e.when ?? "enter";
  if (e.stage) stage.value = e.stage;
  when.onchange = () =>
    (stage.hidden = ["enter", "finish"].includes(when.value));
  when.onchange();
  txt.placeholder = "공개 문구";
  txt.value = e.text ?? "";
  del.onclick = () => {
    row.remove();
    unsaved = true;
  };
  row.append(when, stage, txt, del);
  $("events").append(row);
}
function choose(t) {
  theme = t;
  unsaved = false;
  for (const box of $("checks").querySelectorAll("input"))
    box.checked = box.value === t?.id;
  if (t?.maps.length && state.service.some((x) => x.id === t.id))
    $("single").value = t.maps[0].id;
  sessionStorage.studioTheme = t?.id ?? "";
  $("heading").textContent = t
    ? t.title + " · " + t.maps.length + "판"
    : "새 테마";
  $("kind").disabled = !!t;
  $("kind").selectedIndex = t?.special ? 1 : 0;
  $("title").value = t?.title ?? "";
  $("body").value = t?.body ?? "";
  $("events").replaceChildren();
  $("maps").replaceChildren();
  $("event").hidden = $("boards").hidden = !t;
  $("specialStory").hidden = !t?.special;
  for (const field of ["clue", "request", "end", "gift"])
    $(field).value = t?.story?.[field] ?? "";
  for (const b of $("list").children)
    b.classList.toggle("active", b.dataset.id === t?.id);
  if (!t) return;
  t.events.forEach(addEvent);
  const offset = state.draft
    .slice(0, state.draft.indexOf(t))
    .reduce((n, x) => n + x.maps.length, 0);
  t.maps.forEach((m, i) => {
    const label = node("label", ""),
      radio = node("input", ""),
      a = node("a", "편집 · 플레이");
    radio.type = "radio";
    radio.name = "board";
    radio.value = m.id;
    radio.checked = !i;
    a.href = "/draft#" + (offset + i + 1);
    label.append(
      radio,
      " " +
        (i + 1) +
        "판　" +
        m.grid_size.join(" × ") +
        "　화살 " +
        m.arrows.length +
        "개",
      a,
    );
    $("maps").append(label);
  });
  const fixed = state.service.some((x) => x.id === t.id);
  $("copy").disabled = $("generate").disabled = fixed;
  $("replace").disabled = !t.maps.length;
  if (fixed) $("generate").title = "수록된 테마의 판 수는 고정됩니다.";
}
function search() {
  const filter = $("search").value.toLowerCase();
  opts(
    "library",
    library
      .map((x, i) => [i, x.name + " · " + x.map.id])
      .filter(([, name]) => name.toLowerCase().includes(filter)),
  );
  $("library").onchange();
}
const item = () => library[$("library").value];
$("library").onchange = () => {
  const x = item();
  $("usage").textContent = x
    ? "사용 이력　" +
      (state.uses
        .filter((u) => u.from === (x.ref ?? x.map.id))
        .map((u) => state.draft.find((t) => t.id === u.theme)?.title)
        .join(", ") || "없음")
    : "검색 결과 없음";
};
$("search").oninput = search;
$("new").onclick = () => canLeave() && choose(null);
$("discard").onclick = () => {
  if (!busy) choose(theme ?? state.draft[0]);
};
$("event").onclick = () => {
  addEvent();
  unsaved = true;
};
$("scope").onchange = () => {
  $("checks").hidden = !!$("scope").selectedIndex;
  $("single").hidden = !$("checks").hidden;
};
function showVersion() {
  const v = version();
  $("actions").hidden = !v;
  $("summary").textContent = v
    ? v.stale
      ? "서비스가 변경됐습니다. 새 개발본으로 재검증하세요."
      : v.approved
        ? "검증 완료"
        : v.ticket
          ? "게임 실행 요청됨 · 플레이 후 검증 결과를 기록하세요."
          : "자동 검증 완료 · 게임 테스트 대기"
    : "개발본을 만들어 주세요.";
  if (!v) return;
  sessionStorage.studioVersion = v.id;
  $("publish").disabled = !v.approved || v.stale;
  $("approve").disabled = !v.ticket || v.stale;
  $("summary").textContent += "　" + v.changes.join(" / ");
  const selected = new Set(v.results.map((r) => r.id));
  opts("start", [
    ["", "전체 게임"],
    ...v.targets.flatMap((t) => [
      ...(selected.has(t.ids[0])
        ? [["theme:" + t.ids[0], t.title + " · 테마 시작"]]
        : []),
      ...t.ids.flatMap((id, i) =>
        selected.has(id) ? [[id, t.title + " · " + (i + 1) + "판"]] : [],
      ),
    ]),
  ]);
  $("reports").replaceChildren(
    ...v.results.map((r) => {
      const t = v.targets.find((t) => t.ids.includes(r.id));
      return node(
        "div",
        t.title +
          "　" +
          (t.ids.indexOf(r.id) + 1) +
          "판　추정 난이도 " +
          r.grade +
          "　자동 성공률 " +
          r.success +
          "%",
      );
    }),
  );
}
$("versions").onchange = showVersion;
async function load(op) {
  state = await post({ op: "read" });
  const active =
    op === "theme" && !theme
      ? state.draft.at(-1)
      : (state.draft.find((t) => t.id === sessionStorage.studioTheme) ??
        state.draft[0]);
  $("list").replaceChildren();
  $("checks").replaceChildren();
  for (const t of state.draft) {
    const b = node(
      "button",
      (t.special ? "특수" : "일반") + "　" + t.title + " · " + t.maps.length,
    );
    b.dataset.id = t.id;
    b.onclick = () => canLeave() && choose(t);
    $("list").append(b);
    const l = node("label", ""),
      c = node("input", "");
    c.type = "checkbox";
    c.value = t.id;
    c.checked = t === active;
    l.append(c, " " + t.title);
    $("checks").append(l);
  }
  choose(active);
  library = [
    ...state.refs.map((r) => ({
      ref: r.id,
      name: "★ " + r.type + " · " + r.reason,
      map: r.map,
    })),
    ...state.draft.flatMap((t) =>
      t.maps.map((map, i) => ({ name: t.title + " " + (i + 1) + "판", map })),
    ),
    ...legacy.map((e) => ({ name: e.group + " · " + e.title, map: e.stage })),
  ];
  search();
  opts(
    "single",
    state.service.flatMap((t) =>
      t.maps.map((m, i) => [m.id, t.title + " " + (i + 1) + "판"]),
    ),
  );
  $("scope").onchange();
  opts(
    "versions",
    state.versions.map((v) => [v.id, v.name + " · " + v.id.slice(0, 6)]),
  );
  if (
    op !== "prepare" &&
    state.versions.some((v) => v.id === sessionStorage.studioVersion)
  )
    $("versions").value = sessionStorage.studioVersion;
  showVersion();
  $("release").textContent = state.release;
  $("service").replaceChildren(
    ...state.service.map((t) =>
      node("div", t.title + " · " + t.maps.length + "판"),
    ),
  );
  opts(
    "history",
    state.history.map((f) => [
      f,
      new Date(+f.split("-")[1]).toLocaleString() + " 변경 전",
    ]),
  );
  $("restore").disabled = !state.history.length;
  tab(sessionStorage.studioTab ?? "work");
}
function action(id, fn) {
  $(id).onclick = async () => {
    if (busy) return;
    if (id !== "save" && !canLeave()) return;
    busy = true;
    $("editing").inert = true;
    try {
      const q = await fn();
      if (!q) return;
      msg("처리 중입니다…");
      await post(q);
      await load(q.op);
      msg(
        q.op === "play"
          ? "Unity 실행을 요청했습니다. 에디터에서 플레이 시작을 확인하세요."
          : "저장했습니다.",
      );
    } catch (e) {
      msg(e.message);
    } finally {
      $("editing").inert = false;
      busy = false;
    }
  };
}
action("save", () => ({
  op: "theme",
  theme: theme?.id,
  title: $("title").value,
  body: $("body").value,
  special: !!$("kind").selectedIndex,
  story: Object.fromEntries(
    ["clue", "request", "end", "gift"].map((field) => [field, $(field).value]),
  ),
  events: [...$("events").children].map((row) => {
    const [a, b, c] = row.children;
    return { when: a.value, stage: b.hidden ? "" : b.value, text: c.value };
  }),
}));
action("copy", () => ({
  op: "append",
  theme: theme.id,
  ref: item().ref,
  map: item().map,
  origin: item().map.id,
}));
action(
  "replace",
  () =>
    confirm("선택 판의 배치와 미션을 교체할까요?") && {
      op: "edit",
      origin: item().ref ?? item().map.id,
      maps: [{ ...item().map, id: picked() }],
    },
);
action("reference", () => ({
  op: "reference",
  map: item().map,
  type: $("type").value,
  reason: $("reason").value,
}));
action("generate", async () => {
  msg("새 배치를 생성하고 있습니다…");
  const { stage } = await post(
    {
      stage: state.draft[0].maps[0],
      generate: true,
      width: +$("width").value,
      height: +$("height").value,
      target: +$("strength").value,
    },
    "edit",
  );
  return { op: "append", theme: theme.id, map: stage };
});
action("prepare", () => ({
  op: "prepare",
  name: $("versionName").value,
  scope: $("scope").selectedIndex
    ? { stage: $("single").value }
    : {
        themes: [...$("checks").querySelectorAll(":checked")].map(
          (c) => c.value,
        ),
      },
}));
action("play", () => ({
  op: "play",
  version: version().id,
  stage: $("start").value.replace(/^theme:/, ""),
  themeStart: $("start").value.startsWith("theme:"),
}));
action(
  "approve",
  () =>
    confirm("선택 범위의 이야기 연결과 실제 게임 플레이를 확인했습니까?") && {
      op: "approve",
      version: version().id,
    },
);
action(
  "publish",
  () =>
    confirm(
      version().name +
        " 검증본 " +
        version().results.length +
        "판을 서비스에 이관할까요?",
    ) && { op: "publish", version: version().id },
);
action(
  "restore",
  () =>
    confirm("현재 서비스 전체를 선택한 시점으로 복원할까요?") && {
      op: "restore",
      file: $("history").value,
    },
);
try {
  legacy = await (await fetch("/catalog")).json();
  await load();
  msg("제작본은 서비스와 분리됩니다. 이야기 편집 후 저장해 주세요.");
} catch (e) {
  msg(e.message);
}
