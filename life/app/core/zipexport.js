// R102 · "Download all my data (ZIP)": the whole raw database as one file the owner can open anywhere.
// Inside: an Excel workbook (one right-to-left sheet per table in Hebrew), the same tables as CSV
// (UTF-8 with a BOM so Excel shows Hebrew), the full JSON exactly as stored, the photos and scans
// kept on this device, and a README. Pure logic, no DOM: the app passes the snapshot and the images.

const enc = new TextEncoder();
const bytes = (x) => (x instanceof Uint8Array ? x : enc.encode(String(x)));

// ── a small ZIP writer (stored, no compression: photos are already compressed) ──
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(data) { let c = 0xffffffff; for (let i = 0; i < data.length; i++) c = CRC[(c ^ data[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

function dosTime(d) {
  return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}

// files: [{ name, data: string | Uint8Array }] → Uint8Array of a .zip (names in UTF-8, flag bit 11).
export function makeZip(files, now = new Date()) {
  const { time, date } = dosTime(now);
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = bytes(f.data), crc = crc32(data);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true); head.setUint16(4, 20, true); head.setUint16(6, 0x0800, true); head.setUint16(8, 0, true);
    head.setUint16(10, time, true); head.setUint16(12, date, true); head.setUint32(14, crc, true);
    head.setUint32(18, data.length, true); head.setUint32(22, data.length, true); head.setUint16(26, name.length, true); head.setUint16(28, 0, true);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true); cd.setUint16(10, 0, true);
    cd.setUint16(12, time, true); cd.setUint16(14, date, true); cd.setUint32(16, crc, true); cd.setUint32(20, data.length, true); cd.setUint32(24, data.length, true);
    cd.setUint16(28, name.length, true); cd.setUint32(42, offset, true);
    parts.push(new Uint8Array(head.buffer), name, data); central.push(new Uint8Array(cd.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((s, p) => s + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let at = 0; for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}

// ── the tables ──
const PLACE_HE = { home: "בית", work: "עבודה", health: "בריאות", family: "משפחה", paperwork: "ניירת", shopping: "קניות", money: "כסף", studies: "לימודים", bag: "תיק", living: "סלון", kitchen: "מטבח", bedroom: "חדר שינה", office: "חדר עבודה", garden: "גינה", world: "עולם" };
const EN_DEFAULT = new Set(["Home", "Work", "Health", "Family", "Paperwork", "Shopping", "Money", "Studies", "Bag", "Living room", "Kitchen", "Bedroom", "Office", "Garden", "World"]);
const pad = (n) => String(n).padStart(2, "0");
// Local device time, never UTC (see the date lesson in CLAUDE.md).
export function localStamp(iso) {
  if (!iso) return "";
  const d = new Date(iso); if (isNaN(d)) return String(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const J = (v) => (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length) ? "" : typeof v === "object" ? JSON.stringify(v) : v);

export function exportTables(snap) {
  const nodes = new Map((snap.nodes || []).map((n) => [n.id, n]));
  const place = (id) => { if (!id) return ""; const n = nodes.get(id); if (!n) return id; return n.system && PLACE_HE[id] && EN_DEFAULT.has(n.title) ? PLACE_HE[id] : n.title; };
  const items = (snap.nodes || []).filter((n) => n.type !== "place").sort((a, b) => String(a.created || "").localeCompare(String(b.created || "")));
  const places = (snap.nodes || []).filter((n) => n.type === "place");
  const st = snap.state || {};
  const titleOf = (id) => nodes.get(id)?.title || "";
  return [
    { name: "פריטים", file: "items", head: ["מזהה", "סוג", "כותרת", "מקום", "תאריך יעד", "שעה", "תזכורת", "בוצע", "מאמץ", "חזרה", "תגיות", "הערות", "קישור", "לקלוד", "שלבים", "מטרה (פרטים)", "תמונות", "נוצר", "עודכן"],
      rows: items.map((n) => [n.id, n.type, n.title, place(n.parent), n.due || "", n.time || "", n.remind || "", n.done ? "כן" : "", n.effort ?? "", J(n.repeat), (n.tags || []).join(", "), n.notes || "", n.url || "", n.forClaude ? "✦" : "", J(n.steps), J(n.goal), (n.images || []).length || "", localStamp(n.created), localStamp(n.updated)]) },
    { name: "מקומות", file: "places", head: ["מזהה", "סוג", "שם", "שם מוצג", "בתוך", "מובנה", "נוצר על ידך", "מספר פריטים"],
      rows: places.map((n) => [n.id, n.kind || "", n.title, place(n.id), place(n.parent), n.system ? "כן" : "", n.custom ? "כן" : "", items.filter((x) => x.parent === n.id).length]) },
    { name: "יומן פעולות", file: "journal", head: ["#", "זמן", "מכשיר", "מי", "פעולה", "מזהה", "כותרת נוכחית", "סוג", "שדות", "אחרי (פרטים)"],
      rows: (snap.journal || []).map((e) => [e.seq ?? "", localStamp(e.at), e.device || "", e.by || "", e.op || "", e.id || e.key || "", titleOf(e.id) || e.after?.title || "", e.type || "", (e.fields || []).join(", "), J(e.after)]) },
    { name: "קלט גולמי", file: "raw-inputs", head: ["#", "זמן", "מכשיר", "מי", "סוג קלט", "טקסט", "תוצאה"],
      rows: (snap.inputs || []).map((e) => [e.seq ?? "", localStamp(e.at), e.device || "", e.by || "", e.kind || "", e.text || "", J(e.result)]) },
    { name: "פרופיל", file: "profile", head: ["מפתח", "ערך"], rows: Object.entries(snap.profile || {}).map(([k, v]) => [k, J(v)]) },
    { name: "ניקוד", file: "score", head: ["XP", "מטבעות", "קישוטים"], rows: [[st.xp ?? 0, st.coins ?? 0, J(st.decor)]] },
    { name: "היסטוריית ניקוד", file: "score-log", head: ["זמן", "XP", "מטבעות", "סיבה"], rows: (st.log || []).map((x) => [localStamp(x.at), x.xp ?? "", x.coins ?? "", x.why || ""]) },
    { name: "נמחקו", file: "deleted", head: ["מזהה", "נמחק"], rows: (snap.deleted || []).map((d) => (Array.isArray(d) ? [d[0], localStamp(d[1])] : typeof d === "object" ? [d.id, localStamp(d.at)] : [d, ""])) },
  ];
}

const csvCell = (v) => { const s = String(v ?? ""); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCSV = (head, rows) => "﻿" + [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";

// ── a minimal Excel workbook (inline strings, bold header, frozen first row, filters, right to left) ──
const xml = (s) => String(s ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const col = (i) => { let s = ""; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
function sheetXml(head, rows) {
  const all = [head, ...rows];
  const widths = head.map((h, i) => Math.max(8, Math.min(60, 2 + Math.max(...all.slice(0, 300).map((r) => String(r[i] ?? "").length)))));
  const cell = (v, r, c, s) => (typeof v === "number" && isFinite(v) ? `<c r="${col(c)}${r}"${s}><v>${v}</v></c>` : v === "" || v === null || v === undefined ? "" : `<c r="${col(c)}${r}" t="inlineStr"${s}><is><t xml:space="preserve">${xml(String(v).slice(0, 32000))}</t></is></c>`);
  const body = all.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => cell(v, ri + 1, ci, ri === 0 ? ' s="1"' : "")).join("")}</row>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${body}</sheetData><autoFilter ref="A1:${col(head.length - 1)}${all.length}"/></worksheet>`;
}
export function makeXlsx(tables, now = new Date()) {
  const ws = tables.map((t, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(t.head, t.rows) }));
  const files = [
    { name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${tables.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>` },
    { name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${tables.map((t, i) => `<sheet name="${xml(t.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>${`<definedNames>${tables.map((t, i) => `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xml(t.name.slice(0, 31))}'!$A$1:$${col(t.head.length - 1)}$${t.rows.length + 1}</definedName>`).join("")}</definedNames>`}</workbook>` },
    { name: "xl/_rels/workbook.xml.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${tables.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${tables.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: "xl/styles.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF3B4A6B"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0" fillId="0" borderId="0"/><xf fontId="1" fillId="2" borderId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>` },
    ...ws,
  ];
  return makeZip(files, now);
}

// data:image/jpeg;base64,… → { ext, bytes }
export function dataUrlBytes(src) {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(src || ""); if (!m) return null;
  const mime = m[1] || "application/octet-stream", ext = (mime.split("/")[1] || "bin").replace("jpeg", "jpg").replace(/[^a-z0-9]/gi, "");
  if (!m[2]) return { ext, bytes: enc.encode(decodeURIComponent(m[3])) };
  const bin = atob(m[3]), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return { ext, bytes: out };
}

const safeName = (s) => String(s || "").replace(/[\\/:*?"<>|\n\r\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) || "item";

// The whole export. images: Map(ref → data URL) of the photos this device holds.
export function buildExport(snap, { images = new Map(), now = new Date(), version = "" } = {}) {
  const tables = exportTables(snap);
  const d = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const files = [];
  const pics = [];
  for (const n of snap.nodes || []) (n.images || []).forEach((ref, i) => {
    const b = dataUrlBytes(images.get(ref)); if (!b) return;
    pics.push({ name: `photos/${safeName(n.title)} (${String(n.id).slice(0, 8)})${n.images.length > 1 ? "-" + (i + 1) : ""}.${b.ext}`, data: b.bytes });
  });
  const missing = (snap.nodes || []).reduce((s, n) => s + (n.images || []).filter((r) => !images.has(r)).length, 0);
  files.push({ name: "README.txt", data: [
    `Life Archipelago – ייצוא מלא, לא מוצפן (${d}${version ? ", גרסה " + version : ""})`,
    "life-archipelago.xlsx – כל הנתונים בגיליונות: " + tables.map((t) => t.name).join(", ") + ".",
    "*.csv – אותם גיליונות כקבצי CSV (UTF-8, נפתחים באקסל בעברית).",
    "life-export-full.json – הכול כמו שהוא, לשחזור (תפריט ← ייבוא גיבוי) או לעיבוד.",
    `photos/ – ${pics.length} תמונות וסריקות ששמורות במכשיר הזה${missing ? ` (${missing} נוספות שמורות רק במכשיר אחר)` : ""}.`,
    "שימו לב: הקבצים לא מוצפנים. לשמור במקום בטוח ולא לשתף.",
    "",
  ].join("\r\n") });
  files.push({ name: "life-archipelago.xlsx", data: makeXlsx(tables, now) });
  for (const t of tables) files.push({ name: `${t.file}.csv`, data: toCSV(t.head, t.rows) });
  files.push({ name: "life-export-full.json", data: JSON.stringify(snap, null, 2) });
  files.push(...pics);
  return { name: `life-archipelago-export-${d}.zip`, bytes: makeZip(files, now), counts: Object.fromEntries(tables.map((t) => [t.file, t.rows.length])), photos: pics.length, missing };
}
