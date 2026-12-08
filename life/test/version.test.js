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
