(function () {
  "use strict";

  const stateLabel = document.getElementById("offlineStateLabel");
  const stateDot = document.getElementById("offlineStateDot");
  const estimate = document.getElementById("offlineStorageEstimate");
  const note = document.getElementById("offlineDataNote");
  const installButton = document.getElementById("installPwaButton");
  let installPrompt = null;

  function updateConnection() {
    const online = navigator.onLine !== false;
    if (stateLabel) stateLabel.textContent = online ? "Online · local-first mode" : "Offline · working from this device";
    if (stateDot) stateDot.classList.toggle("is-offline", !online);
  }

  async function updateStorageEstimate() {
    if (!estimate) return;
    try {
      const estimateData = await navigator.storage?.estimate?.();
      if (!estimateData || !Number.isFinite(estimateData.usage)) { estimate.textContent = "Browser storage details unavailable"; return; }
      const used = estimateData.usage;
      const quota = estimateData.quota;
      const format = (bytes) => bytes >= 1024 ** 3 ? (bytes / 1024 ** 3).toFixed(1) + " GB" : bytes >= 1024 ** 2 ? (bytes / 1024 ** 2).toFixed(1) + " MB" : Math.round(bytes / 1024) + " KB";
      estimate.textContent = format(used) + " used" + (Number.isFinite(quota) ? " · about " + format(Math.max(0, quota - used)) + " available" : "");
    } catch (_error) { estimate.textContent = "Browser storage details unavailable"; }
  }

  async function registerOfflineApp() {
    if (window.companionHost) {
      if (installButton) installButton.hidden = true;
      return;
    }
    if (!("serviceWorker" in navigator) || location.protocol === "file:") {
      if (note && location.protocol === "file:") note.textContent = "To install and cache the offline app, run the included local server and open PX Buddy at localhost once.";
      return;
    }
    try {
      await navigator.serviceWorker.register("./offline-worker.js", { scope: "./" });
      if (note) note.textContent = "App files are being prepared for offline use. Your saved data stays in this browser profile.";
    } catch (_error) {
      if (note) note.textContent = "Offline installation needs HTTPS or the included localhost server. Your data still saves in this browser.";
    }
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    if (installButton) { installButton.disabled = false; installButton.textContent = "Install PX Buddy"; }
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    if (installButton) { installButton.textContent = "PX Buddy installed"; installButton.disabled = true; }
  });
  if (installButton) installButton.addEventListener("click", async () => {
    if (installPrompt) {
      installPrompt.prompt();
      await installPrompt.userChoice;
      installPrompt = null;
      return;
    }
    if (note) note.textContent = "Use your browser’s Install app option from the address bar or menu after opening PX Buddy from its web address or localhost.";
  });

  const persistButton = document.getElementById("persistLocalDataButton");
  persistButton?.addEventListener("click", async () => {
    try {
      const persisted = await navigator.storage?.persist?.();
      if (note) note.textContent = persisted ? "This browser will try to protect PX Buddy’s saved data from automatic cleanup. Keep a backup for safety." : "The browser did not grant persistent storage. Download a backup to protect your work.";
    } catch (_error) { if (note) note.textContent = "This browser does not support persistent-storage requests. Use Download backup to protect your work."; }
    updateStorageEstimate();
  });

  document.getElementById("backupLocalDataButton")?.addEventListener("click", async () => {
    try {
      const backup = await window.PXBuddyLocalData.exportBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const anchor = document.createElement("a");
      anchor.href = URL.createObjectURL(blob);
      anchor.download = "PX-Buddy-local-backup-" + new Date().toISOString().slice(0, 10) + ".json";
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
      if (note) note.textContent = "Backup downloaded. Keep it somewhere safe; it contains your local PX Buddy data.";
    } catch (error) { if (note) note.textContent = error.message || "Could not create a local backup."; }
  });

  const restoreInput = document.getElementById("restoreLocalDataFile");
  document.getElementById("restoreLocalDataButton")?.addEventListener("click", () => restoreInput?.click());
  restoreInput?.addEventListener("change", async () => {
    const file = restoreInput.files?.[0];
    restoreInput.value = "";
    if (!file) return;
    try {
      const backup = JSON.parse(await file.text());
      if (!window.confirm("Restore this backup? It will replace PX Buddy data saved in this browser.")) return;
      await window.PXBuddyLocalData.importBackup(backup);
      if (note) note.textContent = "Backup restored. PX Buddy will reload with the restored data.";
      setTimeout(() => location.reload(), 600);
    } catch (error) { if (note) note.textContent = error.message || "Could not restore that backup."; }
  });

  document.getElementById("clearLocalDataButton")?.addEventListener("click", async () => {
    if (!window.confirm("Clear all PX Buddy companions, drafts, preferences, and locally saved projects from this browser? The offline app files will remain installed.")) return;
    try {
      await window.PXBuddyLocalData.clearUserData();
      if (note) note.textContent = "Saved PX Buddy data cleared. Reloading with fresh defaults…";
      setTimeout(() => location.reload(), 400);
    } catch (error) { if (note) note.textContent = error.message || "Could not clear local data."; }
  });

  window.addEventListener("online", updateConnection);
  window.addEventListener("offline", updateConnection);
  updateConnection();
  updateStorageEstimate();
  registerOfflineApp();
})();
