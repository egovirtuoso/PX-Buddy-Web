(() => {
  if (window.companionHost) return;
  const toolbar = document.getElementById("getExtension");
  if (!toolbar) return;
  const tip = document.getElementById("extensionTip");
  const tipButton = document.getElementById("tipDownload");
  const settings = document.getElementById("extensionSettings");
  const retry = document.getElementById("downloadExtension");
  const note = document.getElementById("extensionStatus");
  const key = "pxbuddy.extension.downloaded";
  const dismissed = "pxbuddy.extension.tip.dismissed";
  if (settings) settings.hidden = false;
  function hideTip() {
    if (tip) tip.hidden = true;
    try { localStorage.setItem(dismissed, "1"); } catch {}
  }

  function remember() {
    toolbar.hidden = true;
    if (tip) tip.hidden = true;
    try { localStorage.setItem(key, "1"); } catch { /* Storage can be disabled. */ }
  }
  function detect() {
    const installed = document.documentElement.hasAttribute("data-px-buddy-extension-present")
      || document.getElementById("px-buddy-extension-host");
    if (installed) {
      remember();
      note.textContent = "Extension detected. Older versions may need an update for chat on this site.";
      observer.disconnect();
    }
  }
  const observer = new MutationObserver(detect);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-px-buddy-extension-present"] });
  try { toolbar.hidden = localStorage.getItem(key) === "1"; } catch { toolbar.hidden = false; }
  if (tip && !toolbar.hidden) {
    try { tip.hidden = localStorage.getItem(dismissed) === "1"; } catch { tip.hidden = false; }
    document.getElementById("hideExtensionTip").addEventListener("click",hideTip);
  }
  detect();
  window.addEventListener("storage", event => {
    if (event.key === key && event.newValue === "1") {
      toolbar.hidden = true;
      if (tip) tip.hidden = true;
    }
    if (event.key === dismissed && event.newValue === "1" && tip) tip.hidden = true;
  });

  async function download() {
    const controls = [toolbar, retry, tipButton].filter(Boolean);
    controls.forEach(button => button.disabled = true);
    try {
      const response = await fetch(toolbar.dataset.archive || "./px-buddy-extension.zip");
      if (!response.ok) throw Error();
      const archive = await response.blob();
      const zip = await JSZip.loadAsync(archive, { checkCRC32: true });
      if (!zip.file("manifest.json") || !zip.file("content.js")) throw Error();
      const link = document.createElement("a");
      link.download = "PX-Buddy-Extension.zip";
      link.href = URL.createObjectURL(archive);
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      remember();
      note.textContent = "Download started. Extract the ZIP before installing.";
      if (settings) showToast("Extension download started. See Settings for installation steps.");
    } catch {
      note.textContent = "Download unavailable. Reconnect and try again.";
      if (settings) showToast(note.textContent);
    } finally { controls.forEach(button => button.disabled = false); }
  }
  toolbar.addEventListener("click", download);
  retry?.addEventListener("click", download);
  tipButton?.addEventListener("click", download);
})();
