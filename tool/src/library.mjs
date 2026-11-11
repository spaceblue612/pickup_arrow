import { checkStage } from "../../core/contracts/stage.mjs";
export { checkStage } from "../../core/contracts/stage.mjs";
import {
  readFile,
  writeFile,
  rename,
  mkdir,
  copyFile,
  unlink,
  open,
} from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

export const emptyLibrary = () => ({
  schema_version: 1,
  revision: 0,
  stages: [],
});
const object = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value) =>
  typeof value === "string" && value.length > 0 && value.length <= 200;
function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}
export function checkDraft(draft) {
  requireValue(object(draft), "초안 형식 오류");
  checkStage(draft.stage);
  requireValue(
    Array.isArray(draft.regions) && draft.regions.length <= 1000,
    "영역 목록 오류",
  );
  for (const r of draft.regions)
    requireValue(
      object(r) &&
        text(r.id) &&
        text(r.name) &&
        Array.isArray(r.cells) &&
        r.cells.length <= 10000 &&
        r.cells.every(
          (c) =>
            Array.isArray(c) && c.length === 2 && c.every(Number.isInteger),
        ),
      "영역 형식 오류",
    );
  requireValue(
    object(draft.targets) && object(draft.roles),
    "맵 조건 형식 오류",
  );
  if (draft.placementSteps !== undefined) {
    requireValue(Array.isArray(draft.placementSteps), "배치 단계 목록 오류");
    const ids = new Set();
    for (const step of draft.placementSteps) {
      requireValue(object(step) && text(step.id) && !ids.has(step.id) && ["logic", "fill"].includes(step.kind) && typeof step.targetId === "string" && text(step.targetName) && text(step.at) && Number.isFinite(step.percent) && step.percent >= 0 && step.percent <= 100 && [step.requested, step.added, step.seed].every(Number.isSafeInteger) && step.requested >= 0 && step.added > 0 && Array.isArray(step.arrowIds) && step.arrowIds.every(text), "배치 단계 형식 오류");
      ids.add(step.id);
      for (const snapshot of [step.before, step.after]) {
        requireValue(object(snapshot) && !Object.hasOwn(snapshot, "placementSteps"), "배치 단계 복원본 형식 오류");
        checkDraft(snapshot);
        requireValue(snapshot.stage.id === draft.stage.id, "배치 단계와 스테이지 ID가 다릅니다.");
      }
    }
  }
  requireValue(
    JSON.stringify(draft).length <= 4_000_000,
    "초안 크기 제한을 초과했습니다.",
  );
  return draft;
}
export function checkLibrary(library) {
  requireValue(
    object(library) &&
      library.schema_version === 1 &&
      Number.isSafeInteger(library.revision) &&
      library.revision >= 0 &&
      Array.isArray(library.stages) &&
      library.stages.length <= 10000,
    "지원하지 않는 제작 데이터입니다.",
  );
  const ids = new Set();
  for (const s of library.stages) {
    requireValue(
      object(s) &&
        /^STAGE-\d{3,}$/.test(s.id) &&
        !ids.has(s.id) &&
        typeof s.archived === "boolean" &&
        Array.isArray(s.candidates),
      "스테이지 ID 또는 후보 목록 오류",
    );
    ids.add(s.id);
    const candidates = new Set();
    for (const c of s.candidates) {
      requireValue(
        object(c) &&
          text(c.id) &&
          !candidates.has(c.id) &&
          text(c.name) &&
          Array.isArray(c.versions),
        "후보 형식 오류",
      );
      candidates.add(c.id);
      const versions = new Set();
      for (const v of c.versions) {
        requireValue(
          object(v) && text(v.id) && !versions.has(v.id) && text(v.at),
          "버전 형식 오류",
        );
        versions.add(v.id);
        checkDraft(v.draft);
        requireValue(
          v.draft.stage.id === s.id,
          "후보와 스테이지 ID가 다릅니다.",
        );
      }
    }
  }
  for (const stage of library.stages) {
    if (stage.mainCandidateId !== undefined && stage.mainCandidateId !== null)
      requireValue(stage.candidates.some(candidate => candidate.id === stage.mainCandidateId), "대표 후보가 후보 목록에 없습니다.");
  }
  requireValue(
    JSON.stringify(library).length <= 32_000_000,
    "제작 데이터가 32MB 제한을 초과했습니다. 백업 후 분리가 필요합니다.",
  );
  return library;
}
async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw new Error(
      "파일을 읽을 수 없습니다. 원본은 보존됩니다: " +
        file +
        " · " +
        error.message,
    );
  }
}
export async function atomicJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = file + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temporary, JSON.stringify(value, null, 2) + "\n", {
      flag: "wx",
      mode: 0o600,
    });
    const handle = await open(temporary, "r+");
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
    try {
      await copyFile(file, file + ".bak");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
}
export class LibraryStore {
  constructor(directory) {
    this.directory = directory;
    this.queue = Promise.resolve();
  }
  async load() {
    return checkLibrary(
      await readJson(path.join(this.directory, "library.json"), emptyLibrary()),
    );
  }
  async lastSelection() {
    let value;
    try { value = await readJson(path.join(this.directory, "selection.json"), null); }
    catch (error) { console.error("마지막 선택을 불러오지 못했습니다:", error.message); return null; }
    return value && typeof value.stageId === "string" && (value.candidateId === null || typeof value.candidateId === "string") ? value : null;
  }
  rememberSelection(stageId, candidateId) {
    const operation = this.queue.then(async () => {
      const library = await this.load();
      const stage = library.stages.find(item => item.id === stageId);
      requireValue(stage && (candidateId === null || stage.candidates.some(item => item.id === candidateId)), "선택한 후보가 없습니다.");
      await atomicJson(path.join(this.directory, "selection.json"), { stageId, candidateId });
    });
    this.queue = operation.catch(() => {});
    return operation;
  }
  deleteCandidate(stageId, candidateId, expectedRevision) {
    const operation = this.queue.then(async () => {
      const current = await this.load();
      requireValue(current.revision === expectedRevision, "저장 충돌: 최신 데이터를 다시 열어 주세요.");
      const stage = current.stages.find(item => item.id === stageId);
      requireValue(stage && stage.candidates.some(item => item.id === candidateId), "삭제할 후보가 없습니다.");
      stage.candidates = stage.candidates.filter(item => item.id !== candidateId);
      if (stage.mainCandidateId === candidateId) stage.mainCandidateId = stage.candidates[0]?.id ?? null;
      current.revision += 1;
      checkLibrary(current);
      await atomicJson(path.join(this.directory, "library.json"), current);
      return current;
    });
    this.queue = operation.catch(() => {});
    return operation;
  }
  save(library, expectedRevision) {
    const operation = this.queue.then(async () => {
      checkLibrary(library);
      const current = await this.load();
      requireValue(
        current.revision === expectedRevision,
        "저장 충돌: 최신 데이터를 다시 열어 주세요. 현재 파일은 변경하지 않았습니다.",
      );
      // Old snapshots are immutable; new versions may only be appended.
      for (const oldStage of current.stages) {
        const stage = library.stages.find((s) => s.id === oldStage.id);
        requireValue(stage, "스테이지 삭제 대신 보관을 사용해 주세요.");
        for (const oldCandidate of oldStage.candidates) {
          const candidate = stage.candidates.find(
            (c) => c.id === oldCandidate.id,
          );
          requireValue(candidate, "저장한 후보 이력은 삭제할 수 없습니다.");
          for (const version of oldCandidate.versions)
            requireValue(
              JSON.stringify(
                candidate.versions.find((v) => v.id === version.id),
              ) === JSON.stringify(version),
              "기존 버전을 수정할 수 없습니다. 새 버전으로 저장해 주세요.",
            );
        }
      }
      const saved = structuredClone(library);
      saved.revision = current.revision + 1;
      await atomicJson(path.join(this.directory, "library.json"), saved);
      return saved;
    });
    this.queue = operation.catch(() => {});
    return operation;
  }
  async recovery() {
    return readJson(path.join(this.directory, "recovery.json"), null);
  }
  recover(value) {
    const operation = this.queue.then(async () => {
      if (value !== null) {
        requireValue(
          object(value) &&
            text(value.stageId) &&
            (value.candidateId === null || text(value.candidateId)),
          "복구본 형식 오류",
        );
        checkDraft(value.draft);
        requireValue(value.stageId === value.draft.stage.id, "복구본 ID 오류");
      }
      await atomicJson(path.join(this.directory, "recovery.json"), value);
    });
    this.queue = operation.catch(() => {});
    return operation;
  }
}
