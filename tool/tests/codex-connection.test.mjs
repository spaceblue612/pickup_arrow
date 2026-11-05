import { test } from "node:test";
import assert from "node:assert/strict";
import { access, readFile, writeFile, mkdtemp } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import {
  CodexClient,
  codexEnvironment,
  runCodexProcess,
} from "../integrations/llm/codex.mjs";
import { StructuredClient } from "../integrations/llm/client.mjs";
import { ConnectionProfiles } from "../integrations/llm/profiles.mjs";
import { validateConnection } from "../integrations/llm/catalog.mjs";
import { ResponsesAdapter } from "../lab/llm/adapter.mjs";
import { fixtureConnection, fixtureImage } from "./learning-fixture.mjs";
import { CRITERIA } from "../../core/contracts/placement-learning.mjs";
const config = {
  name: "PC Codex",
  provider: "codex-cli",
  model: "gpt-6.1-sol",
  effort: "low",
};
const schema = {
  type: "object",
  properties: { ok: { type: "boolean" } },
  required: ["ok"],
  additionalProperties: false,
};
function fixture({
  output = { ok: true },
  mode = "chatgpt",
  fail = false,
  incomplete = false,
} = {}) {
  const calls = [];
  const client = new CodexClient({
    resolveExecutable: async () => "/test/codex",
    environment: {
      OPENAI_API_KEY: "secret-api-key",
      CODEX_API_KEY: "another-secret",
      PATH: "/test",
      CODEX_HOME: "/account",
    },
    runProcess: async (executable, args, options) => {
      calls.push({ executable, args, options });
      if (args[0] === "--version")
        return { code: 0, stdout: "codex-cli 0.166.0", stderr: "" };
      if (args.includes("--help"))
        return {
          code: 0,
          stdout: "--ignore-user-config --output-schema --ephemeral --image",
          stderr: "",
        };
      if (args.includes("status"))
        return {
          code: mode === "none" ? 1 : 0,
          stdout: "",
          stderr:
            mode === "chatgpt"
              ? "Logged in using ChatGPT"
              : "Logged in using an API key",
        };
      if (fail)
        return {
          code: 1,
          stdout: "",
          stderr: "private server message with secret-api-key",
        };
      assert.equal(
        await readFile(args[args.indexOf("--output-schema") + 1], "utf8"),
        JSON.stringify(schema),
      );
      await writeFile(
        args[args.indexOf("--output-last-message") + 1],
        JSON.stringify(output),
      );
      return {
        code: 0,
        stderr: "",
        stdout:
          JSON.stringify({
            type: "thread.started",
            thread_id: "independent-thread",
          }) +
          "\n" +
          JSON.stringify({
            type: incomplete ? "turn.failed" : "turn.completed",
            usage: { input_tokens: 10 },
          }),
      };
    },
  });
  return { client, calls };
}
test("Codex 프로필은 주소·API 키 없이 저장·선택하고 API 프로필을 보존한다", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "codex-profiles-"));
  const store = await new ConnectionProfiles({
    file: path.join(directory, "connections.json"),
    environment: {},
  }).init();
  await store.change("save", {
    name: "기존 API",
    provider: "openai",
    model: "gpt-6.1-sol",
    apiKey: "api-secret",
  });
  await store.change("save", config);
  const id = store.snapshot().profiles.at(-1).id;
  assert.equal(store.snapshot().activeId, null);
  await store.change("select", { id });
  assert.equal(store.snapshot().requiresApiKey, false);
  assert.equal(store.snapshot().keyAvailable, false);
  assert.equal(store.snapshot().endpoint, undefined);
  assert.equal(store.snapshot().profiles[0].keyAvailable, true);
  const apiId = store.snapshot().profiles[0].id;
  await store.change("save", { ...config, id: apiId });
  const converted = store
    .snapshot()
    .profiles.find((profile) => profile.id === apiId);
  assert.equal(converted.endpoint, undefined);
  assert.equal(converted.keyAvailable, false);
  await assert.rejects(
    store.change("save", { ...config, apiKey: "must-not-save" }),
    /API 키 대신/,
  );
});
test("설치·로그인 확인은 모델을 호출하지 않고 API 키 로그인을 거부한다", async () => {
  const { client, calls } = fixture();
  const status = await client.status();
  assert.equal(status.loggedIn, true);
  assert.equal(calls.length, 3);
  assert.ok(!calls.some((call) => call.args.includes("--output-last-message")));
  const api = fixture({ mode: "api" });
  await assert.rejects(
    api.client.execute({
      connection: validateConnection(config),
      input: {},
      schema,
    }),
    /ChatGPT 로그인/,
  );
  assert.equal(api.calls.length, 3);
});
test("CLI는 독립 세션·이미지·스키마·effort를 전달하고 API 인증과 작업 폴더를 격리한다", async () => {
  const { client, calls } = fixture();
  const result = await client.execute({
    connection: validateConnection(config),
    instructions: "분석만",
    input: { board: true },
    schema,
    image: fixtureImage,
  });
  assert.deepEqual(result.output, { ok: true });
  const invocation = calls.at(-1),
    args = invocation.args;
  assert.ok(args.includes("--ephemeral"));
  assert.ok(args.includes("--ignore-user-config"));
  assert.ok(args.includes("read-only"));
  assert.ok(args.includes('forced_login_method="chatgpt"'));
  assert.ok(args.includes("features.shell_tool=false"));
  assert.ok(args.includes("features.multi_agent=false"));
  assert.ok(args.includes('model_reasoning_effort="low"'));
  assert.ok(args.includes("--image"));
  assert.equal(invocation.options.input, '{"board":true}');
  assert.equal(invocation.options.env.OPENAI_API_KEY, undefined);
  assert.equal(invocation.options.env.CODEX_API_KEY, undefined);
  assert.equal(invocation.options.env.CODEX_HOME, "/account");
  await assert.rejects(access(invocation.options.cwd), /ENOENT/);
  assert.ok(!JSON.stringify(result).includes("secret"));
  assert.equal(result.audit.cliVersion, "codex-cli 0.166.0");
});
test("CLI 실패·미완료 응답은 성공으로 다루지 않고 임시 자료를 정리한다", async () => {
  for (const options of [{ fail: true }, { incomplete: true }]) {
    const { client, calls } = fixture(options);
    await assert.rejects(
      client.execute({
        connection: validateConnection(config),
        input: {},
        schema,
      }),
      (error) =>
        !error.message.includes("private") &&
        !error.message.includes("secret-api-key"),
    );
    await assert.rejects(access(calls.at(-1).options.cwd), /ENOENT/);
  }
});
test("공통 클라이언트와 실험실은 Codex 모드에서 HTTP·API 키 없이 이미지 예측을 실행한다", async () => {
  const items = CRITERIA.map((criterionId) => ({
    criterionId,
    score: 3,
    reason: "이미지 근거",
    uncertainty: "",
  }));
  const codexClient = {
    execute: async (request) => {
      assert.equal(request.connection.provider, "codex-cli");
      assert.ok(request.image);
      return {
        taskId: "cli-task",
        output: { items },
        audit: { actualModel: request.connection.model },
      };
    },
  };
  const adapter = new ResponsesAdapter({
    codexClient,
    key: () => {
      throw Error("API 키 접근 금지");
    },
    fetchImpl: () => {
      throw Error("HTTP 접근 금지");
    },
  });
  const result = await adapter.execute(
    "predict_board",
    {},
    validateConnection(config),
    { image: fixtureImage },
  );
  assert.equal(result.output.items.length, 4);
  assert.equal(result.audit.kind, "predict_board");
});
test("실제 자식 프로세스는 취소·시간 초과 시 종료를 기다리고 정리한다", async () => {
  const controller = new AbortController();
  const child = runCodexProcess(
    process.execPath,
    ["-e", "setInterval(()=>{},1000)"],
    { signal: controller.signal, timeoutMs: 5000 },
  );
  controller.abort();
  await assert.rejects(child, /취소/);
  await assert.rejects(
    runCodexProcess(process.execPath, ["-e", "setInterval(()=>{},1000)"], {
      timeoutMs: 30,
    }),
    /시간 제한/,
  );
  const env = codexEnvironment({
    OPENAI_API_KEY: "one",
    CODEX_API_KEY: "two",
    CODEX_HOME: "/home/codex",
  });
  assert.deepEqual(env, { CODEX_HOME: "/home/codex" });
});
