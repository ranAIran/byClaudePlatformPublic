// R47 (first part, 0.20.0) · one-tap importance: ⚡ urgent and ★ important, from the capture screen, the editor or the text.
import { describe, it, expect } from "vitest";
import { prioOf } from "../app/core/priority.js";
import { createStore, memoryBackend } from "../app/core/store.js";
import { applyEdit } from "../app/core/edit.js";
import { nowList } from "../app/core/now.js";

describe("R47 marks in the text", () => {
  it("reads ⚡ / !! as urgent and ★ as important, at the start or the end, and removes them", () => {
    expect(prioOf("⚡ לשלם ארנונה")).toEqual({ text: "לשלם ארנונה", urgent: true, important: false });
    expect(prioOf("call the bank !!")).toEqual({ text: "call the bank", urgent: true, important: false });
    expect(prioOf("★ ⚡ אבחון לחטיבה")).toEqual({ text: "אבחון לחטיבה", urgent: true, important: true });
    expect(prioOf("wow! great")).toEqual({ text: "wow! great", urgent: false, important: false });
  });
});

describe("R47 in the store", () => {
  const fresh = () => createStore(memoryBackend());
  it("a capture with a mark becomes a task that carries it", () => {
    const s = fresh(); const id = s.capture("⚡ לבדוק את הבנק");
    expect(s.get(id)).toMatchObject({ type: "task", title: "לבדוק את הבנק", urgent: true });
    const j = s.get(s.capture("★ ספר משתמש משלי")); expect(j).toMatchObject({ type: "task", important: true });
    expect(s.get(s.capture("סתם פתק")).urgent).toBeFalsy();
  });
  it("the editor can set and clear both", () => {
    const s = fresh(); const id = s.capture("לקנות אוכל לטאקי");
    applyEdit(s, id, { urgent: true, important: true }); expect(s.get(id)).toMatchObject({ urgent: true, important: true });
    applyEdit(s, id, { urgent: false }); expect(s.get(id).urgent).toBeFalsy();
  });
  it("Now puts an urgent task first, and shows undated urgent or important tasks too", () => {
    const s = fresh(), now = new Date(2026, 11, 9, 10);
    const a = s.add({ type: "task", title: "today plain", parent: "home", due: "2026-12-09" });
    const b = s.add({ type: "task", title: "today urgent", parent: "home", due: "2026-12-09", urgent: true });
    const c = s.add({ type: "task", title: "no date important", parent: "home", important: true });
    s.add({ type: "task", title: "no date plain", parent: "home" });
    const L = nowList(s, now);
    expect(L[0].id).toBe(b); expect(L.map((x) => x.id)).toContain(c); expect(L.map((x) => x.title)).not.toContain("no date plain");
    expect(L.find((x) => x.id === b).why.urgent).toBe(true); expect(L.find((x) => x.id === a)).toBeTruthy();
    const d = s.add({ type: "task", title: "no date urgent", parent: "home", urgent: true });
    const L2 = nowList(s, now).map((x) => x.id); expect(L2.indexOf(d)).toBeLessThan(L2.indexOf(a)); // urgent without a date comes before a plain task due today
  });
});
