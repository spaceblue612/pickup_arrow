// Flat snapshots: a checkpoint never contains the checkpoint list itself.
export function placementSnapshot(draft) {
  const { placementSteps, ...snapshot } = structuredClone(draft);
  return snapshot;
}
export function recordPlacementStep(before, after, details) {
  const next = structuredClone(after);
  next.placementSteps = [...(before.placementSteps ?? []), {
    ...structuredClone(details), before: placementSnapshot(before), after: placementSnapshot(after),
  }];
  if (JSON.stringify(next).length > 4_000_000) throw Error('단계 기록을 포함한 초안 크기 한도를 초과했습니다. 후보로 저장한 뒤 새 작업에서 진행해 주세요.');
  return next;
}
export function rollbackPlacementStep(draft, stepId) {
  const index = (draft.placementSteps ?? []).findIndex(step => step.id === stepId);
  if (index < 0) throw Error('되돌릴 배치 단계가 없습니다.');
  return { ...structuredClone(draft.placementSteps[index].before), placementSteps: structuredClone(draft.placementSteps.slice(0, index)) };
}

// Copy only settings; geometry, checkpoints, and generated arrows stay intact.
export function prepareStepSettings(draft, stepId) {
  const step = draft.placementSteps?.find(item => item.id === stepId);
  if (!step?.after.placementSettings) throw Error('이 단계에 기록된 속성 정보가 없습니다.');
  if (step.targetId && !draft.regions.some(region => region.id === step.targetId)) throw Error('이 단계의 대상 영역이 현재 보드에 없습니다.');
  const next = structuredClone(draft);
  const valid = new Set(['', ...draft.regions.map(region => region.id)]);
  next.placementSettings = structuredClone(step.after.placementSettings);
  for (const key of ['inputs', 'lengthRules']) {
    next.placementSettings[key] = Object.fromEntries(Object.entries(next.placementSettings[key] ?? {}).filter(([id]) => valid.has(id)));
  }
  return next;
}
