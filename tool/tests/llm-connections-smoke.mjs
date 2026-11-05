// Real Electron + storage, mocked HTTP. No Godot or paid calls.
import { app, BrowserWindow, ipcMain } from "electron";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ConnectionSettings } from "../lab/llm/config.mjs";
import { StructuredClient } from "../integrations/llm/client.mjs";
app.disableHardwareAcceleration();
async function run() {
  const directory = await mkdtemp(path.join(tmpdir(), "llm-ui-smoke-"));
  app.setPath("userData", path.join(directory, "profile"));
  await app.whenReady();
  let settings = await new ConnectionSettings(directory).init(),
    calls = [],
    stops = 0;
  const client = new StructuredClient({
    key: (snapshot) => settings.key(snapshot),
    codexClient: {
      execute: async (request) => {
        calls.push({ transport: "codex", model: request.connection.model });
        return { output: { ok: true }, audit: { provider: "codex-cli" } };
      },
    },
    fetchImpl: async (url, options) => {
      calls.push({ url: url.href, body: JSON.parse(options.body) });
      return new Response(
        JSON.stringify({
          stop_reason: "end_turn",
          content: [{ type: "text", text: '{"ok":true}' }],
        }),
      );
    },
  });
  const win = new BrowserWindow({
    width: 1250,
    height: 850,
    webPreferences: {
      preload: fileURLToPath(new URL("../lab/preload.cjs", import.meta.url)),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  const handle = (name, fn) =>
    ipcMain.handle("lab:" + name, async (_event, ...args) => {
      try {
        await fn(...args);
        return { ok: true, value: { connection: settings.public() } };
      } catch (error) {
        return { ok: false, error: error.message };
      }
    });
  ipcMain.handle("lab:codexStatus", () => ({
    ok: true,
    value: {
      available: true,
      loggedIn: true,
      version: "codex-cli fixture",
      message:
        "Codex 설치와 ChatGPT 로그인을 확인했습니다. 모델은 호출하지 않았습니다.",
    },
  }));
  handle("load", () => {});
  handle("connections", (action, input) =>
    settings.change(action, input, {
      beforeRuntimeChange: async () => stops++,
    }),
  );
  handle("checkConnection", async () => {
    const connection = settings.public();
    await client.execute({
      connection,
      input: {},
      instructions: "check",
      image: Buffer.from("png"),
      schema: {
        type: "object",
        properties: { ok: { type: "boolean" } },
        required: ["ok"],
        additionalProperties: false,
      },
    });
    await settings.markVerified(connection.version);
  });
  await win.loadFile(
    fileURLToPath(new URL("./fixtures/llm-connections.html", import.meta.url)),
  );
  const page = (code) => win.webContents.executeJavaScript(code);
  async function until(code) {
    const start = Date.now();
    while (Date.now() - start < 10000) {
      if (await page(code)) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw Error(
      "화면 대기 실패: " +
        code +
        "\n" +
        (await page("document.body.innerText")),
    );
  }
  const value = (id, value) =>
    page(
      `(()=>{const e=document.getElementById(${JSON.stringify(id)}); e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true}));})()`,
    );
  const click = (id) =>
    page(
      `(()=>{const e=document.getElementById(${JSON.stringify(id)});if(!e||e.disabled||e.hidden)throw Error('클릭 불가: '+${JSON.stringify(id)});e.click();})()`,
    );
  await until("document.querySelectorAll('#model option').length>1");
  assert.equal(
    await page("document.getElementById('llm-custom-endpoint').hidden"),
    true,
  );
  await value("llm-name", "GPT · 빠른 비교");
  await value("llm-effort", "low");
  await value("api-key", "gpt-ui-fixture-key");
  await click("save-settings");
  await until(
    "document.querySelectorAll('#llm-profile option').length===2 && !document.getElementById('llm-use').disabled",
  );
  assert.equal(settings.public().activeId, null);
  assert.equal(calls.length, 0);
  await click("llm-use");
  await until(
    "document.getElementById('llm-active').textContent.includes('GPT · 빠른 비교')",
  );
  const original = settings.public().version;
  await click("llm-new");
  await value("llm-provider", "anthropic");
  assert.equal(
    await page(
      "[...document.getElementById('llm-effort').options].some(o=>o.value==='none')",
    ),
    false,
  );
  await value("llm-name", "Claude · 세밀한 판 분석");
  await value("llm-effort", "high");
  await value("api-key", "claude-ui-fixture-key");
  await click("save-settings");
  await until(
    "document.querySelectorAll('#llm-profile option').length===3 && !document.getElementById('llm-use').disabled",
  );
  assert.equal(settings.public().version, original);
  assert.equal(stops, 1);
  assert.equal(calls.length, 0);
  await click("llm-use");
  await until(
    "document.getElementById('llm-active').textContent.includes('Claude · 세밀한 판 분석')",
  );
  await click("check-connection");
  await until(
    "document.getElementById('llm-message').textContent.includes('검사를 통과')",
  );
  assert.equal(calls.length, 1);
  assert.equal(settings.public().verified, true);
  assert.equal(calls[0].body.output_config.effort, "high");
  assert.equal(await page("document.getElementById('api-key').value"), "");
  assert.ok(
    !(
      await readFile(path.join(directory, "connections.json"), "utf8")
    ).includes("ui-fixture-key"),
  );
  await value("llm-name", "Claude · 세밀한 판 분석 (보관)");
  await page("panel.update(panel.snapshot)");
  assert.equal(
    await page("document.getElementById('llm-name').value"),
    "Claude · 세밀한 판 분석 (보관)",
  );
  assert.equal(
    await page("document.getElementById('check-connection').disabled"),
    true,
  );
  await click("save-settings");
  await until("!document.getElementById('save-settings').disabled");
  assert.equal(settings.public().verified, true);
  assert.equal(stops, 2);
  await writeFile(
    fileURLToPath(
      new URL(
        "../docs/llm-connections/connection-settings.png",
        import.meta.url,
      ),
    ),
    (await win.webContents.capturePage()).toPNG(),
  );
  await click("llm-delete");
  await click("llm-delete-no");
  assert.equal(settings.public().profiles.length, 2);
  await click("llm-delete");
  await click("llm-delete-yes");
  await until(
    "document.querySelectorAll('#llm-profile option').length===2 && document.getElementById('llm-active').textContent.includes('선택해')",
  );
  assert.equal(settings.public().activeId, null);
  settings = await new ConnectionSettings(directory).init();
  assert.equal(settings.public().profiles[0].keyAvailable, false);
  assert.equal(calls.length, 1);
  await click("llm-new");
  await value("llm-provider", "codex-cli");
  assert.equal(
    await page("document.getElementById('llm-api-key-label').hidden"),
    true,
  );
  assert.equal(
    await page("document.getElementById('llm-custom-endpoint').hidden"),
    true,
  );
  await click("llm-codex-inspect");
  await until(
    "document.getElementById('llm-message').textContent.includes('모델은 호출하지 않았습니다')",
  );
  assert.equal(calls.length, 1);
  await value("llm-name", "PC Codex · ChatGPT 로그인");
  await value("llm-effort", "low");
  await click("save-settings");
  await until(
    "document.querySelectorAll('#llm-profile option').length===3 && !document.getElementById('llm-use').disabled",
  );
  await click("llm-use");
  await until(
    "document.getElementById('llm-active').textContent.includes('PC Codex') && !document.getElementById('check-connection').disabled",
  );
  assert.equal(settings.public().requiresApiKey, false);
  assert.equal(settings.public().keyAvailable, false);
  await click("check-connection");
  await until(
    "document.getElementById('llm-message').textContent.includes('검사를 통과')",
  );
  assert.equal(calls.length, 2);
  assert.equal(calls[1].transport, "codex");
  assert.equal(settings.public().verified, true);
  await writeFile(
    fileURLToPath(
      new URL("../docs/llm-connections/codex-settings.png", import.meta.url),
    ),
    (await win.webContents.capturePage()).toPNG(),
  );
  console.log(
    "LLM connection UI smoke passed: provider/model/effort, save/select/check/delete/restart, no paid API calls.",
  );
  win.destroy();
  app.quit();
}
void run().catch((error) => {
  console.error(error);
  app.exit(1);
});
