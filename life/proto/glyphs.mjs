// Outlines of a few characters from DejaVu Sans Bold, as path commands (y up, height of capitals ≈ 1).
import opentype from "opentype.js"; import { writeFileSync } from "node:fs";
const font = opentype.loadSync("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf");
const out = {}, r = (v) => Math.round(v * 1000) / 1000;
for (const ch of ["$", "₪", "ש", "ח", "״", "N", "I", "S"]) {
  const g = font.charToGlyph(ch); if (!g || g.index === 0) { console.log("missing", ch); continue; }
  const capH = font.charToGlyph("H").getBoundingBox().y2 / font.unitsPerEm, size = 1 / capH, p = g.getPath(0, 0, size);
  out[ch] = { adv: r(g.advanceWidth / font.unitsPerEm * size), cmds: p.commands.map((c) => [c.type, ...["x1", "y1", "x2", "y2", "x", "y"].filter((k) => k in c).map((k) => r(k.startsWith("y") ? -c[k] : c[k]))]) };
}
writeFileSync(process.argv[2], JSON.stringify(out));
console.log(Object.keys(out).join(" "));
