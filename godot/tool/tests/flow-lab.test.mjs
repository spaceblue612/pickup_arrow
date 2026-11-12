import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, readdir } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { FlowLabService } from "../flow-lab/service.mjs";
import { flowLabArguments } from "../src/lab-launcher.mjs";

const config = {
  width: 12,
  height: 10,
  density: 30,
  uniformity: 50,
  minLength: 2,
  maxLength: 10,
};
function engine() {
  return {
    version: "fixture",
    calls: [],
    async generate(recipe, seed, signal) {
      this.calls.push({ recipe, seed });
      if (signal.aborted) throw Error("취소");
      const y = seed % 2 === 0 ? 6 : 3;
      const paths = [
        Array.from({ length: 6 }, (_, x) => [x + 2, 2]),
        Array.from({ length: 6 }, (_, x) => [x + 2, y]),
      ];
      return {
        stage: {
          id: "TEST",
          grid_size: [12, 10],
          blocked_cells: [],
          arrows: paths.map((cells, i) => ({
            id: `A${i}`,
            head_cell: cells[0],
            cells,
            direction: "LEFT",
          })),
        },
        analysis: { has_complete_solution: true, dependency_depth: 1 },
        status: "success",
      };
    },
  };
}
async function fixture() {
  const parent = await mkdtemp(path.join(tmpdir(), "flow-lab-test-"));
  await writeFile(path.join(parent, "index.json"), '{"legacy":"untouched"}');
  const generator = engine();
  const service = await new FlowLabService({
    directory: path.join(parent, "near-flow"),
    engine: generator,
  }).init();
  return { parent, generator, service };
}
test("기존 실험과 분리해 저장하고 평가 대기 상태를 재실행 뒤 복원한다", async () => {
  const { parent, generator, service } = await fixture();
  await service.createPool({ config, seed: 42, count: 4 });
  await service.compare({ weights: { runs: 100, bends: 0 }, requested: 3 });
  const trialId = service.selection.trialId;
  assert.equal(
    generator.calls.length,
    4,
    "속성을 바꿔 고를 때 후보를 재생성하지 않는다",
  );
  assert.ok(
    generator.calls.every((call) => call.recipe.behavior === "random_fill/v1"),
  );
  await assert.rejects(
    service.compare({ weights: { runs: 50, bends: 50 }, requested: 1 }),
    /평가/,
  );
  await assert.rejects(
    service.createPool({ config, seed: 2, count: 4 }),
    /평가/,
  );
  const reopened = await new FlowLabService({
    directory: service.directory,
    engine: generator,
  }).init();
  assert.equal((await reopened.view()).trial.id, trialId);
  await reopened.evaluate({ trialId, delta: 0, note: "차이 없음" });
  const data = await reopened.exportData();
  assert.equal(data.trials[0].evaluation.delta, 0);
  assert.equal(data.pools[0].engineVersion, "fixture");
  assert.equal(data.pools[0].attempts.length, 4);
  assert.equal(
    await readFile(path.join(parent, "index.json"), "utf8"),
    '{"legacy":"untouched"}',
  );
  assert.deepEqual((await readdir(parent)).sort(), ["index.json", "near-flow"]);
  await assert.rejects(reopened.evaluate({ trialId, delta: 1 }), /이미/);
});
test("요청 방향 후보 없음·잘못된 조건·경로 이동·보류를 명확하게 처리한다", async () => {
  const { service } = await fixture();
  await assert.rejects(
    service.createPool({ config, seed: 1, count: 100 }),
    /후보/,
  );
  await assert.rejects(
    service.createPool({
      config: { ...config, minLength: 20 },
      seed: 1,
      count: 4,
    }),
    /최소/,
  );
  await service.createPool({ config, seed: 43, count: 4 });
  await assert.rejects(
    service.compare({ weights: { runs: 100, bends: 0 }, requested: 3 }),
    /찾지 못/,
  );
  await service.compare({ weights: { runs: 100, bends: 0 }, requested: -3 });
  await assert.rejects(
    service.evaluate({ trialId: service.selection.trialId, delta: 4 }),
    /변화 평가/,
  );
  await service.evaluate({ trialId: service.selection.trialId, skipped: true });
  assert.equal((await service.view()).trial.evaluation.delta, null);
  await assert.rejects(service.open({ poolId: "../../index" }), /ID/);
});
test("생성 중 취소하면 기존 선택과 기록을 보존한다", async () => {
  const { service } = await fixture();
  await service.createPool({ config, seed: 42, count: 4 });
  const original = { ...service.selection };
  let entered;
  const started = new Promise((resolve) => {
    entered = resolve;
  });
  service.engine.generate = async (_recipe, _seed, signal) => {
    entered();
    await new Promise((resolve) =>
      signal.addEventListener("abort", resolve, { once: true }),
    );
    throw Error("취소");
  };
  const generating = service.createPool({ config, seed: 42, count: 4 });
  await started;
  await assert.rejects(
    service.compare({ weights: { runs: 100, bends: 0 }, requested: 1 }),
    /진행 중/,
  );
  service.cancel();
  await assert.rejects(generating, /취소/);
  assert.deepEqual(service.selection, original);
  assert.equal((await service.view()).pools.length, 1);
});
test("평가를 저장한 뒤 속성을 바꾸지 않아도 새 시드로 다음 실험을 시작한다", async () => {
  const { service, generator } = await fixture();
  await service.createPool({ config, seed: 42, count: 4 });
  await service.compare({ weights: { runs: 80, bends: 20 }, requested: 2 });
  const previous = (await service.view()).trial;
  await assert.rejects(service.next(), /평가/);
  await service.evaluate({ trialId: previous.id, delta: 1 });
  await service.next();
  const next = await service.view();
  assert.equal(next.pool.seed, 46);
  assert.deepEqual(next.pool.config, config);
  assert.notEqual(next.pool.id, previous.poolId);
  assert.deepEqual(next.trial.weights, previous.weights);
  assert.equal(next.trial.requested, previous.requested);
  assert.equal(next.trial.evaluation, null);
  assert.equal(generator.calls.length, 8);
  assert.equal(
    (await service.exportData()).trials.find(
      (trial) => trial.id === previous.id,
    ).evaluation.delta,
    1,
  );
});
test("별도 실험실은 독립 진입점에 Electron 플랫폼 옵션을 전달한다", () => {
  const args = flowLabArguments({
    hasSwitch: (key) => key === "ozone-platform",
    getSwitchValue: () => "x11",
  });
  assert.equal(args[0], "--ozone-platform=x11");
  assert.ok(args.at(-1).endsWith("/tool/flow-lab/main.mjs"));
});
