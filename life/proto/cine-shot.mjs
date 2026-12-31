// Screenshots of the cinematic study: node life/proto/cine-shot.mjs "fx=all&frames=2" out.png [w h dpr] (needs a server on :8765 at the repo root).
import { createRequire } from "module"; const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const [, , query, out, w = "1280", h = "720", dsf = "1"] = process.argv;
const b = await chromium.launch();
const c = await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dsf });
const q = await c.newPage();
q.on("console", (m) => { const t = m.text(); if (/cine|rror|warn/i.test(t)) console.log(t.slice(0, 400)); });
q.on("pageerror", (e) => { console.log("PAGEERROR", e.message, (e.stack || "").split("\n").slice(0, 4).join(" | ")); process.exit(2); });
const t0 = Date.now();
await q.goto(`http://localhost:8765/life/proto/cine.html?webgl&${query}`);
await q.waitForFunction(() => window.__ready, null, { timeout: 900000, polling: 1000 });
await q.screenshot({ path: out });
console.log("shot", out, ((Date.now() - t0) / 1000).toFixed(0) + "s");
await b.close();
