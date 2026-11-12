# LLM 연결 관리

2026-11-02 구현. GPT·Claude의 공식 모델과 지원 추론 강도를 선택하고, 이름을 붙인 여러 연결 중 실행할 연결을 별도로 선택합니다. [실제 화면](connection-settings.png)은 모의 API로 검사한 화면입니다.

## 사용

1. 실험실의 **LLM 연결 설정 → 새 연결**을 엽니다.
2. 이름·공급자·모델·추론 강도를 선택하고 API 공급자라면 API 키도 입력한 뒤 **연결 저장**을 누릅니다. GPT·Claude 주소는 자동 설정됩니다.
3. **실행에 사용**을 누릅니다. 저장과 실행 연결 선택은 별도이며 API를 호출하지 않습니다.
4. **실행 연결의 이미지 분석 검사 승인 · 1회 호출**을 누르면 해당 연결로 실제 이미지와 JSON Schema 응답을 검사합니다. 유료 API 호출이 발생할 수 있습니다.
5. 실험의 작업 방향을 확인하고 시작을 승인합니다. 연결 검사를 통과했다는 사실과 실험 성능 검증은 구분합니다.

다른 저장 연결을 편집해도 실행 연결과 기존 승인은 유지합니다. 실행 연결의 공급자·모델·강도·키를 바꾸거나 실행 연결을 삭제하면 진행 중인 실험을 중단합니다. 변경된 연결로 실행하려면 새 작업 계획을 승인해야 합니다. 실행 연결 삭제 시 다른 연결로 자동 전환하지 않습니다. 이름만 바꿀 때는 기존 검증과 실행을 유지합니다.

키는 공급자와 연결별로 분리합니다. 운영체제 암호화 저장소가 준비된 환경에서는 암호화해 저장하고, 그렇지 않으면 이번 앱 실행 동안만 보관합니다. 화면과 공개 설정에는 키를 반환하지 않습니다. 새 공급자로 바꾸면 기존 키를 재사용하지 않습니다. 명시적으로 입력한 키가 없을 때 공식 GPT 연결은 `OPENAI_API_KEY`, 공식 Claude 연결은 `ANTHROPIC_API_KEY`를 사용할 수 있습니다. 키 제거는 저장한 키를 제거하며 환경 변수까지 지우지는 않습니다.

기존 `connection.json`은 원본을 유지하고 `connections.json`으로 한 번 이관합니다. 공식 목록 밖의 모델·주소는 **호환 API · 직접 설정** 연결로 보존하고 새 연결 검사를 요구합니다. 기존 검증은 새 API 계약의 검증으로 간주하지 않습니다.

## 설치된 Codex 사용

1. **새 연결 → 공급자 ‘Codex · PC 설치 / ChatGPT 로그인’**을 선택합니다. API 주소와 API 키 입력은 숨깁니다.
2. **설치·로그인 확인 · 모델 호출 없음**으로 CLI와 ChatGPT 로그인을 확인합니다. 이 버튼은 `--version`, `exec --help`, `login status`만 실행합니다. 로그인되지 않았다면 터미널에서 `codex login`을 진행합니다.
3. 이름·모델·추론 강도를 선택해 **연결 저장 → 실행에 사용**을 누릅니다.
4. **실행 Codex의 이미지 분석 검사 승인 · 1회 실행**을 누릅니다. Codex 계정 사용량으로 한 번 분석하며 성공한 연결만 실험 시작 승인을 할 수 있습니다.
5. 작업 계획을 새로 준비하고 시작을 승인합니다. 기존 API 연결도 저장 목록에 그대로 남아 나중에 선택할 수 있습니다.

[Codex 연결 화면](codex-settings.png). 이 모드는 **PC에서 Codex CLI를 실행하는 방식**입니다. 모델은 서버에서 동작하며 인터넷과 Codex 계정의 사용 가능량이 필요합니다. 오프라인 모델 실행 모드는 아닙니다. [비대화형 실행·저장 로그인 재사용](https://learn.chatgpt.com/docs/non-interactive-mode)을 사용합니다. ChatGPT 구독의 Codex 사용량/사용 권한에 따르며 별도 API 크레딧을 사용하지 않습니다.

명령은 쉘을 거치지 않고 실행 파일과 인수 배열로 전달합니다. PATH, 사용자 `.local/bin`, Codex 표준 설치 위치에서 자동으로 찾고, 필요한 경우 화면에서 절대 경로를 지정할 수 있습니다. 확인된 현재 PC 환경은 Linux의 Codex CLI 0.166.0입니다. CLI 버전 숫자를 고정하지 않고 이미지·스키마·독립 실행 옵션 지원 여부를 확인합니다. 모델 목록은 [Codex 공식 모델 문서](https://learn.chatgpt.com/docs/models)를 기준으로 합니다.

호출마다 임시 작업 폴더와 `--ephemeral` 독립 세션, PNG 이미지, `--output-schema`를 사용합니다. 사용자 설정은 로드하지 않고 분석 전용 지침·읽기 전용 샌드박스·셸 도구/검색/플러그인/다중 에이전트 비활성화를 적용합니다. `forced_login_method="chatgpt"`를 지정하고 API 키·API 주소 환경 변수를 제거하므로 API 인증으로 자동 전환하지 않습니다. 이 설정의 근거는 [Codex 설정 문서](https://learn.chatgpt.com/docs/config-file/config-reference)입니다. API 키로만 로그인된 CLI는 이 모드에서 거부합니다.

취소·시간 제한 시 자식 프로세스 종료를 기다리고 임시 자료를 정리합니다. 기본 호출 시간 제한은 5분이며 실험의 승인된 전체 시간·호출 수 한도도 유지합니다. CLI 실패 원문은 화면에 노출하지 않습니다. 감사 기록에는 CLI 버전·세션 ID·요청 모델·사용량을 저장합니다. `actualModel`은 CLI가 실제 해석된 모델을 반환하지 않아 요청 모델 값이며 `modelSource=requested`로 구분합니다. 모델 별칭의 서버 버전까지 검증했다는 의미가 아닙니다.

호스트에서 별도로 가져다 쓸 때는 `CodexClient.status(executable)`로 모델 호출 없이 확인하고, `StructuredClient`에 `provider=codex-cli` 연결을 전달하면 공통 호출이 CLI로 분기합니다. 설치·로그인 확인 결과는 API 연결 설정이나 실험 승인을 바꾸지 않습니다.

## 재사용 모듈

소스는 [`tool/integrations/llm/`](../../integrations/llm/)에 모았습니다. 외부 npm 의존성이 없고 Electron·Godot·실험실·게임·공용 코어를 가져오지 않습니다. 다른 Node 앱에서는 이 디렉터리를 패키지로 참조하고, 브라우저에서는 UI 스크립트와 CSS를 제공하면 됩니다. 이 저장소에서는 상대 경로로 직접 참조하며 npm 워크스페이스 의존성을 추가하지 않았습니다.

| 파일 | 책임 |
|---|---|
| `catalog.mjs` | 공식 주소·모델·지원 강도·출처와 설정 검증 |
| `profiles.mjs` | 다중 연결·실행 선택·키 격리·암호화 주입·원자 저장·단일 연결 이관 |
| `codex.mjs` | Codex 설치·로그인 확인, 독립 실행·이미지/스키마 전달·프로세스 취소 |
| `client.mjs` | 공통 이미지/JSON 호출, Responses·Messages 요청/응답 변환, 취소·시간/크기 한도·감사 정보 |
| `ui/connection-panel.js`, `ui/connection-panel.css` | 호스트 API에 의존하지 않는 브라우저 연결 관리 화면 |
| 실험실 `llm/config.mjs`, `llm/adapter.mjs` | Electron 암호화 주입, 실험 프롬프트·출력 검증을 담당하는 연결부 |

Node 사용 예:

```js
import { ConnectionProfiles } from "./llm/profiles.mjs";
import { StructuredClient } from "./llm/client.mjs";

const profiles = await new ConnectionProfiles({
  file: "/app-data/connections.json",
  // 선택: 호스트의 동기식 canPersist(), encrypt(string)->Buffer, decrypt(Buffer)->string
  secrets: secretCodec,
}).init();
await profiles.change("save", {
  name: "판 분석", provider: "anthropic", model: "claude-sonnet-5-5",
  effort: "high", apiKey,
});
const id = profiles.snapshot().profiles.at(-1).id;
await profiles.change("select", { id }, {
  beforeRuntimeChange: async () => stopCurrentWork(),
});
const client = new StructuredClient({ key: (snapshot) => profiles.key(snapshot) });
// 호스트가 호출 승인을 받은 뒤에만 실행합니다.
const result = await client.execute({
  connection: profiles.snapshot(), instructions, input, schema,
  schemaName: "analysis", image: pngBuffer, signal,
});
// 호스트의 도메인 검증으로 result.output을 검사합니다.
```

브라우저는 `connection-panel.js`를 일반 `<script>`로 로드한 뒤 다음처럼 연결합니다. `change()`와 `check()`는 API 키가 없는 공개 snapshot을 반환해야 합니다. 이 파일은 브라우저 전용이며 Node 실행용 진입점이 아닙니다.

```js
const panel = new LlmConnectionPanel(rootElement, {
  change: (action, input) => hostConnectionChange(action, input),
  check: () => hostApprovedSingleCallCheck(),
});
panel.update(publicSnapshot, { disabled: hostBusy });
```

Grok·Gemini는 이번에 연결 옵션으로 제공하지 않습니다. 추가할 때 `providers`에 공식 주소·모델·강도를 등록하고, API 형식이 다르면 `protocols`에 `request(args)`, `headers(key)`, `parse(response)`를 구현해 주입합니다. `ConnectionProfiles`와 `StructuredClient`에 같은 공급자 목록을 전달하면 UI도 snapshot의 목록을 사용합니다. 실험실 프롬프트나 승인 코드는 수정할 필요가 없습니다. 실제 확장 주입 경로는 모의 새 공급자 테스트로 확인합니다.

승인·비용 예산·도메인 검증·재시도·작업 중단은 호스트 책임입니다. `beforeRuntimeChange`는 유효성 검사 후, 디스크 반영 전에 호출됩니다. 훅 실패 시 설정을 바꾸지 않습니다. 설정 파일의 동시 변경은 프로세스 안에서 직렬화하고 `expectedRevision`으로 오래된 화면 변경을 거부합니다. 파일 하나는 단일 호스트 프로세스가 소유해야 합니다. 실험실은 단일 인스턴스를 유지합니다. 연결 검사 중 설정 변경을 차단하며, 비동기 호출에는 캡처한 연결의 키를 사용합니다.

## 모델 목록의 근거

목록은 **2026-11-02에 공식 문서로 확인한 주요 이미지·구조화 출력 모델의 동봉 목록**입니다. 화면을 열 때 자동으로 채우며, 문서나 모델 목록 API를 백그라운드 호출하지 않습니다. 공급자 계정 권한·사용 한도는 별도로 연결 검사로 확인합니다. 새 모델 추가 시 해당 모델 문서에서 이미지·구조화 출력·지원 강도를 확인하고 `catalog.mjs`의 모델·출처·확인일을 함께 갱신합니다. `default`는 강도 매개변수를 생략하여 공급자의 기본값을 사용합니다.

- GPT 모델과 지원 강도: [Sol](https://developers.openai.com/api/docs/models/gpt-6.1-sol), [Astra](https://developers.openai.com/api/docs/models/gpt-6-astra), [Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra), [Luna](https://developers.openai.com/api/docs/models/gpt-6-luna), [5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini).
- GPT 호출 계약: [Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create), [이미지](https://developers.openai.com/api/docs/guides/images-vision), [구조화 출력](https://developers.openai.com/api/docs/guides/structured-outputs).
- Claude 모델: [공식 모델 목록](https://platform.claude.com/docs/en/models/overview). 지원 강도와 호출 방식: [Effort](https://platform.claude.com/docs/en/build-with-claude/effort), [구조화 출력](https://platform.claude.com/docs/en/build-with-claude/structured-outputs), [Messages API](https://platform.claude.com/docs/en/api/messages/create). 현재 문서의 `anthropic-version: 2026-10-21`과 Bearer 인증을 사용합니다.

## 검사

저장소 루트에서:

```bash
npm run build
node --test tool/tests/codex-connection.test.mjs tool/tests/llm-connections.test.mjs tool/tests/learning-adapter.test.mjs tool/tests/learning-store.test.mjs tool/tests/learning-service.test.mjs
./tool/node_modules/.bin/electron tool/tests/llm-connections-smoke.mjs
./tool/node_modules/.bin/electron tool/lab/main.mjs --smoke-test
```

단위 검사는 공급자별 요청·응답·강도·키 격리·이관·재시작·오래된 변경 거부·새 공급자 확장을 검사합니다. 연결 화면 검사는 실제 Electron에서 생성·저장·실행 선택·1회 검사·메모리 키·삭제·재시작을 확인하고 위 화면을 갱신합니다. 실험실 검사는 실제 Godot/PNG와 고정 LLM 응답으로 기존 승인·학습·검증 흐름을 확인합니다. 별도 API 키를 이용하는 OpenAI·Claude HTTP API는 실제로 호출하지 않았습니다. Codex는 이 PC의 ChatGPT 로그인으로 실제 PNG 검사 판과 네 항목 구조화 점수를 한 번 분석해 통과했습니다. 이 검사는 학습 성능 평가가 아닙니다. 실제 Codex 호출을 다시 검사할 때만 루트에서 `./tool/node_modules/.bin/electron tool/tests/codex-live-smoke.mjs`를 실행하며 Codex 사용량을 소모합니다. 일반 단위/화면 검사는 실제 모델을 호출하지 않습니다.

## 요청 실패 안내

HTTP 429는 공급자 응답의 알려진 오류 코드를 해석해 API 잔액 부족·프로젝트/조직 지출 한도·조직 사용 한도·호출 속도 제한을 구분합니다. 코드가 불명확하면 원인을 확정하지 않고 Billing·Limits 확인을 안내합니다. 공급자 오류 원문과 키는 화면에 표시하지 않습니다. 인증·잔액·지출·사용 한도처럼 재시도로 해결되지 않는 오류는 실험에서도 자동 재시도하지 않습니다. 근거: [OpenAI 오류 코드](https://developers.openai.com/api/docs/guides/error-codes#api-errors).

ChatGPT Plus 구독과 이 모듈의 API 호출 요금은 별도입니다. API는 API 조직의 잔액·한도를 사용합니다. [구독자의 API 크레딧 공식 안내](https://developers.openai.com/api/docs/guides/chatgpt-api-credits)상 Plus는 API 크레딧 구독 혜택 대상이 아닙니다.

Codex에서 탐색 조건 선택 → 실제 Godot 스테이지 생성 → 이미지 분석을 함께 확인하려면 `./tool/node_modules/.bin/electron tool/tests/codex-live-smoke.mjs --exploration`을 명시적으로 실행합니다. 임시 자료로 진행하며 Codex 모델 호출 두 번을 사용합니다. 일반 검사는 이 실제 호출을 실행하지 않습니다.
