import { describe, it, expect } from "vitest";
import { newerRelease, compareVersions } from "../app/core/update.js";
const rel = (n, apk = true, extra = {}) => ({ tag_name: `life-v0.1.${n}`, html_url: `page${n}`, published_at: "2026-11-29", assets: apk ? [{ name: "life-archipelago.apk", browser_download_url: `apk${n}` }, { name: "latent-archipelago.apk" }] : [], ...extra });
describe("R62 check for a newer APK", () => {
  it("compares versions by number, not by text", () => {
    expect(compareVersions("0.1.10", "0.1.9")).toBe(1);
    expect(compareVersions("life-v0.1.48", "0.1.48")).toBe(0);
    expect(compareVersions("0.1.2", "0.1.11")).toBe(-1);
  });
  it("offers the newest life release above the installed one", () => {
    const r = newerRelease([rel(50), rel(49), { tag_name: "v1.0.17", assets: [{ name: "math6.apk" }] }, rel(48)], "0.1.48");
    expect(r).toEqual({ version: "0.1.50", url: "apk50", page: "page50", at: "2026-11-29" });
  });
  it("nothing when up to date, on the website, or a release has no life APK or is a draft", () => {
    expect(newerRelease([rel(48), rel(47)], "0.1.48")).toBeNull();
    expect(newerRelease([rel(49)], null)).toBeNull();
    expect(newerRelease([rel(49, false), rel(50, true, { draft: true })], "0.1.48")).toBeNull();
  });
});
