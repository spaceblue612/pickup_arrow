import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { hash } from "../../core/contracts/content-hash.mjs";
import {
  CRITERIA,
  constantRule,
} from "../../core/contracts/placement-learning.mjs";
import { ProfileManager } from "../src/profile-manager.mjs";
import { fixtureEngine } from "./learning-fixture.mjs";
function profile(id) {
  const config = {
    width: 12,
    height: 10,
    density: 40,
    uniformity: 0,
    minLength: 2,
    maxLength: 8,
  };
  const p = {
    schemaVersion: 1,
    id,
    version: 1,
    sourceExperimentId: "experiment",
    engineHash: "fixture-engine-v1",
    confirmedCandidateHash: "rule-hash",
    criteria: CRITERIA,
    featureVersion: "visual-features/v1",
    predictionRule: constantRule(),
    placementPolicy: {
      schemaVersion: 1,
      entries: [
        {
          targets: [
            [1, 5],
            [1, 5],
            [1, 5],
            [1, 5],
          ],
          priority: 0,
          recipe: {
            behavior: "random_fill/v1",
            config,
            companions: 2,
            spacing: 1,
          },
        },
      ],
    },
    supportedScope: Object.fromEntries(
      Object.entries(config).map(([k, v]) => [k, [v, v]]),
    ),
    targets: [3, 3, 3, 3],
    candidateLimit: 2,
    validationPolicy: { tolerance: 0 },
    validationReport: { verdict: "pass", ruleHash: "rule-hash" },
    confirmApprovalId: "approved",
  };
  return { ...p, packageHash: hash(p) };
}
test("검사와 적용을 분리하고 승인한 버전만 활성화하며 이전 버전을 복원한다", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "profile-apply-")),
    manager = new ProfileManager(directory, fixtureEngine());
  const p = profile("first"),
    review = await manager.inspect(p);
  assert.equal((await manager.status()).active, null);
  await assert.rejects(manager.apply("not-approved"), /승인/);
  await manager.apply(review.review.hash);
  assert.equal((await manager.status()).active, p.packageHash);
  await assert.rejects(
    manager.inspect({ ...p, targets: [5, 5, 5, 5] }),
    /해시/,
  );
  const second = profile("second"),
    review2 = await manager.inspect(second);
  await manager.apply(review2.review.hash);
  let status = await manager.status();
  assert.equal(status.active, second.packageHash);
  await assert.rejects(manager.rollback(0), /이전 버전/);
  status = await manager.rollback(status.revision);
  assert.equal(status.active, p.packageHash);
  assert.ok((await manager.generate([3, 3, 3, 3])).stage.arrows.length);
  await assert.rejects(manager.generate([4, 4, 4, 4]), /검증/);
});
