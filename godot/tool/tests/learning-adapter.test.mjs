import { test } from "node:test";
import assert from "node:assert/strict";
import { ResponsesAdapter } from "../lab/llm/adapter.mjs";
import {
  FixtureAdapter,
  fixtureConnection,
  fixtureImage,
  fixtureRule,
} from "./learning-fixture.mjs";
import { CRITERIA } from "../../core/contracts/placement-learning.mjs";
import { validateOutput } from "../lab/llm/tasks.mjs";
const result = (score) => ({
  status: "completed",
  id: "response-id",
  model: "model-v1",
  usage: { input_tokens: 10, output_tokens: 20 },
  output: [
    {
      type: "message",
      content: [
        {
          type: "output_text",
          text: JSON.stringify({
            items: CRITERIA.map((criterionId) => ({
              criterionId,
              score,
              reason: "근거",
              uncertainty: "",
            })),
          }),
        },
      ],
    },
  ],
});
test("탐색 조건 요청에 동반 화살·간격·승인 범위를 전달하고 범위 밖 응답을 거부한다", async () => {
  let request;
  const input = {
    scope: {
      width: [12, 12],
      height: [10, 10],
      density: [30, 40],
      uniformity: [0, 0],
      minLength: [2, 2],
      maxLength: [8, 8],
    },
    behaviors: ["random_fill/v1"],
  };
  const recipe = {
    behavior: "random_fill/v1",
    config: {
      width: 12,
      height: 10,
      density: 35,
      uniformity: 0,
      minLength: 2,
      maxLength: 8,
    },
    companions: 2,
    spacing: 1,
  };
  const adapter = new ResponsesAdapter({
    key: () => "test",
    fetchImpl: async (_url, options) => {
      request = JSON.parse(options.body);
      return new Response(
        JSON.stringify({
          status: "completed",
          output: [
            {
              type: "message",
              content: [
                {
                  type: "output_text",
                  text: JSON.stringify({ recipe, reason: "초기 탐색" }),
                },
              ],
            },
          ],
        }),
      );
    },
  });
  await adapter.execute("select_exploration", input, {
    ...fixtureConnection,
    provider: "custom-responses",
  });
  const properties = request.text.format.schema.properties.recipe.properties;
  assert.deepEqual(properties.companions.enum, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(properties.spacing.enum, [1, 2, 3, 4]);
  assert.deepEqual(properties.config.properties.width.enum, [12]);
  assert.deepEqual(
    properties.config.properties.density.enum,
    Array.from({ length: 11 }, (_, i) => 30 + i),
  );
  assert.deepEqual(properties.behavior.enum, ["random_fill/v1"]);
  for (const invalid of [
    { ...recipe, companions: 0 },
    { ...recipe, companions: 9 },
    { ...recipe, spacing: 0 },
    { ...recipe, spacing: 5 },
    { ...recipe, behavior: "parallel_flow/v1" },
    { ...recipe, config: { ...recipe.config, density: 45 } },
  ])
    assert.throws(
      () =>
        validateOutput(
          "select_exploration",
          { recipe: invalid, reason: "invalid" },
          input,
        ),
      (error) => error.code === "invalid_llm_output",
    );
});
test("독립 Responses 요청은 실제 이미지를 포함하고 대화 상태를 재사용하지 않는다", async () => {
  let body, headers;
  const adapter = new ResponsesAdapter({
    key: () => "test-secret",
    fetchImpl: async (_url, options) => {
      body = JSON.parse(options.body);
      headers = options.headers;
      return new Response(JSON.stringify(result(5)), { status: 200 });
    },
  });
  const r = await adapter.execute(
    "predict_board",
    { board: { id: "STAGE-TEST" }, features: {}, rule: fixtureRule },
    { ...fixtureConnection, provider: "custom-responses" },
    { image: fixtureImage },
  );
  assert.equal(body.store, false);
  assert.equal(body.previous_response_id, undefined);
  assert.equal(body.conversation, undefined);
  assert.equal(body.text.format.strict, true);
  assert.ok(
    body.input[0].content.some(
      (c) =>
        c.type === "input_image" &&
        c.image_url.startsWith("data:image/png;base64,"),
    ),
  );
  assert.equal(headers.Authorization, "Bearer test-secret");
  assert.equal(JSON.stringify(r).includes("test-secret"), false);
  assert.equal(r.output.items[0].score, 5);
});
test("이미지 없음·잘못된 점수·거절·실패 응답은 정상 분석으로 저장하지 않는다", async () => {
  const adapter = new ResponsesAdapter({
    key: () => "test",
    fetchImpl: async () =>
      new Response(JSON.stringify(result(6)), { status: 200 }),
  });
  await assert.rejects(
    adapter.execute(
      "predict_board",
      {},
      { ...fixtureConnection, provider: "custom-responses" },
    ),
    /이미지/,
  );
  await assert.rejects(
    adapter.execute(
      "predict_board",
      {},
      { ...fixtureConnection, provider: "custom-responses" },
      {
        image: fixtureImage,
      },
    ),
    /점수/,
  );
  adapter.fetch = async () =>
    new Response(
      JSON.stringify({
        status: "completed",
        output: [
          { type: "message", content: [{ type: "refusal", refusal: "no" }] },
        ],
      }),
    );
  await assert.rejects(
    adapter.execute(
      "predict_board",
      {},
      { ...fixtureConnection, provider: "custom-responses" },
      {
        image: fixtureImage,
      },
    ),
    /응답하지/,
  );
  adapter.fetch = async () =>
    new Response("sensitive failure body", { status: 401 });
  await assert.rejects(
    adapter.execute(
      "predict_board",
      {},
      { ...fixtureConnection, provider: "custom-responses" },
      {
        image: fixtureImage,
      },
    ),
    (error) =>
      error.message.includes("401") && !error.message.includes("sensitive"),
  );
});
test("출력 미완료와 외부 취소를 호출 성공으로 다루지 않는다", async () => {
  const adapter = new ResponsesAdapter({
    key: () => "test",
    fetchImpl: async () =>
      new Response(JSON.stringify({ ...result(3), status: "incomplete" })),
  });
  await assert.rejects(
    adapter.execute(
      "predict_board",
      {},
      { ...fixtureConnection, provider: "custom-responses" },
      {
        image: fixtureImage,
      },
    ),
    /완료되지/,
  );
  adapter.fetch = async (_url, options) => {
    if (options.signal.aborted) throw Error("aborted");
    return new Promise((_r, reject) =>
      options.signal.addEventListener("abort", () => reject(Error("aborted"))),
    );
  };
  const controller = new AbortController();
  const call = adapter.execute(
    "predict_board",
    {},
    { ...fixtureConnection, provider: "custom-responses" },
    {
      image: fixtureImage,
      signal: controller.signal,
    },
  );
  controller.abort();
  await assert.rejects(call, /aborted/);
});
