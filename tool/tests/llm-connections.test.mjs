import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { ConnectionProfiles } from "../integrations/llm/profiles.mjs";
import { StructuredClient, PROTOCOLS } from "../integrations/llm/client.mjs";
import { PROVIDERS, validateConnection } from "../integrations/llm/catalog.mjs";
import { ConnectionSettings } from "../lab/llm/config.mjs";

const gpt = {
  provider: "openai",
  model: "gpt-6.1-sol",
  effort: "high",
  name: "GPT 분석",
};
const claude = {
  provider: "anthropic",
  model: "claude-sonnet-5-5",
  effort: "medium",
  name: "Claude 분석",
};
async function store(options = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), "llm-profiles-"));
  return new ConnectionProfiles({
    file: path.join(directory, "connections.json"),
    environment: {},
    ...options,
  }).init();
}
test("여러 연결을 저장하고 명시적으로 선택한다. 비활성 편집은 실행과 승인을 유지한다", async () => {
  const s = await store();
  let stops = 0;
  const hooks = { beforeRuntimeChange: async () => stops++ };
  await s.change("save", { ...gpt, apiKey: "first-private-key" }, hooks);
  assert.equal(s.snapshot().activeId, null);
  const a = s.snapshot().profiles[0];
  await s.change("select", { id: a.id }, hooks);
  await s.markVerified(s.snapshot().version);
  const original = s.snapshot().version;
  await s.change("save", { ...claude, apiKey: "second-private-key" }, hooks);
  const b = s.snapshot().profiles[1];
  await s.change("save", { ...claude, id: b.id, effort: "low" }, hooks);
  assert.equal(stops, 1);
  assert.equal(s.snapshot().version, original);
  assert.equal(s.snapshot().verified, true);
  await s.change("select", { id: b.id }, hooks);
  assert.equal(stops, 2);
  assert.equal(await s.key(), "second-private-key");
  assert.notEqual(s.snapshot().version, original);
  await assert.rejects(s.key(a), /바뀌/);
});
test("실행 모델·effort·키 변경은 중단 후 반영하며 잘못된 설정과 오래된 변경은 반영하지 않는다", async () => {
  const s = await store();
  await s.change("save", gpt);
  const id = s.snapshot().profiles[0].id;
  await s.change("select", { id });
  let stops = 0;
  const hooks = { beforeRuntimeChange: async () => stops++ };
  const before = s.snapshot().version;
  await assert.rejects(
    s.change("save", { ...gpt, id, effort: "invented" }, hooks),
    /추론 강도/,
  );
  assert.equal(stops, 0);
  await s.change("save", { ...gpt, id, effort: "low" }, hooks);
  assert.notEqual(s.snapshot().version, before);
  assert.equal(stops, 1);
  await assert.rejects(s.markVerified(before), /바뀌/);
  await assert.rejects(s.change("select", { id, expectedRevision: 0 }), /목록/);
  await s.change(
    "save",
    { ...gpt, id, effort: "low", name: "이름만 변경" },
    hooks,
  );
  assert.equal(stops, 1);
  const snapshot = s.snapshot();
  await s.change("save", { ...gpt, id, apiKey: "changed-secret" }, hooks);
  await assert.rejects(s.key(snapshot), /바뀌/);
  await s.change("delete", { id }, hooks);
  assert.equal(s.snapshot().activeId, null);
  assert.equal(s.snapshot().keyAvailable, false);
});
test("키는 평문 저장·공개하지 않고 공급자별로 격리한다. 재시작하면 세션 키가 사라진다", async () => {
  const s = await store({ environment: { OPENAI_API_KEY: "environment-gpt" } });
  await s.change("save", { ...gpt, apiKey: "private-session-key" });
  const id = s.snapshot().profiles[0].id;
  await s.change("select", { id });
  assert.equal(await s.key(), "private-session-key");
  assert.equal(s.snapshot().keyPersistence, "session");
  assert.ok(!JSON.stringify(s.snapshot()).includes("private-session-key"));
  assert.ok(!(await readFile(s.file, "utf8")).includes("private-session-key"));
  await s.change("save", { ...claude, id });
  assert.equal(s.snapshot().keyAvailable, false);
  assert.equal(await s.key(), undefined);
  const restart = await new ConnectionProfiles({
    file: s.file,
    environment: {},
  }).init();
  assert.equal(restart.snapshot().model, claude.model);
  assert.equal(restart.snapshot().keyAvailable, false);
});
test("암호화 키 재시작·삭제와 기존 단일 연결 이관", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "llm-legacy-"));
  const secure = {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => "test",
    encryptString: (key) => Buffer.from(key.split("").reverse().join("")),
    decryptString: (value) => value.toString().split("").reverse().join(""),
  };
  const legacy = {
    provider: "openai-responses",
    endpoint: "https://legacy.example/responses",
    model: "my-legacy-model",
    encryptedKey: secure.encryptString("legacy-secret").toString("base64"),
  };
  const legacyPath = path.join(directory, "connection.json");
  await writeFile(legacyPath, JSON.stringify(legacy));
  const s = await new ConnectionSettings(directory, secure).init();
  assert.equal(s.public().provider, "custom-responses");
  assert.equal(await s.key(), "legacy-secret");
  assert.equal(s.public().verified, false);
  assert.deepEqual(JSON.parse(await readFile(legacyPath, "utf8")), legacy);
  const id = s.public().id;
  await s.change("save", { ...gpt, id, apiKey: "new-private-key" });
  const restart = await new ConnectionSettings(directory, secure).init();
  assert.equal(restart.public().id, id);
  assert.equal(await restart.key(), "new-private-key");
  assert.equal(restart.public().keyPersistence, "encrypted");
  await restart.change("save", { ...gpt, id, clearKey: true });
  assert.equal(restart.public().keyAvailable, false);
});
test("설정 실패는 저장된 상태와 세션 키를 유지하며 같은 변경 번호의 중복 저장을 차단한다", async () => {
  const s = await store();
  await s.change("save", gpt);
  const id = s.snapshot().profiles[0].id;
  await s.change("select", { id });
  const revision = s.snapshot().revision;
  const results = await Promise.allSettled([
    s.change("save", {
      ...gpt,
      id,
      expectedRevision: revision,
      apiKey: "first-key",
    }),
    s.change("save", {
      ...gpt,
      id,
      expectedRevision: revision,
      apiKey: "second-key",
    }),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(await s.key(), "first-key");
  const old = s.snapshot();
  await assert.rejects(
    s.change(
      "save",
      { ...gpt, id, effort: "low", apiKey: "other-key" },
      {
        beforeRuntimeChange: () => {
          throw Error("stop failed");
        },
      },
    ),
    /stop failed/,
  );
  assert.deepEqual(s.snapshot(), old);
  assert.equal(await s.key(), "first-key");
});

const schema = {
  type: "object",
  properties: { score: { type: "integer" } },
  required: ["score"],
  additionalProperties: false,
};
for (const config of [gpt, claude]) {
  test(`${config.provider}: 독립 이미지·JSON Schema·effort·인증 요청과 응답 해석`, async () => {
    let request;
    const connection = validateConnection(config);
    const client = new StructuredClient({
      key: () => "provider-secret",
      fetchImpl: async (url, options) => {
        request = {
          url: url.href,
          headers: options.headers,
          body: JSON.parse(options.body),
        };
        return new Response(
          JSON.stringify(
            config.provider === "openai"
              ? {
                  id: "response",
                  status: "completed",
                  model: config.model,
                  output: [
                    {
                      type: "message",
                      content: [{ type: "output_text", text: '{"score":5}' }],
                    },
                  ],
                }
              : {
                  id: "message",
                  model: config.model,
                  stop_reason: "end_turn",
                  content: [
                    { type: "thinking", thinking: "hidden" },
                    { type: "text", text: '{"score":5}' },
                  ],
                },
          ),
        );
      },
    });
    const r = await client.execute({
      connection,
      instructions: "analyse",
      input: { board: true },
      schema,
      image: Buffer.from("png"),
    });
    assert.equal(r.output.score, 5);
    assert.ok(!JSON.stringify(r).includes("provider-secret"));
    assert.equal(request.url, connection.endpoint);
    assert.equal(request.headers.Authorization, "Bearer provider-secret");
    if (config.provider === "openai") {
      assert.equal(request.body.reasoning.effort, "high");
      assert.equal(request.body.store, false);
      assert.equal(request.body.text.format.strict, true);
      assert.ok(
        request.body.input[0].content[1].image_url.startsWith(
          "data:image/png;base64,",
        ),
      );
    } else {
      assert.equal(request.headers["anthropic-version"], "2026-10-21");
      assert.equal(request.body.output_config.effort, "medium");
      assert.deepEqual(request.body.output_config.format.schema, schema);
      assert.equal(
        request.body.messages[0].content[1].source.media_type,
        "image/png",
      );
    }
  });
}
test("Claude 잘림·거절·오류 응답과 지원하지 않는 모델 강도를 거부한다", async () => {
  const connection = validateConnection(claude);
  let response = {
    stop_reason: "max_tokens",
    content: [{ type: "text", text: '{"score":5}' }],
  };
  const client = new StructuredClient({
    key: () => "secret",
    fetchImpl: async () => new Response(JSON.stringify(response)),
  });
  const run = (c = connection) =>
    client.execute({ connection: c, input: {}, schema });
  await assert.rejects(run(), /완료되지/);
  response.stop_reason = "refusal";
  await assert.rejects(run(), /응답하지/);
  await assert.rejects(run({ ...connection, effort: "none" }), /추론 강도/);
  await assert.rejects(
    run({ ...connection, endpoint: "https://untrusted.invalid/messages" }),
    /공식 주소/,
  );
});
test("공급자와 프로토콜 주입만으로 확장하며 실험실 코드에 의존하지 않는다", async () => {
  const provider = {
    id: "next-provider",
    endpoint: "https://next.example/responses",
    protocol: "responses",
    models: [{ id: "next-vision", efforts: ["high"] }],
  };
  const connection = validateConnection(
    { provider: provider.id, model: "next-vision", effort: "high" },
    [provider],
  );
  const client = new StructuredClient({
    providers: [...PROVIDERS, provider],
    protocols: PROTOCOLS,
    key: () => "next-key",
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          status: "completed",
          output: [
            {
              type: "message",
              content: [{ type: "output_text", text: '{"score":2}' }],
            },
          ],
        }),
      ),
  });
  const result = await client.execute({ connection, schema, input: {} });
  assert.equal(result.output.score, 2);
  assert.equal(result.audit.provider, "next-provider");
});

test("429는 잔액·지출 한도·호출 속도를 구분하고 공급자 원문을 노출하지 않는다", async () => {
  const cases = [
    ["credit_balance_exhausted", "insufficient_quota", /크레딧 잔액/, false],
    [
      "project_spend_limit_exceeded",
      "insufficient_quota",
      /프로젝트.*지출/,
      false,
    ],
    [
      "organization_spend_limit_exceeded",
      "insufficient_quota",
      /조직.*지출/,
      false,
    ],
    [
      "organization_usage_limit_exceeded",
      "insufficient_quota",
      /조직.*사용/,
      false,
    ],
    ["insufficient_quota", "insufficient_quota", /잔액 또는/, false],
    ["rate_limit_exceeded", "rate_limit_error", /호출 속도/, true],
    ["slow_down", "rate_limit_error", /호출 속도/, true],
    ["unknown", "unknown", /잔액·사용 한도 또는 호출 속도/, true],
  ];
  for (const [code, type, expected, retryable] of cases) {
    const client = new StructuredClient({
      key: () => "private-key",
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            error: { code, type, message: "private server detail private-key" },
          }),
          { status: 429 },
        ),
    });
    await assert.rejects(
      client.execute({
        connection: validateConnection(gpt),
        input: {},
        schema,
      }),
      (error) => {
        assert.match(error.message, expected);
        assert.match(error.message, /429/);
        assert.equal(error.retryable, retryable);
        assert.ok(!error.message.includes("private"));
        return true;
      },
    );
  }
});
