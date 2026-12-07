import { describe, it, expect } from "vitest";
import { confidentPlace, placeScores } from "../app/core/places.js";
import { bagGroups, sortBag } from "../app/core/triage.js";
import { createStore, memoryBackend } from "../app/core/store.js";

const node = (title, created, extra = {}) => ({ id: title, title, created, notes: "", done: false, ...extra });

describe("R98 working through the bag", () => {
  it("files at once only when the words clearly point to one place", () => {
    expect(confidentPlace("לחדש דרכון")).toBe("paperwork");
    expect(confidentPlace("לשלם ארנונה")).toBe(null); // money and paperwork tie: ask, don't guess
    expect(confidentPlace("renew passport")).toBe("paperwork");
    expect(confidentPlace("בדוק וזכור לפתח אתר LOVABLE")).toBe(null);
    expect(Object.keys(placeScores("hello there"))).toEqual([]);
  });
  it("groups open items by place, biggest first, unsure last; done items are left out", () => {
    const g = bagGroups([
      node("pay the electricity bill", "2026-12-01T10:00:00Z"), node("renew passport", "2026-12-03T10:00:00Z"),
      node("something vague", "2026-12-02T10:00:00Z"), node("tax form", "2026-12-04T10:00:00Z", { done: true }),
    ]);
    expect(g.map((x) => x.place)).toEqual(["paperwork", "unsure"]);
    expect(g[0].items.map((n) => n.id)).toEqual(["renew passport", "pay the electricity bill"]);
  });
  it("sorts newest, oldest, or dated first", () => {
    const L = [node("a", "2026-12-01T10:00:00Z"), node("b", "2026-12-03T10:00:00Z", { due: "2026-12-09" }), node("c", "2026-12-02T10:00:00Z", { due: "2026-12-05" })];
    expect(sortBag(L, "new").map((n) => n.id)).toEqual(["b", "c", "a"]);
    expect(sortBag(L, "old").map((n) => n.id)).toEqual(["a", "c", "b"]);
    expect(sortBag(L, "due").map((n) => n.id)).toEqual(["c", "b", "a"]);
  });
  it("a done item no longer counts as waiting in the bag", () => {
    const s = createStore(memoryBackend()); const id = s.capture("something to do");
    const before = s.unplaced().length; s.update(id, { type: "task" }); s.complete(id);
    expect(s.unplaced().length).toBe(before - 1);
  });
});

describe("R99 bring back a mistaken done", () => {
  it("lists every done item of any kind, newest first, for 30 days", async () => {
    const { recentlyDone } = await import("../app/core/triage.js");
    const now = new Date("2026-12-08T12:00:00Z");
    const L = [
      { id: "photo", type: "photo", done: true, updated: "2026-12-08T10:00:00Z" },
      { id: "task", type: "task", done: true, updated: "2026-12-07T10:00:00Z" },
      { id: "old", type: "task", done: true, updated: "2026-10-01T10:00:00Z" },
      { id: "open", type: "task", done: false, updated: "2026-12-08T11:00:00Z" },
      { id: "home", type: "place", done: true, updated: "2026-12-08T11:00:00Z" },
    ];
    expect(recentlyDone(L, now).map((n) => n.id)).toEqual(["photo", "task"]);
  });
  it("reopen works for an item that is not a task", () => {
    const s = createStore(memoryBackend()); const id = s.add({ type: "photo", title: "receipt", parent: "bag" });
    s.update(id, { done: true }); expect(s.unplaced().some((n) => n.id === id)).toBe(false);
    s.reopen(id); expect(s.get(id).done).toBe(false); expect(s.unplaced().some((n) => n.id === id)).toBe(true);
  });
});
