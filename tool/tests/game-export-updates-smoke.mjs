import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { prepareSmokeFixture } from "./smoke-fixture.mjs";
export async function runGameExportUpdates(ctx) {
  const { window, store, page, until, click, directory, ready } = ctx;
  await page(
    `window.arrowEditor.saveGameExportList({schema_version:1,entries:[]})`,
  );
  const fixture = await prepareSmokeFixture(ctx);
  const lib = await store.load(),
    s = lib.stages.find((s) => s.id === fixture.id),
    a = s.candidates[0];
  const first = a.versions[0];
  a.versions.push({
    ...structuredClone(first),
    id: "newer",
    draft: {
      ...structuredClone(first.draft),
      stage: { ...structuredClone(first.draft.stage), grid_size: [13, 9] },
    },
  });
  s.candidates.push({
    id: "other",
    name: "다른 저장 후보",
    versions: [
      {
        ...structuredClone(first),
        id: "other-v",
        draft: {
          ...structuredClone(first.draft),
          stage: { ...structuredClone(first.draft.stage), grid_size: [14, 9] },
        },
      },
    ],
  });
  lib.stages.push({ id: "STAGE-999", archived: false, candidates: [] });
  await store.save(lib, lib.revision);
  const loaded = new Promise((resolve) =>
    window.webContents.once("did-finish-load", resolve),
  );
  window.webContents.reload();
  await loaded;
  await ready();
  await click("게임 내보내기");
  await until(
    `!!document.querySelector('[data-source-id="${fixture.id}"] button:not(:disabled)')`,
  );
  assert.equal(
    await page(`!!document.querySelector('[data-source-id="STAGE-999"]')`),
    false,
  );
  await page(
    `document.querySelector('[data-source-id="${fixture.id}"] button').click()`,
  );
  await until(`!!document.querySelector('[data-export-id="${fixture.id}"]')`);
  async function settled() {
    await until(
      `![...document.querySelectorAll('.game-export-dialog button')].find(b=>b.textContent==='닫기').disabled`,
    );
  }
  async function choose(label, value) {
    await page(
      `(()=>{const e=document.querySelector('select[aria-label="${label}"]');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`,
    );
  }
  async function publish(width, count = first.draft.stage.arrows.length) {
    await settled();
    await click("검증 후 게임으로 내보내기");
    await until(
      `!!document.querySelector('[data-testid="game-export-complete"][open]')`,
    );
    const output = JSON.parse(
      await readFile(path.join(directory, "game/stages.json"), "utf8"),
    );
    assert.equal(output.stages[0].grid_size[0], width);
    assert.equal(output.stages[0].arrows.length, count);
    await click("확인");
  }
  await publish(13);
  for (const [candidate, version, width] of [
    [a.id, first.id, 12],
    ["other", "other-v", 14],
    [a.id, "newer", 13],
  ]) {
    await choose(fixture.id + " 후보", candidate);
    await choose(fixture.id + " 버전", version);
    await until(
      `!document.querySelector('[data-testid="update-export-map"]').disabled`,
    );
    await click("선택한 저장 맵으로 갱신");
    await settled();
    assert.equal(
      await page(
        `document.querySelector('[data-testid="update-export-map"]').disabled`,
      ),
      true,
    );
    await publish(width);
  }
  await click("닫기");
  // Candidate preview in the editor is also a saved selection, independent of representative status.
  await page(`document.querySelectorAll('.candidate-card')[1].click()`);
  await click("게임 내보내기");
  await until(
    `!!document.querySelector('[data-testid="update-export-map"]:not(:disabled)')`,
  );
  await click("선택한 저장 맵으로 갱신");
  await publish(14);
  await writeFile(
    new URL("../docs/game-export/saved-selection-update.png", import.meta.url),
    (await window.webContents.capturePage()).toPNG(),
  );
  await click("닫기");
  await click("미리보기 종료");
  // Resume a saved historical map in the editor, without forcing a new save first.
  await page(`document.querySelectorAll('.candidate-card')[0].click()`);
  await click("후보 선택");
  await page(
    `(()=>{const e=document.querySelector('select[aria-label="저장 버전"]');e.value=${JSON.stringify(first.id)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`,
  );
  await click("이 버전으로 작업 재개");
  await click("게임 내보내기");
  await until(
    `!!document.querySelector('[data-testid="update-export-map"]:not(:disabled)')`,
  );
  await click("선택한 저장 맵으로 갱신");
  await publish(12);
  await click("닫기");
  // Unsaved live geometry must never leak into an export of the selected saved version.
  await click("화살 배치");
  await click("기본 조작");
  await ctx.drag([11,9],[12,9]);
  await click("게임 내보내기");
  await settled();
  assert.equal(await page(`document.querySelector('[data-testid="update-export-map"]').disabled`),true);
  await publish(12);
  await click("닫기");
  // Saving makes that same geometry eligible for export as a new saved identity.
  await ctx.save();
  await click("게임 내보내기");
  await until(
    `!!document.querySelector('[data-testid="update-export-map"]:not(:disabled)')`,
  );
  await click("선택한 저장 맵으로 갱신");
  await publish(12, first.draft.stage.arrows.length + 1);
  await click("닫기");
  return {
    editorHistoricalResume: true,
    newSavedVersion: true,
    unsavedGeometryExcluded: true,
    olderVersion: true,
    otherCandidate: true,
    returnToNewer: true,
    editorCandidatePreview: true,
    sameSelectionDisabled: true,
    unsavedStageExcluded: true,
    verifiedActualPayloads: true,
  };
}
