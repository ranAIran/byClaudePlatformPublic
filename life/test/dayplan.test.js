import { describe, it, expect } from "vitest";
import { DEFAULT_PLAN, validPlan, validToday, planFor, focusNow, suggestHere, byEnergy, morningDue } from "../app/core/dayplan.js";
import { createStore, memoryBackend } from "../app/core/store.js";
import { todayList } from "../app/core/today.js";

const at = (y, m, d, h, mi = 0) => new Date(y, m - 1, d, h, mi); // local time
const fri = (h, mi = 0) => at(2026, 12, 11, h, mi), sun = (h, mi = 0) => at(2026, 12, 6, h, mi);

describe("R94 where I am and today's focus", () => {
  it("the default week is valid: weekdays work (not a focus) then evening; Friday errands then rest", () => {
    expect(validPlan(DEFAULT_PLAN)).toBe(true);
    expect(focusNow(DEFAULT_PLAN, null, fri(9, 40)).districts).toEqual(["paperwork", "money", "shopping"]);
    expect(focusNow(DEFAULT_PLAN, null, fri(15, 20)).districts).toEqual(["health", "family", "home"]);
    const w = focusNow(DEFAULT_PLAN, null, sun(10));
    expect(w.block.key).toBe("work"); expect(w.districts).toEqual([]); // work is "dull": the city does not focus on it
    expect(focusNow(DEFAULT_PLAN, null, sun(18)).districts).toEqual(["family", "health", "studies"]);
  });
  it("between blocks and at night there is no focus; the now marker runs from the first block to the last", () => {
    expect(focusNow(DEFAULT_PLAN, null, fri(23)).block).toBe(null);
    expect(focusNow(DEFAULT_PLAN, null, fri(6)).districts).toEqual([]);
    expect(focusNow(DEFAULT_PLAN, null, fri(8)).at).toBe(0);
    expect(focusNow(DEFAULT_PLAN, null, fri(15)).at).toBeCloseTo(0.5, 2);
  });
  it("an override for today wins (change for today, day off) and is ignored on other days", () => {
    const today = { date: "2026-12-11", blocks: [{ from: "10:00", to: "12:00", label: "Dentist", districts: ["health"] }] };
    expect(validToday(today)).toBe(true);
    expect(focusNow(DEFAULT_PLAN, today, fri(11)).districts).toEqual(["health"]);
    expect(focusNow(DEFAULT_PLAN, today, fri(9)).block).toBe(null);
    expect(planFor(DEFAULT_PLAN, today, at(2026, 12, 12, 10))[0].key).toBe("family");
    const off = { date: "2026-12-11", off: true };
    const f = focusNow(DEFAULT_PLAN, off, fri(9)); expect(f.off).toBe(true); expect(f.districts).toEqual([]);
  });
  it("refuses overlapping or broken blocks", () => {
    const bad = { days: { 1: [{ from: "08:00", to: "12:00", districts: ["work"] }, { from: "11:00", to: "13:00", districts: [] }] } };
    expect(validPlan(bad)).toBe(false);
    expect(validPlan({ days: { 2: [{ from: "13:00", to: "09:00", districts: [] }] } })).toBe(false);
    expect(validToday({ date: "11/12", off: true })).toBe(false);
  });
  it("guesses place and energy from the profile and the clock; the owner's choice wins for 4 hours", () => {
    const profile = { workWeek: { days: [0, 1, 2, 3, 4], from: "09:00", to: "17:00" }, lowTimes: [{ days: [0], from: "14:00", to: "16:00" }], focusTimes: [] };
    expect(suggestHere(profile, sun(10))).toEqual({ place: "work", energy: "alert", guessed: true });
    expect(suggestHere(profile, sun(15))).toMatchObject({ place: "work", energy: "tired" });
    expect(suggestHere(profile, fri(21))).toMatchObject({ place: "home", energy: "tired" });
    const saved = { place: "road", energy: "ok", at: fri(19).toISOString() };
    expect(suggestHere(profile, fri(21), saved)).toEqual({ place: "road", energy: "ok", guessed: false });
    expect(suggestHere(profile, fri(23, 30), saved).guessed).toBe(true);
  });
  it("tired → small tasks first, alert → big first; the due date still comes first", () => {
    const L = [{ title: "a", due: "2026-12-11", effort: 3 }, { title: "b", due: "2026-12-11", effort: 1 }, { title: "c", due: "2026-12-10", effort: 3 }];
    expect(byEnergy(L, "tired").map((x) => x.title)).toEqual(["c", "b", "a"]);
    expect(byEnergy(L, "alert").map((x) => x.title)).toEqual(["c", "a", "b"]);
    expect(byEnergy(L, "ok")).toBe(L);
    const s = createStore(memoryBackend()); const day = "2026-12-11";
    s.add({ type: "task", title: "Big one", parent: "paperwork", due: day, effort: 3 }); s.add({ type: "task", title: "Small one", parent: "paperwork", due: day, effort: 1 });
    expect(todayList(s, fri(10), { energy: "tired" }).today.map((x) => x.title).slice(0, 2)).toEqual(["Small one", "Big one"]);
    expect(todayList(s, fri(10)).today.map((x) => x.title).slice(0, 2)).toEqual(["Big one", "Small one"]);
  });
  it("the plan lives in the profile (synced, with history); the morning card shows once a day from 05:00", () => {
    const s = createStore(memoryBackend());
    expect(s.profile().dayPlan).toEqual(DEFAULT_PLAN); expect(s.profile().dayToday).toBe(null);
    const p = JSON.parse(JSON.stringify(DEFAULT_PLAN)); p.days[5][0].to = "12:00"; p.days[5][1].from = "12:00";
    expect(s.setProfile("dayPlan", p).ok).toBe(true); expect(s.profileEntry("dayPlan").source).toBe("me");
    expect(s.setProfile("dayToday", { date: "2026-12-11", off: true }).ok).toBe(true);
    expect(s.setProfile("dayPlan", { days: { 1: [{ from: "x", to: "y", districts: [] }] } }).ok).toBe(false);
    expect(morningDue(null, fri(4))).toBe(false); expect(morningDue(null, fri(7))).toBe(true); expect(morningDue("2026-12-11", fri(7))).toBe(false);
  });
});
