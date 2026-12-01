// Hebrew outlines from Rubik ExtraBold (OFL), height of the letter ש ≈ 1, y up.
import opentype from "opentype.js"; import { readFileSync, writeFileSync } from "node:fs";
const he = opentype.parse(readFileSync("node_modules/@fontsource/rubik/files/rubik-hebrew-800-normal.woff").buffer);
const out = JSON.parse(readFileSync(process.argv[2], "utf8")), r = (v) => Math.round(v * 1000) / 1000;
const h = he.charToGlyph("ש").getBoundingBox().y2 / he.unitsPerEm, size = 1 / h;
for (const ch of ["ש", "ח", "״"]) {
  const g = he.charToGlyph(ch); if (!g || g.index === 0) { console.log("missing", ch); continue; }
  const p = g.getPath(0, 0, size);
  out["rubik:" + ch] = { adv: r(g.advanceWidth / he.unitsPerEm * size), cmds: p.commands.map((c) => [c.type, ...["x1", "y1", "x2", "y2", "x", "y"].filter((k) => k in c).map((k) => r(k.startsWith("y") ? -c[k] : c[k]))]) };
}
writeFileSync(process.argv[2], JSON.stringify(out)); console.log(Object.keys(out).join(" "));
