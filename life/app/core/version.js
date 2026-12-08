// R101 · one version number for the web and the phone: the CI build number N.
// Phone: "0.1.N" (its Android versionName). Web: "0.1.N · web", N stamped into version.json by CI.
// Before CI has stamped (a local copy, or Pages still served straight from the branch) the feature version stands in.
export function versionLabel({ android = false, nativeVersion = "", build = null, fallback = "" } = {}) {
  if (android) return nativeVersion || fallback;
  const n = Number.isInteger(build) && build > 0 ? build : null;
  return `${n ? "0.1." + n : fallback} · web`;
}

// R103 · the website notices a newer build: the build it loaded with against the live version.json.
// Only a real, larger build number counts (an unstamped copy or a failed read never asks to refresh).
export function newerBuild(loaded, live) {
  const ok = (n) => Number.isInteger(n) && n > 0;
  return ok(loaded) && ok(live) && live > loaded ? live : null;
}
// Check at most every 5 minutes on focus, and every hour while the page stays open.
export const shouldCheck = (lastAt, now, { focus = false } = {}) => !lastAt || now - lastAt >= (focus ? 5 : 60) * 60000;
