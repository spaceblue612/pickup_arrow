import assert from "node:assert/strict";
import { app, BrowserWindow, ipcMain } from "electron";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LabStore } from "../lab/store.mjs";
import { LearningService } from "../lab/service.mjs";
import { createBoardRenderer } from "../lab/board-scene.mjs";
import {
  FixtureAdapter,
  fixtureConnection,
  fixtureEngine,
} from "./learning-fixture.mjs";

app.on("window-all-closed", () => {});
async function start() {
  const directory = await mkdtemp(path.join(tmpdir(), "directional-lab-"));
  app.setPath("userData", path.join(directory, "profile"));
  app.disableHardwareAcceleration();
  const timeout = setTimeout(() => {
    console.error("방향 조절 화면 검사 시간 초과");
    app.exit(1);
  }, 45000);
  await app.whenReady();
  const renderer = createBoardRenderer(BrowserWindow),
    adapter = new FixtureAdapter();
  const service = await new LearningService({
    store: new LabStore(directory),
    adapter,
    engine: fixtureEngine(),
    renderBoard: (stage) => renderer.render(stage),
    connection: { public: () => fixtureConnection },
  }).init();
  await service.command("create", {
    name: "방향 조절 화면 검사",
    config: {
      width: 12,
      height: 10,
      density: 40,
      uniformity: 50,
      minLength: 2,
      maxLength: 8,
    },
  });
  for (const [channel, operation] of [
    ["load", () => service.view()],
    ["command", (name, input) => service.command(name, input)],
  ])
    ipcMain.handle("lab:" + channel, async (_event, ...args) => {
      try {
        return { ok: true, value: await operation(...args) };
      } catch (error) {
        return { ok: false, error: error.message };
      }
    });
  const win = new BrowserWindow({
    width: 1500,
    height: 1100,
    show: true,
    webPreferences: {
      preload: fileURLToPath(new URL("../lab/preload.cjs", import.meta.url)),
    },
  });
  const page = (code) => win.webContents.executeJavaScript(code);
  const waitFor = async (code) => {
    for (let i = 0; i < 160; i++) {
      if (await page(code)) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw Error(
      "화면 대기 실패: " +
        code +
        "\n" +
        (await page("document.body.innerText")),
    );
  };
  const click = async (id) => {
    await page(`document.getElementById(${JSON.stringify(id)}).click()`);
  };
  const value = async (id, text) =>
    page(
      `document.getElementById(${JSON.stringify(id)}).value = ${JSON.stringify(text)}; document.getElementById(${JSON.stringify(id)}).dispatchEvent(new Event('change', { bubbles: true }));`,
    );
  async function evaluate(
    scores,
    direction = "unsure",
    acceptance = "unsure",
    expectNext = true,
  ) {
    await waitFor(
      "!!document.getElementById('board-image').getAttribute('src') && !document.getElementById('questions').querySelector('button').disabled",
    );
    const before = (await service.view()).publicRound.id;
    await page(
      `${JSON.stringify(scores)}.forEach((score, i) => document.querySelectorAll('#questions .options')[i].querySelectorAll('button')[score - 1].click());`,
    );
    if (direction !== "unsure")
      await page(
        `document.querySelector('#direction-options [data-direction="${direction}"]').click()`,
      );
    else await value("direction", direction);
    await value("acceptance", acceptance);
    await click("evaluate");
    await waitFor(
      `!document.getElementById('board-image').getAttribute('src') || currentRoundId !== ${JSON.stringify(before)}`,
    );
    await service.idle();
    if (expectNext) {
      await waitFor("data.run.status === 'awaiting_request'");
      await click("request-next");
      await waitFor(
        `currentRoundId !== null && currentRoundId !== ${JSON.stringify(before)}`,
      );
    }
  }
  try {
    await win.loadFile(
      fileURLToPath(new URL("../lab/index.html", import.meta.url)),
    );
    await waitFor(
      "data.id !== null && Number.isInteger(data.revision) && !document.getElementById('prepare').disabled",
    );
    assert.match(
      await page("document.querySelector('h1').textContent"),
      /판을 평가하고/,
    );
    assert.equal(await page("document.querySelectorAll('.intro p').length"), 0);
    assert.equal(
      await page(
        "document.getElementById('plan-intro') === null && document.getElementById('rating-hint') === null",
      ),
      true,
    );
    await value("kind", "target_tuning");
    assert.equal(
      await page("document.getElementById('direction-label').hidden"),
      false,
    );
    assert.equal(
      await page("document.getElementById('acceptance-label').hidden"),
      false,
    );
    await value("kind", "exploration");
    assert.equal(
      await page("document.getElementById('direction-label').hidden"),
      true,
    );
    await click("prepare");
    await waitFor("!document.getElementById('approval-actions').hidden");
    await click("approve");
    await waitFor("currentRoundId !== null");
    assert.equal(
      await page("document.getElementById('direction-label').hidden"),
      true,
    );
    assert.equal(
      await page("document.getElementById('acceptance-label').hidden"),
      true,
    );
    assert.equal(
      await page("document.getElementById('rating-details').offsetHeight > 0"),
      true,
    );
    const callsBeforeSelection = adapter.calls.length;
    await value("kind", "target_tuning");
    await new Promise((resolve) => setTimeout(resolve, 850));
    assert.equal(
      await page("document.getElementById('direction-label').hidden"),
      false,
    );
    assert.equal(
      await page("document.getElementById('acceptance-label').hidden"),
      false,
    );
    assert.equal(
      await page("document.getElementById('evaluate').disabled"),
      false,
    );
    assert.match(
      await page("document.getElementById('evaluate').textContent"),
      /변경 조건 반영/,
    );
    assert.equal(
      adapter.calls.length,
      callsBeforeSelection,
      "선택 변경만으로 호출하지 않음",
    );
    await value("kind", "reinforcement");
    assert.equal(
      await page("document.getElementById('direction-label').hidden"),
      true,
    );
    assert.equal(
      await page("document.getElementById('acceptance-label').hidden"),
      true,
    );
    await value("kind", "exploration");
    assert.equal(
      await page("document.getElementById('board-image').hidden"),
      false,
    );
    await click("end-run");
    await waitFor("currentRoundId === null");
    await value("kind", "target_tuning");
    await value("scope-density-min", "20");
    await value("scope-density-max", "80");
    await value("scope-uniformity-min", "20");
    await value("scope-uniformity-max", "80");
    await click("prepare");
    await waitFor("!document.getElementById('approval-actions').hidden");
    assert.match(
      await page("document.getElementById('brief-plan').textContent"),
      /한 속성씩 변경/,
    );
    assert.equal((await service.state()).rules.length, 0);
    await click("approve");
    await waitFor("!document.getElementById('tuning-comparison').hidden");
    const first = (await service.state()).rounds.at(-1);
    const callsBeforePause = adapter.calls.length;
    await click("pause");
    await waitFor("data.run.status === 'paused'");
    assert.equal(
      await page("document.getElementById('resume-evaluation').hidden"),
      false,
    );
    assert.equal(
      await page("document.getElementById('evaluate').disabled"),
      true,
    );
    assert.equal(
      await page("document.getElementById('board-image').hidden"),
      false,
    );
    assert.equal(
      await page(
        "document.querySelectorAll('#questions button:not(:disabled)').length",
      ),
      0,
    );
    await page(
      "document.querySelector('.evaluation').scrollIntoView({block:'end'});",
    );
    await new Promise((resolve) => setTimeout(resolve, 200));
    await writeFile(
      fileURLToPath(
        new URL("../docs/placement-lab/paused-evaluation.png", import.meta.url),
      ),
      (await win.webContents.capturePage()).toPNG(),
    );
    await click("resume-evaluation");
    await waitFor("data.run.status === 'awaiting_human'");
    assert.equal((await service.view()).publicRound.id, first.id);
    assert.equal(
      adapter.calls.length,
      callsBeforePause,
      "현재 판 재개는 추가 생성·호출 없음",
    );
    assert.equal(
      await page("document.getElementById('direction').disabled"),
      true,
    );
    await evaluate([1, 1, 1, 1]);
    assert.match(
      await page("document.getElementById('tuning-change').textContent"),
      /→/,
    );
    assert.equal(
      await page("document.getElementById('rating-details').tagName"),
      "SECTION",
    );
    assert.equal(
      await page(
        "document.querySelectorAll('#direction-options button:not(:disabled)').length",
      ),
      3,
    );
    assert.equal(
      await page(
        "document.getElementById('direction-options').getBoundingClientRect().top > document.getElementById('rating-details').getBoundingClientRect().bottom",
      ),
      true,
    );
    await page(
      "document.querySelector('#direction-options [data-direction=closer]').click()",
    );
    assert.equal(
      await page("document.getElementById('evaluate').disabled"),
      false,
    );
    assert.equal(
      await page(
        "document.querySelector('#direction-options [data-direction=closer]').getAttribute('aria-pressed')",
      ),
      "true",
    );
    await page(
      "document.querySelector('.evaluation').scrollIntoView({block:'start'});",
    );
    await new Promise((resolve) => setTimeout(resolve, 250));
    await writeFile(
      fileURLToPath(
        new URL(
          "../docs/placement-lab/directional-judgment.png",
          import.meta.url,
        ),
      ),
      (await win.webContents.capturePage()).toPNG(),
    );
    await value("kind", "exploration");
    assert.equal(
      await page("document.getElementById('direction-label').hidden"),
      true,
    );
    assert.equal(
      await page("document.getElementById('acceptance-label').hidden"),
      true,
    );
    assert.equal(
      await page("document.getElementById('evaluate').disabled"),
      false,
    );
    assert.match(
      await page("document.getElementById('evaluate').textContent"),
      /변경 조건 반영/,
    );
    await value("kind", "target_tuning");
    assert.equal(
      await page("document.getElementById('direction-label').hidden"),
      false,
    );
    const second = (await service.state()).rounds.at(-1);
    assert.equal(second.seed, first.seed);
    await evaluate([3, 3, 3, 3], "farther");
    assert.equal(
      (await service.view()).tuningComparison.referenceId,
      first.id,
      "점수보다 사람 판단 우선",
    );
    const third = (await service.state()).rounds.at(-1);
    assert.notDeepEqual(third.recipe, second.recipe);
    await evaluate([1, 1, 1, 1], "closer");
    assert.equal((await service.view()).tuningComparison.referenceId, third.id);
    await page(
      "document.getElementById('tuning-reference').open = true; document.getElementById('tuning-comparison').scrollIntoView({block:'center'});",
    );
    await new Promise((resolve) => setTimeout(resolve, 250));
    await writeFile(
      fileURLToPath(
        new URL(
          "../docs/placement-lab/directional-comparison.png",
          import.meta.url,
        ),
      ),
      (await win.webContents.capturePage()).toPNG(),
    );
    await page(
      "document.getElementById('directional-progress').scrollIntoView({block:'start'});",
    );
    await new Promise((resolve) => setTimeout(resolve, 250));
    await writeFile(
      fileURLToPath(
        new URL(
          "../docs/placement-lab/directional-progress.png",
          import.meta.url,
        ),
      ),
      (await win.webContents.capturePage()).toPNG(),
    );
    const calls = adapter.calls.length;
    await evaluate([], "closer", "yes", false);
    await waitFor(
      "data.run.status === 'awaiting_request' && !document.getElementById('next-request-panel').hidden",
    );
    assert.equal(
      adapter.calls.length,
      calls,
      "적합함 저장만으로 추가 호출하지 않음",
    );
    assert.equal((await service.state()).rules.length, 0);
    assert.equal(
      await page("document.getElementById('error').textContent"),
      "",
    );
    const accepted = (await service.state()).rounds.at(-1);
    assert.equal(accepted.evaluation.acceptance, "yes");
    await value("target-2", "4");
    for (const [key, range] of Object.entries({
      width: [14, 14],
      height: [12, 12],
      density: [20, 60],
      uniformity: [0, 40],
      minLength: [2, 3],
      maxLength: [5, 6],
    })) {
      await value(`scope-${key}-min`, String(range[0]));
      await value(`scope-${key}-max`, String(range[1]));
    }
    for (const [key, valueNumber] of Object.entries({
      rounds: 7,
      calls: 40,
      generations: 12,
      candidates: 2,
      seconds: 600,
      retries: 1,
    }))
      await value(`limit-${key}`, String(valueNumber));
    assert.equal(
      await page("document.getElementById('condition-draft-status').hidden"),
      false,
    );
    assert.match(
      await page(
        "document.getElementById('condition-draft-status').textContent",
      ),
      /3 \/ 3 \/ 3 \/ 3.*3 \/ 3 \/ 4 \/ 3/,
    );
    await value("next-request-note", "경로 추적 부담을 한 단계 높여 보강");
    await page(
      "document.getElementById('scope-config').parentElement.open = true; document.getElementById('work-panel').scrollIntoView({block:'start'});",
    );
    await new Promise((resolve) => setTimeout(resolve, 200));
    await writeFile(
      fileURLToPath(
        new URL("../docs/placement-lab/condition-draft.png", import.meta.url),
      ),
      (await win.webContents.capturePage()).toPNG(),
    );
    await click("request-next");
    await waitFor("!document.getElementById('approval-actions').hidden");
    assert.equal(
      adapter.calls.length,
      calls,
      "변경 브리핑 준비만으로 생성하지 않음",
    );
    await click("approve");
    await waitFor("currentRoundId !== null");
    assert.deepEqual(
      (await service.state()).rounds.at(-1).targets,
      [3, 3, 4, 3],
    );
    assert.equal((await service.view()).tuningComparison.referenceId, null);
    assert.deepEqual((await service.view()).publicRound.grid, [14, 12]);
    assert.deepEqual((await service.view()).run.plan.limits, {
      rounds: 7,
      calls: 40,
      generations: 12,
      candidates: 2,
      seconds: 600,
      retries: 1,
    });
    const changedInput = adapter.calls
      .filter((call) => call.kind === "adjust_target")
      .at(-1).input;
    assert.deepEqual(changedInput.targets, [3, 3, 4, 3]);
    assert.deepEqual(changedInput.scope.uniformity, [0, 40]);
    assert.equal(
      await page("document.getElementById('direction').disabled"),
      true,
    );
    assert.equal(
      await page("document.getElementById('next-target-2') === null"),
      true,
    );
    assert.deepEqual(
      (await service.state()).rounds.find((row) => row.id === accepted.id)
        .targets,
      [3, 3, 3, 3],
    );
    assert.match(
      await page("document.getElementById('tuning-intent').textContent"),
      /경로 추적 부담 4점/,
    );
    await evaluate([2, 2, 3, 2], "closer", "yes", false);
    await waitFor("!document.getElementById('next-request-panel').hidden");
    await page(
      "document.getElementById('next-request-panel').scrollIntoView({block:'center'});",
    );
    await new Promise((resolve) => setTimeout(resolve, 250));
    await writeFile(
      fileURLToPath(
        new URL(
          "../docs/placement-lab/continuous-request.png",
          import.meta.url,
        ),
      ),
      (await win.webContents.capturePage()).toPNG(),
    );
    await click("end-tuning");
    await waitFor("data.run.status === 'ended'");
    assert.equal((await service.view()).run.endReason, "user_ended");
    await service.command("create", {
      name: "후보 소진 종료 표시 검사",
      config: {
        width: 12,
        height: 10,
        density: 40,
        uniformity: 50,
        minLength: 2,
        maxLength: 8,
      },
    });
    await waitFor(
      "document.getElementById('experiment-status').textContent.includes('후보 소진 종료 표시 검사')",
    );
    await value("kind", "target_tuning");
    await click("prepare");
    await waitFor("!document.getElementById('approval-actions').hidden");
    await click("approve");
    await evaluate([3, 3, 3, 3], "unsure", "unsure", false);
    await waitFor("data.run.status === 'awaiting_request'");
    await click("request-next");
    await waitFor(
      "document.getElementById('run-notice').textContent.includes('다음 조건 대기 · 현재 조건의 조절 후보 없음')",
    );
    assert.match(
      await page("document.getElementById('empty-board').textContent"),
      /현재 범위[\s\S]*설정 변경/,
    );
    assert.equal(
      await page(
        "document.getElementById('progress').textContent.includes('사람 평가를 기다립니다')",
      ),
      false,
    );
    await page(
      "document.getElementById('run-notice').scrollIntoView({block:'center'});",
    );
    await new Promise((resolve) => setTimeout(resolve, 250));
    await writeFile(
      fileURLToPath(
        new URL(
          "../docs/placement-lab/directional-stopped.png",
          import.meta.url,
        ),
      ),
      (await win.webContents.capturePage()).toPNG(),
    );
    await service.command("create", {
      name: "목표 변경 뒤 저장 동작 검사",
      config: {
        width: 12,
        height: 10,
        density: 40,
        uniformity: 50,
        minLength: 2,
        maxLength: 8,
      },
    });
    await waitFor(
      "document.getElementById('experiment-status').textContent.includes('목표 변경 뒤 저장 동작 검사')",
    );
    await value("kind", "target_tuning");
    for (const [i, target] of [2, 5, 2, 4].entries())
      await value("target-" + i, String(target));
    await click("prepare");
    await waitFor("!document.getElementById('approval-actions').hidden");
    await click("approve");
    await waitFor("currentRoundId !== null");
    const oldFrame = (await service.view()).publicRound;
    const oldCalls = adapter.calls.length;
    for (const [i, target] of [4, 1, 2, 4].entries())
      await value("target-" + i, String(target));
    assert.match(
      await page("document.getElementById('evaluation-state').textContent"),
      /변경값 반영 대기/,
    );
    assert.equal(
      await page("document.getElementById('evaluate').disabled"),
      false,
    );
    await page(
      "document.querySelector('.evaluation').scrollIntoView({block:'end'});",
    );
    await new Promise((resolve) => setTimeout(resolve, 200));
    await writeFile(
      fileURLToPath(
        new URL(
          "../docs/placement-lab/evaluation-condition-pending.png",
          import.meta.url,
        ),
      ),
      (await win.webContents.capturePage()).toPNG(),
    );
    await click("evaluate");
    await waitFor("!document.getElementById('approval-actions').hidden");
    assert.match(
      await page("document.getElementById('evaluation-state').textContent"),
      /시작 승인 대기/,
    );
    assert.equal(
      adapter.calls.length,
      oldCalls,
      "변경 반영 클릭만으로 생성하지 않음",
    );
    assert.equal(
      (await service.state()).rounds.find((row) => row.id === oldFrame.id)
        .omittedReason,
      "condition_change",
    );
    await click("approve");
    await waitFor("currentRoundId !== null");
    assert.deepEqual(
      (await service.view()).tuningComparison.targets,
      [4, 1, 2, 4],
    );
    assert.equal((await service.view()).tuningComparison.referenceId, null);
    await evaluate([4, 1, 2, 4], "unsure", "yes", false);
    await waitFor("data.run.status === 'awaiting_request'");
    assert.match(
      await page("document.getElementById('evaluation-state').textContent"),
      /평가 저장 완료.*다음 조건 요청 대기/,
    );
    console.log(
      "DIRECTIONAL_TUNING_SMOKE: PASS (적합도 저장 후 대기, 상향 목표 요청, 조건별 기록, 명시적 종료)",
    );
  } finally {
    clearTimeout(timeout);
    await service.close();
    renderer.close();
    win.destroy();
    await rm(directory, { recursive: true, force: true });
  }
}
void start()
  .then(() => app.exit(0))
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
