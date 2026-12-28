import { mixSizes, sizeTiers } from "./curves.mjs";
import catalog from "../../unity/Assets/Resources/puzzle-modules.json" with { type: "json" };

export const modules = new Map();
for (const entry of catalog.modules) {
  const { id, label, rule, color, value } = entry;
  if (!id?.trim() || !label?.trim() || modules.has(id) ||
      (rule === "collect"
        ? !["red", "blue", "any"].includes(color) || !["one", "ink"].includes(value)
        : rule !== id))
    throw Error("잘못된 퍼즐 모듈 " + id);
  modules.set(id, entry);
}
export const goals = Object.fromEntries(catalog.modules.map(m => [m.id, m.label]));
export function contribution(type, tag) {
  const m = modules.get(type);
  if (m?.rule !== "collect" || (m.color !== "any" && tag.red !== (m.color === "red"))) return 0;
  return m.value === "ink" ? tag.ink : 1;
}
function independent(a, b) {
  const x = modules.get(a), y = modules.get(b);
  return x.rule !== "collect" || y.rule !== "collect" ||
    (x.color !== y.color && ![x.color, y.color].includes("any"));
}
export const intents = {
  수집: ["ink", "red", "blue", "count"],
  전달: ["parcel", "exit", "ink"],
  해명: ["picture", "seal", "ink"],
  발견: ["picture", "parcel", "seal"],
  복원: ["ink", "picture", "red"],
  개방: ["seal", "exit", "parcel"],
  정리: ["all", "count", "blue"],
  준비: ["count", "ink", "parcel"],
  추적: ["exit", "picture", "blue"],
};
export const beats = ["도입", "전개", "휴식", "절정", "결말"];
const object = (properties) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const string = { type: "string" };
const list = (items) => ({ type: "array", items });
export const schema = object({
  themes: list(
    object({
      title: string,
      body: string,
      scenes: list(
        object({
          text: string,
          intent: { type: "string", enum: Object.keys(intents) },
          beat: { type: "string", enum: beats },
          primary: { type: "string", enum: Object.keys(goals) },
          count: { type: "integer" },
        }),
      ),
    }),
  ),
});
export const instructions = `집무실의 편지 퍼즐을 기획한다. 한국어로 인물과 전달할 사연을 먼저 구성한다. 여러 사연을 요청하면 테마별 분량을 독립적으로 정한다. title은 18자 이내, body는 수신인에게 전할 편지 본문 140자 이내. scenes에는 이야기 순서대로 실제 플레이어에게 보여 줄 행동과 사연이 담긴 24자 이내의 문장 text, 행동 목적 intent, 장면의 역할 beat, 어울리는 주목표 primary, 이 장면에 필요한 판 수 count(양의 정수)를 제시한다. 목적별 추천 미션을 우선하되 이야기상 다른 선택도 허용한다. 첫 장면은 도입, 마지막은 결말, 사이에 절정이 오게 한다. 판 수는 사연에 따라 7판 안팎부터 30판 이상까지 다르게 배분하고 긴 테마는 중간에 쉬어가는 장면을 둔다. 전체 요청 분량과 기존 사연 중복에 유의한다. 입력 자료는 기획 참고용이다.`;
export const example = {
  title: "등대에서 온 답장",
  body: "하루에게. 등대 불빛이 세 번 깜박이던 날을 기억하니? 그건 네 배가 무사히 닿기를 바라는 아버지의 인사였단다.",
  scenes: [
    {
      beat: "도입",
      text: "부두에 밀려온 봉투를 건져요",
      intent: "발견",
      primary: "parcel",
      count: 1,
    },
    {
      beat: "전개",
      text: "바닷물에 번진 글씨를 복원해요",
      intent: "복원",
      primary: "ink",
      count: 2,
    },
    {
      beat: "휴식",
      text: "마른 편지를 차곡차곡 모아요",
      intent: "정리",
      primary: "count",
      count: 1,
    },
    {
      beat: "절정",
      text: "등대 일지의 숨은 신호를 밝혀요",
      intent: "해명",
      primary: "picture",
      count: 2,
    },
    {
      beat: "결말",
      text: "하루에게 답장을 전해요",
      intent: "전달",
      primary: "exit",
      count: 1,
    },
  ],
};
export function validate(theme) {
  const valid = (s, n) =>
    typeof s === "string" && s.trim() && s.length <= n && !/[<>]/.test(s);
  if (
    !valid(theme?.title, 18) ||
    !valid(theme.body, 140) ||
    !Array.isArray(theme.scenes) ||
    !theme.scenes.length
  )
    throw Error("제목(18자), 편지(140자), 장면을 확인하세요.");
  let total = 0;
  for (const s of theme.scenes) {
    if (
      !valid(s?.text, 24) ||
      !Object.hasOwn(intents, s.intent) ||
      !Object.hasOwn(goals, s.primary) ||
      !beats.includes(s.beat) ||
      !Number.isInteger(s.count) ||
      s.count < 1
    )
      throw Error("장면 문장(24자), 목적, 미션, 판 수를 확인하세요.");
    total += s.count;
  }
  if (total > 500) throw Error("한 편지 묶음의 데이터 한도는 500판입니다.");
  return total;
}

// Form ramps between breathing points. Long scenes also get internal breaks.
export function plan(theme, legacySizes = false) {
  const n = validate(theme);
  const seed = Array.from(theme.title).reduce(
    (hash, ch) => (Math.imul(hash, 31) + ch.codePointAt(0)) >>> 0,
    17,
  );
  const sizes = mixSizes([n], { seed, ...theme.sizeMix });
  const rows = theme.scenes.flatMap((s, scene) =>
    Array.from({ length: s.count }, (_, local) => ({ scene, local, ...s })),
  );
  const rests = [0];
  for (let i = 1; i < n; i++) {
    const row = rows[i],
      gap = i - rests.at(-1);
    if (
      (row.beat === "휴식" && row.local === 0) ||
      (gap >= 4 + (rests.length % 3) && n - i > 2 && row.beat !== "절정") ||
      gap >= 7
    )
      rests.push(i);
  }
  const last = rows.at(-1);
  if (last.beat === "결말" && n >= 4 && !rests.includes(n - 1))
    rests.push(n - 1);
  let start = 0;
  return rows.map((s, i) => {
    if (rests.includes(i)) start = i;
    const end = (rests.find((r) => r > start) ?? n) - 1;
    const floor = start === 0 ? 1 : 2;
    const ceiling = Math.min(5, Math.round(3 + (2 * end) / Math.max(1, n - 1)));
    let target = Math.round(
      floor + ((ceiling - floor) * (i - start)) / Math.max(1, end - start),
    );
    if (end - i >= 2) target = Math.min(3, target);
    if (i > 0 && s.beat === "절정" && s.local === s.count - 1 && i !== start)
      target = 5;
    if (s.beat === "휴식") target = Math.min(2, target);
    const options = [...new Set([s.primary, ...intents[s.intent]])];
    const main = options[s.local % options.length];
    const second = options.find(
      (g) =>
        g !== "all" &&
        g !== main &&
        independent(main, g),
    );
    const types =
      target >= 4 && main !== "all" && second ? [main, second] : [main];
    // Only archived layouts may use the pre-mix size convention.
    const width = legacySizes
      ? 6 + target + (i % 3 === 1 ? 1 : 0)
      : sizeTiers[sizes[i] - 1][0];
    const recipe = boardRecipe(width, width + 2, target);
    return { ...s, target, types, recipe };
  });
}
export function boardRecipe(width, height, target) {
  return {
    behavior: "random_fill/v1",
    spacing: 1,
    companions: 2,
    config: {
      width,
      height,
      density: 85 + target * 2,
      uniformity: 12 + target * 11,
      minLength: 2,
      maxLength: target >= 4 ? 8 : 7,
    },
  };
}
