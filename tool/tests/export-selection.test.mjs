import test from "node:test";
import assert from "node:assert/strict";
import {
  savedExportSelection,
  exportSelectionChanged,
  savedSelectionForDraft,
} from "../src/export-selection.mjs";
const map = (n) => ({
  id: "S",
  grid_size: [n, 9],
  blocked_cells: [],
  arrows: [],
});
const stage = {
  id: "S",
  archived: false,
  mainCandidateId: "a",
  candidates: [
    {
      id: "a",
      versions: [
        { id: "a1", draft: { stage: map(8) } },
        { id: "a2", draft: { stage: map(9) } },
      ],
    },
    { id: "b", versions: [{ id: "b1", draft: { stage: map(10) } }] },
    { id: "empty", versions: [] },
  ],
};
const ref = (c, v) => ({ stage_id: "S", candidate_id: c, version_id: v });
test("Every valid saved identity can replace every other saved identity, including older versions and other candidates", () => {
  const refs = stage.candidates.flatMap((c) =>
    c.versions.map((v) => ref(c.id, v.id)),
  );
  for (const pinned of refs)
    for (const selected of refs) {
      const actual = savedExportSelection(stage, undefined, selected);
      assert.deepEqual(actual, selected);
      assert.equal(
        exportSelectionChanged(pinned, actual),
        JSON.stringify(pinned) !== JSON.stringify(selected),
      );
      assert.deepEqual(
        savedExportSelection(
          stage,
          { candidate: selected.candidate_id, version: selected.version_id },
          pinned,
        ),
        selected,
      );
    }
});
test("New saved versions and representative changes are detected without assuming increasing timestamps", () => {
  const next = structuredClone(stage);
  next.candidates[0].versions.push({ id: "a3", draft: { stage: map(11) } });
  assert.equal(
    exportSelectionChanged(ref("a", "a2"), savedExportSelection(next)),
    true,
  );
  next.mainCandidateId = "b";
  assert.deepEqual(savedExportSelection(next), ref("b", "b1"));
  assert.deepEqual(
    savedExportSelection(next, undefined, ref("a", "a1")),
    ref("a", "a1"),
  );
});
test("Missing, archived and unsaved-only stages have no export target; stale references do not silently fall back", () => {
  for (const value of [
    undefined,
    { ...stage, archived: true },
    { ...stage, candidates: [] },
  ])
    assert.equal(savedExportSelection(value), null);
  for (const choice of [
    { candidate: "empty", version: "" },
    { candidate: "deleted", version: "" },
    { candidate: "a", version: "deleted" },
  ])
    assert.equal(savedExportSelection(stage, choice), null);
  assert.equal(exportSelectionChanged(ref("a", "a1"), null), false);
});
test("Saved geometry matching handles old versions, undo and identical versions, while unsaved edits never become payload", () => {
  assert.deepEqual(
    savedSelectionForDraft(stage, "a", map(8), ref("a", "a2")),
    ref("a", "a1"),
  );
  assert.deepEqual(
    savedSelectionForDraft(stage, "a", map(999), ref("a", "a1")),
    ref("a", "a1"),
  );
  assert.equal(savedSelectionForDraft(stage, "a", map(999)), null);
  const same = structuredClone(stage);
  same.candidates[0].versions.push({ id: "copy", draft: { stage: map(8) } });
  assert.deepEqual(
    savedSelectionForDraft(same, "a", map(8), ref("a", "a1")),
    ref("a", "a1"),
  );
});
