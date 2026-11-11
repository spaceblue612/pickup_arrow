// Union of all longest paths in an acyclic blocker graph. Levels start at 1;
// the number of prerequisite connections is the maximum level minus one.
export function longestDependencyTrace(ids, blockers) {
  const known = new Set(ids), parents = new Map(), children = new Map(ids.map(id => [id, []]));
  const remaining = new Map(), levels = new Map(), ready = [];
  for (const id of ids) {
    const dependencies = [...new Set(blockers[id] ?? [])].filter(other => known.has(other));
    parents.set(id, dependencies); remaining.set(id, dependencies.length); levels.set(id, 1);
    for (const other of dependencies) children.get(other).push(id);
    if (!dependencies.length) ready.push(id);
  }
  let maximum = 0;
  for (let i = 0; i < ready.length; i++) {
    const id = ready[i]; maximum = Math.max(maximum, levels.get(id));
    for (const child of children.get(id)) {
      levels.set(child, Math.max(levels.get(child), levels.get(id) + 1));
      remaining.set(child, remaining.get(child) - 1);
      if (remaining.get(child) === 0) ready.push(child);
    }
  }
  if (ready.length !== ids.length) return { ids: [], levels: {} };
  const selected = new Set(), stack = ids.filter(id => levels.get(id) === maximum);
  while (stack.length) {
    const id = stack.pop();
    if (selected.has(id)) continue;
    selected.add(id);
    for (const other of parents.get(id)) if (levels.get(other) + 1 === levels.get(id)) stack.push(other);
  }
  const result = ids.filter(id => selected.has(id));
  return {ids: result, levels: Object.fromEntries(result.map(id => [id, levels.get(id)]))};
}

// Rank complete root-to-terminal paths. Remove transitive shortcuts first:
// A -> B -> C and A -> C describe one chain, not two distinct routes.
export function rankDependencyPaths(ids, blockers, limit = 10) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw Error('경로 표시 한도가 잘못되었습니다.');
  const known = new Set(ids), parents = new Map(), children = new Map(ids.map(id => [id, []]));
  const remaining = new Map(), ordered = [];
  for (const id of ids) {
    const list = [...new Set(blockers[id] ?? [])].filter(other => known.has(other));
    parents.set(id, list); remaining.set(id, list.length);
    for (const other of list) children.get(other).push(id);
    if (!list.length) ordered.push(id);
  }
  for (let i = 0; i < ordered.length; i++) for (const child of children.get(ordered[i])) {
    remaining.set(child, remaining.get(child) - 1);
    if (!remaining.get(child)) ordered.push(child);
  }
  if (ordered.length !== ids.length) return [];
  const rank = new Map(ordered.map((id, index) => [id, index]));
  const ancestors = new Map(), reduced = new Map(), outgoing = new Map(ids.map(id => [id, 0]));
  const words = Math.ceil(ids.length / 32);
  for (const id of ordered) {
    const covered = new Uint32Array(words), kept = [];
    const candidates = [...parents.get(id)].sort((a, b) => rank.get(b) - rank.get(a));
    for (const parent of candidates) {
      const index = rank.get(parent), bit = 1 << (index & 31);
      if (covered[index >>> 5] & bit) continue;
      kept.push(parent); outgoing.set(parent, outgoing.get(parent) + 1);
      const previous = ancestors.get(parent);
      for (let word = 0; word < words; word++) covered[word] |= previous[word];
      covered[index >>> 5] |= bit;
    }
    ancestors.set(id, covered); reduced.set(id, kept);
  }
  // Keep only K persistent prefixes per vertex; do not enumerate all paths or
  // copy the full path for every intermediate arrow.
  function retain(list, path) {
    let index = 0;
    while (index < list.length && list[index].connections >= path.connections) index++;
    if (index >= limit) return;
    list.splice(index, 0, path);
    if (list.length > limit) list.pop();
  }
  const best = new Map(), selected = [];
  for (const id of ordered) {
    const paths = [];
    for (const parent of reduced.get(id)) for (const prefix of best.get(parent)) retain(paths, {id, previous:prefix, connections:prefix.connections + 1});
    if (!paths.length) paths.push({id, previous:null, connections:0});
    best.set(id, paths);
    if (outgoing.get(id) === 0) for (const path of paths) retain(selected, path);
  }
  return selected.map(path => {
    const members = [];
    for (let cursor = path; cursor; cursor = cursor.previous) members.push(cursor.id);
    return {ids:members.reverse(), connections:path.connections};
  });
}
