(() => {
  const STORAGE_KEY = "d11CoachEnabled";
  const FLAG = "d11_coach_enabled";

  function publish(enabled) {
    try {
      localStorage.setItem(FLAG, enabled ? "1" : "0");
    } catch (_) {}
    window.dispatchEvent(
      new CustomEvent("d11-coach-toggle", { detail: { enabled: !!enabled } })
    );
    window.postMessage({ type: "d11-coach-sync", enabled: !!enabled }, "*");
  }

  function load() {
    chrome.storage.sync.get({ [STORAGE_KEY]: true }, (res) => {
      publish(res[STORAGE_KEY] !== false);
    });
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync" || !changes[STORAGE_KEY]) return;
    publish(changes[STORAGE_KEY].newValue !== false);
  });

  // Pill toggle → persist in extension storage
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.type !== "d11-coach-set") return;
    chrome.storage.sync.set({ [STORAGE_KEY]: !!e.data.enabled });
  });

  load();
})();
