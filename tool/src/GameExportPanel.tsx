import {
  savedExportSelection,
  exportSelectionChanged,
} from "./export-selection.mjs";
import React, { useEffect, useRef, useState } from "react";
import type { Library, GameExportEntry, GameExportList, Result } from "./types";
const unwrap = <T,>(r: Result<T>): T => {
  if (!r.ok) throw Error(r.error);
  return r.value;
};
export function GameExportPanel({
  library,
  editorSelections = {},
  onClose,
}: {
  library: Library;
  editorSelections?: Record<string, GameExportEntry | null>;
  onClose: () => void;
}) {
  const completedDialog = useRef<HTMLDialogElement>(null);
  const [completed, setCompleted] = useState<{
    path: string;
    stageIds: string[];
  } | null>(null);
  useEffect(() => {
    if (completed) completedDialog.current?.showModal();
    else completedDialog.current?.close();
  }, [completed]);
  const dialog = useRef<HTMLDialogElement>(null),
    scroll = useRef<HTMLDivElement>(null);
  const [list, setList] = useState<GameExportList>({
    schema_version: 1,
    entries: [],
  });
  const [target, setTarget] = useState(""),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [choices, setChoices] = useState<
    Record<string, { candidate: string; version: string }>
  >({});
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const dragRef = useRef<{ from: number; to: number } | null>(null),
    pointerY = useRef(0),
    pointerX = useRef(0);
  const updateDrag = (value: typeof drag) => {
    dragRef.current = value;
    setDrag(value);
  };
  useEffect(() => {
    dialog.current?.showModal();
    window.arrowEditor
      .gameExportList()
      .then(unwrap)
      .then((v) => {
        setList(v.list);
        setTarget(v.target);
      })
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false));
  }, []);
  useEffect(() => {
    const cancel = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dragRef.current) {
        e.preventDefault();
        e.stopPropagation();
        updateDrag(null);
      }
    };
    window.addEventListener("keydown", cancel, true);
    return () => window.removeEventListener("keydown", cancel, true);
  }, []);
  useEffect(() => {
    if (!drag) return;
    const timer = window.setInterval(() => {
      const el = scroll.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (pointerY.current < r.top + 42) el.scrollTop -= 16;
      else if (pointerY.current > r.bottom - 42) el.scrollTop += 16;
      const row = document
        .elementFromPoint(pointerX.current, pointerY.current)
        ?.closest<HTMLElement>("[data-export-index]");
      if (
        row &&
        dragRef.current &&
        Number(row.dataset.exportIndex) !== dragRef.current.to
      )
        updateDrag({ ...dragRef.current, to: Number(row.dataset.exportIndex) });
    }, 30);
    return () => clearInterval(timer);
  }, [Boolean(drag)]);
  async function persist(entries: GameExportEntry[]) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      setList(
        unwrap(
          await window.arrowEditor.saveGameExportList({
            schema_version: 1,
            entries,
          }),
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function move(from: number, to: number) {
    const next = [...list.entries];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    void persist(next);
  }
  function track(e: React.PointerEvent) {
    pointerY.current = e.clientY;
    pointerX.current = e.clientX;
    const active = dragRef.current;
    if (!active) return;
    const row = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>("[data-export-index]");
    if (row)
      updateDrag({ from: active.from, to: Number(row.dataset.exportIndex) });
  }
  async function publish() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = unwrap(await window.arrowEditor.publishGameExport());
      setCompleted(r);
      setMessage(
        `${r.stageIds.length}개 스테이지를 게임으로 내보냈습니다. 순서: ${r.stageIds.join(" → ")}`,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="game-export-dialog"
      data-testid="game-export-dialog"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header>
        <div>
          <h2>게임 내보내기</h2>
          <p>저장된 맵을 선택하고 게임에서 플레이할 순서를 정하세요.</p>
        </div>
        <button disabled={busy || !!drag} onClick={onClose}>
          닫기
        </button>
      </header>
      {error && (
        <p role="alert" className="export-error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      <div className="export-columns">
        <section>
          <h3>제작 맵</h3>
          <div className="export-scroll">
            {library.stages
              .filter(
                (s) =>
                  !s.archived &&
                  s.candidates.some((c) => c.versions.length > 0),
              )
              .map((s) => {
                const selected = savedExportSelection(
                  s,
                  choices[s.id],
                  editorSelections[s.id],
                );
                const candidate = s.candidates.find(
                  (c) => c.id === selected?.candidate_id,
                );
                const version = candidate?.versions.find(
                  (v) => v.id === selected?.version_id,
                );
                const added = list.entries.some((e) => e.stage_id === s.id);
                return (
                  <article
                    className="export-source"
                    key={s.id}
                    data-source-id={s.id}
                  >
                    <strong>{s.id}</strong>
                    <span>
                      {version
                        ? version.draft.stage.grid_size.join(" × ")
                        : "저장 버전 없음"}
                    </span>
                    <select
                      aria-label={`${s.id} 후보`}
                      value={candidate?.id ?? ""}
                      disabled={busy || !!drag}
                      onChange={(e) =>
                        setChoices({
                          ...choices,
                          [s.id]: { candidate: e.target.value, version: "" },
                        })
                      }
                    >
                      {s.candidates
                        .filter((c) => c.versions.length > 0)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                    </select>
                    <select
                      aria-label={`${s.id} 버전`}
                      value={version?.id ?? ""}
                      disabled={busy || !!drag}
                      onChange={(e) =>
                        setChoices({
                          ...choices,
                          [s.id]: {
                            candidate: candidate!.id,
                            version: e.target.value,
                          },
                        })
                      }
                    >
                      {candidate?.versions.map((v, i) => (
                        <option key={v.id} value={v.id}>
                          버전 {i + 1} · {v.at}
                        </option>
                      ))}
                    </select>
                    <button
                      disabled={busy || added || !version}
                      onClick={() =>
                        void persist([
                          ...list.entries,
                          {
                            stage_id: s.id,
                            candidate_id: candidate!.id,
                            version_id: version!.id,
                          },
                        ])
                      }
                    >
                      {added ? "추가됨" : "전송 목록에 추가"}
                    </button>
                  </article>
                );
              })}
          </div>
        </section>
        <section>
          <h3>게임 전송 목록 · {list.entries.length}개</h3>
          <p>왼쪽 손잡이를 끌거나 위·아래 버튼으로 순서를 바꾸세요.</p>
          <div className="export-scroll" ref={scroll}>
            {!list.entries.length && (
              <p>왼쪽에서 게임에 보낼 맵을 추가하세요.</p>
            )}
            {list.entries.map((e, i) => {
              const source = library.stages.find((s) => s.id === e.stage_id),
                c = source?.candidates.find((c) => c.id === e.candidate_id),
                v = c?.versions.find((v) => v.id === e.version_id);
              const selected = savedExportSelection(
                source,
                choices[e.stage_id],
                editorSelections[e.stage_id],
              );
              const changed = exportSelectionChanged(e, selected);
              const selectedCandidate = source?.candidates.find(
                (c) => c.id === selected?.candidate_id,
              );
              const selectedVersionIndex =
                selectedCandidate?.versions.findIndex(
                  (v) => v.id === selected?.version_id,
                ) ?? -1;
              const invalid = !source || source.archived || !v;
              return (
                <article
                  key={e.stage_id}
                  data-export-index={i}
                  data-export-id={e.stage_id}
                  className={`export-row ${drag?.to === i ? "drop-target" : ""} ${drag && drag.from < drag.to && drag.to === i ? "drop-after" : ""} ${drag?.from === i ? "dragging" : ""}`}
                >
                  <button
                    className="export-handle"
                    aria-label={`${e.stage_id} 순서 끌기`}
                    disabled={busy}
                    onPointerDown={(event) => {
                      if (event.button !== 0) return;
                      event.preventDefault();
                      pointerY.current = event.clientY;
                      pointerX.current = event.clientX;
                      event.currentTarget.setPointerCapture(event.pointerId);
                      updateDrag({ from: i, to: i });
                    }}
                    onDragStart={(event) => event.preventDefault()}
                    onPointerMove={track}
                    onPointerCancel={() => updateDrag(null)}
                    onPointerUp={(event) => {
                      const d = dragRef.current;
                      const inside = scroll.current?.getBoundingClientRect();
                      updateDrag(null);
                      if (
                        d &&
                        inside &&
                        event.clientX >= inside.left &&
                        event.clientX <= inside.right &&
                        event.clientY >= inside.top &&
                        event.clientY <= inside.bottom &&
                        d.from !== d.to
                      )
                        move(d.from, d.to);
                    }}
                  >
                    ⠿
                  </button>
                  <div className="export-row-info">
                    <strong>
                      {i + 1}. {e.stage_id}
                    </strong>
                    <span>
                      {c?.name ?? "후보 없음"} · 버전{" "}
                      {c
                        ? c.versions.findIndex((x) => x.id === e.version_id) + 1
                        : "?"}{" "}
                      · {v?.draft.stage.grid_size.join(" × ")}
                    </span>
                    {changed && (
                      <span>
                        변경 대상: {selectedCandidate?.name} · 버전{" "}
                        {selectedVersionIndex + 1}
                      </span>
                    )}
                    {!changed && selected && (
                      <span>선택한 저장 맵과 전송 대상이 같습니다.</span>
                    )}
                    {!selected && (
                      <span>
                        내보낼 저장 버전을 선택해 주세요. 미저장 맵은
                        제외됩니다.
                      </span>
                    )}
                    {invalid && (
                      <span className="export-error">
                        삭제·보관되었거나 지정 버전이 없습니다.
                      </span>
                    )}
                    {error
                      .split("\n")
                      .filter((line) => line.startsWith(e.stage_id + ":"))
                      .map((line) => (
                        <span className="export-error" key={line}>
                          {line}
                        </span>
                      ))}
                  </div>
                  <div className="export-row-actions">
                    <button
                      aria-label={`${e.stage_id} 위로`}
                      disabled={busy || !!drag || i === 0}
                      onClick={() => move(i, i - 1)}
                    >
                      ↑
                    </button>
                    <button
                      aria-label={`${e.stage_id} 아래로`}
                      disabled={busy || !!drag || i === list.entries.length - 1}
                      onClick={() => move(i, i + 1)}
                    >
                      ↓
                    </button>
                    <button
                      data-testid="update-export-map"
                      disabled={busy || !!drag || !changed}
                      onClick={() =>
                        void persist(
                          list.entries.map((x, j) => (j === i ? selected! : x)),
                        )
                      }
                    >
                      선택한 저장 맵으로 갱신
                    </button>
                    <button
                      disabled={busy || !!drag}
                      onClick={() =>
                        void persist(list.entries.filter((_, j) => i !== j))
                      }
                    >
                      목록에서 제외
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>
      <footer>
        <div>
          출력: {target}
          <p>
            선택한 저장 버전만 전송합니다. 편집 중인 미저장 내용은 포함하지
            않습니다.
          </p>
        </div>
        <button
          className="pill primary"
          disabled={busy || !!drag || !list.entries.length}
          onClick={() => void publish()}
        >
          {busy ? "처리 중…" : "검증 후 게임으로 내보내기"}
        </button>
      </footer>
      <dialog
        ref={completedDialog}
        className="game-export-complete"
        data-testid="game-export-complete"
        onCancel={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setCompleted(null);
        }}
      >
        <h2>게임 내보내기 완료</h2>
        <p>{completed?.stageIds.length}개 스테이지를 게임으로 내보냈습니다.</p>
        <p>순서: {completed?.stageIds.join(" → ")}</p>
        <p>출력: {completed?.path}</p>
        <p>Unity 에디터에서 데이터 반영 후 Play를 다시 실행해 주세요. 배포 게임은 다시 빌드해야 합니다.</p>
        <button autoFocus onClick={() => setCompleted(null)}>
          확인
        </button>
      </dialog>
    </dialog>
  );
}
