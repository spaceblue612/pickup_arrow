import { hash } from "../../core/contracts/content-hash.mjs";
import { checkStage } from "../../core/contracts/stage.mjs";
export function boardSvg(stage) {
  checkStage(stage);
  const [w, h] = stage.grid_size,
    unit = 24;
  let parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w * unit}" height="${h * unit}" viewBox="0 0 ${w * unit} ${h * unit}"><rect width="100%" height="100%" fill="#0c1032"/>`,
  ];
  const position = ([x, y]) => [(x - 0.5) * unit, (y - 0.5) * unit];
  for (let x = 1; x <= w; x++)
    for (let y = 1; y <= h; y++) {
      const [a, b] = position([x, y]);
      parts.push(`<circle cx="${a}" cy="${b}" r=".8" fill="#39416b"/>`);
    }
  for (const a of stage.arrows) {
    const points = a.cells.map((c) => position(c).join(",")).join(" ");
    parts.push(
      `<polyline points="${points}" fill="none" stroke="#edf0ff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
    );
    const [x, y] = position(a.head_cell),
      [dx, dy] = { UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] }[
        a.direction
      ];
    parts.push(
      `<polygon points="${x + dx * 6.6},${y + dy * 6.6} ${x - dx * 3 - dy * 4.2},${y - dy * 3 + dx * 4.2} ${x - dx * 3 + dy * 4.2},${y - dy * 3 - dx * 4.2}" fill="#edf0ff"/>`,
    );
  }
  return parts.join("") + "</svg>";
}
export function createBoardRenderer(BrowserWindow) {
  let window;
  return {
    async render(stage) {
      if (!window || window.isDestroyed()) {
        window = new BrowserWindow({
          show: false,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        });
        await window.loadURL("data:text/html,<html><body></body></html>");
      }
      const svg = Buffer.from(boardSvg(stage)).toString("base64");
      const data = await window.webContents.executeJavaScript(
        `(async()=>{const image=new Image();image.src='data:image/svg+xml;base64,${svg}';await image.decode();const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;canvas.getContext('2d').drawImage(image,0,0);return canvas.toDataURL('image/png').split(',')[1];})()`,
      );
      return Buffer.from(data, "base64");
    },
    close() {
      window?.destroy();
    },
  };
}

export const BOARD_SCENE_HASH = hash(boardSvg.toString());
