import { app, BrowserWindow } from "electron";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { start } from "./server.mjs";
async function test() {
  const folder = await mkdtemp(path.join(tmpdir(), "arrow-flow-"));
  console.log(folder);
  await app.whenReady();
  const server = await start({ port: 0, folder });
  const win = new BrowserWindow({
    width: 1440,
    height: 950,
    show: false,
    webPreferences: {
      backgroundThrottling: false,
      sandbox: true,
      offscreen: true,
    },
  });
  const web = win.webContents;
  web.on("paint", () => {});
  web.on("console-message", (_, d) => {
    if (d.level === "error") console.error(d.message);
  });
  const url = "http://127.0.0.1:" + server.address().port + "/flow";
  const run = (fn) => web.executeJavaScript("(" + fn.toString() + ")()");
  async function open() {
    await win.loadURL(url);
    await run(async () => {
      window.q = (s) => document.querySelector(s);
      window.wait = async (fn) => {
        for (let i = 0; i < 300; i++) {
          if (fn()) return;
          await new Promise((r) => setTimeout(r, 100));
        }
        throw Error(
          "시간 초과 " +
            fn +
            " " +
            q("#status").textContent +
            " " +
            q("#progress").textContent,
        );
      };
      await wait(() => q("#rows tr") && !q("#workspace").disabled);
    });
  }
  async function capture(name) {
    await new Promise((r) => setTimeout(r, 250));
    const image = await web.capturePage();
    await writeFile(
      path.join(folder, name + ".png"),
      image.resize({ width: 1150 }).toPNG(),
    );
  }
  await open();
  await capture("all");
  await run(() => {
    q("#theme").value = "0";
    q("#theme").dispatchEvent(new Event("change"));
    q("#rows input").click();
    q("#metric").value = "size";
    q("#metric").dispatchEvent(new Event("change"));
    if (q("#sizeMix").hidden) throw Error("missing mix");
    q("#mix").click();
    if (
      q("#apply").disabled ||
      !q("#rows input").checked ||
      !q("#info").textContent.startsWith("7 × 8")
    )
      throw Error("mix lock");
    q("#undo").click();
    if (!q("#apply").disabled) throw Error("mix undo");
    q("#pattern").click();
    if (q("#apply").disabled || !q("#rows input").checked) throw Error("lock");
    q("#undo").click();
    if (!q("#apply").disabled) throw Error("undo");
    q("#rows input").click();
    q("#to").value = 1;
    q("#range").click();
    q("#low").value = 38;
    q("#pattern").click();
    q("#compare").click();
  });
  await capture("plan");
  await run(async () => {
    q("#apply").click();
    q("#generate").click();
    await wait(() => !q("#workspace").disabled);
    if (
      !q("#generate").disabled ||
      !q("#info").textContent.startsWith("9 × 11")
    )
      throw Error(q("#status").innerText + " " + q("#info").textContent);
    if (!q("#report").textContent.includes("미검증"))
      throw Error("automatic verification");
    q("#verify").click();
    await wait(() => q("#report").textContent.includes("성공"));
    q("#A").click();
    if (!q("#info").textContent.startsWith("7 × 8")) throw Error("A changed");
    q("#B").click();
  });
  await open();
  await run(() => {
    if (!q("#report").textContent.includes("성공")) throw Error("reload");
    q("#full").click();
    q("#brush").click();
  });
  const [x, y] = await run(() => {
    const b = q("#plot").getBoundingClientRect();
    return [Math.round(b.left + 60), Math.round(b.top + 70)];
  });
  for (const [type, dx, dy] of [
    ["mouseMove", 0, 0],
    ["mouseDown", 0, 0],
    ["mouseMove", 25, 20],
    ["mouseMove", 148, 119],
    ["mouseUp", 148, 119],
  ]) {
    web.sendInputEvent({
      type,
      x: x + dx,
      y: y + dy,
      button: "left",
      clickCount: 1,
      modifiers: type === "mouseMove" ? ["leftButtonDown"] : [],
    });
    await new Promise((r) => setTimeout(r, 100));
  }
  await run(async () => {
    await wait(() => !q("#apply").disabled);
    if (
      [...document.querySelectorAll("#rows tr")].filter((t) =>
        t.textContent.includes("미적용"),
      ).length < 4
    )
      throw Error("brush");
    q("#compare").click();
  });
  await capture("paint");
  let target;
  web.setWindowOpenHandler(({ url }) => {
    target = url;
    return { action: "deny" };
  });
  await run(() => {
    q("#undo").click();
    q("#rows tr button").click();
    q("#play").click();
  });
  if (!target?.includes("?trial=flow-")) throw Error("Trial navigation");
  await win.loadURL(target);
  await run(async () => {
    for (let i = 0; i < 100; i++) {
      const pair = [...document.querySelectorAll(".panel")];
      if (
        pair.length === 2 &&
        pair.every((el) => el.innerText.includes("하트 3"))
      ) {
        if (
          pair[0].querySelector(".map").getAttribute("viewBox") ===
          pair[1].querySelector(".map").getAttribute("viewBox")
        )
          throw Error("Identical trial boards");
        return;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw Error("Trial failed " + document.body.innerText.slice(-350));
  });
  await capture("trial");
  server.close();
  console.log("Flow smoke OK");
  app.exit(0);
}
test().catch((e) => {
  console.error(e);
  app.exit(1);
});
