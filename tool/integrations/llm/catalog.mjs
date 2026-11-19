// Official documentation snapshot. No network calls or credentials are needed to browse it.
export const CATALOG_DATE = "2026-11-02";
const full = ["low", "medium", "high", "xhigh", "max"];
const model = (id, label, efforts, source) => ({
  id,
  label,
  efforts,
  source,
  image: true,
  structured: true,
});
const openai = (id, label, efforts = full) =>
  model(
    id,
    label,
    efforts,
    `https://developers.openai.com/api/docs/models/${id}`,
  );
const claude = (id, label) =>
  model(id, label, full, "https://platform.claude.com/docs/en/models/overview");
export const PROVIDERS = [
  {
    id: "openai",
    label: "GPT · OpenAI",
    endpoint: "https://api.openai.com/v1/responses",
    protocol: "responses",
    environmentKey: "OPENAI_API_KEY",
    sources: [
      "https://developers.openai.com/api/docs/models",
      "https://developers.openai.com/api/reference/resources/responses/methods/create",
    ],
    models: [
      openai("gpt-6.1-sol", "GPT-6.1 Sol"),
      openai("gpt-6-astra", "GPT-6 Astra"),
      openai("gpt-6.1-terra", "GPT-6.1 Terra", ["none", ...full]),
      openai("gpt-6-luna", "GPT-6 Luna", ["none", ...full]),
      openai("gpt-5.4-mini", "GPT-5.4 mini", [
        "none",
        "low",
        "medium",
        "high",
        "xhigh",
      ]),
    ],
  },
  {
    id: "anthropic",
    label: "Claude · Anthropic",
    endpoint: "https://api.anthropic.com/v1/messages",
    protocol: "messages",
    environmentKey: "ANTHROPIC_API_KEY",
    sources: [
      "https://platform.claude.com/docs/en/models/overview",
      "https://platform.claude.com/docs/en/build-with-claude/effort",
      "https://platform.claude.com/docs/en/build-with-claude/structured-outputs",
      "https://platform.claude.com/docs/en/api/messages/create",
    ],
    models: [
      claude("claude-sonnet-5-5", "Claude Sonnet 5.5"),
      claude("claude-opus-5-5", "Claude Opus 5.5"),
      claude("claude-haiku-5-5", "Claude Haiku 5.5"),
      claude("claude-fable-5-1", "Claude Fable 5.1"),
    ],
  },
  {
    id: "codex-cli",
    label: "Codex · PC 설치 / ChatGPT 로그인",
    protocol: "codex",
    requiresApiKey: false,
    sources: [
      "https://learn.chatgpt.com/docs/non-interactive-mode",
      "https://learn.chatgpt.com/docs/models",
    ],
    models: [
      model(
        "gpt-6.1-sol",
        "GPT-6.1 Sol",
        full,
        "https://learn.chatgpt.com/docs/models",
      ),
      model(
        "gpt-6.1-terra",
        "GPT-6.1 Terra",
        full,
        "https://learn.chatgpt.com/docs/models",
      ),
      model(
        "gpt-6-astra",
        "GPT-6 Astra",
        full,
        "https://learn.chatgpt.com/docs/models",
      ),
      model(
        "gpt-6-luna",
        "GPT-6 Luna",
        full,
        "https://learn.chatgpt.com/docs/models",
      ),
    ],
  },
  {
    id: "custom-responses",
    label: "호환 API · 직접 설정",
    protocol: "responses",
    models: [],
    sources: [],
  },
];
export function providerOf(id, providers = PROVIDERS) {
  const provider = providers.find((p) => p.id === id);
  if (!provider) throw Error("지원하지 않는 LLM 공급자입니다.");
  return provider;
}
export function validateConnection(input, providers = PROVIDERS) {
  const provider = providerOf(input.provider, providers);
  const id = typeof input.model === "string" ? input.model.trim() : "";
  if (!id || id.length > 200) throw Error("사용할 모델을 선택해 주세요.");
  const selected = provider.models.find((m) => m.id === id);
  if (provider.models.length && !selected)
    throw Error("공식 목록에서 모델을 선택해 주세요.");
  const effort = input.effort ?? "default";
  if (effort !== "default" && !selected?.efforts.includes(effort))
    throw Error("이 모델에서 지원하지 않는 추론 강도입니다.");
  if (provider.protocol === "codex") {
    if (input.executable != null && typeof input.executable !== "string")
      throw Error("Codex 실행 파일 경로가 올바르지 않습니다.");
    const executable = input.executable?.trim() || "codex";
    if (
      typeof executable !== "string" ||
      executable.length > 1000 ||
      /[\r\n\0]/.test(executable)
    )
      throw Error("Codex 실행 파일 경로가 올바르지 않습니다.");
    return {
      provider: provider.id,
      model: id,
      effort,
      executable,
      timeoutMs: 300000,
      outputLimit: 8192,
    };
  }
  const endpoint = new URL(provider.endpoint ?? input.endpoint);
  if (
    endpoint.protocol !== "https:" ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash
  )
    throw Error("LLM 주소는 인증 정보가 없는 HTTPS 주소여야 합니다.");
  return {
    provider: provider.id,
    endpoint: endpoint.href,
    model: id,
    effort,
    timeoutMs: 90000,
    outputLimit: 8192,
  };
}
