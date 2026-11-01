import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { prepareSmokeFixture } from "./smoke-fixture.mjs";

export async function runSolutionHighlight(context) {
  const { window, directory, page, until, click, drag, wholeMove } = context;
  await prepareSmokeFixture(context, id => ({
    stage: { id, grid_size: [12, 9], blocked_cells: [], arrows: [
      { id: "A", head_cell: [3, 3], cells: [[3, 3], [2, 3]], direction: "RIGHT" },
      { id: "B", head_cell: [5, 3], cells: [[5, 3], [6, 3]], direction: "LEFT" },
      { id: "C", head_cell: [2, 1], cells: [[2, 1], [2, 2]], direction: "UP" },
      { id: "D", head_cell: [3, 6], cells: [[3, 6], [2, 6]], direction: "RIGHT" },
      { id: "E", head_cell: [5, 6], cells: [[5, 6], [6, 6]], direction: "LEFT" },
      { id: "F", head_cell: [6, 4], cells: [[6, 4], [6, 5]], direction: "UP" },
      { id: "G", head_cell: [5, 8], cells: [[5, 8], [5, 9]], direction: "UP" },
    ] }, regions: [], targets: {}, roles: {},
  }));
  async function verify() {
    await click("Godot 검증·분석");
    await until(`document.querySelector('main').dataset.analysis==='unsolvable' && document.querySelectorAll('[data-conflict="true"]').length===6`);
    assert.equal(await page(`document.querySelector('[data-testid="editor-status"]').dataset.kind`), "error");
    assert.match(await page(`document.querySelector('[data-testid="editor-status"]').textContent`), /풀이 불가/);
    assert.equal(await page(`getComputedStyle(document.querySelector('[data-testid="editor-status"]')).color`), "rgb(255, 125, 133)");
    assert.equal(await page(`document.querySelector('[data-conflict="true"] polyline').getAttribute('stroke')`), "#ff646e");
    assert.equal(await page(`document.querySelectorAll('.conflict-group').length`), 2);
    assert.equal(await page(`document.querySelector('[data-arrow-id="D"] polyline').getAttribute('stroke')`), "#ffc466");
    assert.equal(await page(`document.querySelector('[data-arrow-id="F"]').dataset.conflictRole`), "affected");
    assert.equal(await page(`document.querySelector('[data-arrow-id="F"] polyline').getAttribute('stroke-dasharray')`), "9 5");
    assert.equal(await page(`document.querySelector('[data-arrow-id="G"]').dataset.conflictGroups`), "1,2");
    assert.match(await page(`document.querySelector('[data-arrow-id="G"] .conflict-label').textContent`), /영향 G1·G2/);
  }
  await verify();
  await click("화면 맞춤");
  await drag([3, 3], [3, 3]);
  assert.equal(await page(`document.querySelectorAll('[data-conflict="true"]').length`), 6, "selection and camera preserve highlight");
  await writeFile(path.join(directory, "solution-conflict.png"), (await window.webContents.capturePage()).toPNG());
  await click("강조 해제");
  assert.equal(await page(`document.querySelectorAll('[data-conflict="true"]').length`), 0);
  assert.equal(await page(`document.querySelectorAll('.conflict-group, .conflict-label').length`), 0);
  assert.equal(await page(`document.querySelector('[data-testid="editor-status"]').dataset.kind`), "info");
  await verify();
  await wholeMove([5, 3], [5, 2]);
  await until(`document.querySelectorAll('[data-conflict="true"]').length===0`);
  assert.equal(await page(`document.querySelector('[data-testid="editor-status"]').dataset.kind`), "info");
  assert.equal(await page(`!!document.querySelector('[data-testid="clear-conflict-highlight"]')`), false);
  await click("Godot 검증·분석");
  await until(`document.querySelectorAll('[data-conflict="true"]').length===3 && document.querySelectorAll('.conflict-group').length===1`);
  await wholeMove([5, 6], [5, 7]);
  await until(`document.querySelectorAll('.conflict-group, .conflict-label').length===0`);
  await click("Godot 검증·분석");
  await until(`document.querySelector('main').dataset.analysis==='solved'`);
  return { conflictGroups: true, sharedDependency: true, explicitDismiss: true, movementClears: true, screenshot: path.join(directory, "solution-conflict.png") };
}
