import { StructuredClient } from "../../integrations/llm/client.mjs";
import {
  TASK_SCHEMAS,
  TASK_INSTRUCTIONS,
  validateOutput,
  buildTaskSchema,
} from "./tasks.mjs";
// Existing lab entry point. The portable client handles provider-specific APIs.
export class ResponsesAdapter {
  constructor({ fetchImpl = fetch, key, allowHttp = false, codexClient } = {}) {
    this.fetch = fetchImpl;
    this.client = new StructuredClient({
      fetchImpl: (...args) => this.fetch(...args),
      key,
      allowHttp,
      codexClient,
    });
  }
  async execute(kind, input, connection, { signal, image, taskId } = {}) {
    if (!TASK_SCHEMAS[kind]) throw Error("LLM 작업이 설정되지 않았습니다.");
    if (kind === "predict_board" && (!Buffer.isBuffer(image) || !image.length))
      throw Error("판 분석용 PNG 이미지가 없습니다.");
    const result = await this.client.execute({
      connection,
      instructions: TASK_INSTRUCTIONS,
      input: { kind, ...input },
      schema: buildTaskSchema(kind, input),
      schemaName: kind,
      image: kind === "predict_board" ? image : undefined,
      signal,
      taskId,
    });
    result.audit.kind = kind;
    try {
      result.output = validateOutput(kind, result.output, input);
    } catch (error) {
      error.validationResult = result;
      throw error;
    }
    return result;
  }
}
