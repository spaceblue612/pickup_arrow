import React, { useEffect, useState } from 'react';
import type { Stage, BoardStats, BoardStatsHighlight, BoardStatsHighlightKind } from './types';

type Metric = { key: keyof BoardStats; label: string; unit: string; percent?: boolean; digits?: number; description: string };
const PRIMARY: Metric[] = [
  {key:'removable',label:'현재 제거 가능',unit:'개',description:'지금 바로 제거할 수 있는 화살 수입니다. 전체 판이 끝까지 풀린다는 의미와 구분합니다.'},
  {key:'similarity',label:'흐름 유사성',unit:'%',percent:true,description:'서로 다른 화살의 가까운 몸통 구간 중 가로·세로 축이 일치하는 비율입니다(구간 중점 거리 3칸 이내). 전체 굴곡 모양의 일치율이나 난이도 점수가 아닙니다. 비교할 구간 쌍이 없으면 —로 표시합니다.'},
  {key:'blockedRatio',label:'막힌 화살 비율',unit:'%',percent:true,description:'전체 화살 중 지금 이동 경로가 막힌 화살의 비율입니다. 바로 앞 칸뿐 아니라 출구까지의 경로와 자기 몸통 막힘을 포함합니다.'},
  {key:'maxLength',label:'최장 화살 길이',unit:'칸',description:'현재 보드에서 가장 긴 화살의 머리와 몸통을 합친 칸 수입니다.'},
  {key:'dependencyDepth',label:'최장 선행 연결 깊이',unit:'회',description:'가장 깊게 이어진 선행 제거 관계의 연결 수입니다. 바로 제거 가능한 화살은 0회입니다. 순환 막힘 등으로 전체 풀이가 불가능하면 —로 표시합니다.'},
];
const ADDITIONAL: Metric[] = [
  {key:'arrowCount',label:'전체 화살',unit:'개',description:'현재 보드의 전체 화살 수입니다.'},
  {key:'meanLength',label:'평균 화살 길이',unit:'칸',digits:1,description:'머리를 포함한 화살 길이의 평균입니다.'},
  {key:'occupancy',label:'배치 점유율',unit:'%',percent:true,description:'금지 칸을 제외한 배치 가능 칸 중 화살이 차지한 비율입니다.'},
  {key:'densityVariation',label:'공간 밀도 편차',unit:'',digits:2,description:'보드를 3×3 구역으로 나눈 밀도의 변동계수입니다. 값이 높을수록 밀도가 불균형합니다. 배치가 없으면 —입니다.'},
  {key:'headCrowding',label:'머리 주변 혼잡도',unit:'',digits:2,description:'화살 머리 주변 8칸에 있는 다른 화살 몸통 칸 수의 평균입니다. 머리 구별성에 참고하는 수치이며 사람의 판단 점수가 아닙니다.'},
];

const HIGHLIGHT_COLORS: Record<BoardStatsHighlightKind, string> = {removable:'#75e0a7',blockedRatio:'#ff646e',dependencyDepth:'#ffc466'};
const HIGHLIGHT_LABELS: Record<BoardStatsHighlightKind, string> = {removable:'현재 제거 가능',blockedRatio:'막힌 화살',dependencyDepth:'최장 선행 연결'};
export function LiveBoardStats({stage, highlight, onHighlight}: {stage: Stage; highlight: BoardStatsHighlight | null; onHighlight: (value: BoardStatsHighlight | null) => void}) {
  const key = JSON.stringify(stage);
  const [minimumConnections, setMinimumConnections] = useState(5);
  const [minimumDraft, setMinimumDraft] = useState("5");
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{key:string; value?:BoardStats; error?:string} | null>(null);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      window.arrowEditor.boardStats(stage).then(response => {
        if (!current) return;
        setResult(response.ok ? {key, value:response.value} : {key, error:response.error});
      }).catch(error => { if (current) setResult({key, error:String(error)}); });
    }, 350);
    return () => { current = false; clearTimeout(timer); };
  }, [key, attempt]);
  const pending = result?.key !== key;
  const stats = !pending ? result?.value : undefined;
  function metrics(items: Metric[]) {
    return <dl className="live-board-metrics">{items.map(item => {
      const value = stats?.[item.key];
      const number = typeof value === 'number' ? (item.percent ? value * 100 : value) : null;
      const kind = item.key in HIGHLIGHT_COLORS ? item.key as BoardStatsHighlightKind : null;
      const active = Boolean(kind && highlight?.stageKey === key && highlight.kind === kind && highlight.pathRank === undefined);
      const toggle = () => {
        if (!kind || !stats) return;
        onHighlight(active ? null : {kind, stageKey:key, ids:stats.highlights[kind], levels:stats.depthLevels, color:HIGHLIGHT_COLORS[kind]});
      };
      return <div key={item.key} title={item.description} data-highlight-active={active ? 'true' : undefined} style={active && kind ? {borderColor:HIGHLIGHT_COLORS[kind]} : undefined}>
        <dt>{kind ? <button className="live-metric-toggle" data-highlight-toggle={kind} aria-pressed={active} disabled={number === null || !stats?.highlights[kind].length} onClick={toggle}>{item.label}</button> : item.label}</dt>
        <dd data-metric={item.key} onClick={kind && number !== null && stats?.highlights[kind].length ? toggle : undefined} style={kind && number !== null && stats?.highlights[kind].length ? {cursor:'pointer'} : undefined}>{number === null ? '—' : number.toLocaleString('ko-KR', {maximumFractionDigits:item.digits ?? (item.percent ? 1 : 0)})}{number !== null && <small>{item.unit}</small>}</dd></div>;
    })}</dl>;
  }
  const label = pending ? '현재 판 갱신 중…' : result?.error ? '통계 계산 실패' : stats?.status === 'invalid' ? '배치 오류 · 풀이 지표 계산 불가' : stats?.status === 'empty' ? '빈 보드 · 아직 화살 없음' : stats?.status === 'solvable' ? '전체 풀이 가능' : '전체 풀이 불가 · 막힘 관계 확인';
  return <div data-testid="live-board-stats" data-state={pending ? 'loading' : result?.error ? 'error' : stats?.status} aria-busy={pending}>
    <p className="live-stats-status" role="status">{label}</p>
    {result?.key === key && result.error && <button className="text-button" onClick={() => { onHighlight(null); setResult(null); setAttempt(value => value + 1); }}>다시 계산</button>}
    {metrics(PRIMARY)}
    <details className="ranked-dependency-paths" data-testid="dependency-paths">
      <summary>연결 경로 <small>{minimumConnections}연결 이상 · 상위 10</small></summary>
      <label className="path-threshold">최소 연결 수<input type="number" aria-label="경로 최소 연결 수" min="0" max="10000" step="1" value={minimumDraft} onBlur={() => { if (minimumDraft === '') setMinimumDraft(String(minimumConnections)); }} onChange={event => {
        if (event.currentTarget.value === '') { setMinimumDraft(''); return; }
        if (!event.currentTarget.validity.valid) return;
        setMinimumDraft(event.currentTarget.value);
        const value = event.currentTarget.valueAsNumber;
        setMinimumConnections(value);
        if (highlight?.pathRank !== undefined && (highlight.pathConnections ?? 0) < value) onHighlight(null);
      }} />이상</label>
      <div className="ranked-path-list">
        {(stats?.rankedPaths ?? []).filter(path => path.connections >= minimumConnections).map((path, index) => {
          const rank = index + 1;
          const active = highlight?.stageKey === key && highlight.pathRank === rank;
          return <button key={rank} className="ranked-path" data-path-rank={rank} aria-pressed={active} title={`${path.ids[0]} → ${path.ids.at(-1)} · ${path.ids.length}개 화살`} onClick={() => onHighlight(active ? null : {
            kind:'dependencyDepth', stageKey:key, ids:path.ids, levels:Object.fromEntries(path.ids.map((id, i) => [id, i + 1])), color:HIGHLIGHT_COLORS.dependencyDepth, pathRank:rank, pathConnections:path.connections,
          })}><span>{rank}위 · {path.connections}연결</span><small>{path.ids.length}개 화살</small></button>;
        })}
      </div>
      {pending ? <p className="count-note">현재 판 갱신 중…</p> : !stats || !['solvable','empty'].includes(stats.status) ? <p className="count-note">전체 풀이가 가능한 판에서 경로를 확인할 수 있습니다.</p> : !(stats.rankedPaths ?? []).some(path => path.connections >= minimumConnections) && <p className="count-note">{minimumConnections}연결 이상의 경로가 없습니다.</p>}
    </details>
    {highlight?.stageKey === key && <div className="live-highlight-legend" data-testid="stats-highlight-legend" style={{borderColor:highlight.color}}>
      <span style={{color:highlight.color}}>{highlight.pathRank !== undefined ? `경로 ${highlight.pathRank}위 · ${highlight.pathConnections}연결` : HIGHLIGHT_LABELS[highlight.kind]} · {highlight.ids.length}개 강조</span>
      {highlight.kind === 'dependencyDepth' && <small>{highlight.pathRank !== undefined ? '선택한 경로의 연결 순서를 번호로 표시합니다.' : '최장 경로가 여럿이면 함께 표시합니다. 번호는 선행 연결 단계입니다.'}</small>}
      <button className="text-button" onClick={() => onHighlight(null)}>강조 해제</button>
    </div>}
    <details className="live-stats-more"><summary>추가 지표</summary>{metrics(ADDITIONAL)}</details>
    {!pending && result?.error && <p className="live-stats-error" role="alert">{result.error}</p>}
    {stats?.errors.length ? <p className="live-stats-error">{stats.errors.join(' · ')}</p> : null}
    <p className="count-note">전체 보드 기준 · 자동 갱신</p>
  </div>;
}
