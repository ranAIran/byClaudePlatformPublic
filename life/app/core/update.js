// R62 · is there a newer APK? Reads the GitHub releases list (newest first) and compares
// "life-v0.1.N" tags with the installed versionName "0.1.N". Pure, no network here.
export const RELEASES_PAGE = "https://github.com/ranAIran/byClaudePlatformPublic/releases";
export const RELEASES_API = "https://api.github.com/repos/ranAIran/byClaudePlatformPublic/releases?per_page=20";
const parts = (v) => String(v || "").replace(/^life-v/, "").split(".").map((x) => parseInt(x, 10));
export function compareVersions(a, b) {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0 ? 1 : -1; }
  return 0;
}
export function newerRelease(releases, installed) {
  if (!installed || !/^\d+(\.\d+)*$/.test(installed)) return null;
  let best = null;
  for (const r of releases || []) {
    if (r.draft || !/^life-v\d+(\.\d+)*$/.test(r.tag_name || "")) continue;
    const apk = (r.assets || []).find((a) => a.name === "life-archipelago.apk"); if (!apk) continue;
    const version = r.tag_name.slice(6);
    if (compareVersions(version, installed) > 0 && (!best || compareVersions(version, best.version) > 0)) best = { version, url: apk.browser_download_url, page: r.html_url, at: r.published_at };
  }
  return best;
}
