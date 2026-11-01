import test from "node:test";
import assert from "node:assert/strict";
import { solutionFeedback } from "../src/solution-feedback.mjs";

const stage = { arrows: [
  { id: "A", cells: [[2, 2], [1, 2]] },
  { id: "B", cells: [[4, 2], [5, 2]] },
  { id: "C", cells: [[1, 4], [2, 4]] },
  { id: "D", cells: [[1, 5], [2, 5]] },
] };
test("deadlock highlights leftovers and affected dependents, excludes removable arrows", () => {
  const result = solutionFeedback(stage, { solution_status: "unsolvable", solution_order: ["C"], blockers_by_arrow: { A: ["B"], B: ["A"], D: ["B"] } });
  assert.deepEqual(result.ids, ["A", "B", "D"]);
  assert.match(result.message, /A의 출구를 B/);
});
test("self-block explains own body", () => {
  const result = solutionFeedback({ arrows: [stage.arrows[0]] }, { solution_status: "unsolvable", solution_order: [], blockers_by_arrow: { A: ["A"] } });
  assert.match(result.message, /자기 몸통/);
});
test("solvable board has no warning even when initially blocked", () => {
  assert.equal(solutionFeedback(stage, { solution_status: "solved", solution_order: ["B", "A", "C", "D"], blockers_by_arrow: { A: ["B"] } }), null);
});
test("invalid overlapping bodies highlight both arrows, not unrelated ones", () => {
  const overlapping = { arrows: [...stage.arrows, { id: "E", cells: [[2, 2], [2, 3]] }] };
  const result = solutionFeedback(overlapping, null, ["Arrow bodies overlap"]);
  assert.deepEqual(result.ids, ["A", "E"]);
  assert.match(result.message, /충돌 발견/);
  assert.equal(solutionFeedback(stage, null, ["Invalid direction"]), null);
});

test("separate cycles keep separate colors even with a shared dependent", () => {
  const ids = ["A", "B", "C", "D", "E", "F", "free"];
  const result = solutionFeedback({ arrows: ids.map(id => ({ id })) }, {
    solution_status: "unsolvable", solution_order: ["free"],
    blockers_by_arrow: { A: ["B"], B: ["A"], C: ["D"], D: ["C"], E: ["A"], F: ["E", "C"] },
  });
  assert.deepEqual(result.groups.map(group => group.ids), [["A", "B"], ["C", "D"]]);
  assert.notEqual(result.marks.A.color, result.marks.C.color);
  assert.equal(result.marks.A.color, result.marks.B.color);
  assert.equal(result.marks.E.color, result.marks.A.color);
  assert.equal(result.marks.E.cause, false);
  assert.deepEqual(result.marks.F.groups, [1, 2]);
  assert.equal(result.marks.F.label, "영향 G1·G2");
  assert.equal(result.marks.free, undefined);
});

test("self-block forms its own group and numbering follows board order", () => {
  const result = solutionFeedback({ arrows: ["self", "B", "A"].map(id => ({ id })) }, {
    solution_status: "unsolvable", solution_order: [], blockers_by_arrow: { self: ["self"], B: ["A"], A: ["B"] },
  });
  assert.deepEqual(result.groups.map(group => group.ids), [["self"], ["B", "A"]]);
  assert.equal(result.marks.self.label, "G1");
  assert.equal(result.marks.A.label, "G2");
});

test("overlap groups include transitive body collisions but separate unrelated collisions", () => {
  const result = solutionFeedback({ arrows: [
    { id: "A", cells: [[1, 1]] }, { id: "B", cells: [[1, 1], [2, 1]] }, { id: "C", cells: [[2, 1]] },
    { id: "D", cells: [[5, 5]] }, { id: "E", cells: [[5, 5]] },
  ] }, null, ["Arrow bodies overlap"]);
  assert.deepEqual(result.groups.map(group => group.ids), [["A", "B", "C"], ["D", "E"]]);
});

test("large blocked chain can be grouped without recursive stack overflow", () => {
  const ids = Array.from({ length: 10000 }, (_, i) => `A${i}`);
  const blockers = Object.fromEntries(ids.map((id, i) => [id, [ids[Math.min(i + 1, ids.length - 1)]]]));
  const result = solutionFeedback({ arrows: ids.map(id => ({ id })) }, { solution_status: "unsolvable", solution_order: [], blockers_by_arrow: blockers });
  assert.equal(result.groups.length, 1);
  assert.deepEqual(result.groups[0].ids, [ids.at(-1)]);
  assert.equal(result.groups[0].affectedIds.length, 9999);
});
