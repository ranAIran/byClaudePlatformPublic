// Deep links (R21): lifearchipelago://add?text=…, ://open?id=…, ://open?place=…, ://today, ://scan, ://voice.
// Used by app shortcuts, the widget, the quick-settings tile, reminders, NFC tags and QR codes.
// Anything else is ignored, so a link can never delete or change data by itself.
export function parseDeepLink(raw) {
  if (typeof raw !== "string" || !raw.startsWith("lifearchipelago://")) return null;
  let u; try { u = new URL(raw); } catch (e) { return null; }
  const what = (u.host || u.pathname.replace(/^\/+/, "")).toLowerCase(), q = u.searchParams;
  if (what === "add") { const text = (q.get("text") || "").trim().slice(0, 500); return text ? { action: "add", text } : { action: "capture" }; }
  if (what === "goal") { const text = (q.get("text") || "").trim().slice(0, 500); return text ? { action: "goal", text } : { action: "goals" }; } // R58
  if (what === "open" && q.get("id")) return { action: "open", id: q.get("id").slice(0, 80) };
  if (what === "open" && q.get("place")) return { action: "place", id: q.get("place").slice(0, 40) };
  if (["today", "scan", "voice"].includes(what)) return { action: what };
  return null;
}

// R58 · a link Claude (or anyone) can write: lifearchipelago://add?text=… or ://goal?text=…
export const appLink = (action, text) => `lifearchipelago://${action}?text=${encodeURIComponent(text)}`;

// R86 · web addresses inside an item's text become tappable. Splits text into plain parts and links;
// "www.x.com" gets https://, trailing punctuation stays outside the link, and only http(s) is allowed.
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"'״]+/gi;
export function linkParts(text) {
  const s = String(text || ""), out = []; let at = 0;
  for (const m of s.matchAll(URL_RE)) {
    let raw = m[0]; const trail = /[.,;:!?)\]}]+$/.exec(raw); if (trail && !(trail[0] === ")" && raw.includes("("))) raw = raw.slice(0, -trail[0].length);
    if (m.index > at) out.push({ text: s.slice(at, m.index) });
    const url = /^www\./i.test(raw) ? "https://" + raw : raw;
    out.push({ text: raw, url, short: shortUrl(url) }); at = m.index + raw.length;
  }
  if (at < s.length) out.push({ text: s.slice(at) });
  return out;
}
export const urlsIn = (text) => linkParts(text).filter((p) => p.url).map((p) => p.url);
export function shortUrl(u) {
  const x = String(u).replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
  return x.length > 34 ? x.slice(0, 33) + "…" : x;
}
