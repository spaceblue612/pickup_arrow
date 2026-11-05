/* Browser-only component. The host supplies data and callbacks; no Electron or lab API. */
globalThis.LlmConnectionPanel = class {
  constructor(root, { change, check, inspect }) {
    this.root = root;
    this.change = change;
    this.check = check;
    this.selected = null;
    this.pending = false;
    this.disabled = false;
    this.dirty = false;
    root.classList.add("llm-connections");
    root.innerHTML = `
      <p>연결을 저장한 뒤 ‘실행에 사용’을 선택해 주세요. 저장·선택만으로 LLM을 호출하지 않습니다.</p>
      <p class="llm-active" id="llm-active" aria-live="polite"></p>
      <div class="llm-toolbar"><label>저장한 연결<select id="llm-profile"></select></label><button type="button" id="llm-new">새 연결</button></div>
      <div class="llm-grid">
        <label>연결 이름<input id="llm-name" maxlength="80" placeholder="예: 판 분석용 Claude" /></label>
        <label>공급자<select id="llm-provider"></select></label>
        <label id="llm-model-label">모델<select id="model"></select></label>
        <label>추론 강도 · effort<select id="llm-effort"></select></label>
        <label id="llm-custom-endpoint" hidden>API 주소<input id="endpoint" type="url" /></label>
        <label id="llm-custom-model-label" hidden>모델 ID<input id="llm-custom-model" /></label>
        <label id="llm-api-key-label">API 키<input id="api-key" type="password" autocomplete="off" placeholder="비워 두면 저장한 키 유지" /></label>
      </div>
      <div id="llm-codex-options" hidden>
        <p>설치된 Codex의 ChatGPT 로그인을 사용합니다. API 키는 필요하지 않으며 Codex 계정의 사용량을 소모합니다. 인터넷 연결이 필요합니다.</p>
        <button type="button" id="llm-codex-inspect">설치·로그인 확인 · 모델 호출 없음</button>
        <details><summary>Codex 실행 파일 직접 지정</summary><label>실행 파일 경로<input id="llm-executable" placeholder="비워 두면 자동으로 찾습니다" /></label></details>
      </div>
      <p class="llm-hint">추론 강도는 답을 만들 때 들이는 계산량입니다. 높을수록 응답 시간과 비용이 늘어날 수 있습니다.</p>
      <label class="llm-clear" id="llm-clear-key-label"><input id="llm-clear-key" type="checkbox" /> 저장한 API 키 제거</label>
      <p id="key-status" class="llm-hint"></p>
      <div class="llm-actions">
        <button type="button" id="save-settings">연결 저장</button>
        <button type="button" id="llm-use">실행에 사용</button>
        <button type="button" id="llm-delete">연결 삭제</button>
        <button type="button" id="check-connection">실행 연결의 이미지 분석 검사 승인 · 1회 호출</button>
      </div>
      <div id="llm-delete-confirm" hidden><p>이 연결을 삭제하시겠습니까? 실행 연결을 삭제하면 실행할 연결을 다시 선택해야 합니다.</p><button type="button" id="llm-delete-yes">삭제하기</button> <button type="button" id="llm-delete-no">취소</button></div>
      <p class="llm-hint" id="llm-catalog-date"></p>
      <p class="llm-hint">목록은 이미지 분석·구조화 출력을 지원하는 공식 모델 기준입니다. 계정의 모델 사용 권한은 연결 검사로 확인해 주세요.</p>
      <p id="llm-message" role="status" aria-live="polite"></p>`;
    this.el = (id) => root.querySelector("#" + id);
    this.el("llm-profile").onchange = () => {
      this.selected = this.el("llm-profile").value || null;
      this.fill();
    };
    this.el("llm-new").onclick = () => {
      this.selected = null;
      this.fill();
      this.el("llm-name").focus();
    };
    this.el("llm-provider").onchange = () => {
      this.models();
      this.el("api-key").value = "";
      this.el("llm-clear-key").checked = false;
      this.dirty = true;
      this.buttons();
    };
    this.el("model").onchange = () => {
      this.efforts();
      this.dirty = true;
      this.buttons();
    };
    for (const id of [
      "llm-executable",
      "llm-name",
      "llm-effort",
      "api-key",
      "endpoint",
      "llm-custom-model",
      "llm-clear-key",
    ])
      this.el(id).addEventListener("input", () => {
        this.dirty = true;
        this.buttons();
      });
    this.el("save-settings").onclick = () =>
      this.run(async () => {
        const provider = this.provider();
        this.snapshot = await change("save", {
          id: this.selected,
          name: this.el("llm-name").value,
          provider: provider.id,
          model: provider.models.length
            ? this.el("model").value
            : this.el("llm-custom-model").value,
          effort: this.el("llm-effort").value,
          endpoint: this.el("endpoint").value,
          executable:
            provider.protocol === "codex"
              ? this.el("llm-executable").value
              : undefined,
          apiKey:
            provider.requiresApiKey === false
              ? undefined
              : this.el("api-key").value,
          clearKey:
            provider.requiresApiKey === false
              ? false
              : this.el("llm-clear-key").checked,
          expectedRevision: this.snapshot.revision,
        });
        if (!this.selected) this.selected = this.snapshot.profiles.at(-1).id;
        this.fill();
        this.message(
          this.selected === this.snapshot.activeId
            ? "현재 실행 연결을 저장했습니다. 모델·추론 강도·키를 바꾸었다면 연결 검사와 새 작업 승인이 필요합니다."
            : "연결을 저장했습니다. 실행할 연결은 ‘실행에 사용’으로 선택해 주세요.",
        );
      });
    this.el("llm-use").onclick = () =>
      this.run(async () => {
        this.snapshot = await change("select", {
          id: this.selected,
          expectedRevision: this.snapshot.revision,
        });
        this.message(
          "실행 연결을 선택했습니다. 연결 검사 후 새 작업 계획을 승인해 주세요.",
        );
      });
    this.el("llm-delete").onclick = () => {
      this.el("llm-delete-confirm").hidden = false;
    };
    this.el("llm-delete-no").onclick = () => {
      this.el("llm-delete-confirm").hidden = true;
    };
    this.el("llm-delete-yes").onclick = () =>
      this.run(async () => {
        this.snapshot = await change("delete", {
          id: this.selected,
          expectedRevision: this.snapshot.revision,
        });
        this.selected = this.snapshot.activeId;
        this.fill();
        this.message("연결을 삭제했습니다.");
      });
    this.el("llm-codex-inspect").onclick = () =>
      this.run(async () => {
        if (!inspect)
          throw Error("호스트에서 Codex 설치 확인 기능을 제공하지 않습니다.");
        const status = await inspect(
          this.el("llm-executable").value || "codex",
        );
        this.message(
          `${status.message}${status.version ? " · " + status.version : ""}`,
        );
      });
    this.el("check-connection").onclick = () =>
      this.run(async () => {
        this.snapshot = await check();
        this.message(
          "이미지·구조화 응답 연결 검사를 통과했습니다. 학습 성능 검증은 실험에서 진행합니다.",
        );
      });
    for (const element of root.querySelectorAll("input, select, button"))
      element.disabled = true;
  }
  message(text) {
    this.el("llm-message").textContent = text;
  }
  options(element, entries, selected) {
    const signature = JSON.stringify(entries);
    if (element.dataset.options !== signature) {
      element.replaceChildren(
        ...entries.map(([value, label]) => {
          const option = document.createElement("option");
          option.value = value;
          option.textContent = label;
          return option;
        }),
      );
      element.dataset.options = signature;
    }
    const value = entries.some(([value]) => value === selected)
      ? selected
      : entries[0]?.[0];
    if (element.value !== value) element.value = value ?? "";
  }
  provider() {
    return this.snapshot.catalog.providers.find(
      (p) => p.id === this.el("llm-provider").value,
    );
  }
  models(model, effort) {
    const provider = this.provider(),
      custom = !provider.models.length;
    this.el("llm-codex-options").hidden = provider.protocol !== "codex";
    this.el("llm-api-key-label").hidden = provider.requiresApiKey === false;
    this.el("llm-clear-key-label").hidden = provider.requiresApiKey === false;
    this.keyHint();
    this.el("llm-model-label").hidden = custom;
    this.el("llm-custom-endpoint").hidden = !custom;
    this.el("llm-custom-model-label").hidden = !custom;
    this.options(
      this.el("model"),
      provider.models.map((m) => [m.id, m.label]),
      model,
    );
    this.efforts(effort);
  }
  efforts(effort = "default") {
    const model = this.provider().models.find(
      (m) => m.id === this.el("model").value,
    );
    const labels = {
      none: "사용 안 함",
      low: "낮음",
      medium: "보통",
      high: "높음",
      xhigh: "매우 높음",
      max: "최대",
    };
    this.options(
      this.el("llm-effort"),
      [
        ["default", "모델 기본값"],
        ...(model?.efforts ?? []).map((e) => [e, `${labels[e]} · ${e}`]),
      ],
      effort,
    );
  }
  fill() {
    const profile = this.snapshot.profiles.find((p) => p.id === this.selected);
    this.options(
      this.el("llm-provider"),
      this.snapshot.catalog.providers.map((p) => [p.id, p.label]),
      profile?.provider,
    );
    this.el("llm-name").value = profile?.name ?? "";
    this.el("api-key").value = "";
    this.el("llm-clear-key").checked = false;
    this.el("llm-executable").value =
      profile?.executable === "codex" ? "" : (profile?.executable ?? "");
    this.el("endpoint").value = profile?.endpoint ?? "";
    this.el("llm-custom-model").value = profile?.model ?? "";
    this.models(profile?.model, profile?.effort);
    this.dirty = false;
    this.el("llm-delete-confirm").hidden = true;
    this.update(this.snapshot, { disabled: this.disabled });
  }
  update(snapshot, { disabled = false } = {}) {
    if (!snapshot.catalog) return;
    const initial = !this.snapshot;
    this.snapshot = snapshot;
    this.disabled = disabled;
    if (initial) {
      this.selected = snapshot.activeId;
      this.fill();
      return;
    }
    this.options(
      this.el("llm-profile"),
      [
        ["", "새 연결"],
        ...snapshot.profiles.map((p) => [
          p.id,
          `${p.id === snapshot.activeId ? "실행 중 · " : ""}${p.name} · ${p.model}`,
        ]),
      ],
      this.selected ?? "",
    );
    this.el("llm-active").textContent = snapshot.activeId
      ? `실행 연결: ${snapshot.name} · ${snapshot.model} · effort ${snapshot.effort ?? "default"}`
      : "실행 연결을 선택해 주세요.";
    this.el("llm-catalog-date").textContent =
      `공식 문서 목록 확인: ${snapshot.catalog.date}`;
    this.keyHint();
    this.el("check-connection").textContent =
      snapshot.requiresApiKey === false
        ? "실행 Codex의 이미지 분석 검사 승인 · 1회 실행"
        : "실행 연결의 이미지 분석 검사 승인 · 1회 호출";
    this.buttons();
  }
  keyHint() {
    const profile = this.snapshot.profiles.find((p) => p.id === this.selected);
    this.el("key-status").textContent =
      this.provider()?.requiresApiKey === false
        ? "API 키 없이 Codex의 ChatGPT 로그인을 사용합니다. 설치·로그인 확인은 모델을 호출하지 않습니다."
        : {
            session:
              "키는 이번 실행 동안만 보관됩니다. 운영체제 암호화 저장소가 준비되지 않았습니다.",
            encrypted: "키는 운영체제 암호화로 보호해 저장합니다.",
            environment: "이 공급자의 환경 변수 API 키를 사용합니다.",
            none: "API 키를 입력해 주세요.",
          }[
            (profile?.provider === this.provider()?.id
              ? profile.keyPersistence
              : null) ?? "none"
          ];
  }
  buttons() {
    const locked = this.pending || this.disabled,
      saved = !!this.selected;
    for (const element of this.root.querySelectorAll("input, select, button"))
      element.disabled = locked;
    this.el("llm-use").disabled =
      locked ||
      !saved ||
      this.dirty ||
      this.selected === this.snapshot.activeId;
    this.el("llm-delete").disabled = locked || !saved;
    this.el("check-connection").disabled =
      locked ||
      this.dirty ||
      !this.snapshot.activeId ||
      (!this.snapshot.keyAvailable && this.snapshot.requiresApiKey !== false);
  }
  async run(operation) {
    if (this.pending || this.disabled) return;
    this.pending = true;
    this.buttons();
    this.message("처리 중입니다…");
    try {
      await operation();
    } catch (error) {
      this.message(error.message);
    } finally {
      this.pending = false;
      this.update(this.snapshot, { disabled: this.disabled });
    }
  }
};
