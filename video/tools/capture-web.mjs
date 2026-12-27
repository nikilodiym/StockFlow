// Re-captures the admin panel and Swagger screenshots into ../assets.
//   1. npm run api   (Swagger)      2. npm run dev   (admin panel)
//   3. node video/tools/capture-web.mjs [http://localhost:5173] [http://localhost:8000]
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const [WEB = "http://localhost:5173", API = "http://localhost:8000"] = process.argv.slice(2);
const OUT = fileURLToPath(new URL("../assets/", import.meta.url));
const BROWSER = [process.env.BROWSER, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((p) => p && existsSync(p));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = spawn(BROWSER, ["--headless=new", "--remote-debugging-port=9500", "--hide-scrollbars", `--user-data-dir=${mkdtempSync(join(tmpdir(), "cap-"))}`, "about:blank"]);
let target;
for (let i = 0; i < 60 && !target; i++) {
  await wait(250);
  try { target = (await (await fetch("http://127.0.0.1:9500/json")).json()).find((t) => t.type === "page"); } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); pending.get(m.id)?.(m); };
const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const run = async (x) => (await send("Runtime.evaluate", { expression: x, returnByValue: true })).result?.result?.value;
const size = (width, height) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1.5, mobile: false });
async function go(url, selector) {
  await send("Page.navigate", { url: "about:blank" });
  await send("Page.navigate", { url });
  for (let i = 0; i < 60 && !(await run(`!!document.querySelector(${JSON.stringify(selector)})`)); i++) await wait(250);
  await wait(1200);
}
async function shot(name) {
  writeFileSync(join(OUT, name), Buffer.from((await send("Page.captureScreenshot", { format: "png" })).result.data, "base64"));
  console.log(name);
}
await send("Page.enable");
await size(1440, 1000);
await go(`${WEB}/?preview=1#dashboard`, ".metrics");
await shot("web-dashboard.png");
await go(`${WEB}/?preview=1#documents`, "tbody tr");
await shot("web-documents.png");
await run(`[...document.querySelectorAll("tbody tr")].find((r) => r.textContent.includes("0145"))?.click()`);
await wait(1000);
await shot("web-conflict.png");
await size(1200, 2600);
await go(`${API}/api/docs/`, ".opblock");
await shot("swagger.png");
browser.kill();
process.exit(0);
