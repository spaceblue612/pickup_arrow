import React, { useEffect, useState, useRef } from "react";
import type { Stage, Result } from "./types";
type Status = {
  revision: number;
  active: string | null;
  previous: string | null;
  profile: {
    sourceExperimentId: string;
    targets: number[];
    supportedScope: Record<string, number[]>;
  } | null;
};
type Inspection = {
  review: {
    hash: string;
    pass: boolean;
    samples: { seed: number; scores: number[]; targetMet: boolean }[];
  };
  profile: {
    id: string;
    targets: number[];
    supportedScope: Record<string, number[]>;
  };
  notice: string;
};
const unwrap = <T,>(value: Result<T>): T => {
  if (!value.ok) throw Error(value.error);
  return value.value;
};
export function ProfilePanel({
  onGenerated,
  canGenerate,
}: {
  onGenerated: (stage: Stage) => void;
  canGenerate: boolean;
}) {
  const [open, setOpen] = useState(false),
    [state, setState] = useState<Status | null>(null),
    [inspection, setInspection] = useState<Inspection | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) {
      dialogRef.current?.showModal();
      void window.arrowEditor
        .profileStatus()
        .then(unwrap)
        .then(setState)
        .catch((e) => setError(String(e.message)));
    }
  }, [open]);
  async function action(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button className="pill" onClick={() => setOpen(true)}>
        검증된 배치 로직
      </button>
      {open && (
        <dialog
          ref={dialogRef}
          className="profile-dialog-container"
          onCancel={() => setOpen(false)}
        >
          <section
            className="modal-card profile-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="검증된 배치 로직"
          >
            <h2>검증된 배치 로직</h2>
            <p>실험실에서 최종 확정한 로직을 검토하고 적용합니다.</p>
            <p>
              {state?.profile
                ? `적용 버전: ${state.active?.slice(0, 12)} · 목표 ${state.profile.targets.join(" / ")}`
                : "현재 적용한 학습 배치 로직이 없습니다."}
            </p>
            <div className="actions">
              <button
                disabled={busy}
                onClick={() =>
                  void action(async () => {
                    const value = unwrap(
                      await window.arrowEditor.inspectProfile(),
                    );
                    if (value) setInspection(value);
                  })
                }
              >
                확정 로직 가져오기 · 적용 전 검사
              </button>
              {state?.previous && (
                <button
                  disabled={busy}
                  onClick={() =>
                    void action(async () => {
                      setState(
                        unwrap(
                          await window.arrowEditor.rollbackProfile(
                            state.revision,
                          ),
                        ),
                      );
                      setInspection(null);
                    })
                  }
                >
                  이전 버전으로 되돌리기
                </button>
              )}
            </div>
            {inspection && (
              <div>
                <h3>적용 전 검토</h3>
                <p>목표 점수: {inspection.profile.targets.join(" / ")}</p>
                <p>{inspection.notice}</p>
                <ul>
                  {inspection.review.samples.map((s) => (
                    <li key={s.seed}>
                      seed {s.seed} · 규칙 점수 {s.scores.join(" / ")} ·{" "}
                      {s.targetMet ? "목표 범위 충족" : "목표 미달"}
                    </li>
                  ))}
                </ul>
                <p>
                  {inspection.review.pass
                    ? "연결 검사 통과. 승인하면 활성 생성 로직이 변경됩니다."
                    : "연결 검사 미달. 적용할 수 없습니다."}
                </p>
                <button
                  disabled={busy || !inspection.review.pass}
                  onClick={() =>
                    void action(async () => {
                      setState(
                        unwrap(
                          await window.arrowEditor.applyProfile(
                            inspection.review.hash,
                          ),
                        ),
                      );
                      setInspection(null);
                    })
                  }
                >
                  검토한 버전의 생성툴 적용 승인
                </button>
              </div>
            )}
            {state?.profile && (
              <div>
                <h3>적용 로직으로 새 판 생성</h3>
                <p>
                  검증한 목표 조합으로 전체 판을 만듭니다. 생성 결과를 작업
                  보드에 가져오며 실행 취소할 수 있습니다.
                </p>
                <button
                  disabled={busy || !canGenerate}
                  onClick={() =>
                    void action(async () => {
                      if (!state.profile) return;
                      const result = unwrap(
                        await window.arrowEditor.generateProfile(
                          state.profile.targets,
                        ),
                      );
                      onGenerated(result.stage);
                      setOpen(false);
                    })
                  }
                >
                  검증 목표로 생성 · 작업 보드에 적용
                </button>
              </div>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <button disabled={busy} onClick={() => setOpen(false)}>
              닫기
            </button>
          </section>
        </dialog>
      )}
    </>
  );
}
