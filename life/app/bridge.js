// The only place that knows about Android. On the web, window.LifeAndroid does not exist and
// every call falls back to a web equivalent (Web Share, a file download, Web Speech).
// Native → web: Kotlin calls window.lifeBridge.onShare / onScanResult / onVoice / back.
export function initBridge({ onShare, onScan, onVoice, onBack, onError, onLink, onBackup }) {
  const parse = (p) => (typeof p === "string" ? JSON.parse(p) : p);
  window.lifeBridge = {
    onShare: (p) => onShare(parse(p)),
    onScanResult: (p) => onScan(parse(p)),
    onVoice: (text) => onVoice(String(text || "")),
    back: () => (onBack() ? "true" : "false"),
    onScanError: (msg) => onError?.(msg),
    onError: (msg) => onError?.(msg),
    onLink: (url) => onLink?.(String(url || "")),
    onBackup: (ok, name) => onBackup?.(!!ok, String(name || "")),
  };
  const native = window.LifeAndroid || null;
  const api = {
    android: !!native,
    version: native?.version ? native.version() : null,
    canScan: !!native?.scanDocument,
    scan: () => native?.scanDocument(),
    canNativeVoice: !!native?.voiceInput,
    voice: (lang) => native?.voiceInput(lang),
    async shareText(title, text) {
      if (native?.shareText) return native.shareText(title, text);
      if (navigator.share) { try { await navigator.share({ title, text }); return; } catch (e) { /* cancelled */ } }
      try { await navigator.clipboard.writeText(text); return "copied"; } catch (e) { return "failed"; }
    },
    saveFile(name, mime, text) {
      if (native?.saveFile) return native.saveFile(name, mime, text);
      const url = URL.createObjectURL(new Blob([text], { type: mime }));
      const a = document.createElement("a"); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    },
    // R102: a binary file (the ZIP export). Android gets it as base64 and offers to save or share it.
    saveBytes(name, mime, data) {
      if (native?.saveFileB64) { let bin = ""; for (let i = 0; i < data.length; i += 0x8000) bin += String.fromCharCode.apply(null, data.subarray(i, i + 0x8000)); return native.saveFileB64(name, mime, btoa(bin)); }
      const url = URL.createObjectURL(new Blob([data], { type: mime }));
      const a = document.createElement("a"); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    },
    canBackup: !!native?.backup,
    hasBackupFolder: () => !!native?.hasBackupFolder?.(),
    backup(name, json, choose = false) { native?.backup?.(name, json, choose); },
    canRemind: !!native?.setReminders,
    setReminders(list) { native?.setReminders?.(JSON.stringify(list)); },
    setToday(list) { native?.setToday?.(JSON.stringify(list)); },
    openExternal(url) { if (native?.openExternal) native.openExternal(url); else window.open(url, "_blank", "noopener"); },
  };
  // Kotlin holds shares, scans and links until ready(). The app calls start() only at the very end of
  // app.js: a share delivered earlier ran into names not yet declared and was lost (0.19.2).
  let started = false;
  api.start = () => { if (!started) { started = true; native?.ready?.(); } };
  return api;
}
