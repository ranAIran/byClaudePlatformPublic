// R98 · working through a full bag: groups by the place the words point to, sorting, and what counts as waiting.
import { placeScores } from "./places.js";

const topPlace = (n) => { const r = Object.entries(placeScores(n.title + " " + (n.notes || ""))).sort((a, b) => b[1] - a[1]); return r.length ? r[0][0] : null; };

export function sortBag(items, mode = "new") {
  const L = [...items], ts = (n) => Date.parse(n.created) || 0;
  if (mode === "old") return L.sort((a, b) => ts(a) - ts(b));
  if (mode === "due") return L.sort((a, b) => (!!b.due - !!a.due) || (a.due || "").localeCompare(b.due || "") || ts(b) - ts(a));
  return L.sort((a, b) => ts(b) - ts(a));
}

// Open items only, grouped by their best-matching place; biggest group first, the unsure ones last.
export function bagGroups(items, mode = "new") {
  const by = new Map();
  for (const n of items) { if (n.done) continue; const p = topPlace(n) || "unsure"; if (!by.has(p)) by.set(p, []); by.get(p).push(n); }
  return [...by.entries()].map(([place, L]) => ({ place, items: sortBag(L, mode) }))
    .sort((a, b) => (a.place === "unsure") - (b.place === "unsure") || b.items.length - a.items.length);
}
