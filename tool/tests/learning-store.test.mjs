import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { LabStore, durableJson } from "../lab/store.mjs";
import {
  legacyExperiments,
  createExperiment,
} from "../lab/domain/experiment.mjs";
test("이관은 원본·메모·척도를 보존하고 재실행해도 중복 생성하지 않는다", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "lab-migration-")),
    old = {
      schemaVersion: 3,
      selectedId: "old",
      experiments: [
        {
          id: "old",
          name: "이전",
          config: {
            width: 12,
            height: 9,
            density: 40,
            uniformity: 0,
            minLength: 2,
            maxLength: 8,
          },
          comment: "개인 메모",
          status: "running",
          runs: [{ id: "old-run", scalePoints: 3, report: { mean: 2 } }],
          history: [
            {
              id: "r",
              runId: "old-run",
              scores: [1, 2, 3, 0],
              note: "회차 메모",
            },
          ],
          current: { id: "pending", stage: null },
        },
      ],
    };
  await durableJson(path.join(directory, "session.json"), old);
  const store = await new LabStore(directory).init();
  await store.migrateLegacy(legacyExperiments);
  await store.migrateLegacy(legacyExperiments);
  const states = await store.list();
  assert.equal(states.length, 1);
  assert.equal(states[0].status, "paused");
  assert.equal(states[0].comment, "개인 메모");
  assert.equal(states[0].rounds[0].evaluation.note, "회차 메모");
  assert.equal(states[0].rounds[0].scalePoints, 3);
  assert.equal(states[0].rounds[0].predictionId, undefined);
  assert.deepEqual(
    JSON.parse(await readFile(path.join(directory, "session.json"), "utf8")),
    old,
  );
});
test("저장 자료 손상과 오래된 변경 번호를 거부하고 중복 명령을 재실행하지 않는다", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "lab-store-")),
    store = await new LabStore(directory).init(),
    state = createExperiment();
  await store.create(state);
  await store.update(state.id, 0, "same", (s) => {
    s.comment = "saved";
  });
  await store.update(state.id, 0, "same", () => {
    throw Error("중복 실행");
  });
  await assert.rejects(
    store.update(state.id, 0, "other", () => {}),
    /revision_conflict/,
  );
  const manifest = JSON.parse(await readFile(store.manifest(state.id), "utf8"));
  await writeFile(
    path.join(directory, "objects", manifest.stateHash + ".json"),
    "{}",
  );
  await assert.rejects(store.read(state.id), /해시/);
});
