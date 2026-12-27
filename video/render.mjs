// Renders film.html frame by frame.
//   node render.mjs stills 5 24.5 60     → stills/<t>.jpg (quick check)
//   node render.mjs video                → frames in 4 parallel browsers, then the MP4
// Needs Node 22+, Edge or Chrome, and ffmpeg.
// If they are not found automatically: BROWSER=<path> FFMPEG=<path> node render.mjs video
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const FPS = 30, DUR = 150;
const FRAMES = process.env.FRAMES || join(ROOT, "frames");
const FFMPEG = process.env.FFMPEG || "ffmpeg";
const BROWSER = [
  process.env.BROWSER,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/google-chrome",
].find((p) => p && existsSync(p));
if (!BROWSER) throw new Error("Edge/Chrome not found: set BROWSER=<path>");
const TYPES = { ".html": "text/html; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".ttf": "font/ttf" };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Phone recordings → frames that film.html shows (n = CLIPS[…].n there). Delete assets/off or assets/on to cut again.
if (spawnSync(FFMPEG, ["-version"]).error) throw new Error("ffmpeg not found: install it or set FFMPEG=<path>");
for (const [clip, n] of [["off", 460], ["on", 448]]) {
  const dir = join(ROOT, "assets", clip);
  if (existsSync(join(dir, `${String(n).padStart(4, "0")}.jpg`))) continue;
  mkdirSync(dir, { recursive: true });
  const cut = spawnSync(FFMPEG, ["-v", "error", "-y", "-i", join(ROOT, "raw", `${clip}.mp4`), "-vf", "fps=30,scale=432:960:flags=lanczos", "-frames:v", String(n), "-q:v", "2", join(dir, "%04d.jpg")], { stdio: "inherit" });
  if (cut.status !== 0) throw new Error(`cannot cut raw/${clip}.mp4`);
}

const server = createServer((q, r) => {
  try {
    const p = decodeURIComponent(q.url.split("?")[0]);
    const data = readFileSync(join(ROOT, p));
    r.writeHead(200, { "Content-Type": TYPES[extname(p)] || "application/octet-stream", "Cache-Control": "max-age=3600" }).end(data);
  } catch { r.writeHead(404).end(); }
}).listen(0, "127.0.0.1");
await new Promise((r) => server.on("listening", r));
const URL_ = `http://127.0.0.1:${server.address().port}/film.html`;

async function open(port) {
  const edge = spawn(BROWSER, ["--headless=new", `--remote-debugging-port=${port}`, "--window-size=1920,1080", "--hide-scrollbars", `--user-data-dir=${mkdtempSync(join(tmpdir(), "film-"))}`, "about:blank"]);
  let target;
  for (let i = 0; i < 80 && !target; i++) {
    await wait(250);
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch {}
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === "Runtime.exceptionThrown") console.log("EXC", m.params.exceptionDetails.exception?.description);
    if (m.method === "Runtime.consoleAPICalled") console.log("LOG", m.params.args.map((a) => a.value).join(" "));
    pending.get(m.id)?.(m); pending.delete(m.id);
  };
  const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const run = (expression) => send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: URL_ });
  await wait(1500);
  await run("ready");
  return {
    async frame(t, file) {
      await run(`render(${t})`);
      const r = await send("Page.captureScreenshot", { format: "jpeg", quality: 94, optimizeForSpeed: true });
      writeFileSync(file, Buffer.from(r.result.data, "base64"));
    },
    close() { ws.close(); edge.kill(); },
  };
}

const [mode, ...rest] = process.argv.slice(2);
if (mode === "stills") {
  mkdirSync(join(ROOT, "stills"), { recursive: true });
  const b = await open(9601);
  for (const t of rest) await b.frame(Number(t), join(ROOT, "stills", `${t}.jpg`));
  b.close();
} else {
  mkdirSync(FRAMES, { recursive: true });
  const total = FPS * DUR, workers = 4, began = Date.now();
  let done = 0;
  await Promise.all(Array.from({ length: workers }, async (_, w) => {
    const b = await open(9601 + w);
    const from = Math.floor((total * w) / workers), to = Math.floor((total * (w + 1)) / workers);
    for (let f = from; f < to; f++) {
      await b.frame(f / FPS, join(FRAMES, `${String(f).padStart(5, "0")}.jpg`));
      if (++done % 500 === 0) console.log(`${done}/${total} ${((Date.now() - began) / 1000).toFixed(0)}s`);
    }
    b.close();
  }));
  const out = join(ROOT, "WareGo_розробка_чернетка.mp4");
  const r = spawnSync(FFMPEG, ["-v", "error", "-y", "-framerate", String(FPS), "-i", join(FRAMES, "%05d.jpg"), "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-vf", "scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", out], { stdio: "inherit" });
  console.log(r.status === 0 ? `OK ${out}` : `ffmpeg failed ${r.status}`);
}
server.close();
process.exit(0);
