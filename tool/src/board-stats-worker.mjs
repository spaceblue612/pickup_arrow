import { parentPort, workerData } from 'node:worker_threads';
import { rankDependencyPaths } from '../../core/contracts/dependency-trace.mjs';
import { measureFeatures } from '../../core/contracts/placement-learning.mjs';
// Keep geometry feature calculation off both the renderer and Electron event loop.
parentPort.postMessage({
  ...measureFeatures(workerData.stage, workerData.analysis).values,
  rankedPaths: workerData.analysis?.solution_status === 'solved' ? rankDependencyPaths(workerData.stage.arrows.map(arrow => arrow.id), workerData.analysis.blockers_by_arrow, 10) : [],
});
