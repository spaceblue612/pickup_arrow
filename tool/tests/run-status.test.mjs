import { test } from "node:test";
import assert from "node:assert/strict";
import { runNotice } from "../lab/domain/run-status.mjs";
const base = {
  status: "ended",
  used: { rounds: 2 },
  plan: { limits: { rounds: 20 } },
};
test("후보 소진 종료와 충분함 종료를 구분하고 평가 수·다음 행동을 표시한다", () => {
  const exhausted = runNotice({ ...base, endReason: "adjustments_exhausted" });
  assert.match(exhausted.title, /종료.*다음 후보 없음/);
  assert.match(exhausted.detail, /평가 2개/);
  assert.match(exhausted.detail, /충분한 결과라고 자동 판단한 것은 아닙니다/);
  assert.match(exhausted.action, /같은 실험.*새 계획/);
  assert.match(
    runNotice({ ...base, endReason: "user_satisfied" }).title,
    /충분함/,
  );
});
test("이전 종료 기록에 이유가 없으면 한도와 알 수 없는 종료를 구분한다", () => {
  assert.match(runNotice({ ...base, used: { rounds: 20 } }).title, /평가 한도/);
  assert.match(runNotice(base).detail, /저장된 종료 사유가 없습니다/);
});
test("실행 중·승인 대기·평가 대기·일시 중단·오류 중단을 구분한다", () => {
  assert.match(runNotice({ ...base, status: "running" }).title, /준비 중/);
  assert.match(
    runNotice({ ...base, status: "awaiting_approval" }).title,
    /시작 승인 대기/,
  );
  assert.match(
    runNotice({ ...base, status: "awaiting_human" }).title,
    /사람 평가 대기/,
  );
  assert.match(runNotice({ ...base, status: "paused" }).title, /일시 중단/);
  const failed = runNotice({ ...base, status: "failed", error: "연결 실패" });
  assert.equal(failed.detail, "연결 실패");
  assert.match(failed.title, /오류로 중단/);
});
