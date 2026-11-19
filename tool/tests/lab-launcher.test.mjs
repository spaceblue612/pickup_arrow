import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { labArguments, launchLab } from "../src/lab-launcher.mjs";

test("실험실에 현재 Electron 실행에 필요한 플랫폼 옵션을 전달한다", () => {
  const values = new Map([["no-sandbox", ""], ["ozone-platform", "x11"]]);
  const args = labArguments({ hasSwitch: key => values.has(key), getSwitchValue: key => values.get(key) });
  assert.deepEqual(args.slice(0, -1), ["--no-sandbox", "--ozone-platform=x11"]);
  assert.ok(args.at(-1).endsWith("/tool/lab/main.mjs"));
});
function child() {
  return Object.assign(new EventEmitter(), { stderr: Object.assign(new EventEmitter(), { destroy() {} }), unref() {} });
}
test("프로세스 생성만으로 성공 처리하지 않고 창 준비를 기다린다", async () => {
  const proc = child(); let ready = false;
  const pending = launchLab("electron", [], () => proc).then(() => { ready = true; });
  await Promise.resolve(); assert.equal(ready, false);
  proc.emit("message", { type: "lab:ready" });
  await pending; assert.equal(ready, true);
});
test("조기 종료 원인을 사용자에게 전달한다", async () => {
  const proc = child();
  const pending = launchLab("electron", [], () => proc);
  proc.stderr.emit("data", Buffer.from("sandbox startup failed"));
  proc.emit("exit", 1, null);
  await assert.rejects(pending, /sandbox startup failed/);
});
