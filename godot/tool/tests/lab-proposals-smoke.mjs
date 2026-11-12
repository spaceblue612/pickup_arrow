import assert from "node:assert/strict";
import { app, BrowserWindow, ipcMain } from "electron";
import { fileURLToPath } from "node:url";
import { writeFile, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { makePlan } from "../lab/domain/experiment.mjs";
import { learningProgress } from "../lab/domain/learning-progress.mjs";

async function start() {
  const fixture = {
    id: "proposal-display-test",
    revision: 1,
    name: "규칙 결과 표시 검사",
    status: "paused",
    config: {
      width: 30,
      height: 20,
      density: 40,
      uniformity: 0,
      minLength: 2,
      maxLength: 8,
    },
    allowed: { prepare: true },
    connection: {},
    experiments: [],
    rules: [],
    runs: [
      {
        id: "run",
        plan: {
          scope: { width: [30, 30], height: [20, 20] },
          rulePolicy: { minTraining: 4, minComparison: 2 },
        },
      },
    ],
    rounds: Array.from({ length: 40 }, (_, i) => ({
      runId: "run",
      role: i % 3 === 0 ? "comparison" : "training",
      evaluation: { scores: [1, 4, 4, 3] },
      features: { sample: 1 },
      recipe: {
        config: {
          width: i < 20 ? 20 : 30,
          height: 20,
          density: 40,
          uniformity: 0,
          minLength: 2,
          maxLength: 8,
        },
      },
    })),
    proposals: Array.from({ length: 20 }, (_, i) => ({
      id: String(i),
      decision: "retained",
      reason: i === 19 ? "기준 대비 개선 근거 부족" : "학습·비교 자료 부족",
      summary:
        "사람 평가와 맵 특징의 관계를 비교했습니다.\n".repeat(50) +
        "<b>분석 원문</b>",
      newBehaviors: ["몸통 흐름을 다르게 배치하는 방법을 검토합니다."],
    })),
  };
  fixture.proposals.at(-1).metrics = {
    before: [0.57, 0.43, 0.86, 1.14].map((mae) => ({ mae })),
    after: [0.57, 0.43, 1.14, 0.86].map((mae) => ({ mae })),
  };
  fixture.learningProgress = learningProgress(fixture, fixture.runs[0]);
  const directory = await mkdtemp(path.join(os.tmpdir(), "lab-proposals-"));
  app.setPath("userData", directory);
  app.disableHardwareAcceleration();
  const timeout = setTimeout(() => {
    console.error("화면 검사 시간 초과");
    app.exit(1);
  }, 30000);
  await app.whenReady();
  ipcMain.handle("lab:load", () => ({ ok: true, value: fixture }));
  ipcMain.handle("lab:command", (_event, name, payload) => {
    try {
      assert.equal(name, "prepare");
      makePlan(fixture, payload, { model: "fixture-model" });
      return { ok: true, value: fixture };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });
  const win = new BrowserWindow({
    width: 1400,
    height: 1400,
    show: true,
    webPreferences: {
      preload: fileURLToPath(new URL("../lab/preload.cjs", import.meta.url)),
    },
  });
  const errors = [];
  win.webContents.on("console-message", (_event, level, message) => {
    if (level === 3) errors.push(message);
  });
  try {
    await win.loadFile(
      fileURLToPath(new URL("../lab/index.html", import.meta.url)),
    );
    const page = (code) => win.webContents.executeJavaScript(code);
    const waitFor = async (code) => {
      for (let i = 0; i < 80; i++) {
        if (await page(code)) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw Error("화면 대기 실패: " + code);
    };
    await waitFor("document.querySelectorAll('.proposal-card').length === 20");
    assert.match(
      await page("document.getElementById('learning-progress').innerText"),
      /40개[\s\S]*20개[\s\S]*예측 규칙이 없어도/,
    );
    assert.equal(
      await page("document.querySelectorAll('.score-column').length"),
      20,
    );
    assert.match(
      await page("document.getElementById('rule-status').innerText"),
      /예측 규칙은 아직 채택되지 않았지만[\s\S]*개선 근거 부족/,
    );
    assert.equal(
      await page("document.querySelector('.proposal-card h3').textContent"),
      "제안 20 · 규칙 채택 안 됨",
    );
    assert.equal(
      await page(
        "document.querySelectorAll('.proposal-card details[open]').length",
      ),
      0,
    );
    assert.equal(
      await page("document.querySelector('.proposal-card p').textContent"),
      "판단 이유: 기준 대비 개선 근거 부족",
    );
    assert.equal(
      await page("document.querySelector('.proposal-card details p b')"),
      null,
    );
    await page(`document.getElementById('proposals').parentElement.open = true;
    document.querySelector('.proposal-card details').open = true;
    document.querySelector('.proposal-card').scrollIntoView({block:'start'});`);
    await new Promise((resolve) => setTimeout(resolve, 900));
    assert.equal(
      await page("document.querySelector('.proposal-card details').open"),
      true,
    );
    assert.equal(
      await page(
        "getComputedStyle(document.querySelector('.proposal-card details p')).whiteSpace",
      ),
      "pre-wrap",
    );
    assert.equal(
      await page("document.documentElement.scrollWidth > innerWidth"),
      false,
    );
    await page(
      "document.querySelector('.proposal-card details').open = false; document.getElementById('learning-progress').scrollIntoView({block:'start'});",
    );
    await new Promise((resolve) => setTimeout(resolve, 250));
    await writeFile(
      fileURLToPath(
        new URL("../docs/placement-lab/learning-progress.png", import.meta.url),
      ),
      (await win.webContents.capturePage()).toPNG(),
    );
    assert.match(
      await page("document.getElementById('learning-progress').innerText"),
      /악화 0.28점/,
    );
    await page(
      "document.getElementById('learning-progress').scrollIntoView({block:'start'});",
    );
    win.setSize(780, 1250);
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.equal(
      await page("document.documentElement.scrollWidth > innerWidth"),
      false,
    );
    await page(
      "document.getElementById('kind').value = 'validation'; document.getElementById('prepare').click();",
    );
    await waitFor(
      "document.getElementById('error').textContent.includes('평가 개수가 부족해서 막힌 상태는 아닙니다')",
    );
    assert.match(
      await page("document.getElementById('error').textContent"),
      /예측이 나아졌다는 근거가 부족/,
    );
    assert.equal(
      await page(
        "getComputedStyle(document.getElementById('error')).whiteSpace",
      ),
      "pre-wrap",
    );
    await new Promise((resolve) => setTimeout(resolve, 250));
    await writeFile(
      fileURLToPath(
        new URL(
          "../docs/placement-lab/rule-readiness-message.png",
          import.meta.url,
        ),
      ),
      (await win.webContents.capturePage()).toPNG(),
    );
    fixture.rules = [{ id: "rule-1", scope: fixture.runs[0].plan.scope }];
    fixture.activeRuleId = "rule-1";
    fixture.learningProgress = learningProgress(fixture, fixture.runs[0]);
    fixture.revision++;
    await waitFor(
      "document.getElementById('rule-status').textContent.includes('예측 규칙이 준비')",
    );
    assert.match(
      await page("document.getElementById('rule-status').innerText"),
      /예측 점수는 참고 지표/,
    );
    assert.deepEqual(errors, []);
    console.log(
      "LAB_PROPOSALS_SMOKE: PASS (20개 제안, 요약, 줄바꿈, 접기 유지, 규칙 채택 상태)",
    );
  } finally {
    clearTimeout(timeout);
    win.destroy();
    await rm(directory, { recursive: true, force: true });
    app.quit();
  }
}
void start().catch((error) => {
  console.error(error);
  app.exit(1);
});
