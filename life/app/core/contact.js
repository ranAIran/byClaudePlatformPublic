// R110 · actions found in an item's own text, no AI: a phone number → 📞 Call (tel:), an e-mail address → ✉ Write
// (mailto:), "להתקשר ל…" / "call …" → a call step, "לבקר ב…" / "visit …" → a visit step with a map search.
// Pure text work; the app turns each action into a button.

// Israeli numbers (050-1234567, 03-1234567, +972 50 123 4567, *1234 short service numbers) and general international ones.
const PHONE_RE = /(?:\+\d{1,3}[\s-]?)?(?:\(?\d{1,4}\)?[\s-]?)?\d{2,4}[\s-]?\d{3,4}(?:[\s-]?\d{2,4})?|\*\d{3,5}\b/g;
const MAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const URLISH = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;

// Digits only (keeps a leading + or *). A phone has 9–13 digits, or is a *NNNN service number.
export function phonesIn(text) {
  const s = String(text || "").replace(URLISH, " ").replace(MAIL_RE, " "), out = [];
  for (const m of s.matchAll(PHONE_RE)) {
    const raw = m[0].trim(), lead = raw[0] === "+" ? "+" : raw[0] === "*" ? "*" : "", digits = raw.replace(/\D/g, "");
    const ok = lead === "*" ? digits.length >= 3 && digits.length <= 5 : digits.length >= 9 && digits.length <= 13;
    if (!ok) continue;
    // a date (12.12.2026) or a time range is not a phone: those use dots or colons, which the pattern never joins
    const dial = lead + digits;
    if (!out.some((p) => p.dial === dial)) out.push({ text: raw, dial, href: "tel:" + encodeURIComponent(dial).replace(/%2B/g, "+") });
  }
  return out;
}
export function mailsIn(text) {
  const out = [];
  for (const m of String(text || "").matchAll(MAIL_RE)) if (!out.some((x) => x.addr === m[0].toLowerCase())) out.push({ addr: m[0].toLowerCase(), href: "mailto:" + m[0] });
  return out;
}

// "להתקשר לאינסטלטור", "להתקשר לחברת האשראי על שובר", "call the bank", "לבקר בעירייה", "visit grandma"
const CALL_HE = /(?:^|\s)(?:ל|ו)?(?:התקשר|להתקשר|תתקשר|לצלצל|להרים טלפון)\s+(?:ל|אל\s+)?(.+)/;
const VISIT_HE = /(?:^|\s)(?:ל|ו)?(?:בקר|לבקר|לקפוץ|לגשת|ללכת)\s+(?:ב|אצל\s+|ל|אל\s+)?(.+)/;
// English verbs count only at the start of a line or after a dash/colon ("vet visit in March" is not a visit to make)
const CALL_EN = /(?:^|[\n:;–-]\s*)(?:call|phone|ring)\s+(?:to\s+)?(.+)/i;
const VISIT_EN = /(?:^|[\n:;–-]\s*)(?:visit|go to|drop by|stop by)\s+(.+)/i;
const clean = (s) => s.replace(/\s+(?:מחר|היום|הערב|בבוקר|בערב|בצהריים|השבוע|ביום|עד|tomorrow|today|tonight|this \w+)(?=\s|$).*$/i, "").replace(/[\s.,;:!?]+$/, "").replace(/\s+(?:על|בעניין|about|re)\s+.*$/i, "").trim().slice(0, 60);

export function intentOf(text) {
  const s = String(text || "").replace(URLISH, " ").replace(MAIL_RE, " ").trim();
  let m = CALL_HE.exec(s) || CALL_EN.exec(s);
  if (m && clean(m[1])) return { kind: "call", who: clean(m[1]).replace(/\s*[+*]?\d[\d\s-]{6,}\d/, "").trim() };
  m = VISIT_HE.exec(s) || VISIT_EN.exec(s);
  if (m && clean(m[1])) return { kind: "visit", who: clean(m[1]) };
  return null;
}

// Everything one item can do, in button order: calls, mails, then the intent (only if no number already covers it).
export function actionsOf(text, { lang = "he" } = {}) {
  const out = [], phones = phonesIn(text), mails = mailsIn(text), it = intentOf(text);
  for (const p of phones) out.push({ kind: "tel", icon: "📞", label: p.text, href: p.href });
  for (const m of mails) out.push({ kind: "mail", icon: "✉", label: m.addr, href: m.href });
  if (it?.kind === "call" && !phones.length) out.push({ kind: "call", icon: "📞", label: it.who, href: "tel:", who: it.who });
  if (it?.kind === "visit") out.push({ kind: "visit", icon: "🗺", label: it.who, href: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(it.who), who: it.who });
  void lang;
  return out;
}

// The step a "call…/visit…" item gets when it has no steps yet: one small first step with its action.
export function stepFor(text, lang = "he") {
  const it = intentOf(text); if (!it) return null;
  const he = lang === "he";
  return it.kind === "call" ? { title: he ? `להתקשר ל${it.who}` : `Call ${it.who}`, done: false } : { title: he ? `לבקר ב${it.who}` : `Visit ${it.who}`, done: false };
}

// R111 · one kind of item: every action an item's content allows, no AI and no "kind" to choose.
// 📞 a number → call; 💬 an Israeli mobile → WhatsApp; ✉ an address → mail; 🔗 a web address → open;
// 📋 a numbered code after a word like "פוליסה" / "שובר" / "code" → copy; 🗺 "visit…" → map;
// 🔍 search when there is no number and no link (in a list only when the item says "call…/check…").
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"']+[^\s<>"'.,;:!?)\]]/gi;
const CODE_RE = /(פוליסה|שובר|קוד|אסמכתא|הזמנה|מספר לקוח|מס['׳]? לקוח|תעודה|policy|voucher|code|order|ref(?:erence)?|confirmation|booking)(?:\s+(?:מספר|מס['׳]?|no\.?|number|#))?\s*[:#]?\s*([A-Za-z]{0,3}[\d][\dA-Za-z-]{2,23})/gi;
const CHECK_RE = /(?:^|\s)(?:ל|ו)?(?:בדוק|לבדוק|תבדוק|לברר|ברר|תברר|למצוא|מצא|לחפש|חפש)(?=\s|$)|(?:^|[\n:;–-]\s*)(?:check|find|look up|search)\s/i;

export function whatsappFor(dial) {
  const d = String(dial || "").replace(/[^\d+]/g, "");
  const m = /^(?:\+?972|0)(5\d{8})$/.exec(d);
  return m ? "https://wa.me/972" + m[1] : null;
}
export function urlsInText(text) {
  const out = [];
  for (const m of String(text || "").matchAll(URL_RE)) { const u = /^www\./i.test(m[0]) ? "https://" + m[0] : m[0]; if (!out.includes(u)) out.push(u); }
  return out;
}
export function codesIn(text) {
  const out = [];
  for (const m of String(text || "").replace(URL_RE, " ").matchAll(CODE_RE)) {
    const value = m[2].replace(/-+$/, ""); if ((value.match(/\d/g) || []).length < 4) continue;
    if (!out.some((c) => c.value === value)) out.push({ word: m[1], value });
  }
  return out;
}
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

// n: { title, notes, url }. full = the editor (everything); otherwise a list row (fewer, most useful first).
export function itemActions(n, { full = false } = {}) {
  const text = `${n?.title || ""}\n${n?.notes || ""}`, out = [];
  const phones = phonesIn(text), mails = mailsIn(text), it = intentOf(text);
  const urls = urlsInText(text); if (n?.url && !urls.includes(n.url)) urls.unshift(/^www\./i.test(n.url) ? "https://" + n.url : n.url);
  for (const p of phones) {
    out.push({ kind: "tel", icon: "📞", label: p.text, href: p.href });
    const wa = whatsappFor(p.dial); if (wa) out.push({ kind: "wa", icon: "💬", label: p.text, href: wa });
  }
  for (const m of mails) out.push({ kind: "mail", icon: "✉", label: m.addr, href: m.href });
  for (const u of urls) out.push({ kind: "web", icon: "🔗", label: hostOf(u), href: u });
  for (const c of codesIn(text)) out.push({ kind: "copy", icon: "📋", label: `${c.word} ${c.value}`, copy: c.value });
  if (it?.kind === "call" && !phones.length) out.push({ kind: "call", icon: "📞", label: it.who, href: "tel:", who: it.who });
  if (it?.kind === "visit") out.push({ kind: "visit", icon: "🗺", label: it.who, href: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(it.who), who: it.who });
  const q = (it?.who || String(n?.title || "")).replace(URL_RE, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  const wantsSearch = !phones.length && !urls.length && q && (full || (it?.kind === "call") || CHECK_RE.test(text));
  if (wantsSearch) out.push({ kind: "search", icon: "🔍", label: q, href: "https://www.google.com/search?q=" + encodeURIComponent(it?.kind === "call" ? q + " טלפון" : q) });
  return out;
}

// The small icon an item shows by what it holds (instead of a chosen kind).
export function contentIcon(n) {
  if (n?.thumb || (n?.images && n.images.length)) return "photo";
  const a = itemActions(n)[0];
  return a ? a.kind : "";
}
