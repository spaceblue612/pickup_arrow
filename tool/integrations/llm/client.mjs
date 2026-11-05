import { randomUUID } from "node:crypto";
import { fingerprint } from "./profiles.mjs";
import { PROVIDERS, providerOf } from "./catalog.mjs";
import { providerHttpError } from "./errors.mjs";
import { CodexClient } from "./codex.mjs";

const responses = {
  request({ connection, instructions, text, schema, schemaName, image }) {
    const content = [{ type: "input_text", text }];
    if (image)
      content.push({
        type: "input_image",
        image_url: "data:image/png;base64," + image.toString("base64"),
        detail: "high",
      });
    return {
      model: connection.model,
      store: false,
      instructions,
      input: [{ role: "user", content }],
      max_output_tokens: connection.outputLimit ?? 8192,
      ...(connection.effort && connection.effort !== "default"
        ? { reasoning: { effort: connection.effort } }
        : {}),
      text: {
        format: { type: "json_schema", name: schemaName, strict: true, schema },
      },
    };
  },
  headers: (key) => ({ Authorization: "Bearer " + key }),
  parse(result) {
    if (result.status !== "completed")
      throw Error(
        "LLM 분석이 완료되지 않았습니다: " + String(result.status ?? "unknown"),
      );
    const content = (result.output ?? [])
      .filter((v) => v.type === "message")
      .flatMap((v) => v.content ?? []);
    if (content.some((v) => v.type === "refusal"))
      throw Error("LLM이 이 분석 요청에 응답하지 않았습니다.");
    return content
      .filter((v) => v.type === "output_text")
      .map((v) => v.text)
      .join("");
  },
};
const messages = {
  request({ connection, instructions, text, schema, image }) {
    const content = [{ type: "text", text }];
    if (image)
      content.push({
        type: "image",
        source: {
          type: "base64",
          media_type: "image/png",
          data: image.toString("base64"),
        },
      });
    return {
      model: connection.model,
      max_tokens: connection.outputLimit ?? 8192,
      system: instructions,
      messages: [{ role: "user", content }],
      output_config: {
        format: { type: "json_schema", schema },
        ...(connection.effort && connection.effort !== "default"
          ? { effort: connection.effort }
          : {}),
      },
    };
  },
  headers: (key) => ({
    Authorization: "Bearer " + key,
    "anthropic-version": "2026-10-21",
  }),
  parse(result) {
    if (
      result.stop_reason === "refusal" ||
      result.content?.some((v) => v.type === "refusal")
    )
      throw Error("LLM이 이 분석 요청에 응답하지 않았습니다.");
    if (result.stop_reason !== "end_turn")
      throw Error(
        "LLM 분석이 완료되지 않았습니다: " +
          String(result.stop_reason ?? "unknown"),
      );
    return (result.content ?? [])
      .filter((v) => v.type === "text")
      .map((v) => v.text)
      .join("");
  },
};
export const PROTOCOLS = { responses, messages };

// Host owns prompts, validation, approval and task persistence. No app-specific imports.
export class StructuredClient {
  constructor({
    fetchImpl = fetch,
    key,
    providers = PROVIDERS,
    protocols = PROTOCOLS,
    allowHttp = false,
    codexClient = new CodexClient(),
  } = {}) {
    this.fetch = fetchImpl;
    this.key = key;
    this.providers = providers;
    this.protocols = protocols;
    this.allowHttp = allowHttp;
    this.codex = codexClient;
  }
  async execute({
    connection,
    instructions,
    input,
    schema,
    schemaName = "result",
    image,
    signal,
    taskId = randomUUID(),
  }) {
    const provider = providerOf(connection.provider, this.providers);
    if (provider.protocol === "codex")
      return this.codex.execute({
        connection,
        instructions,
        input,
        schema,
        image,
        signal,
        taskId,
      });
    const protocol = this.protocols[provider.protocol];
    if (!protocol) throw Error("이 공급자의 호출 방식이 등록되지 않았습니다.");
    const endpoint = new URL(provider.endpoint ?? connection.endpoint);
    if (provider.endpoint && connection.endpoint !== provider.endpoint)
      throw Error("공급자의 공식 주소와 연결 설정이 다릅니다.");
    if (
      endpoint.username ||
      endpoint.password ||
      endpoint.search ||
      endpoint.hash ||
      (endpoint.protocol !== "https:" &&
        !(
          this.allowHttp &&
          endpoint.protocol === "http:" &&
          ["127.0.0.1", "localhost"].includes(endpoint.hostname)
        ))
    )
      throw Error("LLM 연결 주소는 인증 정보가 없는 HTTPS여야 합니다.");
    const selected = provider.models.find((m) => m.id === connection.model);
    if (!connection.model || !schema || (provider.models.length && !selected))
      throw Error("LLM 모델 또는 출력 형식이 설정되지 않았습니다.");
    if (
      connection.effort &&
      connection.effort !== "default" &&
      !selected?.efforts.includes(connection.effort)
    )
      throw Error("이 모델에서 지원하지 않는 추론 강도입니다.");
    const key = await this.key?.(connection);
    if (!key) throw Error("LLM API 키를 연결 설정에 입력해 주세요.");
    const body = protocol.request({
      connection,
      instructions,
      text: JSON.stringify(input),
      schema,
      schemaName,
      image,
    });
    const payload = JSON.stringify(body);
    if (Buffer.byteLength(payload) > 6_000_000)
      throw Error("LLM 입력 자료 한도를 초과했습니다.");
    const controller = new AbortController(),
      abort = () => controller.abort(signal?.reason);
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(
      () => controller.abort(new Error("LLM 응답 시간 제한")),
      connection.timeoutMs ?? 90000,
    );
    try {
      controller.signal.throwIfAborted();
      const response = await this.fetch(endpoint, {
        method: "POST",
        redirect: "error",
        headers: {
          ...protocol.headers(key),
          "Content-Type": "application/json",
        },
        body: payload,
        signal: controller.signal,
      });
      const chunks = [];
      let bytes = 0;
      for await (const chunk of response.body) {
        bytes += chunk.length;
        if (bytes > 2_000_000) {
          controller.abort();
          throw Error("LLM 응답 크기 한도 초과");
        }
        chunks.push(Buffer.from(chunk));
      }
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!response.ok) {
        let failure;
        try {
          failure = JSON.parse(raw);
        } catch {
          /* Non-JSON error bodies stay private. */
        }
        throw providerHttpError(response.status, failure);
      }
      const result = JSON.parse(raw);
      const output = JSON.parse(protocol.parse(result));
      return {
        taskId,
        output,
        audit: {
          taskId,
          provider: provider.id,
          providerRequestId: result.id ?? null,
          actualModel: result.model ?? connection.model,
          effort: connection.effort ?? "default",
          usage: result.usage ?? null,
          requestHash: fingerprint(body),
          responseHash: fingerprint(result),
          createdAt: new Date().toISOString(),
        },
      };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    }
  }
}
