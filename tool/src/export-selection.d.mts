import type { Entry, GameExportEntry } from "./types";
export function savedExportSelection(
  stage: Entry | undefined,
  choice?: { candidate: string; version: string },
  editorSelection?: GameExportEntry | null,
): GameExportEntry | null;
export function exportSelectionChanged(
  pinned: GameExportEntry,
  selected: GameExportEntry | null,
): boolean;
import type { Stage } from "./types";
export function savedSelectionForDraft(
  stage: Entry | undefined,
  candidateId: string | null,
  draftStage: Stage | undefined,
  previous?: GameExportEntry | null,
): GameExportEntry | null;
