import {
  CRITERIA,
  FEATURE_VERSION,
  predictRule,
} from "../../core/contracts/placement-learning.mjs";
export const fixtureConnection = {
  provider: "fixture",
  endpoint: "https://fixture.invalid/responses",
  model: "fixture-model",
  version: "fixture-connection-v1",
  keyAvailable: true,
  verified: true,
  keyPersistence: "none",
};
export const fixtureRule = {
  schemaVersion: 1,
  featureVersion: FEATURE_VERSION,
  items: CRITERIA.map((criterionId) => ({
    criterionId,
    intercept: 0,
    terms: [{ featureId: "occupancy_ratio", weight: 5 }],
    interactions: [],
    thresholds: [1, 2, 3, 4],
  })),
};
export class FixtureAdapter {
  constructor() {
    this.calls = [];
    this.turn = 0;
  }
  async execute(kind, input, connection, { signal, image, taskId } = {}) {
    if (signal?.aborted) throw Error("취소됨");
    this.calls.push({ kind, input: structuredClone(input), hasImage: !!image });
    let output;
    if (kind === "select_exploration") {
      const config = structuredClone(input.baseConfig);
      for (const [k, [lo, hi]] of Object.entries(input.scope))
        config[k] = Math.max(lo, Math.min(hi, config[k]));
      config.density = Math.max(
        input.scope.density[0],
        Math.min(
          input.scope.density[1],
          [15, 75, 30, 60, 45, 85][this.turn++ % 6],
        ),
      );
      output = {
        recipe: {
          behavior: "random_fill/v1",
          config,
          companions: 2,
          spacing: 1,
        },
        reason: "검사용 조건 순환 (실제 LLM 아님)",
      };
    } else if (kind === "predict_board") {
      const scores = predictRule(fixtureRule, input.features);
      output = {
        items: CRITERIA.map((criterionId, i) => ({
          criterionId,
          score: scores[i],
          reason: "고정 응답을 이용한 연결 검사",
          uncertainty: "학습 성능 검사가 아님",
        })),
      };
    } else if (kind === "compare_and_propose") {
      const config = Object.fromEntries(
        Object.entries(input.scope).map(([k, [a, b]]) => [
          k,
          Math.round((a + b) / 2),
        ]),
      );
      config.density = Math.max(
        input.scope.density[0],
        Math.min(input.scope.density[1], 50),
      );
      output = {
        summary: "검사용 점유율 규칙",
        rule: structuredClone(fixtureRule),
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
        evidenceIds: input.trainingEvidence.map((v) => v.id),
        counterexampleIds: [],
        newBehaviors: [],
      };
    } else if (kind === "adjust_target")
      output = {
        recipe: structuredClone(input.options[0].recipe),
        reason: "이전 기준을 유지하며 한 속성만 조절하는 검사",
      };
    else if (kind === "plan_target")
      output = {
        recipe: structuredClone(input.placementPolicy.entries[0].recipe),
        reason: "검사용 실행 정책 재사용",
      };
    else throw Error("검사하지 않은 작업: " + kind);
    return {
      taskId,
      output,
      audit: { kind, actualModel: "fixture-model", fixture: true },
    };
  }
}
export const fixtureImage = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVZkAAAAASUVORK5CYII=",
  "base64",
);
export function fixtureEngine() {
  return {
    version: "fixture-engine-v1",
    cancel() {},
    async generate(recipe, seed) {
      const [w, h] = [recipe.config.width, recipe.config.height],
        length = Math.max(
          2,
          Math.min(w - 1, Math.round((w * recipe.config.density) / 100)),
        );
      const count = Math.max(1, Math.floor((h * recipe.config.density) / 100));
      const arrows = [];
      for (let y = 1; y <= count; y++) {
        const start = 1 + ((seed + y) % Math.max(1, w - length));
        const cells = Array.from({ length }, (_, i) => [start + i, y]);
        arrows.push({
          id: "A" + y,
          cells,
          head_cell: cells[0],
          direction: "LEFT",
        });
      }
      const blocked_cells = Array.from({ length: w }, (_, i) => [
        i + 1,
        h,
      ]).filter((_v, i) => (seed >>> i) & 1);
      return {
        stage: {
          id: "STAGE-FIXTURE",
          grid_size: [w, h],
          blocked_cells,
          arrows,
        },
        analysis: {
          has_complete_solution: true,
          dependency_depth: 1,
          initial_extractable_ratio: 1,
        },
        relations: [],
      };
    },
  };
}
