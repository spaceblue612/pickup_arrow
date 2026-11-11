import type { Draft, PlacementStep, PlacementSnapshot } from './types';
export function placementSnapshot(draft: Draft): PlacementSnapshot;
export function recordPlacementStep(before: Draft, after: Draft, details: Omit<PlacementStep, 'before' | 'after'>): Draft;
export function rollbackPlacementStep(draft: Draft, stepId: string): Draft;
export function prepareStepSettings(draft: Draft, stepId: string): Draft;
