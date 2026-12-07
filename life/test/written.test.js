import { describe, it, expect } from "vitest";
import { writtenShort } from "../app/core/edit.js";

// R97 · every item row shows when it was written down, short and in local time.
describe("R97 written stamp on rows", () => {
  const now = new Date(2026, 11, 7, 10, 0); // Mon 7 Dec 2026, local
  const at = (y, m, d, h, mi) => new Date(y, m, d, h, mi).toISOString();
  it("today and yesterday use words, with the clock", () => {
    expect(writtenShort(at(2026, 11, 7, 8, 5), now, "he")).toBe("היום 08:05");
    expect(writtenShort(at(2026, 11, 6, 23, 59), now, "he")).toBe("אתמול 23:59");
    expect(writtenShort(at(2026, 11, 7, 8, 5), now, "en")).toBe("today 08:05");
    expect(writtenShort(at(2026, 11, 6, 21, 40), now, "en")).toBe("yesterday 21:40");
  });
  it("this week uses the weekday, older the date, another year adds the year", () => {
    expect(writtenShort(at(2026, 11, 3, 18, 5), now, "he")).toMatch(/^יום ה.? 18:05$/);
    expect(writtenShort(at(2026, 11, 3, 18, 5), now, "en")).toBe("Thu 18:05");
    expect(writtenShort(at(2026, 10, 28, 14, 30), now, "he")).toBe("28.11 14:30");
    expect(writtenShort(at(2025, 10, 28, 14, 30), now, "en")).toBe("28.11.25 14:30");
  });
  it("local midnight decides the day, not UTC (Israel)", () => {
    expect(writtenShort(at(2026, 11, 7, 0, 30), now, "en")).toBe("today 00:30");
  });
  it("no or bad date gives nothing", () => {
    expect(writtenShort(undefined, now)).toBe("");
    expect(writtenShort("nonsense", now)).toBe("");
  });
});
