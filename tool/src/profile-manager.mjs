import path from "node:path";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { atomicJson } from "./library.mjs";
import { hash } from "../../core/contracts/content-hash.mjs";
import {
  validateProfile,
  generateProfile,
} from "../../core/host/profile-generator.mjs";
export class ProfileManager {
  constructor(directory, engine) {
    this.directory = path.join(directory, "generation-profiles");
    this.engine = engine;
    this.pending = null;
    this.queue = Promise.resolve();
  }
  async state() {
    try {
      return JSON.parse(
        await readFile(path.join(this.directory, "active.json"), "utf8"),
      );
    } catch (e) {
      if (e.code === "ENOENT")
        return { revision: 0, active: null, previous: null, history: [] };
      throw e;
    }
  }
  async profile(id) {
    if (!/^[a-f0-9]{64}$/.test(id ?? "")) throw Error("프로필 해시 오류");
    const p = validateProfile(
      JSON.parse(
        await readFile(path.join(this.directory, id + ".json"), "utf8"),
      ),
    );
    if (p.packageHash !== id) throw Error("저장된 프로필 해시 불일치");
    return p;
  }
  async status() {
    const s = await this.state();
    const p = s.active ? await this.profile(s.active) : null;
    return {
      ...s,
      profile: p
        ? {
            name: p.id,
            version: p.version,
            sourceExperimentId: p.sourceExperimentId,
            targets: p.targets,
            supportedScope: p.supportedScope,
            requiredBehaviors: p.requiredBehaviors,
          }
        : null,
    };
  }
  async inspect(profile) {
    validateProfile(profile);
    if (profile.engineHash !== this.engine.version)
      throw Error(
        "실험에서 검증한 실행기와 현재 생성툴 버전이 다릅니다. 재검증해 주세요.",
      );
    const existing = await this.state(),
      samples = [];
    for (const seed of [51001, 51002, 51003]) {
      const generated = await generateProfile(this.engine, profile, { seed });
      samples.push({
        seed,
        scores: generated.scores,
        targetMet: generated.targetMet,
        attempts: generated.attempts,
      });
    }
    const pass = samples.every((v) => v.targetMet);
    const review = {
      id: randomUUID(),
      packageHash: profile.packageHash,
      expectedRevision: existing.revision,
      previous: existing.active,
      pass,
      samples,
      createdAt: new Date().toISOString(),
    };
    review.hash = hash(review);
    this.pending = { profile, review };
    return {
      review,
      profile: {
        id: profile.id,
        sourceExperimentId: profile.sourceExperimentId,
        targets: profile.targets,
        supportedScope: profile.supportedScope,
        validationReport: profile.validationReport,
        requiredBehaviors: profile.requiredBehaviors,
      },
      notice:
        "규칙 점수와 해결 가능성의 연결 검사입니다. 새로운 사람 체감 검증을 대신하지 않습니다.",
    };
  }
  transaction(fn) {
    const task = this.queue.then(fn);
    this.queue = task.catch(() => {});
    return task;
  }
  async apply(reviewHash) {
    return this.transaction(async () => {
      const p = this.pending;
      if (!p || p.review.hash !== reviewHash || !p.review.pass)
        throw Error("통과한 적용 전 검사와 적용 승인이 필요합니다.");
      const s = await this.state();
      if (s.revision !== p.review.expectedRevision)
        throw Error("활성 버전이 바뀌었습니다. 다시 검토해 주세요.");
      validateProfile(p.profile);
      if (p.profile.engineHash !== this.engine.version)
        throw Error("실행기 변경 후 재검사가 필요합니다.");
      await atomicJson(
        path.join(this.directory, p.profile.packageHash + ".json"),
        p.profile,
      );
      const next = {
        revision: s.revision + 1,
        active: p.profile.packageHash,
        previous: s.active,
        history: [
          ...s.history,
          {
            kind: "apply_profile",
            packageHash: p.profile.packageHash,
            reviewHash,
            at: new Date().toISOString(),
          },
        ],
      };
      await atomicJson(path.join(this.directory, "active.json"), next);
      try {
        const after = await generateProfile(this.engine, p.profile, {
          seed: 51001,
        });
        if (!after.targetMet) throw Error("적용 후 목표 재현 실패");
      } catch (error) {
        await atomicJson(path.join(this.directory, "active.json"), {
          ...s,
          revision: next.revision + 1,
          history: [
            ...next.history,
            {
              kind: "automatic_rollback",
              reason: error.message,
              at: new Date().toISOString(),
            },
          ],
        });
        throw Error("적용 후 검사 실패로 이전 버전을 복원했습니다.");
      }
      this.pending = null;
      return this.status();
    });
  }
  async rollback(expectedRevision) {
    return this.transaction(async () => {
      const s = await this.state();
      if (s.revision !== expectedRevision || !s.previous)
        throw Error("되돌릴 이전 버전을 확인해 주세요.");
      const previous = await this.profile(s.previous);
      if (previous.engineHash !== this.engine.version)
        throw Error("이전 프로필이 현재 실행기와 호환되지 않습니다.");
      await atomicJson(path.join(this.directory, "active.json"), {
        revision: s.revision + 1,
        active: s.previous,
        previous: s.active,
        history: [
          ...s.history,
          { kind: "rollback_profile", at: new Date().toISOString() },
        ],
      });
      return this.status();
    });
  }
  async generate(targets) {
    const s = await this.state();
    if (!s.active) throw Error("적용한 학습 배치 로직이 없습니다.");
    const profile = await this.profile(s.active);
    if (profile.engineHash !== this.engine.version)
      throw Error("프로필 실행기 버전이 바뀌었습니다.");
    return generateProfile(this.engine, profile, {
      targets,
      seed: Math.floor(Math.random() * 1_000_000_000),
    });
  }
}
