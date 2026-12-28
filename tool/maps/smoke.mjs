import { app, BrowserWindow } from "electron";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { start } from "./server.mjs";

async function test() {
  const temp = await mkdtemp(path.join(tmpdir(), "arrow-maps-"));
  console.log(temp);
  await app.whenReady();
  const server = await start({ port: 0, folder: temp });
  const win = new BrowserWindow({
    width: 1440,
    height: 936,
    show: false,
    webPreferences: { backgroundThrottling: false, sandbox: true },
  });
  win.webContents.on("console-message", (_, d) => {
    if (d.level === "error") console.error(d.message);
  });
  await win.loadURL("http://127.0.0.1:" + server.address().port);
  async function screenshot(name) {
    await new Promise((r) => setTimeout(r, 350));
    const png = await win.webContents.capturePage();
    await writeFile(
      path.join(temp, name + ".png"),
      png.resize({ width: 1060 }).toPNG(),
    );
  }
  const run = (fn) =>
    win.webContents.executeJavaScript("(" + fn.toString() + ")()");
  await run(async () => {
    window.q = (s) => document.querySelector(s);
    window.waitFor = async (fn) => {
      for (let n = 0; n < 150; n++) {
        if (fn()) return;
        await new Promise((r) => setTimeout(r, 100));
      }
      throw Error("timeout " + fn + " " + document.body.innerText.slice(-600));
    };
    window.press = (name) =>
      [...document.querySelectorAll(".panel:last-child button")]
        .find((b) => b.textContent === name)
        .click();
    await waitFor(() => document.querySelectorAll(".tile").length >= 34);
  });
  await screenshot("gallery");
  await run(async () => {
    q("#number").value = 18;
    q("#jump").requestSubmit();
    await waitFor(() => q(".panel")?.innerText.includes("하트 3"));
    q("#prevCompare").click();
    await waitFor(() => q(".panel")?.innerText.includes("하트 3"));
    const l = q(".panel select").value;
    q("#number").value = 29;
    q("#jump").requestSubmit();
    await waitFor(() => q(".panel:last-child")?.innerText.includes("하트 3"));
    if (
      q(".panel select").value !== l ||
      q(".panel:last-child select").value !== "28"
    )
      throw Error("navigation");
  });
  await screenshot("compare");
  await run(async () => {
    q("#number").value = 1;
    q("#jump").requestSubmit();
    await waitFor(() => q(".panel:last-child")?.innerText.includes("하트 3"));
    q(".panel:last-child [data-arrow=A]").dispatchEvent(
      new MouseEvent("click", { bubbles: true }),
    );
    await waitFor(() => q(".panel:last-child").innerText.includes("제거 1개"));
    if (!q(".panel").innerText.includes("제거 0개")) throw Error("pin");
    press("한 수 취소");
    await waitFor(() => q(".panel:last-child").innerText.includes("제거 0개"));
    press("조건 편집");
    q("#primary").value = "blueInk";
    q("#primary").dispatchEvent(new Event("change"));
    if (q("#primary").value !== "blueInk" || q("#amount").disabled)
      throw Error("파랑 잉크 설정 누락");
    q("#primary").value = "count";
    q("#primary").dispatchEvent(new Event("change"));
    q("#amount").value = 3;
    q("#apply").click();
    await waitFor(() => !q("#editor").open);
    q("#same").click();
    await waitFor(
      () =>
        q(".panel").innerText.includes("전체 제거") &&
        q(".panel:last-child").innerText.includes("수집 0/3"),
    );
    press("검증");
    await waitFor(() => q(".result")?.innerText.includes("48회"));
    press("사본 저장");
    q("#saveForm").requestSubmit();
    await waitFor(() => !q("#saver").open);
    press("조건 편집");
    q("#width").value = 8;
    q("#height").value = 10;
    q("#generate").click();
    await waitFor(() => !q("#editor").open);
    if (!q(".panel:last-child").innerText.includes("8×10"))
      throw Error("generation");
    q("#all").click();
    q("#source").value = "내 사본";
    q("#source").dispatchEvent(new Event("input"));
    if (!q(".tile")?.innerText.includes("수집 3")) throw Error("saved copy");
  });
  await win.loadURL("about:blank");
  await win.loadURL("http://127.0.0.1:" + server.address().port + "/#17/29");
  await run(async () => {
    for (let i = 0; i < 80; i++) {
      const pages = [...document.querySelectorAll(".panel")];
      if (
        pages.length === 2 &&
        pages.every((p) => p.textContent.includes("하트 3"))
      ) {
        if (
          pages.map((p) => p.querySelector("select").value).join() !== "16,28"
        )
          throw Error("wrong boards");
        return;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw Error("direct comparison failed");
  });
  server.close();
  console.log("Map browser smoke OK");
  app.exit(0);
}
test().catch((error) => {
  console.error(error);
  app.exit(1);
});
