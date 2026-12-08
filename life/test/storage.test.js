// R66 · saving on the device never fails quietly.
import { describe, it, expect } from "vitest";
import { openSavedBackend } from "../app/storage.js";
const fakeLS = (limit = Infinity) => { const m = new Map(); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { if (String(v).length > limit) { const e = new Error("full"); e.name = "QuotaExceededError"; throw e; } m.set(k, String(v)); }, removeItem: (k) => m.delete(k) }; };
const wait = () => new Promise((r) => setTimeout(r, 0));

describe("R66 saving on this device", () => {
  it("a save is marked; the next start loads it and is not stale", async () => {
    const ls = fakeLS(); const a = await openSavedBackend({ idb: null, ls });
    a.save({ version: 3, nodes: [{ id: "x" }] }); expect(a.status()).toMatchObject({ ok: true, kind: "localStorage" });
    const b = await openSavedBackend({ idb: null, ls });
    expect(b.load().nodes[0].id).toBe("x"); expect(b.status().stale).toBe(false);
  });
  it("a start that loads an older copy than the last save says so", async () => {
    const ls = fakeLS(); const a = await openSavedBackend({ idb: null, ls });
    a.save({ version: 3, nodes: [{ id: "old" }] }); const oldText = ls.m.get("life-archipelago-v1");
    await new Promise((r) => setTimeout(r, 5));
    a.save({ version: 3, nodes: [{ id: "new" }] });
    ls.m.set("life-archipelago-v1", oldText); // the newer save was lost
    const b = await openSavedBackend({ idb: null, ls });
    expect(b.status().stale).toBe(true);
  });
  it("a failed save is reported to the app at once, with the reason", async () => {
    const ls = fakeLS(200); const a = await openSavedBackend({ idb: null, ls }); const seen = [];
    a.onStatus((s) => seen.push(s)); a.save({ version: 3, nodes: [{ id: "x", title: "y".repeat(500) }] }); await wait();
    expect(a.status()).toMatchObject({ ok: false, error: "QuotaExceededError" }); expect(seen[0].ok).toBe(false);
  });
});

import { IDBFactory } from "fake-indexeddb";
describe("R66 a save that never finished is noticed (0.17.1)", () => {
  it("a change that was written clears its pending mark", async () => {
    const idb = new IDBFactory(), ls = fakeLS();
    const a = await openSavedBackend({ idb, ls }); a.save({ version: 3, nodes: [{ id: "x" }] });
    expect(ls.m.has("life-save-pending")).toBe(true);
    await a.flush(); expect(ls.m.has("life-save-pending")).toBe(false);
    const b = await openSavedBackend({ idb, ls }); expect(b.status().unfinished).toBe(null); expect(b.load().nodes[0].id).toBe("x");
  });
  it("a change the app was closed before writing shows at the next start, and is remembered", async () => {
    const idb = new IDBFactory(), ls = fakeLS();
    const a = await openSavedBackend({ idb, ls }); a.save({ version: 3, nodes: [{ id: "x" }] }); await a.flush();
    await new Promise((r) => setTimeout(r, 5));
    a.save({ version: 3, nodes: [] }); // deleted… and the app is frozen before the 250 ms write
    const b = await openSavedBackend({ idb, ls });
    expect(b.status().unfinished).toBeTruthy(); expect(b.status().lost).toHaveLength(1);
    expect(ls.m.has("life-save-pending")).toBe(false);
    const c = await openSavedBackend({ idb, ls }); expect(c.status().unfinished).toBe(null); expect(c.status().lost).toHaveLength(1);
  });
  it("flush writes at once (the phone calls it when the app goes to the background)", async () => {
    const idb = new IDBFactory(), ls = fakeLS();
    const a = await openSavedBackend({ idb, ls }); a.save({ version: 3, nodes: [{ id: "now" }] }); await a.flush();
    const b = await openSavedBackend({ idb, ls }); expect(b.load().nodes[0].id).toBe("now");
  });
});
