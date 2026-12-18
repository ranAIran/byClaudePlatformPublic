// Editing an item (R33): turn what the edit form holds into a safe patch for the store.
// Only the fields given are changed; XP flags, id and creation time are never touched here.
const ISO = /^\d{4}-\d{2}-\d{2}$/;
// A real calendar date, checked with plain numbers: no time zone involved (R40: converting to UTC made
// every date look invalid in Israel, UTC+2).
const realDate = (v) => { if (!ISO.test(v)) return false; const [y, m, d] = v.split("-").map(Number); return m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate(); };

// Places an item can live in: the bag, the islands and the rooms, in that order.
export function placeChoices(store) {
  const places = store.all().filter((n) => n.type === "place" && n.id !== "world");
  const rank = (n) => (n.id === "bag" ? 0 : n.kind === "island" ? 1 : 2);
  return places.sort((a, b) => rank(a) - rank(b)).map((n) => ({ id: n.id, title: n.title, kind: n.kind, parent: n.parent }));
}

// R111 · there is no kind to choose any more: an item with a date, a time, steps, a repeat or "routine" is
// something to do (a task); anything else keeps what it was. Goals and places are not items and never change.
export function kindFor(n, form) {
  if (!n || n.type === "goal" || n.type === "place") return n?.type;
  if (n.type === "task") return "task";
  const steps = (form.steps || []).some((st) => String(st.title || "").trim());
  return form.due || form.time || steps || form.repeat || form.routine ? "task" : n.type;
}

export function applyEdit(store, id, form) {
  const n = store.get(id); if (!n) return { ok: false, field: "id", error: "That item no longer exists." };
  const patch = {};
  if ("title" in form) { const t = String(form.title ?? "").trim(); if (!t) return { ok: false, field: "title", error: "Give it a name." }; patch.title = t; }
  if ("due" in form) { const d = form.due || null; if (d && !realDate(d)) return { ok: false, field: "due", error: "That date doesn't exist." }; patch.due = d; }
  if ("time" in form) { const v = form.time || null; if (v && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) return { ok: false, field: "time", error: "That time doesn't exist." }; patch.time = v; } // R59
  if ("remind" in form) { if (!["none", "notify", "alarm"].includes(form.remind)) return { ok: false, field: "remind", error: "Choose how to be reminded." }; patch.remind = form.remind; }
  if ("notes" in form) patch.notes = String(form.notes ?? "");
  if ("forClaude" in form) patch.forClaude = !!form.forClaude; // R93
  if ("urgent" in form) patch.urgent = !!form.urgent; // R47
  if ("important" in form) patch.important = !!form.important;
  if ("routine" in form) { patch.routine = !!form.routine; if (form.routine && !("type" in form)) patch.type = "task"; } // שוטף
  if ("url" in form) patch.url = String(form.url ?? "").trim() || null;
  if ("effort" in form) patch.effort = Math.min(5, Math.max(1, Math.round(+form.effort || 1)));
  if ("type" in form) patch.type = form.type;
  if ("repeat" in form) patch.repeat = form.repeat || null;
  if ("parent" in form) {
    const p = store.get(form.parent);
    if (!p || p.type !== "place" || p.id === "world" || p.id === id) return { ok: false, field: "parent", error: "Choose a place." };
    patch.parent = p.id; patch.suggest = [];
  }
  if ("steps" in form) {
    const old = n.steps || [];
    const steps = (form.steps || []).map((st) => ({ title: String(st.title || "").trim(), done: typeof st.done === "boolean" ? st.done : st.from != null && !!old[st.from]?.done })) /* 0.20.0: a tick in the editor counts */.filter((st) => st.title);
    patch.steps = steps.length ? steps : null;
  }
  store.update(id, patch);
  return { ok: true };
}

// R67 · when an item was written down (and last changed), shown quietly at the bottom of the editor.
export function stampLine(n, lang = "en") {
  const loc = lang === "he" ? "he-IL" : "en-GB", pad = (x) => String(x).padStart(2, "0");
  const fmt = (iso) => { const d = new Date(iso); if (isNaN(d)) return null; return `${d.toLocaleDateString(loc, { weekday: "short", day: "numeric", month: "numeric", year: "numeric" })} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const created = n?.created ? fmt(n.created) : null, updated = n?.updated ? fmt(n.updated) : null;
  const changed = updated && created && Math.abs(Date.parse(n.updated) - Date.parse(n.created)) > 60e3;
  return { created, updated: changed ? updated : null };
}

// R97 · a short "written" stamp for item rows, by the local calendar (never via UTC).
export function writtenShort(iso, now = new Date(), lang = "en") {
  const d = iso ? new Date(iso) : null; if (!d || isNaN(d)) return "";
  const pad = (x) => String(x).padStart(2, "0"), clock = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const day = (x) => Math.round(new Date(x.getFullYear(), x.getMonth(), x.getDate()) / 864e5);
  const ago = day(now) - day(d), he = lang === "he";
  if (ago === 0) return `${he ? "היום" : "today"} ${clock}`;
  if (ago === 1) return `${he ? "אתמול" : "yesterday"} ${clock}`;
  if (ago > 1 && ago < 7) return `${d.toLocaleDateString(he ? "he-IL" : "en-GB", { weekday: "short" })} ${clock}`;
  return `${d.getDate()}.${d.getMonth() + 1}${d.getFullYear() !== now.getFullYear() ? "." + String(d.getFullYear()).slice(2) : ""} ${clock}`;
}
