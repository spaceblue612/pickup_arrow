// Export targets are saved identities, never the live editing draft.
export function savedExportSelection(stage, choice, editorSelection) {
  if (!stage || stage.archived) return null;
  const requested = choice
    ? { candidate_id: choice.candidate, version_id: choice.version }
    : editorSelection;
  const candidate = requested
    ? stage.candidates.find((c) => c.id === requested.candidate_id)
    : (stage.candidates.find((c) => c.id === stage.mainCandidateId) ??
      stage.candidates[0]);
  if (!candidate) return null;
  const version = requested?.version_id
    ? candidate.versions.find((v) => v.id === requested.version_id)
    : candidate.versions.at(-1);
  if (!version) return null;
  return {
    stage_id: stage.id,
    candidate_id: candidate.id,
    version_id: version.id,
  };
}
export function exportSelectionChanged(pinned, selected) {
  return (
    !!selected &&
    ["stage_id", "candidate_id", "version_id"].some(
      (key) => pinned[key] !== selected[key],
    )
  );
}

export function savedSelectionForDraft(
  stage,
  candidateId,
  draftStage,
  previous,
) {
  if (!stage || stage.archived || !draftStage) return null;
  const candidate = stage.candidates.find((c) => c.id === candidateId);
  if (!candidate) return null;
  const geometry = (value) =>
    JSON.stringify({
      id: value.id,
      grid_size: value.grid_size,
      blocked_cells: value.blocked_cells,
      arrows: value.arrows.map(({ id, head_cell, cells, direction }) => ({
        id,
        head_cell,
        cells,
        direction,
      })),
    });
  const current = geometry(draftStage);
  const preferred = candidate.versions.find(
    (v) =>
      v.id === previous?.version_id && previous?.candidate_id === candidateId,
  );
  const saved =
    preferred && geometry(preferred.draft.stage) === current
      ? preferred
      : [...candidate.versions]
          .reverse()
          .find((v) => geometry(v.draft.stage) === current);
  // Unsaved geometry cannot replace a pinned target; retain only a known saved reference.
  return saved
    ? { stage_id: stage.id, candidate_id: candidate.id, version_id: saved.id }
    : (previous ?? null);
}
