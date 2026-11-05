import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fixtureRule } from "./learning-fixture.mjs";
import { predictRule } from "../../core/contracts/placement-learning.mjs";
import { ProfileManager } from "../src/profile-manager.mjs";
import { createPlacementEngine } from "../../core/host/placement-engine.mjs";
import { fileURLToPath } from "node:url";
export async function runLearningSmoke(win, service, directory, adapter) {
  const page = (code) => win.webContents.executeJavaScript(code),
    delay = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(code, timeout = 20000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (await page(code)) return;
      await delay(80);
    }
    throw Error(
      "화면 대기 실패: " +
        code +
        "\n" +
        (await page("document.body.innerText")),
    );
  }
  const value = async (id, text) =>
    page(
      `document.getElementById(${JSON.stringify(id)}).value=${JSON.stringify(String(text))}`,
    );
  const click = async (id) => {
    await page(
      `(()=>{const b=document.getElementById(${JSON.stringify(id)});if(!b||b.disabled||b.hidden)throw Error('클릭 불가: '+${JSON.stringify(id)});b.click();})()`,
    );
    await delay(40);
  };
  const state = () => service.state();
  await until(
    "document.getElementById('base-width')!==null && document.getElementById('connection-badge').textContent.includes('고정 응답')",
  );
  await value("name", "승인·학습 연결 검사");
  await value("base-width", 12);
  await value("base-height", 10);
  await click("create");
  await until(
    "document.getElementById('experiment-status').textContent.includes('승인·학습')",
  );
  assert.equal(adapter.calls.length, 0);
  for (const [id, v] of Object.entries({
    "scope-density-min": 10,
    "scope-density-max": 85,
    "rule-minTraining": 1,
    "rule-minComparison": 1,
    "rule-minImprovement": 0.01,
    "limit-rounds": 100,
    "limit-calls": 500,
    "limit-generations": 500,
    "limit-retries": 0,
    "validation-samples": 2,
    "validation-tolerance": 1,
    "validation-minHitRate": 1,
    "validation-maxPredictionMae": 0,
  }))
    await value(id, v);
  await click("prepare");
  await until("!document.getElementById('approval-actions').hidden");
  assert.equal(adapter.calls.length, 0);
  assert.equal(await page("typeof window.lab.generate"), "undefined");
  assert.equal(await page("typeof window.require"), "undefined");
  const connected = service.connection.public;
  service.connection.public = () => ({ ...connected(), verified: false });
  await until(
    "!document.getElementById('approval-blocker').hidden && document.getElementById('approve').disabled",
  );
  assert.ok(
    await page(
      "document.getElementById('approval-blocker-message').textContent.includes('1회 호출')",
    ),
  );
  assert.equal(adapter.calls.length, 0);
  assert.equal((await state()).jobs.length, 0);
  await page(
    "document.getElementById('approval-blocker').scrollIntoView({block:'center'})",
  );
  await writeFile(
    fileURLToPath(
      new URL(
        "../docs/placement-lab/approval-connection-check.png",
        import.meta.url,
      ),
    ),
    (await win.webContents.capturePage()).toPNG(),
  );
  await click("open-connection-settings");
  assert.equal(
    await page("document.getElementById('connection-panel').open"),
    true,
  );
  service.connection.public = connected;
  await until(
    "document.getElementById('approval-blocker').hidden && !document.getElementById('approve').disabled",
  );
  await click("approve");
  await until(
    "!document.getElementById('board-image').hidden && !document.querySelector('#questions button').disabled",
  );
  await service.idle();
  const view = await service.view();
  assert.equal("predictionScores" in view.publicRound, false);
  assert.equal("targets" in view.publicRound, false);
  assert.ok(adapter.calls.find((c) => c.kind === "predict_board").hasImage);
  let savedComment = false;
  async function evaluate() {
    await until(
      "!document.getElementById('board-image').hidden && !document.querySelector('#questions button').disabled",
    );
    await service.idle();
    const s = await state(),
      run = s.runs.at(-1),
      round = s.rounds.find((r) => r.id === run.currentRoundId);
    assert.ok(round.predictionId);
    const scores = predictRule(fixtureRule, round.features);
    await page(
      `${JSON.stringify(scores)}.forEach((score,row)=>document.querySelectorAll('#questions .options')[row].querySelectorAll('button')[score-1].click())`,
    );
    await value("note", "회차 메모 보존");
    if (!savedComment) {
      await value("experiment-comment", "맵을 키워 비교할 개인 메모");
      await page(
        "document.getElementById('experiment-comment').dispatchEvent(new Event('input'))",
      );
      await click("save-comment");
      await until(
        "document.getElementById('comment-status').textContent.includes('저장됨')",
      );
      assert.equal(
        await page("document.querySelectorAll('#questions .selected').length"),
        4,
      );
      assert.equal(
        await page("document.getElementById('note').value"),
        "회차 메모 보존",
      );
      savedComment = true;
      const gap = await page(
        "(()=>{const b=document.querySelectorAll('#questions .options button');return b[5].getBoundingClientRect().left-b[4].getBoundingClientRect().right})()",
      );
      assert.ok(gap >= 12);
      await page(
        "document.querySelector('.evaluation').scrollIntoView();new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))",
      );
      await until(
        "document.getElementById('board-image').complete && document.getElementById('board-image').naturalWidth > 0",
      );
      const bounds = await page(
        "(()=>{const r=document.getElementById('board-image').getBoundingClientRect();return {x:Math.ceil(r.x),y:Math.ceil(r.y),width:Math.floor(r.width),height:Math.floor(r.height)}})()",
      );
      const bitmap = (await win.webContents.capturePage(bounds)).toBitmap();
      let visibleArrowPixels = 0;
      for (let i = 0; i < bitmap.length; i += 4)
        if (bitmap[i] > 190 && bitmap[i + 1] > 190 && bitmap[i + 2] > 190)
          visibleArrowPixels++;
      assert.ok(
        visibleArrowPixels > 10,
        "사람에게 제시한 화면에 화살이 실제로 보여야 합니다.",
      );
      await writeFile(
        path.join(directory, "learning-evaluation.png"),
        (await win.webContents.capturePage()).toPNG(),
      );
    }
    await click("evaluate");
    for (let i = 0; i < 250; i++) {
      await service.idle();
      const next = await state();
      if (next.runs.at(-1).status !== "running") break;
      await delay(60);
    }
    const after = await state();
    assert.notEqual(
      after.runs.at(-1).status,
      "failed",
      after.runs.at(-1).error,
    );
    await delay(750);
    if ((await state()).runs.at(-1).status === "awaiting_request") {
      await click("request-next");
      await until(
        "!!document.getElementById('board-image').getAttribute('src') && !document.getElementById('board-image').hidden",
      );
      await service.idle();
    }
  }
  for (let i = 0; i < 35 && !(await state()).activeRuleId; i++)
    await evaluate();
  assert.ok((await state()).activeRuleId, "실제 특징을 사용한 규칙 채택 경로");
  await click("end-run");
  await until(
    "document.getElementById('work-status').textContent.includes('단계 종료')",
  );
  await value("kind", "target_tuning");
  await page(
    "document.getElementById('kind').dispatchEvent(new Event('change'))",
  );
  await click("prepare");
  await until("!document.getElementById('approval-actions').hidden");
  await click("approve");
  await evaluate();
  await click("end-run");
  await until(
    "document.getElementById('work-status').textContent.includes('단계 종료')",
  );
  await value("kind", "validation");
  await page(
    "document.getElementById('kind').dispatchEvent(new Event('change'))",
  );
  await click("prepare");
  await until("!document.getElementById('approval-actions').hidden");
  await click("approve");
  for (let i = 0; i < 4; i++) await evaluate();
  await until("!document.getElementById('confirm-actions').hidden");
  assert.equal((await state()).confirmed, null);
  await click("confirm-logic");
  await until("!document.getElementById('export-profile').disabled");
  await until(
    "document.getElementById('report-summary').textContent.includes('최종 확정 완료')",
  );
  const profile = await service.exportProfile(service.selectedId);
  await writeFile(
    path.join(directory, "confirmed-profile.json"),
    JSON.stringify(profile, null, 2),
  );
  const engine = await createPlacementEngine(
      fileURLToPath(new URL("../../", import.meta.url)),
    ),
    manager = new ProfileManager(
      path.join(directory, "editor-fixture"),
      engine,
    );
  const inspection = await manager.inspect(profile);
  assert.equal(inspection.review.pass, true);
  assert.equal((await manager.status()).active, null);
  await assert.rejects(manager.apply("wrong-review"), /승인/);
  await manager.apply(inspection.review.hash);
  const generated = await manager.generate(profile.targets);
  assert.ok(generated.stage.arrows.length > 0);
  assert.equal(generated.targetMet, true);
  await assert.rejects(manager.generate([1, 1, 1, 1]), /검증/);
  await page(
    "document.getElementById('results-panel').scrollIntoView();new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))",
  );
  await writeFile(
    path.join(directory, "learning-report.png"),
    (await win.webContents.capturePage()).toPNG(),
  );
  await win.webContents.reload();
  await new Promise((resolve) =>
    win.webContents.once("did-finish-load", resolve),
  );
  await until(
    "document.getElementById('experiment-comment').value.includes('개인 메모')",
  );
  assert.ok(
    (await state()).rounds.every((r) => !r.evaluation || r.predictionId),
  );
  console.log(
    "LEARNING_SMOKE:" +
      JSON.stringify({
        directory,
        approval: true,
        realGodot: true,
        realImages: true,
        fixtureLlm: true,
        ruleAdoption: true,
        validation: true,
        separateConfirmation: true,
        profileInspection: true,
        profileApplication: true,
        productionGeneration: true,
        persistence: true,
      }),
  );
}
