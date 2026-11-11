const $ = (id) => document.getElementById(id);
const configKeys = [
  "width",
  "height",
  "density",
  "uniformity",
  "minLength",
  "maxLength",
];
const ratingNames = [
  "많이 낮음",
  "낮음",
  "조금 낮음",
  "차이 없음",
  "조금 높음",
  "높음",
  "많이 높음",
];
let state,
  working = false,
  operation = null,
  renderedTrial = null;
const signed = (value) => (value > 0 ? `+${value}` : String(value));
const pct = (value) => `${(100 * value).toFixed(1)}%`;
const date = (value) =>
  new Date(value).toLocaleString("ko-KR", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
for (let delta = -3; delta <= 3; delta++) {
  const label = document.createElement("label"),
    input = document.createElement("input");
  input.type = "radio";
  input.name = "delta";
  input.value = String(delta);
  input.addEventListener("change", () => updateDisabled());
  label.append(
    input,
    document.createTextNode(`${signed(delta)} · ${ratingNames[delta + 3]}`),
  );
  $("ratings").append(label);
}
for (const key of ["runs", "bends"])
  $(key).addEventListener("input", () => {
    $(key + "-value").value = $(key).value;
  });
function updateDisabled() {
  const pending = state?.trial && !state.trial.evaluation;
  const reviewing = state?.review?.status === "active";
  $("go-rating").hidden = !pending || working;
  $("workflow-status").textContent = working
    ? operation === "evaluate"
      ? "평가를 저장하고 있습니다…"
      : [
            "create",
            "next",
            "review-start",
            "review-next",
            "review-extend",
          ].includes(operation)
        ? "새 판을 준비하고 있습니다…"
        : "실험을 불러오고 있습니다…"
    : pending
      ? "평가 대기 중입니다. 아래에서 변화량을 선택하고 저장하거나 판단을 보류해 주세요."
      : reviewing
        ? "고정한 설정을 새 판에서 검증 중입니다. ‘다음 검증 비교’로 계속해 주세요."
        : state?.trial?.evaluation
          ? "평가를 저장했습니다. 아래의 ‘같은 설정으로 새 판 시험’으로 계속할 수 있습니다."
          : state?.pool
            ? "판이 준비되었습니다. ‘비교 판 선택’을 눌러 평가를 시작해 주세요."
            : "‘기준 판과 후보 만들기’로 실험을 시작해 주세요.";
  for (const element of document.querySelectorAll(
    "input,select,textarea,button",
  ))
    element.disabled = working;
  $("cancel").disabled = false;
  if (working) return;
  $("create").disabled = Boolean(pending);
  $("compare").disabled = !state?.pool || Boolean(pending);
  $("pool-list").disabled = Boolean(pending) || !state?.pools.length;
  if (reviewing) {
    for (const id of [
      ...configKeys,
      "seed",
      "count",
      "runs",
      "bends",
      "requested",
      "create",
      "compare",
      "pool-list",
      "adjust-controls",
    ])
      $(id).disabled = true;
    for (const button of $("history").querySelectorAll("button"))
      button.disabled = true;
  }
  $("save-rating").disabled =
    !pending || !document.querySelector('input[name="delta"]:checked');
  $("next-experiment").disabled = !state?.trial?.evaluation;
  $("review-start").disabled = !state?.pool || Boolean(pending) || reviewing;
  $("review-next").disabled = Boolean(pending) || !reviewing;
  $("review-extend").disabled = Boolean(pending);
}
function paragraph(parent, text) {
  const p = document.createElement("p");
  p.textContent = text;
  parent.append(p);
}
function tableRow(parent, texts) {
  const row = document.createElement("tr");
  for (const text of texts) {
    const cell = document.createElement("td");
    cell.textContent = text;
    row.append(cell);
  }
  parent.append(row);
}
function renderAssessment() {
  const { review, reviewReport: report } = state;
  const reviewing = review?.status === "active";
  $("review-start").hidden = reviewing;
  $("review-next").hidden = !reviewing;
  $("review-stop").hidden = !reviewing;
  $("review-extend").hidden = !(
    report?.finished && review?.status === "insufficient"
  );
  $("review-results").hidden = !report;
  $("review-verdict").textContent = !report
    ? "미검증"
    : review.status === "stopped"
      ? "검증 중단"
      : report.verdict === "pass"
        ? "현재 조건에서 통과"
        : report.verdict === "fail"
          ? "기준 미달 · 속성 수정 필요"
          : "자료 부족";
  $("review-progress").textContent = report
    ? `새 판 검증 ${report.completed} / ${report.total}개 진행 · 양쪽 설정의 평가가 있는 비교 ${report.paired}개 · 보류 ${report.unknown}개 · 중복·이미 본 판 제외 ${report.invalidFamilies}개`
    : "탐색 평가로 조합을 정한 뒤 검증을 시작합니다. 검증 중에는 설정이 바뀌지 않습니다.";
  $("review-next-step").textContent = !report
    ? "설정 조합을 정하고 ‘현재 조합을 고정하고 검증 시작’을 눌러 주세요."
    : reviewing
      ? state.trial && !state.trial.evaluation
        ? "지금 표시된 두 판을 평가해 주세요. 같은 판이 두 설정에서 선택되면 한 번의 평가를 양쪽에 사용합니다."
        : `다음 요청: ${signed(report.nextRequested)} 단계. ‘다음 검증 비교’를 누르면 필요한 비교를 자동으로 준비합니다.`
      : review.status === "stopped"
        ? "검증을 중단했습니다. 탐색에서 속성 조합을 바꾼 뒤 새 검증을 시작할 수 있습니다."
        : report.verdict === "pass"
          ? "이 조건의 종료 기준을 만족했습니다. 결과를 내보낼 수 있습니다. 다른 밀도·균일도는 별도 검증이 필요합니다."
          : report.verdict === "fail"
            ? "평가 수는 충분하지만 종료 기준을 만족하지 못했습니다. 속성 조합 또는 측정 기준을 수정한 뒤 새 판으로 다시 검증해 주세요."
            : "보류·중복 제외로 필요한 자료가 부족합니다. ‘부족한 요청 단계 추가 검증’으로 부족한 부분만 확인할 수 있습니다.";
  $("review-metrics").replaceChildren();
  $("review-coverage").replaceChildren();
  if (report) {
    $("review-scope").textContent =
      `${review.config.width}×${review.config.height} · 밀도 ${review.config.density}% · 균일도 ${review.config.uniformity}% · 길이 ${review.config.minLength}~${review.config.maxLength} · 후보 ${review.count}개 · 고정 조합 ${review.weights.runs}:${review.weights.bends}`;
    const percent = (value) => (value === null ? "—" : pct(value));
    const number = (value) => (value === null ? "—" : value.toFixed(2));
    const criteria = report.criteria;
    for (const [label, key, target, format] of [
      [
        "독립 검증 시도",
        "known",
        `${criteria.requests.length * criteria.perRequest}개, 각 단계 ${criteria.perRequest}개`,
        String,
      ],
      [
        "요청 방향 일치율",
        "directionRate",
        `≥ ${pct(criteria.minimumDirectionRate)}`,
        percent,
      ],
      [
        "평균 단계 오차",
        "meanError",
        `≤ ${criteria.maximumMeanError}단계`,
        number,
      ],
      [
        "1단계 이내 일치율",
        "withinOneRate",
        `≥ ${pct(criteria.minimumWithinOneRate)}`,
        percent,
      ],
      [
        "선택 성공률",
        "availability",
        `≥ ${pct(criteria.minimumAvailability)}`,
        percent,
      ],
      [
        "판단 보류율",
        "skipRate",
        `≤ ${pct(criteria.maximumSkipRate)}`,
        percent,
      ],
    ])
      tableRow($("review-metrics"), [
        label,
        format(report.baseline[key]),
        format(report.candidate[key]),
        target,
      ]);
    $("review-improvement").textContent = report.paired
      ? `초기 설정 대비 평균 오차 감소 ${number(report.errorReduction)}단계 · 방향 일치율 변화 ${report.directionGain === null ? "—" : signed(Number((report.directionGain * 100).toFixed(1))) + "%p"} · ${report.improvement === "improved" ? "개선 확인" : report.improvement === "unconfirmed" ? "개선 확인 안 됨" : "표본 부족으로 개선 판정 보류"} (같은 새 판 ${report.paired}개 비교)`
      : "아직 같은 새 판에서 두 설정을 비교한 평가가 없습니다.";
    for (const step of report.candidate.steps) {
      const baseline = report.baseline.steps.find(
        (item) => item.requested === step.requested,
      );
      const span = document.createElement("span");
      span.textContent = `${signed(step.requested)}: ${Math.min(step.known, baseline.known)}/${criteria.perRequest} · 방향 ${percent(step.directionRate)} · 오차 ${number(step.meanError)}`;
      $("review-coverage").append(span);
    }
  }
  $("exploration-metrics").replaceChildren();
  for (const row of state.assessment ?? []) {
    tableRow($("exploration-metrics"), [
      `${row.scope.config.width}×${row.scope.config.height} · 밀도 ${row.scope.config.density}% · 균일도 ${row.scope.config.uniformity}% · 후보 ${row.scope.count} · 엔진 ${row.scope.engineVersion.slice(0, 6)}`,
      `${row.weights.runs} / ${row.weights.bends}`,
      `${row.references}개`,
      pct(row.directionRate),
      row.meanError.toFixed(2),
      `${row.repeats}회 / ${row.disagreements}회`,
    ]);
  }
}
function render(next, restore = false) {
  state = next;
  const { pool, trial } = state;
  if (restore && pool) {
    for (const key of configKeys) $(key).value = pool.config[key];
    $("seed").value = pool.seed;
    $("count").value = pool.count;
  }
  if (restore && trial) {
    for (const key of ["runs", "bends"]) {
      const weights =
        state.review && trial.reviewId === state.review.id
          ? state.review.weights
          : trial.weights;
      $(key).value = weights[key];
      $(key + "-value").value = weights[key];
    }
    $("requested").value = trial.requested;
  }
  if (renderedTrial !== trial?.id) {
    $("rating-form").reset();
    $("note").value = "";
    renderedTrial = trial?.id;
  }
  $("pool-info").textContent = pool
    ? `${pool.config.width} × ${pool.config.height} · 밀도 ${pool.config.density}% · 균일도 ${pool.config.uniformity}% · ${pool.candidates.length}개 판 준비됨`
    : "먼저 생성 조건을 정해 주세요.";
  const reference = pool?.candidates[0],
    candidate = pool?.candidates[trial?.selectedIndex];
  if (reference) {
    const left = trial?.candidateOnLeft ? candidate : reference;
    const right = trial?.candidateOnLeft ? reference : candidate;
    $("left-board").innerHTML = left?.svg ?? "<p>비교 판을 선택해 주세요.</p>";
    $("right-board").innerHTML =
      right?.svg ?? "<p>속성을 정하고 비교 판을 선택해 주세요.</p>";
    $("left-caption").textContent = trial?.candidateOnLeft
      ? "비교 판"
      : "기준 판";
    $("right-caption").textContent = trial?.candidateOnLeft
      ? "기준 판"
      : "비교 판";
  }
  $("comparison-info").textContent = trial
    ? `요청: 가까운 흐름 ${signed(trial.requested)} 단계`
    : reference
      ? "기준 판을 준비했습니다. 속성을 정하고 비교 판을 선택해 주세요."
      : "판을 준비하면 여기에 표시됩니다.";
  $("rating-question").textContent =
    `${trial?.candidateOnLeft ? "왼쪽" : "오른쪽"} 비교 판은 기준 판보다 가까운 흐름이 얼마나 달라졌나요?`;
  $("rating-form").hidden = !trial || Boolean(trial.evaluation);
  $("result").hidden = !trial?.evaluation;
  $("next-actions").hidden = !trial?.evaluation;
  if (state.review?.status !== "active" && trial?.reviewId)
    $("next-actions").hidden = true;
  $("next-experiment").textContent =
    state.review?.status === "active"
      ? "다음 검증 비교"
      : "같은 설정으로 새 판 시험";
  $("result").replaceChildren();
  if (trial?.evaluation) {
    paragraph(
      $("result"),
      trial.evaluation.skipped
        ? "판단을 보류한 기록을 저장했습니다."
        : `저장한 변화 평가: ${signed(trial.evaluation.delta)} 단계 · ${ratingNames[trial.evaluation.delta + 3]}`,
    );
    paragraph(
      $("result"),
      `임시 선택 점수: 기준 ${trial.scores[0].toFixed(1)} → 비교 ${trial.scores[trial.selectedIndex].toFixed(1)}`,
    );
    paragraph(
      $("result"),
      `길게 이어짐: ${pct(reference.flow.runRatio)} → ${pct(candidate.flow.runRatio)} / 굴곡 동행: ${pct(reference.flow.bendRatio)} → ${pct(candidate.flow.bendRatio)}`,
    );
    paragraph(
      $("result"),
      `실제 점유율: ${pct(reference.features.values.occupancy_ratio)} → ${pct(candidate.features.values.occupancy_ratio)} / 굴곡 수: ${reference.flow.totalBends} → ${candidate.flow.totalBends}`,
    );
    if (trial.evaluation.note) paragraph($("result"), trial.evaluation.note);
  }
  $("pool-list").replaceChildren();
  for (const item of state.pools) {
    const option = document.createElement("option");
    option.value = item.id;
    option.textContent = `${date(item.createdAt)} · ${item.config.width}×${item.config.height} · 밀도 ${item.config.density}% · 균일도 ${item.config.uniformity}% · 시드 ${item.seed}`;
    option.selected = item.id === pool?.id;
    $("pool-list").append(option);
  }
  if (!state.pools.length) {
    const option = document.createElement("option");
    option.textContent = "아직 기록이 없습니다.";
    $("pool-list").append(option);
  }
  $("history").replaceChildren();
  for (const item of state.trials.filter((item) => item.poolId === pool?.id)) {
    const row = document.createElement("tr");
    for (const text of [
      date(item.createdAt),
      `${item.weights.runs} / ${item.weights.bends}`,
      signed(item.requested),
      !item.evaluation
        ? "평가 대기"
        : item.evaluation.skipped
          ? "판단 보류"
          : signed(item.evaluation.delta),
    ]) {
      const cell = document.createElement("td");
      cell.textContent = text;
      row.append(cell);
    }
    const cell = document.createElement("td"),
      button = document.createElement("button");
    button.textContent = "열기";
    button.addEventListener("click", () =>
      action("open", { poolId: item.poolId, trialId: item.id }, true),
    );
    cell.append(button);
    row.append(cell);
    $("history").append(row);
  }
  const rated = state.trials.filter(
    (item) => item.evaluation && !item.evaluation.skipped,
  );
  const matched = rated.filter(
    (item) => Math.sign(item.requested) === Math.sign(item.evaluation.delta),
  );
  $("summary").textContent = rated.length
    ? `전체 평가 ${rated.length}회 · 요청 방향과 일치 ${matched.length}회`
    : "저장된 평가가 없습니다.";
  renderAssessment();
  updateDisabled();
}
async function action(name, input, restore = false) {
  if (working) return;
  working = true;
  operation = name;
  $("error").hidden = true;
  updateDisabled();
  if (
    ["create", "next", "review-start", "review-next", "review-extend"].includes(
      name,
    )
  ) {
    $("cancel").hidden = false;
    $("progress").textContent = "판을 준비하고 있습니다…";
  }
  try {
    const response = await window.flowLab.command(name, input);
    if (!response.ok) {
      if (response.value) render(response.value, restore);
      throw Error(response.error);
    }
    render(response.value, restore);
    if (name === "evaluate")
      (state.trial?.reviewId && state.reviewReport?.finished
        ? $("assessment-panel")
        : $("next-actions")
      ).scrollIntoView({ block: "nearest" });
    else if (
      [
        "compare",
        "next",
        "review-start",
        "review-next",
        "review-extend",
      ].includes(name) ||
      (name === "load" && state?.trial && !state.trial.evaluation)
    )
      (state.review?.status === "active" &&
      (!state.trial || state.trial.evaluation)
        ? $("assessment-panel")
        : $("comparison")
      ).scrollIntoView({ block: "start" });
  } catch (error) {
    $("error").textContent = error.message;
    $("error").hidden = false;
    $("error").focus();
  } finally {
    working = false;
    operation = null;
    $("cancel").hidden = true;
    $("progress").textContent = "";
    updateDisabled();
  }
}
$("config-form").addEventListener("submit", (event) => {
  event.preventDefault();
  action("create", {
    config: Object.fromEntries(
      configKeys.map((key) => [key, Number($(key).value)]),
    ),
    seed: Number($("seed").value),
    count: Number($("count").value),
  });
});
$("compare-form").addEventListener("submit", (event) => {
  event.preventDefault();
  action("compare", {
    weights: { runs: Number($("runs").value), bends: Number($("bends").value) },
    requested: Number($("requested").value),
  });
});
$("rating-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const rating = document.querySelector('input[name="delta"]:checked');
  if (rating)
    action("evaluate", {
      trialId: state.trial.id,
      delta: Number(rating.value),
      note: $("note").value,
    });
});
$("skip").addEventListener("click", () =>
  action("evaluate", {
    trialId: state.trial.id,
    skipped: true,
    note: $("note").value,
  }),
);
$("cancel").addEventListener("click", async () => {
  await window.flowLab.command("cancel");
  $("progress").textContent = "취소하고 있습니다…";
});
$("export").addEventListener("click", () => action("export"));
$("review-start").addEventListener("click", () =>
  action(
    "review-start",
    {
      weights: {
        runs: Number($("runs").value),
        bends: Number($("bends").value),
      },
    },
    true,
  ),
);
$("review-next").addEventListener("click", () =>
  action("review-next", undefined, true),
);
$("review-stop").addEventListener("click", () => action("review-stop"));
$("review-extend").addEventListener("click", () =>
  action("review-extend", undefined, true),
);
$("next-experiment").addEventListener("click", () =>
  action("next", undefined, true),
);
$("adjust-controls").addEventListener("click", () => {
  $("flow-controls").scrollIntoView({ block: "start" });
  $("runs").focus({ preventScroll: true });
});
$("go-rating").addEventListener("click", () => {
  $("rating-form").scrollIntoView({ block: "center" });
  document.querySelector('input[name="delta"]').focus({ preventScroll: true });
});
$("pool-list").addEventListener("change", () =>
  action("open", { poolId: $("pool-list").value }, true),
);
window.flowLab.progress((value) => {
  $("progress").textContent = `판 생성 중 ${value.current} / ${value.total}`;
});
await action("load", undefined, true);
