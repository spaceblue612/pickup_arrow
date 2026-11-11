import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export async function runFlowLabSmoke(win, service, directory) {
  const page = (code) => win.webContents.executeJavaScript(code);
  async function until(code, timeout = 30000) {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      if (await page(code)) return;
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    throw Error(
      `화면 대기 실패: ${code}\n${await page("document.body.innerText")}`,
    );
  }
  const click = (id) =>
    page(`document.getElementById(${JSON.stringify(id)}).click()`);
  const value = (id, v) =>
    page(
      `document.getElementById(${JSON.stringify(id)}).value=${JSON.stringify(String(v))}`,
    );
  await until("!document.getElementById('create').disabled");
  assert.equal(await page("typeof require"), "undefined");
  await click("create");
  await until("!document.getElementById('compare').disabled", 60000);
  assert.equal((await service.view()).pool.candidates.length, 8);
  await value("requested", 3);
  await click("compare");
  await until("!document.getElementById('rating-form').hidden");
  assert.equal(await page("document.querySelectorAll('.board svg').length"), 2);
  assert.equal(await page("document.getElementById('result').hidden"), true);
  assert.equal(
    await page("document.getElementById('save-rating').disabled"),
    true,
  );
  assert.equal(await page("document.getElementById('create').disabled"), true);
  assert.equal(
    await page("document.getElementById('go-rating').hidden"),
    false,
  );
  assert.ok(
    await page(
      "document.getElementById('workflow-status').textContent.includes('평가 대기')",
    ),
  );
  const originalId = (await service.view()).trial.id;
  await win.reload();
  await until(
    "!document.getElementById('rating-form').hidden && !document.getElementById('skip').disabled",
  );
  assert.equal((await service.view()).trial.id, originalId);
  await page(
    "document.getElementById('comparison').scrollIntoView({block:'start'})",
  );
  await new Promise((resolve) => setTimeout(resolve, 150));
  const screenshot = fileURLToPath(
    new URL("../docs/placement-lab/near-flow-experiment.png", import.meta.url),
  );
  await writeFile(screenshot, (await win.webContents.capturePage()).toPNG());
  await page(
    `document.querySelector('input[name="delta"][value="2"]').click()`,
  );
  await value("note", "같이 흐르는 느낌이 늘었습니다. <b>문자 그대로 저장</b>");
  await click("save-rating");
  await until(
    "!document.getElementById('result').hidden && !document.getElementById('compare').disabled",
  );
  assert.equal(await page("document.querySelector('#result b')===null"), true);
  const data = await service.exportData();
  assert.equal(data.trials.length, 1);
  assert.equal(data.trials[0].evaluation.delta, 2);
  assert.equal(data.pools[0].candidates.length, 8);
  assert.ok(
    data.pools[0].candidates.every(
      (candidate) => candidate.analysis.has_complete_solution,
    ),
  );
  assert.equal(
    await page("document.documentElement.scrollWidth <= window.innerWidth"),
    true,
  );
  assert.equal(
    await page("document.getElementById('next-experiment').disabled"),
    false,
  );
  assert.equal(
    await page("document.getElementById('next-actions').hidden"),
    false,
  );
  assert.equal(
    await page(
      "(()=>{const r=document.getElementById('next-experiment').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})()",
    ),
    true,
  );
  await writeFile(
    fileURLToPath(
      new URL("../docs/placement-lab/near-flow-next.png", import.meta.url),
    ),
    (await win.webContents.capturePage()).toPNG(),
  );
  await click("next-experiment");
  await until(
    "!document.getElementById('rating-form').hidden && !document.getElementById('skip').disabled",
    60000,
  );
  assert.equal((await service.view()).pool.seed, 50);
  assert.equal(await page("document.getElementById('runs').value"), "70");
  await click("skip");
  await until("!document.getElementById('next-experiment').disabled");
  // Return to the first saved comparison to test a different request on its fixed pool.
  await page(
    `window.flowLab.command('open',${JSON.stringify({ poolId: data.pools[0].id, trialId: originalId })})`,
  );
  await win.reload();
  await until("!document.getElementById('compare').disabled");
  await value("requested", -3);
  await click("compare");
  await until("!document.getElementById('rating-form').hidden");
  await click("skip");
  await until(
    "!document.getElementById('result').hidden && !document.getElementById('compare').disabled",
  );
  assert.equal((await service.view()).trial.evaluation.skipped, true);
  // A fixed review uses unseen pools, freezes controls, and updates numerical progress.
  await click("review-start");
  await until(
    "!document.getElementById('review-stop').hidden && !document.getElementById('review-stop').disabled",
    60000,
  );
  let reviewView = await service.view();
  assert.equal(reviewView.review.slots.length, 30);
  assert.equal(await page("document.getElementById('runs').disabled"), true);
  for (let attempt = 0; attempt < 4 && !reviewView.trial?.reviewId; attempt++) {
    await click("review-next");
    await until("!document.getElementById('review-stop').disabled", 60000);
    reviewView = await service.view();
  }
  assert.ok(
    reviewView.trial?.reviewId,
    "실제 생성 판으로 검증 평가를 준비한다",
  );
  const reviewId = reviewView.review.id;
  await page(
    `document.querySelector('input[name="delta"][value="0"]').click()`,
  );
  await click("save-rating");
  await until("!document.getElementById('review-next').disabled");
  reviewView = await service.view();
  assert.ok(reviewView.reviewReport.candidate.known > 0);
  assert.equal(reviewView.reviewReport.verdict, "insufficient");
  await win.reload();
  await until("!document.getElementById('review-next').disabled");
  assert.equal((await service.view()).review.id, reviewId);
  assert.equal(await page("document.getElementById('runs').disabled"), true);
  win.setContentSize(1480, 980);
  await page(
    "document.getElementById('assessment-panel').scrollIntoView({block:'start'})",
  );
  await new Promise((resolve) => setTimeout(resolve, 150));
  await writeFile(
    fileURLToPath(
      new URL(
        "../docs/placement-lab/near-flow-assessment.png",
        import.meta.url,
      ),
    ),
    (await win.webContents.capturePage()).toPNG(),
  );
  await click("review-stop");
  await until(
    "document.getElementById('review-stop').hidden && !document.getElementById('review-start').disabled",
  );
  assert.equal((await service.view()).review.status, "stopped");
  win.setContentSize(1000, 760);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(
    await page("document.documentElement.scrollWidth <= window.innerWidth"),
    true,
  );
  const finalData = await service.exportData();
  console.log(
    "FLOW_LAB_SMOKE",
    JSON.stringify({
      directory,
      screenshot,
      pools: finalData.pools.length,
      trials: finalData.trials.length,
      nextWithoutChangingWeights: true,
      fixedReview: true,
      numericalAssessment: true,
      persistence: true,
      solvable: true,
    }),
  );
}
