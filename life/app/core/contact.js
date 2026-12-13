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
