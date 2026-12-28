import { app, BrowserWindow } from "electron";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { start } from "./server.mjs";
async function smoke() {
  await app.whenReady();
  const folder = await mkdtemp(path.join(tmpdir(), "studio-web-"));
  const server = await start({ port: 0, folder });
  const win = new BrowserWindow({
    show: false,
    width: 1440,
    height: 930,
    webPreferences: { backgroundThrottling: false, sandbox: true },
  });
  const url = "http://127.0.0.1:" + server.address().port;
  const js = (s) => win.webContents.executeJavaScript(s);
  const wait = async (expr) => {
    for (let i = 0; i < 240; i++) {
      if (await js(expr)) return;
      await new Promise((r) => setTimeout(r, 150));
    }
    throw Error(
      expr + " " + (await js("document.body.innerText.slice(0,360)")),
    );
  };
  win.webContents.on("console-message", (_, d) => {
    if (d.level === "error") console.error(d.message);
  });
  await win.loadURL(url + "/studio");
  await wait("document.querySelectorAll('#list button').length>=10");
  await js(
    "document.querySelector('#new').click();document.querySelector('#title').value='새 테마';document.querySelector('#body').value='시작';document.querySelector('#save').click()",
  );
  await wait(
    "document.querySelector('#heading').innerText.includes('새 테마 · 0판')",
  );
  await js("document.querySelector('#copy').click()");
  await wait("document.querySelector('#maps a')");
  await js("document.querySelector('#generate').click()");
  await wait("document.querySelectorAll('#maps a').length===2");
  await js(
    "document.querySelector('#event').click();document.querySelector('#events input').value='첫 장';document.querySelector('#save').click()",
  );
  await wait(
    "document.querySelector('#notice').innerText.includes('저장했습니다')",
  );
  await js(
    "document.querySelector('#dev').click();document.querySelector('#versionName').value='시험';document.querySelector('#prepare').click()",
  );
  await wait("document.querySelector('#reports div')");
  await win.loadURL(url + "/draft#1");
  await wait("document.body.innerText.includes('제작본 반영')");
  await wait(
    "[...document.querySelectorAll('button')].some(b=>b.textContent==='직접 그리기'&&!b.disabled)",
  );
  await js(
    "[...document.querySelectorAll('button')].find(b=>b.textContent==='직접 그리기').click()",
  );
  await wait("document.querySelector('.draw-editor svg')");
  await js(
    "[...document.querySelectorAll('.draw-editor button')].find(b=>b.textContent==='시험 적용').click()",
  );
  await wait("!document.querySelector('.draw-editor')");
  await win.loadURL(url + "/balance");
  await wait("document.body.innerText.includes('구간 제작본 반영')");
  for (const width of [1280, 390]) {
    win.setContentSize(width, 900);
    for (const path of [
      "/draft",
      "/balance",
      "/studio",
      "/",
      "/flow",
      "/studio",
    ]) {
      const loaded = new Promise((resolve) =>
        win.webContents.once("did-finish-load", resolve),
      );
      await js(
        `document.querySelector('.studio-menu a[href="${path}"]').click()`,
      );
      await loaded;
      const ok = await js(`location.pathname === "${path}" &&
        document.querySelector('.studio-menu [aria-current]')?.pathname === location.pathname &&
        [...document.querySelectorAll('.studio-menu a')].every(a => {
          const r = a.getBoundingClientRect();
          return r.left >= 0 && r.right <= innerWidth && r.bottom <= document.querySelector('.studio-menu').offsetHeight;
        })`);
      if (!ok) throw Error("상단 메뉴 이동 실패 " + width + path);
      if (path === "/balance" && process.env.STUDIO_MENU_CAPTURE) {
        await new Promise((resolve) => setTimeout(resolve, 400));
        const image = await win.webContents.capturePage({
          x: 0,
          y: 0,
          width,
          height: 165,
        });
        await writeFile(pathJoinCapture(width), image.toPNG());
      }
    }
  }
  console.log("PASS studio web");
  server.close();
}
function pathJoinCapture(width) {
  return path.join(tmpdir(), "studio-menu-" + width + ".png");
}
smoke().then(
  () => app.exit(0),
  (e) => {
    console.error(e);
    app.exit(1);
  },
);
