// Life Archipelago v0.1 — the same file runs on the web and inside the Android app's WebView.
import * as THREE from "three";
import { pass, renderOutput } from "three/tsl";
import { bloom } from "../../quest/vendor/BloomNode.js";
import { buildMap, buildHome, fitCamera, projectTo } from "./scenes.js";
import { createStore } from "./core/store.js";
import { openSavedBackend, openKeyStore } from "./storage.js";
import { createSync } from "./core/sync.js";
import { createSupabaseRemote } from "./supa.js";
import { backupDue, backupName, exportReminderDue } from "./core/backup.js";
import { exportJSON, importJSON, exportDigest } from "./core/exporter.js";
import { shareToNode } from "./core/share.js";
import { isoDate, splitCapture } from "./core/capture.js";
import { initBridge } from "./bridge.js";
import { buildFeedback } from "./core/feedback.js";
import { districtMood } from "./core/mood.js";
import { applyEdit, placeChoices, stampLine, writtenShort } from "./core/edit.js";
import { todayList } from "./core/today.js";
import { focusNow, suggestHere, morningDue, planFor, PLACES, ENERGY, DEFAULT_PLAN } from "./core/dayplan.js";
import { describeRepeat } from "./core/repeat.js";
import { reminderList } from "./core/reminders.js";
import { CATALOG, SLOTS, buy, decorationsFor } from "./core/shop.js";
import { LANGS, makeT, pickLang, placeTitle } from "./core/i18n.js";
import { pickQuality, canChooseQuality } from "./core/quality.js";
import { categories, addCategory, renameCategory, removeCategory } from "./core/categories.js";
import { isRoutine, splitRoutine } from "./core/routine.js";
import { createPath, MAX_STONES } from "./path.js";
import { boardColumns, dropPatch, signMarks, marksOf } from "./core/board.js";
import { actionsOf, stepFor } from "./core/contact.js";
import { parseDeepLink, linkParts, urlsIn, shortUrl } from "./core/links.js";
import { claudeInbox } from "./core/claude.js";
import { versionLabel, newerBuild, shouldCheck } from "./core/version.js";
import { nowList, snooze } from "./core/now.js";
import { confidentPlace, suggestPlaces } from "./core/places.js";
import { bagGroups, sortBag, recentlyDone } from "./core/triage.js";
import { applySuggestion, describeSuggestion } from "./core/suggest.js";
import { newerRelease, RELEASES_API, RELEASES_PAGE } from "./core/update.js";
import { celebrationFor } from "./core/reward.js";
import { goalBoard, timeLeft, progressView, stuckReason, STUCK_ANSWERS, STUCK_ACTION, STAKES, linkedTasks, linkSuggestions, goalsOfTask, allLinked } from "./core/goals.js";
import { goalArt } from "./goalart.js";
import { createFx } from "./fx.js";
import { orbitOffset, panBasis, turn, clamp } from "./core/orbit.js";
import { makeWalker } from "./core/walk.js";
import { createPhysics } from "./core/physics.js";
import * as media from "./media.js";

export const VERSION = "0.23.1"; // the feature version; what people see is appVer (R101)
const $ = (id) => document.getElementById(id);
// R101 · the shown version: the CI build number, the same on the web ("0.1.N · web") and on the phone ("0.1.N").
let appVer = VERSION;
const showVer = () => { if ($("splashVer")) $("splashVer").textContent = "v" + appVer; if ($("renderer")) $("renderer").textContent = `v${appVer}` + (backendName && backendName !== "—" ? ` · ${backendName}` : ""); };
const params = new URLSearchParams(location.search);
// R95 · screens: "qc" quick capture (first), "c2" the 2D city, "c3" the 3D city. ?city opens the city at start.
let screen = "qc";
let cityMode = (() => { const q = params.get("city"); if (q === "2d" || q === "3d") return q; try { return localStorage.getItem("life-city") === "2d" ? "2d" : "3d"; } catch (e) { return "3d"; } })();
const saved = await openSavedBackend(); // R19: IndexedDB, moved over from localStorage on first start
window.__lifeFlush = () => saved.flush?.(); // 0.17.1: the phone calls this when the app goes to the background
// R51 · one id per device, made on first start and kept; the log records which device did what.
const deviceId = (() => { try { let d = localStorage.getItem("life-device"); if (!d) { d = (/; wv\)|Android.*Version\//.test(navigator.userAgent) ? "phone-" : "web-") + Math.random().toString(36).slice(2, 8); localStorage.setItem("life-device", d); } return d; } catch (e) { return "web-unknown"; } })();
const store = createStore(saved, { device: deviceId });
// R53/R54 · sync: nothing talks to the server until the owner turns sync on in "Sync & devices".
const keyStore = await openKeyStore();
const sync = createSync({ store, remote: createSupabaseRemote({ keys: keyStore }), keys: keyStore });
// R37 · language: follows the device unless chosen in the menu.
let lang = pickLang((() => { try { return localStorage.getItem("life-lang"); } catch (e) { return null; } })(), navigator.language);
let t = makeT(lang);
const ISL_COLOR = { home: "#ffc94d", work: "#b48cff", health: "#4ee08a", family: "#ff8fb1", paperwork: "#7ad1ff", shopping: "#ff9f6b", money: "#f2c14e", studies: "#6f9cf0" };
const ROOMS = ["living", "kitchen", "bedroom", "office", "garden"];
const title = (id) => { const n = store.get(id); return n ? placeTitle(id, n.title, lang) : id; };
const islandOf = (id) => { const p = [id, ...store.path(id)].find((x) => ISL_COLOR[x]); return p || store.path(id)[0] || null; };

// ---------- example content on first run ----------
function seedExamples() {
  store.as("app"); try { seedExamplesNow(); } finally { store.as("me"); }
}
function seedExamplesNow() {
  try { if (localStorage.getItem("life-seeded")) return; localStorage.setItem("life-seeded", "1"); } catch (e) { return; }
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return isoDate(d); };
  const ex = ["example"];
  const add = (n) => store.add({ ...n, tags: ex });
  add({ type: "task", title: "Pay electricity bill", parent: "paperwork", due: day(14), notes: "NorthGrid Energy · ₪412.30" });
  add({ type: "task", title: "Renew passport", parent: "paperwork", effort: 3, steps: [{ title: "Book an appointment" }, { title: "Photo and forms" }, { title: "Go to the office" }, { title: "Pick up the passport" }] });
  add({ type: "link", title: "gov.il services", url: "https://www.gov.il", parent: "paperwork" });
  add({ type: "task", title: "Gym · legs day", parent: "health", due: day(0) });
  add({ type: "task", title: "Call grandma", parent: "family", due: day(0) });
  add({ type: "task", title: "Prepare the project review", parent: "work", due: day(2) });
  add({ type: "item", title: "TV", parent: "living", notes: "Warranty ends Mar 2027" });
  add({ type: "pet", title: "Luna the cat", parent: "living", notes: "Vet visit Dec 2" });
  add({ type: "task", title: "Fix the floor lamp switch", parent: "living" });
  add({ type: "item", title: "Fridge", parent: "kitchen", notes: "Water filter every 6 months" });
  add({ type: "task", title: "Change the fridge water filter", parent: "kitchen", due: day(10) });
  add({ type: "item", title: "Laptop", parent: "office", notes: "Weekly backup" });
  const b = store.capture("call the plumber tomorrow"); store.update(b, { tags: ex });
}
seedExamples();

// ---------- renderer and the two worlds ----------
const coarse = window.matchMedia?.("(pointer: coarse)").matches;
const renderer = new THREE.WebGPURenderer({ antialias: true, powerPreference: "high-performance", forceWebGL: params.has("webgl") });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.15;
$("stage").append(renderer.domElement);
// R95 · the GPU is asked for only when the 3D city is opened, never at start-up and never in the 2D city.
let backendName = "—", gpuReady = null, looping = false;
function start3d() {
  if (!gpuReady) gpuReady = renderer.init().then(() => {
    backendName = renderer.backend?.isWebGPUBackend ? "WebGPU" : "WebGL2";
    showVer();
  }).catch((e) => { gpuReady = null; toast(t("cantStart3d")); throw e; });
  return gpuReady.then(() => { if (!looping && screen === "c3") { looping = true; last = performance.now(); renderer.setAnimationLoop(frame); } });
}
function stop3d() { if (looping) { renderer.setAnimationLoop(null); looping = false; } }
// R64 · Android may take the GPU away while the app is in the background; the city then stays black
// behind its labels. Notice the loss and reload once the app is visible again (everything is saved).
let gpuLost = false;
function recoverGpu() {
  if (!gpuLost || document.visibilityState !== "visible") return;
  let last = 0; try { last = +sessionStorage.getItem("life-gpu-reload") || 0; sessionStorage.setItem("life-gpu-reload", Date.now()); } catch (e) { /* ignore */ }
  if (Date.now() - last > 15000) location.reload(); // never loop
}
renderer.onDeviceLost = (info) => { console.warn("GPU device lost", info?.message || ""); gpuLost = true; recoverGpu(); };
renderer.domElement.addEventListener("webglcontextlost", (e) => { e.preventDefault(); gpuLost = true; recoverGpu(); });
document.addEventListener("visibilitychange", recoverGpu);

// Post-processing with its own screen quad per world. THREE.PostProcessing (r170) shares one quad and
// material between all instances, so the second world overwrote the first: going back to the map kept
// showing the house. A private quad per world also avoids recompiling the shader on every switch.
function screenPass(node) {
  const q = new THREE.QuadMesh(new THREE.NodeMaterial());
  q.material.fragmentNode = renderOutput(node, renderer.toneMapping, renderer.outputColorSpace);
  return { render() {
    const tm = renderer.toneMapping, cs = renderer.outputColorSpace;
    renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    q.render(renderer); renderer.toneMapping = tm; renderer.outputColorSpace = cs;
  } };
}
// R39 · enhanced graphics on computers; phones stay light. ?quality=light|enhanced overrides (tests).
const quality = params.get("quality") === "light" || params.get("quality") === "enhanced" ? (coarse ? "light" : params.get("quality"))
  : pickQuality({ coarse, width: innerWidth, saved: (() => { try { return localStorage.getItem("life-quality"); } catch (e) { return null; } })() });
// R42 · the first new category gets the park block; it is drawn in teal.
const firstCustom = categories(store).find((c) => c.custom) || null;
if (firstCustom) ISL_COLOR[firstCustom.id] = "#5fd4c4";
const map = buildMap({ quality, custom: firstCustom }), home = buildHome();
for (const w of [map, home]) {
  fitCamera(w.cam);
  // The view: where the camera is on its orbit (R29). Goals are eased to; null means "stay".
  w.v = { yaw: w.cam.userData.yaw, pitch: w.cam.userData.pitch, dist: w.cam.userData.dist, zoom: 1, yawGoal: null, pitchGoal: null };
  w.pan = new THREE.Vector3();
  const sp = pass(w.scene, w.cam), c = sp.getTextureNode("output");
  w.post = screenPass(c.add(bloom(c, quality === "enhanced" && w === map ? 0.6 : 0.45, 0.35, 0.85)));
}
let view = "map", room = "living";
const world = () => (view === "map" ? map : home);
window.addEventListener("resize", () => { renderer.setSize(innerWidth, innerHeight); fitCamera(map.cam); fitCamera(home.cam); });

// ---------- labels over the 3D world ----------
const labelEls = {};
const PLACE_ICON = {
  home: "M4 11l8-7 8 7M6 10v9h12v-9M10 19v-5h4v5", work: "M4 8h16v11H4zM9 8V5h6v3M4 13h16", health: "M12 20s-7-4.6-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.400-7 10-7 10z",
  family: "M9 11a3 3 0 1 0 0-6a3 3 0 0 0 0 6M3 20c.6-3.4 2.9-5 6-5s5.400 1.600 6 5M16.500 11a2.500 2.500 0 1 0 0-5M17 15c2.200.4 3.600 1.900 4 5", paperwork: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  bag: "M6 8h12l-1 12H7L6 8zM9 8V6a3 3 0 0 1 6 0v2", living: "M5 12V9a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v5H3zM6 18v2M18 18v2",
  kitchen: "M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10M16 3c-2 2-2 6 0 8v10", money: "M12 3v18M16.500 7.500c-.8-1.400-2.500-2-4.500-2-2.500 0-4.500 1.200-4.500 3.200 0 4.600 9 2.400 9 7 0 2-2 3.300-4.500 3.300-2.200 0-4-.8-4.800-2.300", studies: "M3 6c3-1.500 6-1.500 9 0v13c-3-1.500-6-1.500-9 0zM21 6c-3-1.500-6-1.500-9 0v13c3-1.500 6-1.500 9 0z", garden: "M12 21v-8M12 13c0-4 3-7 7-7c0 4-3 7-7 7zM12 15c0-3-2.500-5-6-5c0 3 2.500 5 6 5z",
  shopping: "M4 5h2l2 10h10l2-7H7M10 19a1 1 0 1 0 0 .1M17 19a1 1 0 1 0 0 .1", custom: "M12 3l2.600 5.400 5.900.8-4.300 4.100 1 5.800L12 16.300 6.800 19.100l1-5.800L3.500 9.200l5.900-.8z", bedroom: "M3 18V7M3 14h18v4M21 14a3 3 0 0 0-3-3h-7v3", office: "M4 5h16v10H4zM9 19h6M12 15v4",
};
const pIcon = (id) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PLACE_ICON[id] || (store.get(id)?.custom ? PLACE_ICON.custom : PLACE_ICON.home)}"/></svg>`;
for (const d of map.isles) {
  const el = document.createElement("button"); el.className = "lbl";
  el.innerHTML = `<b><i style="background:${ISL_COLOR[d.id]}">${pIcon(d.id)}</i><span class="nm">${d.name}</span></b><span class="badge"></span>`;
  el.addEventListener("click", () => (mode === "walk" && view === "map" && W.arrived !== d.id ? walkTo(map.walk.doors[d.id]) : openIsland(d.id)));
  el.userData = new THREE.Vector3(d.pos[0], d.labelY, d.pos[1]);
  $("labels").append(el); labelEls[d.id] = el;
}
const roomEls = {};
for (const r of ROOMS) {
  const el = document.createElement("button"); el.className = "rlbl";
  el.addEventListener("click", () => selectRoom(r)); el.hidden = true; el.userData = home.rooms[r];
  $("labels").append(el); roomEls[r] = el;
}
function placeLabels() {
  const w = world();
  const place = (el) => { const [x, y, z] = projectTo(w.cam, el.userData); el.style.left = x + "px"; el.style.top = y + "px"; el.style.visibility = z > 1 || y < 150 ? "hidden" : ""; }; // behind the camera, or under the HUD
  for (const el of Object.values(labelEls)) { el.hidden = view !== "map"; if (!el.hidden) place(el); }
  for (const el of Object.values(roomEls)) { el.hidden = view !== "home"; if (!el.hidden) place(el); }
}

// ---------- HUD, quests strip, badges ----------
function hp() {
  const week = Date.now() - 7 * 864e5;
  const done = store.descendants("health").filter((n) => n.type === "task" && n.done && Date.parse(n.updated) > week).length;
  return Math.min(100, 70 + done * 6);
}
const repeatText = (r) => (r.every === 1 ? t("repeatEvery_" + r.unit) : t("repeatEveryN_" + r.unit, { n: r.every }));
const isLate = (iso) => !!iso && iso < isoDate(new Date());
function dueText(iso) {
  if (!iso) return "";
  const d = Math.round((Date.parse(iso) - Date.parse(isoDate(new Date()))) / 864e5);
  if (d < 0) return t("overdueD", { n: -d }); if (d === 0) return t("dueToday"); if (d === 1) return t("tomorrow"); if (d < 7) return t("inDays", { n: d });
  return new Date(iso).toLocaleDateString(lang === "he" ? "he-IL" : undefined, { day: "numeric", month: "short" });
}
function renderHud() {
  const L = store.level();
  $("lvl").textContent = L.level; $("lvlName").textContent = t("level", { n: L.level }); $("lvl").setAttribute("aria-label", t("levelAria", { n: L.level }));
  $("coinTxt").textContent = store.coins();
  $("xpBar").style.width = `${(100 * L.into) / L.need}%`; $("xpTxt").textContent = `${L.into}/${L.need}`;
  const h = hp(); $("hpBar").style.width = h + "%"; $("hpTxt").textContent = h;
  $("today").textContent = new Date().toLocaleDateString(lang === "he" ? "he-IL" : undefined, { weekday: "short", day: "numeric", month: "short" });
  const open = store.all().filter((n) => n.type === "task" && !n.done && n.parent !== "bag").sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999")).slice(0, 4);
  const td = todayList(store), late = td.overdue.length, due = late + td.today.length;
  $("quests").innerHTML = `<button class="pill today ${late ? "late" : ""}" data-today="1"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16v14H4zM4 10h16M9 3v4M15 3v4"/></svg>${t("today")}${due ? ` <b>${due}</b>` : ""}</button>` + open.map((n) => `<button class="pill" data-id="${n.id}"><span class="dot" style="background:${ISL_COLOR[islandOf(n.id)] || "#fff"}"></span>${esc(n.title)}${n.due ? ` <span class="due ${isLate(n.due) ? "late" : ""}">${dueText(n.due)}</span>` : ""}</button>`).join("");
  for (const [id, el] of Object.entries(labelEls)) {
    const md = districtMood(store, id), badge = el.querySelector(".badge");
    badge.textContent = md.overdue ? t("nOverdue", { n: md.overdue }) : md.soon ? t("nDueSoon", { n: md.soon }) : md.open ? t("nOpen", { n: md.open }) : t("allClear");
    el.querySelector(".nm").textContent = title(id);
    el.dataset.state = md.overdue ? "overdue" : md.soon ? "soon" : md.open ? "open" : "clear";
    badge.style.background = el.dataset.state === "open" ? ISL_COLOR[id] : "";
    map.setMood(id, md.state);
  }
  for (const r of ROOMS) { const n = store.children(r).length; roomEls[r].textContent = `${title(r)} · ${n}`; roomEls[r].classList.toggle("on", r === room); }
  const bag = store.unplaced().length; $("bagCount").textContent = bag; $("bagCount").hidden = !bag; $("bagBtn").classList.toggle("has", !!bag); $("bagCount").classList.toggle("old", td.bagDays > 3);
}
$("quests").addEventListener("click", (e) => { if (e.target.closest("[data-today]")) return openToday(); const b = e.target.closest("[data-id]"); if (b) openFor(b.dataset.id); });
$("today").addEventListener("click", () => openToday());

// ---------- R26 · celebrations ----------
let sound = true; try { sound = localStorage.getItem("life-sound") !== "off"; } catch (e) { /* storage unavailable */ }
const fx = createFx({ xpBar: $("xpBar"), levelBadge: $("lvl"), soundOn: () => sound, text: (k, v) => t(k, v) });
let justDone = null; const pendingCoins = {};
// Finish something through `act` (which returns the XP gained) and play the celebration it earned.
function finish(id, from, act, { isStep = false } = {}) {
  const n = store.get(id), levelBefore = store.level().level, wasClear = districtMood(store, islandOf(id)).state === "clear";
  const mark = store.mark(id); // R89: a "done" can be taken back for a few seconds (maybe the tap was meant to edit)
  justDone = id; const gained = act(); const after = store.get(id);
  const c = celebrationFor({ gained, isStep, questDone: isStep && !!after?.done, levelBefore, levelAfter: store.level().level });
  fx.play(c, from, { title: n.title });
  const place = islandOf(id), coinsAdded = c && map.walk.doors[place] ? (c.levelUp ? 30 : c.kind === "quest" ? 20 : c.kind === "task" ? 9 : 4) : 0;
  if (coinsAdded) pendingCoins[place] = Math.min(40, (pendingCoins[place] || 0) + coinsAdded);
  const again = c && after?.repeat && after.due && !isStep ? " · " + t("backAgain", { d: dueText(after.due) }) : "";
  toast(t(isStep ? "stepDoneT" : "doneT", { t: n.title }) + again, () => {
    store.undoTo(mark); if (coinsAdded) pendingCoins[place] = Math.max(0, (pendingCoins[place] || 0) - coinsAdded); toast(t("undoneT"));
  }, t("undo"), { big: true, ms: 10000 }); // R98 · a big Undo that stays 10 s
  if (c && !wasClear && place && districtMood(store, place).state === "clear") setTimeout(() => { if (store.get(id)?.done || after?.repeat) toast(t("districtClear", { place: title(place) })); }, 4800);
  setTimeout(() => { if (justDone === id) justDone = null; }, 700);
}

// ---------- sheets ----------
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const TYPE_ICON = {
  task: "", note: "M5 6h14M5 11h14M5 16h9", link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  photo: "M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7", document: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  item: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8", pet: "M7 10a2 2 0 1 0 0-.1M17 10a2 2 0 1 0 0-.1M10 6a2 2 0 1 0 0-.1M14 6a2 2 0 1 0 0-.1M8 17c0-3 2-5 4-5s4 2 4 5c0 2-8 2-8 0z",
  person: "M12 12a4 4 0 1 0 0-8a4 4 0 1 0 0 8M4 21c1-4 4-6 8-6s7 2 8 6",
};
const svgIcon = (t) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-top:3px;color:var(--muted)"><path d="${TYPE_ICON[t] || TYPE_ICON.note}"/></svg>`;
let sheetFor = null;
function itemHtml(n, { bag = false, where = "", goals = null } = {}) {
  const lead = n.type === "task" ? `<button class="check ${n.done ? "on" : ""} ${n.id === justDone ? "pop" : ""}" data-act="toggle" data-id="${n.id}" aria-label="${n.done ? t("doneReopen") : t("markDone")}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg></button>`
    : n.thumb ? `<img class="thumb" src="${n.thumb}" alt="" data-act="photo" data-id="${n.id}">` : svgIcon(n.type);
  const meta = [n.type !== "task" ? t("type_" + n.type) : "", n.due ? `<span style="font-weight:700;color:${isLate(n.due) ? "var(--bad)" : "var(--soon)"}">${dueText(n.due)}${n.time ? " " + n.time : ""}${n.time && n.remind === "alarm" ? " ⏰" : ""}</span>` : "", n.repeat ? `↻ ${repeatText(n.repeat)}` : "", n.effort > 1 ? t("effortN", { n: n.effort }) : "", where ? esc(where) : "", n.tags.includes("example") ? t("example") : "", n.notes && !where ? esc(n.notes) : ""].filter(Boolean).join(" · ");
  const wr = writtenShort(n.created, new Date(), lang); // R97 · when it was written down
  const steps = n.steps ? `<div class="steps">${n.steps.map((s, i) => `<button class="step ${s.done ? "on" : ""}" data-act="step" data-id="${n.id}" data-i="${i}"><i></i><span>${esc(s.title)}</span></button>`).join("")}</div>` : "";
  // R86 · addresses in the title are tappable in place; ones in the notes (and the item's own link) get a chip.
  const inTitle = new Set(urlsIn(n.title)), chips = [...new Set([n.url, ...urlsIn(n.notes)].filter((u) => u && !inTitle.has(u)))];
  const link = chips.map((u) => `<button class="chip" data-act="open" data-url="${esc(u)}">${esc(t("openLink", { u: shortUrl(u) }))}</button>`).join("") + (n.done ? "" : actChips(`${n.title}\n${n.notes}`)); // R110 · 📞 ✉ 🗺 from the text
  const claudeMark = n.forClaude && !n.done ? `<span class="clmark" title="${esc(t("cl_title"))}">✦</span>` : ""; // R93
  const prioMark = n.done ? "" : (n.urgent ? `<span class="pmark u" title="${esc(t("now_urgent"))}">⚡</span>` : "") + (n.important ? `<span class="pmark i" title="${esc(t("now_important"))}">★</span>` : ""); // R47
  const rMark = !n.done && isRoutine(n) ? `<span class="pmark r" title="${esc(t("routine"))}">🔁</span>` : "";
  const titleHtml = prioMark + rMark + claudeMark + linkParts(n.title).map((p) => p.url ? `<span class="ulink" data-act="open" data-url="${esc(p.url)}" role="link" title="${esc(p.url)}">${esc(p.short)}</span>` : esc(p.text)).join("");
  const sug = bag ? `<div class="row" style="gap:6px;flex-wrap:wrap">${(n.suggest.length ? n.suggest : ["home", "paperwork", "work"]).slice(0, 3).map((p, i) => `<button class="chip ${i === 0 ? "on" : ""}" data-act="place" data-id="${n.id}" data-to="${p}">→ ${esc(title(p))}</button>`).join("")}</div>` : "";
  const back = n.done ? `<button class="chip on reopen" data-act="reopen" data-id="${n.id}">↩ ${esc(t("jr_reopen"))}</button>` : ""; // R99
  return `<div class="item ${n.done ? "done" : ""}">${lead}<div class="main"><button class="t" data-act="edit" data-id="${n.id}" aria-label="${esc(t("editX", { t: n.title }))}">${titleHtml}</button>${meta ? `<div class="meta" data-act="edit" data-id="${n.id}">${meta}</div>` : ""}${wr ? `<div class="wr" data-act="edit" data-id="${n.id}">${esc(t("ed_added", { t: wr }))}</div>` : ""}${goalBadges(n, goals)}${steps}${link}${sug}${back}</div><button class="x ghost edit" data-act="edit" data-id="${n.id}" aria-label="${t("edit")}"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/></svg></button></div>`;
}
// R110 · buttons from the text, no AI: a phone number → 📞 the number, an address → ✉, "call…" → 📞 Call, "visit…" → 🗺 Map.
function actLabel(a) { return a.kind === "tel" ? "📞 " + a.label : a.kind === "mail" ? "✉ " + a.label : a.kind === "call" ? `📞 ${t("ac_call")}` : `🗺 ${t("ac_visit")}`; }
function actChips(text) { return actionsOf(text).map((a) => `<button class="chip act" data-act="open" data-url="${esc(a.href)}" dir="auto">${esc(actLabel(a))}</button>`).join(""); }
// R60 · a task that serves a goal says so; red when missing it has a price.
function goalBadges(n, goals) {
  if (n.type !== "task" || n.done) return "";
  const list = goals || goalsOfTask(store, n.id).map((g) => ({ id: g.id, title: g.title, stakes: g.goal.stakes, due: g.due, time: g.goal.time }));
  return list.map((g) => `<button class="gaff ${g.stakes === "hard" ? "hard" : ""}" data-act="gopen" data-id="${g.id}" dir="auto">${esc(g.stakes === "hard" ? t("affectsHard", { g: g.title, t: `${dueText(g.due)}${g.time ? " " + g.time : ""}` }) : t("affects", { g: g.title }))}</button>`).join("");
}
// R36 · the shop: coins buy decorations that appear in the district.
function openShop(district) {
  sheetFor = "shop:" + district; $("sheet").hidden = false; document.body.classList.add("sheet-open"); $("sheetTabs").hidden = true;
  $("sheetTitle").textContent = t("decorate", { place: title(district) }); $("sheetDot").style.background = ISL_COLOR[district]; $("sheetDot").innerHTML = pIcon(district);
  const used = decorationsFor(store, district).length, coins = store.coins();
  $("sheetSub").textContent = t("coinsSpots", { c: coins, s: SLOTS - used });
  $("sheetBody").innerHTML = (used >= SLOTS ? `<div class="empty">${t("fullyDecorated")}</div>` : "") + CATALOG.map((c) =>
    `<div class="item shopitem"><span class="sec-ic">${SHOP_ICON[c.id] || ""}</span><div class="main"><div class="t" style="cursor:default">${esc(t("item_" + c.id))}</div><div class="meta">${t("nCoins", { n: c.price })}</div></div><button class="btn ${coins >= c.price && used < SLOTS ? "primary" : ""}" data-act="buy" data-item="${c.id}" data-district="${district}" ${coins >= c.price && used < SLOTS ? "" : "disabled"} style="padding:8px 14px">${t("buy")}</button></div>`).join("")
    + `<p class="muted" style="font-size:12.5px;margin:4px 2px">${t("shopHelp")}</p>`;
}
const SHOP_ICON = {
  flowers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="3"/><path d="M12 11v9M8 16c2 0 4 1 4 4M16 16c-2 0-4 1-4 4"/></svg>',
  bench: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 11h16M4 15h16M6 15v4M18 15v4M5 7h14v4"/></svg>',
  tree: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="9" r="5"/><path d="M12 14v7"/></svg>',
  lamp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 21V9M9 5h6l-1 4h-4zM9 21h6"/></svg>',
  flag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 21V4M6 4h11l-2 4 2 4H6"/></svg>',
  fountain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 16h16l-2 4H6zM12 16V8M12 8c-2-3-5-3-6 0M12 8c2-3 5-3 6 0"/></svg>',
};
for (const d of store.decorations()) map.placeDecor(d.district, d.slot, d.item);

// R42 · Categories: rename any island or room; add new categories and remove them again.
function openCategories() {
  sheetFor = "categories"; $("sheet").hidden = false; $("menu").hidden = true; document.body.classList.add("sheet-open"); $("sheetTabs").hidden = true;
  $("sheetTitle").textContent = t("catTitle"); $("sheetSub").textContent = t("catSub"); $("sheetDot").style.background = "#ffc94d"; $("sheetDot").innerHTML = pIcon("custom");
  const row = (n) => `<form class="item catrow" data-cat="${n.id}"><span class="sec-ic" style="background:${ISL_COLOR[n.id] || "var(--well-2)"}">${pIcon(n.id)}</span><div class="main"><input value="${esc(title(n.id))}" aria-label="${esc(t("catRename"))}" maxlength="40"><div class="meta">${n.kind === "island" ? (map.walk.doors[n.id] ? t("catOnMap") : t("catListOnly")) + " · " : ""}${t(store.children(n.id).length === 1 ? "nThings" : "nThingsN", { n: store.children(n.id).length })}</div></div>${n.custom ? `<button type="button" class="btn danger" data-act="rmcat" data-id="${n.id}" style="padding:8px 12px">${t("catRemove")}</button>` : ""}</form>`;
  $("sheetBody").innerHTML = categories(store).map(row).join("") + `<div class="sec">${t("catRooms")}</div>` + store.children("home").filter((n) => n.type === "place").map(row).join("")
    + `<form class="addrow" id="catAddForm"><input placeholder="${esc(t("catAddPh"))}" maxlength="40"><button class="btn primary" style="padding:10px 14px">${t("catAdd")}</button></form><p class="muted" style="font-size:12px;margin:2px">${t("catBuiltin")}</p>`;
}
const reopenCity = async () => { await saved.flush(); location.reload(); }; // a new category on the map needs the city built again
$("sheetBody").addEventListener("change", (e) => {
  const f = e.target.closest("form.catrow"); if (!f) return;
  const r = renameCategory(store, f.dataset.cat, e.target.value);
  if (!r.ok) { toast(t(r.error === "taken" ? "catTaken" : "catNeedsName")); e.target.value = title(f.dataset.cat); } else toast(t("catRenamed"));
});
$("sheetBody").addEventListener("submit", (e) => {
  if (e.target.id !== "catAddForm" && !e.target.classList.contains("catrow")) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (e.target.classList.contains("catrow")) { e.target.querySelector("input").blur(); return; }
  const inp = e.target.querySelector("input"), r = addCategory(store, inp.value);
  if (!r.ok) { toast(t(r.error === "taken" ? "catTaken" : "catNeedsName")); return; }
  toast(t("catAdded", { name: store.get(r.id).title }));
  if (!firstCustom) setTimeout(reopenCity, 900); else openCategories();
}, true);

// R34 · Today: overdue, today and this week in one list.
function openToday() {
  sheetFor = "today"; $("sheet").hidden = false; $("menu").hidden = true; document.body.classList.add("sheet-open");
  const L = todayList(store, new Date(), { energy: hereNow().energy }), n = L.overdue.length + L.today.length + L.week.length; // R94: tired → small first
  $("sheetTitle").textContent = t("today"); $("sheetDot").style.background = "#ffc94d";
  $("sheetDot").innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16v14H4zM4 10h16M9 3v4M15 3v4"/></svg>`;
  $("sheetSub").textContent = n ? [L.overdue.length ? t("nOverdue", { n: L.overdue.length }) : "", L.today.length ? t("nToday", { n: L.today.length }) : "", L.week.length ? t("nThisWeek", { n: L.week.length }) : ""].filter(Boolean).join(" · ") : t("nothingDue");
  $("sheetTabs").hidden = true;
  const sec = (label, list, cls) => list.length ? `<div class="sec ${cls}">${label}</div>` + list.map((x) => { const node = store.get(x.id); return itemHtml(node, { where: x.path.map(title).join(t("sep")), goals: x.goals }); }).join("") : "";
  const notR = (l) => l.filter((x) => !isRoutine(store.get(x.id))), onlyR = [...L.overdue, ...L.today].filter((x) => isRoutine(store.get(x.id))); // שוטף gets its own section
  $("sheetBody").innerHTML = (L.empty ? `<div class="empty">${t("nothingDueEvening")}</div>` : sec(t("overdue"), notR(L.overdue), "late") + sec(t("today"), notR(L.today), "") + sec("🔁 " + t("routine"), onlyR, "routine") + sec(t("thisWeek"), notR(L.week), ""))
    + (!bridge.canBackup && store.all().filter((x) => !x.system).length > 3 && exportReminderDue(lsGet("life-backup-last")) ? `<button class="item bagline" data-act="backup"><span class="sec-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M8 11l4 4 4-4M5 19h14"/></svg></span><div class="main"><div class="t">${t("backupLine")}</div><div class="meta">${lsGet("life-backup-last") ? t("lastBackup", { d: lsGet("life-backup-last") }) : t("noBackup")} ${t("tapToSave")}</div></div></button>` : "")
    + (L.bag ? `<button class="item bagline" data-act="openbag"><span class="sec-ic">${pIcon("bag")}</span><div class="main"><div class="t">${t(L.bag === 1 ? "bagWaiting" : "bagWaitingN", { n: L.bag })}</div><div class="meta">${L.bagDays > 3 ? `<span style="color:var(--bad);font-weight:700">${t("bagOldest", { n: L.bagDays })}</span> ` : ""}${t(L.bag === 1 ? "tapToFileIt" : "tapToFileThem")}</div></div></button>` : "");
}
// R43 · Goals Board: what will be true, and by when. One card per goal: drawing, countdown, one first step.
const FLAG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4M5 4h12l-2.500 4L17 12H5"/></svg>`;
const leftText = (n) => {
  const L = timeLeft(n);
  const when = `${dueText(n.due)}${n.goal?.time ? " " + n.goal.time : ""}`;
  if (L.late) return { cls: "late", text: `${when} · ${t("goalLate", { t: L.days ? `${L.days}d` : `${L.hours}h` })}` };
  return { cls: L.days < 1 ? "soon" : "", text: `${when} · ${L.days ? t("leftDH", { d: L.days, h: L.hours }) : t("leftHM", { h: L.hours, m: L.minutes })}` };
};
function goalCard(n) {
  const st = n.goal.step, left = leftText(n);
  const step = st ? `<div class="gstep"><div class="gmain"><small>${t("firstStep")}</small><span dir="auto">${esc(st.title)}</span>${st.at ? ` <em>· ${esc(st.at)}</em>` : ""}</div>${n.goal.started ? `<span class="gstarted">✓ ${t("startedOn")}</span>` : `<button class="gb1" data-act="gstart" data-id="${n.id}">${t("started")}</button>`}<button class="gb2" data-act="gdone" data-id="${n.id}">${t("goalDone")}</button></div>`
    : `<form class="gstep gstepform" data-goal="${n.id}"><div class="gmain"><small>${t("firstStep")}</small><input name="t" dir="auto" placeholder="${esc(t("firstStepPh"))}" maxlength="120"></div><input name="at" type="time" aria-label="${esc(t("stepAt"))}"><button class="gb1">${t("setStep")}</button></form>`;
  const stuck = stuckReason(n);
  const banner = stuck ? `<button class="gstuck" data-act="gstuck" data-id="${n.id}">${esc(st ? t("stuckBanner", { s: st.title }) : t("stuckBannerNoStep"))}</button>` : "";
  const L = linkedTasks(store, n.id);
  const pv2 = progressView(n, L);
  const links = L.length ? `<div class="glinks">${L.map((x) => `<div class="glink ${x.done ? "done" : ""}"><button class="gtick sm" data-act="gltoggle" data-id="${x.id}" aria-label="${esc(t("markDone"))}">${x.done ? "✓" : ""}</button><span dir="auto">${esc(x.title)}</span>${x.due ? `<em>${esc(dueText(x.due))}${x.time ? " " + x.time : ""}</em>` : ""}</div>`).join("")}</div>` : "";
  const more = `${links}<div class="gmore"><button class="chip" data-act="gopen" data-id="${n.id}">${t("planBack")}${n.goal.path.length ? ` · ${n.goal.path.length}` : ""}</button><button class="chip" data-act="glink" data-id="${n.id}">${t("linkTask")}</button>${pv2 ? `<span class="gprog">${progText(pv2)}</span>` : ""}</div>`;
  return `<div class="gcard" data-goal="${n.id}"><div class="gtop"><div class="gimg">${goalArt(n.goal.object, n.goal.scene)}</div><div><b dir="auto">${esc(n.title)}</b><span class="gdue ${left.cls}">${left.text}</span></div></div>${banner}${step}${more}</div>`;
}
const progText = (pv) => pv.kind === "done" ? t("progDone", { n: pv.done, t: pv.total }) : t("progLeft", { n: pv.left });
// R44 · one goal: the path drawn from the finish (top) back to "you are here" (bottom), the backward
// question, one obstacle with an if–then plan. R45 · the stuck questions open here too.
let stuckFor = null, stuckPick = null;
function openGoal(id, { stuck = false } = {}) {
  const n = store.get(id); if (!n?.goal || n.goal.released) return openGoals();
  if (stuck && stuckFor !== id) { stuckFor = id; stuckPick = null; }
  sheetFor = "goal:" + id; $("sheet").hidden = false; $("menu").hidden = true; document.body.classList.add("sheet-open");
  const g = n.goal, left = leftText(n), pv = progressView(n);
  $("sheetTitle").textContent = n.title; $("sheetTitle").dir = "auto"; $("sheetDot").style.background = "#ffc94d"; $("sheetDot").innerHTML = FLAG;
  $("sheetSub").textContent = left.text + (pv ? " · " + progText(pv) : ""); $("sheetTabs").hidden = true;
  const st = g.step, earliest = g.path[0]?.title || n.title;
  const station = (x, i) => `<div class="gst ${x.done ? "done" : ""}"><div class="gsimg">${goalArt(x.object, x.scene)}</div><div class="gstx"><b dir="auto">${esc(x.title)}</b><input type="date" data-sdate="${i}" value="${esc(x.due || "")}" max="${esc(n.due)}" aria-label="${esc(t("stationDate"))}"></div>`
    + (x.done ? `<span class="gstarted">✓</span>` : `<button class="gtick" data-act="gst" data-i="${i}" aria-label="${esc(t("markDone"))}">✓</button>`) + `<button class="grm" data-act="grm" data-i="${i}" aria-label="${esc(t("removeStep"))}">×</button></div>`;
  const now = `<div class="gst now"><span class="gpin">${t("youAreHere")}</span><div class="gstx">${st ? `<small>${t("firstStep")}</small><b dir="auto">${esc(st.title)}</b>${st.at ? `<em> · ${esc(st.at)}</em>` : ""}` : `<small>${t("firstStep")}</small><em>—</em>`}</div>`
    + (st && !g.started ? `<button class="gb1" data-act="gstart" data-id="${id}">${t("started")}</button>` : st ? `<span class="gstarted">✓ ${t("startedOn")}</span>` : "") + `</div>`;
  let stuckHtml = "";
  if (stuckFor === id) {
    const need = stuckPick && ["missing", "time", "someone"].includes(stuckPick);
    stuckHtml = `<div class="gstuckbox"><div class="q">${t("stuckQ")}</div><div class="gchips">${STUCK_ANSWERS.map((a) => `<button class="chip ${stuckPick === a ? "on" : ""}" data-act="gans" data-a="${a}">${t("ans_" + a)}</button>`).join("")}</div>`
      + (need ? `<form class="addrow" id="gansForm" data-a="${stuckPick}"><input name="v" dir="auto" ${stuckPick === "time" ? 'type="time"' : ""} placeholder="${esc(t(stuckPick === "missing" ? "needWhat" : "whoAsk"))}" aria-label="${esc(t(stuckPick === "time" ? "newTime" : stuckPick === "missing" ? "needWhat" : "whoAsk"))}"><button class="btn primary" style="padding:10px 14px">${t("setStep")}</button></form>` : "")
      + `<div class="q">${t("stakesQ")}</div><div class="gchips">${STAKES.map((k) => `<button class="chip ${g.stakes === k ? "on" : ""}" data-act="gstake" data-k="${k}">${t("stakes_" + k)}</button>`).join("")}</div>`
      + `<button class="chip ghost" data-act="gnotnow">${t("notNow")}</button></div>`;
  }
  $("sheetBody").innerHTML = `<div class="gnav"><button class="chip" data-act="gback">‹ ${t("backToBoard")}</button>${stuckFor === id ? "" : `<button class="chip" data-act="gstuck" data-id="${id}">${t("imStuck")}</button>`}</div>` + stuckHtml
    + `<div class="gpath"><div class="gst goal"><div class="gsimg big">${goalArt(g.object, g.scene)}</div><div class="gstx"><b dir="auto">${esc(n.title)}</b><span class="gdue ${left.cls}">${left.text}</span></div><span class="gflag">${FLAG}</span></div>`
    + g.path.map((x, i) => ({ x, i })).reverse().map(({ x, i }) => station(x, i)).join("") + now + `</div>`
    + (() => { const L = linkedTasks(store, id); return `<div class="gplan"><label>${t("linked")}</label>${L.length ? L.map((x) => `<div class="glink ${x.done ? "done" : ""}"><button class="gtick sm" data-act="gltoggle" data-id="${x.id}" aria-label="${esc(t("markDone"))}">${x.done ? "✓" : ""}</button><span dir="auto">${esc(x.title)}</span><button class="grm" data-act="gunlink" data-g="${id}" data-id="${x.id}" aria-label="×">×</button></div>`).join("") : `<span class="muted" style="font-size:13px">${t("noLinked")}</span>`}<div class="row" style="gap:6px;flex-wrap:wrap"><button class="chip" data-act="glink" data-id="${id}">${t("linkTask")}</button><button class="chip" data-act="gmap">⇄ ${t("mapOpen")}</button></div><label style="margin-top:6px">${t("leadQ")}</label><div class="gchips">${[30, 60, 120, 1440].map((m) => `<button class="chip ${g.lead === m ? "on" : ""}" data-act="glead" data-m="${m}">${t("lead_" + m)}</button>`).join("")}</div></div>`; })()
    + `<form class="gplan" id="gPlanForm"><label dir="auto">${esc(t("justBefore", { x: earliest }))}</label><div class="addrow"><input name="v" dir="auto" maxlength="120" placeholder="${esc(t("justBeforePh"))}"><button class="btn primary" style="padding:10px 14px" name="add">${t("addBefore")}</button></div><button class="chip" name="now" value="1">${t("canDoNow")}</button></form>`
    + `<form class="gplan" id="gObstForm"><label>${t("obstacleT")}</label><input name="a" dir="auto" maxlength="120" placeholder="${esc(t("obstacleIf"))}" value="${esc(g.obstacle?.if || "")}"><input name="b" dir="auto" maxlength="120" placeholder="${esc(t("obstacleThen"))}" value="${esc(g.obstacle?.then || "")}"><button class="chip">${t("saveIfThen")}</button></form>`;
  if (stuckFor === id && g.asked !== isoDate(new Date())) store.markAsked(id);
}
// ---------- R60 · link tasks to a goal: a picker, and a map where lines connect goals and tasks ----------
let linkPick = new Set();
function openLinkPicker(gid, keep = false) {
  const g = store.get(gid); if (!g) return openGoals();
  sheetFor = "goallink:" + gid; $("sheet").hidden = false; $("menu").hidden = true; document.body.classList.add("sheet-open"); $("sheetTabs").hidden = true;
  $("sheetTitle").textContent = t("linkTitle"); $("sheetSub").textContent = g.title; $("sheetDot").style.background = "#ffc94d"; $("sheetDot").innerHTML = FLAG;
  const linked = new Set(g.goal.links), sug = linkSuggestions(store, gid);
  if (!keep) linkPick = new Set(sug.slice(0, 3).map((x) => x.id));
  const others = store.all().filter((n) => n.type === "task" && !n.done && !linked.has(n.id) && !sug.some((x) => x.id === n.id)).sort((a, b) => (a.due || "9").localeCompare(b.due || "9"));
  const row = (n, why) => `<button class="lrow ${linkPick.has(n.id) ? "on" : ""}" data-act="lpick" data-id="${n.id}"><span class="ck">${linkPick.has(n.id) ? "✓" : ""}</span><span class="lt"><b dir="auto">${esc(n.title)}</b><small>${esc([n.parent && n.parent !== "bag" ? title(islandOf(n.id) || n.parent) : t("inBag"), n.due ? dueText(n.due) + (n.time ? " " + n.time : "") : ""].filter(Boolean).join(" · "))}</small></span>${why ? `<span class="why">${esc([...why.words.map((w) => t("why_words", { w })), why.sameDay ? t("why_day") : ""].filter(Boolean).join(" · "))}</span>` : ""}</button>`;
  $("sheetBody").innerHTML = (sug.length ? `<div class="sec">${t("linkSuggested")}</div>` + sug.map((x) => row(store.get(x.id), x.why)).join("") : "")
    + (others.length ? `<div class="sec">${t("linkAll")}</div>` + others.map((n) => row(n)).join("") : "")
    + `<div class="lbar"><button class="btn primary" data-act="ldo" ${linkPick.size ? "" : "disabled"}>${t("linkN", { n: linkPick.size })}</button><button class="chip" data-act="gback">‹ ${t("backToBoard")}</button></div>`;
}
const MAP_COLORS = ["#ff7a6b", "#6aa9ff", "#5fe09a", "#ffcc3d", "#c79bff", "#ff9fd0", "#5fd4c4"];
let mapFrom = null;
function openGoalMap() {
  sheetFor = "goalmap"; $("sheet").hidden = false; $("menu").hidden = true; document.body.classList.add("sheet-open"); $("sheetTabs").hidden = true;
  $("sheetTitle").textContent = t("mapTitle"); $("sheetSub").textContent = t("mapSub"); $("sheetDot").style.background = "#ffc94d"; $("sheetDot").innerHTML = FLAG;
  const goals = goalBoard(store).open;
  if (!goals.length) { $("sheetBody").innerHTML = `<div class="empty">${t("mapNoGoals")}</div>`; return; }
  const color = new Map(goals.map((g, i) => [g.id, MAP_COLORS[i % MAP_COLORS.length]]));
  const linkedIds = new Set(goals.flatMap((g) => g.goal.links));
  const tasks = store.all().filter((n) => n.type === "task" && (!n.done || linkedIds.has(n.id))).sort((a, b) => (linkedIds.has(b.id) - linkedIds.has(a.id)) || (a.due || "9").localeCompare(b.due || "9")).slice(0, 40);
  const sugg = goals.flatMap((g) => linkSuggestions(store, g.id).slice(0, 2).filter((x) => tasks.some((n) => n.id === x.id)).map((x) => [g.id, x.id]));
  $("sheetBody").innerHTML = `<div class="gmap" id="gmap"><svg class="gmlines" id="gmlines"></svg><div class="gmcol goals">${goals.map((g) => `<div class="gmcard goal ${mapFrom === g.id ? "armed" : ""}" style="--c:${color.get(g.id)}" data-goal="${g.id}"><span class="gmdot" data-dot="g" data-id="${g.id}"></span><b dir="auto">${esc(g.title)}</b><small>${esc(leftText(g).text)}${g.goal.stakes === "hard" ? " · ⚑" : ""}</small></div>`).join("")}</div><div class="gmgap"></div>`
    + `<div class="gmcol">${tasks.map((n) => { const gs = goals.filter((g) => g.goal.links.includes(n.id)); return `<div class="gmcard task ${n.done ? "done" : ""}" style="--c:${gs.length ? color.get(gs[0].id) : "#9b97a3"}" data-task="${n.id}"><span class="gmdot" data-dot="t" data-id="${n.id}"></span><b dir="auto">${esc(n.title)}</b><small>${esc([title(islandOf(n.id) || n.parent), n.due ? dueText(n.due) : ""].filter(Boolean).join(" · "))}</small></div>`; }).join("")}</div></div>`;
  const draw = () => {
    const svg = $("gmlines"), box = $("gmap")?.getBoundingClientRect(); if (!svg || !box) return;
    svg.setAttribute("width", box.width); svg.setAttribute("height", box.height); svg.innerHTML = "";
    const at = (sel) => { const e = $("gmap").querySelector(sel)?.getBoundingClientRect(); return e ? [e.left + e.width / 2 - box.left, e.top + e.height / 2 - box.top] : null; };
    const line = (gid, tid, dashed) => {
      const a = at(`[data-dot="g"][data-id="${gid}"]`), b = at(`[data-dot="t"][data-id="${tid}"]`); if (!a || !b) return;
      const mx = (a[0] + b[0]) / 2, d = `M${a[0]} ${a[1]} C${mx} ${a[1]} ${mx} ${b[1]} ${b[0]} ${b[1]}`;
      svg.insertAdjacentHTML("beforeend", `<path d="${d}" stroke="${color.get(gid)}" stroke-width="3.2" fill="none" ${dashed ? 'stroke-dasharray="6 6" opacity=".75"' : ""}/><path class="gmhit" d="${d}" data-g="${gid}" data-t="${tid}" data-sug="${dashed ? 1 : 0}" stroke="transparent" stroke-width="18" fill="none"/>`);
    };
    for (const g of goals) for (const tid of g.goal.links) line(g.id, tid, false);
    for (const [gid, tid] of sugg) line(gid, tid, true);
  };
  requestAnimationFrame(draw);
  mapDraw = draw;
}
let mapDraw = null;
$("sheetBody").addEventListener("scroll", () => { if (sheetFor === "goalmap" && mapDraw) requestAnimationFrame(mapDraw); }, { passive: true });
// Drag from a dot to a dot (or tap one dot, then the other) to connect; tap a line to remove it.
{
  let drag = null;
  const dotAt = (x, y) => document.elementsFromPoint(x, y).map((e) => e.closest?.(".gmcard")).find(Boolean);
  const connect = (gid, tid) => { if (gid && tid) { store.linkTask(gid, tid); mapFrom = null; } };
  $("sheetBody").addEventListener("pointerdown", (e) => {
    if (sheetFor !== "goalmap") return;
    const c = e.target.closest(".gmcard"); if (!c) return;
    drag = { c, x: e.clientX, y: e.clientY, moved: false }; e.preventDefault();
  }, true);
  addEventListener("pointermove", (e) => {
    if (!drag || sheetFor !== "goalmap") return;
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) drag.moved = true;
    const svg = $("gmlines"), box = $("gmap").getBoundingClientRect();
    svg.querySelector(".gmtemp")?.remove();
    if (drag.moved) { const r = drag.c.querySelector(".gmdot").getBoundingClientRect(); svg.insertAdjacentHTML("beforeend", `<path class="gmtemp" d="M${r.left + r.width / 2 - box.left} ${r.top + r.height / 2 - box.top} L${e.clientX - box.left} ${e.clientY - box.top}" stroke="#fff" stroke-width="2.5" stroke-dasharray="4 5" fill="none"/>`); }
  });
  addEventListener("pointerup", (e) => {
    if (!drag || sheetFor !== "goalmap") { drag = null; return; }
    const from = drag.c, to = dotAt(e.clientX, e.clientY); const moved = drag.moved; drag = null;
    $("gmlines")?.querySelector(".gmtemp")?.remove();
    const gOf = (c) => c?.dataset.goal, tOf = (c) => c?.dataset.task;
    if (moved && to && to !== from) { connect(gOf(from) || gOf(to), tOf(to) || tOf(from)); return; }
    if (!moved) { // tap: arm a goal, then tap a task (or the other way round)
      if (gOf(from)) { mapFrom = mapFrom === gOf(from) ? null : gOf(from); openGoalMap(); }
      else if (tOf(from) && mapFrom) connect(mapFrom, tOf(from));
    }
  });
  $("sheetBody").addEventListener("click", (e) => {
    if (sheetFor !== "goalmap") return;
    const h = e.target.closest(".gmhit"); if (!h) return;
    e.stopImmediatePropagation();
    if (h.dataset.sug === "1") store.linkTask(h.dataset.g, h.dataset.t); else store.unlinkTask(h.dataset.g, h.dataset.t);
  }, true);
}
$("sheetBody").addEventListener("click", (e) => {
  const b = e.target.closest("[data-act=glink],[data-act=gmap],[data-act=lpick],[data-act=ldo],[data-act=gltoggle],[data-act=gunlink],[data-act=glead]"); if (!b) return;
  e.stopImmediatePropagation();
  const act = b.dataset.act;
  if (act === "glink") return openLinkPicker(b.dataset.id);
  if (act === "gmap") return openGoalMap();
  if (act === "gunlink") return store.unlinkTask(b.dataset.g, b.dataset.id);
  if (act === "glead") return store.setGoalLead(String(sheetFor).slice(5), +b.dataset.m);
  if (act === "lpick") { const id = b.dataset.id; if (linkPick.has(id)) linkPick.delete(id); else linkPick.add(id); return openLinkPicker(sheetFor.slice(9), true); }
  if (act === "ldo") { const gid = sheetFor.slice(9); for (const id of linkPick) store.linkTask(gid, id); linkPick = new Set(); return openGoals(); }
  if (act === "gltoggle") { const n = store.get(b.dataset.id); if (!n) return; if (n.done) store.reopen(n.id); else finish(n.id, b.getBoundingClientRect(), () => store.complete(n.id)); }
}, true);
// When the last open task of a goal is finished, offer to mark the goal achieved.
const askedAllDone = new Set();
store.on(() => {
  for (const g of goalBoard(store).open) if (allLinked(store, g.id) && !askedAllDone.has(g.id)) { askedAllDone.add(g.id); setTimeout(() => toast(t("allDoneQ")), 1400); }
});

// ---------- R52 · my week & memory ----------
const DAYS = [0, 1, 2, 3, 4, 5, 6];
const dayChips = (on, name) => `<span class="pfdays" data-name="${name}">${DAYS.map((d) => `<button type="button" class="chip ${on.includes(d) ? "on" : ""}" data-act="pfday" data-d="${d}">${t("day" + d)}</button>`).join("")}</span>`;
const daysText = (ds) => ds.map((d) => t("day" + d)).join(" ");
const pickedDays = (el) => [...el.querySelectorAll('[data-act="pfday"].on')].map((b) => +b.dataset.d);
const whenSet = (e) => e.source === "default" ? t("pf_default") : t(e.source === "learned" ? "pf_learned" : "pf_byMe", { d: new Date(e.at).toLocaleDateString(lang === "he" ? "he-IL" : undefined) });
// R93 stage 1 · notes for Claude: everything marked for Claude in one place, and a box to write a new one.
function openClaude() {
  sheetFor = "claude"; $("sheet").hidden = false; $("menu").hidden = true; document.body.classList.add("sheet-open");
  $("sheetTitle").textContent = t("cl_title"); $("sheetSub").textContent = t("cl_sub"); $("sheetDot").style.background = "#d9a6ff"; $("sheetDot").innerHTML = CLAUDE_ICON; $("sheetTabs").hidden = true;
  const list = claudeInbox(store);
  $("sheetBody").innerHTML = `<form class="addrow" id="claudeForm"><input dir="auto" maxlength="300" placeholder="${esc(t("cl_ph"))}" aria-label="${esc(t("cl_ph"))}"><button class="btn primary" style="padding:10px 14px">${t("cl_send")}</button></form>`
    + `<p class="muted" style="font-size:12.5px;margin:4px 2px 10px">${t("cl_how")}</p>`
    + (list.length ? list.map((n) => itemHtml(n, { where: n.parent && n.parent !== "bag" ? title(islandOf(n.id) || n.parent) : "" }) + `<div class="row" style="justify-content:flex-end;margin:-4px 4px 8px"><button class="chip" data-act="unclaude" data-id="${n.id}">✓ ${esc(t("cl_handled"))}</button></div>`).join("")
      : `<div class="empty">${t("cl_empty")}</div>`)
    + `<button class="btn" data-act="claudechat" style="width:100%;margin-top:6px">${t("m_claude")}</button>`;
  showSuggestions();
}
// R93 stage 2 · what Claude suggests: shown on top of the sheet; applied only on Accept (a delete asks again).
let sgList = [];
// In the owner's words: field names from the editor, place names, dates as "tomorrow" etc.
function sgText(sg) {
  if (sg.op !== "update") return describeSuggestion(store, sg);
  const L = { title: "e_name", type: "e_kind", due: "e_due", time: "e_time", parent: "e_place", notes: "e_notes", url: "e_link", effort: "e_effort", repeat: "e_repeats", remind: "e_remind" };
  const val = (k, v) => v == null || v === "" ? "—" : k === "parent" ? title(v) : k === "due" ? dueText(v) : k === "type" ? t("k_" + v) : k === "repeat" ? repeatText(v) : k === "remind" ? t("rm_" + v) : k === "forClaude" ? (v ? "✦" : "—") : String(v);
  return `${store.get(sg.id)?.title || "?"}: ` + Object.entries(sg.fields).map(([k, v]) => `${L[k] ? t(L[k]) : k} ${val(k, v)}`).join(" · ");
}
async function showSuggestions() {
  if (syncFlag() !== "on") return;
  try { sgList = await sync.suggestions(); } catch (e) { return; }
  if (sheetFor !== "claude" || !sgList.length) return;
  const box = document.createElement("div"); box.className = "sgbox";
  box.innerHTML = `<div class="sec">${t("sg_title", { n: sgList.length })}</div>` + sgList.map((sg, i) => `<div class="dvcard sg ${sg.op === "delete" ? "del" : ""}"><b dir="auto">${esc(sgText(sg))}</b>${sg.why ? `<small dir="auto">${esc(sg.why)}</small>` : ""}<div class="row" style="gap:6px;margin-top:6px"><button class="btn primary" data-act="sgok" data-i="${i}">${t(sg.op === "delete" ? "sg_delete" : "sg_ok")}</button><button class="chip" data-act="sgno" data-i="${i}">${t("sg_no")}</button></div></div>`).join("");
  $("sheetBody").prepend(box);
}
$("sheetBody").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act=sgok],[data-act=sgno]"); if (!b || sheetFor !== "claude") return;
  e.stopImmediatePropagation(); const sg = sgList[+b.dataset.i]; if (!sg) return;
  if (b.dataset.act === "sgok") {
    if (sg.op === "delete" && !confirm(t("sg_confirm", { t: store.get(sg.id)?.title || "" }))) return;
    const r = applySuggestion(store, sg, { confirmed: sg.op === "delete" });
    if (!r.ok) { toast(t("sg_fail")); return; }
    try { await sync.answer(sg.sid, "accepted"); } catch (err) { /* applied here; the server hears later */ }
    toast(t("sg_done"));
  } else { try { await sync.answer(sg.sid, "dismissed"); } catch (err) { toast(t("dv_noNet")); return; } }
  openClaude();
}, true);
const CLAUDE_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.200 6.800L21 12l-6.800 2.200L12 21l-2.200-6.800L3 12l6.800-2.200z"/></svg>';
$("sheetBody").addEventListener("submit", (e) => {
  if (e.target.id !== "claudeForm") return;
  e.preventDefault(); e.stopImmediatePropagation();
  const inp = e.target.querySelector("input"), v = inp.value.trim(); if (!v) return;
  const id = store.capture("@claude " + v); inp.value = ""; toast(t("cl_sent")); return id;
}, true);
$("sheetBody").addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]"); if (!b || sheetFor !== "claude") return;
  if (b.dataset.act === "unclaude") { e.stopImmediatePropagation(); store.update(b.dataset.id, { forClaude: false }); }
  if (b.dataset.act === "claudechat") { e.stopImmediatePropagation(); bridge.openExternal(lsGet("life-claude-url") || CLAUDE_CHAT); }
}, true);

function openProfile() {
  sheetFor = "profile"; $("sheet").hidden = false; $("menu").hidden = true; document.body.classList.add("sheet-open");
  $("sheetTitle").textContent = t("pf_title"); $("sheetSub").textContent = t("pf_sub"); $("sheetDot").style.background = "#6aa9ff"; $("sheetDot").innerHTML = pIcon("custom"); $("sheetTabs").hidden = true;
  const P = store.profile(), ww = store.profileEntry("workWeek"), er = store.profileEntry("errands");
  const list = (key, label) => { const e = store.profileEntry(key), v = P[key];
    return `<div class="sec">${t(label)}</div><div class="pfbox">${v.length ? v.map((r, i) => `<div class="pfrow"><b>${esc(daysText(r.days))}</b><span>${r.from}–${r.to}</span>${r.label ? `<em>${esc(r.label)}</em>` : ""}<button class="grm" data-act="pfrm" data-k="${key}" data-i="${i}" aria-label="×">×</button></div>`).join("") : `<div class="muted pfnone">${t("pf_none")}</div>`}`
      + `<form class="pfadd" data-k="${key}">${dayChips([], key)}<span class="pftimes"><input type="time" name="from" required aria-label="${esc(t("pf_from"))}"><span>–</span><input type="time" name="to" required aria-label="${esc(t("pf_to"))}"><button class="chip">${t("pf_add")}</button></span></form>${v.length ? `<small class="pfmeta">${whenSet(e)}</small>` : ""}</div>`; };
  const sugg = store.suggestions();
  $("sheetBody").innerHTML = `<div class="sec">${t("pf_work")}</div><form class="pfbox" id="pfWork">${dayChips(P.workWeek.days, "work")}<span class="pftimes"><input type="time" name="from" value="${P.workWeek.from}" aria-label="${esc(t("pf_from"))}"><span>–</span><input type="time" name="to" value="${P.workWeek.to}" aria-label="${esc(t("pf_to"))}"><button class="chip">${t("saveIfThen")}</button></span><small class="pfmeta">${whenSet(ww)}</small></form>`
    + list("restTimes", "pf_rest") + list("focusTimes", "pf_focus") + list("lowTimes", "pf_low")
    + `<div class="sec">${t("pf_errands")}</div><div class="pfbox pferr"><label><input type="checkbox" data-pf="friday" ${P.errands.friday ? "checked" : ""}> ${t("pf_friday")}</label><label><input type="checkbox" data-pf="saturday" ${P.errands.saturday ? "checked" : ""}> ${t("pf_saturday")}</label><small class="pfmeta">${whenSet(er)}</small></div>`
    + `<div class="sec">${t("pf_suggest")}</div>` + (sugg.length ? sugg.map((x) => `<div class="pfbox"><b>${esc(x.reason)}</b><div class="row"><button class="chip on" data-act="pfok" data-id="${x.id}">${t("pf_accept")}</button><button class="chip" data-act="pfno" data-id="${x.id}">${t("pf_reject")}</button></div></div>`).join("") : `<p class="muted" style="font-size:12.5px;margin:4px 2px">${t("pf_noSuggest")}</p>`);
}
$("sheetBody").addEventListener("submit", (e) => {
  const f = e.target; if (sheetFor !== "profile") return;
  e.preventDefault(); e.stopImmediatePropagation();
  const from = f.elements.from.value, to = f.elements.to.value, days = pickedDays(f);
  let r;
  if (f.id === "pfWork") r = store.setProfile("workWeek", { days, from, to });
  else { const k = f.dataset.k; r = store.setProfile(k, [...store.profile()[k], { days, from, to }]); }
  toast(t(r.ok ? "pf_saved" : "pf_bad"));
}, true);
$("sheetBody").addEventListener("click", (e) => {
  if (sheetFor !== "profile") return;
  const b = e.target.closest("[data-act]"); if (!b) return;
  if (b.dataset.act === "pfday") { e.preventDefault(); b.classList.toggle("on"); return; }
  e.stopImmediatePropagation();
  if (b.dataset.act === "pfrm") { const k = b.dataset.k, v = store.profile()[k]; v.splice(+b.dataset.i, 1); store.setProfile(k, v); }
  if (b.dataset.act === "pfok") store.acceptSuggestion(b.dataset.id);
  if (b.dataset.act === "pfno") { store.rejectSuggestion(b.dataset.id); openProfile(); }
}, true);
$("sheetBody").addEventListener("change", (e) => {
  const k = e.target.dataset?.pf; if (sheetFor !== "profile" || !k) return;
  e.stopImmediatePropagation(); const v = { ...store.profile().errands, [k]: e.target.checked }; store.setProfile("errands", v); toast(t("pf_saved"));
}, true);

// ---------- R51 · the activity log: every action with its time tag, and the raw inputs ----------
const stampText = (iso) => { const d = new Date(iso); return d.toLocaleString(lang === "he" ? "he-IL" : "en-GB", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }); };
// R98 · a "done" in the log can be opened or brought back from here.
const jDone = (x) => x.op === "update" && x.after?.done === true;
function jActs(x) {
  const n = x.id && store.get(x.id); if (!n || n.type === "place" || n.system) return "";
  return `<span class="jacts">${n.done ? `<button class="chip on" data-jreopen="${n.id}">↩ ${esc(t("jr_reopen"))}</button>` : ""}<button class="chip" data-jopen="${n.id}">${esc(t("jr_open"))}</button></span>`;
}
function openJournal(tab = "actions") {
  sheetFor = "journal:" + tab; $("sheet").hidden = false; $("menu").hidden = true; document.body.classList.add("sheet-open");
  const J = store.journal(), I = store.inputs(), N = 200;
  $("sheetTitle").textContent = t("jr_title"); $("sheetDot").style.background = "#b9a6ff"; $("sheetDot").innerHTML = pIcon("custom");
  $("sheetSub").textContent = t("jr_sub", { n: J.length, i: I.length, d: store.device() });
  const tabs = $("sheetTabs"); tabs.hidden = false;
  tabs.innerHTML = `<button class="chip ${tab === "actions" ? "on" : ""}" data-jtab="actions">${t("jr_actions")} · ${J.length}</button><button class="chip ${tab === "inputs" ? "on" : ""}" data-jtab="inputs">${t("jr_inputs")} · ${I.length}</button>`;
  const PF = { workWeek: "pf_work", restTimes: "pf_rest", focusTimes: "pf_focus", lowTimes: "pf_low", errands: "pf_errands" };
  const nameOf = (e) => e.key ? (PF[e.key] ? t(PF[e.key]) : e.key) : e.after?.title || store.get(e.id)?.title || "";
  const rows = tab === "inputs"
    ? I.slice(-N).reverse().map((x) => `<div class="jrow"><time>${stampText(x.at)}</time><span class="jop">${esc(x.kind)}</span><span class="jt" dir="auto">${esc(x.text)}</span><span class="jby">${t("by_" + x.by) || esc(x.by)} · ${esc(x.device)}</span></div>`)
    : J.slice(-N).reverse().map((x) => `<div class="jrow ${x.op}${jDone(x) ? " jdone" : ""}"><time>${stampText(x.at)}</time><span class="jop">${jDone(x) ? t("op_done") : t("op_" + x.op)}</span><span class="jt" dir="auto">${esc(store.get(x.id)?.type === "place" ? title(x.id) : nameOf(x))}${x.op === "update" || x.op === "state" ? ` <em>${esc((x.fields || []).join(", "))}</em>` : ""}</span><span class="jby">${t("by_" + x.by) || esc(x.by)} · ${esc(x.device)}</span>${jActs(x)}</div>`);
  $("sheetBody").innerHTML = rows.length ? rows.join("") + ((tab === "inputs" ? I : J).length > N ? `<p class="muted" style="font-size:12px">${t("jr_more", { n: N })}</p>` : "") : `<div class="empty">${t("jr_empty")}</div>`;
}
$("sheetBody").addEventListener("click", (e) => {
  const o = e.target.closest("[data-jopen]"), r = e.target.closest("[data-jreopen]"); if (!o && !r) return; e.stopImmediatePropagation();
  if (r) { store.reopen(r.dataset.jreopen); toast(t("jr_back", { t: store.get(r.dataset.jreopen)?.title || "" })); openJournal("actions"); }
  else openEditor(o.dataset.jopen);
}, true);
$("sheetTabs").addEventListener("click", (e) => { const b = e.target.closest("[data-jtab]"); if (b) { e.stopImmediatePropagation(); openJournal(b.dataset.jtab); } }, true);

// ---------- R53 · R54 · sync & devices ----------
// A device that joins an existing vault drops its own example items first, so they don't pile on
// top of the examples (or the real life) already in the vault.
const dropExamples = () => { store.as("app"); try { for (const n of store.all().filter((x) => x.tags.includes("example"))) store.remove(n.id); } finally { store.as("me"); } };
let dvView = null, shownCode = null, dvRequests = [], dvBusy = false;
const syncFlag = () => lsGet("life-sync"); // null | "on" | "pending" | "revoked"
const devName = () => (bridge.android ? "Phone" : /Android|iPhone|iPad/.test(navigator.userAgent) ? "Phone (browser)" : /Mac/.test(navigator.platform) ? "Mac" : /Win/.test(navigator.platform) ? "Windows computer" : "Computer");
const devKind = () => (bridge.android ? "phone" : "web");
const whenText = (iso) => (iso ? new Date(iso).toLocaleString(lang === "he" ? "he-IL" : "en-GB", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
function dvShell(sub) {
  sheetFor = "devices"; $("sheet").hidden = false; $("menu").hidden = true; document.body.classList.add("sheet-open");
  $("sheetTitle").textContent = t("dv_title"); $("sheetSub").textContent = sub; $("sheetDot").style.background = "#3ee88a"; $("sheetTabs").hidden = true;
  $("sheetDot").innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="11" height="8" rx="1.5"/><rect x="15" y="8" width="6" height="12" rx="1.5"/><path d="M6 16h6M9 12v4"/></svg>`;
}
const recoverForm = () => `<details class="dvlost"><summary>${t("dv_lost")}</summary><form class="addrow" id="dvRecover"><input name="c" autocomplete="off" spellcheck="false" placeholder="${esc(t("dv_recoverPh"))}"><button class="btn primary" style="padding:10px 14px">${t("dv_recover")}</button></form></details>`;
async function openDevices() {
  if (shownCode) {
    dvShell(t("dv_onOk"));
    $("sheetBody").innerHTML = `<div class="dvcard"><b>${t("dv_firstTitle")}</b><p>${t("dv_firstSub")}</p><div class="dvcode" dir="ltr">${esc(shownCode)}</div><div class="row" style="flex-wrap:wrap"><button class="chip" data-act="dvcopy">${t("dv_copy")}</button><button class="chip" data-act="dvsave">${t("dv_saveFile")}</button></div><button class="btn primary" data-act="dvwrote">${t("dv_wrote")}</button></div>`;
    return;
  }
  const flag = syncFlag();
  if (!flag && dvView !== "join") {
    dvShell(t("dv_offSub"));
    $("sheetBody").innerHTML = `<div class="dvcard"><p>${t("dv_intro")}</p><button class="btn primary" data-act="dvon">${t("dv_turnOn")}</button></div>` + recoverForm();
    return;
  }
  dvShell(t("dv_starting")); $("sheetBody").innerHTML = `<div class="empty">${t("dv_starting")}</div>`;
  let st;
  try { st = await sync.start(); } catch (e) { $("sheetBody").innerHTML = `<div class="empty">${t("dv_noNet")}</div>`; return; }
  if (sheetFor !== "devices") return;
  if (st === "on" && flag !== "on") lsSet("life-sync", "on");
  if (st === "revoked") { lsSet("life-sync", "revoked"); dvShell(t("dv_revoked")); $("sheetBody").innerHTML = `<div class="dvcard"><p>${t("dv_revokedSub")}</p><button class="btn primary" data-act="dvjoin">${t("dv_join")}</button></div>`; return; }
  if (st === "join") { dvShell(t("dv_joinTitle")); $("sheetBody").innerHTML = `<div class="dvcard"><b>${t("dv_joinTitle")}</b><p>${t("dv_joinSub")}</p><button class="btn primary" data-act="dvjoin">${t("dv_join")}</button></div>` + recoverForm(); return; }
  if (st === "pending") { const code = await sync.myCode(); dvShell(t("dv_waitTitle")); $("sheetBody").innerHTML = `<div class="dvcard"><b>${t("dv_waitTitle")}</b><p>${t("dv_waitSub")}</p><div class="dvcode" dir="ltr">${code}</div></div>` + recoverForm(); return; }
  if (st === "off") { lsSet("life-sync", ""); dvView = null; return openDevices(); }
  const [list, reqs] = await Promise.all([sync.devices(), sync.pending()]); dvRequests = reqs;
  const meId = (await keyStore.get("session"))?.uid;
  const DVI = { phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>', web: '<rect x="3" y="5" width="18" height="11" rx="1.5"/><path d="M8 20h8M12 16v4"/>', agent: '<path d="M12 3l2.200 6.800L21 12l-6.800 2.200L12 21l-2.200-6.800L3 12l6.800-2.200z"/>' };
  dvShell(t("dv_onSub", { n: list.filter((d) => !d.revoked_at).length }));
  const pend = store.syncPending(), at = lsGet("life-sync-at");
  $("sheetBody").innerHTML = `<div class="dvcard dvrow"><div><b>${at ? t("dv_synced", { t: whenText(at) }) : t("dv_never")}</b>${pend ? `<small>${t("dv_pending", { n: pend })}</small>` : ""}</div><button class="btn primary" data-act="dvsync">${t("dv_syncNow")}</button></div>`
    + (reqs.length ? `<div class="sec">${t("dv_requests")}</div>` + reqs.map((r) => `<div class="dvcard"><b>${esc(r.name)} <small>${esc(r.kind)}</small></b><div class="dvcode small" dir="ltr">${r.check}</div><p>${t("dv_checkCode", { c: r.check })}</p><div class="row" style="flex-wrap:wrap"><button class="btn primary" data-act="dvok" data-id="${r.id}">${r.kind === "agent" ? t("dv_approveAgent") : t("dv_approve")}</button>${r.kind === "agent" ? `<button class="btn" data-act="dvok" data-hours="720" data-id="${r.id}">${t("dv_approveAgent30")}</button>` : ""}<button class="chip" data-act="dvno" data-id="${r.id}">${t("dv_reject")}</button></div></div>`).join("") : "")
    + `<div class="sec">${t("dv_title")}</div>` + list.map((d) => `<div class="dvdev ${d.revoked_at ? "off" : ""}"><span class="dvic"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">${DVI[d.kind] || DVI.web}</svg></span><div><b>${esc(d.name)}${d.id === meId ? ` · ${t("dv_thisDevice")}` : ""}</b><small>${t("dv_role_" + d.role)}${d.revoked_at ? " · " + t("dv_revoked") : ""}${d.expires_at && !d.revoked_at ? " · " + t("dv_expires", { d: whenText(d.expires_at) }) : ""}</small></div>${d.id !== meId && !d.revoked_at ? `<button class="chip" data-act="dvrevoke" data-id="${d.id}" data-name="${esc(d.name)}">${t("dv_revoke")}</button>` : ""}</div>`).join("");
}
async function doSync(manual = false) {
  syncIcon("busy");
  try {
    const r = await sync.syncNow();
    if (r.state === "on") lsSet("life-sync-at", new Date().toISOString());
    if (r.state === "revoked") lsSet("life-sync", "revoked");
    if (manual) toast(r.state === "on" ? t("dv_synced", { t: whenText(new Date().toISOString()) }) : t("dv_notOn"));
    syncIcon(); return r;
  } catch (e) { if (manual) toast(t("dv_noNet")); syncIcon("bad"); return null; }
}
// R61 · the sync button in the top bar: tap syncs now (or opens Sync & devices while sync is off).
function syncIcon(now) {
  const b = $("syncBtn"); if (!b) return;
  const f = syncFlag(), on = f === "on";
  b.classList.toggle("busy", now === "busy"); b.classList.toggle("bad", now === "bad" || f === "revoked");
  b.classList.toggle("off", !on && f !== "pending"); b.classList.toggle("wait", on && now !== "busy" && store.syncPending() > 0);
  const at = lsGet("life-sync-at");
  b.title = on ? (at ? t("dv_synced", { t: whenText(at) }) : t("dv_never")) : t("m_devices");
}
$("syncBtn").addEventListener("click", () => { const f = syncFlag(); if (f === "on" || f === "pending") doSync(true); else openDevices(); });
$("sheetBody").addEventListener("click", async (e) => {
  if (sheetFor !== "devices") return;
  const b = e.target.closest("[data-act]"); if (!b) return;
  e.stopImmediatePropagation(); if (dvBusy) return; dvBusy = true;
  try {
    const a = b.dataset.act;
    if (a === "dvon") {
      toast(t("dv_starting"));
      const st = await sync.start();
      if (st === "off") { const { recoveryCode } = await sync.enable({ name: devName(), kind: devKind() }); lsSet("life-sync", "on"); lsSet("life-sync-at", new Date().toISOString()); shownCode = recoveryCode; }
      else if (st === "on") lsSet("life-sync", "on");
      else dvView = "join";
    }
    if (a === "dvjoin") { dropExamples(); await sync.requestJoin({ name: devName(), kind: devKind() }); lsSet("life-sync", "pending"); }
    if (a === "dvcopy") { try { await navigator.clipboard.writeText(shownCode); toast(t("dv_copied")); } catch (err) { /* no clipboard */ } dvBusy = false; return; }
    if (a === "dvsave") { bridge.saveFile("life-archipelago-recovery-code.txt", "text/plain", `Life Archipelago recovery code\n${shownCode}\n\nKeep it on paper or in a password manager.\n`); dvBusy = false; return; }
    if (a === "dvwrote") shownCode = null;
    if (a === "dvsync") await doSync(true);
    if (a === "dvok") { const r = dvRequests.find((x) => x.id === b.dataset.id); await sync.approve(r, { agent: r.kind === "agent", hours: Math.min(720, +b.dataset.hours || 24) }); /* read-only either way; 30 days for the evening report */ toast(t("dv_approved", { name: r.name })); }
    if (a === "dvno") { const r = dvRequests.find((x) => x.id === b.dataset.id); await sync.reject(r); toast(t("dv_rejected")); }
    if (a === "dvrevoke") { await sync.revoke(b.dataset.id); toast(t("dv_revokedOk", { name: b.dataset.name })); }
  } catch (err) { toast(err.message === "permission denied" ? t("dv_noNet") : err.message || t("dv_noNet")); }
  dvBusy = false; openDevices();
}, true);
$("sheetBody").addEventListener("submit", async (e) => {
  if (sheetFor !== "devices" || e.target.id !== "dvRecover") return;
  e.preventDefault(); e.stopImmediatePropagation();
  try { dropExamples(); await sync.recover({ code: e.target.elements.c.value, name: devName(), kind: devKind() }); lsSet("life-sync", "on"); lsSet("life-sync-at", new Date().toISOString()); toast(t("dv_onOk")); }
  catch (err) { toast(t("dv_badCode")); }
  openDevices();
}, true);

function openGoals() {
  sheetFor = "goals"; $("sheet").hidden = false; $("menu").hidden = true; document.body.classList.add("sheet-open");
  const B = goalBoard(store);
  $("sheetTitle").textContent = t("goals"); $("sheetDot").style.background = "#ffc94d"; $("sheetDot").innerHTML = FLAG;
  $("sheetSub").textContent = B.open.length ? t("goalsOpen", { n: B.open.length }) : t("goalsSub");
  $("sheetTabs").hidden = true;
  $("sheetBody").innerHTML = (B.open.length ? `<div class="gnav"><span></span><button class="chip" data-act="gmap">⇄ ${t("mapOpen")}</button></div>` : "") + `<form class="addrow" id="goalForm"><input placeholder="${esc(t("goalPh"))}" maxlength="200" aria-label="${esc(t("goalsSub"))}"><button class="btn primary" style="padding:10px 14px">${t("goalAdd")}</button></form>`
    + (B.open.length ? B.open.map(goalCard).join("") : `<div class="empty">${t("goalEmpty")}</div>`)
    + (B.open.length && B.suggestMore ? `<div class="gslot">+ ${t("roomForOne")}</div>` : "")
    + (B.done.length ? `<div class="sec">${t("achievedWeek")}</div><div class="gwon">${B.done.map((n) => `<span class="gth" title="${esc(n.title)}">${goalArt(n.goal?.object, n.goal?.scene)}</span>`).join("")}</div>` : "");
}
$("sheetBody").addEventListener("submit", (e) => {
  const f = e.target;
  if (f.id === "goalForm") {
    e.preventDefault(); e.stopImmediatePropagation();
    const inp = f.querySelector("input"), r = store.addGoal(inp.value);
    if (!r.ok) { toast(t(r.error === "when" ? "goalNeedsWhen" : "goalNeedsWhat")); return; }
    toast(t("goalAdded")); setTimeout(() => document.querySelector(`.gstepform[data-goal="${r.id}"] input`)?.focus(), 50);
  } else if (f.id === "gPlanForm") {
    e.preventDefault(); e.stopImmediatePropagation();
    const v = f.elements.v.value.trim(), id = sheetFor.slice(5); if (!v) { f.elements.v.focus(); return; }
    if (e.submitter?.name === "now") { store.nowStep(id, v); toast(t("stepAdded")); } else store.planBefore(id, v);
    setTimeout(() => $("gPlanForm")?.elements.v.focus(), 30);
  } else if (f.id === "gObstForm") {
    e.preventDefault(); e.stopImmediatePropagation();
    store.setObstacle(sheetFor.slice(5), f.elements.a.value, f.elements.b.value); toast(t("ifThenSaved"));
  } else if (f.id === "gansForm") {
    e.preventDefault(); e.stopImmediatePropagation();
    const id = sheetFor.slice(5), a = f.dataset.a, raw = f.elements.v.value.trim(); if (!raw) return;
    const r = store.answerStuck(id, a, a === "someone" ? t("askWho", { who: raw }) : raw);
    stuckFor = null; stuckPick = null; toast(r.action === "reschedule" ? t("rescheduled", { t: raw }) : t("stepAdded")); openGoal(id);
  } else if (f.classList.contains("gstepform")) {
    e.preventDefault(); e.stopImmediatePropagation();
    const v = f.elements.t.value.trim(); if (!v) { f.elements.t.focus(); return; }
    store.setGoalStep(f.dataset.goal, v, f.elements.at.value || null);
  }
}, true);
$("sheetBody").addEventListener("click", (e) => {
  const b = e.target.closest("[data-act=gstart],[data-act=gdone],[data-act=gopen],[data-act=gstuck],[data-act=gback],[data-act=gans],[data-act=gstake],[data-act=gnotnow],[data-act=gst],[data-act=grm]"); if (!b) return;
  e.stopImmediatePropagation();
  const gid = b.dataset.id || String(sheetFor).slice(5), act = b.dataset.act;
  if (act === "gopen") return openGoal(gid);
  if (act === "gstuck") return openGoal(gid, { stuck: true });
  if (act === "gback") { stuckFor = null; return openGoals(); }
  if (act === "gnotnow") { store.markAsked(gid); stuckFor = null; return openGoal(gid); }
  if (act === "gstake") { store.setStakes(gid, b.dataset.k); return; }
  if (act === "gst") return finish(gid, b.getBoundingClientRect(), () => store.completeStation(gid, +b.dataset.i), { isStep: true });
  if (act === "grm") return store.removeStation(gid, +b.dataset.i);
  if (act === "gans") {
    const a = b.dataset.a;
    if (["missing", "time", "someone"].includes(a)) { stuckPick = a; openGoal(gid); setTimeout(() => $("gansForm")?.elements.v.focus(), 30); return; }
    const r = store.answerStuck(gid, a); stuckFor = null; stuckPick = null;
    if (r.action === "release") { toast(t("released")); return openGoals(); }
    toast(t("madeSmaller")); return openGoal(gid);
  }
  if (act === "gstart") store.startGoal(b.dataset.id);
  else { const from = b.closest(".gcard").getBoundingClientRect(); finish(b.dataset.id, from, () => store.complete(b.dataset.id)); toast(t("goalCame")); }
}, true);
$("goalsBtn").addEventListener("click", () => openGoals());
$("sheetBody").addEventListener("change", (e) => { const i = e.target.dataset?.sdate; if (i === undefined || !String(sheetFor).startsWith("goal:")) return; e.stopImmediatePropagation(); store.setStationDue(sheetFor.slice(5), +i, e.target.value || null); }, true);

function openSheet(id) {
  if (id === "today") return openToday();
  if (id === "goals") return openGoals();
  if (id === "goalmap") return openGoalMap();
  if (String(id).startsWith("goallink:")) return openLinkPicker(id.slice(9), true);
  if (id === "profile") return openProfile();
  if (id === "devices") return openDevices();
  if (String(id).startsWith("journal:")) return openJournal(id.slice(8));
  if (id === "donelist") return openDoneList();
  if (String(id).startsWith("goal:")) return openGoal(id.slice(5));
  if (id === "categories") return openCategories();
  if (id === "claude") return openClaude();
  if (String(id).startsWith("shop:")) return openShop(id.slice(5));
  sheetFor = id; $("sheet").hidden = false; $("menu").hidden = true;
  const isBag = id === "bag";
  $("sheetTitle").textContent = isBag ? t("yourBag") : title(id);
  $("sheetDot").style.background = isBag ? "#ffc94d" : ISL_COLOR[islandOf(id)] || "#ffc94d"; $("sheetDot").innerHTML = pIcon(isBag ? "bag" : id);
  document.body.classList.add("sheet-open");
  const tabs = $("sheetTabs"); tabs.hidden = view !== "home" || isBag;
  if (!tabs.hidden) tabs.innerHTML = ROOMS.map((r) => `<button class="chip ${r === id ? "on" : ""}" data-room="${r}">${esc(title(r))} · ${store.children(r).length}</button>`).join("") + `<button class="chip ${id === "home" ? "on" : ""}" data-room="home">${t("wholeHome")}</button>`;
  const list = (id === "home" ? store.children("home").filter((n) => n.type !== "place") : store.children(id)).filter((n) => n.type !== "place");
  list.sort((a, b) => (a.done - b.done) || ((a.type === "task") === (b.type === "task") ? 0 : a.type === "task" ? -1 : 1) || (a.due || "9999").localeCompare(b.due || "9999"));
  const md = districtMood(store, id), things = list.filter((n) => n.type !== "task").length, nThings = (k) => t(k === 1 ? "nThings" : "nThingsN", { n: k });
  $("sheetSub").textContent = isBag ? (list.length ? t("bagSub", { n: list.length }) : t("nothingWaiting"))
    : [md.open ? t("nOpen", { n: md.open }) : t("allClearCap"), md.overdue ? t("nOverdue", { n: md.overdue }) : md.soon ? t("nDueSoon", { n: md.soon }) : "", things ? nThings(things) : ""].filter(Boolean).join(" · ");
  const shopFor = map.walk.doors[id] ? id : null;
  const empty = isBag ? t("bagEmpty") : t("placeEmpty");
  const open = list.filter((n) => !n.done), done = list.filter((n) => n.done);
  const fold = done.length ? `<details class="donefold"${doneOpen.has(id) ? " open" : ""} data-fold="${id}"><summary>✓ ${esc(t("doneFold", { n: done.length }))}</summary>${sortBag(done, "new").map((n) => itemHtml(n)).join("")}</details>` : "";
  const rs = splitRoutine(open), rsec = !isBag && rs.routine.length ? `<details class="routinefold" open><summary>🔁 ${esc(t("routineSec", { n: rs.routine.length }))}</summary>${rs.routine.map((n) => itemHtml(n)).join("")}</details>` : ""; // שוטף: its own section
  const body = isBag && open.length ? bagHtml(open) : rs.main.map((n) => itemHtml(n, { bag: isBag })).join("") + rsec;
  if (isBag) $("sheetSub").textContent = open.length ? t("bagSub", { n: open.length }) : t("nothingWaiting");
  $("sheetBody").innerHTML = (list.length ? body + fold : `<div class="empty">${empty}</div>`) +
    (shopFor ? `<button class="chip decorate" data-act="shop" data-district="${shopFor}">${esc(t("decorateChip", { place: title(shopFor), n: store.coins() }))}</button>` : "") +
    (isBag ? "" : `<form class="addrow" data-to="${id}"><input placeholder="${esc(t("addTo", { place: title(id) }))}"><button class="btn primary" style="padding:10px 14px">${t("add")}</button></form>`);
}
// R98 · the bag: grouped by the place the words point to (one tap files a whole group) or sorted by time.
let bagMode = null; const bagMore = new Set(), doneOpen = new Set();
function bagHtml(open) {
  bagMode ??= lsGet("life-bagsort") || "group";
  const modes = ["group", "new", "old", "due"].map((m) => `<button class="chip ${bagMode === m ? "on" : ""}" data-bagmode="${m}">${esc(t("bs_" + m))}</button>`).join("");
  const head = `<div class="bagbar">${modes}<button class="chip gold" data-act="triage">⚡ ${esc(t("tr_start"))}</button></div>`;
  if (bagMode !== "group") return head + sortBag(open, bagMode).map((n) => itemHtml(n, { bag: true })).join("");
  return head + bagGroups(open).map((g) => {
    const sure = g.place !== "unsure", more = bagMore.has(g.place), shown = more ? g.items : g.items.slice(0, 4);
    return `<section class="bgroup"><div class="bghead"><span class="sec-ic" style="background:${sure ? ISL_COLOR[g.place] || "var(--well-2)" : "var(--well-2)"}">${sure ? pIcon(g.place) : "?"}</span><b>${esc(sure ? t("bg_looks", { place: title(g.place) }) : t("bg_unsure"))} · ${g.items.length}</b>${sure ? `<button class="btn primary" data-act="placeall" data-to="${g.place}" data-ids="${g.items.map((n) => n.id).join(",")}">${esc(t("bg_all", { n: g.items.length, place: title(g.place) }))}</button>` : ""}</div>`
      + shown.map((n) => itemHtml(n, { bag: true })).join("")
      + (g.items.length > shown.length ? `<button class="chip more" data-bagmore="${g.place}">${esc(t("bg_more", { n: g.items.length - shown.length }))}</button>` : "") + `</section>`;
  }).join("");
}
$("sheetBody").addEventListener("click", (e) => {
  const m = e.target.closest("[data-bagmode]"), more = e.target.closest("[data-bagmore]"); if (!m && !more) return; e.stopImmediatePropagation();
  if (m) { bagMode = m.dataset.bagmode; lsSet("life-bagsort", bagMode); } else bagMore.add(more.dataset.bagmore);
  openSheet("bag");
}, true);
$("sheetBody").addEventListener("toggle", (e) => { const d = e.target.closest?.("[data-fold]"); if (d) { if (d.open) doneOpen.add(d.dataset.fold); else doneOpen.delete(d.dataset.fold); } }, true);
// R99 · menu → Recently done: every done item (any kind), newest first, each with a big "Bring back".
function openDoneList() {
  sheetFor = "donelist"; $("sheet").hidden = false; $("menu").hidden = true; document.body.classList.add("sheet-open"); $("sheetTabs").hidden = true;
  const L = recentlyDone(store.all());
  $("sheetTitle").textContent = t("dl_title"); $("sheetSub").textContent = t("dl_sub", { n: L.length }); $("sheetDot").style.background = "#5fe09a"; $("sheetDot").innerHTML = "✓";
  $("sheetBody").innerHTML = L.length ? L.map((n) => itemHtml(n, { where: [n.parent === "bag" ? t("inBag") : title(n.parent), t("dl_when", { t: writtenShort(n.updated, new Date(), lang) })].join(" · ") })).join("") : `<div class="empty">${esc(t("dl_empty"))}</div>`;
}
// R98 · "Sort 10": one thing at a time, big buttons, then a small reward.
let tri = null;
function openTriage() { tri = { queue: sortBag(store.unplaced(), "old").slice(0, 10).map((n) => n.id), i: 0, done: 0 }; renderTriage(); }
function renderTriage() {
  sheetFor = "triage"; $("sheet").hidden = false; $("menu").hidden = true; document.body.classList.add("sheet-open"); $("sheetTabs").hidden = true;
  $("sheetTitle").textContent = t("tr_title"); $("sheetDot").style.background = "#ffc94d"; $("sheetDot").innerHTML = pIcon("bag");
  while (tri.i < tri.queue.length && !(store.get(tri.queue[tri.i]) && store.get(tri.queue[tri.i]).parent === "bag" && !store.get(tri.queue[tri.i]).done)) tri.i++;
  const n = store.get(tri.queue[tri.i]), total = tri.queue.length;
  $("sheetSub").textContent = t("tr_sub", { i: Math.min(tri.i + 1, total), n: total, left: store.unplaced().length });
  if (!n) {
    if (!tri.rewarded && tri.done) { tri.rewarded = true; store.award(5 + tri.done, "triage"); fx.chime?.([659.25, 987.77]); }
    $("sheetBody").innerHTML = `<div class="trend"><div class="big">🎉</div><b>${esc(t("tr_end", { n: tri.done }))}</b><p class="muted">${esc(t("tr_left", { n: store.unplaced().length }))}</p><div class="row" style="gap:8px;justify-content:center">${store.unplaced().length ? `<button class="btn primary" data-tr="again">${esc(t("tr_again"))}</button>` : ""}<button class="btn" data-tr="close">${esc(t("s_close"))}</button></div></div>`;
    return;
  }
  const sug = suggestPlaces(n.title).slice(0, 4), wr = writtenShort(n.created, new Date(), lang);
  const today = isoDate(new Date()), tmr = isoDate(new Date(Date.now() + 864e5)), wk = isoDate(new Date(Date.now() + 6 * 864e5));
  $("sheetBody").innerHTML = `<div class="trbar"><i style="width:${(tri.i / total) * 100}%"></i></div>`
    + `<div class="trcard"><div class="trt" dir="auto">${esc(n.title)}</div><div class="muted">${esc([wr ? t("ed_added", { t: wr }) : "", n.due ? dueText(n.due) : ""].filter(Boolean).join(" · "))}</div></div>`
    + `<div class="trlab">${esc(t("tr_where"))}</div><div class="trgrid">${sug.map((p, k) => `<button class="trb ${k === 0 ? "first" : ""}" data-tr="place" data-to="${p}"><span class="sec-ic" style="background:${ISL_COLOR[p] || "var(--well-2)"}">${pIcon(p)}</span>${esc(title(p))}</button>`).join("")}</div>`
    + `<div class="trlab">${esc(t("tr_when"))}</div><div class="trrow"><button class="chip" data-tr="due" data-d="${today}">📅 ${esc(t("dl_today"))}</button><button class="chip" data-tr="due" data-d="${tmr}">${esc(t("dl_tomorrow"))}</button><button class="chip" data-tr="due" data-d="${wk}">${esc(t("tr_week"))}</button>${n.due ? `<button class="chip" data-tr="due" data-d="">${esc(t("tr_nodate"))}</button>` : ""}</div>`
    + `<div class="trrow end"><button class="btn" data-tr="doneit">✓ ${esc(t("tr_did"))}</button><button class="btn danger" data-tr="del">🗑 ${esc(t("tr_del"))}</button><button class="btn" data-tr="edit">✎</button><button class="btn" data-tr="skip">${esc(t("tr_skip"))} ›</button></div>`;
}
$("sheetBody").addEventListener("click", (e) => {
  if (sheetFor !== "triage") return; const b = e.target.closest("[data-tr]"); if (!b) return; e.stopImmediatePropagation();
  const k = b.dataset.tr, id = tri.queue[tri.i], n = store.get(id);
  if (k === "close") { closeSheet(); return; }
  if (k === "again") { openTriage(); return; }
  if (k === "edit") { openEditor(id); return; }
  if (k === "due") { store.update(id, { due: b.dataset.d || null }); return; } // the card stays: a date alone doesn't file it
  if (k === "place") { store.place(id, b.dataset.to); tri.done++; toast(t("placedIn", { place: title(b.dataset.to) }), () => { toBag([id]); tri.i = tri.queue.indexOf(id); tri.done--; renderTriage(); }); }
  if (k === "doneit") { const m = store.mark(id); store.update(id, { type: "task" }); store.complete(id); tri.done++; toast(t("doneT", { t: n.title }), () => { store.undoTo(m); tri.i = tri.queue.indexOf(id); tri.done--; renderTriage(); }, t("undo"), { big: true, ms: 10000 }); }
  if (k === "del") { const copy = JSON.parse(JSON.stringify(n)); store.remove(id); tri.done++; toast(t("tr_deleted"), () => { store.add(copy); tri.i = tri.queue.indexOf(id); tri.done--; renderTriage(); }, t("undo"), { big: true, ms: 10000 }); }
  if (k === "skip") tri.i++; // filed / done / deleted items drop out of the queue by themselves
  renderTriage();
}, true);
const refreshSheet = () => { if (sheetFor === "triage" && !$("sheet").hidden) return renderTriage(); if (sheetFor && !$("sheet").hidden) openSheet(sheetFor); };
function closeSheet() { $("sheet").hidden = true; sheetFor = null; document.body.classList.remove("sheet-open"); releaseCoins(); }
$("sheetClose").addEventListener("click", closeSheet);
$("edMarkDone").addEventListener("click", (e) => { if (!editing) return; const id = editing; closeEditor(); finish(id, e.currentTarget, () => store.complete(id)); }); /* owner 14.12: mark any item done from the editor */
$("edReopen").addEventListener("click", () => { if (!editing) return; store.reopen(editing); $("edDoneBar").hidden = true; toast(t("jr_back", { t: store.get(editing)?.title || "" })); });
$("sheetTabs").addEventListener("click", (e) => { const b = e.target.closest("[data-room]"); if (b) { if (b.dataset.room === "home") openSheet("home"); else selectRoom(b.dataset.room); } });
$("sheetBody").addEventListener("submit", (e) => {
  e.preventDefault(); const f = e.target.closest("form"); const inp = f.querySelector("input"); const v = inp.value.trim(); if (!v) return;
  const id = store.capture(v); store.place(id, f.dataset.to); inp.value = ""; toast(t("addedTo", { place: title(f.dataset.to) }));
});
$("sheetBody").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  const id = b.dataset.id, n = id ? store.get(id) : null;
  const from = b.getBoundingClientRect();
  if (b.dataset.act === "toggle") { if (n.done) store.reopen(id); else finish(id, from, () => store.complete(id)); }
  if (b.dataset.act === "step") finish(id, from, () => store.completeStep(id, +b.dataset.i), { isStep: true });
  if (b.dataset.act === "place") { store.place(id, b.dataset.to); toast(t("placedIn", { place: title(b.dataset.to) }), () => toBag([id])); }
  if (b.dataset.act === "placeall") { const ids = b.dataset.ids.split(",").filter((x) => store.get(x)); for (const x of ids) store.place(x, b.dataset.to); toast(t("placedAll", { n: ids.length, place: title(b.dataset.to) }), () => toBag(ids), t("undo"), { big: true, ms: 10000 }); }
  if (b.dataset.act === "triage") openTriage();
  if (b.dataset.act === "open") bridge.openExternal(b.dataset.url);
  if (b.dataset.act === "photo") { const src = await media.getImage(n.images[0]); if (src) showPhoto(src); }
  if (b.dataset.act === "edit") openEditor(id);
  if (b.dataset.act === "reopen") { store.reopen(id); toast(t("jr_back", { t: n.title })); }
  if (b.dataset.act === "openbag") openSheet("bag");
  if (b.dataset.act === "shop") openShop(b.dataset.district);
  if (b.dataset.act === "rmcat") { const name = store.get(b.dataset.id)?.title, wasOnMap = !!map.walk.doors[b.dataset.id]; if (removeCategory(store, b.dataset.id).ok) { toast(t("catRemoved", { name })); if (wasOnMap) setTimeout(reopenCity, 1200); else openCategories(); } }
  if (b.dataset.act === "buy") {
    const r = buy(store, b.dataset.district, b.dataset.item);
    if (!r.ok) { toast(t(r.reason === "coins" ? "notEnoughCoins" : r.reason === "full" ? "noSpot" : "cantBuy")); return; }
    const g = map.placeDecor(b.dataset.district, r.slot, b.dataset.item, true); walker.invalidate(); fx.chime([659.25, 987.77]);
    toast(t("decorPlaced", { item: t("item_" + r.item.id), place: title(b.dataset.district) })); closeSheet();
    if (view === "map" && g) { map.pan.set(0, 0, 0); map.pan.x = g.position.x - map.cam.userData.target.x; map.pan.z = g.position.z - map.cam.userData.target.z; map.v.zoom = Math.max(map.v.zoom, 1.6); }
  }
  if (b.dataset.act === "backup") { const d = isoDate(new Date()); bridge.saveFile(`life-backup-${d}.json`, "application/json", exportJSON(store)); lsSet("life-backup-last", d); toast(t("backupSaved")); refreshSheet(); }
});

// ---------- R38 · gestures: swipe a task right to tick it, left to edit it; long-press the bag to speak ----------
{
  let sw = null;
  $("sheetBody").addEventListener("pointerdown", (e) => { const row = e.target.closest(".item"); const box = row?.querySelector('[data-act="toggle"]'); if (!box || e.target.closest("input,button.step")) return; sw = { row, id: box.dataset.id, x: e.clientX, y: e.clientY, dx: 0, on: false }; });
  $("sheetBody").addEventListener("pointermove", (e) => {
    if (!sw) return; const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
    if (!sw.on && Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { sw = null; return; } // a scroll, not a swipe
    if (!sw.on && Math.abs(dx) > 14) sw.on = true;
    if (sw.on) { sw.dx = dx; sw.row.style.transition = "none"; sw.row.style.transform = `translateX(${dx}px)`; sw.row.classList.toggle("swipe-done", dx > 70); sw.row.classList.toggle("swipe-edit", dx < -70); }
  });
  const endSwipe = () => {
    if (!sw) return; const { row, id, dx, on } = sw; sw = null; row.style.transition = ""; row.style.transform = ""; row.classList.remove("swipe-done", "swipe-edit");
    if (!on) return; swallowClick = true; setTimeout(() => { swallowClick = false; }, 50);
    const rtl = document.documentElement.dir === "rtl", forward = rtl ? -dx : dx;
    if (forward > 70) { const n = store.get(id); if (n && !n.done) finish(id, row.getBoundingClientRect(), () => store.complete(id)); }
    else if (forward < -70) openEditor(id);
  };
  $("sheetBody").addEventListener("pointerup", endSwipe); $("sheetBody").addEventListener("pointercancel", endSwipe);
  $("sheetBody").addEventListener("click", (e) => { if (swallowClick) { e.stopPropagation(); e.preventDefault(); } }, true);
  let press = 0, pressed = false;
  $("bagBtn").addEventListener("pointerdown", () => { pressed = false; press = setTimeout(() => { pressed = true; navigator.vibrate?.(15); $("micBtn").click(); }, 550); });
  for (const ev of ["pointerup", "pointerleave", "pointercancel"]) $("bagBtn").addEventListener(ev, () => clearTimeout(press));
  $("bagBtn").addEventListener("click", (e) => { if (pressed) { e.stopImmediatePropagation(); pressed = false; } }, true);
}
let swallowClick = false;

// ---------- R33 · edit an item ----------
let editing = null;
const isoIn = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return isoDate(d); };
function openEditor(id) {
  const n = store.get(id); if (!n) return; editing = id;
  const opts = placeChoices(store).map((p) => `<option value="${p.id}" ${p.id === n.parent ? "selected" : ""}>${p.kind === "room" ? esc(t("homeSep")) : ""}${esc(title(p.id))}</option>`).join("");
  $("edTitle").value = n.title; $("edDue").value = n.due || ""; $("edNotes").value = n.notes || ""; $("edUrl").value = n.url || ""; $("edPlace").innerHTML = opts;
  $("edType").value = ["task", "note", "item", "link", "person", "pet", "document", "photo"].includes(n.type) ? n.type : "note";
  setEffort(n.effort || 1); renderSteps((n.steps || []).map((st, i) => ({ from: i, title: st.title, done: st.done })));
  const rv = n.repeat ? `${n.repeat.every}:${n.repeat.unit}` : "";
  if (rv && ![...$("edRepeat").options].some((o) => o.value === rv)) $("edRepeat").add(new Option(repeatText(n.repeat), rv));
  $("edRepeat").value = rv;
  $("edTime").value = n.time || ""; $("edRemind").value = n.remind || "notify"; $("edAlarmHelp").hidden = $("edRemind").value !== "alarm" || !!bridge.canRemind;
  $("edClaude").checked = !!n.forClaude; // R93
  $("edRoutine").checked = !!n.routine;
  for (const [id, on] of [["edUrgent", n.urgent], ["edImportant", n.important]]) $(id).setAttribute("aria-pressed", on ? "true" : "false"); // R47
  $("edDoneBar").hidden = !n.done; $("edMarkDone").hidden = !!n.done || n.type === "place" || n.type === "goal"; // R99 · a done item says so, with a way back
  renderEdPics(n);
  const sl = stampLine(n, lang); $("edStamp").textContent = sl.created ? t("ed_added", { t: sl.created }) + (sl.updated ? " · " + t("ed_changed", { t: sl.updated }) : "") : ""; // R67
  $("edError").textContent = ""; $("editor").hidden = false; editorTypeChanged(); grow($("edTitle")); grow($("edNotes"));
}
// R86 · the name and notes boxes grow with their text (the name up to 5 lines, the notes up to 12), then scroll.
function grow(el) { if (!el) return; el.style.height = "auto"; const line = parseFloat(getComputedStyle(el).lineHeight) || 20, max = line * (el.id === "edTitle" ? 5 : 12) + 22; el.style.height = Math.min(el.scrollHeight + 2, max) + "px"; el.style.overflowY = el.scrollHeight + 2 > max ? "auto" : "hidden"; }
for (const id of ["edTitle", "edNotes"]) $(id).addEventListener("input", () => grow($(id)));
// A name is one paragraph: Enter saves (as before), pasted line breaks become spaces.
$("edTitle").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("editorForm").requestSubmit(); } });
$("edTitle").addEventListener("input", () => { const v = $("edTitle").value; if (/[\r\n]/.test(v)) $("edTitle").value = v.replace(/\s*[\r\n]+\s*/g, " "); });
function setEffort(v) { $("edEffort").dataset.v = v; for (const b of $("edEffort").children) b.classList.toggle("on", +b.dataset.v === v); }
function renderSteps(list) {
  $("edSteps").innerHTML = list.map((st, i) => { const a = actionsOf(st.title)[0]; // R110 · a "call…/visit…" step gets its action button
    return `<div class="edstep" data-from="${st.from ?? ""}"><button type="button" class="ck${st.done ? " on" : ""}" data-act="ckstep" aria-pressed="${!!st.done}" aria-label="${esc(t("stepDone"))}"></button><input value="${esc(st.title)}" aria-label="${t("stepN", { n: i + 1 })}">${a ? `<button type="button" class="chip act" data-act="stepact" data-url="${esc(a.href)}">${esc(a.kind === "tel" || a.kind === "call" ? "📞" : a.kind === "mail" ? "✉" : "🗺")}</button>` : ""}<button type="button" class="x ghost" data-act="rmstep" aria-label="${t("removeStep")}">✕</button></div>`; }).join("");
  renderEdActs();
}
// R110 · in the editor: the item's action buttons, and when it says "call…/visit…" with no steps yet, a one-tap first step.
function renderEdActs() {
  const box = $("edActs"); if (!box) return; const text = `${$("edTitle").value}\n${$("edNotes").value}`, st = stepFor($("edTitle").value, lang);
  const hasStep = readSteps().some((x) => x.title.trim());
  box.innerHTML = actChips(text) + (st && !hasStep && $("edType").value === "task" ? `<button type="button" class="chip" data-act="addactstep" data-t="${esc(st.title)}">+ ${esc(t("ac_step", { t: st.title }))}</button>` : "");
  box.hidden = !box.innerHTML;
}
function readSteps() { return [...$("edSteps").children].map((r) => ({ from: r.dataset.from === "" ? null : +r.dataset.from, title: r.querySelector("input").value, done: r.querySelector(".ck").classList.contains("on") })); }
function editorTypeChanged() { const task = $("edType").value === "task"; for (const id of ["edDueRow", "edTimeRow", "edEffortRow", "edStepsRow", "edRepeatRow"]) $(id).hidden = !task; $("edUrlRow").hidden = $("edType").value !== "link" && !$("edUrl").value; }
function closeEditor() { $("editor").hidden = true; editing = null; }
$("edType").addEventListener("change", editorTypeChanged);
$("edRemind").addEventListener("change", () => { $("edAlarmHelp").hidden = $("edRemind").value !== "alarm" || !!bridge.canRemind; });
$("edEffort").addEventListener("click", (e) => { const b = e.target.closest("[data-v]"); if (b) setEffort(+b.dataset.v); });
$("edDueChips").addEventListener("click", (e) => { const b = e.target.closest("[data-days]"); if (b) $("edDue").value = b.dataset.days === "" ? "" : isoIn(+b.dataset.days); });
$("edRoutine").addEventListener("change", () => { if ($("edRoutine").checked && $("edType").value !== "task") { $("edType").value = "task"; editorTypeChanged(); } }); // שוטף is something to do
$("edActs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  if (b.dataset.act === "open") bridge.openExternal(b.dataset.url);
  if (b.dataset.act === "addactstep") renderSteps([...readSteps().filter((x) => x.title.trim()), { from: null, title: b.dataset.t }]);
});
for (const id of ["edTitle", "edNotes"]) $(id).addEventListener("input", () => renderEdActs());
$("edSteps").addEventListener("click", (e) => {
  const sa = e.target.closest('[data-act="stepact"]'); if (sa) { bridge.openExternal(sa.dataset.url); return; }
  if (e.target.closest('[data-act="rmstep"]')) e.target.closest(".edstep").remove();
  const ck = e.target.closest('[data-act="ckstep"]'); if (ck) { const on = !ck.classList.contains("on"); ck.classList.toggle("on", on); ck.setAttribute("aria-pressed", on); navigator.vibrate?.(10); }
});
$("edAddStep").addEventListener("click", () => { renderSteps([...readSteps(), { from: null, title: "" }]); $("edSteps").lastElementChild.querySelector("input").focus(); });
$("edCancel").addEventListener("click", closeEditor);
$("edClose").addEventListener("click", closeEditor);
$("editorForm").addEventListener("submit", (e) => {
  e.preventDefault(); if (!editing) return;
  const task = $("edType").value === "task", rp = $("edRepeat").value;
  const form = { title: $("edTitle").value, notes: $("edNotes").value, type: $("edType").value, parent: $("edPlace").value, url: $("edUrl").value, forClaude: $("edClaude").checked, routine: $("edRoutine").checked, urgent: $("edUrgent").getAttribute("aria-pressed") === "true", important: $("edImportant").getAttribute("aria-pressed") === "true" };
  if (task) Object.assign(form, { time: $("edTime").value, remind: $("edRemind").value, due: $("edDue").value || ($("edTime").value ? isoIn(0) : ""), effort: +$("edEffort").dataset.v, steps: readSteps(), repeat: rp ? { every: +rp.split(":")[0], unit: rp.split(":")[1] } : null });
  const r = applyEdit(store, editing, form);
  if (!r.ok) { $("edError").textContent = t(r.field === "due" ? "errDate" : r.field === "parent" ? "errPlace" : "errTitle"); $(r.field === "due" ? "edDue" : r.field === "parent" ? "edPlace" : "edTitle")?.focus(); return; }
  const moved = store.get(editing).parent, saved1 = store.get(editing); closeEditor(); toast(t("saved"));
  if (saved1.time && saved1.remind !== "none" && !bridge.canRemind && "Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
  if (sheetFor && moved !== sheetFor && sheetFor !== "home") toast(t("movedTo", { place: title(moved) }));
});
$("edDelete").addEventListener("click", () => { const n = store.get(editing); if (!n) return; const copy = { ...n }; closeEditor(); store.remove(copy.id); toast(t("deleted"), () => store.add(copy)); });
// R104 · the editor shows an item's pictures (tap = full size) and can add more: pick, or paste into the editor.
async function renderEdPics(n) {
  const box = $("edPics"), refs = n.images || [];
  box.innerHTML = refs.map((r, i) => `<img data-pic="${i}" alt="" src="${esc(i === 0 && n.thumb ? n.thumb : "")}">`).join("") + `<button type="button" class="addpic" id="edAddPic">${esc(t("e_addPic"))}<br><small>${esc(t("e_picHint"))}</small></button>`;
  refs.forEach(async (r, i) => { const src = await media.getImage(r).catch(() => null); const im = box.querySelector(`[data-pic="${i}"]`); if (im && src) im.src = src; else if (im && !im.src) im.remove(); });
}
async function addEdPics(files) {
  const n = editing && store.get(editing); if (!n || !files.length) return;
  const { images, thumb } = await media.storeImages(await Promise.all(files.map((f) => media.fileToDataURL(f))));
  store.update(n.id, { images: [...(n.images || []), ...images], thumb: n.thumb || thumb }); renderEdPics(store.get(n.id)); toast(t("e_picAdded"));
}
$("edPics").addEventListener("click", async (e) => {
  if (e.target.closest("#edAddPic")) { $("edPicInput").click(); return; }
  const im = e.target.closest("[data-pic]"); if (!im) return; const n = store.get(editing); const src = await media.getImage(n?.images?.[+im.dataset.pic]); if (src) showPhoto(src);
});
$("edPicInput").addEventListener("change", () => { const f = [...$("edPicInput").files]; $("edPicInput").value = ""; addEdPics(f); });
$("editor").addEventListener("paste", (e) => { const f = [...(e.clipboardData?.files || [])].filter((x) => x.type.startsWith("image/")); if (f.length) { e.preventDefault(); addEdPics(f); } });
function showPhoto(src) {
  const o = document.createElement("div"); o.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.88);display:grid;place-items:center;z-index:20";
  o.innerHTML = `<img src="${src}" style="max-width:96%;max-height:90%;border-radius:12px">`; o.addEventListener("click", () => o.remove()); document.body.append(o);
}

// ---------- navigation: map, islands, home rooms ----------
let flying = false;
async function fly(to, then) {
  if (flying) return; flying = true; const t0 = performance.now();
  $("fade").style.opacity = "1"; await wait(180);
  view = to; const w = world(); w.v.zoom = to === "home" ? 0.72 : 1.35; w.zoomGoal = 1;
  $("back").hidden = to !== "home"; renderHud(); placeLabels();
  $("fade").style.opacity = "0"; then?.(); await wait(280); flying = false;
  window.__lastFlyMs = Math.round(performance.now() - t0);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let hinted = true; try { hinted = !!localStorage.getItem("life-hinted"); } catch (e) { /* storage unavailable */ }
function hideHint() { if (hinted) return; hinted = true; try { localStorage.setItem("life-hinted", "1"); } catch (e) { /* ignore */ } $("hint").classList.add("out"); setTimeout(() => { $("hint").hidden = true; }, 450); }
if (!hinted) { $("hint").hidden = false; setTimeout(hideHint, 16000); }
function openIsland(id) { hideHint(); if (id === "home") fly("home", () => selectRoom(room)); else openSheet(id); }
function selectRoom(r) { room = r; renderHud(); openSheet(r); }
function openFor(id) {
  const n = store.get(id); if (!n) return;
  const place = n.type === "place" ? n.id : n.parent;
  if (place === "bag") return openSheet("bag");
  if (ROOMS.includes(place) || place === "home") { if (view !== "home") fly("home", () => (place === "home" ? openSheet("home") : selectRoom(place))); else place === "home" ? openSheet("home") : selectRoom(place); }
  else { if (view !== "map") fly("map", () => openSheet(place)); else openSheet(place); }
}
$("back").addEventListener("click", () => { closeSheet(); fly("map"); });
$("bagBtn").addEventListener("click", () => openSheet("bag"));

// ---------- look around (R29): drag to move, twist or right-drag to turn and tilt, pinch or wheel to zoom ----------
const el = renderer.domElement, ptrs = new Map(); let down = null, pinch = 0, twist = 0, midY = 0;
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const viewDist = (w) => (w.v.dist * w.cam.userData.fit) / w.v.zoom;
function turnView(w, dYaw, dPitch) {
  const v = w.v, L = w.cam.userData.limits; v.yawGoal = v.pitchGoal = null; W.turned = performance.now();
  v.yaw += dYaw; if (L.yaw) v.yaw = clamp(v.yaw, L.yaw[0], L.yaw[1]);
  v.pitch = clamp(v.pitch + dPitch, L.pitch[0], L.pitch[1]);
}
function turnBy(step) { const v = world().v, L = world().cam.userData.limits; let g = (v.yawGoal ?? v.yaw) + step; if (L.yaw) g = clamp(g, L.yaw[0], L.yaw[1]); v.yawGoal = g; hideHint(); }
function zoomView(w, k) { const L = w.cam.userData.limits; w.v.zoom = clamp(w.v.zoom * k, L.zoom[0], L.zoom[1]); w.zoomGoal = 0; }
el.addEventListener("contextmenu", (e) => e.preventDefault());
el.addEventListener("pointerdown", (e) => {
  el.setPointerCapture?.(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 1) down = { x: e.clientX, y: e.clientY, moved: false, pan: e.button === 1, turn: e.button !== 1 && (e.button === 2 || e.shiftKey || e.altKey) };
  else { down = null; const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); twist = Math.atan2(b.y - a.y, b.x - a.x); midY = (a.y + b.y) / 2; }
});
el.addEventListener("mousedown", (e) => { if (e.button === 1) e.preventDefault(); }); // no auto-scroll: the middle button pans
el.addEventListener("pointermove", (e) => {
  const prev = ptrs.get(e.pointerId); if (!prev) return; const cur = { x: e.clientX, y: e.clientY }; ptrs.set(e.pointerId, cur);
  const w = world();
  if (ptrs.size >= 2) { // two fingers: pinch zooms, twisting turns, sliding both up or down tilts
    const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), ang = Math.atan2(b.y - a.y, b.x - a.x), my = (a.y + b.y) / 2;
    if (pinch && d) zoomView(w, d / pinch);
    turnView(w, turn(twist, ang), (my - midY) * 0.006); hideHint();
    pinch = d; twist = ang; midY = my; return;
  }
  if (!down) return; if (Math.hypot(cur.x - down.x, cur.y - down.y) > 9) down.moved = true;
  if (!down.moved) return; hideHint();
  const dx = cur.x - prev.x, dy = cur.y - prev.y;
  if (down.turn || (!down.pan && mode === "walk" && view === "map")) { turnView(w, -dx * 0.006, dy * 0.005); return; }
  const { right, forward } = panBasis(w.v.yaw), upp = (2 * viewDist(w) * Math.tan((w.cam.fov * Math.PI) / 360)) / innerHeight, f = (dy * upp) / Math.max(0.3, Math.sin(w.v.pitch));
  w.pan.x += -dx * upp * right[0] + f * forward[0]; w.pan.z += -dx * upp * right[2] + f * forward[2]; w.pan.clampLength(0, view === "map" ? 17 : 7);
});
function endPtr(e) { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = 0; const d = down; down = null; return d; }
el.addEventListener("pointercancel", endPtr);
el.addEventListener("pointerup", (e) => {
  const d = endPtr(e); if (!d || d.moved || d.pan) return; // a middle click never opens anything
  const w = world(); ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, w.cam);
  if (view === "map") { // things that react when touched (R32): the balloon bobs, a ball gets a kick
    const poked = ray.intersectObjects([map.balloon, ...map.toys.map((t) => t.mesh)], true)[0];
    if (poked) { let o = poked.object; while (o.parent && o !== map.balloon && !o.userData.toy) o = o.parent; poke(o); return; }
  }
  const p = new THREE.Vector3(); if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), view === "map" ? -0.26 : 0), p)) return;
  if (view === "map") {
    // Tall buildings hide the ground behind them, so hit the buildings themselves first.
    let best = null, hit = null;
    for (const h of ray.intersectObjects(Object.values(map.G), true)) { let o = h.object; while (o && !o.userData.district) o = o.parent; if (o) { best = o.userData.district; hit = h.point; break; } }
    if (mode === "walk") { // a tap on a building walks to its door; a tap on the ground walks to that spot
      hideHint(); const ground = !hit || hit.y < 0.75, spot = hit && ground ? [hit.x, hit.z] : [p.x, p.z];
      if (best && !ground && W.arrived === best) openIsland(best); else walkTo(best && !ground ? map.walk.doors[best] : spot);
      return;
    }
    if (!best) { let bd = 1e9; for (const isl of map.isles) { const dd = Math.hypot(p.x - isl.pos[0], p.z - isl.pos[1]); if (dd < isl.radius && dd < bd) { bd = dd; best = isl.id; } } }
    if (best) openIsland(best); else closeSheet();
  }
  else selectRoom(Math.abs(p.x) > 6.3 || Math.abs(p.z) > 4.8 ? "garden" : p.x < 0 ? (p.z > 0 ? "living" : "bedroom") : (p.z > 0 ? "kitchen" : "office")); // R87: outside the walls is the garden
});
el.addEventListener("wheel", (e) => { e.preventDefault(); zoomView(world(), e.deltaY > 0 ? 0.92 : 1.08); }, { passive: false });
$("rotL").addEventListener("click", () => turnBy(-Math.PI / 4));
$("rotR").addEventListener("click", () => turnBy(Math.PI / 4));
let gPending = false;
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { document.activeElement?.blur?.(); onBack(true); return; }
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "")) return;
  const k = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  // R38 · desktop keys: / search, n new, t Today, g then a letter opens a district
  if (gPending) { gPending = false; const id = { h: "home", w: "work", p: "paperwork", f: "family", e: "health", b: "bag" }[k]; if (id) { e.preventDefault(); id === "home" ? openIsland("home") : openSheet(id); } return; }
  if (k === "/") { e.preventDefault(); $("searchBtn").click(); return; }
  if (k === "n") { e.preventDefault(); $("capInput").focus(); return; }
  if (k === "t") { e.preventDefault(); openToday(); return; }
  if (k === "g") { gPending = true; setTimeout(() => { gPending = false; }, 1200); return; }
  if (k === "q") turnBy(-Math.PI / 4); if (k === "e") turnBy(Math.PI / 4);
  if (WALK_KEYS[k] && mode === "walk") { W.keys.add(k); W.path = null; e.preventDefault(); }
});
window.addEventListener("keyup", (e) => W.keys.delete(e.key.toLowerCase()));

// ---------- R31 · walk in the city: tap where to go, the camera follows behind you ----------
const walker = makeWalker(map.walk), me = map.player;
const WALK_KEYS = { w: [0, 1], arrowup: [0, 1], s: [0, -1], arrowdown: [0, -1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };
const W = { path: null, keys: new Set(), arrived: null, k: 0, dist: 8.5, told: false, turned: 0, arm: 99, armNow: 8.5 };
const arm = new THREE.Raycaster();
let mode = "overview";
const nearDoor = () => Object.entries(map.walk.doors).find(([, d]) => Math.hypot(me.position.x - d[0], me.position.z - d[1]) < 1.2)?.[0] || null;
function setWalk(on) {
  mode = on ? "walk" : "overview"; const v = map.v;
  $("walkBtn").classList.toggle("on", on); $("walkBtn").setAttribute("aria-pressed", on); map.doorMarks.visible = on; document.body.classList.toggle("walking", on);
  W.path = null; W.keys.clear(); closeSheet(); hideHint();
  if (on) { W.back = { pitch: v.pitch, yaw: v.yaw }; W.arrived = nearDoor(); v.pitchGoal = 0.36; map.zoomGoal = 1; if (!W.told) { W.told = true; toast(t("walkTip")); } }
  else { v.pitchGoal = W.back?.pitch ?? v.pitch; if (W.back) v.yawGoal = v.yaw + turn(v.yaw, W.back.yaw); map.zoomGoal = 1; me.userData.state = null; }
}
function walkTo(pt) { if (pt) W.path = walker.route(me.position.x, me.position.z, pt[0], pt[1]); }
$("walkBtn").addEventListener("click", () => { if (view === "map") setWalk(mode !== "walk"); });
function walkTick(real) {
  let dx = 0, dz = 0;
  if (W.keys.size) { const { right, forward } = panBasis(map.v.yaw); let sx = 0, sy = 0; for (const k of W.keys) { sx += WALK_KEYS[k][0]; sy += WALK_KEYS[k][1]; } dx = right[0] * sx + forward[0] * sy; dz = right[2] * sx + forward[2] * sy; }
  else { // follow the route, one waypoint at a time
    while (W.path?.length && Math.hypot(W.path[0][0] - me.position.x, W.path[0][1] - me.position.z) < 0.12) W.path.shift();
    if (W.path?.length) { dx = W.path[0][0] - me.position.x; dz = W.path[0][1] - me.position.z; }
  }
  const len = Math.hypot(dx, dz), moving = len > 0;
  if (moving) {
    dx /= len; dz /= len;
    let left = Math.min(3.4 * Math.min(0.12, real), W.keys.size ? 9 : len), ok = true;
    while (left > 1e-4 && ok) { const st = Math.min(0.09, left); left -= st; [me.position.x, me.position.z, ok] = walker.step(me.position.x, me.position.z, dx * st, dz * st); }
    if (!ok) W.path = null; // blocked (only happens with the keys: routes are clear)
    me.rotation.y += turn(me.rotation.y, Math.atan2(dx, dz)) * Math.min(1, real * 10);
    // Chase camera: drift round behind you as you walk, unless you turned the view yourself a moment ago.
    if (performance.now() - (W.turned || 0) > 2500 && map.v.yawGoal == null) map.v.yaw += turn(map.v.yaw, Math.atan2(-dx, -dz)) * (1 - Math.exp(-1.1 * Math.min(0.12, real)));
    // Walking over a reward coin picks it up: +1 coin, at most 5 from each burst.
    for (let i = physics.bodies.length - 1; i >= 0; i--) {
      const b = physics.bodies[i]; if (b.kind !== "coin" || Math.hypot(b.p[0] - me.position.x, b.p[2] - me.position.z) > 0.5 || b.p[1] > me.position.y + 1.2) continue;
      physics.bodies.splice(i, 1); const k = b.data.burst; picked[k] = (picked[k] || 0) + 1;
      if (picked[k] <= 5) { store.earnCoins(1, "picked up"); fx.chime([1046.5]); }
    }
    // Walking into a ball kicks it.
    for (const t of map.toys) { const b = t.body; if (Math.hypot(b.p[0] - me.position.x, b.p[2] - me.position.z) < b.r + 0.34 && b.p[1] < me.position.y + 0.8) physics.kick(b, dx * 6.5, 3.4, dz * 6.5); }
  }
  me.position.y += (walker.groundY(me.position.x, me.position.z) - me.position.y) * Math.min(1, real * 12);
  me.userData.state = moving ? { walking: true } : {};
  // Reaching a door opens that place; you have to step away before it opens again.
  for (const [id, d] of Object.entries(map.walk.doors)) {
    const dd = Math.hypot(me.position.x - d[0], me.position.z - d[1]);
    if (dd < 0.3 && W.arrived !== id) { W.arrived = id; W.path = null; openIsland(id); } else if (W.arrived === id && dd > 2.2) W.arrived = null;
  }
}

// ---------- R32 · things react physically: balls, the balloon, reward coins ----------
const physics = createPhysics({ groundY: walker.groundY, inCity: (x, z) => walker.inCity(x, z, 0.1), solids: map.walk.solids });
for (const t of map.toys) t.body = physics.add({ p: [t.mesh.position.x, t.mesh.position.y, t.mesh.position.z], r: t.r, bounce: 0.62, drag: 0.7, home: t.home, kind: "toy" });
const coinNone = new THREE.Matrix4().makeScale(0, 0, 0); let coinsShown = 0;
const coinM = new THREE.Matrix4(), coinQ = new THREE.Quaternion(), coinE = new THREE.Euler(), coinS = new THREE.Vector3(1, 1, 1), coinP = new THREE.Vector3();
function poke(o) {
  if (o === map.balloon) { map.balloon.userData.vy = (map.balloon.userData.vy || 0) + 4.5; fx.chime([659.25]); return; }
  const t = map.toys.find((q) => q.mesh === o); if (!t) return;
  const { forward } = panBasis(map.v.yaw), sp = 5 + Math.random() * 2.5, a = (Math.random() - 0.5) * 1.2;
  physics.kick(t.body, (forward[0] * Math.cos(a) - forward[2] * Math.sin(a)) * sp, 5.5, (forward[0] * Math.sin(a) + forward[2] * Math.cos(a)) * sp);
}
// Coins earned while a sheet covered the city burst out of that place's door once you can see it.
let burstN = 0; const picked = {};
function releaseCoins() { burstN++;
  for (const [id, n] of Object.entries(pendingCoins)) {
    delete pendingCoins[id]; const d = map.walk.doors[id]; if (!d || view !== "map") continue;
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, sp = 1.2 + Math.random() * 2.6; physics.add({ p: [d[0], 0.9 + Math.random() * 0.5, d[1]], v: [Math.cos(a) * sp, 6 + Math.random() * 4.5, Math.sin(a) * sp], r: 0.16, bounce: 0.5, drag: 1.4, life: 5.5 + Math.random() * 2, kind: "coin", data: { spin: Math.random() * 6, burst: burstN } }); }
  }
}
function physicsTick(dt) {
  for (const e of physics.step(dt)) if (e.type === "splash") map.splash(e.at[0], e.at[2]);
  for (const t of map.toys) { const b = t.body; t.mesh.position.set(b.p[0], b.p[1], b.p[2]); t.mesh.rotation.x += (b.v[2] * dt) / b.r; t.mesh.rotation.z -= (b.v[0] * dt) / b.r; }
  let n = 0;
  for (const b of physics.bodies) {
    if (b.kind !== "coin" || n >= 48) continue;
    const fade = Math.min(1, (b.life - b.age) * 2.5); coinE.set(b.data.spin + b.age * (b.asleep ? 0 : 6), b.age * 3, 0); coinQ.setFromEuler(coinE); coinS.setScalar(Math.max(0.01, fade)); coinP.set(b.p[0], b.p[1], b.p[2]);
    map.coins.setMatrixAt(n++, coinM.compose(coinP, coinQ, coinS));
  }
  for (let i = n; i < coinsShown; i++) map.coins.setMatrixAt(i, coinNone);
  if (n || coinsShown) map.coins.instanceMatrix.needsUpdate = true; coinsShown = n;
}

// ---------- capture: text, voice, photo, scan, share ----------
$("capForm").addEventListener("submit", (e) => {
  e.preventDefault(); const v = $("capInput").value.trim(); if (!v) return;
  const id = store.capture(v, { source: viaVoice ? "voice" : "text" }); $("capInput").value = ""; viaVoice = false;
  const n = store.get(id); toast(`${n.due ? t("inBagDue", { d: dueText(n.due) }) : t("inBag")} · ${t("suggests", { place: title(n.suggest[0]) })}`);
  bounceBag();
});
const bounceBag = () => $("bagBtn").animate([{ transform: "translateX(-50%) scale(1)" }, { transform: "translateX(-50%) scale(1.18)" }, { transform: "translateX(-50%) scale(1)" }], { duration: 380 });
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const speechLang = () => (/^he|^iw/.test(navigator.language) ? "he-IL" : "en-US");
let rec = null, viaVoice = false;
$("micBtn").addEventListener("click", () => {
  if (bridge.canNativeVoice) { bridge.voice(speechLang()); return; }
  if (!SR) { toast(t("noVoice")); return; }
  if (rec) { rec.stop(); return; }
  rec = new SR(); rec.lang = speechLang(); rec.interimResults = true;
  $("micBtn").classList.add("live");
  rec.onresult = (ev) => { $("capInput").value = [...ev.results].map((r) => r[0].transcript).join(" "); };
  rec.onend = () => { $("micBtn").classList.remove("live"); rec = null; if ($("capInput").value.trim()) { viaVoice = true; $("capForm").requestSubmit(); } };
  rec.start();
});
$("camBtn").addEventListener("click", () => $("photoInput").click());
$("photoInput").addEventListener("change", async () => {
  const f = $("photoInput").files[0]; $("photoInput").value = ""; if (!f) return;
  const { images, thumb } = await media.storeImages([await media.fileToDataURL(f)]);
  const pid = store.add({ type: "photo", title: t("photoOf", { d: new Date().toLocaleDateString(lang === "he" ? "he-IL" : undefined) }), images, thumb, parent: "bag", suggest: ["home", "paperwork", "living"] });
  store.input("photo", f.name || "photo", pid);
  toast(t("photoInBag")); bounceBag();
});
$("scanBtn").addEventListener("click", () => bridge.scan());
async function onScan(res) {
  const pages = res?.pages || []; if (!pages.length) return;
  const { images, thumb } = await media.storeImages(pages);
  const sid = store.add({ type: "document", title: t("scannedDoc", { n: pages.length }), images, thumb, parent: "bag", suggest: ["paperwork", "home", "work"], notes: "" });
  store.input("scan", `${pages.length} pages`, sid);
  toast(t("scanSaved")); openSheet("bag");
}
async function onShare(p) {
  p = p || {};
  if (p.failed && !p.images?.length && !p.text && !p.subject) { toast("⚠ " + t("shareFailed", { n: p.failed })); return; } // 0.19.2: say so, no empty item
  const n = shareToNode(p);
  if (n.type === "photo" && n.title === "Shared photo") n.title = t("photoOf", { d: new Date().toLocaleDateString(lang === "he" ? "he-IL" : undefined) });
  if (n.images?.length) Object.assign(n, await media.storeImages(n.images));
  const shid = store.add(n); store.input("share", [p?.title, p?.text, p?.url].filter(Boolean).join(" · ") || "(file)", shid); toast(p.failed ? "⚠ " + t("shareSome", { n: p.failed }) : t("sharedIn")); openSheet("bag");
}
function onVoice(text) { if (!text) return; if (screen === "qc") return qcVoice(text, true); viaVoice = true; $("capInput").value = text; $("capForm").requestSubmit(); }
function onBack(key = false) {
  if (!$("editor").hidden) { closeEditor(); return true; }
  if (!$("feedback").hidden) { $("feedback").hidden = true; return true; }
  if (!$("menu").hidden) { $("menu").hidden = true; return true; }
  if (!$("searchBox").hidden) { $("searchBox").hidden = true; return true; }
  if (!$("sheet").hidden) { closeSheet(); return true; }
  if (screen === "c3" && view === "home") { fly("map"); return true; }
  if (screen === "path") { if (pathTable) { pathTable = null; renderPath(); } else showScreen("c2"); return true; }
  if (screen === "board") { if (bdSel.size) { bdSel.clear(); renderBoard(); } else showScreen("c2"); return true; }
  if (screen !== "qc" && !key) { showScreen("qc"); return true; } // Android back leaves the city; Escape only closes things
  return false;
}
// R21 · deep links from shortcuts, the widget, the tile, reminders, NFC tags and QR codes.
function onLink(url) {
  const a = parseDeepLink(url); if (!a) return;
  closeSheet(); $("searchBox").hidden = true; $("menu").hidden = true;
  if (a.action === "add") { const id = store.capture(a.text, { source: "link" }); const n = store.get(id); toast(n.due ? t("inBagDue", { d: dueText(n.due) }) : t("inBag")); bounceBag(); }
  if (a.action === "capture") setTimeout(() => $("capInput").focus(), 300);
  if (a.action === "goal") { const r = store.addGoal(a.text); openGoals(); toast(r.ok ? t("goalAdded") : t(r.error === "when" ? "goalNeedsWhen" : "goalNeedsWhat")); }
  if (a.action === "goals") openGoals();
  if (a.action === "open") { const n = store.get(a.id); if (n?.type === "goal") openGoal(a.id); else if (n) openFor(a.id); else toast(t("gone")); }
  if (a.action === "place") { if (store.get(a.id)?.type === "place") openFor(a.id); }
  if (a.action === "today") openToday();
  if (a.action === "scan") bridge.scan();
  if (a.action === "voice") $("micBtn").click();
}
// R20 · backups: daily into a folder on the phone; a monthly reminder to export on the web.
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } };
function onBackup(ok, name) { if (ok) { lsSet("life-backup-last", isoDate(new Date())); if (backupAsked) toast(t("backedUp", { name })); } else toast(t("backupFailed")); backupAsked = false; }
let backupAsked = false;
const bridge = initBridge({ onShare, onScan, onVoice, onBack, onLink, onBackup, onError: (m) => toast(m) });
let loadedBuild = null, verCheckedAt = 0;
const readBuild = () => fetch("version.json?t=" + Date.now(), { cache: "no-store" }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
readBuild().then((v) => { loadedBuild = Number.isInteger(v?.build) ? v.build : null; verCheckedAt = Date.now(); appVer = versionLabel({ android: bridge.android, nativeVersion: bridge.version, build: v?.build, fallback: VERSION }); showVer(); }); // R101: after the bridge, which tells the phone's own version
// R103 · the website shows a bar when a newer build is live (hourly, and when the window comes back). Never reloads by itself.
async function checkWebVersion(focus = false) {
  if (bridge.android || !loadedBuild || !$("verBar").hidden || !shouldCheck(verCheckedAt, Date.now(), { focus })) return;
  verCheckedAt = Date.now();
  const live = newerBuild(loadedBuild, (await readBuild())?.build);
  if (live) { $("verBarT").textContent = t("vb_ready", { v: "0.1." + live }); $("verBar").hidden = false; }
}
setInterval(() => checkWebVersion(false), 5 * 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkWebVersion(true); });
window.addEventListener("focus", () => checkWebVersion(true));
$("verBarGo").addEventListener("click", () => location.reload());
$("verBarX").addEventListener("click", () => { $("verBar").hidden = true; verCheckedAt = Date.now(); });
function autoBackup() { if (bridge.canBackup && bridge.hasBackupFolder() && backupDue(lsGet("life-backup-last"))) bridge.backup(backupName(), exportJSON(store)); }
// R11 · tell the phone what to remind (a moment after each change, so typing doesn't flood it).
let remindT = 0;
const syncReminders = () => {
  if (!bridge.canRemind) return; clearTimeout(remindT);
  remindT = setTimeout(() => {
    bridge.setReminders(reminderList(store));
    const L = todayList(store); // R38 · the widget's three lines: late first, then today, then this week
    bridge.setToday([...L.overdue.map((x) => ({ ...x, late: true })), ...L.today, ...L.week].slice(0, 3).map((x) => ({ title: x.title, late: !!x.late })));
  }, 1200);
};
syncReminders();
$("scanBtn").hidden = !bridge.canScan;
$("autoBackupItem").hidden = !bridge.canBackup;
if (!SR && !bridge.canNativeVoice) $("micBtn").hidden = true;

// ---------- search and menu ----------
$("searchBtn").addEventListener("click", () => { $("searchBox").hidden = false; $("searchInput").focus(); });
$("searchClose").addEventListener("click", () => { $("searchBox").hidden = true; });
$("searchInput").addEventListener("input", () => {
  const res = store.search($("searchInput").value).slice(0, 30);
  $("searchRes").innerHTML = res.map((n) => `<button class="item" data-id="${n.id}" style="text-align:start;width:100%">${svgIcon(n.type)}<div class="main"><div class="t">${esc(n.title)}</div><div class="meta">${esc([...store.path(n.id).map(title)].join(" › ") || "Bag")}</div></div></button>`).join("") || (($("searchInput").value.trim()) ? `<div class="empty">No matches</div>` : "");
});
$("searchRes").addEventListener("click", (e) => { const b = e.target.closest("[data-id]"); if (b) { $("searchBox").hidden = true; openFor(b.dataset.id); } });
$("menuBtn").addEventListener("click", () => { $("menu").hidden = !$("menu").hidden; });
// A tap anywhere outside the open menu closes it (and does nothing else).
document.addEventListener("pointerdown", (e) => {
  if ($("menu").hidden || e.target.closest("#menu, #menuBtn, #qcMenu")) return;
  $("menu").hidden = true; e.preventDefault(); e.stopPropagation(); swallowNextClick = true;
}, true);
let swallowNextClick = false;
document.addEventListener("click", (e) => { if (swallowNextClick) { swallowNextClick = false; e.preventDefault(); e.stopPropagation(); } }, true);
$("menu").addEventListener("click", async (e) => {
  const act = e.target.closest("[data-act]")?.dataset.act; if (!act) return; $("menu").hidden = true;
  const stamp = isoDate(new Date());
  if (act === "update") checkUpdate(true);
  if (act === "claude") bridge.openExternal(lsGet("life-claude-url") || CLAUDE_CHAT); // R71
  if (act === "feedback") openFeedback();
  if (act === "share") { const r = await bridge.shareText("Life Archipelago", exportDigest(store)); if (r === "copied") toast(t("summaryCopied")); }
  if (act === "export") { bridge.saveFile(`life-backup-${stamp}.json`, "application/json", exportJSON(store)); lsSet("life-backup-last", stamp); toast(t("backupExported")); }
  if (act === "autobackup") { backupAsked = true; bridge.backup(backupName(), exportJSON(store), true); }
  if (act === "exportzip") { // R102: the whole raw database (and this device's photos) as one ZIP
    toast(t("zipMaking"));
    try {
      const snap = store.snapshot(), images = new Map();
      for (const n of snap.nodes) for (const ref of n.images || []) { try { const src = await media.getImage(ref); if (src) images.set(ref, src); } catch (err) { /* a photo that is gone */ } }
      const { buildExport } = await import("./core/zipexport.js");
      const out = buildExport(snap, { images, version: appVer });
      bridge.saveBytes(out.name, "application/zip", out.bytes); lsSet("life-backup-last", stamp);
      toast(t("zipDone", { n: snap.nodes.filter((n) => !n.system).length, p: out.photos }));
    } catch (err) { toast(t("zipFail", { e: err?.message || err })); }
  }
  if (act === "exportmd") { bridge.saveFile(`life-summary-${stamp}.md`, "text/markdown", exportDigest(store)); toast(t("summaryExported")); }
  if (act === "import") $("importInput").click();
  if (act === "categories") openCategories();
  if (act === "profile") openProfile();
  if (act === "dayplan") openPlan();
  if (act === "devices") openDevices();
  if (act === "journal") openJournal("actions");
  if (act === "donelist") openDoneList();
  if (act === "forclaude") openClaude();
  if (act === "quality") { lsSet("life-quality", quality === "enhanced" ? "light" : "enhanced"); try { sessionStorage.setItem("life-return", JSON.stringify({ screen, view })); } catch (err) { /* ignore */ } location.reload(); } // R104: come back to the same screen
  if (act === "theme") { const next = document.documentElement.dataset.theme === "faded" ? "contrast" : "faded"; document.documentElement.dataset.theme = next; lsSet("life-theme", next); applyLang(); }
  if (act === "lang") { lang = lang === "he" ? "en" : "he"; lsSet("life-lang", lang); t = makeT(lang); applyLang(); }
  if (act === "examples") { for (const n of store.all().filter((x) => x.tags.includes("example"))) store.remove(n.id); toast(t("examplesRemoved")); }
  if (act === "sound") { sound = !sound; try { localStorage.setItem("life-sound", sound ? "on" : "off"); } catch (e) { /* ignore */ } renderSound(); if (sound) fx.chime([523.25, 783.99]); toast(t(sound ? "soundOn" : "soundOff")); }
  if (act === "code") bridge.openExternal(CODE_URL); // 0.20.0: the owner asked for a link to the code
  if (act === "about") toast(aboutLines().join("\n"), null, undefined, { multi: true, ms: 12000 }); // 0.19.1: one fact per line, tap to close
});
const renderSound = () => { const b = $("menu").querySelector('[data-act="sound"]'); if (b) b.querySelector("span").textContent = t("soundState", { s: t(sound ? "on" : "off") }); };
renderSound();
// R37 · put the chosen language on the static page: texts, placeholders, labels, direction.
function applyLang() {
  document.documentElement.lang = lang; document.documentElement.dir = lang === "he" ? "rtl" : "ltr";
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-i18n-ph]")) el.placeholder = t(el.dataset.i18nPh);
  for (const el of document.querySelectorAll("[data-i18n-aria]")) el.setAttribute("aria-label", t(el.dataset.i18nAria));
  document.documentElement.classList.remove("i18n-wait"); // R100 · the texts are in the right language now
  const lb = $("menu").querySelector('[data-act="lang"] span'); if (lb) lb.textContent = t("language", { l: LANGS[lang] });
  const tb = $("menu").querySelector('[data-act="theme"] span'); if (tb) tb.textContent = t("m_theme", { c: t(document.documentElement.dataset.theme === "faded" ? "th_faded" : "th_contrast") });
  const qb = $("menu").querySelector('[data-act="quality"]'); if (qb) { qb.hidden = !canChooseQuality({ coarse }); qb.querySelector("span").textContent = t("m_quality", { q: t(quality === "enhanced" ? "q_enhanced" : "q_light") }); }
  $("back").querySelector("b").textContent = title("home");
  renderSound(); renderHud(); placeLabels(); refreshSheet();
}
applyLang();
$("importInput").addEventListener("change", async () => {
  const f = $("importInput").files[0]; $("importInput").value = ""; if (!f) return;
  try { importJSON(store, await f.text()); toast(t("imported")); } catch (err) { toast(t("notBackup")); }
});

// ---------- R16 · feedback ----------
let fbKind = "idea";
function diag() {
  return {
    version: appVer + " (" + VERSION + ")",
    platform: bridge.android ? `Android app ${bridge.version || ""}`.trim() : "web",
    renderer: backendName,
    screen: `${innerWidth}×${innerHeight} @${Math.round((window.devicePixelRatio || 1) * 10) / 10}`,
    view: view === "home" ? `home › ${room}` : "map",
    open: sheetFor ? title(sheetFor) : "",
    items: store.all().filter((n) => !n.system).length,
    saving: saveText(),
    browser: navigator.userAgent.replace(/\s+/g, " ").slice(0, 160),
    time: new Date().toISOString(),
  };
}
function feedbackNow() { return buildFeedback({ kind: fbKind, text: $("fbText").value, diag: diag(), includeDetails: $("fbDetails").checked }); }
function renderDiag() { $("fbDiag").textContent = $("fbDetails").checked ? Object.entries(diag()).map(([k, v]) => `${k}: ${v}`).join("\n") : t("noDetails"); }
function openFeedback() {
  $("menu").hidden = true; closeSheet(); $("searchBox").hidden = true;
  $("feedback").hidden = false; renderDiag(); $("fbText").focus();
}
$("fbKinds").addEventListener("click", (e) => { const b = e.target.closest("[data-kind]"); if (!b) return; fbKind = b.dataset.kind; for (const c of $("fbKinds").children) c.classList.toggle("on", c === b); });
$("fbDetails").addEventListener("change", renderDiag);
$("fbClose").addEventListener("click", () => { $("feedback").hidden = true; });
$("fbGitHub").addEventListener("click", () => {
  bridge.openExternal(feedbackNow().url);
  $("feedback").hidden = true; $("fbText").value = ""; toast(t("thanksGitHub"));
});
$("fbShare").addEventListener("click", async () => {
  const f = feedbackNow(); const r = await bridge.shareText(f.title, f.text);
  if (r === "copied") toast(t("feedbackCopied"));
});

// ---------- toast ----------
let toastT = 0;
function toast(text, undo, label = t("undo"), { big = false, ms = 0, multi = false } = {}) {
  const el = $("toast"), wait = ms || (undo ? 6000 : 2600);
  el.className = big ? "big" : multi ? "multi" : ""; el.onclick = multi ? () => { el.hidden = true; } : null; el.style.setProperty("--ms", wait + "ms");
  el.innerHTML = `<span class="tt">${esc(text)}</span>` + (undo ? ` <button class="chip">${big ? "↩ " : ""}${esc(label)}</button>` : "") + (big ? `<i class="tbar"></i>` : ""); el.hidden = true; void el.offsetWidth; el.hidden = false;
  if (undo) el.querySelector("button").onclick = () => { undo(); el.hidden = true; };
  clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, wait);
}

// ---------- loop ----------
store.on(() => { renderHud(); refreshSheet(); syncReminders(); });
renderHud();
showVer();
let T = 0, last = performance.now(), frames = 0;
function frame() {
  const now = performance.now(), real = (now - last) / 1000, dt = Math.min(0.05, real); last = now; T += dt;
  const w = world(), v = w.v, ease = (k) => 1 - Math.exp(-k * Math.min(0.3, real)); // camera moves keep real time, even at low frame rates
  if (w.zoomGoal) { v.zoom += (w.zoomGoal - v.zoom) * ease(6); if (Math.abs(v.zoom - w.zoomGoal) < 0.002) { v.zoom = w.zoomGoal; w.zoomGoal = 0; } }
  if (v.yawGoal != null) { const d = v.yawGoal - v.yaw; v.yaw += d * ease(9); if (Math.abs(d) < 0.004) { v.yaw = v.yawGoal; v.yawGoal = null; } }
  if (v.pitchGoal != null) { const d = v.pitchGoal - v.pitch; v.pitch += d * ease(7); if (Math.abs(d) < 0.004) { v.pitch = v.pitchGoal; v.pitchGoal = null; } }
  const tgt = w.cam.userData.target.clone().add(w.pan); let d = viewDist(w);
  if (w === map) {
    if (mode === "walk") walkTick(real);
    physicsTick(dt);
    // W.k glides 0 → 1 when you start walking: the camera leaves the overview and settles behind you.
    W.k += ((mode === "walk" ? 1 : 0) - W.k) * ease(4); if (Math.abs(W.k - (mode === "walk" ? 1 : 0)) < 0.002) W.k = mode === "walk" ? 1 : 0;
    if (W.k > 0) {
      const head = new THREE.Vector3(me.position.x, me.position.y + 0.95, me.position.z);
      tgt.lerp(head, W.k); d += (W.dist / v.zoom - d) * W.k;
      // Spring arm: if a building or a tree stands between you and the camera, the camera moves in front of it.
      if (W.k > 0.6) {
        if (frames % 3 === 0) {
          const o = orbitOffset(v.yaw, v.pitch, 1); arm.set(head, new THREE.Vector3(o[0], o[1], o[2])); arm.far = d;
          const h = arm.intersectObjects(Object.values(map.G), true).find((q) => { for (let n = q.object; n; n = n.parent) if (!n.visible) return false; return true; });
          W.arm = h ? Math.max(1.6, h.distance - 0.4) : 99;
        }
        W.armNow += (Math.min(d, W.arm) - W.armNow) * ease(W.arm < W.armNow ? 14 : 3); d = Math.min(d, W.armNow);
      } else W.armNow = d;
      const fov = 30 + 18 * W.k; if (Math.abs(w.cam.fov - fov) > 0.05) { w.cam.fov = fov; w.cam.updateProjectionMatrix(); }
    } else if (w.cam.fov !== 30) { w.cam.fov = 30; w.cam.updateProjectionMatrix(); }
  }
  const off = orbitOffset(v.yaw, v.pitch, d);
  w.cam.position.set(tgt.x + off[0], tgt.y + off[1], tgt.z + off[2]); w.cam.lookAt(tgt);
  w.updaters.forEach((u) => u(T, dt));
  // Warm up the other world's shaders once, after the first frames, so the first flight does not stall.
  // (Not before the first frame: compiling early left the quest blank once.) The map is drawn over it.
  if (frames === 10) (w === map ? home : map).post.render();
  w.post.render();
  placeLabels();
  if (frames === 3) {
    $("splash")?.classList.add("out"); setTimeout(() => $("splash")?.remove(), 700);
  }
  if (++frames === 20) exposeLife();
}
// R95 · Today no longer opens by itself at start: the first screen is for capturing. Its count shows on the nav.
function exposeLife() { window.__life = { ready: true, path: () => pathW && { ...pathW.count(), mode: pathW.mode, s: pathW.s, table: pathTable, focus: pathFocus, looping }, nowPicks: () => nowPicks(), checkVersion: () => { verCheckedAt = 0; return checkWebVersion(true); }, loadedBuild: () => loadedBuild, focus: () => dayFocus(), here: () => hereNow(), openPlan, openHere, screen: () => screen, cityMode: () => cityMode, gpuStarted: () => !!gpuReady, looping: () => looping, showScreen, store, sync, doSync, openDevices, openProfile, openJournal, goals: () => goalBoard(store), openGoals, openGoal, openEditor, theme: () => document.documentElement.dataset.theme, view: () => view, backendName,
    quality: () => quality,
    today: () => todayList(store), link: (u) => onLink(u), storage: () => ({ kind: saved.kind, migrated: saved.migrated, status: saved.status?.(), text: saveText() }), flush: () => saved.flush(),
    ui: { openSheet: (id) => openSheet(id), openEditor: (id) => openEditor(id), closeSheet: () => closeSheet() },
    decor: () => map.decorCount(),
    lastFx: () => fx.last(), confetti: () => fx.confetti(),
    goTo: (id) => walkTo(map.walk.doors[id]), screenOf: (x, y, z) => { const [sx, sy] = projectTo(map.cam, new THREE.Vector3(x, y, z)); return { x: sx, y: sy }; },
    walk: () => ({ mode, x: me.position.x, z: me.position.z, k: W.k, left: W.path?.length || 0, arrived: W.arrived }),
    props: () => ({ coins: physics.bodies.filter((b) => b.kind === "coin").length, toys: map.toys.map((t) => { const [x, y] = projectTo(map.cam, t.mesh.position); return { x, y, p: [...t.body.p], speed: Math.hypot(...t.body.v) }; }) }),
    cam: () => ({ yaw: world().v.yaw, pitch: world().v.pitch, zoom: world().v.zoom, pan: world().pan.length(), perspective: !!world().cam.isPerspectiveCamera }), setCam: (o) => { if (o.pan === 0) world().pan.set(0, 0, 0); const { pan, ...rest } = o; Object.assign(world().v, rest); },
    meshes: () => { let n = 0; map.scene.traverse((o) => { if (o.isMesh && o.visible) n++; }); return n; },
    districts: () => map.isles.map((d) => { const [x, y] = projectTo(map.cam, new THREE.Vector3(d.pos[0], 1.0, d.pos[1])); return { id: d.id, x, y }; }),
    moods: () => Object.fromEntries(map.isles.map((d) => [d.id, { state: districtMood(store, d.id).state, signs: map.moodSigns(d.id) }])),
    terrariums: () => { const out = []; home.scene.traverse((o) => { if (o.name === "terrarium") { const { w, h, d } = o.userData.size; const lz = o.getObjectByName("lizard"); out.push([w, h, d].map((v) => Math.round(v * 80)).concat(lz ? [`lizard ${Math.round(lz.userData.length * 80)}cm`] : [])); } }); return out; } }; }

// ---------- R94 · where I am and today's focus ----------
const PLACE_ICO = { home: "🏠", work: "💼", road: "🚗", other: "📍" }, ENERGY_ICO = { alert: "⚡", ok: "🙂", tired: "😴" };
function hereSaved() { try { return JSON.parse(localStorage.getItem("life-here") || "null"); } catch (e) { return null; } }
const hereNow = () => suggestHere(store.profile(), new Date(), hereSaved());
const dayFocus = () => focusNow(store.profile().dayPlan, store.profile().dayToday, new Date());
const blockName = (b) => b.label || (b.key ? t("dp_k_" + b.key) : b.districts.map((d) => title(d)).join(" · "));
const blockColor = (b) => ISL_COLOR[b.districts[0]] || "#9aa3b5";
function renderHere() {
  const h = hereNow();
  $("hereChip").textContent = `${PLACE_ICO[h.place]} ${t("pl_" + h.place)} · ${ENERGY_ICO[h.energy]} ${t("en_" + h.energy)} ▾`;
  $("hereChip").classList.toggle("guess", h.guessed);
  const f = dayFocus(), day = t("wd_" + new Date().getDay());
  if (!f.blocks.length) { $("dayBar").innerHTML = `<div class="t"><span>${esc(day)} · ${esc(f.off ? t("dp_offToday") : t("dp_none"))}</span><span>${f.now}</span></div>`; return; }
  const mins = (x) => +x.slice(0, 2) * 60 + +x.slice(3), s0 = mins(f.span.from), len = Math.max(1, mins(f.span.to) - s0);
  let cur = s0, parts = "";
  for (const b of f.blocks) {
    if (mins(b.from) > cur) parts += `<span class="gap" style="flex:${mins(b.from) - cur}"></span>`;
    parts += `<span class="${b.dull ? "dull" : ""}" style="flex:${mins(b.to) - mins(b.from)};background:${blockColor(b)}" title="${b.from}–${b.to}">${esc(blockName(b))}</span>`; cur = mins(b.to);
  }
  const side = document.documentElement.dir === "rtl" ? "right" : "left";
  const marker = f.at != null && f.at > 0 && f.at < 1 ? `<i class="nowm" style="${side}:calc(${(f.at * 100).toFixed(1)}% - 1.5px)"></i>` : "";
  $("dayBar").innerHTML = `<div class="t"><span>${esc(day)}${f.block ? " · " + esc(t("dp_now", { b: blockName(f.block) })) : ""}</span><span>${f.now}</span></div><div class="dbar">${parts}${marker}</div><div class="dscale"><span>${f.span.from}</span><span>${f.span.to}</span></div>`;
}
// The focus districts stand out, the others sink a little (2D cards, 3D labels), the 2D background takes the block's colour.
function applyFocus() {
  const f = dayFocus(), set = new Set(f.districts), on = set.size > 0;
  for (const el of document.querySelectorAll(".c2d")) { const id = el.dataset.c2; el.classList.toggle("focus", on && set.has(id)); el.classList.toggle("sink", on && !set.has(id)); }
  for (const [id, el] of Object.entries(labelEls)) { el.classList.toggle("focus", on && set.has(id)); el.classList.toggle("sink", on && !set.has(id)); }
  $("city2d").classList.toggle("tinted", on); if (on) $("city2d").style.setProperty("--tint", blockColor(f.block));
}
function openHere() {
  const h = hereNow(), g = suggestHere(store.profile(), new Date());
  const btn = (kind, v, ico) => `<button data-${kind}="${v}" class="${h[kind] === v ? "on" : ""} ${g[kind] === v ? "sug" : ""}"><big>${ico}</big>${esc(t((kind === "place" ? "pl_" : "en_") + v))}</button>`;
  $("hereIn").innerHTML = `<div class="grab"></div><h3>${esc(t("here_q"))}</h3><p class="sub">${esc(t("here_sub"))}</p><div class="opts">${PLACES.map((p) => btn("place", p, PLACE_ICO[p])).join("")}</div>
    <p class="sub" style="margin-bottom:7px">${esc(t("here_e"))}</p><div class="opts e">${ENERGY.map((e) => btn("energy", e, ENERGY_ICO[e])).join("")}</div>
    <p class="sub">${esc(t("here_tired"))}</p><button class="popbtn" data-close="1">✓ ${esc(t("s_close"))}</button>`;
  $("herePop").hidden = false;
}
$("herePop").addEventListener("click", (e) => {
  if (e.target === $("herePop") || e.target.closest("[data-close]")) { $("herePop").hidden = true; return; }
  const b = e.target.closest("[data-place],[data-energy]"); if (!b) return;
  const h = hereNow(), next = { place: b.dataset.place || h.place, energy: b.dataset.energy || h.energy, at: new Date().toISOString() };
  try { localStorage.setItem("life-here", JSON.stringify(next)); } catch (err) { /* ignore */ }
  openHere(); renderHere(); renderNav();
});
$("hereChip").addEventListener("click", openHere);
$("planOpen").addEventListener("click", () => openPlan());
// The morning card: once a day, from the template; Fits / Change for today / Day off.
function renderMorning() {
  let ans = null; try { ans = localStorage.getItem("life-morning"); } catch (e) { /* ignore */ }
  const el = $("morning"); if (!morningDue(ans) || params.has("nomorning")) { el.hidden = true; return; }
  const today = planFor(store.profile().dayPlan, null, new Date()), late = todayList(store).overdue;
  const plan = today.length ? today.map((b) => `<b style="color:${blockColor(b)}">${b.from.slice(0, 2)}–${b.to.slice(0, 2)} ${esc(blockName(b))}</b>`).join(", ") : esc(t("dp_none"));
  el.innerHTML = `<b>☀️ ${esc(t("mo_hi", { d: t("wd_" + new Date().getDay()) }))}</b><p>${plan}${late.length ? " · " + esc(t("nOverdue", { n: late.length })) : ""}</p>
    <div class="mrow"><button class="pri" data-mo="ok">✓ ${esc(t("mo_ok"))}</button><button data-mo="change">${esc(t("mo_change"))}</button><button data-mo="off">${esc(t("mo_off"))}</button></div>`;
  el.hidden = false;
}
$("morning").addEventListener("click", (e) => {
  const b = e.target.closest("[data-mo]"); if (!b) return; const d = isoDate(new Date());
  try { localStorage.setItem("life-morning", d); } catch (err) { /* ignore */ }
  if (b.dataset.mo === "off") { store.setProfile("dayToday", { date: d, off: true }); toast(t("dp_offToday")); }
  if (b.dataset.mo === "change") openPlan(true);
  renderMorning(); renderHere(); applyFocus();
});
// The week template editor (menu → My days…), or today only.
let planDay = new Date().getDay(), planToday = false, planDraft = null;
const PLAN_DISTRICTS = () => map.isles.map((d) => d.id);
function openPlan(todayOnly = false) {
  $("menu").hidden = true; planToday = todayOnly; planDay = new Date().getDay();
  const P = store.profile();
  planDraft = todayOnly ? planFor(P.dayPlan, P.dayToday, new Date()).map((b) => ({ ...b, districts: [...b.districts] })) : JSON.parse(JSON.stringify(P.dayPlan || DEFAULT_PLAN));
  renderPlan(); $("planPop").hidden = false;
}
const draftBlocks = () => (planToday ? planDraft : (planDraft.days[planDay] = planDraft.days[planDay] || []));
function renderPlan() {
  const list = draftBlocks();
  const days = planToday ? "" : `<div class="days">${[0, 1, 2, 3, 4, 5, 6].map((d) => `<button data-pd="${d}" class="${d === planDay ? "on" : ""}">${esc(t("wd1_" + d))}</button>`).join("")}</div>`;
  $("planIn").innerHTML = `<div class="grab"></div><h3>${esc(t(planToday ? "dp_todayT" : "dp_title"))}</h3><p class="sub">${esc(t(planToday ? "dp_todaySub" : "dp_sub"))}</p>${days}
    ${list.map((b, i) => `<div class="blk" style="--c:${blockColor(b)}"><div class="r"><input type="text" data-bi="${i}" data-f="label" value="${esc(blockName(b))}"><input type="time" data-bi="${i}" data-f="from" value="${b.from}"><span>–</span><input type="time" data-bi="${i}" data-f="to" value="${b.to}"><button class="x" data-brm="${i}" aria-label="${esc(t("e_delete"))}">✕</button></div>
      <div class="ds">${PLAN_DISTRICTS().map((id) => `<button data-bi="${i}" data-bd="${id}" class="${b.districts.includes(id) ? "on" : ""}" style="${b.districts.includes(id) ? "background:" + ISL_COLOR[id] : ""}">${esc(title(id))}</button>`).join("")}</div>
      <label><input type="checkbox" data-bi="${i}" data-f="dull" ${b.dull ? "checked" : ""}> ${esc(t("dp_dull"))}</label></div>`).join("")}
    <button class="popbtn2" data-padd="1">+ ${esc(t("dp_add"))}</button>
    ${planToday ? "" : `<button class="popbtn2" data-pcopy="1">${esc(t("dp_copy", { d: t("wd1_" + planDay) }))}</button>`}
    <div id="planErr" class="sub" style="color:var(--bad);margin:8px 0 0"></div>
    <button class="popbtn" style="margin-top:10px" data-psave="1">✓ ${esc(t("e_save"))}</button><button class="popbtn2" data-close="1">${esc(t("e_cancel"))}</button>`;
}
$("planPop").addEventListener("input", (e) => {
  const el = e.target, i = el.dataset.bi; if (i == null) return; const b = draftBlocks()[+i];
  if (el.dataset.f === "label") { b.label = el.value; delete b.key; } else if (el.dataset.f === "dull") b.dull = el.checked; else if (el.dataset.f) b[el.dataset.f] = el.value;
});
$("planPop").addEventListener("click", (e) => {
  if (e.target === $("planPop") || e.target.closest("[data-close]")) { $("planPop").hidden = true; return; }
  const q = (k) => e.target.closest(`[data-${k}]`), list = draftBlocks();
  if (q("pd")) { planDay = +q("pd").dataset.pd; return renderPlan(); }
  if (q("bd")) { const b = list[+q("bd").dataset.bi], id = q("bd").dataset.bd; b.districts = b.districts.includes(id) ? b.districts.filter((x) => x !== id) : [...b.districts, id]; return renderPlan(); }
  if (q("brm")) { list.splice(+q("brm").dataset.brm, 1); return renderPlan(); }
  if (q("padd")) { const last = list.at(-1)?.to || "09:00", h = Math.min(23, +last.slice(0, 2) + 2); list.push({ label: "", from: last, to: `${String(h).padStart(2, "0")}:${last.slice(3)}`, districts: [] }); if (list.at(-1).to <= last) list.at(-1).to = "23:59"; return renderPlan(); }
  if (q("pcopy")) { for (const d of [0, 1, 2, 3, 4]) if (d !== planDay) planDraft.days[d] = JSON.parse(JSON.stringify(list)); toast(t("dp_copied")); return; }
  if (q("psave")) {
    list.sort((a, b) => a.from.localeCompare(b.from));
    const r = planToday ? store.setProfile("dayToday", { date: isoDate(new Date()), blocks: list }) : store.setProfile("dayPlan", planDraft);
    if (!r.ok) { $("planErr").textContent = t("dp_bad"); return; }
    $("planPop").hidden = true; toast(t("pf_saved")); renderHere(); applyFocus(); renderMorning();
  }
});
setInterval(() => { renderHere(); applyFocus(); }, 60000);

// ---------- R95 · screens: quick capture first, the city in 2D or 3D ----------
function showScreen(to) {
  if (to === "city") to = cityMode === "2d" ? "c2" : "c3";
  screen = to;
  document.body.classList.remove("scr-qc", "scr-c2", "scr-c3", "scr-path", "scr-board"); document.body.classList.add("scr-" + to);
  $("qc").hidden = to !== "qc"; $("city2d").hidden = to !== "c2"; $("pathScr").hidden = to !== "path"; $("boardScr").hidden = to !== "board";
  if (to !== "board" && bdSel) { bdSel.clear(); $("bdSel").hidden = true; }
  stop3d(); if (to === "c3") start3d(); else if (to === "path") startPath(); // one loop at a time: the city or the path
  if (to === "c2") render2d();
  if (to === "board") renderBoard();
  markSw();
  if (to !== "c3") $("splash")?.remove();
  measureHud();
}
function setCityMode(m) {
  cityMode = m; try { localStorage.setItem("life-city", m); } catch (e) { /* ignore */ }
  if (screen !== "qc") showScreen("city");
}
function measureHud() { const h = $(screen === "qc" ? "hudMain" : "hud").getBoundingClientRect().bottom; if (h > 0) document.documentElement.style.setProperty("--hudH", Math.round(h) + "px"); }
window.addEventListener("resize", measureHud);
// The 2D city: one card per district, from the same data as the 3D labels (districtMood). No GPU at all.
const CUSTOM_COLORS = ["#8f7cf5", "#e08a4c", "#4cb3e0", "#d65f9e", "#6fbf5b", "#c9a227"];
function catColor(id) { if (ISL_COLOR[id]) return ISL_COLOR[id]; let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return CUSTOM_COLORS[h % CUSTOM_COLORS.length]; }
function render2d() {
  if (screen !== "c2") return;
  const ids = [...map.isles].sort((a, b) => a.pos[1] - b.pos[1] || a.pos[0] - b.pos[0]).map((d) => d.id);
  // 0.20.0: every category gets a card, also the ones the owner added that have no block in the 3D city (PC…)
  for (const c of categories(store)) if (!ids.includes(c.id)) ids.push(c.id);
  $("c2grid").innerHTML = ids.map((id) => {
    const md = districtMood(store, id), state = md.overdue ? "overdue" : md.soon ? "soon" : md.open ? "open" : "clear";
    const badge = md.overdue ? t("nOverdue", { n: md.overdue }) : md.soon ? t("nDueSoon", { n: md.soon }) : md.open ? t("nOpen", { n: md.open }) : t("allClear");
    const sub = id === "home" ? ROOMS.map((r) => title(r)).join(" · ") : md.open ? t("nOpen", { n: md.open }) : "";
    return `<button class="c2d" data-c2="${id}" data-state="${state}" style="background:linear-gradient(160deg,${catColor(id)},color-mix(in srgb,${catColor(id)} 55%,#1b1530))">${pIcon(id)}<b>${esc(title(id))}</b><span class="badge">${esc(badge)}</span><small>${esc(sub)}</small></button>`;
  }).join("");
  const bag = store.unplaced().length; $("c2bagT").textContent = bag ? t("c2_bagN", { n: bag }) : t("c2_bag0");
  renderHere(); applyFocus();
}
$("c2grid").addEventListener("click", (e) => { const b = e.target.closest("[data-c2]"); if (!b) return; const id = b.dataset.c2; if (id === "home") { cityMode = "3d"; showScreen("c3"); openIsland("home"); } else openSheet(id); });
$("c2bag").addEventListener("click", () => openSheet("bag"));
// R106 · the switcher (2D city, board): City 2D | 3D · Path 2D board | 3D
function markSw() { for (const b of document.querySelectorAll(".scrsw [data-go]")) b.classList.toggle("on", b.dataset.go === screen); }
for (const sw of document.querySelectorAll(".scrsw")) sw.addEventListener("click", (e) => {
  const b = e.target.closest("[data-go]"); if (!b) return; const go = b.dataset.go;
  if (go === "c2" || go === "c3") { cityMode = go === "c3" ? "3d" : "2d"; try { localStorage.setItem("life-city", cityMode); } catch (err) { /* ignore */ } }
  showScreen(go);
});
$("to2d").addEventListener("click", () => setCityMode("2d"));
// R96 · capture → always the 2D city (3D is one tap further); every city view has a big way back.
$("toCity").addEventListener("click", () => { cityMode = "2d"; try { localStorage.setItem("life-city", "2d"); } catch (e) { /* ignore */ } showScreen("c2"); });
$("backQc").addEventListener("click", () => { if (view === "home") fly("map"); showScreen("qc"); });
$("qcMenu").addEventListener("click", () => { $("menu").hidden = !$("menu").hidden; });
function renderNav() {
  const td = todayList(store), due = td.overdue.length + td.today.length;
  $("toCityN").textContent = t("nav_today", { n: due }); $("toCityN").hidden = !due;
  render2d(); measureHud(); renderNow();
}
// ---------- R107 · the 2D board: every open item, by time or by category; drag a card to change its date or place ----------
var bdSel = new Set(), bdDrag = null;
let bdMode = lsGet("life-board-mode") === "cat" ? "cat" : "time", bdFilter = "all", bdShown = null;
const BD_TIME = { late: ["🔥", "#ff5c4d"], today: ["⏰", "#ffcc3d"], tomorrow: ["🌅", "#ff9f6b"], week: ["📅", "#6f9cf0"], later: ["🗓", "#9aa0c8"], none: ["🎒", "#c9b8ff"] };
const isHe = (s) => /[֐-׿]/.test(s || "");
// One mark as a small chip (R107; the same words feed the path signs, R108). Action marks are buttons that open the dialer, mail, map or link.
function markPart(m) {
  switch (m.k) {
    case "late": return { text: m.n === 1 ? t("mk_late1") : t("mk_late", { n: m.n }), cls: "bad" };
    case "today": return { text: m.time ? t("mk_todayAt", { t: m.time }) : t("mk_today"), cls: "soon" };
    case "expires": return { text: m.n ? t("mk_expires", { n: m.n }) : t("mk_expires0"), cls: "bad" };
    case "deadline": return { text: t("mk_deadline"), cls: "soon" };
    case "money": return { text: "💰", cls: "money" };
    case "tel": return { text: "📞 " + m.label, cls: "act", url: m.href };
    case "call": return { text: t("mk_call"), cls: "act", url: m.href };
    case "mail": return { text: t("mk_mail"), cls: "act", url: m.href };
    case "visit": return { text: t("mk_visit"), cls: "act", url: m.href };
    case "link": return { text: t("mk_link"), cls: "act", url: m.href };
    case "photo": return { text: "🖼" + (m.n > 1 ? " " + m.n : ""), cls: "" };
    case "similar": return { text: t("mk_similar", { n: m.n }), cls: "cl" };
    case "claude": return { text: t("mk_claude"), cls: "cl" };
    case "routine": return { text: "🔁", cls: "" };
    default: return null;
  }
}
function markHtml(m) {
  const p = markPart(m); if (!p) return "";
  return p.url ? `<button type="button" class="mk act${isHe(p.text) ? " he" : ""}" data-url="${esc(p.url)}">${esc(p.text)}</button>` : `<span class="mk ${p.cls}">${esc(p.text)}</span>`;
}
function bdCardHtml(c) {
  const ring = c.steps ? `<div class="bring" style="--p:${Math.round(c.steps[0] / c.steps[1] * 100)}"><span>${c.steps[0]}/${c.steps[1]}</span></div>` : "";
  const place = bdMode === "time" ? `<span class="mk" style="color:${c.district === "bag" ? "#c9b8ff" : catColor(c.district)}">${esc(title(c.district))}</span>` : "";
  const marks = c.marks.map(markHtml).join("");
  return `<div class="bcard ${c.size}${c.when === "late" ? " late" : ""}${c.steps ? " has-ring" : ""}${bdSel.has(c.id) ? " sel" : ""}" data-bid="${c.id}" style="--c:${c.district === "bag" ? "#c9b8ff" : catColor(c.district)}">${ring}`
    + `<div class="t" dir="auto">${c.urgent ? `<span class="pr">⚡</span>` : c.important ? `<span class="pr">★</span>` : ""}<span>${esc(c.title || t("untitled"))}</span></div>`
    + `<div class="ind">${place}${marks}<span class="mk">${esc(t("mk_min", { n: c.minutes }))}</span></div></div>`;
}
function renderBoard() {
  if (screen !== "board" || bdDrag?.lifted) return;
  const cats = categories(store).map((c) => c.id), cols = boardColumns(store, { mode: bdMode, filter: bdFilter, cats });
  const all = boardColumns(store, { mode: "time", cats }).flatMap((c) => c.cards);
  for (const id of [...bdSel]) if (!all.some((c) => c.id === id)) bdSel.delete(id);
  for (const b of document.querySelectorAll("#bdMode [data-bm]")) b.classList.toggle("on", b.dataset.bm === bdMode);
  for (const b of document.querySelectorAll("#bdFilt [data-bf]")) b.classList.toggle("on", b.dataset.bf === bdFilter);
  $("bdSum").textContent = t("bd_sum", { n: all.length, l: all.filter((c) => c.when === "late").length });
  const head = (c) => bdMode === "time" ? { ic: BD_TIME[c.id][0], name: t("bd_" + c.id), color: BD_TIME[c.id][1] } : { ic: pIcon(c.id), name: title(c.id), color: c.id === "bag" ? "#c9b8ff" : catColor(c.id) };
  const sx = $("board").scrollLeft;
  $("board").innerHTML = cols.map((c) => { const h = head(c); return `<section class="bcol" data-col="${c.id}" style="--c:${h.color}"><div class="bch"><span class="ic">${h.ic}</span><h3>${esc(h.name)}</h3>${c.late ? `<span class="late">${esc(t("bd_lateN", { n: c.late }))}</span>` : ""}<span class="n">${c.cards.length}</span></div><div class="blist">${c.cards.map(bdCardHtml).join("") || `<div class="bempty">${esc(t("bd_empty"))}</div>`}</div></section>`; }).join("");
  $("board").scrollLeft = sx;
  $("bdDots").innerHTML = cols.map((c, i) => `<button type="button" data-dot="${i}" style="--c:${head(c).color}">${esc(head(c).name)} ${c.cards.length}</button>`).join("");
  bdShown = cols; bdDotsOn(); renderBdSel();
}
function bdDotsOn() {
  const b = $("board"), cols = b.querySelectorAll(".bcol"); if (!cols.length) return;
  const w = cols[0].getBoundingClientRect().width + 10, i = Math.round(Math.abs(b.scrollLeft) / w);
  $("bdDots").querySelectorAll("button").forEach((x, k) => x.classList.toggle("on", k === i));
}
$("board").addEventListener("scroll", bdDotsOn, { passive: true });
$("bdDots").addEventListener("click", (e) => { const d = e.target.closest("[data-dot]"); if (d) $("board").querySelectorAll(".bcol")[+d.dataset.dot]?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" }); });
$("bdMode").addEventListener("click", (e) => { const b = e.target.closest("[data-bm]"); if (!b) return; bdMode = b.dataset.bm; lsSet("life-board-mode", bdMode); $("board").scrollLeft = 0; renderBoard(); });
$("bdFilt").addEventListener("click", (e) => { const b = e.target.closest("[data-bf]"); if (!b) return; bdFilter = b.dataset.bf; renderBoard(); });
$("board").addEventListener("click", (e) => { const u = e.target.closest("[data-url]"); if (u) { e.stopPropagation(); bridge.openExternal(u.dataset.url); } });
function colName(id) { return bdMode === "time" ? t("bd_" + id) : title(id); }
// Moves one card (or all the selected ones, when the dragged card is selected) to a column; one Undo brings them all back.
function bdMove(ids, col) {
  const marks = [], now = new Date();
  for (const id of ids) { const p = dropPatch(store, id, bdMode, col, now); if (!p) continue; marks.push(store.mark(id)); store.update(id, p); }
  if (!marks.length) return renderBoard();
  const one = marks.length === 1 ? (store.get(marks[0].id)?.title || "") : t("bd_selN", { n: marks.length });
  toast(t("bd_moved", { t: one, c: colName(col) }), () => { for (const m of marks.reverse()) store.undoTo(m); toast(t("undoneT")); }, t("undo"), { big: true, ms: 8000 });
  navigator.vibrate?.(10);
}
// Drag: a mouse picks a card up after a small move; a finger after holding it (the board still scrolls sideways with a swipe).
// Let go on the same spot after holding = select it (several selected → the action bar). A short tap opens the editor.
$("board").addEventListener("pointerdown", (e) => {
  const card = e.target.closest(".bcard"); if (!card || e.target.closest("[data-url]") || e.button > 0) return;
  bdDrag = { id: card.dataset.bid, card, x: e.clientX, y: e.clientY, pid: e.pointerId, mouse: e.pointerType === "mouse", lifted: false, moved: false, over: null };
  bdDrag.timer = setTimeout(() => bdLift(), 380);
});
function bdLift() {
  const d = bdDrag; if (!d || d.lifted) return; d.lifted = true; clearTimeout(d.timer);
  try { d.card.setPointerCapture(d.pid); } catch (err) { /* ignore */ }
  const r = d.card.getBoundingClientRect(), g = d.card.cloneNode(true); g.id = "bdGhost"; g.style.width = r.width + "px"; g.style.left = r.left + "px"; g.style.top = r.top + "px";
  d.dx = d.x - r.left; d.dy = d.y - r.top; document.body.appendChild(g); d.card.classList.add("ghost"); navigator.vibrate?.(12);
}
function bdEnd() { const d = bdDrag; if (!d) return; clearTimeout(d.timer); $("bdGhost")?.remove(); d.card.classList.remove("ghost"); for (const c of document.querySelectorAll(".bcol.drop")) c.classList.remove("drop"); bdDrag = null; }
$("board").addEventListener("pointermove", (e) => {
  const d = bdDrag; if (!d || e.pointerId !== d.pid) return;
  const dist = Math.hypot(e.clientX - d.x, e.clientY - d.y);
  if (!d.lifted) { if (dist > (d.mouse ? 6 : 10)) { if (d.mouse) bdLift(); else { clearTimeout(d.timer); bdDrag = null; } } return; }
  if (dist > 8) d.moved = true;
  const g = $("bdGhost"); if (g) { g.style.left = e.clientX - d.dx + "px"; g.style.top = e.clientY - d.dy + "px"; }
  const col = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.classList?.contains("bcol"));
  for (const c of document.querySelectorAll(".bcol.drop")) if (c !== col) c.classList.remove("drop");
  d.over = col && col.dataset.col !== d.card.closest(".bcol").dataset.col ? col.dataset.col : null; if (d.over) col.classList.add("drop");
  const b = $("board"), r = b.getBoundingClientRect(), edge = 40; // near an edge: the board scrolls to the next column
  if (e.clientX < r.left + edge) b.scrollLeft -= 14; else if (e.clientX > r.right - edge) b.scrollLeft += 14;
});
$("board").addEventListener("touchmove", (e) => { if (bdDrag?.lifted) e.preventDefault(); }, { passive: false });
$("board").addEventListener("contextmenu", (e) => { if (e.target.closest(".bcard")) e.preventDefault(); });
$("board").addEventListener("pointerup", (e) => {
  const d = bdDrag; if (!d || e.pointerId !== d.pid) return;
  const { id, lifted, moved, over } = d; bdEnd();
  if (lifted && moved) { if (over) bdMove(bdSel.has(id) ? [...bdSel] : [id], over); return; }
  if (lifted || bdSel.size || e.ctrlKey || e.metaKey || e.shiftKey) { bdSel.has(id) ? bdSel.delete(id) : bdSel.add(id); renderBoard(); return; }
  openEditor(id);
});
$("board").addEventListener("pointercancel", () => bdEnd());
function renderBdSel() {
  const el = $("bdSel"); if (!bdSel.size || screen !== "board") { el.hidden = true; return; }
  el.innerHTML = `<b>${esc(t("bd_selN", { n: bdSel.size }))}</b><button data-bs="today">${esc(t("bd_selToday"))}</button><button data-bs="tomorrow">${esc(t("bd_selTom"))}</button><button data-bs="place">${esc(t("bd_selPlace"))}</button><button data-bs="link">${esc(t("bd_selLink"))}</button><button data-bs="done">${esc(t("bd_selDone"))}</button><button data-bs="clear" aria-label="Clear">${esc(t("bd_selClear"))}</button>`;
  el.hidden = false;
}
$("bdSel").addEventListener("click", (e) => {
  const b = e.target.closest("[data-bs]"); if (!b) return; const k = b.dataset.bs, ids = [...bdSel];
  if (k === "clear") { bdSel.clear(); return renderBoard(); }
  if (k === "today" || k === "tomorrow") { const was = bdMode; bdMode = "time"; bdMove(ids, k); bdMode = was; bdSel.clear(); return renderBoard(); }
  if (k === "place") {
    const menu = [{ id: "bag" }, ...categories(store)];
    $("bdSel").innerHTML = `<b>${esc(t("bd_placeQ", { n: ids.length }))}</b>` + menu.map((c) => `<button data-bp="${c.id}">${esc(title(c.id))}</button>`).join("") + `<button data-bs="back">↩</button>`; return;
  }
  if (k === "back") return renderBdSel();
  if (k === "link") { const tag = "with:" + ids[0]; const marks = ids.map((id) => store.mark(id)); for (const id of ids) { const n = store.get(id); if (!n.tags.includes(tag)) store.update(id, { tags: [...n.tags, tag] }); } toast(t("bd_linked"), () => { for (const m of marks.reverse()) store.undoTo(m); }, t("undo"), { big: true, ms: 8000 }); bdSel.clear(); return renderBoard(); }
  if (k === "done") { const marks = ids.map((id) => store.mark(id)); for (const id of ids) store.complete(id); toast(t("bd_doneN", { n: ids.length }), () => { for (const m of marks.reverse()) store.undoTo(m); toast(t("undoneT")); }, t("undo"), { big: true, ms: 10000 }); bdSel.clear(); return renderBoard(); }
});
$("bdSel").addEventListener("click", (e) => { const p = e.target.closest("[data-bp]"); if (!p) return; const was = bdMode; bdMode = "cat"; bdMove([...bdSel], p.dataset.bp); bdMode = was; bdSel.clear(); renderBoard(); });
store.on(() => { if (screen === "board") renderBoard(); });
// ---------- the path and the stone pile (owner's ✦ note of 9.12, preview approved) ----------
// The path: the Now list as lantern signs along a path (slide to walk). The stones: the bag's open items as a pile
// of numbered stones (1 = waiting longest, red); drag or tap one onto the work table, then decide what it becomes.
var pathW = null, pathPost = null, pathTable = null, pathFocus = null, pathLast = 0;
const pathStones = () => store.unplaced().filter((n) => !n.done).sort((a, b) => (a.created || "").localeCompare(b.created || ""));
const pathStations = () => nowPicks().slice(0, 8);
function ptWhen(w) { return w.urgent && w.undated ? t("now_urgent") : w.undated ? t("now_nodate") : w.late ? (w.late === 1 ? t("now_late1") : t("now_late", { n: w.late })) : w.today ? (w.time ? t("now_at", { t: w.time }) : t("now_today")) : t("now_in", { n: w.inDays }); }
function startPath() {
  if (!gpuReady) gpuReady = renderer.init().then(() => { backendName = renderer.backend?.isWebGPUBackend ? "WebGPU" : "WebGL2"; showVer(); }).catch((e) => { gpuReady = null; toast(t("cantStart3d")); throw e; });
  stop3d();
  return gpuReady.then(() => {
    if (!pathW) {
      pathW = createPath({ rtl: lang === "he" });
      const sp = pass(pathW.scene, pathW.cam), c = sp.getTextureNode("output"); pathPost = screenPass(c.add(bloom(c, 0.45, 0.35, 0.85)));
    }
    pathW.resize(innerWidth, innerHeight); renderPath(true);
    if (screen === "path" && !looping) { looping = true; pathLast = performance.now(); renderer.setAnimationLoop(pathFrame); }
  });
}
function pathFrame() { const now = performance.now(), real = (now - pathLast) / 1000; pathLast = now; pathW.frame(real); pathPost.render(); const f = pathW.focused(); if (pathW.mode === "path" && f !== pathFocus) { pathFocus = f; renderPathBar(); } }
function renderPath(rebuild = true) {
  const st = pathStations(), stones = pathStones();
  if (pathTable && !stones.some((n) => n.id === pathTable)) pathTable = null;
  $("ptNPath").textContent = st.length; $("ptNStones").textContent = stones.length;
  for (const b of document.querySelectorAll("#ptTabs [data-pm]")) b.classList.toggle("on", b.dataset.pm === (pathW?.mode || "path"));
  if (pathW && rebuild && !pathW.dragging()) {
    const all = store.all().filter((n) => !n.done && n.type !== "place" && n.type !== "goal"); // R108 · the board's marks on each sign (the date is already its own line)
    pathW.setStations(st.map((x, i) => ({ id: x.id, title: x.title, when: ptWhen(x.why), late: !!x.why.late, now: i === 0, color: catColor(x.district || "home"),
      marks: signMarks(marksOf(store, store.get(x.id), new Date(), { all }).filter((m) => m.k !== "late" && m.k !== "today")).map(markPart).filter(Boolean) })));
    const shown = stones.slice(0, MAX_STONES); if (pathTable && !shown.some((n) => n.id === pathTable)) shown.push(stones.find((n) => n.id === pathTable));
    pathW.setStones(shown.map((n) => ({ id: n.id, n: stones.indexOf(n) + 1, hot: stones.indexOf(n) === 0, title: n.title })), pathTable);
  }
  pathFocus = pathW?.focused() ?? null; renderPathBar();
}
function renderPathBar() {
  const bar = $("ptBar"), mode = pathW?.mode || "path";
  if (mode === "stones" || pathTable) {
    const n = pathTable && store.get(pathTable);
    $("ptHint").textContent = n ? "" : pathStones().length ? t("pt_dragHint") : t("pt_noStones");
    if (!n) { bar.hidden = true; return; }
    const num = pathStones().findIndex((x) => x.id === n.id) + 1, places = (n.suggest?.length ? n.suggest : ["home", "paperwork", "work"]).slice(0, 3);
    bar.innerHTML = `<button type="button" class="pt-t" dir="auto" data-pt="edit">${num ? `<b style="color:#ffd56b">${num} · </b>` : ""}${esc(n.title || t("untitled"))}</button>`
      + `<div class="pt-m">${esc(t("ed_added", { t: writtenShort(n.created, new Date(), lang) }))}${n.notes ? " · " + esc(n.notes.slice(0, 60)) : ""}</div>`
      + `<div class="pt-sub">${esc(t("pt_toPath"))}</div><div class="pt-acts"><button data-pt="due" data-d="0">${esc(t("today"))}</button><button data-pt="due" data-d="1">${esc(t("tomorrow"))}</button><button data-pt="due" data-d="7">${esc(t("e_nextWeek"))}</button><button data-pt="urgent">⚡ ${esc(t("pt_urgentNow"))}</button></div>`
      + `<div class="pt-sub">${esc(t("pt_toPlace"))}</div><div class="pt-acts">${places.map((p) => `<button data-pt="place" data-to="${p}">→ ${esc(title(p))}</button>`).join("")}</div>`
      + `<div class="pt-acts"><button data-pt="claude">✦ ${esc(t("pt_claude"))}</button><button data-pt="done">✓ ${esc(t("pt_did"))}</button><button class="del" data-pt="del">🗑 ${esc(t("pt_throw"))}</button><button data-pt="back">↩ ${esc(t("pt_backPile"))}</button></div>`;
    bar.hidden = false; return;
  }
  const L = pathStations(), x = L.find((y) => y.id === pathFocus) || L[0];
  $("ptHint").textContent = L.length ? t("pt_walkHint") : t("pt_noPath");
  if (!x) { bar.hidden = true; return; }
  const started = nowStarted()?.id === x.id, w = x.why;
  bar.innerHTML = `<button type="button" class="pt-t" dir="auto" data-pt="edit" data-id="${x.id}">${x === L[0] ? `<b style="color:#ffd56b">${esc(t("now_k"))}: </b>` : ""}${esc(x.title)}</button>`
    + `<div class="pt-m"><span class="${w.late ? "late" : ""}">${w.urgent ? "⚡ " : w.important ? "★ " : ""}${esc(ptWhen(w))}</span> · ${esc(t("now_min", { n: x.minutes }))}${x.district ? " · " + esc(title(x.district)) : ""}</div>`
    + `<div class="pt-acts">${started ? `<button class="go" data-pt="finish" data-id="${x.id}">✓ ${esc(t("now_finish"))}</button>` : `<button class="go" data-pt="start" data-id="${x.id}">▶ ${esc(t("now_start"))}</button><button data-pt="finish" data-id="${x.id}">✓ ${esc(t("now_done"))}</button>`}<button data-pt="later" data-id="${x.id}">${esc(t("now_later"))}</button><button data-pt="pile" data-id="${x.id}">🪨 ${esc(t("pt_toPile"))}</button></div>`;
  bar.hidden = false;
}
function setPathMode(m) { if (!pathW) return; pathW.mode = m; if (m === "path") pathTable = null; renderPath(false); }
$("ptBack").addEventListener("click", () => showScreen("c2"));
$("ptTabs").addEventListener("click", (e) => { const b = e.target.closest("[data-pm]"); if (b) setPathMode(b.dataset.pm); });
$("ptBar").addEventListener("click", (e) => {
  const b = e.target.closest("[data-pt]"); if (!b) return; const k = b.dataset.pt, id = b.dataset.id || pathTable; if (!id) return;
  const n = store.get(id), mark = store.mark(id), undo = () => { store.undoTo(mark); toast(t("undoneT")); };
  if (k === "edit") return openEditor(id);
  if (k === "start") { lsSet("life-now-start", JSON.stringify({ id, at: new Date().toISOString() })); store.input("now", "start", id); navigator.vibrate?.(12); return renderPathBar(); }
  if (k === "finish") { if (nowStarted()?.id === id) lsSet("life-now-start", "null"); finish(id, b.getBoundingClientRect(), () => store.complete(id)); return; }
  if (k === "later") { lsSet("life-now-later", JSON.stringify(snooze(nowLater(), id))); toast(t("now_laterT")); return renderPath(); }
  if (k === "pile") { store.update(id, { parent: "bag", due: null, time: null, urgent: false }); toast(t("pt_piled"), undo); return renderPath(); }
  // a stone on the table
  if (k === "back") { pathTable = null; return renderPath(); }
  if (k === "due") { const d = new Date(); d.setDate(d.getDate() + +b.dataset.d); store.update(id, { type: "task", due: isoDate(d), parent: n.suggest?.[0] && store.get(n.suggest[0]) ? n.suggest[0] : "bag" }); }
  if (k === "urgent") store.update(id, { type: "task", urgent: true, due: isoDate(new Date()), parent: n.suggest?.[0] && store.get(n.suggest[0]) ? n.suggest[0] : "bag" });
  if (k === "place") store.update(id, { parent: b.dataset.to, suggest: [] });
  if (k === "claude") store.update(id, { forClaude: true, parent: n.parent === "bag" && n.suggest?.[0] && store.get(n.suggest[0]) ? n.suggest[0] : n.parent });
  if (k === "done") { finish(id, b.getBoundingClientRect(), () => store.complete(id)); }
  if (k === "del") { store.remove(id); }
  pathTable = null; navigator.vibrate?.(10);
  toast(t("pt_decided", { t: (n.title || "").slice(0, 30) }), undo); renderPath();
});
{ // touch on the canvas while the path is open: slide = walk, drag a stone = carry it, tap = choose
  const cv = renderer.domElement; let pd = null;
  const mine = (e) => { if (screen !== "path" || !pathW) return false; e.stopImmediatePropagation(); return true; };
  cv.addEventListener("pointerdown", (e) => {
    if (!mine(e)) return; cv.setPointerCapture?.(e.pointerId);
    const hitp = pathW.pick(e.clientX, e.clientY, innerWidth, innerHeight);
    pd = { x: e.clientX, y: e.clientY, y0: e.clientY, moved: false, hit: hitp, drag: false };
  }, true);
  cv.addEventListener("pointermove", (e) => {
    if (!mine(e) || !pd) return; const dx = e.clientX - pd.x, dy = e.clientY - pd.y0;
    if (!pd.moved && Math.hypot(dx, dy) > 8) { pd.moved = true; if (pd.hit?.kind === "stone") pd.drag = pathW.startDrag(pd.hit.id); }
    if (pd.drag) pathW.dragTo(e.clientX, e.clientY, innerWidth, innerHeight);
    else if (pd.moved && pathW.mode === "path") { pathW.walk(-(e.clientY - pd.y) / (innerHeight * 1.6)); }
    pd.y = e.clientY;
  }, true);
  const up = (e) => {
    if (!mine(e) || !pd) return; const p = pd; pd = null;
    if (p.drag) { const r = pathW.endDrag(); if (r?.to === "table") { pathTable = r.id; pathW.mode = "stones"; navigator.vibrate?.(15); } renderPath(); return; }
    if (p.moved || !p.hit) return;
    if (p.hit.kind === "stone") { pathTable = p.hit.id; pathW.mode = "stones"; renderPath(); }
    else { pathW.goTo(p.hit.id); pathFocus = p.hit.id; renderPathBar(); }
  };
  cv.addEventListener("pointerup", up, true); cv.addEventListener("pointercancel", (e) => { if (mine(e) && pd?.drag) { pathW.endDrag(); renderPath(); } pd = null; }, true);
  cv.addEventListener("wheel", (e) => { if (!mine(e)) return; e.preventDefault(); if (pathW.mode === "path") pathW.walk(e.deltaY / 2400); }, { capture: true, passive: false });
  addEventListener("resize", () => { if (pathW) pathW.resize(innerWidth, innerHeight); });
}
store.on(() => { if (screen === "path" && pathW && !pathW.dragging()) renderPath(); });
document.addEventListener("life-test-table", (e) => { if (screen === "path" && pathW) { pathTable = e.detail; pathW.mode = "stones"; renderPath(); } }); // the visual test: same as tapping a stone
// R105 · the Now card: one next step on the capture screen (Start / Done / Later / Something else).
let nowSkip = 0;
const nowLater = () => { try { return JSON.parse(localStorage.getItem("life-now-later") || "{}"); } catch (e) { return {}; } };
const nowStarted = () => { try { return JSON.parse(localStorage.getItem("life-now-start") || "null"); } catch (e) { return null; } };
function nowPicks() { const f = dayFocus(); return nowList(store, new Date(), { focus: f.off ? [] : f.districts, energy: hereNow().energy, later: nowLater() }); }
function renderNow() {
  const box = $("nowCard"); if (!box || !window.__nowReady) return; // the helpers it uses are declared further down
  if (params.has("nonow") || box.closest("#qc")) { box.hidden = true; return; } // R109 · owner: no "Now" row on the capture screen (the Now list lives on the path)
  const L = nowPicks(), st = nowStarted();
  let pick = !nowBrowse && st && L.find((x) => x.id === st.id);
  if (!pick) { if (!L.length) { box.hidden = true; return; } nowSkip = ((nowSkip % L.length) + L.length) % L.length; pick = L[nowSkip]; }
  const w = pick.why, hm = (iso) => new Date(iso).toLocaleTimeString(lang === "he" ? "he-IL" : "en-GB", { hour: "2-digit", minute: "2-digit" });
  const chips = [w.urgent ? `<span class="late">${esc(t("now_urgent"))}</span>` : "", w.important ? `<span class="imp">${esc(t("now_important"))}</span>` : "", w.undated ? `<span>${esc(t("now_nodate"))}</span>` : w.late ? `<span class="late">${esc(w.late === 1 ? t("now_late1") : t("now_late", { n: w.late }))}</span>` : w.today ? `<span>${esc(w.time ? t("now_at", { t: w.time }) : t("now_today"))}</span>` : `<span>${esc(t("now_in", { n: w.inDays }))}</span>`,
    `<span>⏱ ${esc(t("now_min", { n: pick.minutes }))}</span>`, w.goal ? `<span${w.hard ? ' class="late"' : ""}>⚑ ${esc(t("now_goal", { g: w.goal }))}</span>` : ""].join("");
  const going = st?.id === pick.id;
  box.classList.toggle("open", nowOpen);
  if (!nowOpen) { // 0.19.1: folded by default into one row like "To the city"; tap opens, swipe moves to the next one
    const when = w.undated ? t("now_nodate") : w.late ? (w.late === 1 ? t("now_late1") : t("now_late", { n: w.late })) : w.today ? (w.time ? t("now_at", { t: w.time }) : t("now_today")) : t("now_in", { n: w.inDays });
    const tag = `<span class="${w.late || w.urgent ? "late" : "soon"}">${w.urgent ? "⚡ " : w.important ? "★ " : ""}${esc(when)}</span>`; // R47: ⚡ / ★ before the date
    box.innerHTML = `<button type="button" class="row" data-now="expand" aria-expanded="false"><i class="${going ? "ok" : ""}"></i><b>${esc(t("now_k"))}:</b><span class="rt" dir="auto">${esc(pick.title)}</span>${tag}<span class="chev" aria-hidden="true">⌄</span></button>`;
    box.hidden = false; return;
  }
  box.innerHTML = `<div class="k"><i class="${going ? "ok" : ""}"></i>${esc(going ? t("now_going", { t: hm(st.at) }) : t("now_k"))}${pick.district ? " · " + esc(title(pick.district)) : ""}<button type="button" class="shut" data-now="fold" aria-label="${esc(t("now_fold"))}">⌃</button></div>`
    + `<button type="button" class="t" dir="auto" data-now="open" data-id="${pick.id}">${esc(pick.title)}</button><div class="why">${chips}</div>`
    + `<div class="acts">${going ? `<button class="go" data-now="done" data-id="${pick.id}">✓ ${esc(t("now_finish"))}</button>` : `<button class="go" data-now="start" data-id="${pick.id}">▶ ${esc(t("now_start"))}</button><button data-now="done" data-id="${pick.id}">✓ ${esc(t("now_done"))}</button>`}`
    + `<button data-now="later" data-id="${pick.id}">${esc(t("now_later"))}</button>${L.length > 1 || going ? `<button data-now="other">${esc(t("now_other"))} ↻</button>` : ""}</div>`;
  box.querySelector(".acts").style.gridTemplateColumns = going ? "1.6fr 1fr 1fr" : "";
  box.hidden = false;
}
let nowOpen = false, nowBrowse = false, nowSwipedAt = 0;
function nowSwipe(dir) { // dir 1 = next, -1 = previous; folds the card to free the screen for typing
  nowSkip += dir; nowBrowse = true; nowOpen = false; nowSwipedAt = Date.now(); renderNow();
  const box = $("nowCard"); box.classList.remove("sl", "sr"); void box.offsetWidth; box.classList.add(dir > 0 ? "sl" : "sr"); navigator.vibrate?.(8);
}
{
  let x0 = null, y0 = 0;
  $("nowCard").addEventListener("pointerdown", (e) => { x0 = e.clientX; y0 = e.clientY; });
  $("nowCard").addEventListener("pointerup", (e) => {
    if (x0 == null) return; const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(dy)) nowSwipe((dx < 0) !== (document.documentElement.dir === "rtl") ? 1 : -1);
  });
  $("nowCard").addEventListener("pointercancel", () => { x0 = null; });
}
$("nowCard").addEventListener("click", (e) => {
  if (Date.now() - nowSwipedAt < 450) return; // the end of a swipe is not a tap
  const b = e.target.closest("[data-now]"); if (!b) return; const id = b.dataset.id, k = b.dataset.now;
  if (k === "expand") { nowOpen = true; return renderNow(); }
  if (k === "fold") { nowOpen = false; return renderNow(); }
  if (k === "open") return openEditor(id);
  if (k === "start") { nowBrowse = false; lsSet("life-now-start", JSON.stringify({ id, at: new Date().toISOString() })); store.input("now", "start", id); navigator.vibrate?.(12); }
  if (k === "done") { if (nowStarted()?.id === id) lsSet("life-now-start", "null"); finish(id, b.getBoundingClientRect(), () => store.complete(id)); nowSkip = 0; }
  if (k === "later") { if (nowStarted()?.id === id) lsSet("life-now-start", "null"); lsSet("life-now-later", JSON.stringify(snooze(nowLater(), id))); toast(t("now_laterT")); }
  if (k === "other") { if (nowStarted()) lsSet("life-now-start", "null"); nowSkip++; }
  renderNow();
});
setInterval(() => { if (screen === "qc" && !document.hidden) renderNow(); }, 60000);

// Quick capture: every line is one item; ✦ marks them for Claude; voice, camera, several images, scan.
const qcLines = () => splitCapture($("qcText").value); // R104: [{ title, notes }], an empty line starts the next
function qcCount() {
  const n = qcLines().length;
  $("qcCount").textContent = n > 1 ? t("qc_lines", { n }) : "";
  $("qcSaveN").textContent = n ? t("qc_items", { n }) : ""; $("qcSave").disabled = !n;
}
$("qcText").addEventListener("input", qcCount);
$("qcText").addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); qcSave(); } });
for (const id of ["qcClaude", "qcUrgent", "qcImportant", "edUrgent", "edImportant"]) $(id).addEventListener("click", () => { const b = $(id); b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") === "true" ? "false" : "true"); });
const pressed = (id) => $(id).getAttribute("aria-pressed") === "true";
// R98 · back to the bag (undo of a filing), with fresh suggestions.
function toBag(ids) { for (const id of ids) { const n = store.get(id); if (n) store.update(id, { parent: "bag", suggest: suggestPlaces(n.title) }); } toast(t("backInBag")); }
function qcAdd(lines, { claude = false, source = "text", file = false } = {}) {
  const ids = lines.map((b) => { const l = typeof b === "string" ? b : b.title, id = store.capture(claude ? "@claude " + l : l, { source });
    if (b.notes) { const n = store.get(id); store.update(id, { notes: [n?.notes, b.notes].filter(Boolean).join("\n") }); } return id; });
  if (file) for (const id of ids) { const p = confidentPlace(store.get(id)?.title); if (p) store.place(id, p); } // R98 · sure → filed at once
  return ids;
}
// R98 · after Save: a card that says where each thing went, with one-tap changes, instead of a toast that vanishes.
let doneIds = [], doneT = 0;
function showSaved(ids) {
  doneIds = ids; const box = $("qcDone"); box.hidden = false; box.classList.remove("in"); void box.offsetWidth; box.classList.add("in");
  $("qcSave").classList.remove("flash"); void $("qcSave").offsetWidth; $("qcSave").classList.add("flash");
  renderSaved(); armSaved();
}
const armSaved = () => { clearTimeout(doneT); doneT = setTimeout(() => { $("qcDone").hidden = true; }, 14000); };
function renderSaved() {
  const L = doneIds.map((id) => store.get(id)).filter(Boolean); if (!L.length) { $("qcDone").hidden = true; return; }
  const rows = L.slice(0, 3).map((n) => {
    const filed = n.parent && n.parent !== "bag", alts = suggestPlaces(n.title).filter((p) => p !== n.parent).slice(0, filed ? 2 : 3);
    const today = isoDate(new Date()), tmr = isoDate(new Date(Date.now() + 864e5));
    return `<div class="sv"><div class="svt" dir="auto">${esc(n.title)}</div><div class="svw">${filed ? `<b class="ok">→ ${esc(title(n.parent))} ✓</b>` : `<b>👜 ${esc(t("inBagShort"))}</b>`}${n.due ? ` · ${esc(dueText(n.due))}` : ""}</div>`
      + `<div class="svc">${alts.map((p) => `<button class="chip" data-sv="place" data-id="${n.id}" data-to="${p}">→ ${esc(title(p))}</button>`).join("")}`
      + `${n.due !== today ? `<button class="chip" data-sv="due" data-id="${n.id}" data-d="${today}">📅 ${esc(t("dl_today"))}</button>` : ""}${n.due !== tmr ? `<button class="chip" data-sv="due" data-id="${n.id}" data-d="${tmr}">${esc(t("dl_tomorrow"))}</button>` : ""}`
      + `${filed ? `<button class="chip" data-sv="bag" data-id="${n.id}">↩ 👜</button>` : ""}<button class="chip" data-sv="remind" data-id="${n.id}">⏰ ${esc(n.time ? n.time : t("sv_remind"))}</button><button class="chip" data-sv="edit" data-id="${n.id}">✎</button></div></div>`;
  }).join("");
  $("qcDone").innerHTML = `<div class="svh"><b>✓ ${esc(L.length > 1 ? t("qc_savedMany", { n: L.length }) : t("qc_saved1"))}</b><button class="chip" data-sv="undo">↩ ${esc(t("undo"))}</button><button class="chip" data-sv="close" aria-label="${esc(t("s_close"))}">✕</button></div>${rows}${L.length > 3 ? `<div class="svmore">${esc(t("sv_more", { n: L.length - 3 }))}</div>` : ""}`;
}
$("qcDone").addEventListener("pointerdown", (e) => { if (document.body.classList.contains("qc-typing")) e.preventDefault(); });
$("qcDone").addEventListener("click", (e) => {
  const b = e.target.closest("[data-sv]"); if (!b) return; const id = b.dataset.id, k = b.dataset.sv; armSaved();
  if (k === "close") { $("qcDone").hidden = true; return; }
  if (k === "undo") { for (const x of doneIds) store.remove(x); $("qcDone").hidden = true; toast(t("undoneT")); return; }
  if (k === "place") store.place(id, b.dataset.to);
  if (k === "bag") store.update(id, { parent: "bag", suggest: suggestPlaces(store.get(id).title) });
  if (k === "due") store.update(id, { due: b.dataset.d });
  if (k === "edit") { $("qcDone").hidden = true; openEditor(id); return; }
  if (k === "remind") { $("qcDone").hidden = true; openEditor(id); const ti = $("edTime"); ti.scrollIntoView({ block: "center" }); ti.focus(); try { ti.showPicker?.(); } catch (err) { /* needs a tap */ } return; } // R104 · every item can get a reminder
  renderSaved();
});
function qcSave(source = "text") {
  const lines = qcLines(); if (!lines.length) return;
  const claude = pressed("qcClaude"), mark = (pressed("qcUrgent") ? "⚡ " : "") + (pressed("qcImportant") ? "★ " : ""); // R47
  const ids = qcAdd(mark ? lines.map((b) => ({ title: mark + b.title, notes: b.notes })) : lines, { claude, source, file: true });
  $("qcText").value = ""; for (const id of ["qcClaude", "qcUrgent", "qcImportant"]) $(id).setAttribute("aria-pressed", "false"); qcCount(); renderMarksW();
  if (document.body.classList.contains("qc-typing")) { // R109 · keyboard up: Save and Speak keep the screen; a toast says it, with Undo
    $("qcDone").hidden = true; toast(ids.length > 1 ? t("qc_savedMany", { n: ids.length }) : t("qc_saved1"), () => { for (const x of ids) store.remove(x); toast(t("undoneT")); });
  } else showSaved(ids);
  navigator.vibrate?.(12);
}
$("qcSave").addEventListener("click", () => qcSave());
// On a phone the keyboard takes half the screen: fold the buttons into one row while typing (CSS body.qc-typing).
// A tap on a folded button keeps the box focused, so the keyboard stays up for the next line.
const coarsePtr = window.matchMedia?.("(pointer: coarse)").matches;
$("qcText").addEventListener("focus", () => { if (coarsePtr) { document.body.classList.add("qc-typing"); $("qcMarks").hidden = true; } });
$("qcText").addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== $("qcText")) document.body.classList.remove("qc-typing"); }, 150));
for (const id of ["qcSave", "qcMic", "qcMarkW", "qcClaude", "qcUrgent", "qcImportant"]) $(id).addEventListener("pointerdown", (e) => { if (document.body.classList.contains("qc-typing")) e.preventDefault(); }); // R104: Save moved next to the box
// ---------- R109 · the capture screen as an ellipse with eight wedges to the screen edges ----------
// Angles in degrees, 0 = right, counter-clockwise (as in the approved preview life/proto/qc-ellipse.html).
const QC_WEDGES = [["toCity", 68, 112], ["qcMenu", 112, 140], ["qcCam", 140, 220], ["qcImgs", 220, 248], ["qcSave", 248, 292], ["qcScan", 292, 320], ["qcMic", 320, 400], ["qcMarkW", 40, 68]];
const QC_TYPING = [["qcSave", 90, 270], ["qcMic", 270, 450]]; // keyboard open: the ellipse goes up, only Save and Speak stay
function layoutQc() {
  if (screen !== "qc") return;
  const typing = document.body.classList.contains("qc-typing"), vv = window.visualViewport, W = innerWidth, H = Math.round(typing && vv ? vv.height : innerHeight);
  const rx = typing ? W * 0.44 : Math.min(W * 0.36, 340), ry = typing ? Math.min(H * 0.24, 130) : Math.min(H * 0.18, 190);
  const cx = W / 2, cy = typing ? ry + 14 : H * 0.5, rad = (a) => a * Math.PI / 180;
  const hit = (a) => { const dx = Math.cos(a), dy = -Math.sin(a); const k = Math.min(dx ? (dx > 0 ? W - cx : -cx) / dx : 1e9, dy ? (dy > 0 ? H - cy : -cy) / dy : 1e9); return [cx + dx * k, cy + dy * k]; };
  const corners = [[W, 0], [0, 0], [0, H], [W, H]].map(([x, y]) => [x, y, (Math.atan2(-(y - cy), x - cx) * 180 / Math.PI + 360) % 360]);
  const list = typing ? QC_TYPING : QC_WEDGES, shown = new Set(list.map((w) => w[0])); let gaps = "";
  for (const [id] of QC_WEDGES) $(id).hidden = !shown.has(id);
  for (const [id, a1, a2] of list) {
    const pts = [[cx, cy], hit(rad(a1))];
    corners.map((k) => [k, k[2] < a1 ? k[2] + 360 : k[2]]).filter(([, d]) => d > a1 && d < a2).sort((p, q) => p[1] - q[1]).forEach(([k]) => pts.push([k[0], k[1]]));
    pts.push(hit(rad(a2)));
    const el = $(id); Object.assign(el.style, { width: W + "px", height: H + "px", clipPath: `polygon(${pts.map((p) => `${p[0].toFixed(1)}px ${p[1].toFixed(1)}px`).join(",")})` });
    // the label: halfway between the ellipse and the screen edge along the middle of the wedge (typing: under the ellipse)
    const m = rad((a1 + a2) / 2), e = hit(m), D = Math.hypot(e[0] - cx, e[1] - cy), re = 1 / Math.sqrt((Math.cos(m) / rx) ** 2 + (Math.sin(m) / ry) ** 2), d = re + (D - re) * 0.5;
    let lx = cx + Math.cos(m) * d, ly = cy - Math.sin(m) * d;
    if (typing) { lx = id === "qcSave" ? W * 0.27 : W * 0.73; ly = (cy + ry + H) / 2; }
    Object.assign(el.querySelector(".wl").style, { left: lx + "px", top: ly + "px" });
    gaps += `<line x1="${cx}" y1="${cy}" x2="${hit(rad(a1))[0]}" y2="${hit(rad(a1))[1]}"/>`;
  }
  if (typing) gaps += `<line x1="${cx}" y1="${cy}" x2="${cx}" y2="${H}"/>`;
  $("qcGaps").setAttribute("viewBox", `0 0 ${W} ${innerHeight}`); $("qcGaps").innerHTML = `<g stroke="#120f1f" stroke-width="6" stroke-linecap="round">${gaps}</g>`;
  Object.assign($("qcCard").style, { left: cx - rx + "px", top: cy - ry + "px", width: rx * 2 + "px", height: ry * 2 + "px" });
  $("qcDone").style.maxHeight = typing ? "" : Math.max(160, H - (cy + ry) - 24) + "px"; // the after-save card stays below the ellipse
  if (!$("qcMarks").hidden) placeMarks();
}
function placeMarks() { const r = $("qcMarkW").querySelector(".wl").getBoundingClientRect(), m = $("qcMarks"), w = m.offsetWidth, h = m.offsetHeight; m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + "px"; m.style.top = Math.max(8, Math.min(innerHeight - h - 8, r.bottom + 8)) + "px"; }
function renderMarksW() {
  const on = ["qcUrgent", "qcImportant", "qcClaude"].filter(pressed);
  for (const i of $("qcMarkW").querySelectorAll("[data-m]")) i.classList.toggle("on", on.includes(i.dataset.m));
  $("qcMarkW").classList.toggle("on", !!on.length);
  $("qcMarkOn").textContent = on.map((id) => $(id).textContent).join(" · ");
}
$("qcMarkW").addEventListener("click", () => { const m = $("qcMarks"); m.hidden = !m.hidden; $("qcMarkW").setAttribute("aria-expanded", String(!m.hidden)); if (!m.hidden) placeMarks(); });
for (const id of ["qcUrgent", "qcImportant", "qcClaude"]) $(id).addEventListener("click", () => renderMarksW());
document.addEventListener("pointerdown", (e) => { if (!$("qcMarks").hidden && !e.target.closest("#qcMarks,#qcMarkW")) { $("qcMarks").hidden = true; $("qcMarkW").setAttribute("aria-expanded", "false"); } }, true);
window.addEventListener("resize", layoutQc); window.visualViewport?.addEventListener("resize", layoutQc);
new MutationObserver(layoutQc).observe(document.body, { attributes: true, attributeFilter: ["class"] });
layoutQc(); renderMarksW();
// Text saved in the moment before the app had loaded (see index.html) is added now.
try { const q = JSON.parse(localStorage.getItem("life-qc-queue") || "[]"); localStorage.removeItem("life-qc-queue"); for (const e of q) qcAdd(splitCapture(e.text), { claude: e.claude }); if (q.length) toast(t("inBag")); } catch (e) { /* nothing waiting */ }
// Voice: tap = listen and write into the box; hold = talk, and letting go saves at once.
let qcRec = null, qcHeld = false, qcHoldT = 0;
function qcVoice(text, save) {
  const v = $("qcText"); v.value = (v.value.trim() ? v.value.replace(/\s*$/, "\n") : "") + text.trim(); qcCount();
  if (save) qcSave("voice");
}
function qcListen(hold) {
  if (bridge.canNativeVoice) { bridge.voice(speechLang()); return; }
  if (!SR) { toast(t("noVoice")); return; }
  if (qcRec) { qcRec.stop(); return; }
  const before = $("qcText").value; let heard = "";
  qcRec = new SR(); qcRec.lang = speechLang(); qcRec.interimResults = true; qcRec.continuous = true;
  $("qcMic").classList.add("live"); navigator.vibrate?.(15);
  qcRec.onresult = (ev) => { heard = [...ev.results].map((r) => r[0].transcript).join(" "); $("qcText").value = (before.trim() ? before.replace(/\s*$/, "\n") : "") + heard; qcCount(); };
  qcRec.onend = () => { $("qcMic").classList.remove("live"); qcRec = null; if (hold && heard.trim()) qcSave("voice"); };
  qcRec.onerror = () => { $("qcMic").classList.remove("live"); };
  qcRec.start();
}
$("qcMic").addEventListener("pointerdown", () => { qcHeld = false; clearTimeout(qcHoldT); qcHoldT = setTimeout(() => { qcHeld = true; qcListen(true); }, 350); });
for (const ev of ["pointerup", "pointerleave", "pointercancel"]) $("qcMic").addEventListener(ev, () => { clearTimeout(qcHoldT); if (qcHeld && qcRec) qcRec.stop(); });
$("qcMic").addEventListener("click", () => { if (qcHeld) { qcHeld = false; return; } qcListen(false); });
$("qcCam").addEventListener("click", () => $("photoInput").click());
$("qcImgs").addEventListener("click", () => $("qcImgInput").click());
$("qcScan").addEventListener("click", () => (bridge.canScan ? bridge.scan() : $("photoInput").click()));
$("qcImgInput").addEventListener("change", () => { const files = [...$("qcImgInput").files]; $("qcImgInput").value = ""; qcImages(files); });
// R104 · paste a picture (Ctrl+V, or long-press → Paste on a phone) or drop one on the capture screen.
$("qcText").addEventListener("paste", (e) => { const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith("image/")); if (files.length) { e.preventDefault(); qcImages(files, "paste"); } });
$("qc").addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.items || [])].some((i) => i.type.startsWith("image/"))) e.preventDefault(); });
$("qc").addEventListener("drop", (e) => { const files = [...(e.dataTransfer?.files || [])].filter((f) => f.type.startsWith("image/")); if (files.length) { e.preventDefault(); qcImages(files, "drop"); } });
async function qcImages(files, how = "pick") {
  if (!files.length) return;
  const { images, thumb } = await media.storeImages(await Promise.all(files.map((f) => media.fileToDataURL(f))));
  const note = qcLines().map((b) => [b.title, b.notes].filter(Boolean).join(" ")).join(" · ");
  const pid = store.add({ type: "photo", title: note || t("photoOf", { d: new Date().toLocaleDateString(lang === "he" ? "he-IL" : undefined) }), images, thumb, parent: "bag", suggest: ["home", "paperwork", "living"] });
  if (note) { $("qcText").value = ""; qcCount(); }
  store.input("photo", `${files.length} images (${how})`, pid);
  toast(t("qc_imgsSaved", { n: files.length }), () => { store.remove(pid); toast(t("undoneT")); });
}
window.__qcReady = true;
window.__nowReady = true;
qcCount(); renderNav(); renderMorning(); applyFocus();
store.on(renderNav);
setTimeout(autoBackup, 4000);
{ // R104 · after a reload the app asked for itself (graphics switch), come back to the same screen
  let back = null; try { back = JSON.parse(sessionStorage.getItem("life-return") || "null"); sessionStorage.removeItem("life-return"); } catch (e) { back = null; }
  if (back?.screen === "c2" || back?.screen === "c3") { cityMode = back.screen === "c3" ? "3d" : "2d"; showScreen(back.screen); }
  else if (params.has("city")) showScreen("city"); else showScreen("qc");
}
if (screen !== "c3") exposeLife();

// R66 · saving on this device must never fail quietly: a failed save, or a start that loaded an older
// copy than the last save, is shown at once (and in About and Send feedback).
function aboutLines() {
  return [t("about", { v: appVer, r: "" }).replace(/ · $/, ""), t("ab_engine", { r: backendName === "—" ? t("ab_off") : backendName }) + (bridge.android ? " · " + t("ab_feature", { v: VERSION }) : ""), ...saveText().split(" · ")];
}
function saveText() {
  const st = saved.status?.(); if (!st) return saved.kind;
  return `${t("sv_" + (st.kind === "indexeddb" ? "idb" : "ls"))} · ${st.ok ? (st.at ? t("sv_ok", { t: new Date(st.at).toLocaleTimeString(lang === "he" ? "he-IL" : "en-GB", { hour: "2-digit", minute: "2-digit" }) }) : t("sv_none")) : t("sv_fail", { e: st.error })}${st.stale ? " · " + t("sv_stale") : ""}${st.lost?.length ? " · " + t("sv_lost", { n: st.lost.length, t: new Date(st.lost.at(-1)).toLocaleString(lang === "he" ? "he-IL" : "en-GB", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }) }) : ""}${st.why && st.kind !== "indexeddb" ? " (" + st.why + ")" : ""}`;
}
{
  let warned = false;
  saved.onStatus?.((st) => { if (!st.ok && !warned) { warned = true; toast("⚠ " + t("sv_failToast", { e: st.error }), () => openFeedback(), t("sv_report")); } if (st.ok) warned = false; });
  const st0 = saved.status?.();
  if (st0?.stale || st0?.unfinished || st0?.kind === "localStorage") setTimeout(() => toast("⚠ " + (st0.stale ? t("sv_staleToast") : st0.unfinished ? t("sv_unfinToast") : t("sv_lsToast")), () => openFeedback(), t("sv_report")), 3500);
}

// R71 · the menu opens the Claude Code conversation that builds this app (only its owner can open it).
// A newer conversation can replace it: localStorage "life-claude-url".
const CODE_URL = "https://github.com/ranAIran/byClaudePlatformPublic/tree/claude/life-archipelago";
const CLAUDE_CHAT = "https://claude.ai/code/session_01GKr3s1bJc9HBGEaemGLKSM";

// R62 · a newer APK: the phone app checks once a day (and from the menu) and offers to download it;
// the website is always current, so there the menu links to the Releases page.
async function checkUpdate(manual = false) {
  if (!bridge.android || !bridge.version) { if (manual) toast(t("up_web"), () => bridge.openExternal(RELEASES_PAGE), t("up_open")); return; }
  try {
    const r = await fetch(RELEASES_API, { headers: { Accept: "application/vnd.github+json" } });
    if (!r.ok) throw new Error(r.status);
    const next = newerRelease(await r.json(), bridge.version);
    lsSet("life-upd-at", new Date().toISOString());
    if (next) toast(t("up_new", { v: next.version }), () => bridge.openExternal(next.url), t("up_get"));
    else if (manual) toast(t("up_none", { v: bridge.version }));
  } catch (e) { if (manual) toast(t("up_fail")); }
}
if (bridge.android && Date.now() - Date.parse(lsGet("life-upd-at") || 0) > 20 * 36e5) setTimeout(() => checkUpdate(), 8000);

// R54 · keep devices in step: a few seconds after a change, every minute, and when the app comes back.
{
  let soon = 0;
  const active = () => syncFlag() === "on" || syncFlag() === "pending";
  store.on(() => { syncIcon(); if (syncFlag() === "on") { clearTimeout(soon); soon = setTimeout(() => doSync(), 4000); } });
  syncIcon();
  setInterval(() => { if (active() && document.visibilityState === "visible") doSync().then(() => { if (sheetFor === "devices" && syncFlag() === "on") openDevices(); }); }, 60000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && active()) doSync(); });
  if (active()) setTimeout(() => doSync(), 2500);
  // An approved device notices a new device asking to join (every minute, and every 10 s while the
  // Sync & devices sheet is open), so a request never waits unseen.
  const seenReq = new Set();
  let sgSeen = 0;
  const lookForRequests = async () => {
    if (syncFlag() !== "on" || sync.state() !== "on") return;
    try { const n = (await sync.suggestions()).length; if (n > sgSeen && sheetFor !== "claude") toast(t("sg_new", { n }), () => openClaude(), t("dv_open")); sgSeen = n; } catch (e) { /* offline */ }
    try {
      const reqs = await sync.pending();
      const fresh = reqs.filter((r) => !seenReq.has(r.id)); for (const r of reqs) seenReq.add(r.id);
      if (fresh.length && sheetFor !== "devices") toast(t("dv_newReq", { name: fresh[0].name }), () => openDevices(), t("dv_open"));
      if (fresh.length && sheetFor === "devices") openDevices();
    } catch (e) { /* offline */ }
  };
  setInterval(() => { if (document.visibilityState === "visible") lookForRequests(); }, 60000);
  setInterval(() => { if (sheetFor === "devices" && document.visibilityState === "visible") lookForRequests(); }, 10000);
  if (syncFlag() === "on") setTimeout(lookForRequests, 6000);
}


// R59 · on a computer there is no background alarm: while this page is open, reminders sound here at
// their minute (notification with a chime; an alarm keeps chiming until stopped). The phone app rings
// natively instead, even when closed.
{
  const fired = new Set(JSON.parse(lsGet("life-fired") || "[]"));
  let ringing = null;
  const ring = (r) => {
    const key = `${r.id}@${r.due} ${r.time}`; if (fired.has(key)) return; fired.add(key); lsSet("life-fired", JSON.stringify([...fired].slice(-200)));
    const alarm = r.kind === "alarm";
    toast(t(alarm ? "alarmAt" : "remindAt", { t: r.time }) + " · " + r.title);
    fx.chime([659.25, 880, 1046.5]);
    try { if ("Notification" in window && Notification.permission === "granted") new Notification(r.title, { body: r.time, icon: "icons/icon-192.png", requireInteraction: alarm }); } catch (e) { /* not allowed */ }
    if (alarm) {
      clearInterval(ringing);
      let left = 60; ringing = setInterval(() => { fx.chime([880, 1046.5, 880]); if (--left <= 0) clearInterval(ringing); }, 2000);
      const stop = () => { clearInterval(ringing); ringing = null; removeEventListener("pointerdown", stop, true); removeEventListener("keydown", stop, true); };
      addEventListener("pointerdown", stop, true); addEventListener("keydown", stop, true);
    }
  };
  const tick = () => {
    if (bridge.canRemind) return;
    const now = new Date(), hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`, today = isoDate(now);
    const soon = reminderList(store, new Date(now.getTime() - 60000));
    for (const r of soon) if (r.due === today && r.time === hm) ring(r);
  };
  setInterval(tick, 15000);
}
bridge.start(); // last line: only now may the phone hand over what was shared while the app was starting
