import { describe, it, expect } from "vitest";
import { splitCapture } from "../app/core/capture.js";

describe("R104 one message is one item; an empty line starts the next", () => {
  it("several lines without an empty line stay one item: first line is the name, the rest the notes", () => {
    expect(splitCapture("להתקשר לישראכרט\nלשאול על השובר\nמספר לקוח 123")).toEqual([{ title: "להתקשר לישראכרט", notes: "לשאול על השובר\nמספר לקוח 123" }]);
  });
  it("an empty line (Enter twice) separates items; extra empty lines and spaces don't matter", () => {
    expect(splitCapture("חלב\n\n\n  \nלחם\nפרוס\n")).toEqual([{ title: "חלב", notes: "" }, { title: "לחם", notes: "פרוס" }]);
  });
  it("nothing typed gives nothing", () => { expect(splitCapture("  \n \n")).toEqual([]); expect(splitCapture()).toEqual([]); });
  it("one line is one item", () => { expect(splitCapture("buy milk tomorrow")).toEqual([{ title: "buy milk tomorrow", notes: "" }]); });
});
