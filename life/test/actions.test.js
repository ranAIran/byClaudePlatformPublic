import { describe, it, expect } from "vitest";
import { itemActions, whatsappFor, codesIn, urlsInText, contentIcon } from "../app/core/contact.js";

const kinds = (n, o) => itemActions(n, o).map((a) => a.kind);

describe("R111 one kind of item: actions come from the content", () => {
  it("a mobile number gives call and WhatsApp; a landline only call", () => {
    expect(whatsappFor("0505550188")).toBe("https://wa.me/972505550188");
    expect(whatsappFor("+972505550188")).toBe("https://wa.me/972505550188");
    expect(whatsappFor("035550123")).toBe(null);
    expect(kinds({ title: "להתקשר לחברת הביטוח 03-555-0123", notes: "או בוואטסאפ 050-555-0188" })).toEqual(["tel", "tel", "wa"]);
  });
  it("web addresses in the text or the item's link open the site", () => {
    expect(urlsInText("see www.example.co.il.")).toEqual(["https://www.example.co.il"]);
    const a = itemActions({ title: "לבדוק את האתר", url: "https://lovable.dev/projects" });
    expect(a[0]).toMatchObject({ kind: "web", label: "lovable.dev", href: "https://lovable.dev/projects" });
  });
  it("a numbered code after a known word can be copied", () => {
    expect(codesIn("מספר פוליסה 48213 ושובר 7731-2290")).toEqual([{ word: "פוליסה", value: "48213" }, { word: "שובר", value: "7731-2290" }]);
    expect(codesIn("voucher code: AB12345")[0].value).toBe("AB12345");
    expect(codesIn("קוד 12")).toEqual([]);
    const c = itemActions({ title: "שובר מתנה", notes: "קוד 7731-2290" }).find((x) => x.kind === "copy");
    expect(c.copy).toBe("7731-2290");
  });
  it("search: always in the editor without a number or link; in a list only for call/check", () => {
    expect(kinds({ title: "רעיון: מעמד לשעון" })).toEqual([]);
    expect(kinds({ title: "רעיון: מעמד לשעון" }, { full: true })).toEqual(["search"]);
    expect(kinds({ title: "לבדוק את לובבל" })).toEqual(["search"]);
    const call = itemActions({ title: "להתקשר לישראכרט מחר" });
    expect(call.map((a) => a.kind)).toEqual(["call", "search"]);
    expect(decodeURIComponent(call[1].href)).toContain("ישראכרט טלפון");
    expect(kinds({ title: "לבדוק 03-555-0123" })).toEqual(["tel"]);
  });
  it("visit gives a map", () => { expect(kinds({ title: "לבקר בדואר לאסוף חבילה" })[0]).toBe("visit"); });
  it("the row icon comes from what the item holds", () => {
    expect(contentIcon({ title: "x", thumb: "data:" })).toBe("photo");
    expect(contentIcon({ title: "call 03-555-0123" })).toBe("tel");
    expect(contentIcon({ title: "x", url: "https://a.b" })).toBe("web");
    expect(contentIcon({ title: "רעיון" })).toBe("");
  });
});

import { kindFor, applyEdit } from "../app/core/edit.js";
import { createStore, memoryBackend } from "../app/core/store.js";
describe("R111 the kind follows the content", () => {
  it("a dated or stepped note becomes something to do; a plain one stays", () => {
    expect(kindFor({ type: "note" }, { due: "2026-12-20" })).toBe("task");
    expect(kindFor({ type: "photo" }, { steps: [{ title: "לשלוח" }] })).toBe("task");
    expect(kindFor({ type: "note" }, { steps: [{ title: "  " }], due: "" })).toBe("note");
    expect(kindFor({ type: "task" }, {})).toBe("task");
    expect(kindFor({ type: "goal" }, { due: "2026-12-20" })).toBe("goal");
  });
  it("empty steps from the editor are dropped", () => {
    const s = createStore(memoryBackend()); const id = s.add({ type: "task", title: "x", parent: "bag" });
    expect(applyEdit(s, id, { steps: [{ title: "a" }, { title: "" }] }).ok).toBe(true);
    expect(s.get(id).steps).toEqual([{ title: "a", done: false }]);
  });
});
