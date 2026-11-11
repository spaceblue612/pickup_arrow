import { PlacementHelp } from "./PlacementHelp";
import React, { useRef, useState } from "react";
import type { Region, PlacementStep } from "./types";

const FIELDS = {
  stage1: { label: "로직 추가량", unit: "%", min: 0, max: 100 },
  fill: { label: "단순 채움률", unit: "%", min: 0, max: 100 },
  uniformity: { label: "분포 균일도", unit: "%", min: 0, max: 100 },
  flowSimilarity: { label: "모양 반복", unit: "%", min: 0, max: 100 },
  proximity: { label: "주변 밀착", unit: "%", min: 0, max: 100 },
  flowFollow: { label: "흐름 추종", unit: "%", min: 0, max: 100 },
  bends: { label: "굴곡 비율", unit: "%", min: 0, max: 100 },
  blocker: { label: "다른 화살을 막는 화살", unit: "%", min: 0, max: 100 },
  participation: { label: "막힌 화살", unit: "%", min: 0, max: 100 },
} as const;
type Field = keyof typeof FIELDS;
export type PlacementValues = Partial<Record<Field, number>>;
const DEFAULT_VALUES: PlacementValues = { stage1: 30, fill: 70, uniformity: 0, flowSimilarity: 0, proximity: 0, flowFollow: 0, bends: 30 };
export type PlacementInputs = Record<string, PlacementValues>;
export type LengthRule = { id: string; length: string; amount: string; unit: "count" | "percent" };
export type LengthRules = Record<string, LengthRule[]>;
type ControlsProps = {
  lengthRules: LengthRules;
  setLengthRules: React.Dispatch<React.SetStateAction<LengthRules>>;
  baseLength: { min: string; max: string };
  setBaseLength: React.Dispatch<React.SetStateAction<{ min: string; max: string }>>;
  stats?: ReturnType<typeof import("./board-metrics.mjs").summarizePlacement>;
  regions: Region[];
  selectedId: string;
  inputs: PlacementInputs;
  onSelect: (id: string) => void;
  onChange: (id: string, field: Field, value: number | undefined) => void;
  onGenerate: () => void;
  onFill: () => void;
  steps: PlacementStep[];
  stepViewId: string;
  onStepView: (id: string) => void;
  onRollback: (id: string) => void;
  onUseStep: (id: string) => void;
  onRegenerate: () => void;
  canRegenerate: boolean;
  busy: boolean;
  automaticPlacement: boolean;
  setAutomaticPlacement: (value: boolean) => void;
};

function NumericInput({
  id,
  field,
  inputs,
  onChange,
  target,
  busy,
}: Pick<ControlsProps, "inputs" | "onChange" | "busy"> & {
  id: string;
  field: Field;
  target: string;
}) {
  const definition = FIELDS[field];
  return (
    <input
      type="number"
      disabled={busy}
      aria-label={`${target} ${definition.label}`}
      min={definition.min}
      max={definition.max}
      step={1}
      title={field === "bends" ? "꺾임 횟수 ÷ 1단계 점유 타일 수" : field === "fill" ? "미입력 시 70%" : field === "stage1" ? "대상의 배치 가능한 칸 기준" : undefined}
      placeholder={id && ["proximity", "flowFollow"].includes(field) ? `전체 ${inputs[""]?.[field] ?? 0}` : String(DEFAULT_VALUES[field] ?? "—")}
      value={inputs[id]?.[field] ?? (field === "stage1" ? 30 : "")}
      onChange={(event) => {
        const input = event.currentTarget;
        if (input.value === "") onChange(id, field, undefined);
        else if (input.validity.valid) onChange(id, field, input.valueAsNumber);
      }}
    />
  );
}

export function PlacementSettings(
  props: ControlsProps & { onClose: () => void },
) {
  const { selectedId, regions, inputs, onChange } = props;
  const [recordId, setRecordId] = useState("");
  const [recordScope, setRecordScope] = useState("");
  const record = props.steps.find(step => step.id === recordId) ?? props.steps.at(-1);
  const recordIndex = record ? props.steps.indexOf(record) + 1 : 0;
  const scopeId = record?.targetId || (record?.after.regions.some(region => region.id === recordScope) ? recordScope : "");
  const saved = record?.after.placementSettings;
  const rawRecorded = saved?.inputs[scopeId] ?? {};
  const recordedValues = record && !record.targetId && scopeId ? { ...saved?.inputs[""], ...rawRecorded } : rawRecorded;
  const recordedRules = saved?.lengthRules[scopeId] ?? [];
  const scopeName = record?.after.regions.find(region => region.id === scopeId)?.name ?? (scopeId ? record?.targetName : "전체 보드");
  const applicable = (key: Field) => record?.kind === "fill" ? ["fill", "uniformity"].includes(key) : key !== "fill";
  const effective = (values: PlacementValues, key: Field, inherited?: PlacementValues) => values[key] ?? (["proximity", "flowFollow"].includes(key) ? inherited?.[key] : undefined) ?? DEFAULT_VALUES[key];
  const differs = (key: Field) => Boolean(saved && applicable(key) && effective(recordedValues, key, scopeId ? saved.inputs[""] : undefined) !== effective(inputs[selectedId] ?? {}, key, selectedId ? inputs[""] : undefined));
  const target =
    regions.find((region) => region.id === selectedId)?.name ?? "전체 보드";
  const values = inputs[selectedId] ?? {};
  const conflicts = (props.lengthRules[""] ?? []).flatMap((rule) => {
    if (rule.unit !== "count" || !rule.length || !rule.amount) return [];
    const reserved = regions.flatMap((region) => props.lengthRules[region.id] ?? [])
      .filter((item) => item.unit === "count" && item.length === rule.length && item.amount !== "")
      .reduce((sum, item) => sum + Number(item.amount), 0);
    return reserved > Number(rule.amount)
      ? [`${rule.length}타일: 영역 지정 ${reserved}개가 전체 ${rule.amount}개를 초과합니다.`]
      : [];
  });
  function field(key: Field) {
    const { label, unit, min, max } = FIELDS[key];
    const historicalValue = effective(recordedValues, key, scopeId ? saved?.inputs[""] : undefined);
    const historical = !saved ? "—" : !applicable(key) ? "미적용" : historicalValue === undefined ? "미사용" : `${historicalValue}${unit}`;
    return <div className="placement-field comparison-field" key={key} data-condition={key} data-different={differs(key) ? "true" : undefined}>
      <div className="placement-field-heading">
        <PlacementHelp topic={key}>{label}</PlacementHelp>
        <output className="recorded-condition" aria-label={`기록 ${label}`}>{historical}</output>
        <span className="placement-number next-condition">
          {(["participation", "blocker"] as string[]).includes(key) && <input type="checkbox" disabled={props.busy} aria-label={`${target} ${label} 사용`} checked={values[key] !== undefined} onChange={event => onChange(selectedId, key, event.target.checked ? 30 : undefined)} />}
          <NumericInput {...props} id={selectedId} field={key} target={target} /><small>{unit}</small>
        </span>
      </div>
      <input type="range" disabled={props.busy} aria-label={`${target} ${label} 슬라이더`} min={min} max={max} value={values[key] ?? (selectedId && ["proximity", "flowFollow"].includes(key) ? inputs[""]?.[key] ?? 0 : key === "stage1" ? 30 : min)} onChange={event => onChange(selectedId, key, event.currentTarget.valueAsNumber)} />
    </div>;
  }
  return (
    <section id="placement-settings" className="placement-settings" data-testid="placement-settings">
      <div className="section-heading">
        <h2>자동 배치</h2>
        <button
          className="text-button"
          aria-label="자동 배치 닫기"
          onClick={props.onClose}
        >
          닫기
        </button>
      </div>
      {props.stats && <details className="placement-current-stats" data-testid="placement-actual-stats"><summary>현재 배치 · {target} · {props.stats.coverage}%</summary>
        <div className="section-heading"><strong>{target}</strong><small>현재 배치</small></div>
        <dl className="stage-stats">
          <div title="선택한 영역 안에 머리가 있는 화살 수"><dt><PlacementHelp topic="arrows">화살표</PlacementHelp></dt><dd>{props.stats.arrowCount}<small>개</small></dd></div>
          <div title="금지 칸을 제외한 대상의 고유 점유 칸 비율"><dt><PlacementHelp topic="coverage">배치 점유율</PlacementHelp></dt><dd>{props.stats.coverage}<small>%</small></dd></div>
          <div><dt><PlacementHelp topic="empty">빈 배치 칸</PlacementHelp></dt><dd>{props.stats.empty}<small>/ {props.stats.usable}</small></dd></div>
          <div title="영역은 영역을 둘러싼 사각형의 너비와 높이"><dt><PlacementHelp topic="size">너비 × 높이</PlacementHelp></dt><dd>{props.stats.width} × {props.stats.height}</dd></div>
        </dl>
        <div className="placement-target-actual">
          <span>직전 실행</span><span></span><span><PlacementHelp topic="actual">실제</PlacementHelp></span>
          <span><PlacementHelp topic="stage1">직전 로직 분량</PlacementHelp></span><span></span><span>{props.stats.logicAdditionCoverage === null ? "—" : `${props.stats.logicAdditionCoverage}%`}</span>
          <span><PlacementHelp topic="fill">직전 단순 채움</PlacementHelp></span><span></span><span>{props.stats.fillCoverage === null ? "—" : `${props.stats.fillCoverage}%`}</span>
        </div>
      </details>}
      <PlacementStepHistory {...props} recordId={record?.id ?? ""} onRecordSelect={id => { setRecordId(id); setRecordScope(""); }} />
      <section className="placement-condition-panel" data-testid="placement-condition-panel">
        <h3>속성 비교 · 다음 실행 준비</h3>
        <div className="placement-record-header">
          <strong>{record ? `${recordIndex}단계 기록 · 읽기 전용` : "비교할 단계 기록 없음"}</strong>
          {record && <span>{record.kind === "logic" ? "로직 추가" : "단순 채움"} · {record.targetName} · {record.added}/{record.requested}칸</span>}
          {record && !record.targetId && record.after.regions.length > 0 && <label>기록 범위<select aria-label="기록 조건 범위" value={scopeId} onChange={event => setRecordScope(event.currentTarget.value)}><option value="">전체 보드</option>{record.after.regions.map(region => <option key={region.id} value={region.id}>{region.name}</option>)}</select></label>}
          <button className="pill bordered" data-testid="placement-use-conditions" disabled={props.busy || !saved || Boolean(record?.targetId && !regions.some(region => region.id === record.targetId))} onClick={() => record && props.onUseStep(record.id)} title={record?.targetId && !regions.some(region => region.id === record.targetId) ? "기록된 대상 영역이 현재 보드에 없습니다." : "이 단계 실행 당시의 전체 조건을 다음 실행에 복사합니다. 보드와 단계 기록은 유지합니다."}>이 조건으로 준비</button>
        </div>
        <div className="condition-column-headings"><span>속성</span><span>{record ? `${recordIndex}단계 기록` : "기록 없음"}<small>{record ? scopeName : "읽기 전용"}</small></span><span>다음 조건<small>{target}</small><small>수정 가능</small></span></div>
      <label className="placement-target">
        조절 대상
        <select
          aria-label="자동 배치 조절 대상"
          value={selectedId}
          onChange={(event) => props.onSelect(event.currentTarget.value)}
        >
          <option value="">전체 보드</option>
          {regions.map((region) => (
            <option key={region.id} value={region.id}>
              {region.name}
            </option>
          ))}
        </select>
      </label>
      <fieldset disabled={props.busy}>
        <legend>보드·공간 설정</legend>
        <h3 className="placement-subheading">로직 배치 · 대상 전체 기준 추가량</h3>
        {field("stage1")}
        <h3 className="placement-subheading">단순 채움 · 남은 빈칸 기준</h3>
        {field("fill")}
        {field("uniformity")}
      </fieldset>
      <fieldset disabled={props.busy}>
        <legend>흐름 설정 · 로직 배치</legend>
        {field("proximity")}
        {field("flowFollow")}
        {field("flowSimilarity")}
        <p className="placement-ui-note">주변 밀착은 이웃 몸통 가까이에 새 경로를 놓는 성향, 흐름 추종은 이웃의 직선·굴곡을 따라가는 성향입니다. 모양 반복은 전체 모양을 옮기는 별도 기능입니다.</p>
      </fieldset>
      <fieldset disabled={props.busy}>
        <legend>화살 설정 · 로직 배치</legend>
        <div className="placement-field">
          <div className="section-heading"><strong><PlacementHelp topic="length">길이 규칙</PlacementHelp></strong><button className="pill bordered" onClick={() => props.setLengthRules(current => ({ ...current, [selectedId]: [...(current[selectedId] ?? []), { id: crypto.randomUUID(), length: "", amount: "", unit: "count" }] }))}>＋ 길이 추가</button></div>
          <h3 className="placement-subheading" title="기초 길이 범위는 전체 보드와 모든 영역에서 공통이며 로직 배치·단순 채움에 사용합니다.">기초 길이 · 공통</h3>
          <div className="placement-lengths comparison-lengths">
            {(["min", "max"] as const).map(key => <label key={key} data-different={saved && Number(saved.baseLength[key] || (key === "min" ? 2 : 4)) !== Number(props.baseLength[key] || (key === "min" ? 2 : 4)) ? "true" : undefined}>
              <span>{key === "min" ? "최소 길이" : "최대 길이"}</span>
              <output className="recorded-condition" aria-label={`기록 ${key === "min" ? "최소" : "최대"} 길이`}>{saved ? saved.baseLength[key] || (key === "min" ? 2 : 4) : "—"}</output>
              <input type="number" min="2" step="1" aria-label={`기초 랜덤 ${key === "min" ? "최소" : "최대"} 길이`} value={props.baseLength[key]} disabled={props.busy || selectedId !== ""} placeholder={key === "min" ? "2" : "4"} onChange={e => props.setBaseLength(current => ({ ...current, [key]: e.target.value }))} />
            </label>)}
          </div>
          <h3 className="placement-subheading">로직 배치 · 지정 길이</h3>
          <div className="length-rule-comparison" data-testid="length-rule-comparison" data-different={saved && record?.kind !== "fill" && JSON.stringify(recordedRules.map(({length, amount, unit}) => ({length, amount, unit}))) !== JSON.stringify((props.lengthRules[selectedId] ?? []).map(({length, amount, unit}) => ({length, amount, unit}))) ? "true" : undefined}>
            <div className="recorded-condition"><strong>단계 기록</strong>{!saved ? "—" : record?.kind === "fill" ? "미적용" : recordedRules.length ? recordedRules.map(rule => <p key={rule.id}>{rule.length}칸 · {rule.amount}{rule.unit === "count" ? "개" : "%"}</p>) : "지정 없음"}</div>
            <div><strong>다음 조건</strong>{(props.lengthRules[selectedId] ?? []).length ? (props.lengthRules[selectedId] ?? []).map(rule => <p key={rule.id}>{rule.length || "—"}칸 · {rule.amount || "—"}{rule.unit === "count" ? "개" : "%"}</p>) : "지정 없음"}</div>
          </div>
          <div className="next-length-rules"><small>다음 조건의 지정 길이 편집</small>
          {(props.lengthRules[selectedId] ?? []).map(rule => {
            const update = (change: Partial<LengthRule>) => props.setLengthRules(current => ({ ...current, [selectedId]: (current[selectedId] ?? []).map(item => item.id === rule.id ? { ...item, ...change } : item) }));
            return <div className="placement-rule" key={rule.id}>
              <label>길이 · 타일<input type="number" min="2" step="1" value={rule.length} placeholder="—" onChange={e => update({ length: e.target.value })} /></label>
              <label>수량<input type="number" min="0" max={rule.unit === "percent" ? 100 : undefined} step={rule.unit === "percent" ? "any" : 1} value={rule.amount} placeholder="—" onChange={e => update({ amount: e.target.value })} /></label>
              <label>기준<select value={rule.unit} onChange={e => update({ unit: e.target.value as LengthRule["unit"] })}><option value="count">개</option><option value="percent">%</option></select></label>
              <button className="pill bordered" aria-label="길이 규칙 삭제" onClick={() => props.setLengthRules(current => ({ ...current, [selectedId]: (current[selectedId] ?? []).filter(item => item.id !== rule.id) }))}>×</button>
            </div>;
          })}
          </div>
          {conflicts.length > 0 && <p className="placement-length-sum incomplete" role="alert">{conflicts.join(" ")}</p>}
        </div>
        {field("bends")}
        {field("participation")}
        {field("blocker")}
      </fieldset>
      <div className="condition-retry-row" data-different={saved && saved.automaticPlacement !== props.automaticPlacement ? "true" : undefined}><span>미달 시 적용</span><output className="recorded-condition">{saved ? saved.automaticPlacement ? "안 함" : "확인 후" : "—"}</output><label><input type="checkbox" aria-label="오른쪽 자동 재시도" disabled={props.busy} checked={props.automaticPlacement} onChange={event => props.setAutomaticPlacement(event.target.checked)} />적용 안 함</label></div>
      <div className="next-placement-actions"><strong>다음 조건으로 실행</strong>
        <button className="pill primary" data-testid="placement-settings-generate" disabled={props.busy} onClick={props.onGenerate}>{props.busy ? "처리 중" : "로직 추가"}</button>
        <button className="pill bordered" data-testid="placement-settings-fill" disabled={props.busy} onClick={props.onFill}>선택 대상 단순 채움</button>
        <button className="pill bordered" data-testid="placement-settings-regenerate" title="선택한 대상의 직전 생성분을 다음 조건으로 교체하고 새 단계로 기록합니다." disabled={props.busy || !props.canRegenerate} onClick={props.onRegenerate}>재생성 · 최근 생성분 교체</button>
      </div>
      </section>
    </section>
  );
}

function PlacementStepHistory(props: ControlsProps & { recordId: string; onRecordSelect: (id: string) => void }) {
  return <section className="placement-step-history" data-testid="placement-step-history">
    <h3>완료된 배치 · {props.steps.length}단계</h3>
    {props.steps.length === 0 && <p>아직 실행한 배치가 없습니다.</p>}
    <div className="placement-step-list">
    {props.steps.map((step, index) => <div key={step.id} data-step-id={step.id} data-selected={props.recordId === step.id ? "true" : undefined}>
      <button className="placement-step-select" data-testid="placement-step-select" aria-pressed={props.recordId === step.id} onClick={() => props.onRecordSelect(step.id)}><strong>{index + 1}단계 · {step.kind === "logic" ? "로직 추가" : "단순 채움"}</strong><small>{step.targetName} · {step.percent}% · {step.added}/{step.requested}칸</small></button>
      {props.recordId === step.id && <div className="placement-step-actions"><button className="pill bordered" data-testid="placement-step-view" aria-pressed={props.stepViewId === step.id} disabled={props.busy} onClick={() => props.onStepView(step.id)}>{props.stepViewId === step.id ? "전체 판 보기" : "화살 보기"}</button>
      <button className="pill bordered" data-testid="placement-step-rollback" disabled={props.busy} title="이 단계 실행 직전으로 돌아가며 이후 자동·수동 작업도 되돌립니다." onClick={() => props.onRollback(step.id)}>실행 전 롤백</button></div>}
    </div>)}
    </div>
  </section>;
}

export function PlacementTable(
  props: ControlsProps & {
    open: boolean;
    onOpenChange: (open: boolean) => void;
  },
) {
  const [height, setHeight] = useState(232);
  const drag = useRef<{ pointerId: number; y: number; height: number } | null>(
    null,
  );
  const targets = [{ id: "", name: "전체 보드" }, ...props.regions];
  const target =
    targets.find(({ id }) => id === props.selectedId)?.name ?? "전체 보드";
  function resize(next: number) {
    setHeight(Math.max(130, Math.min(Math.min(360, innerHeight * 0.38), next)));
  }
  function value(id: string, name: string, field: Field) {
    return <>
      {(["participation", "blocker"] as string[]).includes(field) && <input type="checkbox" aria-label={`${name} ${FIELDS[field].label} 사용`} checked={props.inputs[id]?.[field] !== undefined} onChange={event => props.onChange(id, field, event.target.checked ? 30 : undefined)} />}
      <NumericInput {...props} id={id} target={name} field={field} />
    </>;
  }
  return (
    <details
      className="placement-dock"
      data-testid="placement-dock"
      id="placement-dock"
      open={props.open}
      style={
        { "--placement-dock-height": `${height}px` } as React.CSSProperties
      }
      onToggle={(event) => {
        if (event.currentTarget.open !== props.open)
          props.onOpenChange(event.currentTarget.open);
      }}
    >
      <summary>
        자동 배치 · 영역별 설정표
        <span>{props.regions.length}개 영역</span>
      </summary>
      <div
        className="placement-resize"
        role="separator"
        aria-label="영역별 설정표 높이 조절"
        aria-orientation="horizontal"
        aria-valuemin={130}
        aria-valuemax={Math.floor(Math.min(360, innerHeight * 0.38))}
        aria-valuenow={Math.round(Math.min(height, innerHeight * 0.38))}
        tabIndex={0}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          drag.current = {
            pointerId: event.pointerId,
            y: event.clientY,
            height: Math.min(height, innerHeight * 0.38),
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (drag.current?.pointerId === event.pointerId)
            resize(drag.current.height + drag.current.y - event.clientY);
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            resize(
              Math.min(height, innerHeight * 0.38) +
                (event.key === "ArrowUp" ? 20 : -20),
            );
          }
        }}
      />
      <div className="placement-actions">
        <span
          className="placement-action-target"
          aria-live="polite"
          title={target}
        >
          생성 대상: <strong>{target}</strong>
        </span>
        <span className="placement-ui-note" id="placement-generate-status">
          {props.busy ? "생성 중" : "생성 후 실행 취소 가능"}
        </span>
        <label><input type="checkbox" checked={props.automaticPlacement} onChange={event => props.setAutomaticPlacement(event.target.checked)} />자동 재시도 · 미달 시 적용 안 함</label>
        <button
          className="pill primary"
          data-testid="placement-generate"
          aria-describedby="placement-generate-status"
          disabled={props.busy}
          onClick={props.onGenerate}
        >
          로직 추가
        </button>
        <button className="pill bordered" data-testid="placement-fill" disabled={props.busy} onClick={props.onFill}>선택 대상 단순 채움</button>
        <button className="pill bordered" data-testid="placement-regenerate" title="최근 생성분만 교체하며 생성 전 화살은 유지합니다." disabled={props.busy || !props.canRegenerate} onClick={props.onRegenerate}>재생성</button>
      </div>
      <div className="placement-table-scroll">
        <table aria-label="영역별 생성 목표 비교">
          <thead>
            <tr className="placement-column-groups">
              <th scope="col" rowSpan={2}>대상</th>
              <th scope="colgroup" colSpan={3}>보드·공간 설정</th>
              <th scope="colgroup" colSpan={3}>흐름 · 로직 배치</th>
              <th scope="colgroup" colSpan={5}>화살 설정 · 로직 배치</th>
            </tr>
            <tr>
              <th scope="col"><PlacementHelp topic="stage1">로직 추가량 %</PlacementHelp></th>
              <th scope="col"><PlacementHelp topic="fill">단순 채움률 %</PlacementHelp></th>
              <th scope="col"><PlacementHelp topic="uniformity">분포 균일도 %</PlacementHelp></th>
              <th scope="col"><PlacementHelp topic="proximity">주변 밀착 %</PlacementHelp></th>
              <th scope="col"><PlacementHelp topic="flowFollow">흐름 추종 %</PlacementHelp></th>
              <th scope="col"><PlacementHelp topic="flowSimilarity">모양 반복 %</PlacementHelp></th>
              <th scope="col">
                <PlacementHelp topic="length">길이 규칙</PlacementHelp>
              </th>
              <th scope="col"><PlacementHelp topic="bends">굴곡 비율 %</PlacementHelp></th>
              <th scope="col"><PlacementHelp topic="participation">막힌 화살 %</PlacementHelp></th>
              <th scope="col"><PlacementHelp topic="blocker">다른 화살을 막는 화살 %</PlacementHelp></th>
              <th scope="col"><PlacementHelp topic="contact">맞물림 · 결과 지표</PlacementHelp></th>
            </tr>
          </thead>
          <tbody>
            {targets.map(({ id, name }) => (
              <tr
                key={id}
                className={id === props.selectedId ? "selected" : ""}
                data-placement-region={id}
              >
                <th scope="row">
                  <button
                    className="placement-row-target"
                    aria-pressed={id === props.selectedId}
                    onClick={() => props.onSelect(id)}
                  >
                    {name}
                  </button>
                </th>
                <td>{value(id, name, "stage1")}</td>
                <td>{value(id, name, "fill")}</td>
                <td>{value(id, name, "uniformity")}</td>
                <td>{value(id, name, "proximity")}</td>
                <td>{value(id, name, "flowFollow")}</td>
                <td>{value(id, name, "flowSimilarity")}</td>
                <td>
                  {(props.lengthRules[id] ?? []).length ? (props.lengthRules[id] ?? []).map(rule => <div key={rule.id}>{rule.length || "—"}타일 · {rule.amount || "—"}{rule.unit === "count" ? "개" : "% 목표"}</div>) : "기초 랜덤"}
                </td>
                <td>{value(id, name, "bends")}</td>
                <td>{value(id, name, "participation")}</td>
                <td>{value(id, name, "blocker")}</td>
                <td>결과 접점 수</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
