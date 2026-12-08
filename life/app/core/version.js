// R101 · one version number for the web and the phone: the CI build number N.
// Phone: "0.1.N" (its Android versionName). Web: "0.1.N · web", N stamped into version.json by CI.
// Before CI has stamped (a local copy, or Pages still served straight from the branch) the feature version stands in.
export function versionLabel({ android = false, nativeVersion = "", build = null, fallback = "" } = {}) {
  if (android) return nativeVersion || fallback;
  const n = Number.isInteger(build) && build > 0 ? build : null;
  return `${n ? "0.1." + n : fallback} · web`;
}
