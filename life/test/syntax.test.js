// Every app file must at least parse: a comment in the middle of a line once broke the whole app (0.18.1)
// and no logic test noticed, because app.js needs a browser to run.
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
const dir = new URL("../app/", import.meta.url).pathname;
const files = [...readdirSync(dir).filter((f) => f.endsWith(".js")).map((f) => join(dir, f)), ...readdirSync(join(dir, "core")).filter((f) => f.endsWith(".js")).map((f) => join(dir, "core", f))];
describe("every app file parses", () => {
  for (const f of files) it(f.slice(dir.length), () => { expect(() => execFileSync(process.execPath, ["--check", f], { stdio: "pipe" })).not.toThrow(); });
});
