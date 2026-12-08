import { describe, it, expect } from "vitest";
import { createStore, memoryBackend } from "../app/core/store.js";
import { nowList, snooze } from "../app/core/now.js";

const day = (n) => { const d = new Date(2026, 11, 8 + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const NOW = new Date(2026, 11, 8, 18, 0);
function setup() {
  const s = createStore(memoryBackend());
  for (const n of s.all().filter((x) => !x.system)) s.remove(n.id);
  const late = s.add({ type: "task", title: "late paperwork", parent: "paperwork", due: day(-2), effort: 2 });
  const today = s.add({ type: "task", title: "today big", parent: "work", due: day(0), effort: 3 });
  const small = s.add({ type: "task", title: "today small", parent: "health", due: day(0), effort: 1 });
  const week = s.add({ type: "task", title: "in three days", parent: "home", due: day(3) });
  s.add({ type: "task", title: "next month", parent: "home", due: day(30) });
  s.add({ type: "task", title: "no date", parent: "home" });
  const done = s.add({ type: "task", title: "done one", parent: "home", due: day(0) }); s.complete(done);
  return { s, late, today, small, week };
}

describe("R105 the Now card picks one next step", () => {
  it("late comes first, then today, then this week; no date, far dates and done items are left out", () => {
    const { s } = setup();
    const L = nowList(s, NOW).map((x) => x.title);
    expect(L[0]).toBe("late paperwork");
    expect(L).toContain("in three days");
    expect(L).not.toContain("next month"); expect(L).not.toContain("no date"); expect(L).not.toContain("done one");
    expect(L.indexOf("in three days")).toBe(L.length - 1);
  });
  it("says why: how late, minutes from effort", () => {
    const { s } = setup(); const top = nowList(s, NOW)[0];
    expect(top.why.late).toBe(2); expect(top.minutes).toBe(30); expect(top.district).toBe("paperwork");
  });
  it("tired → the small one of today before the big one; the district in focus gets a lift", () => {
    const { s } = setup();
    const tired = nowList(s, NOW, { energy: "tired" }).map((x) => x.title);
    expect(tired.indexOf("today small")).toBeLessThan(tired.indexOf("today big"));
    const work = nowList(s, NOW, { focus: ["work"] }).map((x) => x.title);
    expect(work.indexOf("today big")).toBeLessThan(work.indexOf("today small"));
  });
  it("a task that serves a goal with a price moves up", () => {
    const { s, week } = setup();
    const before = nowList(s, NOW).find((x) => x.id === week).score;
    s.add({ type: "goal", title: "Passport ready", parent: null, due: day(5), goal: { links: [week], stakes: "hard" } });
    const L = nowList(s, NOW);
    const w = L.find((x) => x.id === week);
    expect(w.why.goal).toBe("Passport ready"); expect(w.why.hard).toBe(true);
    expect(w.score).toBe(before + 40);
  });
  it("Later hides one for 3 hours, then it comes back", () => {
    const { s, late } = setup();
    const later = snooze({}, late, NOW.getTime());
    expect(nowList(s, NOW, { later }).some((x) => x.id === late)).toBe(false);
    expect(nowList(s, new Date(NOW.getTime() + 3.1 * 36e5), { later }).some((x) => x.id === late)).toBe(true);
    expect(Object.keys(snooze({ old: 1 }, "x", NOW.getTime()))).toEqual(["x"]);
  });
});
