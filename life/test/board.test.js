import { describe, it, expect } from "vitest";
import { createStore, memoryBackend } from "../app/core/store.js";
import { boardColumns, marksOf, dropPatch, similarTo, signMarks, cardOf } from "../app/core/board.js";
import { phonesIn, mailsIn, intentOf, actionsOf, stepFor } from "../app/core/contact.js";

const day = (n) => { const d = new Date(2026, 11, 13 + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const NOW = new Date(2026, 11, 13, 10, 0);
function setup() {
  const s = createStore(memoryBackend(), { now: () => NOW });
  for (const n of s.all().filter((x) => !x.system)) s.remove(n.id);
  const ids = {
    late: s.add({ type: "task", title: "לשלוח אישור נוכחות", parent: "work", due: day(-2) }),
    today: s.add({ type: "task", title: "להתקשר לחברת האשראי 03-6178888", parent: "money", due: day(0), time: "16:00", effort: 2, steps: [{ title: "a", done: true }, { title: "b" }, { title: "c" }] }),
    tom: s.add({ type: "task", title: "שובר סופרפארם", parent: "shopping", due: day(1) }),
    week: s.add({ type: "task", title: "לבדוק מצב בנק", parent: "paperwork", due: day(4), urgent: true }),
    later: s.add({ type: "task", title: "לחדש דרכון", parent: "paperwork", due: day(30) }),
    bag: s.add({ type: "note", title: "לקרוא https://example.com/guide", parent: "bag", forClaude: true }),
    kit: s.add({ type: "task", title: "לסדר את המטבח", parent: "kitchen" }),
    rep: s.add({ type: "task", title: "אימון", parent: "health", routine: true }),
    done: s.add({ type: "task", title: "done", parent: "home", due: day(0) }),
  };
  s.complete(ids.done);
  return { s, ids };
}

describe("R110 actions from the item's own text, no AI", () => {
  it("phone numbers: Israeli mobile, landline, +972, *service; not dates or short numbers", () => {
    expect(phonesIn("להתקשר 050-1234567").map((p) => p.dial)).toEqual(["0501234567"]);
    expect(phonesIn("משרד 03-6178888 או +972 50 765 4321").map((p) => p.dial)).toEqual(["036178888", "+972507654321"]);
    expect(phonesIn("שירות לקוחות *2700").map((p) => p.dial)).toEqual(["*2700"]);
    expect(phonesIn("פגישה ב-13.12.2026 בשעה 17:30, 500 ₪")).toEqual([]);
    expect(phonesIn("050-1234567")[0].href).toBe("tel:0501234567");
  });
  it("e-mail addresses become mailto, and are not read as phones", () => {
    expect(mailsIn("לשלוח ל-Office@Example.co.il מחר")).toEqual([{ addr: "office@example.co.il", href: "mailto:Office@Example.co.il" }]);
  });
  it("'להתקשר ל…' / 'call …' is a call, 'לבקר ב…' / 'visit …' is a visit, with the who", () => {
    expect(intentOf("להתקשר לאינסטלטור מחר בבוקר")).toEqual({ kind: "call", who: "אינסטלטור" });
    expect(intentOf("להתקשר לחברת האשראי על שובר")).toEqual({ kind: "call", who: "חברת האשראי" });
    expect(intentOf("call the bank tomorrow")).toEqual({ kind: "call", who: "the bank" });
    expect(intentOf("לבקר בעירייה")).toEqual({ kind: "visit", who: "עירייה" });
    expect(intentOf("לקנות חלב")).toBe(null);
  });
  it("a call with a number gives one 📞 button with the number; without a number, a 'call' step action", () => {
    expect(actionsOf("להתקשר לאינסטלטור 050-1234567").map((a) => a.kind)).toEqual(["tel"]);
    expect(actionsOf("להתקשר לאינסטלטור").map((a) => a.kind)).toEqual(["call"]);
    const v = actionsOf("visit grandma"); expect(v[0].kind).toBe("visit"); expect(v[0].href).toContain("maps");
    expect(stepFor("להתקשר לאינסטלטור מחר")).toEqual({ title: "להתקשר לאינסטלטור", done: false });
    expect(stepFor("call the bank", "en").title).toBe("Call the bank");
  });
});

describe("R107 the board by time and by category", () => {
  it("by time: late / today / tomorrow / week / later / no date; done items are left out", () => {
    const { s, ids } = setup();
    const cols = boardColumns(s, { mode: "time", now: NOW });
    const col = (id) => cols.find((c) => c.id === id).cards.map((c) => c.id);
    expect(cols.map((c) => c.id)).toEqual(["late", "today", "tomorrow", "week", "later", "none"]);
    expect(col("late")).toEqual([ids.late]); expect(col("today")).toEqual([ids.today]); expect(col("tomorrow")).toEqual([ids.tom]);
    expect(col("week")).toEqual([ids.week]); expect(col("later")).toEqual([ids.later]);
    expect(col("none")).toEqual(expect.arrayContaining([ids.bag, ids.kit, ids.rep]));
    expect(cols.flatMap((c) => c.cards).some((c) => c.id === ids.done)).toBe(false);
  });
  it("'later' only shows when something is dated past the week", () => {
    const { s, ids } = setup(); s.remove(ids.later);
    expect(boardColumns(s, { mode: "time", now: NOW }).map((c) => c.id)).not.toContain("later");
  });
  it("by category: the bag first, a room's item sits in its district, late count per column", () => {
    const { s, ids } = setup();
    const cols = boardColumns(s, { mode: "cat", now: NOW, cats: ["home", "work", "money"] });
    expect(cols[0].id).toBe("bag");
    expect(cols.find((c) => c.id === "home").cards.map((c) => c.id)).toEqual([ids.kit]);
    expect(cols.find((c) => c.id === "work").late).toBe(1);
  });
  it("filters: ⚡ urgent, 💰 money, 📞 call, ✦ Claude", () => {
    const { s, ids } = setup();
    const f = (filter) => boardColumns(s, { mode: "time", filter, now: NOW }).flatMap((c) => c.cards).map((c) => c.id);
    expect(f("urgent")).toEqual([ids.week]);
    expect(f("money")).toContain(ids.today);
    expect(f("call")).toEqual([ids.today]);
    expect(f("claude")).toEqual([ids.bag]);
  });
  it("marks: 🔥 late n, ⏰ today, ⏳ deadline (a set time), expires in n (voucher), 💰, 📞 number, 🔗, ✦, 🔁, steps ring, size from effort", () => {
    const { s, ids } = setup();
    const k = (id) => marksOf(s, s.get(id), NOW).map((m) => m.k);
    expect(marksOf(s, s.get(ids.late), NOW)[0]).toEqual({ k: "late", n: 2 });
    expect(k(ids.today)).toEqual(expect.arrayContaining(["today", "deadline", "money", "tel"]));
    expect(marksOf(s, s.get(ids.today), NOW).find((m) => m.k === "tel").label).toBe("03-6178888");
    expect(marksOf(s, s.get(ids.tom), NOW).find((m) => m.k === "expires")).toEqual({ k: "expires", n: 1 });
    expect(k(ids.bag)).toEqual(expect.arrayContaining(["link", "claude"]));
    expect(k(ids.rep)).toContain("routine");
    const c = cardOf(s, s.get(ids.today), NOW); expect(c.steps).toEqual([1, 3]); expect(c.size).toBe("m"); expect(c.minutes).toBe(30);
  });
  it("⧉ similar: two items that share their words", () => {
    expect(similarTo("מתנה לאמא", "לקנות מתנה לאמא ליום הולדת")).toBe(true);
    expect(similarTo("לקנות חלב", "לסדר את המטבח")).toBe(false);
    const { s } = setup(); const a = s.add({ type: "task", title: "שובר סופרפארם 100", parent: "bag" });
    const all = s.all().filter((n) => n.type !== "place" && !n.done);
    expect(marksOf(s, s.get(a), NOW, { all }).find((m) => m.k === "similar")).toEqual({ k: "similar", n: 1 });
  });
  it("a drop changes the date or the category; same column or 'late' is no change", () => {
    const { s, ids } = setup();
    expect(dropPatch(s, ids.kit, "time", "tomorrow", NOW)).toEqual({ due: day(1) });
    expect(dropPatch(s, ids.bag, "time", "today", NOW)).toEqual({ due: day(0), type: "task" });
    expect(dropPatch(s, ids.week, "time", "none", NOW)).toEqual({ due: null, time: null });
    expect(dropPatch(s, ids.week, "time", "week", NOW)).toBe(null);
    expect(dropPatch(s, ids.today, "time", "late", NOW)).toBe(null);
    expect(dropPatch(s, ids.kit, "cat", "home", NOW)).toBe(null);
    expect(dropPatch(s, ids.kit, "cat", "bag", NOW)).toEqual({ parent: "bag", suggest: [] });
  });
  it("R108 a path sign takes at most four marks, most telling first", () => {
    const { s, ids } = setup();
    const m = signMarks(marksOf(s, s.get(ids.today), NOW)).map((x) => x.k);
    expect(m[0]).toBe("today"); expect(m.length).toBeLessThanOrEqual(4); expect(m).toContain("tel");
  });
});
