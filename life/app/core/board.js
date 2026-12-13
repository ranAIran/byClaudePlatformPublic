// R107 · the 2D board: every open item as a card in columns, by time (late / today / tomorrow / this week /
// no date; "later" appears only when something is dated past the week) or by category (the bag first).
// Each card carries marks that say what it needs (🔥 late n days, ⏰ today, ⏳ deadline, expires in n,
// 💰, 📞 number, 🔗 open, ✉, ⧉ similar, ✦, 🔁, a steps ring) and a height from its estimated time.
// Dragging a card to another column changes its date or its category. Pure logic, no DOM.
import { isoDate } from "./capture.js";
import { urlsIn } from "./links.js";
import { placeScores } from "./places.js";
import { actionsOf, phonesIn, intentOf } from "./contact.js";

const dayNum = (iso) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d) / 864e5; }; // calendar days, never through UTC of a local time
const addDays = (now, k) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k); return isoDate(d); };
export const MINUTES = { 1: 15, 2: 30, 3: 60 };
export const TIME_COLS = ["late", "today", "tomorrow", "week", "later", "none"];
const SKIP_TYPES = new Set(["place", "goal"]);

const EXPIRE_WORDS = /(שובר|קופון|תו קנייה|תווי|זיכוי|תוקף|פג|voucher|coupon|gift card|expires?|expiry|credit note)/i;
const DEADLINE_WORDS = /(להגיש|הגשה|מועד אחרון|דדליין|עד ה|לא יאוחר|deadline|due by|submit|last day)/i;
const MONEY_SIGNS = /(₪|ש"ח|ש״ח|\$|€|\bnis\b|שקל)/i;

const sig = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/)
  .map((w) => (/^[ובלמהשכ][֐-׿]{3,}$/.test(w) ? w.slice(1) : w)).filter((w) => w.length >= 3);
// Two open items look alike when they share at least two longer words, or one item's words are all in the other.
export function similarTo(a, b) {
  const A = new Set(sig(a)), B = new Set(sig(b)); if (!A.size || !B.size) return false;
  let both = 0; for (const w of A) if (B.has(w)) both++;
  return both >= 2 || (both >= 1 && both === Math.min(A.size, B.size));
}

export function whenOf(n, now = new Date()) {
  if (!n.due) return { col: "none", days: null };
  const d = dayNum(n.due) - dayNum(isoDate(now));
  return { col: d < 0 ? "late" : d === 0 ? "today" : d === 1 ? "tomorrow" : d <= 7 ? "week" : "later", days: d };
}

// The marks of one item, in the order they show on a card.
export function marksOf(store, n, now = new Date(), { all = null } = {}) {
  const text = `${n.title || ""}\n${n.notes || ""}`, w = whenOf(n, now), out = [], district = store.path(n.id)[0] || n.parent;
  if (w.col === "late") out.push({ k: "late", n: -w.days });
  if (w.col === "today") out.push({ k: "today", time: n.time || "" });
  if (n.due && w.days >= 0 && EXPIRE_WORDS.test(text)) out.push({ k: "expires", n: w.days });
  else if (n.due && (n.time || DEADLINE_WORDS.test(text))) out.push({ k: "deadline" });
  if (district === "money" || MONEY_SIGNS.test(text) || placeScores(text).money) out.push({ k: "money" });
  for (const a of actionsOf(text)) out.push({ k: a.kind, label: a.label, href: a.href });
  const urls = [...new Set([...(n.url ? [n.url] : []), ...urlsIn(text)])];
  if (urls.length) out.push({ k: "link", href: urls[0], n: urls.length });
  if (n.images?.length) out.push({ k: "photo", n: n.images.length });
  if (all) { // ⧉ similar words, or linked together on the board (a shared "with:" tag)
    const mine = (n.tags || []).filter((x) => x.startsWith("with:"));
    const sim = all.filter((x) => x.id !== n.id && (similarTo(x.title, n.title) || (x.tags || []).some((g) => mine.includes(g)))).length;
    if (sim) out.push({ k: "similar", n: sim });
  }
  if (n.forClaude) out.push({ k: "claude" });
  if (n.routine || n.repeat) out.push({ k: "routine" });
  return out;
}

export function openItems(store) {
  return store.all().filter((n) => !SKIP_TYPES.has(n.type) && !n.done && !n.system && n.parent !== null);
}

// One card's data.
export function cardOf(store, n, now = new Date(), all = null) {
  const effort = n.effort || 1, steps = n.steps?.length ? [n.steps.filter((s) => s.done).length, n.steps.length] : null;
  return { id: n.id, title: n.title, type: n.type, district: store.path(n.id)[0] || n.parent || "bag", when: whenOf(n, now).col, days: whenOf(n, now).days,
    due: n.due, effort, minutes: MINUTES[effort] || 15, size: effort >= 3 ? "big" : effort === 2 ? "m" : "sm", steps,
    urgent: !!n.urgent, important: !!n.important, created: n.created, marks: marksOf(store, n, now, { all }) };
}

export const FILTERS = {
  all: () => true,
  urgent: (c) => c.urgent,
  money: (c) => c.marks.some((m) => m.k === "money"),
  call: (c) => c.marks.some((m) => m.k === "tel" || m.k === "call"),
  claude: (c) => c.marks.some((m) => m.k === "claude"),
};

const order = (a, b) => (b.urgent - a.urgent) || (b.important - a.important) || (a.due || "9999").localeCompare(b.due || "9999") || (a.created || "").localeCompare(b.created || "");

// The columns. mode "time" | "cat"; cats = the category ids in board order (the bag is put first).
export function boardColumns(store, { mode = "time", filter = "all", now = new Date(), cats = [] } = {}) {
  const items = openItems(store), cards = items.map((n) => cardOf(store, n, now, items)).filter(FILTERS[filter] || FILTERS.all);
  if (mode === "cat") {
    const ids = ["bag", ...cats.filter((c) => c !== "bag")];
    for (const c of cards) if (!ids.includes(c.district)) ids.push(c.district);
    return ids.map((id) => ({ id, cards: cards.filter((c) => c.district === id).sort(order), late: cards.filter((c) => c.district === id && c.when === "late").length }));
  }
  return TIME_COLS.map((id) => ({ id, cards: cards.filter((c) => c.when === id).sort(order) })).filter((c) => c.id !== "later" || c.cards.length);
}

// What a drop does: a patch for store.update, or null when nothing changes (or the drop is not allowed).
// Time: today / tomorrow / this week (in 3 days, unless already inside the week) / later (in 14 days) / no date; "late" is not a target.
// Category: the item moves there (a room's item dropped on its own district stays in its room).
export function dropPatch(store, id, mode, col, now = new Date()) {
  const n = store.get(id); if (!n) return null;
  if (mode === "cat") {
    const district = store.path(id)[0] || n.parent;
    if (col === district || col === n.parent) return null;
    return { parent: col, suggest: [] };
  }
  const w = whenOf(n, now).col; if (col === w || col === "late") return null;
  const due = col === "today" ? addDays(now, 0) : col === "tomorrow" ? addDays(now, 1) : col === "week" ? addDays(now, 3) : col === "later" ? addDays(now, 14) : null;
  const patch = { due };
  if (due && n.type === "note") patch.type = "task"; // a dated note becomes a task, so Today and Now see it
  if (!due) { patch.time = null; }
  return patch;
}

// The same marks for a sign on the 3D path (R108): short texts, at most four.
export function signMarks(marks) {
  const pick = [], has = (k) => marks.find((m) => m.k === k);
  for (const k of ["late", "today", "tel", "call", "mail", "visit", "expires", "deadline", "money", "link", "similar", "claude", "routine"]) { const m = has(k); if (m) pick.push(m); }
  return pick.slice(0, 4);
}

export { phonesIn, intentOf };
