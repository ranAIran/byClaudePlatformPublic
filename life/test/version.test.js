import { describe, it, expect } from "vitest";
import { versionLabel } from "../app/core/version.js";

describe("R101 one version number for web and phone", () => {
  it("the phone shows its Android version, 0.1.N", () => {
    expect(versionLabel({ android: true, nativeVersion: "0.1.81", build: 81, fallback: "0.16.2" })).toBe("0.1.81");
  });
  it("the web shows the same number with a web label", () => {
    expect(versionLabel({ build: 81, fallback: "0.16.2" })).toBe("0.1.81 · web");
  });
  it("an unstamped web copy falls back to the feature version", () => {
    expect(versionLabel({ build: null, fallback: "0.16.2" })).toBe("0.16.2 · web");
    expect(versionLabel({ build: "dev", fallback: "0.16.2" })).toBe("0.16.2 · web");
  });
});

import { newerBuild, shouldCheck } from "../app/core/version.js";
describe("R103 the website says when a newer version is live", () => {
  it("a larger live build is offered", () => { expect(newerBuild(83, 85)).toBe(85); });
  it("the same, an older, or an unknown build is not", () => {
    expect(newerBuild(83, 83)).toBe(null); expect(newerBuild(83, 80)).toBe(null);
    expect(newerBuild(null, 85)).toBe(null); expect(newerBuild(83, null)).toBe(null); expect(newerBuild(83, "x")).toBe(null);
  });
  it("checks hourly, or after 5 minutes when the window comes back", () => {
    const t0 = 1_000_000_000;
    expect(shouldCheck(0, t0)).toBe(true);
    expect(shouldCheck(t0, t0 + 10 * 60000)).toBe(false);
    expect(shouldCheck(t0, t0 + 10 * 60000, { focus: true })).toBe(true);
    expect(shouldCheck(t0, t0 + 61 * 60000)).toBe(true);
  });
});
