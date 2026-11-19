import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { prepareSmokeFixture } from "./smoke-fixture.mjs";
export async function runGameExport(ctx) {
  const { window, page, until, click, directory } = ctx;
  await page(
    `window.arrowEditor.saveGameExportList({schema_version:1,entries:[]})`,
  );
  const a = await prepareSmokeFixture(ctx),
    b = await prepareSmokeFixture(ctx);
  await click("게임 내보내기");
  await until(
    `!!document.querySelector('[data-testid="game-export-dialog"][open]') && ![...document.querySelectorAll('.game-export-dialog button')].find(b=>b.textContent==='닫기').disabled`,
  );
  async function add(id) {
    await page(
      `document.querySelector('[data-source-id="${id}"] button').click()`,
    );
    await until(`!!document.querySelector('[data-export-id="${id}"]')`);
    await until(
      `![...document.querySelectorAll('.game-export-dialog button')].find(b=>b.textContent==='닫기').disabled`,
    );
  }
  await add(a.id);
  await add(b.id);
  const ids = () =>
    page(
      `Array.from(document.querySelectorAll('[data-export-id]')).map(e=>e.dataset.exportId)`,
    );
  async function drag(cancel = false) {
    const points = await page(
      `(()=>{const a=document.querySelector('[data-export-index="0"] .export-handle').getBoundingClientRect(),b=document.querySelector('[data-export-index="1"]').getBoundingClientRect();return [{x:Math.round(a.x+a.width/2),y:Math.round(a.y+a.height/2)},{x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)}]})()`,
    );
    window.webContents.sendInputEvent({ type: "mouseMove", ...points[0] });
    await new Promise((resolve) => setTimeout(resolve, 60));
    window.webContents.sendInputEvent({
      type: "mouseDown",
      ...points[0],
      button: "left",
      clickCount: 1,
    });
    await until(`!!document.querySelector('.export-row.dragging')`);
    window.webContents.sendInputEvent({
      type: "mouseMove",
      ...points[1],
      modifiers: ["leftButtonDown"],
    });
    await until(
      `!!document.querySelector('.export-row.drop-target[data-export-index="1"]')`,
    );
    if (cancel)
      await page(
        `window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`,
      );
    window.webContents.sendInputEvent({
      type: "mouseUp",
      ...points[1],
      button: "left",
      clickCount: 1,
    });
  }
  window.show();
  window.focus();
  await drag(true);
  assert.deepEqual(await ids(), [a.id, b.id]);
  await drag();
  await until(
    `document.querySelector('[data-export-index="0"]').dataset.exportId==='${b.id}'`,
  );
  await until(
    `![...document.querySelectorAll('.game-export-dialog button')].find(b=>b.textContent==='닫기').disabled`,
  );
  await click("검증 후 게임으로 내보내기");
  await until(
    `document.querySelector('.game-export-dialog [role="status"]')?.textContent.includes('내보냈습니다')`,
  );
  await until(
    `!!document.querySelector('[data-testid="game-export-complete"][open]')`,
  );
  assert.ok(
    await page(
      `document.querySelector('[data-testid="game-export-complete"]').textContent.includes('2개 스테이지')`,
    ),
  );
  await writeFile(
    new URL("../docs/game-export/completion-popup.png", import.meta.url),
    (await window.webContents.capturePage()).toPNG(),
  );
  await click("확인");
  await until(
    `!document.querySelector('[data-testid="game-export-complete"][open]')`,
  );
  const output = JSON.parse(
    await readFile(path.join(directory, "game/stages.json"), "utf8"),
  );
  assert.deepEqual(
    output.stages.map((s) => s.id),
    [b.id, a.id],
  );
  await click("닫기");
  await click("게임 내보내기");
  await until(`document.querySelectorAll('[data-export-id]').length===2`);
  assert.deepEqual(await ids(), [b.id, a.id]);
  const docs = new URL("../docs/game-export/", import.meta.url);
  await mkdir(docs, { recursive: true });
  await writeFile(
    new URL("transfer-list.png", docs),
    (await window.webContents.capturePage()).toPNG(),
  );
  await click("닫기");
  return {
    completionPopup: true,
    dragReorder: true,
    cancelPreservesOrder: true,
    persistence: true,
    exportOrder: true,
    isolatedTarget: true,
  };
}
