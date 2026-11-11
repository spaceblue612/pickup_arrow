const $ = (id) => document.getElementById(id);
const LABELS = ["공간 분포", "흐름 유사성", "경로 추적 부담", "머리 구별성"];
const RATING = [
  ["고르게 퍼짐", "약간 고름", "중간", "약간 몰림", "한쪽에 몰림"],
  ["매우 다름", "약간 다름", "중간", "약간 비슷함", "매우 비슷함"],
  ["매우 쉬움", "약간 쉬움", "중간", "약간 어려움", "매우 어려움"],
  ["찾기 어려움", "약간 어려움", "중간", "약간 잘 보임", "바로 구별됨"],
];
const CONFIG = {
  width: { label: "가로 칸", value: 20, min: 4, max: 40 },
  height: { label: "세로 칸", value: 15, min: 4, max: 40 },
  density: { label: "채움 비율 %", value: 40, min: 5, max: 95 },
  uniformity: { label: "분포 균일도 %", value: 0, min: 0, max: 100 },
  minLength: { label: "최소 화살 길이", value: 2, min: 2, max: 100 },
  maxLength: { label: "최대 화살 길이", value: 8, min: 2, max: 100 },
};
const LIMITS = {
  rounds: ["평가 회차 한도", 20, 1, 1000],
  calls: ["LLM 호출 한도", 120, 1, 10000],
  generations: ["생성 시도 한도", 100, 1, 10000],
  candidates: ["한 판 생성 후보 한도", 3, 1, 32],
  seconds: ["실행 시간(초)", 3600, 1, 86400],
  retries: ["응답 재시도", 1, 0, 3],
};
const RULE = {
  minTraining: ["최소 학습 판", 4, 1, 10000],
  minComparison: ["최소 비교 판", 2, 1, 10000],
  minImprovement: ["최소 개선량", 0.05, 0, 4],
  maxRegression: ["최대 악화량", 0.1, 0, 4],
  minCoverage: ["최소 계산 가능 비율", 1, 0, 1],
};
const VALIDATION = {
  samples: ["항목별 검증 수", 8, 1, 1000],
  tolerance: ["허용 점수 차이", 1, 0, 4],
  minHitRate: ["최소 목표 충족률", 0.8, 0, 1],
  maxPredictionMae: ["최대 예측 오차", 1, 0, 4],
  maxFailureRate: ["최대 생성 실패율", 0.25, 0, 1],
};
let data = { id: null, experiments: [], connection: {} },
  busy = false,
  currentRoundId = null,
  scores = [null, null, null, null],
  selectedReportId = null,
  formExperiment = null,
  formSettingsKey = "";
const commentDrafts = new Map();
let operationError = "";
const statusLabels = {
  draft: "계획 준비",
  active: "진행 중",
  paused: "대기",
  completed: "종료",
  discarded: "폐기",
  awaiting_approval: "시작 승인 대기",
  running: "실행 중",
  awaiting_human: "사람 평가 대기",
  awaiting_request: "다음 조건 요청 대기",
  ended: "단계 종료",
  failed: "실행 실패",
};
const kindLabels = {
  exploration: "1단계 분석·규칙 발견",
  reinforcement: "1단계 보강",
  target_tuning: "2단계 의도에 맞춰 조절",
  validation: "2단계 최종 검증",
};
const stepLabels = {
  select_exploration: "다음 탐색 조건 선택",
  generate: "판 생성·검사",
  predict_board: "LLM 판 분석·독립 채점",
  compare_and_propose: "평가 비교·규칙 수립",
  plan_target: "목표 배치 계획",
  adjust_target: "이전 평가를 바탕으로 한 속성 조절",
  awaiting_human: "사람 평가를 기다립니다",
};
async function unwrap(promise) {
  const r = await promise;
  if (!r.ok) throw Error(r.error);
  return r.value;
}
function showError(message) {
  operationError = message;
  const alert = $("error");
  alert.textContent = message;
  alert.scrollIntoView({ block: "center" });
  alert.focus({ preventScroll: true });
}
let directionalViewKey = "";
function renderDirectional(state) {
  const selectedKind = $("kind").value;
  const matchesRun =
    selectedKind === (state.run?.kind ?? state.run?.plan?.kind);
  const comparison = matchesRun ? state.tuningComparison : null;
  const progress = state.directionalProgress;
  const continuous =
    state.run?.plan?.tuningPolicy?.continuation === "per_request";
  const enabled = selectedKind === "target_tuning";
  $("tuning-comparison").hidden = !comparison;
  $("direction-label").hidden = !enabled;
  const phaseTwo = ["target_tuning", "validation"].includes(selectedKind);
  $("acceptance-label").hidden = !phaseTwo;
  $("rating-summary").textContent = enabled
    ? "1. 항목별 점수 평가"
    : "항목별 점수 평가";
  $("direction-title").textContent = "2. 기준 판보다 의도에 가까워졌나요?";
  $("acceptance-prompt").textContent = enabled
    ? "이번 요청 조건에 적합한가요?"
    : "목표 결과에 대한 납득 여부";
  $("acceptance").options[1].textContent = enabled
    ? continuous
      ? "이번 조건에 적합함 · 계속 보정"
      : "이 정도면 충분함 · 저장 후 조절 종료"
    : "납득함";
  const diagnostics = $("prediction-diagnostics");
  const mode = enabled ? "directional" : "analysis";
  if (diagnostics.dataset.mode !== mode) {
    diagnostics.open = !enabled;
    diagnostics.dataset.mode = mode;
  }
  $("direction").disabled =
    busy ||
    settingsDirty() ||
    state.status !== "active" ||
    state.run?.status !== "awaiting_human" ||
    !state.publicRound ||
    !comparison?.referenceId;
  $("direction-help").hidden =
    settingsDirty() ||
    !matchesRun ||
    !state.publicRound ||
    !!comparison?.referenceId;
  $("direction-help").textContent =
    "새 조건의 첫 판입니다. 평가를 저장하면 이 조건의 비교 기준으로 등록됩니다.";
  for (const button of document.querySelectorAll("#direction-options button")) {
    button.disabled = $("direction").disabled;
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.direction === $("direction").value),
    );
  }
  $("direction-unsure").disabled = $("direction").disabled;
  $("evaluate").textContent = settingsDirty()
    ? "변경 조건 반영 · 새 회차 브리핑 준비"
    : !matchesRun && state.publicRound
      ? "선택한 작업의 새 계획이 필요합니다"
      : enabled && continuous
        ? "적합도 저장 · 다음 조건 선택"
        : enabled && $("acceptance").value === "yes"
          ? "평가 저장 · 충분한 결과로 조절 종료"
          : "평가 저장 · 승인 범위에서 계속";
  if (comparison) {
    $("tuning-intent").textContent =
      "원하는 방향: " +
      comparison.targets
        .map((score, i) => `${LABELS[i]} ${score}점 (${RATING[i][score - 1]})`)
        .join(" · ");
    $("tuning-change").textContent = comparison.changes.length
      ? "이번 조절: " +
        comparison.changes
          .map(
            (change) =>
              `${CONFIG[change.key].label} ${change.before} → ${change.after}`,
          )
          .join(" · ")
      : "첫 기준 판을 평가합니다.";
    $("tuning-reason").textContent = comparison.reason;
    $("tuning-reference").hidden = !comparison.referenceImage;
    if (
      comparison.referenceImage &&
      $("tuning-reference-image").getAttribute("src") !==
        comparison.referenceImage
    )
      $("tuning-reference-image").src = comparison.referenceImage;
    $("tuning-reference-scores").textContent =
      (comparison.referenceTargets
        ? "기준 목표 " + comparison.referenceTargets.join(" / ") + " · "
        : "") +
      "기준 판의 사람 점수: " +
      (comparison.referenceScores ?? [])
        .map((score) => score || "보류")
        .join(" / ");
  }
  const requestPanel = $("next-request-panel");
  requestPanel.hidden =
    !continuous || !matchesRun || state.run?.status !== "awaiting_request";
  const request = state.run?.request;
  const waitingForRequest = state.run?.status === "awaiting_request";
  if (
    waitingForRequest &&
    requestPanel.dataset.status !== "awaiting_request" &&
    !requestPanel.hidden
  )
    setTimeout(() => requestPanel.scrollIntoView({ block: "center" }), 0);
  requestPanel.dataset.status = state.run?.status ?? "";
  $("next-request-note").disabled = busy || !waitingForRequest;
  $("request-next").disabled = busy || !waitingForRequest;
  $("request-next").textContent = settingsDirty()
    ? "변경 조건 반영 · 새 회차 브리핑 준비"
    : "같은 조건으로 다음 보정 요청";
  $("end-tuning").disabled = busy || !state.run || state.run.status === "ended";
  const root = $("directional-progress");
  root.hidden = !progress;
  const key = JSON.stringify(progress);
  if (key === directionalViewKey) return;
  directionalViewKey = key;
  root.replaceChildren();
  if (!progress) return;
  const add = (tag, text, parent = root) => {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  };
  add("h3", "의도에 가까워지는 조절 기록");
  add(
    "p",
    progress.stoppedByUser
      ? "충분한 결과로 조절을 종료했습니다. 기준 판과 기록은 보관됩니다."
      : progress.exhausted
        ? "이 회차는 다음 조절 후보를 찾지 못해 종료했습니다. 기준 판과 평가는 보존됩니다. 허용 범위 전체를 검증했다는 뜻은 아니며, 계속하려면 새 조절 계획을 준비해 주세요."
        : "기준 판은 개선된 결과로만 갱신합니다. 매번 만드는 판이 좋아진다는 뜻은 아니며, 효과 없던 변경은 다음 조절에서 제외합니다.",
  );
  add(
    "p",
    `누적 평가 ${progress.totalEvaluated}개 · 누적 조절 평가 ${progress.history.length}회 · 기준 판 갱신 ${progress.history.filter((row) => row.kept).length}회 · 현재 기준의 평균 목표 차이 ${progress.gap === null ? "점수 보류" : progress.gap.toFixed(2) + "점"}`,
  );
  add(
    "p",
    "목표 차이는 사람 점수와 원하는 방향을 비교하는 보조 지표입니다. ‘더 가까워짐’이라는 사람 판단이 수치보다 우선합니다.",
  ).className = "hint";
  const table = add("table", "");
  const head = add("thead", "", table),
    header = add("tr", "", head);
  for (const text of [
    "평가",
    "요청 목표",
    "적합도",
    "평균 목표 차이",
    "기준 판단",
  ])
    add("th", text, header);
  const body = add("tbody", "", table);
  progress.history.slice(-12).forEach((row, index) => {
    const tr = add("tr", "", body);
    add(
      "td",
      String(Math.max(0, progress.history.length - 12) + index + 1),
      tr,
    );
    add("td", (row.targets ?? []).join(" / "), tr);
    add(
      "td",
      row.acceptance === "yes"
        ? "적합함"
        : row.acceptance === "no"
          ? "보강 필요"
          : "판단 보류",
      tr,
    );
    add("td", row.gap === null ? "점수 보류" : row.gap.toFixed(2) + "점", tr);
    add("td", (row.kept ? "기준 갱신 · " : "기준 유지 · ") + row.reason, tr);
  });
}
let learningProgressKey = "";
function renderLearningProgress(progress) {
  const key = JSON.stringify(progress);
  if (key === learningProgressKey) return;
  learningProgressKey = key;
  const root = $("learning-progress");
  root.replaceChildren();
  if (!progress) return;
  const element = (tag, text, className = "") => {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = className;
    return node;
  };
  root.append(element("h3", "평가가 얼마나 쌓였나요?"));
  const stats = element("div", "", "learning-stats");
  for (const [label, value] of [
    ["누적 평가", `${progress.total}개`],
    ["예측 규칙 비교에 쓰이는 평가", `${progress.eligible}개`],
    [
      "예측 규칙을 만드는 자료",
      `${progress.training}개 / 최소 ${progress.policy.minTraining}개`,
    ],
    [
      "독립 비교 자료",
      `${progress.comparison}개 / 최소 ${progress.policy.minComparison}개`,
    ],
  ]) {
    const card = element("div", "", "learning-stat");
    card.append(element("span", label), element("strong", value));
    stats.append(card);
  }
  root.append(stats);
  if (progress.scope) {
    root.append(
      element(
        "p",
        "집계 범위: " +
          Object.entries(progress.scope)
            .map(
              ([key, range]) =>
                `${CONFIG[key].label} ${range[0] === range[1] ? range[0] : range.join("~")}`,
            )
            .join(" · "),
        "hint",
      ),
    );
  }
  root.append(
    element(
      "p",
      `누적 중 ${progress.excluded}개는 현재 규칙 수립 집계에서 제외됩니다. 범위 밖의 판·이전 형식·의도 조절·최종 검증 자료 등이며 기록은 보존됩니다.`,
      "hint",
    ),
  );
  const batches = element("div", "", "learning-batches");
  for (const batch of progress.batches) {
    batches.append(
      element("span", `${batch.label} +${batch.count}개`, "badge"),
    );
  }
  if (progress.legacy)
    batches.append(element("span", `이전 형식 ${progress.legacy}개`, "hint"));
  root.append(batches);
  const advice = element("div", "", "learning-advice");
  advice.append(element("strong", progress.advice));
  advice.append(
    element(
      "p",
      "자료 수와 예측 오차는 참고 지표입니다. 예측 규칙이 없어도 ‘2단계 · 의도에 맞춰 조절’을 시작해, 사람 평가로 기준 판을 유지하거나 갱신할 수 있습니다.",
    ),
  );
  if (progress.latest)
    advice.append(element("p", "마지막 판단 이유: " + progress.latest.reason));
  root.append(advice);
  root.append(element("h4", "현재 범위의 점수 분포"));
  root.append(
    element(
      "p",
      "점수가 일부 구간에 몰렸다면 다른 점수를 줄 만한 판이 부족할 수 있습니다. 1~5점은 좋고 나쁨이 아니라 각 평가 항목의 성질을 뜻합니다.",
      "hint",
    ),
  );
  const table = element("table", "");
  const head = element("thead", "");
  const header = element("tr", "");
  for (const title of [
    "평가 항목",
    "1~5점별 평가 수",
    "보류",
    "유효 비교 / 최소",
  ])
    header.append(element("th", title));
  head.append(header);
  const body = element("tbody", "");
  progress.items.forEach((item, i) => {
    const row = element("tr", "");
    row.append(element("th", LABELS[i]));
    const cell = element("td", "");
    const histogram = element("div", "", "score-histogram");
    const max = Math.max(1, ...item.distribution);
    item.distribution.forEach((count, index) => {
      const column = element("div", "", "score-column");
      column.title = `${index + 1}점: ${count}개`;
      const track = element("div", "", "score-track");
      const bar = element("div", "", "score-bar");
      bar.style.height = `${(count / max) * 100}%`;
      track.append(bar);
      column.append(
        element("span", String(count)),
        track,
        element("span", `${index + 1}점`),
      );
      histogram.append(column);
    });
    cell.append(histogram);
    row.append(
      cell,
      element("td", String(item.held)),
      element(
        "td",
        `${item.comparisonCount} / ${progress.policy.minComparison}`,
      ),
    );
    body.append(row);
  });
  table.append(head, body);
  const wrap = element("div", "", "table-wrap");
  wrap.append(table);
  root.append(wrap);
  root.append(element("h4", "마지막 규칙 후보의 비교 결과"));
  const metrics = progress.latest?.metrics;
  if (metrics) {
    root.append(
      element(
        "p",
        "후보를 판단했던 당시 비교 자료의 평균 점수 오차입니다. 작을수록 정확합니다. 현재 범위 집계와 다를 수 있으며, 같은 비교 자료를 반복 사용한 결과라 최종 검증 성적은 아닙니다.",
        "hint",
      ),
    );
    const comparison = element("table", "");
    const header = element("tr", "");
    for (const title of ["평가 항목", "기준 오차", "후보 오차", "변화"])
      header.append(element("th", title));
    const head = element("thead", "");
    head.append(header);
    const body = element("tbody", "");
    LABELS.forEach((label, i) => {
      const before = metrics.before[i]?.mae;
      const after = metrics.after[i]?.mae;
      const valid = Number.isFinite(before) && Number.isFinite(after);
      const difference = valid ? after - before : null;
      const row = element("tr", "");
      row.append(
        element("th", label),
        element(
          "td",
          Number.isFinite(before) ? before.toFixed(2) : "자료 없음",
        ),
        element("td", Number.isFinite(after) ? after.toFixed(2) : "자료 없음"),
      );
      row.append(
        element(
          "td",
          !valid
            ? "비교 불가"
            : Math.abs(difference) < 1e-9
              ? "같음"
              : `${difference < 0 ? "개선" : "악화"} ${Math.abs(difference).toFixed(2)}점`,
          !valid || Math.abs(difference) < 1e-9
            ? ""
            : difference < 0
              ? "report-pass"
              : "report-fail",
        ),
      );
      body.append(row);
    });
    comparison.append(head, body);
    const wrap = element("div", "", "table-wrap");
    wrap.append(comparison);
    root.append(wrap);
  } else {
    root.append(
      element(
        "p",
        "아직 수치로 비교한 규칙 후보가 없습니다. 자료가 충분해도 후보가 제안되지 않으면 규칙은 채택되지 않습니다.",
      ),
    );
  }
  root.append(
    element(
      "p",
      "최소 판 수는 예측 규칙 비교용 지표입니다. 조절을 계속할지 멈출지는 변화 방향과 사람의 납득 여부로 판단합니다.",
      "hint",
    ),
  );
}
let proposalViewKey = "";
function renderProposals(state) {
  const proposals = state.proposals ?? [];
  const key = JSON.stringify([
    state.id,
    state.activeRuleId,
    state.rules,
    proposals,
  ]);
  if (key === proposalViewKey) return;
  proposalViewKey = key;
  const hasRule = (state.rules ?? []).some(
    (rule) => rule.id === state.activeRuleId,
  );
  const latest = proposals.at(-1);
  const summary = $("rule-status");
  summary.replaceChildren();
  const heading = document.createElement("strong");
  heading.textContent = hasRule
    ? "예측 규칙이 준비되었습니다."
    : "예측 규칙은 아직 채택되지 않았지만 목표 조절은 시작할 수 있습니다.";
  const explanation = document.createElement("p");
  explanation.textContent = hasRule
    ? "예측 점수는 참고 지표입니다. 조절의 기준 판은 사람 평가로 유지하거나 갱신합니다."
    : "‘2단계 · 의도에 맞춰 조절’은 예측 규칙의 채택 여부와 관계없이 진행합니다.";
  summary.append(heading, explanation);
  if (latest) {
    const reason = document.createElement("p");
    reason.textContent = "마지막 판단: " + latest.reason;
    summary.append(reason);
  }
  if (!hasRule) {
    const next = document.createElement("p");
    next.textContent =
      "기존 평가 중 의도에 가까운 판에서 시작하고, 효과가 있었던 속성 변경을 다음 조절에 이어갑니다.";
    summary.append(next);
  }
  const container = $("proposals");
  container.replaceChildren();
  if (!proposals.length) {
    container.textContent = "아직 비교·규칙 제안이 없습니다.";
    return;
  }
  for (const [index, proposal] of proposals.slice().reverse().entries()) {
    const card = document.createElement("article");
    card.className = "proposal-card";
    const title = document.createElement("h3");
    const decision =
      proposal.decision === "adopted"
        ? "규칙 채택"
        : proposal.decision === "placement_trial"
          ? "배치 정책 시험 후보"
          : "규칙 채택 안 됨";
    title.textContent = `제안 ${proposals.length - index} · ${decision}`;
    const reason = document.createElement("p");
    reason.className = "proposal-reason";
    reason.textContent = "판단 이유: " + proposal.reason;
    const details = document.createElement("details");
    const label = document.createElement("summary");
    label.textContent = "분석 내용 펼쳐보기";
    const body = document.createElement("p");
    body.textContent = proposal.summary;
    details.append(label, body);
    if (proposal.newBehaviors?.length) {
      const heading = document.createElement("h4");
      heading.textContent = "새 배치 방식 제안";
      const list = document.createElement("ul");
      for (const behavior of proposal.newBehaviors) {
        const item = document.createElement("li");
        item.textContent = behavior;
        list.append(item);
      }
      details.append(heading, list);
    }
    card.append(title, reason, details);
    container.append(card);
  }
}
function numericInput(parent, id, label, value, min, max, step = 1) {
  const l = document.createElement("label");
  l.textContent = label;
  const input = document.createElement("input");
  Object.assign(input, {
    id,
    type: "number",
    value: String(value),
    min: String(min),
    max: String(max),
    step: String(step),
  });
  l.append(input);
  $(parent).append(l);
  return input;
}
for (const [key, v] of Object.entries(CONFIG)) {
  numericInput("base-config", "base-" + key, v.label, v.value, v.min, v.max);
  const label = document.createElement("label");
  label.textContent = v.label + " 탐색 범위";
  const group = document.createElement("div");
  group.className = "range-inputs";
  for (const bound of ["min", "max"]) {
    const input = document.createElement("input");
    Object.assign(input, {
      id: `scope-${key}-${bound}`,
      type: "number",
      min: v.min,
      max: v.max,
      value: v.value,
    });
    input.setAttribute(
      "aria-label",
      v.label + (bound === "min" ? " 최소" : " 최대"),
    );
    group.append(input);
  }
  label.append(group);
  $("scope-config").append(label);
}
for (const [prefix, container, fields] of [
  ["limit", "limits-config", LIMITS],
  ["rule", "rule-config", RULE],
  ["validation", "validation-config", VALIDATION],
])
  for (const [key, [label, value, min, max]] of Object.entries(fields))
    numericInput(
      container,
      `${prefix}-${key}`,
      label,
      value,
      min,
      max,
      [
        "minImprovement",
        "maxRegression",
        "minCoverage",
        "minHitRate",
        "maxPredictionMae",
        "maxFailureRate",
      ].includes(key)
        ? 0.01
        : 1,
    );
LABELS.forEach((label, i) => {
  const l = document.createElement("label");
  l.textContent = label + " 목표";
  const select = document.createElement("select");
  select.id = "target-" + i;
  for (let n = 1; n <= 5; n++)
    select.add(new Option(`${n} · ${RATING[i][n - 1]}`, String(n)));
  select.value = "3";
  l.append(select);
  $("target-config").append(l);
});
const fields = (prefix, map) =>
  Object.fromEntries(
    Object.keys(map).map((k) => [k, Number($(`${prefix}-${k}`).value)]),
  );
function draftSettings() {
  return {
    kind: $("kind").value,
    scope: Object.fromEntries(
      Object.keys(CONFIG).map((key) => [
        key,
        [
          Number($(`scope-${key}-min`).value),
          Number($(`scope-${key}-max`).value),
        ],
      ]),
    ),
    limits: fields("limit", LIMITS),
    rulePolicy: fields("rule", RULE),
    validationPolicy: fields("validation", VALIDATION),
    targets: ["exploration", "reinforcement"].includes($("kind").value)
      ? null
      : LABELS.map((_, i) => Number($("target-" + i).value)),
    ruleId: $("rule-list").value,
  };
}
function settingsKey(value) {
  if (!value || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(settingsKey).join(",") + "]";
  return (
    "{" +
    Object.keys(value)
      .sort()
      .map((key) => JSON.stringify(key) + ":" + settingsKey(value[key]))
      .join(",") +
    "}"
  );
}
function settingsDirty() {
  return (
    !!data.activeSettings &&
    settingsKey(draftSettings()) !== settingsKey(data.activeSettings)
  );
}
async function prepareSettings() {
  const result = await command("prepare", {
    ...draftSettings(),
    requestNote: $("next-request-note").value,
    ruleId: $("rule-list").value || undefined,
  });
  if (result) $("brief-plan").scrollIntoView({ block: "center" });
}
function fillSelect(select, items, value) {
  const old = select.value;
  select.replaceChildren();
  for (const [text, id] of items) select.add(new Option(text, id));
  select.value = value ?? old;
  if (select.selectedIndex < 0 && select.options.length)
    select.selectedIndex = 0;
}
async function refresh() {
  if (busy) return;
  try {
    const next = await unwrap(window.lab.load());
    if (busy || (next.id === data.id && next.revision < data.revision)) return;
    if ((next.connection?.revision ?? 0) < (data.connection?.revision ?? 0))
      return;
    data = next;
    render();
  } catch (error) {
    $("error").textContent = error.message;
  }
}
async function command(name, payload = {}, extra = {}) {
  if (busy) return;
  busy = true;
  operationError = "";
  $("error").textContent = "";
  render();
  try {
    const result = await unwrap(
      window.lab.command(name, {
        id: data.id,
        expectedRevision: data.revision,
        commandId: crypto.randomUUID(),
        ...payload,
      }),
    );
    data = result;
    render();
    return result;
  } catch (error) {
    showError(error.message);
    if (extra.throw) throw error;
  } finally {
    busy = false;
    render();
  }
}
function render() {
  const connection = data.connection ?? {},
    run = data.run,
    publicRound = data.publicRound,
    allowed = data.allowed ?? {};
  $("connection-badge").textContent = connection.model
    ? connection.keyAvailable || connection.requiresApiKey === false
      ? (connection.verified
          ? "이미지 분석 연결 확인됨 · "
          : "연결 검사 필요 · ") + connection.model
      : "API 키 설정 필요"
    : "LLM 연결 설정 대기";
  if (connection.model === "fixture-model")
    $("connection-badge").textContent = "검사 모드 · 고정 응답 (실제 LLM 아님)";
  connectionPanel.update(connection, { disabled: busy });
  fillSelect(
    $("experiment-list"),
    data.experiments.length
      ? data.experiments.map((e) => [
          `${e.name} · ${statusLabels[e.status] ?? e.status} · 평가 ${e.evaluated}개`,
          e.id,
        ])
      : [["아직 실험이 없습니다", ""]],
    data.id ?? "",
  );
  $("experiment-list").disabled = busy;
  $("experiment-status").textContent = data.id
    ? `${data.name} · ${run?.status === "ended" && data.status === "paused" ? "이번 단계 종료 · 새 계획 대기" : statusLabels[data.status]}`
    : "새 실험의 질문과 조건을 정해 주세요.";
  if (formExperiment !== data.id) {
    formExperiment = data.id;
    $("round-detail").replaceChildren();
    selectedReportId = null;
    $("kind").value = data.run?.kind ?? data.run?.plan?.kind ?? "exploration";
    if (data.id)
      for (const [key, value] of Object.entries(data.config)) {
        for (const prefix of ["base-", "scope-"]) {
          if (prefix === "base-") $("base-" + key).value = value;
          else
            for (const b of ["min", "max"])
              $(`scope-${key}-${b}`).value =
                data.run?.plan.scope?.[key]?.[b === "min" ? 0 : 1] ?? value;
        }
      }
    $("setup-panel").open = !data.id;
  }
  const matchesSelectedKind =
    $("kind").value === (run?.kind ?? run?.plan?.kind);
  const hasCurrentBoard = !!publicRound && matchesSelectedKind;
  let canEvaluate =
    hasCurrentBoard &&
    run?.status === "awaiting_human" &&
    data.status === "active";
  const comment = $("experiment-comment");
  if (document.activeElement !== comment)
    comment.value = commentDrafts.get(data.id) ?? data.comment ?? "";
  comment.disabled = busy || !data.id;
  const changed = comment.value !== (data.comment ?? "");
  $("save-comment").disabled = busy || !data.id || !changed;
  $("comment-status").textContent = changed
    ? "저장되지 않은 메모"
    : data.commentUpdatedAt
      ? "저장됨 · " + new Date(data.commentUpdatedAt).toLocaleString("ko-KR")
      : "";
  for (const [id, visible] of [
    ["pause", allowed.pause],
    ["resume", allowed.resume],
    ["end-run", allowed.end],
    [
      "finish",
      data.id && data.status !== "completed" && data.status !== "discarded",
    ],
    ["discard", data.id && data.status !== "discarded"],
    ["restore", data.status === "discarded"],
  ]) {
    $(id).hidden = !visible;
    $(id).disabled = busy;
  }
  $("create").disabled = busy;
  $("prepare").disabled = busy || !data.id || !allowed.prepare;
  fillSelect($("rule-list"), [
    ["새 규칙 / 현재 채택 규칙", ""],
    ...(data.rules ?? []).map((v) => [
      `${v.id.slice(0, 8)} · ${v.exportable ? "배치 정책 있음" : "예측 규칙"}`,
      v.id,
    ]),
  ]);
  const currentSettingsKey = JSON.stringify([
    data.id,
    run?.id,
    run?.request?.id,
  ]);
  if (formSettingsKey !== currentSettingsKey) {
    formSettingsKey = currentSettingsKey;
    const applied = data.activeSettings;
    $("next-request-note").value =
      run?.request?.note ?? run?.plan?.requestNote ?? "";
    if (applied) {
      $("kind").value = applied.kind;
      $("rule-list").value = applied.ruleId ?? "";
      for (const [key, range] of Object.entries(applied.scope)) {
        $(`scope-${key}-min`).value = range[0];
        $(`scope-${key}-max`).value = range[1];
      }
      for (const [prefix, values] of [
        ["limit", applied.limits],
        ["rule", applied.rulePolicy],
        ["validation", applied.validationPolicy],
      ])
        for (const [key, value] of Object.entries(values))
          $(`${prefix}-${key}`).value = value;
      (applied.targets ?? [3, 3, 3, 3]).forEach(
        (value, i) => ($("target-" + i).value = value),
      );
    } else {
      for (const [prefix, definitions] of [
        ["limit", LIMITS],
        ["rule", RULE],
        ["validation", VALIDATION],
      ])
        for (const [key, definition] of Object.entries(definitions))
          $(`${prefix}-${key}`).value = definition[1];
      LABELS.forEach((_, i) => ($("target-" + i).value = 3));
      $("rule-list").value = "";
    }
  }
  const dirtySettings = settingsDirty();
  canEvaluate = canEvaluate && !dirtySettings;
  const planMatchesDraft = matchesSelectedKind && !dirtySettings;
  $("condition-draft-status").hidden = !dirtySettings;
  const changedLabels = data.activeSettings
    ? [
        ["kind", "작업 종류"],
        ["targets", "목표"],
        ["scope", "탐색 범위"],
        ["limits", "실행 한도"],
        ["rulePolicy", "규칙 비교 기준"],
        ["validationPolicy", "최종 검증 기준"],
        ["ruleId", "기준 규칙"],
      ]
        .filter(
          ([key]) =>
            settingsKey(draftSettings()[key]) !==
            settingsKey(data.activeSettings[key]),
        )
        .map(([, label]) => label)
    : [];
  $("condition-draft-status").textContent = dirtySettings
    ? `변경값 미반영 · ${changedLabels.join(", ")}${changedLabels.includes("목표") ? " · 현재 목표 " + (data.activeSettings.targets?.join(" / ") ?? "1단계 탐색") + " → 입력 목표 " + (draftSettings().targets?.join(" / ") ?? "1단계 탐색") : ""} · 변경 조건으로 회차를 준비해 주세요.`
    : "";
  $("prepare").textContent = dirtySettings
    ? "변경 조건 반영 · 새 회차 브리핑 준비"
    : "작업 계획 · 브리핑 준비";
  $("rule-config").hidden = $("kind").value === "target_tuning";
  $("validation-settings").hidden = $("kind").value !== "validation";
  $("work-status").textContent =
    run && !matchesSelectedKind
      ? "선택한 작업의 새 계획 준비 필요"
      : run
        ? `${kindLabels[run.kind]} · ${statusLabels[run.status]}`
        : "계획 없음";
  $("target-config").hidden = ["exploration", "reinforcement"].includes(
    $("kind").value,
  );
  $("approval-actions").hidden = !allowed.approve || !planMatchesDraft;
  for (const id of ["approve", "defer", "reject"]) $(id).disabled = busy;
  const startBlocker = !connection.model
    ? "분석을 시작하려면 LLM 연결을 저장하고 ‘실행에 사용’을 선택해 주세요."
    : run?.plan.connectionVersion !== connection.version
      ? "계획을 준비한 뒤 실행 연결이 바뀌었습니다. ‘작업 계획 · 브리핑 준비’를 다시 눌러 주세요."
      : !connection.keyAvailable && connection.requiresApiKey !== false
        ? "실행 연결의 API 키가 없습니다. LLM 연결 설정에서 API 키를 저장해 주세요."
        : !connection.verified
          ? connection.requiresApiKey === false
            ? "아직 분석을 시작할 수 없습니다. LLM 연결 설정에서 ‘실행 Codex의 이미지 분석 검사 승인 · 1회 실행’을 먼저 눌러 주세요. 검사에 성공하면 이 시작 승인 버튼을 누를 수 있습니다."
            : "아직 분석을 시작할 수 없습니다. LLM 연결 설정에서 ‘실행 연결의 이미지 분석 검사 승인 · 1회 호출’을 먼저 눌러 주세요. 검사에 성공하면 이 시작 승인 버튼을 누를 수 있습니다."
          : "";
  $("approval-blocker").hidden =
    !allowed.approve || !planMatchesDraft || !startBlocker;
  $("approval-blocker-message").textContent = startBlocker;
  $("open-connection-settings").hidden =
    !!connection.model && run?.plan.connectionVersion !== connection.version;
  $("open-connection-settings").disabled = busy;
  $("approve").disabled = busy || !planMatchesDraft || !!startBlocker;
  $("approve").textContent =
    run?.kind === "validation"
      ? "이 기준으로 최종 검증 시작 승인"
      : run?.phase === 2
        ? "이 계획으로 2단계 시작 승인"
        : "이 계획으로 1단계 분석 시작 승인";
  $("brief-plan").textContent =
    run?.pending && planMatchesDraft
      ? `확인할 질문: ${data.question}\n작업: ${kindLabels[run.kind]}\n탐색 범위: ${Object.entries(
          run.plan.scope,
        )
          .map(([k, r]) => `${CONFIG[k].label} ${r.join("~")}`)
          .join(
            " · ",
          )}\n사용 방식: ${run.plan.behaviors.join(", ")}\n반복 한도: 평가 ${run.plan.limits.rounds}회 / LLM ${run.plan.limits.calls}호출 / 생성 ${run.plan.limits.generations}시도\n목표: ${run.plan.targets?.join(" / ") ?? "탐색과 사람 평가 비교"}\n기준 규칙: ${run.plan.baseRuleHash ?? "초기 탐색, 규칙 미수립"}\n실행 연결: ${run.plan.connection?.name ?? connection.model} · ${run.plan.connection?.provider ?? connection.provider}\n모델: ${run.plan.connection?.model ?? connection.model} · effort ${run.plan.connection?.effort ?? "default"}\n규칙 채택: 학습 ${run.plan.rulePolicy.minTraining}판·비교 ${run.plan.rulePolicy.minComparison}판 이상, 개선량 ${run.plan.rulePolicy.minImprovement} 이상\n${run.kind === "validation" ? `검증: 목표 배치·기준 전략 각각 항목별 ${run.plan.validationPolicy.samples}응답, 허용차 ${run.plan.validationPolicy.tolerance}, 목표충족률 ${run.plan.validationPolicy.minHitRate * 100}% 이상\n` : ""}계획 해시: ${run.plan.hash}\n승인하면 이 범위의 자동 호출이 시작됩니다.`
      : "";
  if (
    run?.pending &&
    planMatchesDraft &&
    run.plan.tuningMode === "directional/v1"
  ) {
    if (run.plan.requestNote)
      $("brief-plan").textContent += "\n보강 요청: " + run.plan.requestNote;
    $("brief-plan").textContent +=
      "\n조절 방식: 이전 사람 평가에서 유지한 기준 판을 이어받아 한 속성씩 변경합니다. 기존 기준의 seed를 유지하고, 효과 없던 설정은 반복하지 않습니다.\n점수는 보조 지표이며, ‘더 가까워짐’ 판단을 우선합니다. 판단을 보류하면 네 항목의 평균 목표 차이가 0.25점 이상 줄어든 경우만 기준을 갱신합니다.\n적합함은 이번 조건의 평가로 저장하며 실험을 종료하지 않습니다. 저장 후 다음 목표(항목별 1~5점)와 승인 범위 안의 맵 크기·보강 요청을 선택해 다음 판을 요청합니다. 호출·평가 한도는 공유하며 종료는 별도 버튼으로 선택합니다. 예측 규칙 미채택은 진입 제한이 아닙니다.";
  }
  $("progress").textContent = run
    ? `${statusLabels[run.status]}${["running", "awaiting_human"].includes(run.status) && stepLabels[run.currentStep] ? " · " + stepLabels[run.currentStep] : ""} · 평가 ${run.used.rounds}/${run.plan.limits.rounds} · LLM ${run.used.calls}/${run.plan.limits.calls} · 생성 ${run.used.generations}/${run.plan.limits.generations}${run.error ? "\n" + run.error : ""}`
    : "";
  if (publicRound?.id !== currentRoundId) {
    currentRoundId = publicRound?.id ?? null;
    scores = [null, null, null, null];
    $("direction").value = "unsure";
    $("note").value = "";
    $("acceptance").value = "unsure";
    if (publicRound) $("board-image").src = publicRound.imageData;
    else $("board-image").removeAttribute("src");
  }
  const savedBoard = matchesSelectedKind ? data.savedRound : null;
  if (!publicRound && savedBoard) $("board-image").src = savedBoard.imageData;
  $("board-image").hidden = !hasCurrentBoard && !savedBoard;
  $("empty-board").hidden = hasCurrentBoard || !!savedBoard;
  const notice = data.runNotice;
  $("run-notice").hidden = !notice || run?.status === "awaiting_human";
  $("run-notice").replaceChildren();
  if (notice) {
    const title = document.createElement("strong");
    title.textContent = notice.title;
    const detail = document.createElement("p");
    detail.textContent = notice.detail;
    const action = document.createElement("p");
    action.textContent = notice.action;
    $("run-notice").append(title, detail, action);
  }
  $("empty-board").textContent =
    publicRound && !matchesSelectedKind
      ? "선택한 작업의 새 계획이 필요합니다. 현재 단계를 종료하거나 원래 작업 종류를 선택해 주세요."
      : notice
        ? [notice.title, notice.detail, notice.action]
            .filter(Boolean)
            .join("\n\n")
        : "작업 계획을 준비하고 시작을 승인하면 평가할 판이 나타납니다.";
  $("questions").replaceChildren();
  LABELS.forEach((label, i) => {
    const q = document.createElement("div");
    q.className = "question";
    const title = document.createElement("div");
    title.className = "question-title";
    title.textContent = `${String(i + 1).padStart(2, "0")} ${label}`;
    q.append(title);
    const options = document.createElement("div");
    options.className = "options";
    [...RATING[i], "판단 보류"].forEach((text, j) => {
      const score = j === 5 ? 0 : j + 1,
        b = document.createElement("button");
      b.textContent = score ? `${score} · ${text}` : text;
      b.className =
        (scores[i] === score ? "selected " : "") +
        (score === 0 ? "hold-option" : "");
      b.disabled = busy || !canEvaluate;
      b.setAttribute("aria-pressed", String(scores[i] === score));
      b.onclick = () => {
        scores[i] = score;
        render();
      };
      options.append(b);
    });
    q.append(options);
    $("questions").append(q);
  });
  const resumeEvaluation =
    hasCurrentBoard && run?.status === "paused" && !dirtySettings;
  $("resume-evaluation").hidden = !resumeEvaluation;
  $("resume-evaluation").disabled = busy;
  $("evaluate").hidden = resumeEvaluation;
  $("note").disabled = busy || !canEvaluate;
  $("acceptance").disabled = busy || !canEvaluate;
  $("evaluate").disabled =
    busy ||
    (dirtySettings
      ? !allowed.prepare
      : !canEvaluate ||
        (scores.some((value) => value === null) &&
          !(
            data.run?.plan.tuningMode === "directional/v1" &&
            ($("direction").value !== "unsure" ||
              $("acceptance").value === "yes")
          )));
  let evaluationState = "";
  if (operationError) evaluationState = "처리 실패 · " + operationError;
  else if (busy) evaluationState = "요청 처리 중";
  else if (dirtySettings)
    evaluationState =
      "변경값 반영 대기 · 아직 새 조건으로 생성하지 않았습니다.";
  else if (run?.status === "running")
    evaluationState =
      "다음 판 준비 중" +
      (stepLabels[run.currentStep] ? " · " + stepLabels[run.currentStep] : "");
  else if (run?.status === "awaiting_approval")
    evaluationState =
      "시작 승인 대기 · 브리핑에서 승인하면 새 판을 생성합니다.";
  else if (run?.status !== "awaiting_human")
    evaluationState = data.runNotice?.title ?? "";
  $("evaluation-state").textContent = evaluationState;
  $("evaluation-state").hidden = !evaluationState;
  const reports = data.reports ?? [];
  fillSelect(
    $("report-list"),
    reports.length
      ? reports.map((v, i) => [
          `${i + 1}회차 · ${kindLabels[v.kind]}${v.targets ? " · 목표 " + v.targets.join(" / ") : ""}`,
          v.id,
        ])
      : [["아직 종료한 단계가 없습니다", ""]],
    selectedReportId ?? reports.at(-1)?.id,
  );
  const selected = reports.find((r) => r.id === $("report-list").value),
    report = selected?.report;
  $("report-summary").className =
    report?.verdict === "pass"
      ? "report-pass"
      : report?.verdict === "fail"
        ? "report-fail"
        : "";
  $("report-summary").textContent = report
    ? `${{ pass: data.confirmed?.reportHash === data.run?.reportHash ? "검증 기준 통과 · 로직 최종 확정 완료" : "검증 기준 통과 · 사용자 최종 확정 대기", fail: "검증 기준 미달", insufficient: "유효 평가 자료 부족", development: "개발 중 실험 성적" }[report.verdict]} · 평가 ${report.evaluated}개 · 생성 시도 ${report.generationAttempts}회 / 실패 ${report.generationFailures}회 · ${report.reasons.join(" / ")}${report.controlItems ? " · 기준 전략 평균 목표 오차: " + report.controlItems.map((v) => v.targetMae?.toFixed(2) ?? "자료 없음").join(" / ") : ""}`
    : "단계를 종료하면 실제 분석·평가·규칙의 결과가 나타납니다.";
  $("report-items").replaceChildren();
  report?.items.forEach((item, i) => {
    const tr = document.createElement("tr");
    for (const value of [
      LABELS[i],
      `${item.count} / ${item.held}`,
      item.distribution.join(" / "),
      item.llmMae?.toFixed(2) ?? "없음",
      item.ruleMae?.toFixed(2) ?? "없음",
      item.hitRate === null
        ? "측정 없음"
        : Math.round(item.hitRate * 100) + "%",
    ]) {
      const td = document.createElement("td");
      td.textContent = value;
      tr.append(td);
    }
    $("report-items").append(tr);
  });
  $("confirm-actions").hidden = !allowed.confirm;
  $("confirm-logic").disabled = busy;
  $("export-profile").disabled = busy || !allowed.export;
  $("rule-definitions").textContent = (data.rules ?? []).some(
    (r) => r.definition,
  )
    ? JSON.stringify(
        data.rules
          .filter((r) => r.definition)
          .map((r) => ({ id: r.id, reason: r.reason, ...r.definition })),
        null,
        2,
      )
    : "현재 판의 평가를 저장한 뒤 규칙·배치 정책을 확인할 수 있습니다.";
  $("round-links").replaceChildren();
  for (const row of (data.history ?? []).slice(-20).reverse()) {
    const button = document.createElement("button");
    button.textContent = "판 " + row.id.slice(0, 8) + " · 비교 근거";
    button.onclick = async () => {
      try {
        const detail = await unwrap(window.lab.round(data.id, row.id));
        const panel = $("round-detail");
        panel.replaceChildren();
        if (detail.imageData) {
          const img = document.createElement("img");
          img.src = detail.imageData;
          img.alt = "평가를 완료한 판";
          panel.append(img);
        }
        const pre = document.createElement("pre");
        const { imageData, ...text } = detail;
        pre.textContent = JSON.stringify(text, null, 2);
        panel.append(pre);
      } catch (error) {
        $("error").textContent = error.message;
      }
    };
    $("round-links").append(button);
  }
  $("history").textContent =
    (data.history ?? [])
      .slice()
      .reverse()
      .map(
        (r, i) =>
          `${data.history.length - i}회 · ${r.scalePoints}점 척도 · ${r.scores.map((v) => v || "보류").join(" / ")}\n${r.targets ? `요청 목표: ${r.targets.join(" / ")}\n` : ""}${r.note ? `메모: ${r.note}\n` : ""}${r.prediction ? "LLM: " + r.prediction.join(" / ") : "독립 사전 예측 없음 / 검증 결과 비공개"}`,
      )
      .join("\n") || "아직 저장된 평가가 없습니다.";
  if ($("legacy-reports"))
    $("legacy-reports").textContent = data.legacyReports?.length
      ? "이전 시제품 단계 보고서 (원래 척도 보존)\n" +
        JSON.stringify(data.legacyReports, null, 2)
      : "";
  renderDirectional(data);
  renderLearningProgress(data.learningProgress);
  renderProposals(data);
  $("review-behavior").disabled = busy || !data.id;
  $("behavior-review").textContent = data.moduleReview
    ? `${data.moduleReview.notice}\n검사: ${data.moduleReview.verified ? "실제 생성·재현 검사 통과" : "현재 코드와 일치하는 검사 증거가 없습니다."}\n코드 해시: ${data.moduleReview.engineHash}\n${JSON.stringify(data.moduleReview.verification, null, 2)}\n\n${data.moduleReview.source}`
    : "";
  $("behavior-approval").hidden =
    !data.moduleReview?.verified ||
    data.installedBehaviors?.includes("parallel_flow/v1");
  $("install-behavior").disabled = busy;
}
$("create").onclick = () =>
  command("create", {
    name: $("name").value,
    question: $("question").value,
    config: fields("base", CONFIG),
  });
$("kind").onchange = render;
for (const id of [
  "scope-config",
  "limits-config",
  "rule-config",
  "validation-config",
  "target-config",
]) {
  $(id).addEventListener("input", render);
  $(id).addEventListener("change", render);
}
$("rule-list").onchange = render;
$("acceptance").onchange = render;
$("direction").onchange = render;
for (const button of document.querySelectorAll("#direction-options button")) {
  button.onclick = () => {
    $("direction").value = button.dataset.direction;
    render();
  };
}
$("direction-unsure").onclick = () => {
  $("direction").value = "unsure";
  render();
};
$("prepare").onclick = prepareSettings;
for (const [id, decision] of [
  ["approve", "approved"],
  ["defer", "deferred"],
  ["reject", "rejected"],
])
  $(id).onclick = () =>
    command("decide", {
      subjectHash: data.run?.pending?.subjectHash,
      decision,
    });
$("open-connection-settings").onclick = () => {
  $("connection-panel").open = true;
  $("connection-panel").scrollIntoView({ block: "start" });
  const target =
    connectionPanel.snapshot?.activeId &&
    (data.connection.keyAvailable || data.connection.requiresApiKey === false)
      ? $("check-connection")
      : $("llm-profile");
  target?.focus({ preventScroll: true });
};
for (const [id, name] of [
  ["pause", "pause"],
  ["resume", "resume"],
  ["resume-evaluation", "resume"],
  ["end-run", "end"],
  ["finish", "finish"],
  ["restore", "restore"],
  ["confirm-discard", "discard"],
  ["review-behavior", "reviewBehavior"],
])
  $(id).onclick = () => command(name);
$("discard").onclick = () => {
  $("discard-confirm").hidden = false;
};
$("cancel-discard").onclick = () => {
  $("discard-confirm").hidden = true;
};
$("experiment-list").onchange = () =>
  command("select", { id: $("experiment-list").value });
$("experiment-comment").oninput = () => {
  commentDrafts.set(data.id, $("experiment-comment").value);
  $("comment-status").textContent = "저장되지 않은 메모";
  $("save-comment").disabled =
    busy || $("experiment-comment").value === (data.comment ?? "");
};
$("save-comment").onclick = async () => {
  const id = data.id;
  const result = await command("comment", {
    text: $("experiment-comment").value,
  });
  if (result) {
    commentDrafts.delete(id);
    render();
  }
};
$("evaluate").onclick = () =>
  settingsDirty()
    ? prepareSettings()
    : command("evaluate", {
        roundId: data.publicRound.id,
        imageHash: data.publicRound.imageHash,
        predictionId: data.publicRound.predictionId,
        scores:
          data.run?.plan.tuningMode === "directional/v1"
            ? scores.map((score) => score ?? 0)
            : scores,
        note: $("note").value,
        acceptance: $("acceptance").value,
        direction: $("direction").value,
        display: {
          zoom: $("zoom").value,
          width: $("board-image").clientWidth,
          height: $("board-image").clientHeight,
        },
      });
$("request-next").onclick = () =>
  settingsDirty()
    ? prepareSettings()
    : command("requestNext", {
        targets: draftSettings().targets,
        note: $("next-request-note").value,
      });
$("edit-condition-settings").onclick = () => {
  $("work-panel").scrollIntoView({ block: "start" });
  $("target-0").focus({ preventScroll: true });
};
$("end-tuning").onclick = () => command("end");
$("report-list").onchange = () => {
  selectedReportId = $("report-list").value;
  render();
};
$("confirm-logic").onclick = () =>
  command("confirm", {
    subjectHash: data.run?.reportHash,
    decision: "approved",
  });
$("install-behavior").onclick = () =>
  command("installBehavior", {
    subjectHash: data.moduleReview.hash,
    decision: "approved",
  });
$("export-profile").onclick = async () => {
  try {
    const file = await unwrap(window.lab.exportProfile(data.id));
    if (file) $("error").textContent = "확정 로직을 저장했습니다: " + file;
  } catch (e) {
    $("error").textContent = e.message;
  }
};
const connectionPanel = new LlmConnectionPanel($("llm-connections"), {
  change: (action, input) =>
    connectionOperation(() => window.lab.connections(action, input)),
  check: () => connectionOperation(() => window.lab.checkConnection()),
  inspect: async (executable) => unwrap(window.lab.codexStatus(executable)),
});
async function connectionOperation(operation) {
  if (busy) throw Error("진행 중인 작업이 있습니다.");
  busy = true;
  render();
  try {
    data = await unwrap(operation());
    return data.connection;
  } finally {
    busy = false;
    render();
  }
}
$("zoom").onchange = () => {
  const image = $("board-image");
  image.style.maxWidth = $("zoom").value === "fit" ? "100%" : "none";
  image.style.width =
    $("zoom").value === "fit"
      ? "100%"
      : data.publicRound
        ? `${data.publicRound.grid[0] * 24 * ($("zoom").value === "large" ? 2 : 1)}px`
        : "100%";
};
$("refresh").onclick = refresh;
$("open-flow-lab").onclick = async () => {
  const button = $("open-flow-lab");
  button.disabled = true;
  try { await unwrap(window.lab.openFlowLab()); }
  catch (error) { showError(error.message); }
  finally { button.disabled = false; }
};
void refresh();
setInterval(() => void refresh(), 700);
