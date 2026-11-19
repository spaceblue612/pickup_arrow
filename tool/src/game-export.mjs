import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { atomicJson } from "./library.mjs";
import {
  checkBundle,
  runtimeStage,
  MAX_STAGES,
} from "../../core/contracts/stage-bundle.mjs";
export function checkExportList(value) {
  if (
    !value ||
    value.schema_version !== 1 ||
    !Array.isArray(value.entries) ||
    value.entries.length > MAX_STAGES
  )
    throw Error("전송 목록 형식이 올바르지 않습니다.");
  const ids = new Set();
  for (const entry of value.entries) {
    if (
      !entry ||
      !["stage_id", "candidate_id", "version_id"].every(
        (key) =>
          typeof entry[key] === "string" &&
          entry[key].length > 0 &&
          entry[key].length <= 200,
      )
    )
      throw Error("전송 대상의 맵·후보·버전을 지정해 주세요.");
    if (ids.has(entry.stage_id))
      throw Error(`이미 추가된 맵입니다: ${entry.stage_id}`);
    ids.add(entry.stage_id);
  }
  return structuredClone(value);
}
export function resolveExport(entry, library) {
  const stage = library.stages.find((s) => s.id === entry.stage_id);
  if (!stage || stage.archived)
    throw Error(`${entry.stage_id}: 삭제되었거나 보관된 맵입니다.`);
  const candidate = stage.candidates.find((c) => c.id === entry.candidate_id);
  const version = candidate?.versions.find((v) => v.id === entry.version_id);
  if (!version)
    throw Error(
      `${entry.stage_id}: 지정한 후보 또는 저장 버전을 찾을 수 없습니다.`,
    );
  if (version.draft.stage.id !== entry.stage_id)
    throw Error(`${entry.stage_id}: 맵 ID가 일치하지 않습니다.`);
  return runtimeStage(version.draft.stage);
}
export class GameExportStore {
  constructor(
    directory,
    target = fileURLToPath(new URL("../../unity/Assets/Resources/stages.json", import.meta.url)),
  ) {
    this.file = path.join(directory, "game-export.json");
    this.target = target;
    this.queue = Promise.resolve();
    this.publishing = false;
  }
  async load() {
    await this.queue;
    try {
      return checkExportList(JSON.parse(await readFile(this.file, "utf8")));
    } catch (e) {
      if (e.code === "ENOENT") return { schema_version: 1, entries: [] };
      throw e;
    }
  }
  save(value) {
    if (this.publishing)
      return Promise.reject(
        Error("게임 내보내기 중에는 목록을 변경할 수 없습니다."),
      );
    const copy = checkExportList(value);
    const job = this.queue.then(async () => {
      await atomicJson(this.file, copy);
      return copy;
    });
    this.queue = job.catch(() => {});
    return job;
  }
  async publish(library, analyze) {
    if (this.publishing) throw Error("게임 내보내기가 진행 중입니다.");
    this.publishing = true;
    try {
      const list = await this.load();
      if (!list.entries.length) throw Error("게임에 보낼 맵을 추가해 주세요.");
      const stages = list.entries.map((entry) => resolveExport(entry, library));
      const bundle = checkBundle({ schema_version: 1, stages });
      const errors = [];
      for (const stage of stages) {
        try {
          const result = await analyze(stage);
          if (!result.validation?.valid)
            throw Error(
              result.validation?.errors?.join(", ") || "규칙 검사 실패",
            );
          if (result.analysis?.solution_status !== "solved")
            throw Error("전체 클리어가 불가능한 맵입니다.");
        } catch (e) {
          errors.push(`${stage.id}: ${e.message}`);
        }
      }
      if (errors.length) throw Error(errors.join("\n"));
      await atomicJson(this.target, bundle);
      return { path: this.target, stageIds: stages.map((s) => s.id) };
    } finally {
      this.publishing = false;
    }
  }
}
