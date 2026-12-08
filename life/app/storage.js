// Where the life graph is saved (R19): IndexedDB, which holds far more than localStorage and is
// written in the background. On first start the old localStorage data (version 1) is moved over;
// the old copy is left in place as a fallback. Without IndexedDB, localStorage is used as before.

const OLD_KEY = "life-archipelago-v1";
const req = (r) => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });

export async function openSavedBackend({ idb = globalThis.indexedDB, ls = globalThis.localStorage, name = "life-archipelago-data" } = {}) {
  // R66 · every save leaves a small mark (time and size) in localStorage. If the next start loads data
  // older than the mark, a save was lost; if a save fails, the app is told at once. Both are shown.
  const MARK = "life-saved-mark", status = { kind: "indexeddb", ok: true, at: null, bytes: 0, error: null, stale: false, why: null, unfinished: null, lost: [] };
  // 0.17.1 · a save that was asked for but never finished (the app was frozen or closed first) left no
  // trace before. Now a "pending" mark is set when a change is made and cleared once it is written;
  // a start that finds it knows a change was lost, and keeps the last few times in "life-save-lost".
  const PENDING = "life-save-pending", LOST = "life-save-lost";
  const setPending = () => { try { if (!ls?.getItem(PENDING)) ls?.setItem(PENDING, new Date().toISOString()); } catch (e) { /* ignore */ } };
  const clearPending = () => { try { ls?.removeItem(PENDING); } catch (e) { /* ignore */ } };
  try {
    const p = ls?.getItem(PENDING), m = JSON.parse(ls?.getItem(MARK) || "null");
    status.lost = JSON.parse(ls?.getItem(LOST) || "[]");
    if (p && (!m?.at || p > m.at)) { status.unfinished = p; status.lost = [...status.lost, p].slice(-5); ls?.setItem(LOST, JSON.stringify(status.lost)); }
    ls?.removeItem(PENDING);
  } catch (e) { /* ignore */ }
  const listeners = new Set(), tell = () => listeners.forEach((f) => { try { f({ ...status }); } catch (e) { /* ignore */ } });
  const mark = (at, bytes) => { try { ls?.setItem(MARK, JSON.stringify({ at, bytes })); } catch (e) { /* ignore */ } };
  const readMark = () => { try { return JSON.parse(ls?.getItem(MARK) || "null"); } catch (e) { return null; } };
  const checkStale = (d) => { status.at = d?.savedAt || null; const m = readMark(); if (m?.at && (!d?.savedAt || d.savedAt < m.at)) { status.stale = true; status.why = `loaded ${d?.savedAt || "an unmarked copy"}, last save ${m.at}`; } };
  const fallback = (why) => {
    status.kind = "localStorage"; status.why = why || null;
    let d0 = null; try { d0 = JSON.parse(ls?.getItem(OLD_KEY) || "null"); } catch (e) { d0 = null; }
    checkStale(d0);
    return { kind: "localStorage", migrated: false, flush: async () => {}, status: () => ({ ...status }), onStatus: (f) => listeners.add(f), load: () => d0,
      save: (d) => { const at = new Date().toISOString(), text = JSON.stringify({ ...d, savedAt: at });
        try { ls.setItem(OLD_KEY, text); clearPending(); status.ok = true; status.at = at; status.bytes = text.length; status.error = null; mark(at, text.length); } catch (e) { status.ok = false; status.error = String(e?.name || e); console.warn("save failed", e); }
        tell(); } };
  };
  if (!idb) return fallback("no IndexedDB");
  let db;
  try {
    const open = idb.open(name, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("graph");
    db = await req(open);
  } catch (e) { return fallback("IndexedDB would not open: " + (e?.name || e)); }
  const get = async () => req(db.transaction("graph").objectStore("graph").get("main"));
  // "strict": the browser writes it to disk before saying it is done (the default may only hand it to the OS).
  const put = (data) => new Promise((ok, fail) => { let tx; try { tx = db.transaction("graph", "readwrite", { durability: "strict" }); } catch (e) { tx = db.transaction("graph", "readwrite"); } tx.objectStore("graph").put(data, "main"); tx.oncomplete = ok; tx.onerror = () => fail(tx.error); });
  let data = null, migrated = false;
  try { data = (await get()) || null; } catch (e) { return fallback("IndexedDB would not read: " + (e?.name || e)); }
  if (!data) {
    try { data = JSON.parse(ls?.getItem(OLD_KEY) || "null"); } catch (e) { data = null; }
    if (data) { migrated = true; await put(data); }
  }
  if (!migrated) checkStale(data);
  // Write behind: the store calls save() on every change; the last version is written a moment later.
  let pending = null, timer = 0, writing = Promise.resolve();
  const flush = () => {
    clearTimeout(timer); if (!pending) return writing;
    const d = pending; pending = null; d.savedAt = new Date().toISOString();
    writing = writing.then(() => put(d)).then(() => { if (!pending) clearPending(); status.ok = true; status.at = d.savedAt; status.error = null; status.bytes = JSON.stringify(d).length; mark(d.savedAt, status.bytes); tell(); })
      .catch((e) => { status.ok = false; status.error = String(e?.name || e) + (e?.message ? ": " + e.message : ""); console.warn("save failed", e); tell(); });
    return writing;
  };
  if (typeof addEventListener === "function") { addEventListener("pagehide", flush); addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); }); }
  return {
    kind: "indexeddb", migrated, flush, status: () => ({ ...status }), onStatus: (f) => listeners.add(f),
    load: () => (data ? JSON.parse(JSON.stringify(data)) : null),
    save: (d) => { pending = JSON.parse(JSON.stringify(d)); setPending(); clearTimeout(timer); timer = setTimeout(flush, 250); },
  };
}

// R53 · where this device keeps its keys: its own private key (which can never be exported), the
// data key and the sync sign-in. A separate IndexedDB database, so a backup file never contains them.
export async function openKeyStore({ idb = globalThis.indexedDB, name = "life-archipelago-keys" } = {}) {
  const mem = new Map(), memory = { kind: "memory", get: async (k) => mem.get(k) ?? null, set: async (k, v) => { mem.set(k, v); } };
  if (!idb) return memory;
  try {
    const open = idb.open(name, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("keys");
    const db = await req(open);
    return {
      kind: "indexeddb",
      get: async (k) => (await req(db.transaction("keys").objectStore("keys").get(k))) ?? null,
      set: (k, v) => new Promise((ok, fail) => { const tx = db.transaction("keys", "readwrite"); tx.objectStore("keys").put(v, k); tx.oncomplete = ok; tx.onerror = () => fail(tx.error); }),
    };
  } catch (e) { return memory; }
}
