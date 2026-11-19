import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { createSmokeContext } from "./smoke-context.mjs";
import { prepareSmokeFixture } from "./smoke-fixture.mjs";
import { selectSmokeSuites } from "./smoke-selection.mjs";

export async function runSmoke(
  window,
  store,
  directory,
  selection = "startup",
) {
  const suites = selectSmokeSuites(selection);
  const context = createSmokeContext(window, store, directory);
  await context.ready();
  const started = performance.now();
  const checks = {};
  for (const name of suites) {
    console.log(`EDITOR_SUITE_START:${name}`);
    const before = performance.now();
    let result;
    switch (name) {
      case "startup":
        assert.equal(await context.page(`typeof window.require`), "undefined");
        assert.equal(await context.page(`typeof window.process`), "undefined");
        assert.ok(await context.page(`!!document.querySelector('main')`));
        await context.page(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent==='검증된 배치 로직');if(!b)throw Error('배치 로직 메뉴 누락');b.click();})()`);
        await context.until(`document.querySelector('dialog.profile-dialog-container[open]')!==null`);
        assert.ok(await context.page(`document.querySelector('dialog.profile-dialog-container').textContent.includes('적용한 학습 배치 로직이 없습니다')`));
        await context.page(`(()=>{const dialog=document.querySelector('dialog.profile-dialog-container');[...dialog.querySelectorAll('button')].find(b=>b.textContent==='닫기').click();})()`);
        result = { rendererReady: true, nodeIsolated: true, profileDialog: true };
        break;
      case "game-export-updates": {
        const { runGameExportUpdates } = await import("./game-export-updates-smoke.mjs");
        result = await runGameExportUpdates(context);
        break;
      }
      case "game-export": {
        const { runGameExport } = await import("./game-export-smoke.mjs");
        result = await runGameExport(context);
        break;
      }
      case "preferences": {
        const { runPreferences } = await import("./preferences-smoke.mjs");
        result = await runPreferences(context);
        break;
      }
      case "workflow": {
        const { runWorkflow } = await import("./workflow-smoke.mjs");
        window.show();
        window.focus();
        try { result = await runWorkflow(context); }
        catch (error) { await writeFile(path.join(directory, "workflow-failure.png"), (await window.webContents.capturePage()).toPNG()); throw error; }
        break;
      }
      case "layout": {
        const fixture = await prepareSmokeFixture(context);
        const { runLayout } = await import("./layout-smoke.mjs");
        result = await runLayout(context, fixture);
        break;
      }
      case "validation": {
        const { runSolutionHighlight } = await import("./solution-highlight-smoke.mjs");
        result = await runSolutionHighlight(context);
        break;
      }
      case "stats": {
        await prepareSmokeFixture(context);
        const { runLiveStats } = await import("./live-stats-smoke.mjs");
        result = await runLiveStats(context);
        break;
      }
      case "placement": {
        await prepareSmokeFixture(context);
        const { runPlacementControls } =
          await import("./placement-controls-smoke.mjs");
        result = await runPlacementControls(context);
        break;
      }
      case "rulers": {
        const { runRulers } = await import("./ruler-smoke.mjs");
        result = await runRulers(context);
        break;
      }
      case "bends": {
        const { runLocalBend } = await import("./local-bend-smoke.mjs");
        result = await runLocalBend(context);
        break;
      }
      case "editing": {
        await prepareSmokeFixture(context);
        const { runBoardInteractions } =
          await import("./board-interactions.mjs");
        result = await runBoardInteractions(context);
        break;
      }
    }
    checks[name] = {
      ...result,
      elapsedMs: Math.round(performance.now() - before),
    };
    console.log(
      `EDITOR_SUITE_DONE:${JSON.stringify({ name, elapsedMs: checks[name].elapsedMs })}`,
    );
  }
  return {
    directory,
    suites,
    checks,
    elapsedMs: Math.round(performance.now() - started),
  };
}
