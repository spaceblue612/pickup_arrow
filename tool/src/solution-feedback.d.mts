import type { Stage, Analysis } from "./types";
export type ConflictMark = { color: string; groups: number[]; cause: boolean; label: string };
export type ConflictGroup = { number: number; color: string; ids: string[]; affectedIds: string[] };
export type SolutionFeedback = { ids: string[]; message: string; groups: ConflictGroup[]; marks: Record<string, ConflictMark>; kind: "deadlock" | "overlap" };
export function solutionFeedback(stage: Stage, analysis?: Analysis | null, errors?: string[]): SolutionFeedback | null;
