const COLORS = ["#ff646e", "#ffc466", "#54d7ef", "#c89bff", "#75e0a7", "#ff98d2", "#aabbff", "#e1dc70"];

// Iterative strongly connected components: a group contains arrows that can
// reach each other through blockers, not merely arrows joined by any dependency.
function tangledGroups(ids, blockers) {
  const remaining = new Set(ids);
  const reverse = new Map(ids.map(id => [id, []]));
  for (const id of ids) for (const other of blockers[id] ?? []) {
    if (remaining.has(other)) reverse.get(other).push(id);
  }
  const seen = new Set();
  const order = [];
  for (const start of ids) {
    if (seen.has(start)) continue;
    const stack = [[start, false]];
    while (stack.length) {
      const [id, finish] = stack.pop();
      if (finish) { order.push(id); continue; }
      if (seen.has(id)) continue;
      seen.add(id);
      stack.push([id, true]);
      for (const other of blockers[id] ?? []) if (remaining.has(other) && !seen.has(other)) stack.push([other, false]);
    }
  }
  const assigned = new Set();
  const components = [];
  for (const start of order.reverse()) {
    if (assigned.has(start)) continue;
    const component = [];
    const stack = [start];
    assigned.add(start);
    while (stack.length) {
      const id = stack.pop();
      component.push(id);
      for (const other of reverse.get(id)) if (!assigned.has(other)) {
        assigned.add(other);
        stack.push(other);
      }
    }
    if (component.length > 1 || (blockers[start] ?? []).includes(start)) components.push(component);
  }
  const rank = new Map(ids.map((id, index) => [id, index]));
  for (const component of components) component.sort((a, b) => rank.get(a) - rank.get(b));
  components.sort((a, b) => rank.get(a[0]) - rank.get(b[0]));
  return components.map((members, index) => {
    const memberSet = new Set(members);
    const influenced = new Set(members);
    const queue = [...members];
    for (let i = 0; i < queue.length; i++) for (const other of reverse.get(queue[i])) {
      if (!influenced.has(other)) { influenced.add(other); queue.push(other); }
    }
    return { number: index + 1, color: COLORS[index % COLORS.length], ids: members, affectedIds: ids.filter(id => influenced.has(id) && !memberSet.has(id)) };
  });
}

function feedback(ids, blockers, message, kind) {
  const groups = tangledGroups(ids, blockers);
  const marks = {};
  const owners = new Map();
  const influences = new Map(ids.map(id => [id, []]));
  for (const group of groups) {
    for (const id of group.ids) owners.set(id, group);
    for (const id of group.affectedIds) influences.get(id).push(group);
  }
  for (const id of ids) {
    const own = owners.get(id);
    const influencing = influences.get(id);
    const numbers = (own ? [own] : influencing).map(group => group.number);
    marks[id] = {
      color: own?.color ?? (influencing.length === 1 ? influencing[0].color : "#ffb3b8"),
      groups: numbers,
      cause: Boolean(own),
      label: `${own ? "" : "영향 "}${numbers.map(number => `G${number}`).join("·") || "미분류"}`,
    };
  }
  return { ids, groups, marks, kind, message: `${message} · ${kind === "overlap" ? "충돌" : "꼬임"} ${groups.length}묶음. 보드의 G번호와 색상으로 구분합니다.` };
}

export function solutionFeedback(stage, analysis, errors = []) {
  if (analysis?.solution_status === "unsolvable") {
    const removed = new Set(analysis.solution_order);
    const ids = stage.arrows.filter(arrow => !removed.has(arrow.id)).map(arrow => arrow.id);
    const first = ids[0];
    const blockers = (analysis.blockers_by_arrow[first] ?? []).filter(id => ids.includes(id));
    const detail = blockers.includes(first)
      ? `${first}의 출구를 자기 몸통이 막고 있습니다.`
      : blockers.length ? `${first}의 출구를 ${blockers.join(", ")} 화살표가 막고 있습니다.` : "";
    return feedback(ids, analysis.blockers_by_arrow, `풀이 불가 · 제거할 수 없는 화살표 ${ids.length}개. ${detail}`, "deadlock");
  }
  if (errors.length) {
    const occupants = new Map();
    const blockers = {};
    for (const arrow of stage.arrows) {
      for (const cell of arrow.cells) {
        const key = cell.join(",");
        if (occupants.has(key)) {
          const other = occupants.get(key);
          (blockers[other] ??= []).push(arrow.id);
          (blockers[arrow.id] ??= []).push(other);
        }
        occupants.set(key, arrow.id);
      }
    }
    const ids = stage.arrows.filter(arrow => blockers[arrow.id]).map(arrow => arrow.id);
    if (ids.length) return feedback(ids, blockers, `충돌 발견 · 몸통이 겹치는 화살표 ${ids.length}개.\n${errors.join("\n")}`, "overlap");
  }
  return null;
}
