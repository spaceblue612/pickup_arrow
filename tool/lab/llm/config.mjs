import path from "node:path";
import { ConnectionProfiles } from "../../integrations/llm/profiles.mjs";
// The host injects Electron encryption; the reusable module has no Electron dependency.
export class ConnectionSettings {
  constructor(directory, secureStorage) {
    this.legacyFile = path.join(directory, "connection.json");
    this.profiles = new ConnectionProfiles({
      file: path.join(directory, "connections.json"),
      secrets: {
        canPersist: () =>
          !!secureStorage?.isEncryptionAvailable() &&
          secureStorage.getSelectedStorageBackend?.() !== "basic_text",
        encrypt: (key) => secureStorage.encryptString(key),
        decrypt: (value) => secureStorage.decryptString(value),
      },
    });
  }
  async init() {
    await this.profiles.init({ legacyFile: this.legacyFile });
    return this;
  }
  public() {
    return this.profiles.snapshot();
  }
  key(snapshot) {
    return this.profiles.key(snapshot);
  }
  change(action, input, hooks) {
    return this.profiles.change(action, input, hooks);
  }
  markVerified(version) {
    return this.profiles.markVerified(version);
  }
}
