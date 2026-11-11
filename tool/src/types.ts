import type { Cell, Direction, Arrow, Stage, Analysis, PlacementMetrics } from "../../core/contracts/types";
export type { Cell, Direction, Arrow, Stage, Analysis, PlacementMetrics } from "../../core/contracts/types";
export type BoardMode =
  "auto" | "region" | "add-region" | "remove-region" | "mask";
export type BoardEdit = {
  source: Stage;
  kind: "create" | "translate" | "reshape" | "duplicate";
  arrowId?: string;
  cells?: Cell[];
  offset?: Cell;
};
export type Region = { id: string; name: string; cells: Cell[] };
export type PlacementPhase = "existing" | "primary" | "filler";
export type ArrowOrigin = "existing" | "primary" | "filler" | "manual";
export type PlacementSettingsSnapshot = {
  inputs: import("./PlacementControls").PlacementInputs;
  lengthRules: import("./PlacementControls").LengthRules;
  baseLength: { min: string; max: string };
  automaticPlacement: boolean;
};
export type PlacementSnapshot = Omit<Draft, "placementSteps">;
export type PlacementStep = {
  id: string; at: string; kind: "logic" | "fill"; targetId: string; targetName: string;
  percent: number; requested: number; added: number; seed: number; arrowIds: string[];
  before: PlacementSnapshot; after: PlacementSnapshot;
};
export type Draft = {
  placementSteps?: PlacementStep[];
  arrowOrigins?: Record<string, ArrowOrigin>;
  placementBatch?: { targetId: string; arrowIds: string[] };
  placementSettings?: PlacementSettingsSnapshot;
  placementGroups?: Record<string, PlacementPhase>;
  stage: Stage;
  regions: Region[];
  targets: Record<string, number | null>;
  roles: Record<string, { type: string; region: string }>;
};
export type Version = { id: string; at: string; draft: Draft };
export type Candidate = { id: string; name: string; versions: Version[] };
export type Entry = { mainCandidateId?: string | null; id: string; archived: boolean; candidates: Candidate[] };
export type Library = { schema_version: 1; revision: number; stages: Entry[] };
export type Recovery = {
  stageId: string;
  candidateId: string | null;
  draft: Draft;
};
export type Settings = {
  godot: string;
  project: string;
  timeoutMs: number;
  textSizeOffset: number;
};
export type Response = {
  validation: { valid: boolean; errors: string[] };
  analysis?: Analysis;
  action?: { event: string; stage: Stage };
  edit?: { accepted: boolean; event: string; errors: string[]; stage: Stage };
  placement?: { seed?: number; groups?: Record<string, PlacementPhase>; deviations?: string[]; attempts?: number; error: string; stage: Stage; primary: PlacementMetrics; final: PlacementMetrics; primary_target: number; primary_added: number; filler_target: number; filler_added: number };
};
export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
export type BoardStatsHighlightKind = "removable" | "blockedRatio" | "dependencyDepth";
export type BoardStatsHighlight = { kind: BoardStatsHighlightKind; stageKey: string; ids: string[]; levels: Record<string, number>; color: string; pathRank?: number; pathConnections?: number };
export type BoardStats = {
  highlights: Record<BoardStatsHighlightKind, string[]>;
  depthLevels: Record<string, number>;
  rankedPaths: {ids: string[]; connections: number}[];
  status: "empty" | "solvable" | "unsolvable" | "invalid";
  errors: string[]; arrowCount: number; removable: number | null;
  similarity: number | null; blockedRatio: number | null; maxLength: number;
  dependencyDepth: number | null; meanLength: number | null; occupancy: number | null;
  densityVariation: number | null; headCrowding: number | null;
};
export type GameExportEntry = { stage_id: string; candidate_id: string; version_id: string };
export type GameExportList = { schema_version: 1; entries: GameExportEntry[] };
export interface EditorAPI {
  gameExportList(): Promise<Result<{list: GameExportList; target: string}>>;
  saveGameExportList(list: GameExportList): Promise<Result<GameExportList>>;
  publishGameExport(): Promise<Result<{path: string; stageIds: string[]}>>;
  boardStats(stage: Stage): Promise<Result<BoardStats>>;
  profileStatus(): Promise<Result<{revision:number;active:string|null;previous:string|null;profile:{sourceExperimentId:string;targets:number[];supportedScope:Record<string,number[]>}|null}>>;
  inspectProfile(): Promise<Result<{review:{hash:string;pass:boolean;samples:{seed:number;scores:number[];targetMet:boolean}[]};profile:{id:string;targets:number[];supportedScope:Record<string,number[]>};notice:string}|null>>;
  applyProfile(reviewHash:string): Promise<ReturnType<EditorAPI["profileStatus"]> extends Promise<infer T> ? T : never>;
  rollbackProfile(revision:number): ReturnType<EditorAPI["profileStatus"]>;
  generateProfile(targets:number[]): Promise<Result<{stage:Stage}>>;
  openLab(): Promise<Result<void>>;
  bootstrap(): Promise<
    Result<{
      library: Library;
      lastSelection: { stageId: string; candidateId: string | null } | null;
      recovery: Recovery | null;
      settings: Settings;
      directory: string;
      example: Stage;
    }>
  >;
  rememberSelection(stageId: string, candidateId: string | null): Promise<Result<void>>;
  save(library: Library, expected: number): Promise<Result<Library>>;
  deleteCandidate(stageId: string, candidateId: string, expected: number): Promise<Result<Library>>;
  recover(recovery: Recovery | null): Promise<Result<void>>;
  core(request: {
    operation: string;
    stage: Stage;
    arrow_id?: string;
    offset?: Cell;
    cells?: Cell[];
    placement?: { cells: Cell[]; stage1: number; fill: number; min_length: number; max_length: number; seed: number; settings?: Record<string, unknown> };
  }): Promise<Result<Response>>;
  cancel(): Promise<Result<void>>;
  settings(settings: Settings): Promise<Result<Settings>>;
  importStage(): Promise<Result<Stage | null>>;
  exportStage(stage: Stage): Promise<Result<string | null>>;
}
declare global {
  interface Window {
    arrowEditor: EditorAPI;
  }
}
