import { readFile, readdir, mkdir } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { durableJson } from "../lab/store.mjs";
import { boardSvg } from "../lab/board-scene.mjs";
import {
  checkConfig,
  measureFeatures,
} from "../../core/contracts/placement-learning.mjs";
import { hash } from "../../core/contracts/content-hash.mjs";
import {
  NEAR_FLOW_VERSION,
  NEAR_FLOW_SPEC,
  DEFAULT_FLOW_WEIGHTS,
  checkFlowWeights,
  measureNearFlow,
  selectFlowCandidate,
} from "../../core/contracts/near-flow.mjs";
import {
  FLOW_REVIEW_CRITERIA,
  explorationFlowReport,
  reviewSchedule,
  flowReviewReport,
  flowBoardFingerprint,
  flowCandidateFamily,
} from "../../core/contracts/near-flow-review.mjs";

const now = () => new Date().toISOString();
const validId = (id) => typeof id === "string" && /^[a-f0-9-]{36}$/.test(id);
export class FlowLabService {
  constructor({ directory, engine, onProgress = () => {} }) {
    this.directory = directory;
    this.engine = engine;
    this.onProgress = onProgress;
    this.busy = false;
  }
  async init() {
    for (const name of ["pools", "trials", "reviews"])
      await mkdir(path.join(this.directory, name), { recursive: true });
    this.selection = await this.read("selection.json", {
      poolId: null,
      trialId: null,
    });
    if (this.selection.reviewId) {
      const review = await this.record("reviews", this.selection.reviewId);
      const before = hash(review);
      this.syncReview(review, await this.records("trials"));
      if (hash(review) !== before)
        await durableJson(
          path.join(this.directory, "reviews", review.id + ".json"),
          review,
        );
    }
    return this;
  }
  syncReview(review, trials) {
    const observations = trials
      .filter((trial) => trial.reviewId === review.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    for (const slot of review.slots)
      for (const arm of Object.values(slot.arms ?? {})) {
        if (arm.selectedIndex === null || arm.selectedIndex === undefined)
          continue;
        const trial =
          observations.find((item) => item.id === arm.trialId) ??
          observations.find(
            (item) =>
              item.reviewSlot === slot.index &&
              item.selectedIndex === arm.selectedIndex,
          );
        if (!trial) continue;
        arm.trialId = trial.id;
        if (trial.evaluation)
          Object.assign(arm, {
            status: trial.evaluation.skipped ? "skipped" : "rated",
            delta: trial.evaluation.delta,
          });
      }
    const report = flowReviewReport(review);
    if (review.status === "active" && report.finished) {
      review.status = report.verdict;
      review.completedAt = now();
      review.finalReport = report;
    }
  }
  async read(file, fallback) {
    try {
      return JSON.parse(
        await readFile(path.join(this.directory, file), "utf8"),
      );
    } catch (error) {
      if (error.code === "ENOENT" && fallback !== undefined) return fallback;
      throw error;
    }
  }
  async record(kind, id) {
    if (!validId(id)) throw Error("실험 기록 ID가 잘못되었습니다.");
    return this.read(`${kind}/${id}.json`);
  }
  async records(kind) {
    const files = (await readdir(path.join(this.directory, kind))).filter(
      (file) => /^[a-f0-9-]{36}\.json$/.test(file),
    );
    return Promise.all(files.map((file) => this.read(`${kind}/${file}`)));
  }
  async select(
    poolId,
    trialId = null,
    reviewId = this.selection.reviewId ?? null,
  ) {
    await durableJson(path.join(this.directory, "selection.json"), {
      poolId,
      trialId,
      reviewId,
    });
    this.selection = { poolId, trialId, reviewId };
  }
  async view() {
    const { poolId, trialId, reviewId } = this.selection;
    const [pools, trials, pool, trial] = await Promise.all([
      this.records("pools"),
      this.records("trials"),
      poolId ? this.record("pools", poolId) : null,
      trialId ? this.record("trials", trialId) : null,
    ]);
    const review = reviewId ? await this.record("reviews", reviewId) : null;
    if (review) this.syncReview(review, trials);
    const assessment = explorationFlowReport(pools, trials);
    if (pool)
      pool.candidates = pool.candidates.map((candidate) => ({
        ...candidate,
        svg: boardSvg(candidate.board),
      }));
    return {
      busy: this.busy,
      pool,
      trial,
      review,
      reviewReport: review ? flowReviewReport(review) : null,
      assessment,
      pools: pools
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(({ id, createdAt, config, seed }) => ({
          id,
          createdAt,
          config,
          seed,
        })),
      trials: trials
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(
          ({
            id,
            poolId,
            createdAt,
            requested,
            weights,
            selectedIndex,
            evaluation,
          }) => ({
            id,
            poolId,
            createdAt,
            requested,
            weights,
            selectedIndex,
            evaluation,
          }),
        ),
    };
  }
  async exclusive(operation) {
    if (this.busy) throw Error("진행 중인 작업을 마친 뒤 다시 시도해 주세요.");
    this.busy = true;
    try {
      return await operation();
    } finally {
      this.busy = false;
    }
  }
  async pending() {
    if (!this.selection.trialId) return;
    const trial = await this.record("trials", this.selection.trialId);
    if (!trial.evaluation)
      throw Error("현재 비교를 평가하거나 ‘판단 보류’로 저장해 주세요.");
  }
  async assertNoActiveReview() {
    if (
      this.selection.reviewId &&
      (await this.record("reviews", this.selection.reviewId)).status ===
        "active"
    )
      throw Error(
        "검증 중에는 조건과 속성을 고정합니다. 검증을 마치거나 중단한 뒤 변경해 주세요.",
      );
  }
  async createPool({ config, seed, count }, reviewInternal = false) {
    return this.exclusive(async () => {
      if (!reviewInternal) await this.assertNoActiveReview();
      await this.pending();
      checkConfig(config);
      if (config.width * config.height > 1200)
        throw Error("가까운 흐름 실험은 최대 1,200칸까지 지원합니다.");
      if (
        !Number.isInteger(seed) ||
        seed < 0 ||
        seed > 2147483600 ||
        !Number.isInteger(count) ||
        count < 4 ||
        count > 16
      )
        throw Error("시드는 0~2147483600, 후보 수는 4~16이어야 합니다.");
      const recipe = {
        behavior: "random_fill/v1",
        config: structuredClone(config),
        companions: 2,
        spacing: 1,
      };
      const pool = {
        schemaVersion: 1,
        id: randomUUID(),
        createdAt: now(),
        version: NEAR_FLOW_VERSION,
        spec: NEAR_FLOW_SPEC,
        engineVersion: this.engine.version,
        recipe,
        config,
        seed,
        count,
        candidates: [],
        attempts: [],
      };
      this.controller = new AbortController();
      try {
        for (let i = 0; i < count; i++) {
          this.onProgress({ current: i + 1, total: count });
          try {
            const result = await this.engine.generate(
              recipe,
              seed + i,
              this.controller.signal,
            );
            if (this.controller.signal.aborted)
              throw Error("생성을 취소했습니다.");
            if (
              !result.stage?.arrows?.length ||
              result.analysis?.has_complete_solution !== true
            )
              throw Error("해결 가능한 배치가 아닙니다.");
            const candidate = {
              seed: seed + i,
              board: result.stage,
              boardHash: hash(result.stage),
              familyHash: flowBoardFingerprint(result.stage),
              flow: measureNearFlow(result.stage),
              features: measureFeatures(result.stage, result.analysis),
              outcome: result.status,
              analysis: result.analysis,
            };
            pool.candidates.push(candidate);
            pool.attempts.push({
              seed: seed + i,
              success: true,
              boardHash: candidate.boardHash,
            });
          } catch (error) {
            if (this.controller.signal.aborted || i === 0) throw error;
            pool.attempts.push({
              seed: seed + i,
              success: false,
              error: error.message,
            });
          }
        }
        if (pool.candidates.length < 2)
          throw Error(
            "비교할 후보를 만들지 못했습니다. 조건이나 시드를 바꿔 주세요.",
          );
        await durableJson(
          path.join(this.directory, "pools", pool.id + ".json"),
          pool,
        );
        await this.select(pool.id);
        return pool.id;
      } finally {
        this.controller = null;
      }
    });
  }
  cancel() {
    this.controller?.abort();
  }
  async next() {
    if (this.busy) throw Error("진행 중인 작업을 마친 뒤 다시 시도해 주세요.");
    if (
      this.selection.reviewId &&
      (await this.record("reviews", this.selection.reviewId)).status ===
        "active"
    )
      return this.nextReview();
    await this.pending();
    const previous = await this.record("trials", this.selection.trialId);
    const pool = await this.record("pools", previous.poolId);
    const seed =
      pool.seed + pool.count <= 2147483600 ? pool.seed + pool.count : 0;
    await this.createPool({ config: pool.config, seed, count: pool.count });
    await this.compare({
      weights: previous.weights,
      requested: previous.requested,
    });
  }
  async compare({ weights, requested }, reviewInternal = false) {
    return this.exclusive(async () => {
      if (!reviewInternal) await this.assertNoActiveReview();
      await this.pending();
      checkFlowWeights(weights);
      const pool = await this.record("pools", this.selection.poolId);
      const selection = selectFlowCandidate(
        pool.candidates,
        weights,
        requested,
      );
      if (selection.selectedIndex === null)
        throw Error(
          "이 속성 조합으로 요청 방향의 후보를 찾지 못했습니다. 속성 비중이나 시드를 바꿔 주세요.",
        );
      const trial = {
        schemaVersion: 1,
        id: randomUUID(),
        poolId: pool.id,
        createdAt: now(),
        version: NEAR_FLOW_VERSION,
        selectionVersion: "directional-rank/v1",
        weights: { ...weights },
        requested,
        ...selection,
        referenceIndex: 0,
        candidateOnLeft: Math.random() < 0.5,
        evaluation: null,
      };
      await durableJson(
        path.join(this.directory, "trials", trial.id + ".json"),
        trial,
      );
      await this.select(pool.id, trial.id);
      return trial.id;
    });
  }
  async evaluate({ trialId, delta, note = "", skipped = false }) {
    return this.exclusive(async () => {
      if (
        typeof skipped !== "boolean" ||
        (!skipped && (!Number.isInteger(delta) || Math.abs(delta) > 3)) ||
        typeof note !== "string" ||
        note.length > 2000
      )
        throw Error(
          "변화 평가는 -3~+3 단계, 메모는 2,000자 이내로 입력해 주세요.",
        );
      const trial = await this.record("trials", trialId);
      if (trial.evaluation) throw Error("이미 저장한 평가입니다.");
      trial.evaluation = {
        at: now(),
        delta: skipped ? null : delta,
        skipped,
        note,
      };
      await durableJson(
        path.join(this.directory, "trials", trial.id + ".json"),
        trial,
      );
      if (trial.reviewId) {
        const review = await this.record("reviews", trial.reviewId);
        const slot = review.slots[trial.reviewSlot];
        for (const arm of Object.values(slot.arms)) {
          if (arm.trialId === trial.id)
            Object.assign(arm, {
              status: skipped ? "skipped" : "rated",
              delta: skipped ? null : delta,
            });
        }
        const report = flowReviewReport(review);
        if (review.status === "active" && report.finished) {
          review.status = report.verdict;
          review.completedAt = now();
          review.finalReport = report;
        }
        await durableJson(
          path.join(this.directory, "reviews", review.id + ".json"),
          review,
        );
      }
    });
  }
  async open({ poolId, trialId = null }) {
    return this.exclusive(async () => {
      await this.assertNoActiveReview();
      if (
        poolId !== this.selection.poolId ||
        trialId !== this.selection.trialId
      )
        await this.pending();
      await this.record("pools", poolId);
      if (trialId && (await this.record("trials", trialId)).poolId !== poolId)
        throw Error("서로 다른 실험의 기록입니다.");
      await this.select(poolId, trialId);
    });
  }
  async exportData() {
    const reviews = await this.records("reviews");
    return {
      schemaVersion: 1,
      kind: "near-flow-experiment",
      version: NEAR_FLOW_VERSION,
      spec: NEAR_FLOW_SPEC,
      exportedAt: now(),
      pools: await this.records("pools"),
      trials: await this.records("trials"),
      reviews,
      reviewReports: reviews.map((review) => ({
        id: review.id,
        report: flowReviewReport(review),
      })),
    };
  }

  async startReview({ weights }) {
    return this.exclusive(async () => {
      await this.pending();
      await this.assertNoActiveReview();
      checkFlowWeights(weights);
      const pool = await this.record("pools", this.selection.poolId);
      const pools = await this.records("pools");
      const review = {
        schemaVersion: 1,
        id: randomUUID(),
        createdAt: now(),
        status: "active",
        criteria: structuredClone(FLOW_REVIEW_CRITERIA),
        config: pool.config,
        count: pool.count,
        weights: { ...weights },
        baselineWeights: { ...DEFAULT_FLOW_WEIGHTS },
        engineVersion: this.engine.version,
        version: NEAR_FLOW_VERSION,
        spec: { ...NEAR_FLOW_SPEC },
        excludedBoardHashes: [
          ...new Set(
            pools.flatMap((item) => item.candidates.map(flowCandidateFamily)),
          ),
        ],
        seedCursor:
          Math.max(...pools.map((item) => item.seed + item.count), 0) + 17,
        slots: reviewSchedule(),
      };
      await durableJson(
        path.join(this.directory, "reviews", review.id + ".json"),
        review,
      );
      await this.select(pool.id, this.selection.trialId, review.id);
    });
  }

  async stopReview() {
    return this.exclusive(async () => {
      const review = await this.record("reviews", this.selection.reviewId);
      if (review.status !== "active") throw Error("진행 중인 검증이 아닙니다.");
      review.status = "stopped";
      review.stoppedAt = now();
      await durableJson(
        path.join(this.directory, "reviews", review.id + ".json"),
        review,
      );
    });
  }

  async extendReview() {
    return this.exclusive(async () => {
      await this.pending();
      const review = await this.record("reviews", this.selection.reviewId);
      const report = flowReviewReport(review);
      if (review.status !== "insufficient" || !report.finished)
        throw Error("자료가 부족한 종료 검증만 추가할 수 있습니다.");
      for (const requested of review.criteria.requests) {
        const missing = Math.max(
          0,
          review.criteria.perRequest -
            report.pairedSteps.find((step) => step.requested === requested)
              .count,
        );
        for (let i = 0; i < missing; i++)
          review.slots.push({
            index: review.slots.length,
            requested,
            arms: null,
          });
      }
      review.status = "active";
      delete review.completedAt;
      delete review.finalReport;
      await durableJson(
        path.join(this.directory, "reviews", review.id + ".json"),
        review,
      );
    });
  }

  async nextReview() {
    if (this.busy) throw Error("진행 중인 작업을 마친 뒤 다시 시도해 주세요.");
    await this.pending();
    const review = await this.record("reviews", this.selection.reviewId);
    const before = hash(review);
    this.syncReview(review, await this.records("trials"));
    if (hash(review) !== before)
      await durableJson(
        path.join(this.directory, "reviews", review.id + ".json"),
        review,
      );
    if (review.status !== "active")
      throw Error("검증이 종료되었습니다. 판정 보고서를 확인해 주세요.");
    if (
      review.engineVersion !== this.engine.version ||
      review.version !== NEAR_FLOW_VERSION
    )
      throw Error(
        "생성기 버전이 바뀌었습니다. 이전 검증을 중단하고 새 검증을 시작해 주세요.",
      );
    const slot = review.slots.find(
      (item) =>
        !item.arms ||
        Object.values(item.arms).some((arm) => arm.status === "pending"),
    );
    if (!slot) throw Error("남은 검증 비교가 없습니다.");
    if (!slot.arms) {
      const seed = review.seedCursor;
      if (seed + review.count > 2147483600)
        throw Error("검증 시드 범위를 초과했습니다. 새 검증을 시작해 주세요.");
      review.seedCursor += review.count;
      try {
        await this.createPool(
          { config: review.config, seed, count: review.count },
          true,
        );
      } catch (error) {
        if (/취소/.test(error.message)) throw error;
        slot.seed = seed;
        slot.referenceHash = `generation-failed:${review.id}:${slot.index}`;
        slot.boardHashes = [];
        slot.error = error.message;
        slot.arms = {
          baseline: { status: "unavailable" },
          candidate: { status: "unavailable" },
        };
        const report = flowReviewReport(review);
        if (report.finished) {
          review.status = report.verdict;
          review.completedAt = now();
          review.finalReport = report;
        }
        await durableJson(
          path.join(this.directory, "reviews", review.id + ".json"),
          review,
        );
        return;
      }
      const pool = await this.record("pools", this.selection.poolId);
      if (
        pool.candidates.some(
          (candidate) =>
            review.excludedBoardHashes.includes(
              flowCandidateFamily(candidate),
            ) ||
            review.slots.some((item) =>
              item.boardHashes?.includes(flowCandidateFamily(candidate)),
            ),
        )
      ) {
        slot.poolId = pool.id;
        slot.seed = seed;
        slot.referenceHash = flowCandidateFamily(pool.candidates[0]);
        slot.boardHashes = pool.candidates.map(flowCandidateFamily);
        slot.arms = {
          baseline: { status: "skipped", reason: "이미 본 판 제외" },
          candidate: { status: "skipped", reason: "이미 본 판 제외" },
        };
      } else {
        slot.poolId = pool.id;
        slot.seed = seed;
        slot.referenceHash = flowCandidateFamily(pool.candidates[0]);
        slot.boardHashes = pool.candidates.map(flowCandidateFamily);
        slot.arms = {};
        slot.order =
          Math.random() < 0.5
            ? ["candidate", "baseline"]
            : ["baseline", "candidate"];
        for (const [name, weights] of [
          ["baseline", review.baselineWeights],
          ["candidate", review.weights],
        ]) {
          const selection = selectFlowCandidate(
            pool.candidates,
            weights,
            slot.requested,
          );
          slot.arms[name] = {
            ...selection,
            status:
              selection.selectedIndex === null ? "unavailable" : "pending",
          };
        }
      }
      await durableJson(
        path.join(this.directory, "reviews", review.id + ".json"),
        review,
      );
    }
    const name = (slot.order ?? ["baseline", "candidate"]).find(
      (arm) => slot.arms[arm].status === "pending",
    );
    if (!name) {
      const report = flowReviewReport(review);
      if (report.finished) {
        review.status = report.verdict;
        review.completedAt = now();
        review.finalReport = report;
      }
      await durableJson(
        path.join(this.directory, "reviews", review.id + ".json"),
        review,
      );
      return;
    }
    return this.exclusive(async () => {
      const pool = await this.record("pools", slot.poolId);
      const selected = slot.arms[name];
      const trial = {
        schemaVersion: 1,
        id: randomUUID(),
        poolId: pool.id,
        createdAt: now(),
        version: NEAR_FLOW_VERSION,
        selectionVersion: "directional-rank/v1",
        weights: name === "baseline" ? review.baselineWeights : review.weights,
        requested: slot.requested,
        ...selected,
        referenceIndex: 0,
        candidateOnLeft: Math.random() < 0.5,
        evaluation: null,
        reviewId: review.id,
        reviewSlot: slot.index,
        reviewArm: name,
      };
      delete trial.status;
      selected.trialId = trial.id;
      for (const arm of Object.values(slot.arms))
        if (
          arm.status === "pending" &&
          arm.selectedIndex === selected.selectedIndex
        )
          arm.trialId = trial.id;
      await durableJson(
        path.join(this.directory, "trials", trial.id + ".json"),
        trial,
      );
      await durableJson(
        path.join(this.directory, "reviews", review.id + ".json"),
        review,
      );
      await this.select(pool.id, trial.id, review.id);
    });
  }
}
