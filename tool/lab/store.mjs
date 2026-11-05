import { mkdir, readFile, readdir, open, rename } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  canonical,
  hash,
  bytesHash,
} from "../../core/contracts/content-hash.mjs";

export async function durableJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = file + "." + randomUUID() + ".tmp",
    f = await open(temp, "wx", 0o600);
  try {
    await f.writeFile(canonical(value) + "\n");
    await f.sync();
  } finally {
    await f.close();
  }
  await rename(temp, file);
}
const validId = (id) =>
  typeof id === "string" && /^[a-zA-Z0-9_-]{1,120}$/.test(id);
export class LabStore {
  constructor(directory) {
    this.directory = directory;
    this.queue = Promise.resolve();
  }
  async init() {
    await mkdir(path.join(this.directory, "experiments"), { recursive: true });
    return this;
  }
  async select(id) {
    await durableJson(path.join(this.directory, "index.json"), {
      schemaVersion: 4,
      selectedId: id,
    });
  }
  async selection() {
    try {
      return (
        JSON.parse(
          await readFile(path.join(this.directory, "index.json"), "utf8"),
        ).selectedId ?? null
      );
    } catch (error) {
      if (error.code === "ENOENT") return null;
      throw error;
    }
  }
  async put(value) {
    const id = hash(value);
    await durableJson(
      path.join(this.directory, "objects", id + ".json"),
      value,
    );
    return id;
  }
  async object(id) {
    if (!/^[a-f0-9]{64}$/.test(id ?? "")) throw Error("자료 ID 오류");
    const v = JSON.parse(
      await readFile(
        path.join(this.directory, "objects", id + ".json"),
        "utf8",
      ),
    );
    if (hash(v) !== id) throw Error("저장 자료의 해시가 일치하지 않습니다.");
    return v;
  }
  async image(buffer) {
    const id = bytesHash(buffer);
    await mkdir(path.join(this.directory, "images"), { recursive: true });
    const f = await open(
      path.join(this.directory, "images", id + ".png"),
      "w",
      0o600,
    );
    try {
      await f.writeFile(buffer);
      await f.sync();
    } finally {
      await f.close();
    }
    return id;
  }
  async readImage(id) {
    if (!/^[a-f0-9]{64}$/.test(id ?? "")) throw Error("이미지 ID 오류");
    const b = await readFile(path.join(this.directory, "images", id + ".png"));
    if (bytesHash(b) !== id) throw Error("이미지 해시 오류");
    return b;
  }
  manifest(id) {
    if (!validId(id)) throw Error("실험 ID 오류");
    return path.join(this.directory, "experiments", id, "manifest.json");
  }
  async read(id) {
    const manifest = JSON.parse(await readFile(this.manifest(id), "utf8"));
    const state = await this.object(manifest.stateHash);
    if (state.id !== id || state.revision !== manifest.revision)
      throw Error("실험 저장 상태가 맞지 않습니다.");
    return state;
  }
  async list() {
    const entries = await readdir(path.join(this.directory, "experiments"), {
      withFileTypes: true,
    });
    const states = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !validId(entry.name)) continue;
      try {
        states.push(await this.read(entry.name));
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
    return states.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  async commit(state) {
    const stateHash = await this.put(state);
    await durableJson(this.manifest(state.id), {
      schemaVersion: 4,
      revision: state.revision,
      stateHash,
    });
    return state;
  }
  async create(state) {
    return this.lock(async () => {
      try {
        await this.read(state.id);
        throw Error("이미 존재하는 실험입니다.");
      } catch (e) {
        if (e.code !== "ENOENT") throw e;
      }
      return this.commit(state);
    });
  }
  lock(fn) {
    const task = this.queue.then(fn);
    this.queue = task.catch(() => {});
    return task;
  }
  async update(id, expected, commandId, fn) {
    return this.lock(async () => {
      const state = await this.read(id);
      if (commandId && state.commands?.includes(commandId)) return state;
      if (expected !== undefined && state.revision !== expected)
        throw Error("revision_conflict: 화면을 새로고침해 주세요.");
      await fn(state);
      state.revision++;
      if (commandId)
        state.commands = [...(state.commands ?? []), commandId].slice(-512);
      return this.commit(state);
    });
  }
  async migrateLegacy(convert) {
    let legacy;
    try {
      legacy = JSON.parse(
        await readFile(path.join(this.directory, "session.json"), "utf8"),
      );
    } catch (e) {
      if (e.code === "ENOENT") return;
      throw e;
    }
    const key = hash(legacy),
      marker = path.join(
        this.directory,
        "backups",
        "migration-" + key + ".json",
      );
    try {
      await readFile(marker);
      return;
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    await durableJson(
      path.join(this.directory, "backups", "session-" + key + ".json"),
      legacy,
    );
    for (const state of convert(structuredClone(legacy))) {
      try {
        await this.read(state.id);
      } catch (e) {
        if (e.code !== "ENOENT") throw e;
        await this.create(state);
      }
    }
    await durableJson(marker, {
      sourceHash: key,
      completedAt: new Date().toISOString(),
    });
  }
}
