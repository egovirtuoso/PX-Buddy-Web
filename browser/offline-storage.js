(function () {
  "use strict";

  const DATABASE = "pxbuddy-local-v1";
  const STORE = "records";
  let openPromise;

  function openDatabase() {
    if (!("indexedDB" in window)) return Promise.reject(new Error("IndexedDB is not available in this browser."));
    if (!openPromise) {
      openPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(DATABASE, 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "key" });
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error("Could not open local storage."));
        request.onblocked = () => reject(new Error("Close other PX Buddy tabs to finish upgrading local storage."));
      });
    }
    return openPromise;
  }

  function transaction(mode, operation) {
    return openDatabase().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const store = tx.objectStore(STORE);
      let result;
      try { result = operation(store); } catch (error) { reject(error); return; }
      tx.oncomplete = () => resolve(result?.result);
      tx.onerror = () => reject(tx.error || result?.error || new Error("Local data could not be saved."));
      tx.onabort = () => reject(tx.error || new Error("Local data update was cancelled."));
    }));
  }

  function requestValue(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not read local data."));
    });
  }

  async function get(key) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const request = tx.objectStore(STORE).get(String(key));
      request.onsuccess = () => resolve(request.result?.value);
      request.onerror = () => reject(request.error || new Error("Could not read local data."));
    });
  }

  async function set(key, value) {
    return transaction("readwrite", (store) => store.put({ key: String(key), value, updatedAt: Date.now() }));
  }

  async function all() {
    const db = await openDatabase();
    const records = await requestValue(db.transaction(STORE, "readonly").objectStore(STORE).getAll());
    return Array.isArray(records) ? records : [];
  }

  async function clear() {
    return transaction("readwrite", (store) => store.clear());
  }

  function localEntries() {
    const output = {};
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key && (/^pxbuddy\./i.test(key) || /^pipstudio\./i.test(key))) output[key] = localStorage.getItem(key);
    }
    return output;
  }

  async function exportBackup() {
    return {
      product: "PX Buddy local data",
      version: 1,
      createdAt: new Date().toISOString(),
      localStorage: localEntries(),
      indexedDB: await all()
    };
  }

  async function importBackup(data) {
    if (!data || data.product !== "PX Buddy local data" || data.version !== 1 || !data.localStorage || typeof data.localStorage !== "object" || !Array.isArray(data.indexedDB)) {
      throw new Error("This file is not a supported PX Buddy backup.");
    }
    const safeEntries = Object.entries(data.localStorage).filter(([key, value]) => (/^pxbuddy\./i.test(key) || /^pipstudio\./i.test(key)) && typeof value === "string");
    await clear();
    for (const record of data.indexedDB) {
      if (record && typeof record.key === "string") await set(record.key, record.value);
    }
    for (let index = localStorage.length - 1; index >= 0; index -= 1) {
      const key = localStorage.key(index);
      if (key && (/^pxbuddy\./i.test(key) || /^pipstudio\./i.test(key))) localStorage.removeItem(key);
    }
    for (const [key, value] of safeEntries) localStorage.setItem(key, value);
  }

  async function clearUserData() {
    for (let index = localStorage.length - 1; index >= 0; index -= 1) {
      const key = localStorage.key(index);
      if (key && (/^pxbuddy\./i.test(key) || /^pipstudio\./i.test(key))) localStorage.removeItem(key);
    }
    await clear();
  }

  window.PXBuddyLocalData = { get, set, all, clear, exportBackup, importBackup, clearUserData };
})();
