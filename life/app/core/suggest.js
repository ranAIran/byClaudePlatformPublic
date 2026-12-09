// R93 stage 2 · Claude suggests, the owner decides. A suggestion is a small instruction, stored encrypted on the
// server (table `suggestions`); the app shows it and applies it only when the owner taps Accept. Deleting needs a
// second, explicit confirmation. Everything applied is logged as by "claude". Pure, no DOM.
import { applyEdit } from "./edit.js";

const EDITABLE = ["title", "type", "due", "time", "remind", "notes", "url", "effort", "repeat", "parent", "forClaude", "urgent", "important", "routine"];
export function checkSuggestion(sg) {
  if (!sg || typeof sg !== "object") return { ok: false, error: "empty" };
  if (sg.op === "update") return sg.id && sg.fields && Object.keys(sg.fields).length && Object.keys(sg.fields).every((k) => EDITABLE.includes(k)) ? { ok: true } : { ok: false, error: "fields" };
  if (sg.op === "note") return sg.id && String(sg.text || "").trim() ? { ok: true } : { ok: false, error: "text" };
  if (sg.op === "add") return sg.node && String(sg.node.title || "").trim() ? { ok: true } : { ok: false, error: "title" };
  if (sg.op === "delete") return sg.id ? { ok: true } : { ok: false, error: "id" };
  return { ok: false, error: "op" };
}
export function applySuggestion(store, sg, { confirmed = false } = {}) {
  const c = checkSuggestion(sg); if (!c.ok) return c;
  if (sg.op !== "add" && !store.get(sg.id)) return { ok: false, error: "gone" };
  if (sg.op === "delete" && !confirmed) return { ok: false, error: "confirm" };
  store.as("claude");
  try {
    if (sg.op === "update") return applyEdit(store, sg.id, sg.fields);
    if (sg.op === "note") { const n = store.get(sg.id); return applyEdit(store, sg.id, { notes: (n.notes ? n.notes.trimEnd() + "\n" : "") + String(sg.text).trim() }); }
    if (sg.op === "add") { const id = store.add({ type: "task", parent: "bag", ...sg.node, title: String(sg.node.title).trim() }); return { ok: true, id }; }
    if (sg.op === "delete") { store.remove(sg.id); return { ok: true }; }
  } finally { store.as("me"); }
}
export function describeSuggestion(store, sg) {
  const name = (id) => store.get(id)?.title || "?";
  if (sg.op === "update") return `${name(sg.id)}: ${Object.entries(sg.fields).map(([k, v]) => `${k} → ${v === null ? "—" : typeof v === "object" ? JSON.stringify(v) : v}`).join(", ")}`;
  if (sg.op === "note") return `${name(sg.id)}: + ${sg.text}`;
  if (sg.op === "add") return `+ ${sg.node.title}${sg.node.due ? " · " + sg.node.due : ""}`;
  if (sg.op === "delete") return `✕ ${name(sg.id)}`;
  return "?";
}
