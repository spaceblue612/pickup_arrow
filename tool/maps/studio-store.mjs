import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { randomUUID, createHash } from "node:crypto";
import { join } from "node:path";
import { measure, resources, root } from "../story/produce.mjs";

const hash = (x) =>
  createHash("sha256").update(JSON.stringify(x)).digest("hex");
const check = (ok, msg) => {
  if (!ok) throw Error(msg);
};
async function read(file, fallback) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT" && fallback !== undefined) return fallback;
    throw e;
  }
}
async function save(file, value) {
  const tmp = file + "." + randomUUID() + ".tmp";
  await writeFile(tmp, JSON.stringify(value));
  await rename(tmp, file);
}
async function initial(dir) {
  const world = await read(join(dir, "wind-world.json"));
  const { stages } = await read(join(dir, "stages.json"));
  let i = 0;
  const themes = world.letters.map((letter, n) => {
    const maps = stages.slice(i, (i += letter.grades.length));
    return { id: "normal-" + n, ...letter, maps, events: [] };
  });
  const packs = join(dir, "LetterPacks");
  for (const f of (
    await readdir(packs).catch((e) => {
      if (e.code === "ENOENT") return [];
      throw e;
    })
  )
    .filter((x) => x.endsWith(".json"))
    .sort()) {
    const pack = await read(join(packs, f));
    themes.push({
      id: "pack-" + f,
      ...pack.letter,
      maps: pack.stages,
      events: [],
    });
  }
  for (const [n, s] of world.stories.entries())
    themes.push({
      id: "special-" + n,
      title: s.title,
      body: s.letter,
      special: true,
      story: s,
      maps: [stages[s.map]],
      events: [],
      grades: [1],
    });
  delete world.letters;
  delete world.stories;
  return { world, themes };
}
export function compile({ themes, world }) {
  const letters = [],
    stories = [],
    stages = [];
  for (const t of themes.filter((t) => !t.special)) {
    letters.push({
      title: t.title,
      body: t.body,
      grades: t.grades,
      scenes: t.scenes,
      events: t.events,
    });
    stages.push(...t.maps);
  }
  for (const t of themes.filter((t) => t.special)) {
    const prior = t.story.memory === t.id ? stories.length - 1 : t.story.prior;
    stories.push({
      ...t.story,
      prior,
      title: t.title,
      letter: t.body,
      map: stages.length,
      mapCount: t.maps.length,
      events: t.events,
    });
    stages.push(...t.maps);
  }
  check(
    stages.length <= 500 &&
      new Set(stages.map((x) => x.id)).size === stages.length,
    "판 ID 중복 또는 500판 초과",
  );
  return { schema_version: 1, stages, ...world, letters, stories };
}
const maps = (themes) => themes.flatMap((t) => t.maps);
function select(base, draft, scope) {
  const next = structuredClone(base);
  if (scope.stage) {
    const t = draft.find((t) => t.maps.some((m) => m.id === scope.stage));
    const old = next.find((x) => x.id === t?.id),
      i = old?.maps.findIndex((m) => m.id === scope.stage);
    check(
      i >= 0 && t.maps[i]?.id === scope.stage,
      "새 판은 테마 단위로 검증하세요.",
    );
    old.maps[i] = t.maps[i];
    old.grades[i] = t.grades[i];
  } else {
    check(
      scope.themes?.length &&
        scope.themes.every((id) => draft.some((t) => t.id === id)),
      "테마를 선택하세요.",
    );
    for (const t of draft.filter((t) => scope.themes.includes(t.id))) {
      const i = next.findIndex((x) => x.id === t.id);
      if (i < 0) next.push(t);
      else {
        check(
          next[i].maps.length === t.maps.length,
          "기존 진행 보호를 위해 수록 테마의 판 수는 유지하세요.",
        );
        next[i] = t;
      }
    }
  }
  return next;
}
export function studio(folder, validate, dir = resources, verify = measure) {
  const home = join(folder, "studio"),
    state = join(home, "workspace.json"),
    service = join(dir, "studio-service.json");
  const bridge = join(home, "play.json");
  let queue = Promise.resolve();
  async function run(q) {
    await mkdir(home, { recursive: true });
    const released = await read(service, null);
    const base = released?.source ?? (await initial(dir));
    const s = await read(state, {
      rev: 0,
      draft: structuredClone(base.themes),
      refs: [],
      uses: [],
      versions: [],
    });
    const revision = hash([s.rev, base]);
    const get = (list, id) => {
      const x = list.find((x) => x.id === id);
      check(x, "선택한 항목이 없습니다.");
      return x;
    };
    const v = s.versions.find((x) => x.id === q.version);
    const history = (await readdir(home))
      .filter((x) => /^history-\d+-[\da-f-]+\.json$/.test(x))
      .sort()
      .reverse();
    if (q.op === "read")
      return {
        revision,
        draft: s.draft,
        refs: s.refs,
        uses: s.uses,
        history,
        service: base.themes,
        release: released?.label ?? "기본 수록본",
        versions: s.versions.map(({ source, ...x }) => ({
          ...x,
          stale: x.base !== hash(base),
          targets: source.themes.map((t) => ({
            id: t.id,
            title: t.title,
            ids: t.maps.map((m) => m.id),
          })),
        })),
      };
    check(
      q.revision === revision,
      "다른 작업으로 데이터가 바뀌었습니다. 다시 열어 주세요.",
    );
    const t = s.draft.find((x) => x.id === q.theme);
    switch (q.op) {
      case "theme": {
        const title = q.title.trim(),
          body = q.body.trim();
        check(title && body, "제목과 본문을 입력하세요.");
        if (t) {
          for (const e of q.events)
            check(
              ["enter", "before", "after", "finish"].includes(e.when) &&
                e.text.trim() &&
                (!["before", "after"].includes(e.when) ||
                  t.maps.some((m) => m.id === e.stage)),
              "문구와 연결할 판을 확인하세요.",
            );
          Object.assign(t, { title, body, events: q.events });
          if (t.special && q.story)
            for (const key of ["clue", "request", "end", "gift"]) {
              check(q.story[key]?.trim(), "특수 이야기 내용을 입력하세요.");
              t.story[key] = q.story[key].trim();
            }
        } else {
          check(!q.theme, "테마를 다시 선택하세요.");
          const special = !!q.special;
          const template = s.draft.find((x) => !!x.special === special);
          const item = {
            id: randomUUID(),
            title,
            body,
            special,
            events: [],
            grades: [],
            maps: [],
          };
          if (special)
            item.story = {
              ...template.story,
              prior: base.themes.filter((x) => x.special).length - 1,
              memory: item.id,
            };
          s.draft.push(item);
        }
        break;
      }
      case "append": {
        check(
          t && !base.themes.some((x) => x.id === t.id),
          "신규 테마에만 추가할 수 있습니다.",
        );
        const ref = s.refs.find((r) => r.id === q.ref);
        const map = structuredClone(ref?.map ?? q.map);
        validate(map);
        map.id = "studio-" + randomUUID();
        t.maps.push(map);
        t.grades.push(1);
        if (ref || q.origin)
          s.uses.push({ from: ref?.id ?? q.origin, to: map.id, theme: t.id });
        break;
      }
      case "reference": {
        check(q.reason.trim(), "선정 이유를 입력하세요.");
        const map = q.map ?? get(maps(s.draft), q.stage);
        validate(map);
        s.refs.push({ id: randomUUID(), type: q.type, reason: q.reason, map });
        break;
      }
      case "edit": {
        check(q.maps.length, "수정할 판이 없습니다.");
        for (const m of q.maps) {
          validate(m);
          const old = get(maps(s.draft), m.id);
          const theme = s.draft.find((t) => t.maps.includes(old));
          theme.maps[theme.maps.indexOf(old)] = m;
          if (q.origin)
            s.uses.push({ from: q.origin, to: m.id, theme: theme.id });
        }
        break;
      }
      case "prepare": {
        check(q.name.trim(), "개발 버전 이름을 입력하세요.");
        const source = {
          world: base.world,
          themes: select(base.themes, s.draft, q.scope),
        };
        compile(source);
        const selected = source.themes.filter((x) =>
          q.scope.stage
            ? x.maps.some((m) => m.id === q.scope.stage)
            : q.scope.themes.includes(x.id),
        );
        const results = [];
        for (const theme of selected) {
          check(theme.maps.length, "빈 테마는 이관할 수 없습니다.");
          const batch = theme.maps.filter(
            (m) => !q.scope.stage || q.scope.stage === m.id,
          );
          batch.forEach(validate);
          const reports = await verify(batch);
          for (const [i, m] of batch.entries()) {
            const r = reports[i];
            check(
              r?.focus?.success,
              m.id + " 검증 실패 " + (r?.error ?? "목표 달성 실패"),
            );
            theme.grades[theme.maps.indexOf(m)] = r.focus.grade;
            results.push({
              id: m.id,
              grade: r.focus.grade,
              success: r.focus.success,
            });
          }
        }
        const changes = selected.map((t) => {
          const before = base.themes.find((x) => x.id === t.id);
          if (!before) return t.title + " · 새 테마 " + t.maps.length + "판";
          const storyChanged =
            hash([before.title, before.body, before.events, before.story]) !==
            hash([t.title, t.body, t.events, t.story]);
          const changed = t.maps.flatMap((m, i) =>
            hash(m) === hash(before.maps[i]) && before.grades[i] === t.grades[i]
              ? []
              : [i + 1 + "판"],
          );
          return (
            t.title +
            " · " +
            ([storyChanged ? "이야기 변경" : "", ...changed]
              .filter(Boolean)
              .join(", ") || "변경 없음")
          );
        });
        const version = {
          id: randomUUID(),
          name: q.name.trim(),
          base: hash(base),
          source,
          scope: q.scope,
          changes,
          results,
          approved: false,
        };
        s.versions.unshift(version);
        break;
      }
      case "play": {
        check(v, "개발 버전을 선택하세요.");
        const data = compile(v.source);
        const index = q.stage
          ? data.stages.findIndex((x) => x.id === q.stage)
          : -1;
        check(!q.stage || index >= 0, "시작 판을 확인하세요.");
        check(
          index < 0 || v.results.some((r) => r.id === q.stage),
          "검증 범위에 있는 판을 선택하세요.",
        );
        const ticket = randomUUID();
        v.ticket = ticket;
        v.approved = false;
        await save(join(home, ticket + ".json"), {
          ...data,
          index,
          ticket,
          themeStart: !!q.themeStart,
        });
        await save(bridge, { ticket, expires: Date.now() + 120000 });
        if (
          dir === resources &&
          folder === join(root, "tool/authoring") &&
          !existsSync(join(root, "unity/Temp/UnityLockfile"))
        ) {
          const child = spawn(
            process.execPath,
            [join(root, "unity/tooling/unity.mjs"), "editor"],
            { windowsHide: true, stdio: "ignore" },
          );
          child.unref();
        }
        break;
      }
      case "approve": {
        check(
          v?.ticket &&
            (await read(join(home, v.ticket + ".loaded"), false)) === true,
          "Unity에서 해당 개발본이 아직 열리지 않았습니다.",
        );
        v.approved = true;
        break;
      }
      case "publish":
      case "restore": {
        let source, label;
        if (q.op === "publish") {
          check(
            v?.approved && v.base === hash(base),
            "게임 검증 또는 최신 서비스 기준 재검증이 필요합니다.",
          );
          source = v.source;
          label = v.name;
        } else {
          check(history.includes(q.file), "복원 기록을 선택하세요.");
          ({ source, label } = await read(join(home, q.file)));
        }
        const data = compile(source);
        await save(
          join(home, "history-" + Date.now() + "-" + randomUUID() + ".json"),
          { source: base, label: released?.label ?? "기본 수록본" },
        );
        const bundle = { ...data, source, label };
        check(
          Buffer.byteLength(JSON.stringify(bundle)) <= 32 * 1024 * 1024,
          "Unity 파일 크기 제한을 초과했습니다.",
        );
        await save(service, bundle);
        break;
      }
      default:
        throw Error("알 수 없는 작업");
    }
    s.rev++;
    await save(state, s);
    return { ok: true };
  }
  return (q) => {
    const next = queue.then(() => run(q));
    queue = next.catch(() => {});
    return next;
  };
}
