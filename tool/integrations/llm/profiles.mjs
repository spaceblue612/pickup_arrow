import path from "node:path";
import { mkdir, readFile, open, rename, unlink } from "node:fs/promises";
import { randomUUID, createHash } from "node:crypto";
import {
  PROVIDERS,
  CATALOG_DATE,
  providerOf,
  validateConnection,
} from "./catalog.mjs";

export const fingerprint = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
async function writeJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = file + "." + randomUUID() + ".tmp";
  try {
    const handle = await open(temporary, "wx", 0o600);
    try {
      await handle.writeFile(JSON.stringify(value, null, 2));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch(() => {});
  }
}

// Portable Node storage. The host injects its own encryption and runtime-change policy.
export class ConnectionProfiles {
  constructor({
    file,
    secrets,
    providers = PROVIDERS,
    environment = process.env,
  }) {
    this.file = file;
    this.secrets = secrets;
    this.providers = providers;
    this.environment = environment;
    this.sessionKeys = new Map();
    this.pending = Promise.resolve();
    this.state = {
      schemaVersion: 1,
      revision: 0,
      activeId: null,
      profiles: [],
    };
  }
  async init({ legacyFile } = {}) {
    try {
      this.state = JSON.parse(await readFile(this.file, "utf8"));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      if (legacyFile) {
        let old;
        try {
          old = JSON.parse(await readFile(legacyFile, "utf8"));
        } catch (e) {
          if (e.code !== "ENOENT") throw e;
        }
        if (old?.model) {
          const preset = this.providers.find(
            (p) =>
              p.endpoint === old.endpoint &&
              p.models.some((m) => m.id === old.model),
          );
          const profile = {
            ...validateConnection(
              { ...old, provider: preset?.id ?? "custom-responses" },
              this.providers,
            ),
            id: randomUUID(),
            name: "이전 연결",
            credentialRevision: 1,
            encryptedKey: old.encryptedKey ?? null,
          };
          this.state.profiles = [profile];
          this.state.activeId = profile.id;
          await writeJson(this.file, this.state);
        }
      }
    }
    if (
      this.state.schemaVersion !== 1 ||
      !Array.isArray(this.state.profiles) ||
      (this.state.activeId &&
        !this.state.profiles.some((p) => p.id === this.state.activeId))
    )
      throw Error("LLM 연결 저장 자료가 올바르지 않습니다.");
    return this;
  }
  serialize(operation) {
    const next = this.pending.then(operation);
    this.pending = next.catch(() => {});
    return next;
  }
  environmentKey(profile) {
    const provider = providerOf(profile.provider, this.providers);
    return provider.endpoint === profile.endpoint && provider.environmentKey
      ? this.environment[provider.environmentKey]
      : undefined;
  }
  describe(profile) {
    if (!profile)
      return {
        id: null,
        version: "no-connection",
        keyAvailable: false,
        verified: false,
      };
    const { encryptedKey, verification, credentialRevision, ...publicValue } =
      profile;
    const { name, ...runtime } = publicValue;
    const version = fingerprint({ ...runtime, credentialRevision });
    const persistence = this.sessionKeys.has(profile.id)
      ? "session"
      : encryptedKey
        ? "encrypted"
        : this.environmentKey(profile)
          ? "environment"
          : "none";
    return {
      ...publicValue,
      version,
      verified: verification?.version === version,
      verifiedAt: verification?.at ?? null,
      keyPersistence: persistence,
      requiresApiKey:
        providerOf(profile.provider, this.providers).requiresApiKey !== false,
      keyAvailable: persistence !== "none",
    };
  }
  snapshot() {
    return {
      ...this.describe(
        this.state.profiles.find((p) => p.id === this.state.activeId),
      ),
      activeId: this.state.activeId,
      revision: this.state.revision,
      profiles: this.state.profiles.map((p) => this.describe(p)),
      catalog: { date: CATALOG_DATE, providers: this.providers },
    };
  }
  async key(snapshot = this.snapshot()) {
    const profile = this.state.profiles.find((p) => p.id === snapshot.id);
    if (
      !profile ||
      this.state.activeId !== snapshot.id ||
      this.describe(profile).version !== snapshot.version
    )
      throw Error("연결 설정이 바뀌었습니다.");
    if (this.sessionKeys.has(profile.id))
      return this.sessionKeys.get(profile.id);
    if (profile.encryptedKey) {
      if (!this.secrets?.canPersist())
        throw Error("저장된 API 키를 복호화할 수 없습니다.");
      return this.secrets.decrypt(Buffer.from(profile.encryptedKey, "base64"));
    }
    return this.environmentKey(profile);
  }
  change(action, input = {}, { beforeRuntimeChange = async () => {} } = {}) {
    return this.serialize(async () => {
      if (
        input.expectedRevision !== undefined &&
        input.expectedRevision !== this.state.revision
      )
        throw Error("연결 목록이 바뀌었습니다. 다시 확인해 주세요.");
      const next = structuredClone(this.state),
        keys = new Map(this.sessionKeys);
      const previous = this.snapshot();
      if (action === "save") {
        const old = next.profiles.find((p) => p.id === input.id);
        if (input.id && !old) throw Error("저장된 연결을 찾을 수 없습니다.");
        const name = typeof input.name === "string" ? input.name.trim() : "";
        if (!name || name.length > 80)
          throw Error("연결 이름을 1~80자로 입력해 주세요.");
        const value = validateConnection(input, this.providers);
        const changedOrigin =
          old &&
          (old.provider !== value.provider || old.endpoint !== value.endpoint);
        const profile = {
          ...value,
          verification: old?.verification ?? null,
          id: old?.id ?? randomUUID(),
          name,
          credentialRevision: old?.credentialRevision ?? 0,
          encryptedKey: old?.encryptedKey ?? null,
        };
        if (changedOrigin || input.clearKey) {
          profile.encryptedKey = null;
          keys.delete(profile.id);
          profile.credentialRevision++;
        }
        if (value.provider === "codex-cli" && input.apiKey)
          throw Error("Codex 모드는 API 키 대신 ChatGPT 로그인을 사용합니다.");
        if (input.apiKey) {
          if (typeof input.apiKey !== "string" || input.apiKey.length > 1000)
            throw Error("API 키 형식 오류");
          profile.credentialRevision++;
          if (this.secrets?.canPersist()) {
            profile.encryptedKey = this.secrets
              .encrypt(input.apiKey)
              .toString("base64");
            keys.delete(profile.id);
          } else {
            profile.encryptedKey = null;
            keys.set(profile.id, input.apiKey);
          }
        }
        if (old) next.profiles[next.profiles.indexOf(old)] = profile;
        else next.profiles.push(profile);
        // Saving never selects a connection, including the first one.
      } else if (action === "select") {
        if (!next.profiles.some((p) => p.id === input.id))
          throw Error("사용할 연결을 선택해 주세요.");
        next.activeId = input.id;
      } else if (action === "delete") {
        if (!next.profiles.some((p) => p.id === input.id))
          throw Error("삭제할 연결을 찾을 수 없습니다.");
        next.profiles = next.profiles.filter((p) => p.id !== input.id);
        keys.delete(input.id);
        if (next.activeId === input.id) next.activeId = null;
      } else throw Error("알 수 없는 연결 관리 작업입니다.");
      const current = this.describe(
        next.profiles.find((p) => p.id === next.activeId),
      );
      if (previous.version !== current.version) await beforeRuntimeChange();
      next.revision++;
      await writeJson(this.file, next);
      this.state = next;
      this.sessionKeys = keys;
      return this.snapshot();
    });
  }
  markVerified(version) {
    return this.serialize(async () => {
      const profile = this.state.profiles.find(
        (p) => p.id === this.state.activeId,
      );
      if (!profile || this.describe(profile).version !== version)
        throw Error("연결 설정이 바뀌었습니다.");
      const next = structuredClone(this.state);
      next.profiles.find((p) => p.id === profile.id).verification = {
        version,
        at: new Date().toISOString(),
      };
      await writeJson(this.file, next);
      this.state = next;
    });
  }
}
