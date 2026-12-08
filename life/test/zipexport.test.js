import { describe, it, expect } from "vitest";
import { crc32 as nodeCrc, inflateRawSync } from "node:zlib";
import { makeZip, crc32, exportTables, toCSV, buildExport, localStamp, dataUrlBytes } from "../app/core/zipexport.js";

// Reads a zip's central directory back (stored entries), so the test checks the real file layout.
function readZip(buf) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), dec = new TextDecoder();
  const end = buf.length - 22; expect(v.getUint32(end, true)).toBe(0x06054b50);
  const count = v.getUint16(end + 10, true); let p = v.getUint32(end + 16, true); const out = {};
  for (let i = 0; i < count; i++) {
    expect(v.getUint32(p, true)).toBe(0x02014b50);
    const crc = v.getUint32(p + 16, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), off = v.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nl));
    expect(v.getUint32(off, true)).toBe(0x04034b50);
    const lnl = v.getUint16(off + 26, true), data = buf.subarray(off + 30 + lnl, off + 30 + lnl + size);
    expect(crc32(data)).toBe(crc);
    out[name] = data; p += 46 + nl;
  }
  return out;
}

const snap = {
  version: 3,
  nodes: [
    { id: "home", type: "place", kind: "island", title: "Home", parent: "world", system: true },
    { id: "paperwork", type: "place", kind: "island", title: "ניירת שלי", parent: "world", system: true },
    { id: "a1", type: "task", title: "לחדש דרכון, \"דחוף\"", parent: "paperwork", due: "2026-12-10", created: "2026-12-01T08:00:00.000Z", tags: ["x"] },
    { id: "p1", type: "photo", title: "קבלה", parent: "home", images: ["idb:1", "idb:2"], created: "2026-12-02T08:00:00.000Z" },
  ],
  deleted: [{ id: "z9", at: "2026-12-03T10:00:00.000Z" }],
  state: { xp: 40, coins: 3, decor: [], log: [{ at: "2026-12-01T08:00:00.000Z", xp: 10, why: "done" }] },
  profile: { workWeek: { value: [0, 1, 2, 3, 4] } },
  journal: [{ seq: 1, at: "2026-12-01T08:00:00.000Z", device: "pc", by: "me", op: "add", id: "a1", type: "task", fields: ["title"] }],
  inputs: [{ seq: 1, at: "2026-12-01T08:00:00.000Z", kind: "text", text: "לחדש דרכון", device: "pc", by: "me" }],
};

describe("R102 download all my data as one ZIP", () => {
  it("crc32 matches zlib", () => {
    const d = new TextEncoder().encode("שלום world");
    expect(crc32(d)).toBe(nodeCrc(d));
  });
  it("the zip lists every file with the right content and Hebrew names", () => {
    const z = readZip(makeZip([{ name: "a.txt", data: "hi" }, { name: "תמונות/ב.bin", data: new Uint8Array([1, 2, 3]) }]));
    expect(Object.keys(z)).toEqual(["a.txt", "תמונות/ב.bin"]);
    expect(new TextDecoder().decode(z["a.txt"])).toBe("hi");
    expect([...z["תמונות/ב.bin"]]).toEqual([1, 2, 3]);
  });
  it("tables: items with place names, places with counts, journal, raw inputs, profile, score, deleted", () => {
    const t = Object.fromEntries(exportTables(snap).map((x) => [x.file, x]));
    expect(t.items.rows.map((r) => r[2])).toEqual(["לחדש דרכון, \"דחוף\"", "קבלה"]);
    expect(t.items.rows[0][3]).toBe("ניירת שלי"); // a renamed built-in place keeps the owner's name
    expect(t.items.rows[1][3]).toBe("בית"); // an untouched built-in place shows in Hebrew
    expect(t.items.rows[1][16]).toBe(2); // number of photos
    expect(t.places.rows.find((r) => r[0] === "paperwork")[7]).toBe(1);
    expect(t.journal.rows[0][6]).toBe("לחדש דרכון, \"דחוף\"");
    expect(t["raw-inputs"].rows[0][5]).toBe("לחדש דרכון");
    expect(t.score.rows[0].slice(0, 2)).toEqual([40, 3]);
    expect(t.deleted.rows[0][0]).toBe("z9");
  });
  it("CSV has a BOM for Excel and quotes commas and quotes", () => {
    const c = toCSV(["a", "b"], [["x, y", 'say "hi"']]);
    expect(c.startsWith("﻿a,b\r\n")).toBe(true);
    expect(c).toContain('"x, y","say ""hi"""');
  });
  it("times are local, never UTC", () => {
    const d = new Date(2026, 11, 8, 7, 59);
    expect(localStamp(d.toISOString())).toBe("2026-12-08 07:59");
  });
  it("the whole export: workbook, CSVs, full JSON, README and this device's photos", () => {
    const img = "data:image/jpeg;base64," + Buffer.from([255, 216, 255, 0]).toString("base64");
    const out = buildExport(snap, { images: new Map([["idb:1", img]]), now: new Date(2026, 11, 8, 9, 0) });
    expect(out.name).toBe("life-archipelago-export-2026-12-08.zip");
    const z = readZip(out.bytes), names = Object.keys(z);
    for (const f of ["README.txt", "life-archipelago.xlsx", "items.csv", "places.csv", "journal.csv", "raw-inputs.csv", "profile.csv", "score.csv", "score-log.csv", "deleted.csv", "life-export-full.json"]) expect(names).toContain(f);
    expect(names.filter((n) => n.startsWith("photos/"))).toEqual(["photos/קבלה (p1)-1.jpg"]);
    expect([...z["photos/קבלה (p1)-1.jpg"]]).toEqual([255, 216, 255, 0]);
    expect(out.photos).toBe(1); expect(out.missing).toBe(1);
    expect(JSON.parse(new TextDecoder().decode(z["life-export-full.json"])).nodes).toHaveLength(4);
    const x = readZip(z["life-archipelago.xlsx"]); // the workbook is itself a valid zip with one sheet per table
    expect(Object.keys(x)).toContain("xl/workbook.xml");
    expect(new TextDecoder().decode(x["xl/worksheets/sheet1.xml"])).toContain("לחדש דרכון, &quot;דחוף&quot;");
    expect(new TextDecoder().decode(x["xl/workbook.xml"])).toContain('name="פריטים"');
  });
  it("reads data URLs", () => {
    expect(dataUrlBytes("data:image/png;base64,AAE=")).toEqual({ ext: "png", bytes: new Uint8Array([0, 1]) });
    expect(dataUrlBytes("nope")).toBe(null);
  });
});
