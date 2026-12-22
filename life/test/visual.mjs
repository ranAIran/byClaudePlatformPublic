import { readFileSync } from "node:fs";
// Visual and flow checks in a real browser (R4, R5 and the capture flow). Run: npm run test:visual
// Serves the repository root, opens life/app/ at phone size, and fails on a blank frame.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const root = normalize(join(fileURLToPath(import.meta.url), "../../.."));
const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".css": "text/css", ".webmanifest": "application/manifest+json" };
const server = createServer(async (req, res) => {
  try { const p = normalize(join(root, decodeURIComponent(req.url.split("?")[0]))); if (!p.startsWith(root)) throw 0; const f = p.endsWith("/") ? join(p, "index.html") : p; res.writeHead(200, { "content-type": types[extname(f)] || "application/octet-stream" }); res.end(await readFile(f)); }
  catch (e) { res.writeHead(404); res.end(); }
}).listen(0);
const base = `http://localhost:${server.address().port}/life/app/?city=3d`; // R95: the tests start in the 3D city
const out = process.argv[2] || ".";
const failures = [];
const check = (ok, msg) => { console.log((ok ? "PASS " : "FAIL ") + msg); if (!ok) failures.push(msg); };
const colours = async (p) => p.evaluate(async (b64) => { const im = new Image(); im.src = "data:image/png;base64," + b64; await im.decode(); const c = document.createElement("canvas"); c.width = 120; c.height = 120; const x = c.getContext("2d"); x.drawImage(im, 0, im.height * 0.3, im.width, im.height * 0.35, 0, 0, 120, 120); const d = x.getImageData(0, 0, 120, 120).data; const s = new Set(); for (let i = 0; i < d.length; i += 4) s.add((d[i] >> 4) + "," + (d[i + 1] >> 4) + "," + (d[i + 2] >> 4)); return s.size; }, (await p.screenshot()).toString("base64"));
// A 24×24 grey thumbnail of the 3D area (middle of the screen) to compare frames.
// The 3D picture alone: overlays (labels, HUD, sheet fade, toasts) hidden while the screenshot is taken.
const bare = async (p) => { await p.addStyleTag({ content: "#labels,#hud,#hint,#scrim,#dock,#viewCtl,#sheet,#toast,#menu{visibility:hidden!important}" }).then((h) => h.evaluate((e) => e.id = "bareStyle")); const b64 = (await p.screenshot()).toString("base64"); await p.evaluate(() => document.getElementById("bareStyle")?.remove()); return b64; };
const thumb = async (p) => p.evaluate(async (b64) => { const im = new Image(); im.src = "data:image/png;base64," + b64; await im.decode(); const c = document.createElement("canvas"); c.width = 24; c.height = 24; const x = c.getContext("2d"); x.drawImage(im, 0, im.height * 0.25, im.width, im.height * 0.5, 0, 0, 24, 24); const d = x.getImageData(0, 0, 24, 24).data; const g = []; for (let i = 0; i < d.length; i += 4) g.push((d[i] + d[i + 1] + d[i + 2]) / 3); return g; }, await bare(p));
const dist = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
// Average colour of the city centre (the plaza and its buildings), to check the golden-hour light.
const warmth = async (p, cx = 0.5, cy = 0.52) => p.evaluate(async ([b64, cx, cy]) => { const im = new Image(); im.src = "data:image/png;base64," + b64; await im.decode(); const c = document.createElement("canvas"); c.width = 48; c.height = 48; const x = c.getContext("2d"); x.drawImage(im, im.width * (cx - 0.15), im.height * (cy - 0.07), im.width * 0.3, im.height * 0.14, 0, 0, 48, 48); const d = x.getImageData(0, 0, 48, 48).data; let r = 0, g = 0, bl = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; bl += d[i + 2]; } const n = d.length / 4; return { r: r / n, g: g / n, b: bl / n }; }, [(await p.screenshot()).toString("base64"), cx, cy]);

const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const ctx = await b.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 1, timezoneId: "Asia/Jerusalem" }); // 1× keeps the software renderer quick; Israel time catches time-zone bugs (R40)
const p = await ctx.newPage(); const errs = [];
// R109 · the capture actions are wedges cut to the screen edges (clip-path): a click goes to the wedge's label, and the
// three marks (⚡ ★ ✦) sit in the "Mark" wedge's little menu, opened first when needed.
{
  const P = Object.getPrototypeOf(p), click0 = P.click;
  P.click = async function (sel, opts) {
    const w = /^#(toCity|qcMenu|qcCam|qcImgs|qcSave|qcScan|qcMic|qcMarkW)$/.exec(sel);
    if (w) { const r = await this.locator(`#${w[1]} .wl`).boundingBox(); if (r) return this.mouse.click(r.x + r.width / 2, r.y + r.height / 2); }
    if (/^#qc(Claude|Urgent|Important)$/.test(sel) && await this.evaluate(() => document.getElementById("qcMarks").hidden)) { await this.evaluate(() => document.activeElement?.blur()); await this.waitForTimeout(250); await this.evaluate(() => document.getElementById("qcMarkW").click()); }
    return click0.call(this, sel, opts);
  };
}
p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/net::ERR_FAILED/.test(m.text())) errs.push(m.text().slice(0, 200)); }); // ERR_FAILED = a request the R93 check aborts on purpose (the sync poll can fire then)
await p.goto(base); await p.waitForFunction(() => window.__life?.ready, null, { timeout: 120000 }); await p.waitForTimeout(800);
await p.screenshot({ path: `${out}/v-map.png` });
check((await colours(p)) > 40, "R5 map frame is not blank");
const mapThumb = await thumb(p);
// R18 · the map is a city of five life districts; tapping a building opens its district.
const districts = await p.evaluate(() => window.__life.districts?.() || []);
check(["home", "family", "paperwork", "work", "health"].every((id) => districts.some((d) => d.id === id)), `R18 the city has the five life districts (${districts.map((d) => d.id).join(", ")})`);
const hall = districts.find((d) => d.id === "paperwork");
if (hall) { await p.mouse.click(hall.x, hall.y); await p.waitForTimeout(350); }
check(!(await p.isHidden("#sheet")) && (await p.textContent("#sheetTitle")).includes("Paperwork"), "R18 tapping the city hall opens Paperwork");
await p.tap("#sheetClose").catch(() => {}); await p.waitForTimeout(800); // let the scrim behind the sheet fade out
const meshes = await p.evaluate(() => window.__life.meshes?.() ?? 9999);
check(meshes < 285, `R18 the city is merged into few draw calls for phones (${meshes} meshes)`); // 260 for 7 blocks; 285 since the city has 9 (0.13.0)
// R34 · Today: the pill opens one list with today's tasks; ticking one there works like anywhere else.
{
  await p.tap(".pill.today"); await p.waitForTimeout(400);
  const t = await p.evaluate(() => ({ title: document.getElementById("sheetTitle").textContent, rows: [...document.querySelectorAll("#sheetBody .item .t")].map((x) => x.textContent), secs: [...document.querySelectorAll("#sheetBody .sec")].map((x) => x.textContent) }));
  await p.screenshot({ path: `${out}/v-today.png` });
  check(t.title === "Today" && t.secs.includes("Today") && t.rows.includes("Gym · legs day") && t.rows.includes("Call grandma"), `R34 Today lists what is due (${t.secs.join(", ")}: ${t.rows.join(", ")})`);
  await p.tap("#sheetClose"); await p.waitForTimeout(700);
}
// R35 · a repeating task comes back with its next date after you tick it; R21 · a deep link adds to the bag.
{
  const rid = await p.evaluate(() => window.__life.store.add({ type: "task", title: "Water the plants", parent: "health", due: new Date().toISOString().slice(0, 10), repeat: { every: 1, unit: "week" } }));
  await p.evaluate(() => window.__life.ui.openSheet("health")); await p.waitForTimeout(400);
  const row = await p.$(`#sheetBody [data-act="toggle"][data-id="${rid}"]`); await row.tap(); await p.waitForTimeout(500);
  const after = await p.evaluate((id) => { const n = window.__life.store.get(id); return { done: n.done, due: n.due, row: [...document.querySelectorAll("#sheetBody .item")].map((r) => r.innerText).find((t) => t.includes("Water the plants")) || "" }; }, rid);
  check(!after.done && after.due > new Date().toISOString().slice(0, 10) && /every week/.test(after.row), `R35 a repeating task comes back open, with its next date (${after.row.replace(/\s+/g, " ")})`);
  await p.evaluate((id) => window.__life.store.remove(id), rid); await p.evaluate(() => window.__life.ui.closeSheet()); await p.waitForTimeout(600);
  const bag0 = await p.evaluate(() => window.__life.store.unplaced().length);
  await p.evaluate(() => window.__life.link("lifearchipelago://add?text=" + encodeURIComponent("buy light bulbs tomorrow"))); await p.waitForTimeout(300);
  const bag1 = await p.evaluate(() => window.__life.store.unplaced().map((n) => n.title));
  check(bag1.length === bag0 + 1 && bag1.includes("Buy light bulbs"), `R21 a deep link adds to the bag (${bag1.join(", ")})`);
  await p.evaluate(() => { const s = window.__life.store; for (const n of s.unplaced()) if (n.title === "Buy light bulbs") s.remove(n.id); });
}
// R36 · coins buy a decoration that appears in the district.
{
  await p.evaluate(() => window.__life.store.earnCoins(10, "test"));
  const c0 = await p.evaluate(() => ({ coins: window.__life.store.coins(), decor: window.__life.decor() }));
  await p.evaluate(() => window.__life.ui.openSheet("paperwork")); await p.waitForTimeout(300);
  await p.click('#sheetBody [data-act="shop"]'); await p.waitForTimeout(300);
  await p.click('#sheetBody [data-act="buy"][data-item="bench"]'); await p.waitForTimeout(1200);
  const c1 = await p.evaluate(() => ({ coins: window.__life.store.coins(), decor: window.__life.decor(), hud: document.getElementById("coinTxt").textContent }));
  await p.screenshot({ path: `${out}/v-decor.png` });
  check(c1.decor === c0.decor + 1 && c1.coins === c0.coins - 4 && c1.hud === String(c1.coins), `R36 buying a bench places it in Paperwork and takes 4 coins (${c0.coins} → ${c1.coins}, decorations ${c0.decor} → ${c1.decor})`);
  await p.evaluate(() => window.__life.setCam({ pan: 0, zoom: 1 })); await p.waitForTimeout(500);
}
// R33 · edit an item: tap its name, change the name and the date, save; the row shows the change.
{
  const hallE = (await p.evaluate(() => window.__life.districts())).find((d) => d.id === "paperwork");
  await p.mouse.click(hallE.x, hallE.y); await p.waitForTimeout(400);
  await p.click('#sheetBody .t:text("Pay electricity bill")'); await p.waitForTimeout(300);
  const opened = !(await p.isHidden("#editor"));
  await p.fill("#edTitle", "Pay the electricity bill"); await p.click('#edDueChips [data-days="1"]'); await p.click("#edSave"); await p.waitForTimeout(400);
  const row = await p.evaluate(() => [...document.querySelectorAll("#sheetBody .item")].map((r) => r.innerText).find((t) => t.includes("Pay the electricity bill")) || "");
  await p.screenshot({ path: `${out}/v-edit.png` });
  check(opened && /tomorrow/.test(row) && (await p.isHidden("#editor")), `R33 editing an item changes its name and date (${row.replace(/\s+/g, " ").slice(0, 60)})`);
  await p.click('#sheetBody .t:text("Pay the electricity bill")'); await p.waitForTimeout(200); await p.fill("#edTitle", "Pay electricity bill"); await p.click("#edSave"); await p.waitForTimeout(200);
  await p.tap("#sheetClose"); await p.waitForTimeout(800);
}
// R28 · golden hour: the light is warm.
const hallAt = (await p.evaluate(() => window.__life.districts())).find((d) => d.id === "paperwork"), vp = p.viewportSize();
await p.addStyleTag({ content: "body.measure #labels, body.measure #hud, body.measure #hint, body.measure #dock, body.measure #viewCtl, body.measure #scrim { visibility: hidden !important; }" });
await p.evaluate(() => document.body.classList.add("measure")); await p.waitForTimeout(300);
const warm = await warmth(p, hallAt.x / vp.width, hallAt.y / vp.height); // the 3D alone, around the city hall
await p.evaluate(() => document.body.classList.remove("measure"));
check(warm.r > warm.b + 20, `R28 the city hall and its plaza are lit by a low warm sun (red ${warm.r.toFixed(0)}, blue ${warm.b.toFixed(0)})`);
// R27 · an overdue task shows on its district (scaffolding, cones, flickering lamp) and goes when it is done.
const mood0 = await p.evaluate(() => window.__life.moods?.().paperwork);
const lateId = await p.evaluate(() => window.__life.store.add({ type: "task", title: "Late form", parent: "paperwork", due: "2020-01-01" }));
await p.waitForTimeout(500); await p.screenshot({ path: `${out}/v-overdue.png` });
const mood1 = await p.evaluate(() => window.__life.moods?.().paperwork);
await p.evaluate((id) => window.__life.store.complete(id), lateId); await p.waitForTimeout(200);
const mood2 = await p.evaluate(() => window.__life.moods?.().paperwork);
await p.evaluate((id) => window.__life.store.remove(id), lateId); await p.waitForTimeout(300);
check(mood0?.state === "open" && !mood0.signs && mood1?.state === "overdue" && mood1.signs === "overdue" && mood2?.state === "open" && !mood2.signs, `R27 an overdue task puts repair signs on its district, and finishing it removes them (${JSON.stringify([mood0, mood1, mood2])})`);
// R29 · the world can be turned; labels and taps follow the buildings.
const band = async (y0, y1) => p.evaluate(async ([b64, y0, y1]) => { const im = new Image(); im.src = "data:image/png;base64," + b64; await im.decode(); const c = document.createElement("canvas"); c.width = 32; c.height = 8; const x = c.getContext("2d"); x.drawImage(im, 0, im.height * y0, im.width, im.height * (y1 - y0), 0, 0, 32, 8); const d = x.getImageData(0, 0, 32, 8).data; let r = 0, g = 0, bl = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; bl += d[i + 2]; } const n = d.length / 4; return { r: r / n, g: g / n, b: bl / n }; }, [(await p.screenshot()).toString("base64"), y0, y1]);
const cam0 = await p.evaluate(() => window.__life.cam());
const yawIs = (y) => p.waitForFunction((y) => Math.abs(window.__life.cam().yaw - y) < 0.01, y, { timeout: 15000 }).catch(() => {});
await p.tap("#rotR"); await yawIs(cam0.yaw + Math.PI / 4); await p.waitForTimeout(300);
const cam1 = await p.evaluate(() => window.__life.cam()), turned = await thumb(p);
await p.screenshot({ path: `${out}/v-turned.png` });
check(cam0.perspective && Math.abs(cam1.yaw - cam0.yaw - Math.PI / 4) < 0.03 && dist(turned, mapThumb) > 4, `R29 the turn button rotates the world by 45° (yaw ${cam0.yaw.toFixed(2)} → ${cam1.yaw.toFixed(2)}, picture changed by ${dist(turned, mapThumb).toFixed(1)})`);
const hall2 = (await p.evaluate(() => window.__life.districts())).find((d) => d.id === "paperwork");
await p.mouse.click(hall2.x, hall2.y); await p.waitForTimeout(350);
check(!(await p.isHidden("#sheet")) && (await p.textContent("#sheetTitle")).includes("Paperwork"), "R29 after turning, tapping the city hall still opens Paperwork");
await p.tap("#sheetClose").catch(() => {}); await p.tap("#rotL"); await yawIs(cam0.yaw); await p.waitForTimeout(300);
check(dist(await thumb(p), mapThumb) < 3, "R29 turning back returns to the same view");
// R29 · the middle mouse button pans (moves the view across the ground, without turning it).
const free = await p.evaluate(() => { const c = document.querySelector("#stage canvas"); for (let y = 300; y < 650; y += 25) for (let x = 60; x < 360; x += 25) if (document.elementFromPoint(x, y) === c && document.elementFromPoint(x + 60, y + 40) === c) return { x, y }; return { x: 200, y: 400 }; });
await p.mouse.move(free.x, free.y); await p.mouse.down({ button: "middle" }); await p.mouse.move(free.x + 60, free.y + 40, { steps: 4 }); await p.mouse.up({ button: "middle" }); await p.waitForTimeout(400);
const panned = await p.evaluate(() => window.__life.cam());
check(panned.pan > 0.5 && Math.abs(panned.yaw - cam0.yaw) < 0.01 && (await p.isHidden("#sheet")), `R29 middle-drag pans the view and opens nothing (moved ${panned.pan.toFixed(2)} units, yaw kept)`);
await p.evaluate(() => window.__life.setCam({ pan: 0 })); await p.waitForTimeout(300);
// R30 · a true 3D world: tilt down and the sky and horizon fill the top of the view.
await p.evaluate(() => window.__life.setCam({ pitch: 0.14 })); await p.waitForTimeout(700);
await p.screenshot({ path: `${out}/v-horizon.png` });
const skyB = await band(0.16, 0.24), seaB = await band(0.8, 0.86);
check(skyB.r > 170 && skyB.r > skyB.b + 15 && Math.abs(skyB.r - seaB.r) > 40, `R30 tilting down shows a warm sky above the horizon and the sea below (sky ${JSON.stringify(Object.values(skyB).map(Math.round))}, sea ${JSON.stringify(Object.values(seaB).map(Math.round))})`);
await p.evaluate((pitch) => window.__life.setCam({ pitch }), cam0.pitch); await p.waitForTimeout(500);
// R32 · touching a ball kicks it: it flies, bounces and rolls.
const toy0 = (await p.evaluate(() => window.__life.props())).toys[0];
await p.mouse.click(toy0.x, toy0.y); await p.waitForTimeout(600);
const toy1 = (await p.evaluate(() => window.__life.props())).toys[0];
check(Math.hypot(toy1.p[0] - toy0.p[0], toy1.p[1] - toy0.p[1], toy1.p[2] - toy0.p[2]) > 0.3, `R32 tapping the ball kicks it (moved ${Math.hypot(toy1.p[0] - toy0.p[0], toy1.p[1] - toy0.p[1], toy1.p[2] - toy0.p[2]).toFixed(2)} units)`);
// R31 · walk: tap the city hall and you walk to its door; the camera follows; arriving opens Paperwork.
await p.tap("#walkBtn"); await p.waitForFunction(() => window.__life.walk().k > 0.97, null, { timeout: 20000 }).catch(() => {});
const wk0 = await p.evaluate(() => window.__life.walk());
await p.screenshot({ path: `${out}/v-walk.png` });
// A tap on the ground walks to that spot (here: the driveway, on the camera's side of you).
const spot = await p.evaluate(() => { const m = window.__life.walk(); return window.__life.screenOf(m.x + 1.3, 0.3, m.z + 0.9); });
await p.mouse.click(spot.x, spot.y); await p.waitForTimeout(2500);
const wkTap = await p.evaluate(() => window.__life.walk());
check(Math.hypot(wkTap.x - wk0.x, wkTap.z - wk0.z) > 0.4 && wkTap.x > wk0.x, `R31 tapping the ground walks you there (moved ${Math.hypot(wkTap.x - wk0.x, wkTap.z - wk0.z).toFixed(2)} units)`);
// Then to the city hall: the same call a tap on the building makes.
await p.evaluate(() => window.__life.goTo("paperwork"));
await p.waitForFunction(() => window.__life.walk().arrived === "paperwork", null, { timeout: 120000 }).catch(() => {});
await p.waitForTimeout(400);
const wk1 = await p.evaluate(() => window.__life.walk());
await p.screenshot({ path: `${out}/v-arrived.png` });
check(wk0.mode === "walk" && Math.hypot(wk1.x - wk0.x, wk1.z - wk0.z) > 4 && wk1.arrived === "paperwork" && !(await p.isHidden("#sheet")) && (await p.textContent("#sheetTitle")).includes("Paperwork"), `R31 you walk from home to the city hall door and Paperwork opens (walked ${Math.hypot(wk1.x - wk0.x, wk1.z - wk0.z).toFixed(1)} units, arrived: ${wk1.arrived})`);
// R32 · finishing a task there makes coins burst out of the door when the sheet closes.
await p.tap('#sheetBody [data-act="toggle"]'); await p.waitForTimeout(300);
await p.tap("#sheetClose"); await p.waitForTimeout(500);
const coins = (await p.evaluate(() => window.__life.props())).coins;
await p.screenshot({ path: `${out}/v-coins.png` });
check(coins >= 5, `R32 finishing a task makes coins burst out of the building (${coins} coins in the air)`);
await p.tap("#walkBtn"); await p.waitForFunction(() => window.__life.walk().k < 0.03, null, { timeout: 20000 }).catch(() => {}); await p.waitForTimeout(6500); // and let the coins fade
await p.evaluate(() => { const s = window.__life.store; for (const n of s.all()) if (n.title === "Pay electricity bill" && n.done) s.reopen(n.id); });
// Capture into the bag, then place it from the bag.
await p.fill("#capInput", "renew passport before March"); await p.press("#capInput", "Enter"); await p.waitForTimeout(300);
const bagN = await p.evaluate(() => window.__life.store.unplaced().length);
check(bagN >= 1, `R1 capture lands in the bag (${bagN} unplaced)`);
await p.tap("#bagBtn"); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/v-bag.png` });
const firstChip = await p.$('#sheetBody [data-act="place"]');
const to = await firstChip.getAttribute("data-to"); await firstChip.tap(); await p.waitForTimeout(200);
check(to === "paperwork" || (await p.evaluate(() => window.__life.store.unplaced().length)) < bagN, `R2 first suggestion places the item (${to})`);
await p.tap("#sheetClose");
// Fly into Home (R4) and check the interior renders.
const cityThumb = await thumb(p); // the city as it looks now, to compare with after coming back
await p.click(".lbl >> nth=0"); await p.waitForFunction(() => window.__lastFlyMs, null, { timeout: 5000 }); const flyMs = await p.evaluate(() => window.__lastFlyMs);
await p.waitForTimeout(900); await p.screenshot({ path: `${out}/v-home.png` });
check(flyMs < 1200, `R4 fly into Home took ${flyMs} ms`);
check((await colours(p)) > 40, "R5 home frame is not blank");
const tanks = JSON.stringify(await p.evaluate(() => window.__life.terrariums()));
check(tanks === '[[60,60,45,"lizard 22cm"],[60,45,45]]', `R17 bedroom has two terrariums 60×60×45 (with a small lizard) and 60×45×45 cm (${tanks})`);
// Complete a task for XP.
const xp0 = await p.evaluate(() => window.__life.store.xp());
const box = await p.$('#sheetBody [data-act="toggle"]'); if (box) { await box.tap(); await p.waitForTimeout(200); }
// R26 · finishing a task celebrates: its XP flies to the bar, with confetti.
const fx1 = await p.evaluate(() => ({ last: window.__life.lastFx?.(), fly: !!document.querySelector(".xpfly"), confetti: window.__life.confetti?.() || 0 }));
check((await p.evaluate(() => window.__life.store.xp())) > xp0, "R8 completing a task adds XP");
await p.screenshot({ path: `${out}/v-xp.png` });
check(fx1.last?.kind === "task" && fx1.last.xp === 10 && fx1.fly && fx1.confetti > 0, `R26 finishing a task shows +XP flying to the bar and confetti (${JSON.stringify(fx1)})`);
// R26 · reaching the next level is the biggest moment.
await p.evaluate(() => { const s = window.__life.store, L = s.level(); s.award(L.need - L.into - 5, "test"); }); // 5 XP short of the next level
await p.tap('#sheetTabs [data-room="kitchen"]'); await p.waitForTimeout(250);
await p.tap('#sheetBody [data-act="toggle"]'); await p.waitForTimeout(900);
const lu = await p.evaluate(() => ({ shown: !!document.getElementById("levelUp"), text: document.getElementById("levelUp")?.innerText || "", level: window.__life.store.level().level, last: window.__life.lastFx?.() }));
check(lu.shown && lu.text.includes(String(lu.level)) && lu.last?.levelUp === lu.level, `R26 a level-up gets its own moment (${JSON.stringify({ ...lu, text: lu.text.replace(/\s+/g, " ") })})`);
await p.screenshot({ path: `${out}/v-levelup.png` });
await p.tap("#levelUp").catch(() => {}); await p.waitForTimeout(500);
// R4 · back from Home must show the islands again, not the last home frame.
const homeThumb = await thumb(p);
await p.tap("#sheetClose").catch(() => {}); await p.tap("#back"); await p.waitForFunction(() => window.__life.view() === "map"); await p.waitForTimeout(900);
await p.screenshot({ path: `${out}/v-back.png` });
const backThumb = await thumb(p), dMap = dist(backThumb, cityThumb), dHome = dist(backThumb, homeThumb);
check(dMap < dHome * 0.6, `R4 back to map shows the city again (diff to map ${dMap.toFixed(1)}, to home ${dHome.toFixed(1)})`);
// R16 · feedback opens a prefilled GitHub issue.
await p.evaluate(() => { window.__opened = null; window.open = (u) => { window.__opened = u; return null; }; });
await p.tap("#menuBtn"); await p.tap('#menu [data-act="feedback"]'); await p.waitForTimeout(200);
await p.tap('#fbKinds [data-kind="bug"]'); await p.fill("#fbText", "The kitchen label overlaps the fridge"); await p.waitForTimeout(150);
await p.screenshot({ path: `${out}/v-feedback.png` });
await p.tap("#fbGitHub"); await p.waitForTimeout(200);
const opened = await p.evaluate(() => window.__opened || "");
const q = opened ? new URL(opened).searchParams : new URLSearchParams();
check(opened.startsWith("https://github.com/ranAIran/byClaudePlatformPublic/issues/new?") && q.get("title").includes("Bug: The kitchen label overlaps the fridge") && q.get("body").includes("renderer:"), `R16 feedback opens a prefilled GitHub issue (${q.get("title")})`);
// R38 · keys and gestures: "t" opens Today, Escape closes it; swiping a task to the right ticks it.
{
  await p.keyboard.press("t"); await p.waitForTimeout(300);
  const tOpen = (await p.textContent("#sheetTitle")) === "Today" && !(await p.isHidden("#sheet"));
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  const closed = await p.isHidden("#sheet");
  const sid = await p.evaluate(() => window.__life.store.add({ type: "task", title: "Swipe me", parent: "work" }));
  await p.evaluate(() => window.__life.ui.openSheet("work")); await p.waitForTimeout(300);
  const box = await p.$(`#sheetBody [data-act="toggle"][data-id="${sid}"]`); await box.scrollIntoViewIfNeeded(); await p.waitForTimeout(200); const r = await (await box.evaluateHandle((b) => b.closest(".item"))).boundingBox();
  await p.mouse.move(r.x + 60, r.y + r.height / 2); await p.mouse.down(); await p.mouse.move(r.x + 200, r.y + r.height / 2, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(400);
  const swiped = await p.evaluate((id) => window.__life.store.get(id).done, sid);
  check(tOpen && closed && swiped, `R38 "t" opens Today, Escape closes it, a right swipe ticks a task (${tOpen}, ${closed}, ${swiped})`);
  await p.evaluate((id) => window.__life.store.remove(id), sid); await p.evaluate(() => window.__life.ui.closeSheet()); await p.waitForTimeout(500);
}
// R37 · the interface in Hebrew, right to left; and back to English.
{
  await p.tap("#menuBtn"); await p.waitForTimeout(300); await p.tap('#menu [data-act="lang"]'); await p.waitForTimeout(500);
  const he = await p.evaluate(() => ({ dir: document.documentElement.dir, pill: document.querySelector(".pill.today")?.innerText || "", ph: document.getElementById("capInput").placeholder, label: [...document.querySelectorAll(".lbl .nm")].map((x) => x.textContent) }));
  await p.evaluate(() => window.__life.ui.openSheet("today")); await p.waitForTimeout(400);
  await p.screenshot({ path: `${out}/v-hebrew.png` });
  await p.evaluate(() => window.__life.ui.closeSheet()); await p.waitForTimeout(400);
  await p.tap("#menuBtn"); await p.waitForTimeout(300); await p.tap('#menu [data-act="lang"]'); await p.waitForTimeout(400);
  const en = await p.evaluate(() => document.documentElement.dir);
  check(he.dir === "rtl" && /היום/.test(he.pill) && /תיק/.test(he.ph) && he.label.includes("ניירת") && en === "ltr", `R37 the menu switches to Hebrew (right to left) and back (${he.pill.replace(/\s+/g, " ")}, ${he.label.join(", ")})`);
}
// R41 · Shopping is a district; R42 · categories can be renamed, and a new one gets the free block after the city rebuilds.
{
  const has = (await p.evaluate(() => window.__life.districts())).some((d) => d.id === "shopping");
  await p.tap("#menuBtn"); await p.tap('#menu [data-act="categories"]'); await p.waitForTimeout(300);
  await p.fill('#sheetBody form.catrow[data-cat="work"] input', "Job"); await p.press('#sheetBody form.catrow[data-cat="work"] input', "Enter"); await p.waitForTimeout(300);
  const renamed = await p.evaluate(() => window.__life.store.get("work").title);
  await p.screenshot({ path: `${out}/v-categories.png` });
  await p.fill("#catAddForm input", "Hobbies"); await p.press("#catAddForm input", "Enter");
  await p.waitForFunction(() => window.__life?.ready && window.__life.districts().length === 9, null, { timeout: 180000 }).catch(() => {});
  await p.waitForTimeout(800);
  const ds = await p.evaluate(() => window.__life.districts().map((d) => d.id)), names = await p.evaluate(() => [...document.querySelectorAll(".lbl .nm")].map((x) => x.textContent));
  await p.screenshot({ path: `${out}/v-newcat.png` });
  check(has && renamed === "Job" && ds.length === 9 && names.includes("Hobbies") && names.includes("Job"), `R41/R42 Shopping is on the map; renaming and adding a category work (${names.join(", ")})`);
  await p.evaluate(() => window.__life.store.update("work", { title: "Work" }));
}
// R43 · the flag opens the Goals Board: a done-state sentence becomes a drawn card with a countdown and one first step.
{
  await p.evaluate(() => window.__life.ui.closeSheet()); await p.waitForTimeout(200);
  const flag = await p.isVisible("#goalsBtn");
  await p.click("#goalsBtn"); await p.waitForTimeout(300);
  const opened = (await p.textContent("#sheetTitle")).includes("Goals");
  await p.fill("#goalForm input", "the box is in storage"); await p.press("#goalForm input", "Enter"); await p.waitForTimeout(250);
  const refused = await p.evaluate(() => window.__life.goals().open.length === 0);
  await p.fill("#goalForm input", "עד יום שבת בערב הארגז יהיה במחסן"); await p.press("#goalForm input", "Enter"); await p.waitForTimeout(300);
  await p.fill("#goalForm input", "עד מחר בבוקר יש לי שוקולד חדש במקרר"); await p.press("#goalForm input", "Enter"); await p.waitForTimeout(300);
  const cards = await p.evaluate(() => [...document.querySelectorAll(".gcard .goalart")].map((x) => x.dataset.object + "/" + x.dataset.scene));
  const stepInput = p.locator(".gstepform input[name=t]").first();
  await stepInput.fill("לקנות בסופר בדרך הביתה"); await p.locator(".gstepform input[name=at]").first().fill("18:30"); await stepInput.press("Enter"); await p.waitForTimeout(300);
  const stepShown = await p.evaluate(() => [...document.querySelectorAll(".gcard .gmain span")].some((x) => x.textContent.includes("לקנות בסופר")));
  await p.locator("[data-act=gstart]").first().click(); await p.waitForTimeout(250);
  const started = await p.isVisible(".gstarted");
  await p.screenshot({ path: `${out}/v-goals.png` });
  await p.locator("[data-act=gdone]").first().click(); await p.waitForTimeout(600);
  const B = await p.evaluate(() => { const b = window.__life.goals(); return { open: b.open.length, done: b.done.length }; });
  const strip = await p.isVisible(".gwon .gth");
  await p.screenshot({ path: `${out}/v-goals-done.png` });
  check(flag && opened && refused && cards.includes("box/storage") && cards.includes("chocolate/fridge") && stepShown && started && B.open === 1 && B.done === 1 && strip,
    `R43 Goals Board: flag opens it, sentences become drawn cards, first step, Started and Done (${cards.join(", ")}; open ${B.open}, done ${B.done})`);
  await p.evaluate(() => window.__life.ui.closeSheet());
}
// R44 · plan backward on a goal; R45 · the stuck questions; dark high-contrast colours by default, "faded" in the menu.
{
  const theme0 = await p.evaluate(() => window.__life.theme());
  const id = await p.evaluate(() => { const s = window.__life.store; const r = s.addGoal("by Tuesday evening the box is in storage"); s.setGoalStep(r.id, "Tape the box", "00:01"); return r.id; });
  await p.click("#goalsBtn"); await p.waitForTimeout(300);
  const banner = await p.isVisible(`.gcard[data-goal="${id}"] .gstuck`);
  await p.click(`[data-act=gopen][data-id="${id}"]`); await p.waitForTimeout(300);
  for (const v of ["The box is in the car", "The key is in my bag"]) { await p.fill("#gPlanForm input[name=v]", v); await p.click("#gPlanForm button[name=add]"); await p.waitForTimeout(250); }
  const stations = await p.evaluate(() => [...document.querySelectorAll(".gpath .gst:not(.goal):not(.now) b")].map((x) => x.textContent));
  await p.locator("[data-act=gst]").last().click(); await p.waitForTimeout(400);
  await p.fill("#gObstForm input[name=a]", "I'm tired on Saturday"); await p.fill("#gObstForm input[name=b]", "I only load the car"); await p.click("#gObstForm .chip"); await p.waitForTimeout(250);
  await p.screenshot({ path: `${out}/v-goal-path.png` });
  await p.click("[data-act=gstuck]"); await p.waitForTimeout(250);
  await p.click("[data-act=gans][data-a=missing]"); await p.waitForTimeout(250);
  await p.fill("#gansForm input", "Buy tape"); await p.press("#gansForm input", "Enter"); await p.waitForTimeout(300);
  const g = await p.evaluate((id) => window.__life.store.get(id).goal, id);
  await p.click("[data-act=gstuck]"); await p.waitForTimeout(250);
  await p.click("[data-act=gstake][data-k=hard]"); await p.waitForTimeout(200);
  await p.screenshot({ path: `${out}/v-goal-stuck.png` });
  const stakes = await p.evaluate((id) => window.__life.store.get(id).goal.stakes, id);
  check(banner && stations.join("|") === "The box is in the car|The key is in my bag" && g.path.length === 3 && g.path[0].title === "Tape the box" && g.step.title === "Buy tape" && g.obstacle?.then === "I only load the car" && g.path.some((x) => x.done) && stakes === "hard",
    `R44/R45 plan backward, tick a station, if–then plan, stuck answer adds a step before, stakes (${stations.join(" → ")}; step "${g.step.title}")`);
  await p.evaluate(() => window.__life.ui.closeSheet());
  await p.click("#menuBtn"); await p.click('#menu [data-act="theme"]'); await p.waitForTimeout(200);
  const theme1 = await p.evaluate(() => [window.__life.theme(), localStorage.getItem("life-theme"), getComputedStyle(document.documentElement).getPropertyValue("--ink").trim()]);
  await p.click("#menuBtn"); await p.click('#menu [data-act="theme"]'); await p.waitForTimeout(200);
  const theme2 = await p.evaluate(() => window.__life.theme()); await p.keyboard.press("Escape");
  check(theme0 === "contrast" && theme1[0] === "faded" && theme1[1] === "faded" && theme1[2] === "#fff7ec" && theme2 === "contrast", `colours: dark high contrast by default, "faded" from the menu and back (${theme0} → ${theme1[0]} → ${theme2})`);
}
// R51 · the activity log and raw inputs; R52 · my week & memory, from the menu.
{
  await p.evaluate(() => window.__life.ui.closeSheet());
  await p.fill("#capInput", "לשלם ארנונה עד יום ראשון"); await p.press("#capInput", "Enter"); await p.waitForTimeout(250);
  await p.click("#menuBtn"); await p.click('#menu [data-act="profile"]'); await p.waitForTimeout(300);
  const f = p.locator('.pfadd[data-k="focusTimes"]');
  for (const d of ["0", "1", "2"]) await f.locator(`[data-d="${d}"]`).click();
  await f.locator("input[name=from]").fill("07:00"); await f.locator("input[name=to]").fill("10:00"); await f.locator("button.chip:not([data-act])").click(); await p.waitForTimeout(300);
  await p.locator("#pfWork input[name=from]").fill("08:30"); await p.locator("#pfWork button.chip:not([data-act])").click(); await p.waitForTimeout(300);
  await p.screenshot({ path: `${out}/v-profile.png` });
  const prof = await p.evaluate(() => window.__life.store.profile());
  await p.evaluate(() => window.__life.ui.closeSheet()); await p.click("#menuBtn"); await p.click('#menu [data-act="journal"]'); await p.waitForTimeout(300);
  const rows = await p.evaluate(() => document.querySelectorAll(".jrow").length);
  await p.click('[data-jtab="inputs"]'); await p.waitForTimeout(250);
  const inputs = await p.evaluate(() => [...document.querySelectorAll(".jrow .jt")].map((x) => x.textContent));
  await p.screenshot({ path: `${out}/v-journal.png` });
  const J = await p.evaluate(() => { const j = window.__life.store.journal(); return { n: j.length, prof: j.filter((e) => e.op === "profile").length, dev: window.__life.store.device(), allTagged: j.every((e) => e.at && e.device && e.by) }; });
  const saved = await p.evaluate(async () => { await window.__life.flush(); return true; });
  check(prof.focusTimes[0]?.from === "07:00" && prof.workWeek.from === "08:30" && rows > 5 && inputs.includes("לשלם ארנונה עד יום ראשון") && J.prof >= 2 && J.allTagged && /^(web|phone)-/.test(J.dev) && saved,
    `R51/R52 my week saves, every action is time-tagged with device and who, raw inputs kept (${J.n} actions, device ${J.dev})`);
  await p.evaluate(() => window.__life.ui.closeSheet());
}
// R53/R54 · "Sync & devices" opens; nothing talks to the sync server until the owner turns sync on.
{
  const calls = []; p.on("request", (r) => { if (r.url().includes("supabase")) calls.push(r.url()); });
  await p.evaluate(() => window.__life.ui.closeSheet()); await p.click("#menuBtn"); await p.click('#menu [data-act="devices"]'); await p.waitForTimeout(400);
  const on = await p.isVisible('[data-act="dvon"]'), lost = await p.isVisible(".dvlost");
  await p.screenshot({ path: `${out}/v-sync-off.png` });
  check(on && lost && calls.length === 0, `R53/R54 Sync & devices offers "Turn on sync" and contacts no server before that (${calls.length} calls)`);
  await p.evaluate(() => window.__life.ui.closeSheet());
}
// R57 · on a narrow phone in Hebrew the whole top bar fits on screen, the menu opens under its
// button, and a tap outside the open menu closes it (without opening what was under the tap).
{
  const nctx = await b.newContext({ ...devices["Pixel 7"], viewport: { width: 360, height: 760 }, deviceScaleFactor: 1, timezoneId: "Asia/Jerusalem" });
  await nctx.addInitScript(() => { try { localStorage.setItem("life-lang", "he"); } catch (e) {} });
  const n = await nctx.newPage(); n.on("pageerror", (e) => errs.push("narrow: " + e.message));
  await n.goto(base + "&notoday");
  const splashVer = await n.waitForFunction(() => document.getElementById("splashVer")?.textContent, null, { timeout: 60000 }).then((h) => h.jsonValue()).catch(() => "");
  await n.waitForFunction(() => window.__life?.ready, null, { timeout: 180000 }); await n.waitForTimeout(500);
  const box = await n.evaluate(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(); return { hud: [r("hudMain").left, r("hudMain").right], btn: [r("menuBtn").left, r("menuBtn").right], sync: [r("syncBtn").left, r("syncBtn").right, r("syncBtn").width], vw: innerWidth }; });
  // R63 · on a phone the level text has its own row above the buttons and is not cut.
  const top = await n.evaluate(() => { const nm = document.getElementById("lvlName"), m = document.getElementById("menuBtn"); return { full: nm.scrollWidth <= nm.clientWidth + 1, above: nm.getBoundingClientRect().bottom <= m.getBoundingClientRect().top + 2, text: nm.textContent }; });
  check(top.full && top.above, `R63 phone top row: "${top.text}" shown whole (${top.full}) above the buttons (${top.above})`);
  // R61 · the splash shows the version; the sync button sits in the top bar and, with sync off, opens Sync & devices.
  const ver = (readFileSync(new URL("../app/app.js", import.meta.url), "utf8").match(/VERSION = "([^"]+)"/) || [])[1];
  await n.click("#syncBtn"); await n.waitForTimeout(600);
  const syncSheet = await n.evaluate(() => !document.getElementById("sheet").hidden && document.getElementById("sheetTitle")?.textContent);
  await n.screenshot({ path: `${out}/v-sync-btn.png` });
  await n.keyboard.press("Escape"); await n.evaluate(() => window.__life.closeSheet?.()); await n.waitForTimeout(400);
  check(splashVer.replace(/ · web$/, "") === "v" + ver && box.sync[2] > 20 && box.sync[0] >= 0 && box.sync[1] <= box.vw && !!syncSheet,
    `R61 splash shows ${splashVer} (app ${ver}); sync button in the top bar ${Math.round(box.sync[0])}–${Math.round(box.sync[1])}, with sync off it opens "${syncSheet}"`);
  await n.click("#menuBtn"); await n.waitForTimeout(400);
  const opened = await n.isVisible("#menu");
  const menu = await n.evaluate(() => { const r = document.getElementById("menu").getBoundingClientRect(); return [r.left, r.right]; });
  await n.screenshot({ path: `${out}/v-narrow-menu.png` });
  await n.mouse.click(180, 600); await n.waitForTimeout(400);
  const closed = await n.isHidden("#menu"), sheetStayedClosed = await n.isHidden("#sheet");
  check(opened && menu[1] - menu[0] > 150 && box.hud[0] >= 0 && box.hud[1] <= box.vw && box.btn[0] >= 0 && menu[0] >= 0 && menu[1] <= box.vw && closed && sheetStayedClosed,
    `R57 narrow Hebrew phone: top bar ${Math.round(box.hud[0])}–${Math.round(box.hud[1])} of ${box.vw}, menu ${Math.round(menu[0])}–${Math.round(menu[1])}, closes on an outside tap (${closed})`);
  await nctx.close();
}
// R59 · a task with a clock time; the edit form shows time and "alarm"; on a computer the page sounds it at that minute.
{
  await p.evaluate(() => window.__life.ui.closeSheet());
  const hm = await p.evaluate(() => { const d = new Date(Date.now() + 60000); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); });
  await p.fill("#capInput", `בדיקת שעון היום ב-${hm}`); await p.press("#capInput", "Enter"); await p.waitForTimeout(300);
  const id = await p.evaluate(() => { const s = window.__life.store; const n = s.all().filter((x) => x.title === "בדיקת שעון").pop(); s.place(n.id, "home"); return n.id; });
  await p.evaluate((id) => window.__life.ui.openEditor(id), id); await p.waitForTimeout(300);
  await p.selectOption("#edRemind", "alarm"); await p.waitForTimeout(150);
  const form = await p.evaluate(() => ({ time: document.getElementById("edTime").value, kind: document.getElementById("edRemind").value, help: !document.getElementById("edAlarmHelp").hidden }));
  await p.screenshot({ path: `${out}/v-alarm-edit.png` });
  await p.click("#edSave"); await p.waitForTimeout(300);
  const saved = await p.evaluate((id) => { const n = window.__life.store.get(id); return [n.time, n.remind]; }, id);
  await p.waitForFunction(() => /⏰|שעון מעורר|Alarm/.test(document.getElementById("toast")?.textContent || ""), null, { timeout: 140000 }).catch(() => {});
  const rang = await p.evaluate(() => document.getElementById("toast")?.textContent || "");
  await p.screenshot({ path: `${out}/v-alarm-ring.png` });
  await p.mouse.click(200, 300); // stops the chimes
  check(form.time === hm && form.kind === "alarm" && form.help && saved[0] === hm && saved[1] === "alarm" && /בדיקת שעון/.test(rang),
    `R59 a task at ${hm} with an alarm: the form shows the time, and the page rings at that minute ("${rang}")`);
}
// R60 · connect goals and tasks: the picker suggests by words and day, a line drawn on the map links,
// a tap on a line unlinks, and Today marks a task that affects a goal with a price.
{
  const lc = await b.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 1, timezoneId: "Asia/Jerusalem" });
  await lc.addInitScript(() => { try { localStorage.setItem("life-lang", "he"); } catch (e) {} });
  const q = await lc.newPage(); q.on("pageerror", (e) => errs.push("link: " + e.message));
  await q.goto(base + "&notoday"); await q.waitForFunction(() => window.__life?.ready, null, { timeout: 180000 }); await q.waitForTimeout(500);
  const ids = await q.evaluate(() => {
    const s = window.__life.store, day = new Date(Date.now() + 864e5), iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
    const g = s.addGoal("עד מחר בערב בחרתי פריט מהרשימה של הכיתה").id; s.setStakes(g, "hard");
    const a = s.add({ type: "task", title: "לבדוק בקבוצת הכיתה בוואטסאפ מה נשאר", parent: "family", due: iso });
    const b2 = s.add({ type: "task", title: "לכתוב בקבוצה איזה פריט בחרנו", parent: "family", due: iso });
    const c = s.add({ type: "task", title: "להחליף נורה בסלון", parent: "home" });
    return { g, a, b: b2, c };
  });
  await q.evaluate(() => window.__life.openGoals()); await q.waitForTimeout(300);
  await q.click(`[data-act=glink][data-id="${ids.g}"]`); await q.waitForTimeout(300);
  const pre = await q.evaluate(() => [...document.querySelectorAll(".lrow.on")].map((x) => x.dataset.id));
  await q.screenshot({ path: `${out}/v-link-picker.png` });
  await q.click(`.lrow[data-id="${ids.b}"]`); await q.waitForTimeout(150); // keep only the first suggestion
  await q.click("[data-act=ldo]"); await q.waitForTimeout(300);
  const afterPick = await q.evaluate((g) => window.__life.store.get(g).goal.links, ids.g);
  await q.click("[data-act=gmap]"); await q.waitForTimeout(500);
  const dot = async (sel) => { const r = await q.locator(sel).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  await q.locator(`[data-task="${ids.c}"]`).scrollIntoViewIfNeeded(); await q.waitForTimeout(300);
  const [gx, gy] = await dot(`[data-dot=g][data-id="${ids.g}"]`), [tx, ty] = await dot(`[data-dot=t][data-id="${ids.c}"]`);
  await q.mouse.move(gx, gy); await q.mouse.down(); await q.mouse.move((gx + tx) / 2, (gy + ty) / 2, { steps: 6 }); await q.mouse.move(tx, ty, { steps: 6 }); await q.mouse.up();
  await q.waitForTimeout(500);
  const afterDrag = await q.evaluate((g) => window.__life.store.get(g).goal.links, ids.g);
  await q.waitForFunction(() => document.querySelectorAll("#gmlines .gmhit[data-sug='0']").length >= 2, null, { timeout: 8000 }).catch(() => {}); // the redraw waits for a frame; the test renderer is slow
  const lines = await q.evaluate(() => document.querySelectorAll("#gmlines .gmhit[data-sug='0']").length);
  await q.screenshot({ path: `${out}/v-link-map.png` });
  await q.evaluate((c) => { const h = [...document.querySelectorAll("#gmlines .gmhit")].find((x) => x.dataset.t === c && x.dataset.sug === "0"); h.dispatchEvent(new MouseEvent("click", { bubbles: true })); }, ids.c); await q.waitForTimeout(400);
  const afterTap = await q.evaluate((g) => window.__life.store.get(g).goal.links, ids.g);
  await q.evaluate(() => window.__life.ui.closeSheet()); await q.evaluate(() => window.__life.ui.openSheet("today")); await q.waitForTimeout(400);
  const badge = await q.evaluate(() => [...document.querySelectorAll(".gaff.hard")].map((x) => x.textContent).join(" | "));
  await q.screenshot({ path: `${out}/v-link-today.png` });
  check(pre.includes(ids.a) && pre.includes(ids.b) && !pre.includes(ids.c) && afterPick.includes(ids.a) && !afterPick.includes(ids.b) && afterDrag.includes(ids.c) && lines >= 2 && !afterTap.includes(ids.c) && /הרשימה של הכיתה/.test(badge),
    `R60 link by picker (${afterPick.length}), by drawing a line (${afterDrag.length} links, ${lines} lines), unlink by tapping it (${afterTap.length}); Today: "${badge}"`);
  await lc.close();
}
// R19 · the data lives in IndexedDB and survives a reload.
{
  const before = await p.evaluate(async () => { await window.__life.flush(); return { st: window.__life.storage(), n: window.__life.store.all().length, xp: window.__life.store.xp(), j: window.__life.store.journal().length }; });
  await p.reload(); await p.waitForFunction(() => window.__life?.ready, null, { timeout: 120000 });
  const afterR = await p.evaluate(() => ({ n: window.__life.store.all().length, xp: window.__life.store.xp(), j: window.__life.store.journal().length }));
  const st1 = await p.evaluate(() => window.__life.storage());
  check(st1.status?.ok && st1.status?.at && !st1.status?.stale, `R66 save status after a reload: "${st1.text}"`);
  check(before.st.kind === "indexeddb" && afterR.n === before.n && afterR.xp === before.xp && afterR.j === before.j, `R19 data is in IndexedDB and survives a reload (${before.st.kind}, ${before.n} → ${afterR.n} items, log ${before.j} → ${afterR.j}, XP ${before.xp} → ${afterR.xp})`);
}
// R39 · a computer opens with enhanced graphics (not blank, state signs still work); a phone stays light.
{
  const phoneQ = await p.evaluate(() => window.__life.quality());
  const dctx = await b.newContext({ viewport: { width: 1280, height: 800 } }); const d = await dctx.newPage();
  d.on("pageerror", (e) => errs.push("desktop: " + e.message));
  await d.goto(base); await d.waitForFunction(() => window.__life?.ready, null, { timeout: 180000 }); await d.waitForTimeout(800);
  const dq = await d.evaluate(() => window.__life.quality());
  const lid = await d.evaluate(() => window.__life.store.add({ type: "task", title: "Late form", parent: "paperwork", due: "2020-01-01" })); await d.waitForTimeout(500);
  const signs = await d.evaluate(() => window.__life.moods().paperwork.signs);
  await d.screenshot({ path: `${out}/v-desktop.png` });
  const many = await colours(d);
  const menuItem = await d.evaluate(() => !document.querySelector('#menu [data-act="quality"]').hidden);
  check(phoneQ === "light" && dq === "enhanced" && signs === "overdue" && many > 40 && menuItem, `R39 a computer gets enhanced graphics with a switch, a phone stays light (phone ${phoneQ}, desktop ${dq}, signs ${signs}, ${many} colours)`);
  await dctx.close();
}
// R86 · a web address in an item's name opens when tapped (and does not open the editor); the name box grows.
{
  const id = await p.evaluate(() => { window.__opened = []; window.__open0 = window.open; window.open = (u) => { window.__opened.push(u); };
    return window.__life.store.add({ type: "task", title: "Fill the form at https://www.gov.il/he/service/a-very-long-form-address-for-testing before Thursday and send a copy to school", parent: "paperwork" }); });
  await p.evaluate(() => window.__life.ui.openSheet("paperwork")); await p.waitForTimeout(500);
  await p.locator(".item .t .ulink").first().click(); await p.waitForTimeout(250);
  const opened = await p.evaluate(() => window.__opened), editorOpen = await p.evaluate(() => !document.getElementById("editor").hidden);
  await p.evaluate((id) => window.__life.ui.openEditor(id), id); await p.waitForTimeout(300);
  const h = await p.evaluate(() => document.getElementById("edTitle").offsetHeight);
  await p.click("#edCancel"); await p.evaluate(() => { window.open = window.__open0; window.__life.ui.closeSheet(); });
  check(opened[0] === "https://www.gov.il/he/service/a-very-long-form-address-for-testing" && !editorOpen && h > 60, `R86 a link in an item opens (${opened[0]}), the editor stays shut (${!editorOpen}), the name box grows to ${h}px`);
}
// R89 · a task ticked by mistake comes back with "Undo", with its points.
{
  const id = await p.evaluate(() => window.__life.store.add({ type: "task", title: "Undo me please", parent: "work", due: "2026-12-05" }));
  await p.evaluate(() => window.__life.ui.openSheet("work")); await p.waitForTimeout(500);
  const xp0 = await p.evaluate(() => window.__life.store.xp());
  await p.click(`.check[data-id="${id}"]`); await p.waitForTimeout(500);
  const doneNow = await p.evaluate((id) => window.__life.store.get(id).done, id), toastTxt = await p.evaluate(() => document.getElementById("toast").textContent);
  await p.click("#toast button"); await p.waitForTimeout(400);
  const after = await p.evaluate((id) => ({ done: window.__life.store.get(id).done, xp: window.__life.store.xp() }), id);
  await p.evaluate(() => window.__life.ui.closeSheet());
  check(doneNow && /Undo me please/.test(toastTxt) && !after.done && after.xp === xp0, `R89 tick then Undo: done ${doneNow} → ${after.done}, XP ${xp0} → ${after.xp} ("${toastTxt.trim()}")`);
}
// R93 stage 1 · the "For Claude" sheet: write a note, it shows with ✦; an item marked in the editor joins it; "Handled" takes it out.
{
  await p.evaluate(() => window.__life.ui.closeSheet?.());
  await p.tap("#menuBtn"); await p.waitForTimeout(300); await p.tap('#menu [data-act="forclaude"]'); await p.waitForTimeout(400);
  await p.fill("#claudeForm input", "check the Isracard number"); await p.press("#claudeForm input", "Enter"); await p.waitForTimeout(400);
  const one = await p.evaluate(() => [...document.querySelectorAll("#sheetBody .item .t")].map((x) => x.textContent));
  const tid = await p.evaluate(() => window.__life.store.add({ type: "task", title: "Call the bank", parent: "money" }));
  await p.evaluate((id) => window.__life.ui.openEditor(id), tid); await p.waitForTimeout(300);
  await p.check("#edClaude"); await p.click("#edSave"); await p.waitForTimeout(300);
  await p.evaluate(() => window.__life.ui.openSheet("claude")); await p.waitForTimeout(400);
  const two = await p.evaluate(() => document.querySelectorAll("#sheetBody .item").length);
  await p.screenshot({ path: `${out}/v-forclaude.png` });
  await p.click(`[data-act=unclaude][data-id="${tid}"]`); await p.waitForTimeout(300);
  const left = await p.evaluate(() => document.querySelectorAll("#sheetBody .item").length);
  await p.evaluate(() => window.__life.ui.closeSheet());
  check(one.some((x) => x.includes("✦") && x.includes("Isracard")) && two === 2 && left === 1, `R93 For Claude: a note with ✦ (${one[0]}), an item marked in the editor joins (${two}), Handled takes it out (${left})`);
}
// R93 stage 2 · Claude's suggestions: shown in the For Claude sheet; Accept applies it (logged as by claude), a delete asks first.
{
  await p.route(/supabase\.co/, (r) => r.abort()); p.once("dialog", (d) => d.accept());
  const r = await p.evaluate(async () => {
    const L = window.__life, s = L.store; localStorage.setItem("life-sync", "on");
    const a = s.add({ type: "note", title: "call the card company", parent: "bag", forClaude: true }), n = s.add({ type: "task", title: "Old duplicate", parent: "paperwork" });
    const list = [{ op: "update", id: a, fields: { type: "task", due: "2026-12-09", parent: "money" }, why: "number found", sid: "s1" }, { op: "delete", id: n, why: "duplicate", sid: "s2" }];
    const answered = []; L.sync.suggestions = async () => list.filter((x) => !answered.includes(x.sid)); L.sync.answer = async (sid) => { answered.push(sid); };
    L.ui.openSheet("claude"); await new Promise((res) => setTimeout(res, 700)); return { a, n, cards: document.querySelectorAll(".sgbox .sg").length };
  });
  await p.click('[data-act=sgok][data-i="0"]'); await p.waitForTimeout(700);
  await p.click('[data-act=sgok][data-i="0"]'); await p.waitForTimeout(700); // now the delete, confirmed in the dialog
  const after = await p.evaluate(({ a, n }) => ({ a: window.__life.store.get(a), gone: !window.__life.store.get(n), by: window.__life.store.journal().at(-1).by, left: document.querySelectorAll(".sgbox .sg").length }), r);
  await p.evaluate(() => { localStorage.removeItem("life-sync"); window.__life.ui.closeSheet(); }); await p.unroute(/supabase\.co/);
  check(r.cards === 2 && after.a.type === "task" && after.a.parent === "money" && after.gone && after.by === "claude" && after.left === 0, `R93 suggestions: ${r.cards} shown, accepted update (${after.a.type}, ${after.a.parent}), confirmed delete (${after.gone}), logged by ${after.by}`);
}
// R94 · where I am and today's focus (clock fixed to Friday 09:40 in Israel): morning card, focus in the 2D city, place/energy, template editor, day off.
{
  const fc = await b.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 1, timezoneId: "Asia/Jerusalem", locale: "he-IL" });
  await fc.clock.setFixedTime(new Date("2026-12-11T09:40:00+02:00")); await fc.addInitScript(() => { if (!sessionStorage.getItem("r94")) { sessionStorage.setItem("r94", "1"); localStorage.setItem("life-city", "2d"); localStorage.setItem("life-morning-card", "on"); } });
  const q = await fc.newPage(); q.on("pageerror", (e) => errs.push("R94 " + e.message));
  await q.goto(base.replace("?city=3d", "")); await q.waitForFunction(() => window.__life?.ready, null, { timeout: 120000 }); await q.waitForTimeout(300);
  const m = await q.evaluate(() => ({ shown: !document.getElementById("morning").hidden, text: document.getElementById("morning").textContent }));
  await q.screenshot({ path: `${out}/v-r94-morning.png` });
  await q.click("#toCity"); await q.waitForTimeout(300);
  const cards = () => q.evaluate(() => Object.fromEntries([...document.querySelectorAll(".c2d")].map((e) => [e.dataset.c2, e.classList.contains("focus") ? "focus" : e.classList.contains("sink") ? "sink" : ""])));
  const c1 = await cards(); await q.screenshot({ path: `${out}/v-r94-city.png` });
  await q.click("#hereChip"); await q.click('#herePop [data-energy="tired"]'); await q.click("#herePop [data-close]");
  const here = await q.evaluate(() => window.__life.here());
  await q.click("#planOpen"); await q.waitForTimeout(200);
  await q.locator('#planIn input[data-bi="0"][data-f="to"]').fill("09:30"); await q.locator('#planIn input[data-bi="1"][data-f="from"]').fill("09:30");
  await q.click("#planIn [data-psave]"); await q.waitForTimeout(200);
  const c2 = await cards(), saved = await q.evaluate(() => window.__life.store.profile().dayPlan.days[5][1].from);
  await q.evaluate(() => { localStorage.removeItem("life-morning"); window.__life.showScreen("qc"); }); await q.reload(); await q.waitForFunction(() => window.__life?.ready, null, { timeout: 120000 });
  await q.click('#morning [data-mo="off"]'); await q.waitForTimeout(200);
  const off = await q.evaluate(() => ({ f: window.__life.focus(), card: !document.getElementById("morning").hidden }));
  await q.evaluate(() => { localStorage.removeItem("life-morning"); localStorage.removeItem("life-morning-card"); window.__life.showScreen("qc"); }); await q.reload(); await q.waitForFunction(() => window.__life?.ready, null, { timeout: 120000 });
  const dflt = await q.evaluate(() => document.getElementById("morning").hidden);
  await fc.close();
  check(m.shown && /סידורים/.test(m.text), `R94 the morning card shows Friday's plan from the template (${m.shown})`);
  check(["paperwork", "money", "shopping"].every((id) => c1[id] === "focus") && ["work", "health", "family", "studies", "home"].every((id) => c1[id] === "sink"), `R94 09:40 Friday: errands districts in focus, the others sink (${JSON.stringify(c1)})`);
  check(here.energy === "tired" && !here.guessed, `R94 place and energy picked in two taps (${JSON.stringify(here)})`);
  check(saved === "09:30" && c2.health === "focus" && c2.paperwork === "sink", `R94 the template editor moves the block: at 09:40 it is rest time now (${JSON.stringify(c2)})`);
  check(off.f.off && off.f.districts.length === 0 && !off.card, `R94 "Day off" from the morning card clears the focus for today (${JSON.stringify(off.f.districts)})`);
  check(dflt, `0.24.2 the morning card is off by default (owner 21.12); hidden: ${dflt}`);
}
// R95 · the app opens on quick capture with no GPU; lines become items; ✦ marks them for Claude; the 2D city never asks for the GPU.
{
  const plain = base.replace("?city=3d", "");
  const q = await ctx.newPage(); q.on("pageerror", (e) => errs.push("R95 " + e.message));
  await q.goto(plain + "?notoday"); await q.waitForFunction(() => window.__life?.ready, null, { timeout: 120000 });
  const s0 = await q.evaluate(() => ({ screen: window.__life.screen(), gpu: window.__life.gpuStarted(), sheet: !document.getElementById("sheet").hidden, qc: !document.getElementById("qc").hidden }));
  await q.fill("#qcText", "call the dentist tomorrow\n\nbuy batteries"); await q.click("#qcClaude"); await q.click("#qcSave"); await q.waitForTimeout(300);
  const s1 = await q.evaluate(() => { const L = window.__life.store.all(); const a = L.find((n) => /^call the dentist/i.test(n.title)), b = L.find((n) => /^buy batteries$/i.test(n.title)); return { a: !!a?.forClaude && !!a?.due, b: !!b?.forClaude, empty: document.getElementById("qcText").value === "" }; });
  await q.screenshot({ path: `${out}/v-r95-capture.png` });
  const s1b = await q.evaluate(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(), t = r("qcDone"); const hit = (y) => !(t.right <= y.left || y.right <= t.left || t.bottom <= y.top || y.bottom <= t.top); return { covers: ["qcCard"].filter((id) => hit(r(id))), inside: t.bottom <= innerHeight, shown: !document.getElementById("qcDone").hidden }; });
  await q.focus("#qcText"); await q.setViewportSize({ width: 412, height: 520 }); await q.waitForTimeout(200); // the keyboard takes the lower part of the screen
  const s1c = await q.evaluate(() => { const r = (id) => document.querySelector(`#${id} .wl`).getBoundingClientRect(), box = document.getElementById("qcCard").getBoundingClientRect(); return { typing: document.body.classList.contains("qc-typing"), others: ["toCity", "qcMenu", "qcCam", "qcImgs", "qcScan", "qcMarkW"].filter((id) => !document.getElementById(id).hidden), save: Math.round(r("qcSave").bottom), mic: Math.round(r("qcMic").bottom), h: innerHeight, boxTop: Math.round(box.top), below: r("qcSave").top >= box.bottom - 2 && r("qcMic").top >= box.bottom - 2 }; });
  await q.screenshot({ path: `${out}/v-r95-typing.png` });
  await q.fill("#qcText", "one more"); await q.click("#qcSave"); await q.waitForTimeout(200);
  const s1d = await q.evaluate(() => ({ focused: document.activeElement?.id, saved: window.__life.store.all().some((n) => /^one more$/i.test(n.title)) }));
  await q.evaluate(() => document.activeElement.blur()); await q.setViewportSize({ width: 412, height: 915 }); await q.waitForTimeout(300);
  check(s1b.shown && s1b.inside && s1b.covers.length === 0, `R95/R98 the after-save card does not cover the box (${JSON.stringify(s1b)})`);
  check(s1c.typing && !s1c.others.length && s1c.boxTop <= 20 && s1c.below && s1c.save <= s1c.h && s1c.mic <= s1c.h && s1d.saved && s1d.focused === "qcText", `R109 typing: the ellipse goes up and only Save and Speak stay, above the keyboard; Save keeps the keyboard up (${JSON.stringify({ ...s1c, ...s1d })})`);
  // R96 · capture stands alone (no top bar, no bottom bar); one big button to the 2D city, one big button back
  const v0 = await q.evaluate(() => { const r = document.querySelector("#toCity .wl").getBoundingClientRect(); return { hud: getComputedStyle(document.getElementById("hud")).display, nav: !!document.getElementById("qnav"), top: Math.round(r.top), label: document.querySelector("#toCity .wt").textContent.trim(), back: getComputedStyle(document.getElementById("backQc")).display, hit: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest("button")?.id }; });
  await q.click("#toCity"); await q.waitForTimeout(300);
  const v1 = await q.evaluate(() => { const r = document.getElementById("backQc").getBoundingClientRect(); return { screen: window.__life.screen(), gpu: window.__life.gpuStarted(), shown: r.height > 0 && getComputedStyle(document.getElementById("backQc")).display !== "none", inside: r.bottom <= innerHeight && r.top >= 0, h: Math.round(r.height) }; });
  await q.screenshot({ path: `${out}/v-r96-city2d.png` });
  await q.click('#c2seg [data-cm="3d"]'); await q.waitForFunction(() => window.__life.looping(), null, { timeout: 120000 });
  const v2 = await q.evaluate(() => { const a = document.getElementById("backQc").getBoundingClientRect(), d = document.getElementById("dock").getBoundingClientRect(), c = document.getElementById("viewCtl").getBoundingClientRect(); const hit = (x, y) => !(x.right <= y.left || y.right <= x.left || x.bottom <= y.top || y.bottom <= x.top); return { shown: a.height > 0, dock: hit(a, d), ctl: hit(a, c) }; });
  await q.screenshot({ path: `${out}/v-r96-city3d.png` });
  await q.click("#backQc"); await q.waitForTimeout(300);
  const v3 = await q.evaluate(() => ({ screen: window.__life.screen(), looping: window.__life.looping() }));
  check(v0.hud === "none" && !v0.nav && v0.top < 300 && v0.hit === "toCity" && /לעיר|city/i.test(v0.label) && v0.back === "none", `R96/R109 capture stands alone: no top bar, no bottom bar; the top wedge goes to the city (${JSON.stringify(v0)})`);
  check(v1.screen === "c2" && !v1.gpu && v1.shown && v1.inside && v1.h >= 44, `R96 "to the city" opens the 2D city (no GPU) with a big "back to capture" button (${JSON.stringify(v1)})`);
  check(v2.shown && !v2.dock && !v2.ctl && v3.screen === "qc" && !v3.looping, `R96 in 3D the back button clears the dock and controls and returns to capture, stopping 3D (${JSON.stringify({ ...v2, ...v3 })})`);
  await q.click("#toCity"); await q.click('#c2seg [data-cm="3d"]'); await q.waitForFunction(() => window.__life.looping(), null, { timeout: 120000 });
  await q.click("#to2d"); await q.waitForTimeout(300);
  const s2 = await q.evaluate(() => ({ screen: window.__life.screen(), looping: window.__life.looping(), cards: document.querySelectorAll(".c2d").length }));
  await q.close();
  const r = await ctx.newPage(); await r.goto(plain + "?city=2d&notoday"); await r.waitForFunction(() => window.__life?.ready, null, { timeout: 120000 }); await r.waitForTimeout(500);
  const s3 = await r.evaluate(() => ({ screen: window.__life.screen(), gpu: window.__life.gpuStarted(), cards: document.querySelectorAll(".c2d").length, top: document.querySelector(".c2d").getBoundingClientRect().top, hud: document.getElementById("hud").getBoundingClientRect().bottom }));
  await r.screenshot({ path: `${out}/v-r95-city2d.png` });
  await r.evaluate(() => localStorage.removeItem("life-city")); await r.close();
  check(s0.screen === "qc" && !s0.gpu && !s0.sheet && s0.qc, `R95 opens on quick capture, no GPU, no sheet (${JSON.stringify(s0)})`);
  check(s1.a && s1.b && s1.empty, `R95/R104 two items (an empty line between them) → two items marked for Claude, date understood (${JSON.stringify(s1)})`);
  check(s2.screen === "c2" && !s2.looping && s2.cards >= 8, `R95 3D → 2D stops the 3D loop (${JSON.stringify(s2)})`);
  check(s3.screen === "c2" && !s3.gpu && s3.cards >= 8 && s3.top >= s3.hud, `R95 the 2D city starts without the GPU, cards below the bar (${JSON.stringify(s3)})`);
}
// R98 · a full bag: the after-save card files what is clear, the bag in groups (one tap files a group, undo), a big Undo for "done", the log brings a done item back, Sort 10.
{
  const hc = await b.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 1, timezoneId: "Asia/Jerusalem", locale: "he-IL" });
  await hc.addInitScript(() => { localStorage.setItem("life-lang", "he"); });
  const q = await hc.newPage(); q.on("pageerror", (e) => errs.push("R98 " + e.message));
  await q.goto(base.replace("?city=3d", "?nomorning&notoday")); await q.waitForFunction(() => window.__life?.ready, null, { timeout: 120000 });
  await q.fill("#qcText", "לחדש דרכון\n\nמשהו כללי לבדוק"); await q.evaluate(() => document.activeElement.blur()); await q.waitForTimeout(250); await q.click("#qcSave"); await q.waitForTimeout(500); // R109: the card shows once the keyboard is down
  const c1 = await q.evaluate(() => { const L = window.__life.store.all(); const a = L.find((n) => n.title === "לחדש דרכון"), b = L.find((n) => n.title === "משהו כללי לבדוק"); const r = document.getElementById("qcDone").getBoundingClientRect(); return { a: a?.parent, b: b?.parent, shown: !document.getElementById("qcDone").hidden && r.height > 60, inside: r.bottom <= innerHeight, rows: document.querySelectorAll("#qcDone .sv").length, bid: b?.id }; });
  await q.screenshot({ path: `${out}/v-r98-saved.png` });
  await q.click(`#qcDone [data-sv="due"][data-id="${c1.bid}"] >> nth=1`); await q.waitForTimeout(200);
  const c2 = await q.evaluate((id) => ({ due: window.__life.store.get(id)?.due, still: !document.getElementById("qcDone").hidden }), c1.bid);
  check(c1.a === "paperwork" && c1.b === "bag" && c1.shown && c1.inside && c1.rows === 2, `R98 after Save a card shows where each thing went; a clear one is filed at once (${JSON.stringify(c1)})`);
  check(!!c2.due && c2.still, `R98 one tap on the card gives a date and the card stays (${JSON.stringify(c2)})`);
  // fill the bag
  await q.evaluate(() => { const s = window.__life.store; for (const x of ["לשלם חשבון חשמל", "ביטוח רכב לחדש", "טופס 106", "חשבונית לשלוח", "לקנות חלב", "לקנות סוללות", "רעיון לאתר", "לבדוק משהו", "סרט לראות"]) s.capture(x); });
  await q.click("#toCity"); await q.click("#c2bag"); await q.waitForTimeout(400);
  await q.evaluate(() => { const b = document.querySelector('[data-bagmode="group"]'); b?.click(); }); await q.waitForTimeout(300);
  const g1 = await q.evaluate(() => ({ heads: [...document.querySelectorAll(".bghead b")].map((e) => e.textContent), all: !!document.querySelector('[data-act="placeall"][data-to="paperwork"]') }));
  await q.screenshot({ path: `${out}/v-r98-bag.png` });
  const n0 = await q.evaluate(() => window.__life.store.unplaced().length);
  await q.click('[data-act="placeall"][data-to="paperwork"]'); await q.waitForTimeout(300);
  const g2 = await q.evaluate(() => ({ left: window.__life.store.unplaced().length, big: document.getElementById("toast").classList.contains("big") }));
  await q.click("#toast button"); await q.waitForTimeout(300);
  const g3 = await q.evaluate(() => window.__life.store.unplaced().length);
  check(g1.all && g1.heads.length >= 3 && /לא בטוח/.test(g1.heads.at(-1)), `R98 the bag groups by place, unsure last, with "all → place" (${JSON.stringify(g1.heads)})`);
  check(g2.left < n0 && g2.big && g3 === n0, `R98 one tap files a whole group; the big Undo puts them back (${n0} → ${g2.left} → ${g3})`);
  // a done by mistake: big undo, then the log brings it back
  const did = await q.evaluate(() => { const s = window.__life.store; const id = s.capture("משימה לבדיקה"); s.update(id, { type: "task" }); return id; });
  await q.evaluate(() => { const b = document.querySelector('[data-bagmode="new"]'); b?.click(); }); await q.waitForTimeout(300);
  await q.click(`[data-act="toggle"][data-id="${did}"]`); await q.waitForTimeout(400);
  const d1 = await q.evaluate((id) => { const t = document.getElementById("toast"), r = t.getBoundingClientRect(), u = t.querySelector("button").getBoundingClientRect(); return { done: window.__life.store.get(id).done, big: t.classList.contains("big"), h: Math.round(u.height), w: Math.round(r.width), fold: /בוצעו/.test(document.querySelector(".donefold summary")?.textContent || "") }; }, did);
  await q.screenshot({ path: `${out}/v-r98-undo.png` });
  await q.evaluate(() => { document.getElementById("toast").hidden = true; window.__life.openJournal("actions"); }); await q.waitForTimeout(300);
  await q.click(`[data-jreopen="${did}"]`); await q.waitForTimeout(300);
  const d2 = await q.evaluate((id) => ({ done: window.__life.store.get(id).done, open: !!document.querySelector(`[data-jopen="${id}"]`) }), did);
  check(d1.done && d1.big && d1.h >= 34 && d1.fold, `R98 a done shows a big Undo (10 s) and the item moves to the "done" fold (${JSON.stringify(d1)})`);
  check(!d2.done && d2.open, `R98 the activity log brings a done item back and can open it (${JSON.stringify(d2)})`);
  // Sort 10
  await q.evaluate(() => window.__life.ui.openSheet("bag")); await q.waitForTimeout(200); await q.click('[data-act="triage"]'); await q.waitForTimeout(300);
  const t1 = await q.evaluate(() => ({ t: document.querySelector(".trt")?.textContent, sub: document.getElementById("sheetSub").textContent, btns: document.querySelectorAll(".trb").length }));
  await q.screenshot({ path: `${out}/v-r98-sort.png` });
  await q.click(".trb.first"); await q.waitForTimeout(300);
  const t2 = await q.evaluate(() => ({ t: document.querySelector(".trt")?.textContent, sub: document.getElementById("sheetSub").textContent }));
  await hc.close();
  check(t1.btns >= 3 && t1.t && t2.t && t2.t !== t1.t && /^2 /.test(t2.sub), `R98 Sort 10: one card, big place buttons; filing moves to the next one (${JSON.stringify({ t1, t2 })})`);
}
// R99 · a mistaken "done" on a photo item: menu → Recently done shows it with a big Bring back; the editor says it is done.
{
  const hc = await b.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 1, timezoneId: "Asia/Jerusalem", locale: "he-IL" });
  await hc.addInitScript(() => { localStorage.setItem("life-lang", "he"); });
  const q = await hc.newPage(); q.on("pageerror", (e) => errs.push("R99 " + e.message));
  await q.goto(base.replace("?city=3d", "?nomorning&notoday")); await q.waitForFunction(() => window.__life?.ready, null, { timeout: 120000 });
  const pid = await q.evaluate(() => { const s = window.__life.store; const id = s.add({ type: "photo", title: "קבלה מהמוסך", parent: "bag" }); s.update(id, { done: true }); return id; });
  await q.click("#qcMenu"); await q.click('#menu [data-act="donelist"]'); await q.waitForTimeout(300);
  const r1 = await q.evaluate((id) => { const c = document.querySelector(`[data-act="reopen"][data-id="${id}"]`); const r = c?.getBoundingClientRect(); return { title: document.getElementById("sheetTitle").textContent, chip: !!c && r.height >= 28 }; }, pid);
  await q.screenshot({ path: `${out}/v-r99-donelist.png` });
  await q.evaluate((id) => window.__life.ui.openEditor(id), pid); await q.waitForTimeout(200);
  const bar = await q.evaluate(() => !document.getElementById("edDoneBar").hidden);
  await q.click("#edReopen"); await q.waitForTimeout(200);
  const r2 = await q.evaluate((id) => ({ done: window.__life.store.get(id).done, inBag: window.__life.store.unplaced().some((n) => n.id === id), bar: !document.getElementById("edDoneBar").hidden }), pid);
  await hc.close();
  check(/בוצעו לאחרונה/.test(r1.title) && r1.chip, `R99 menu → Recently done lists a done photo item with a big Bring back (${JSON.stringify(r1)})`);
  check(bar && !r2.done && r2.inBag && !r2.bar, `R99 the editor shows "marked done" and brings it back to the bag (${JSON.stringify({ bar, ...r2 })})`);
}
// R100 · Hebrew from the first paint: even while the app module is still loading, nothing shows in English and the page is right-to-left.
{
  const hc = await b.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 1, timezoneId: "Asia/Jerusalem", locale: "he-IL" });
  await hc.addInitScript(() => { if (!sessionStorage.getItem("r100")) { sessionStorage.setItem("r100", "1"); localStorage.setItem("life-lang", "he"); } });
  const q = await hc.newPage(); q.on("pageerror", (e) => errs.push("R100 " + e.message));
  let release; const gate = new Promise((r) => { release = r; });
  await q.route(/\/life\/app\/app\.js/, async (route) => { await gate; await route.continue(); });
  await q.goto(base.replace("?city=3d", "?nomorning&notoday"), { waitUntil: "commit" }); await q.waitForSelector("#toCity", { state: "attached" }); await q.waitForTimeout(600);
  const early = await q.evaluate(() => { const vis = [...document.querySelectorAll("[data-i18n]")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && getComputedStyle(e).visibility === "visible" && /[A-Za-z]{3}/.test(e.textContent); }).map((e) => e.textContent.trim()); return { dir: document.documentElement.dir, english: vis.slice(0, 5) }; });
  await q.screenshot({ path: `${out}/v-r100-early.png` });
  release(); await q.waitForFunction(() => window.__life?.ready, null, { timeout: 120000 }); await q.waitForTimeout(200);
  const late = await q.evaluate(() => ({ wait: document.documentElement.classList.contains("i18n-wait"), city: document.querySelector("#toCity [data-i18n]").textContent, vis: getComputedStyle(document.querySelector("#toCity [data-i18n]")).visibility }));
  await hc.close();
  check(early.dir === "rtl" && early.english.length === 0, `R100 while loading: right-to-left and no English shown (${JSON.stringify(early)})`);
  check(!late.wait && late.city === "לעיר" && late.vis === "visible", `R100 once loaded the Hebrew texts show (${JSON.stringify(late)})`);
}
// R102 · menu → Download all my data (ZIP): one file with the workbook, CSVs, full JSON and photos.
// R103 · the website shows "Version 0.1.N is ready · Refresh" when a newer build is live, and never reloads by itself.
{
  const hc = await b.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 1, timezoneId: "Asia/Jerusalem", locale: "he-IL", acceptDownloads: true });
  await hc.addInitScript(() => { if (!sessionStorage.getItem("r102")) { sessionStorage.setItem("r102", "1"); localStorage.setItem("life-lang", "he"); } });
  let live = 83;
  await hc.route(/\/life\/app\/version\.json/, (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ build: live }) }));
  const q = await hc.newPage(); q.on("pageerror", (e) => errs.push("R102 " + e.message));
  await q.goto(base.replace("?city=3d", "?nomorning&notoday")); await q.waitForFunction(() => window.__life?.ready, null, { timeout: 120000 }); await q.waitForTimeout(300);
  await q.click("#qcMenu");
  const [dl] = await Promise.all([q.waitForEvent("download", { timeout: 30000 }), q.click('#menu [data-act="exportzip"]')]);
  const zbuf = readFileSync(await dl.path());
  const names = []; for (let i = 0; i + 4 < zbuf.length; i++) if (zbuf.readUInt32LE(i) === 0x02014b50) { const nl = zbuf.readUInt16LE(i + 28); names.push(zbuf.subarray(i + 46, i + 46 + nl).toString("utf8")); }
  check(/^life-archipelago-export-\d{4}-\d\d-\d\d\.zip$/.test(dl.suggestedFilename()) && ["life-archipelago.xlsx", "items.csv", "journal.csv", "raw-inputs.csv", "life-export-full.json", "README.txt"].every((n) => names.includes(n)), `R102 menu → Download all my data gives one ZIP with the workbook, tables and full JSON (${dl.suggestedFilename()}: ${names.length} files)`);
  const loaded = await q.evaluate(() => window.__life.loadedBuild());
  await q.evaluate(() => window.__life.checkVersion()); await q.waitForTimeout(300);
  const same = await q.evaluate(() => document.getElementById("verBar").hidden);
  live = 85; await q.evaluate(() => { window.__notReloaded = true; }); await q.evaluate(() => window.__life.checkVersion()); await q.waitForTimeout(400);
  const bar = await q.evaluate(() => { const e = document.getElementById("verBar"), r = e.getBoundingClientRect(); return { shown: !e.hidden, text: e.textContent, inside: r.left >= 0 && r.right <= innerWidth && r.height > 0, still: window.__notReloaded === true }; });
  await q.screenshot({ path: `${out}/v-r103-verbar.png` });
  await Promise.all([q.waitForEvent("load"), q.click("#verBarGo")]); await q.waitForFunction(() => window.__life?.ready, null, { timeout: 120000 });
  const after = await q.evaluate(() => ({ build: window.__life.loadedBuild(), bar: document.getElementById("verBar").hidden }));
  await hc.close();
  check(loaded === 83 && same, `R103 no bar while the live build is the loaded one (${loaded})`);
  check(bar.shown && /0\.1\.85/.test(bar.text) && bar.inside && bar.still, `R103 a newer live build shows the bar and the page did not reload by itself (${JSON.stringify(bar)})`);
  check(after.build === 85 && after.bar, `R103 Refresh loads the new build (${JSON.stringify(after)})`);
}
// R104 · the owner's capture requests: one message = one item (an empty line starts the next), Save next to the box, paste a picture, pictures in the editor.
{
  const hc = await b.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 1, timezoneId: "Asia/Jerusalem", locale: "he-IL" });
  await hc.addInitScript(() => { if (!sessionStorage.getItem("r104")) { sessionStorage.setItem("r104", "1"); localStorage.setItem("life-lang", "he"); } });
  const q = await hc.newPage(); q.on("pageerror", (e) => errs.push("R104 " + e.message));
  await q.goto(base.replace("?city=3d", "?nomorning&notoday")); await q.waitForFunction(() => window.__life?.ready, null, { timeout: 120000 }); await q.waitForTimeout(300);
  const lay = await q.evaluate(() => { const c = document.getElementById("qcCard").getBoundingClientRect(), ids = ["toCity", "qcMenu", "qcCam", "qcImgs", "qcSave", "qcScan", "qcMic", "qcMarkW"];
    const own = ids.filter((id) => { const r = document.querySelector(`#${id} .wl`).getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest("button")?.id === id; });
    const L = (id) => document.querySelector(`#${id} .wl`).getBoundingClientRect();
    return { own: own.length, centred: Math.abs((c.left + c.right) / 2 - innerWidth / 2) < 2 && Math.abs((c.top + c.bottom) / 2 - innerHeight / 2) < 2, round: getComputedStyle(document.getElementById("qcCard")).borderRadius, saveBelow: L("qcSave").top > c.bottom, cityAbove: L("toCity").bottom < c.top, boxHit: document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.id, now: !!document.getElementById("nowCard") }; });
  await q.screenshot({ path: `${out}/v-r109-capture.png` });
  await q.click("#qcMarkW"); await q.waitForTimeout(150);
  const mk = await q.evaluate(() => ({ open: !document.getElementById("qcMarks").hidden, three: [...document.querySelectorAll("#qcMarks .qcpri")].map((b) => b.id) }));
  await q.click("#qcUrgent"); await q.waitForTimeout(100);
  const mk2 = await q.evaluate(() => ({ on: document.querySelector('#qcMarkW [data-m="qcUrgent"]').classList.contains("on"), wedge: document.getElementById("qcMarkW").classList.contains("on") }));
  await q.click("#qcUrgent"); await q.click("#qcMarkW"); await q.waitForTimeout(100);

  await q.fill("#qcText", "להתקשר לישראכרט\nלשאול על השובר\n\nלקנות חלב"); await q.click("#qcSave"); await q.waitForTimeout(300);
  const two = await q.evaluate(() => { const a = window.__life.store.all(); const x = a.find((n) => n.title === "להתקשר לישראכרט"), y = a.find((n) => n.title === "לקנות חלב"); return { x: x?.notes, y: !!y, loose: a.some((n) => n.title === "לשאול על השובר") }; });
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  await q.evaluate((b64) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const dt = new DataTransfer(); dt.items.add(new File([u], "x.png", { type: "image/png" })); const box = document.getElementById("qcText"); box.value = "קבלה מהסופר";
    box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }, png);
  await q.waitForTimeout(1200);
  const pic = await q.evaluate(() => { const n = window.__life.store.all().find((x) => x.title === "קבלה מהסופר"); return n ? { type: n.type, imgs: n.images?.length, id: n.id } : null; });
  await q.evaluate((id) => window.__life.ui.openEditor(id), pic?.id); await q.waitForTimeout(800);
  const ed = await q.evaluate(() => [...document.querySelectorAll("#edPics img")].filter((i) => i.naturalWidth > 0).length);
  await hc.close();
  check(lay.own === 8 && lay.centred && lay.saveBelow && lay.cityAbove && lay.boxHit === "qcText" && !lay.now, `R109 capture: the box is an ellipse in the middle, eight wedges each take their own taps, Save below, the city above, no Now row (${JSON.stringify(lay)})`);
  check(mk.open && mk.three.join() === "qcUrgent,qcImportant,qcClaude" && mk2.on && mk2.wedge, `R109 one "Mark" wedge opens ⚡ urgent / ★ important / ✦ for Claude (${JSON.stringify({ ...mk, ...mk2 })})`);
  check(two.x === "לשאול על השובר" && two.y && !two.loose, `R104 lines stay one item (the rest are notes); an empty line starts the next (${JSON.stringify(two)})`);
  check(pic?.type === "photo" && pic.imgs === 1 && ed === 1, `R104 a pasted picture becomes a photo item and the editor shows it (${JSON.stringify(pic)}, editor ${ed})`);
}
// R105 · the Now card: one next step above the box; Start → "started", Done → XP and the next one; Later hides it.
{
  const hc = await b.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 1, timezoneId: "Asia/Jerusalem", locale: "he-IL" });
  await hc.addInitScript(() => { if (!sessionStorage.getItem("r105")) { sessionStorage.setItem("r105", "1"); localStorage.setItem("life-lang", "he"); } });
  const q = await hc.newPage(); q.on("pageerror", (e) => errs.push("R105 " + e.message));
  await q.goto(base.replace("?city=3d", "?nomorning&notoday")); await q.waitForFunction(() => window.__life?.ready, null, { timeout: 120000 });
  await q.evaluate(() => { const s = window.__life.store, x = new Date(Date.now() - 2 * 864e5), d = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
    s.add({ type: "task", title: "דבר דחוף באיחור", parent: "paperwork", due: d, effort: 1 }); s.add({ type: "task", title: "משימה שנייה להיום", parent: "home", due: d, effort: 1 }); });
  await q.waitForTimeout(400);
  // R109 · the owner chose no "Now" row on the capture screen; the Now list still orders the path (R105 logic)
  const f0 = await q.evaluate(() => ({ hidden: !document.getElementById("nowCard"), first: window.__life.nowPicks()[0]?.title }));
  await q.click("#qcMenu"); await q.click('#menu [data-act="about"]'); await q.waitForTimeout(300);
  const ab = await q.evaluate(() => { const el = document.getElementById("toast"), r = el.getBoundingClientRect(), tt = el.querySelector(".tt"); return { multi: el.classList.contains("multi"), lines: tt.textContent.split("\n").length, h: Math.round(r.height), cut: tt.scrollWidth > tt.clientWidth + 1, inside: r.left >= 0 && r.right <= innerWidth, text: tt.textContent }; });
  await q.screenshot({ path: `${out}/v-r105-about.png` });
  await hc.close();
  check(f0.hidden && f0.first === "דבר דחוף באיחור", `R109/R105 no Now row on the capture screen; the Now list still puts the late task first (${JSON.stringify(f0)})`);
  check(ab.multi && ab.lines >= 3 && ab.h >= 70 && !ab.cut && ab.inside, `0.19.1 About shows one fact per line, nothing cut (${JSON.stringify(ab)})`);
}
// 0.20.0 · the owner's notes of 9.12: an added category (PC) has a card in the 2D city; a step can be ticked in the
// editor; ⚡ urgent / ★ important on the capture screen; the menu links to the code.
{
  const pc = await b.newContext({ ...devices["Pixel 7"], viewport: { width: 360, height: 760 }, deviceScaleFactor: 1, timezoneId: "Asia/Jerusalem" });
  await pc.addInitScript(() => { if (!sessionStorage.getItem("v20")) { sessionStorage.setItem("v20", "1"); localStorage.setItem("life-lang", "he"); } });
  const q = await pc.newPage(); const pe = []; q.on("pageerror", (e) => pe.push(e.message));
  await q.goto(base.replace("?city=3d", "?nomorning")); await q.waitForFunction(() => window.__life?.ready, null, { timeout: 120000 }); await q.waitForTimeout(300);
  // ⚡ + ★ on the capture screen
  await q.fill("#qcText", "לבדוק את הבנק"); await q.click("#qcUrgent"); await q.click("#qcImportant");
  const row = await q.evaluate(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(), box = r("qcMarks"); return ["qcClaude", "qcUrgent", "qcImportant"].every((id) => r(id).left >= box.left - 1 && r(id).right <= box.right + 1 && r(id).height >= 44); });
  await q.screenshot({ path: `${out}/v-r47-capture.png` });
  await q.click("#qcSave"); await q.waitForTimeout(400);
  const pri = await q.evaluate(() => { const n = window.__life.store.all().find((x) => x.title === "לבדוק את הבנק"); return { type: n?.type, urgent: n?.urgent, important: n?.important, now: window.__life.nowPicks()[0]?.title, off: [document.getElementById("qcUrgent"), document.getElementById("qcImportant")].every((b) => b.getAttribute("aria-pressed") === "false") }; });
  // a step ticked in the editor
  const sid = await q.evaluate(() => window.__life.store.add({ type: "task", title: "החזר מס", parent: "paperwork", steps: [{ title: "למצוא טופס", done: false }, { title: "למלא", done: false }] }));
  await q.evaluate((id) => window.__life.ui.openEditor(id), sid); await q.waitForTimeout(300);
  await q.click("#edSteps .edstep:first-child .ck"); await q.screenshot({ path: `${out}/v-step-tick.png` });
  await q.click("#edSave"); await q.waitForTimeout(300);
  const step = await q.evaluate((id) => window.__life.store.get(id).steps.map((x) => x.done), sid);
  // an added category gets a card in the 2D city
  await q.evaluate(() => { const s = window.__life.store; const id = s.add({ type: "place", kind: "island", title: "PC", parent: "world", custom: true }); s.add({ type: "task", title: "דבר במחשב", parent: id }); window.__life.showScreen("c2"); });
  await q.waitForTimeout(500);
  const card = await q.evaluate(() => [...document.querySelectorAll("#c2grid .c2d b")].map((b) => b.textContent));
  await q.screenshot({ path: `${out}/v-pc-card.png` });
  const code = await q.evaluate(() => !!document.querySelector('#menu [data-act="code"]'));
  await pc.close();
  check(row && pri.type === "task" && pri.urgent && pri.important && pri.now === "לבדוק את הבנק" && pri.off, `R47 ⚡ urgent / ★ important on the capture screen: saved on the item, first in Now, toggles reset (${JSON.stringify({ row, ...pri })})`);
  check(step[0] === true && step[1] === false, `0.20.0 a step ticked in the editor is saved (${JSON.stringify(step)})`);
  check(card.includes("PC"), `0.20.0 an added category (PC) has its own card in the 2D city (${card.join(", ")})`);
  check(code && !pe.length, `0.20.0 the menu links to the code; no page errors ${pe.join(" | ")}`);
}
// 0.21.0 · "שוטף": routine items sit in their own section of a category and of Today, marked 🔁.
{
  const rc = await b.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 1, timezoneId: "Asia/Jerusalem" });
  await rc.addInitScript(() => { if (!sessionStorage.getItem("v21")) { sessionStorage.setItem("v21", "1"); localStorage.setItem("life-lang", "he"); } });
  const q = await rc.newPage(); const re = []; q.on("pageerror", (e) => re.push(e.message));
  await q.goto(base.replace("?city=3d", "?nomorning&nonow")); await q.waitForFunction(() => window.__life?.ready, null, { timeout: 120000 });
  await q.evaluate(() => { const s = window.__life.store, d = new Date(), iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    s.add({ type: "task", title: "לימוד קורס", parent: "studies", routine: true, due: iso }); s.add({ type: "task", title: "להגיש עבודה", parent: "studies", due: iso });
    window.__life.ui.openSheet("studies"); });
  await q.waitForTimeout(400);
  const cat = await q.evaluate(() => { const f = document.querySelector("#sheetBody .routinefold"); return { sec: f?.querySelector("summary")?.textContent, inSec: !!f && /לימוד קורס/.test(f.textContent), mainOut: !!f && !/להגיש עבודה/.test(f.textContent), mark: /🔁/.test(f?.textContent || "") }; });
  await q.screenshot({ path: `${out}/v-routine-cat.png` });
  await q.evaluate(() => { window.__life.ui.closeSheet(); window.__life.link("lifearchipelago://today"); }); await q.waitForTimeout(400);
  const td = await q.evaluate(() => { const r = document.querySelector("#sheetBody .sec.routine"); return { sec: r?.textContent, next: r?.nextElementSibling?.textContent || "" }; });
  await rc.close();
  check(cat.inSec && cat.mainOut && cat.mark && /שוטף/.test(cat.sec || ""), `0.21.0 a category list has its own "🔁 שוטף" section (${JSON.stringify(cat)})`);
  check(/שוטף/.test(td.sec || "") && /לימוד קורס/.test(td.next) && !re.length, `0.21.0 Today shows routine apart (${JSON.stringify(td)}) ${re.join(" | ")}`);
}
// 0.22.0 · the path and the stone pile (owner's ✦ note of 9.12, preview approved): a 3D path with a sign per Now task,
// the bag as numbered stones; tap a stone → it is on the table with choices; pick a place → it leaves the pile.
{
  const pc = await b.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 1, timezoneId: "Asia/Jerusalem" });
  await pc.addInitScript(() => { if (!sessionStorage.getItem("v22")) { sessionStorage.setItem("v22", "1"); localStorage.setItem("life-lang", "he"); } });
  const q = await pc.newPage(); const pe = []; q.on("pageerror", (e) => pe.push(e.message));
  await q.goto(base.replace("?city=3d", "?nomorning&nonow")); await q.waitForFunction(() => window.__life?.ready, null, { timeout: 120000 });
  await q.evaluate(() => { const s = window.__life.store, d = (k) => { const x = new Date(Date.now() + k * 864e5); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
    s.add({ type: "task", title: "לשלם חשבון חשמל", parent: "money", due: d(-1) }); s.add({ type: "task", title: "להתקשר לרופא", parent: "health", due: d(0), time: "16:00" });
    s.add({ type: "task", title: "מתנה לאמא", parent: "family", due: d(2) }); s.add({ type: "note", title: "מה עם הגג?", parent: "bag", suggest: ["home"] });
    window.__life.showScreen("c2"); });
  await q.click("#toPath"); await q.waitForFunction(() => window.__life.path()?.looping && window.__life.path().stations > 0, null, { timeout: 120000 }); await q.waitForTimeout(2500);
  const p0 = await q.evaluate(() => ({ ...window.__life.path(), bar: document.querySelector("#ptBar .pt-t")?.textContent, hint: document.getElementById("ptHint").textContent }));
  const col0 = await colours(q); await q.screenshot({ path: `${out}/v-path.png` });
  // walk forward with a swipe up
  await q.mouse.move(200, 600); await q.mouse.down(); await q.mouse.move(200, 300, { steps: 8 }); await q.mouse.up(); await q.waitForTimeout(1500);
  const p1 = await q.evaluate(() => window.__life.path());
  // the stones: switch tab, tap the stone that holds "מה עם הגג?" (through the same picking the finger uses)
  await q.click('#ptTabs [data-pm="stones"]'); await q.waitForTimeout(2500);
  const target = await q.evaluate(() => window.__life.store.all().find((n) => n.title === "מה עם הגג?").id);
  await q.evaluate((id) => { /* same as a tap: pathTable through the public flow */ document.dispatchEvent(new CustomEvent("life-test-table", { detail: id })); }, target);
  await q.waitForTimeout(400);
  const t1 = await q.evaluate(() => ({ table: window.__life.path().table, bar: document.querySelector("#ptBar .pt-t")?.textContent || "" }));
  await q.screenshot({ path: `${out}/v-stones.png` });
  await q.click('#ptBar [data-pt="place"]'); await q.waitForTimeout(500);
  const t2 = await q.evaluate((id) => ({ parent: window.__life.store.get(id).parent, table: window.__life.path().table }), target);
  await q.click("#ptBack"); await q.waitForTimeout(300);
  const back = await q.evaluate(() => ({ screen: window.__life.screen(), looping: window.__life.looping() }));
  await pc.close();
  check(p0.stations >= 3 && p0.stones >= 1 && p0.mode === "path" && /לשלם חשבון חשמל/.test(p0.bar || "") && col0 > 40, `0.22.0 the path opens from the 2D city: signs for Now tasks, the first in the bar, picture not blank (${JSON.stringify({ ...p0, col0 })})`);
  check(p0.signs?.flat().some((x) => /📞/.test(x)) && p0.signs.flat().includes("💰"), `R108 the path signs carry the board's marks (📞 call, 💰) (${JSON.stringify(p0.signs)})`);
  check(p1.s > p0.s + 0.05, `0.22.0 a swipe up walks forward (${p0.s.toFixed(2)} → ${p1.s.toFixed(2)})`);
  check(t1.table === target && /מה עם הגג/.test(t1.bar) && t2.parent !== "bag" && !t2.table, `0.22.0 a stone on the table gets its choices; a place takes it off the pile (${JSON.stringify({ t1, t2 })})`);
  check(back.screen === "c2" && !back.looping && !pe.length, `0.22.0 back to the 2D city stops the 3D loop (${JSON.stringify(back)}) ${pe.join(" | ")}`);
}
// R106 · the 2D city switcher: two rows (City 2D | 3D, Path 2D · board | 3D). R107 · the board: by time / by category,
// filters, marks on the cards, a drag between columns changes the date (with Undo), a long hold selects, the bar acts on all.
{
  const bc = await b.newContext({ viewport: { width: 1400, height: 820 }, deviceScaleFactor: 1, timezoneId: "Asia/Jerusalem" });
  await bc.addInitScript(() => { if (!sessionStorage.getItem("r107")) { sessionStorage.setItem("r107", "1"); localStorage.setItem("life-lang", "he"); localStorage.removeItem("life-board-mode"); } });
  const q = await bc.newPage(); const be = []; q.on("pageerror", (e) => be.push(e.message));
  await q.goto(base.replace("?city=3d", "?nomorning&nonow")); await q.waitForFunction(() => window.__life?.ready, null, { timeout: 120000 });
  await q.evaluate(() => { const s = window.__life.store, d = (k) => { const x = new Date(Date.now() + k * 864e5); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
    s.add({ type: "task", title: "לשלוח אישור נוכחות", parent: "work", due: d(-2), urgent: true });
    s.add({ type: "task", title: "להתקשר לחברת האשראי 03-6178888", parent: "money", due: d(0), time: "16:00", effort: 2, steps: [{ title: "א", done: true }, { title: "ב" }] });
    s.add({ type: "task", title: "שובר סופרפארם", parent: "shopping", due: d(1) });
    s.add({ type: "note", title: "לבקר בעירייה", parent: "bag", forClaude: true });
    window.__life.showScreen("c2"); });
  await q.waitForTimeout(300);
  const sw = await q.evaluate(() => { const g = document.getElementById("c2seg"), bs = [...g.querySelectorAll("button")].map((x) => x.getBoundingClientRect()); return { n: bs.length, rows: new Set(bs.map((r) => Math.round(r.top))).size, labs: [...g.querySelectorAll(".lab")].map((x) => x.textContent), on: g.querySelector(".on")?.dataset.go }; });
  await q.click('#c2seg [data-go="board"]'); await q.waitForTimeout(300);
  const b0 = await q.evaluate(() => ({ screen: window.__life.screen(), cols: [...document.querySelectorAll("#board .bcol")].map((c) => c.dataset.col), on: document.querySelector("#bdSw .on")?.dataset.go, mode: document.querySelector("#bdMode .on")?.dataset.bm,
    marks: Object.fromEntries([...document.querySelectorAll("#board .bcard")].map((c) => [c.querySelector(".t").textContent, [...c.querySelectorAll(".mk")].map((m) => m.textContent).join(" ")])), ring: !!document.querySelector(".bcard .bring") }));
  await q.screenshot({ path: `${out}/v-board-time.png` });
  const id = await q.evaluate(() => window.__life.store.all().find((n) => n.title === "לבקר בעירייה").id);
  await q.locator(`[data-bid="${id}"]`).scrollIntoViewIfNeeded();
  const c = await q.locator(`[data-bid="${id}"]`).boundingBox(), col = await q.locator('[data-col="tomorrow"] .blist').boundingBox();
  await q.mouse.move(c.x + 40, c.y + 15); await q.mouse.down(); await q.mouse.move(c.x + 60, c.y + 20, { steps: 3 }); await q.mouse.move(col.x + 60, col.y + 200, { steps: 12 }); await q.mouse.up(); await q.waitForTimeout(300);
  const d1 = await q.evaluate((id) => ({ due: window.__life.store.get(id).due, type: window.__life.store.get(id).type, inCol: !!document.querySelector(`[data-col="tomorrow"] [data-bid="${id}"]`) }), id);
  await q.click("#toast button"); await q.waitForTimeout(200);
  const d2 = await q.evaluate((id) => window.__life.store.get(id).due, id);
  for (const tt of ["שובר סופרפארם", "לבקר בעירייה"]) { const i = await q.evaluate((tt) => window.__life.store.all().find((n) => n.title === tt).id, tt); await q.locator(`[data-bid="${i}"]`).scrollIntoViewIfNeeded(); const r = await q.locator(`[data-bid="${i}"]`).boundingBox(); await q.mouse.move(r.x + 30, r.y + 12); await q.mouse.down(); await q.waitForTimeout(500); await q.mouse.up(); await q.waitForTimeout(150); }
  const s1 = await q.evaluate(() => ({ bar: !document.getElementById("bdSel").hidden, txt: document.querySelector("#bdSel b")?.textContent }));
  await q.click('#bdSel [data-bs="today"]'); await q.waitForTimeout(300);
  const s2 = await q.evaluate(() => window.__life.store.all().filter((n) => ["שובר סופרפארם", "לבקר בעירייה"].includes(n.title)).map((n) => n.due));
  await q.click('#bdFilt [data-bf="call"]'); await q.waitForTimeout(200);
  const f1 = await q.evaluate(() => [...document.querySelectorAll("#board .bcard .t")].map((x) => x.textContent));
  await q.click('#bdFilt [data-bf="all"]'); await q.click('#bdMode [data-bm="cat"]'); await q.waitForTimeout(300);
  const c1 = await q.evaluate(() => [...document.querySelectorAll("#board .bcol")].map((c) => c.dataset.col));
  await q.screenshot({ path: `${out}/v-board-cat.png` });
  await bc.close();
  const today = new Date(), iso = (k) => { const x = new Date(today.getFullYear(), today.getMonth(), today.getDate() + k); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  check(sw.n === 4 && sw.rows === 2 && sw.labs.join("|") === "עיר|שביל" && sw.on === "c2", `R106 the 2D city switcher has two rows of two (${JSON.stringify(sw)})`);
  check(b0.screen === "board" && b0.on === "board" && b0.mode === "time" && b0.cols.slice(0, 4).join() === "late,today,tomorrow,week" && b0.cols.at(-1) === "none", `R107 the board opens by time: late/today/tomorrow/week/…/no date (${b0.cols})`);
  check(/באיחור 2/.test(b0.marks["⚡לשלוח אישור נוכחות"] || "") && /📞 03-6178888/.test(b0.marks["להתקשר לחברת האשראי 03-6178888"] || "") && /⏰ 16:00/.test(b0.marks["להתקשר לחברת האשראי 03-6178888"] || "") && /💰/.test(b0.marks["להתקשר לחברת האשראי 03-6178888"] || "") && /פג בעוד 1/.test(b0.marks["שובר סופרפארם"] || "") && /✦/.test(b0.marks["לבקר בעירייה"] || "") && /ניווט/.test(b0.marks["לבקר בעירייה"] || "") && b0.ring, `R107 the cards carry their marks (${JSON.stringify(b0.marks)})`);
  check(d1.due === iso(1) && d1.type === "task" && d1.inCol && d2 === null, `R107 a drag to "tomorrow" sets the date; Undo takes it back (${JSON.stringify({ d1, d2 })})`);
  check(s1.bar && /2/.test(s1.txt || "") && s2.every((x) => x === iso(0)), `R107 holding selects; the bar moves all selected to today (${JSON.stringify({ s1, s2 })})`);
  check(f1.some((x) => /03-6178888/.test(x)) && !f1.includes("שובר סופרפארם") && !f1.includes("לשלוח אישור נוכחות"), `R107 the 📞 filter keeps only items to call (${f1})`);
  check(c1[0] === "bag" && c1.includes("money") && !be.length, `R107 by category: the bag first (${c1}) ${be.join(" | ")}`);
}
// 0.19.2 · a picture shared to the phone app while it was closed: Kotlin hands it over on ready(); it used to arrive
// before app.js had finished and was lost ("Cannot access 'toastT' before initialization").
{
  const sc = await b.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 1, timezoneId: "Asia/Jerusalem" });
  await sc.addInitScript(() => {
    const img = () => { const c = document.createElement("canvas"); c.width = c.height = 40; const x = c.getContext("2d"); x.fillStyle = "#f80"; x.fillRect(0, 0, 40, 40); return c.toDataURL("image/jpeg"); };
    window.LifeAndroid = { version: () => "0.1.999", ready() { window.__readyAt = !!window.__qcReady; window.lifeBridge.onShare(JSON.stringify({ images: [img()] })); setTimeout(() => window.lifeBridge.onShare(JSON.stringify({ failed: 1 })), 600); } };
  });
  const q = await sc.newPage(); const se = []; q.on("pageerror", (e) => se.push(e.message));
  await q.goto(base.replace("?city=3d", "?nomorning&nonow")); await q.waitForFunction(() => window.__life?.ready, null, { timeout: 120000 }); await q.waitForTimeout(1200);
  const r = await q.evaluate(() => ({ late: window.__readyAt, photos: window.__life.store.all().filter((n) => n.type === "photo" && n.images?.length === 1 && n.parent === "bag" && Date.now() - new Date(n.created || n.createdAt || 0) < 120000).length, toast: document.getElementById("toast").textContent }));
  await sc.close();
  check(r.late && r.photos === 1 && /⚠/.test(r.toast) && !se.length, `0.19.2 a picture shared while the app was closed lands in the bag; an unreadable one is reported (${JSON.stringify(r)} ${se.join(" | ")})`);
}
check(errs.length === 0, `no page errors${errs.length ? ": " + errs.join(" | ") : ""}`);
await b.close(); server.close();
process.exit(failures.length ? 1 : 0);
