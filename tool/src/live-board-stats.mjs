import { Worker } from 'node:worker_threads';
import { CoreHost } from '../../core/host/godot-host.mjs';
import { longestDependencyTrace } from '../../core/contracts/dependency-trace.mjs';
import { checkStage } from '../../core/contracts/stage.mjs';

function features(stage, analysis, job, timeoutMs) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./board-stats-worker.mjs', import.meta.url), { workerData: { stage, analysis } });
    job.worker = worker;
    const timer = setTimeout(() => { worker.terminate(); reject(Error('배치 통계 계산 시간을 초과했습니다.')); }, timeoutMs);
    worker.once('message', value => { clearTimeout(timer); resolve(value); });
    worker.once('error', error => { clearTimeout(timer); reject(error); });
    worker.once('exit', code => { clearTimeout(timer); if (code !== 0) reject(Error('배치 통계 계산을 취소했습니다.')); });
  });
}

export class LiveBoardStats {
  constructor({ createHost = () => new CoreHost(), measure = features } = {}) {
    this.createHost = createHost;
    this.measure = measure;
    this.current = null;
  }
  cancel() {
    this.current?.host.cancel();
    this.current?.worker?.terminate();
    this.current = null;
  }
  async inspect(stage, settings) {
    checkStage(stage);
    this.cancel();
    const job = { host: this.createHost(), worker: null };
    this.current = job;
    try {
      const response = await job.host.run({ operation: 'analyze_stage', stage_contract: 'authoring_v1', stage }, settings);
      if (this.current !== job) throw Error('이전 판의 통계 계산을 취소했습니다.');
      const count = stage.arrows.length;
      const empty = count === 0 && response.validation.errors.every(error => error === 'At least one arrow is required');
      const valid = response.validation.valid || empty;
      const analysis = response.analysis;
      const maxLength = stage.arrows.reduce((maximum, arrow) => Math.max(maximum, arrow.cells.length), 0);
      const measured = valid ? await this.measure(stage, analysis ?? {}, job, settings.timeoutMs) : null;
      if (this.current !== job) throw Error('이전 판의 통계 계산을 취소했습니다.');
      const removable = empty ? 0 : analysis?.available_arrow_ids.length ?? null;
      const solved = analysis?.solution_status === 'solved';
      const removableIds = analysis?.available_arrow_ids ?? [];
      const removableSet = new Set(removableIds);
      const blockedIds = valid && analysis ? stage.arrows.filter(arrow => !removableSet.has(arrow.id)).map(arrow => arrow.id) : [];
      const deepest = solved ? longestDependencyTrace(stage.arrows.map(arrow => arrow.id), analysis.blockers_by_arrow ?? {}) : {ids: [], levels: {}};
      return {
        status: !valid ? 'invalid' : empty ? 'empty' : solved ? 'solvable' : 'unsolvable',
        errors: valid ? [] : response.validation.errors,
        highlights: {removable: removableIds, blockedRatio: blockedIds, dependencyDepth: deepest.ids},
        depthLevels: deepest.levels,
        rankedPaths: measured?.rankedPaths ?? [],
        arrowCount: count,
        removable,
        blockedRatio: removable === null ? null : count ? (count - removable) / count : 0,
        maxLength,
        dependencyDepth: empty ? 0 : solved ? Math.max(0, analysis.dependency_depth - 1) : null,
        similarity: measured?.local_parallel_ratio ?? null,
        meanLength: measured?.mean_length ?? null,
        occupancy: measured?.occupancy_ratio ?? null,
        densityVariation: measured?.local_density_cv ?? null,
        headCrowding: measured?.head_body_crowding ?? null,
      };
    } finally {
      if (this.current === job) this.current = null;
    }
  }
}
