(() => {
  const COACH_KEY = "d11CoachEnabled";
  const AP_KEY = "d11AutopilotSettings";
  // `enabled` vit dans sa propre clé : le kill switch est une écriture
  // mono-clé, aucun read-modify-write concurrent ne peut le ressusciter.
  const AP_ENABLED_KEY = "d11AutopilotEnabled";
  const FLAG = "d11_coach_enabled";
  const AP_MIRROR = "d11_autopilot_settings";
  // Source unique pour les deux sanitisations ci-dessous (réglage entrant et
  // progression remontée par la page). À garder synchronisée avec HUNT_TARGETS
  // (inject.js) et HUNT_META (popup.js).
  const HUNT_TARGET_IDS = [
    "early_cap", "triple", "goat",
    // v10.11.1
    "def_scorer", "nat_scorer", "playmaker", "vieux_lion", "roi_mondial", "taulier",
  ];

  const AP_DEFAULTS = {
    enabled: false,
    loop: false,
    background: false,
    speed: "normal",
    goalEnabled: false,
    goalOvr: 90,
    huntTarget: "",
    prefs: {
      nationality: "fr",
      position: "att",
      origin: "formation",
      lifestyle: "pro",
      entourage: "family",
    },
  };

  function normalizeSettings(raw) {
    const s = raw && typeof raw === "object" ? raw : {};
    const p = s.prefs && typeof s.prefs === "object" ? s.prefs : {};
    const d = AP_DEFAULTS;
    return {
      enabled: s.enabled === true,
      loop: s.loop === true,
      background: s.background === true,
      // Garder cette liste synchronisée avec les clés de AP_SPEEDS (inject.js)
      speed: ["slow", "normal", "fast"].includes(s.speed) ? s.speed : d.speed,
      goalEnabled: s.goalEnabled === true,
      // typeof strict : Number(null) donnerait 0 → clamp 60 → arrêt à la 1ʳᵉ carrière
      goalOvr: typeof s.goalOvr === "number" && Number.isFinite(s.goalOvr)
        ? Math.max(60, Math.min(99, Math.round(s.goalOvr)))
        : d.goalOvr,
      // Migration : la première version de la chasse n'avait qu'un booléen.
      huntTarget: HUNT_TARGET_IDS.includes(s.huntTarget)
        ? s.huntTarget
        : (s.huntEarlyCap === true ? "early_cap" : ""),
      prefs: {
        nationality: typeof p.nationality === "string" ? p.nationality : d.prefs.nationality,
        position: typeof p.position === "string" ? p.position : d.prefs.position,
        origin: typeof p.origin === "string" ? p.origin : d.prefs.origin,
        lifestyle: typeof p.lifestyle === "string" ? p.lifestyle : d.prefs.lifestyle,
        entourage: typeof p.entourage === "string" ? p.entourage : d.prefs.entourage,
      },
    };
  }

  function publish(enabled) {
    try {
      localStorage.setItem(FLAG, enabled ? "1" : "0");
    } catch (_) {}
    window.dispatchEvent(
      new CustomEvent("d11-coach-toggle", { detail: { enabled: !!enabled } })
    );
    window.postMessage({ type: "d11-coach-sync", enabled: !!enabled }, "*");
  }

  function publishAutopilot(settings) {
    // Miroir synchrone : inject.js (document_idle) lit ce snapshot au boot,
    // avant le premier round-trip storage.
    try {
      localStorage.setItem(AP_MIRROR, JSON.stringify(settings));
    } catch (_) {}
    window.postMessage({ type: "d11-autopilot-sync", settings }, "*");
  }

  /* ---------------- survie au rechargement de l'extension ---------------- */

  // Recharger / mettre à jour / désactiver l'extension n'enlève PAS les scripts
  // de contenu déjà injectés : ils deviennent orphelins et chaque appel chrome.*
  // lève « Extension context invalidated ». Comme inject.js republie son statut
  // toutes les ~4 s, l'erreur se répéterait indéfiniment.
  let bridgeAlive = true;

  function extAlive() {
    if (!bridgeAlive) return false;
    try {
      if (chrome.runtime && chrome.runtime.id) return true;
    } catch (_) {}
    bridgeDied();
    return false;
  }

  function bridgeDied() {
    if (!bridgeAlive) return;
    bridgeAlive = false;
    window.removeEventListener("message", onPageMessage);
    // L'autopilote ne serait plus pilotable depuis le popup : prévenir la page
    // pour qu'elle se coupe plutôt que de cliquer sans télécommande.
    try {
      window.postMessage({ type: "d11-bridge-dead" }, "*");
    } catch (_) {}
    console.warn(
      "[Coach D11] extension rechargée : ce script de contenu est orphelin. " +
        "Rechargez la page du jeu (⌘R) pour reconnecter l'extension."
    );
  }

  function safe(fn) {
    if (!extAlive()) return;
    try {
      fn();
    } catch (e) {
      if (String((e && e.message) || e).indexOf("Extension context invalidated") !== -1) {
        bridgeDied();
        return;
      }
      throw e;
    }
  }

  function load() {
    safe(() => {
      chrome.storage.sync.get(
        { [COACH_KEY]: true, [AP_ENABLED_KEY]: false, [AP_KEY]: AP_DEFAULTS },
        (res) => {
          // Le callback peut arriver après l'invalidation : lastError doit être
          // consommé, sinon Chrome le journalise comme erreur non gérée.
          try {
            if (chrome.runtime && chrome.runtime.lastError) return;
          } catch (_) {
            return;
          }
          if (!res) return;
          publish(res[COACH_KEY] !== false);
          const s = normalizeSettings(res[AP_KEY]);
          s.enabled = res[AP_ENABLED_KEY] === true;
          publishAutopilot(s);
        }
      );
    });
  }

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "sync" || !bridgeAlive) return;
      // Toujours re-publier des snapshots complets, jamais des deltas
      if (changes[COACH_KEY] || changes[AP_KEY] || changes[AP_ENABLED_KEY]) load();
    });
  } catch (_) {}

  function sanitizeCatalogList(list) {
    if (!Array.isArray(list)) return null;
    return list
      .slice(0, 100)
      .filter((x) => x && typeof x.id === "string" && typeof x.name === "string")
      .map((x) => ({ id: x.id.slice(0, 40), name: x.name.slice(0, 80) }));
  }

  function onPageMessage(e) {
    if (e.source !== window || !e.data || !bridgeAlive) return;

    if (e.data.type === "d11-coach-set") {
      safe(() => chrome.storage.sync.set({ [COACH_KEY]: !!e.data.enabled }));
      return;
    }

    if (e.data.type === "d11-autopilot-set") {
      // Sécurité : depuis la page, seul le kill switch est accepté.
      // Activation et préférences passent exclusivement par le popup.
      if (!e.data.patch || e.data.patch.enabled !== false) return;
      safe(() => chrome.storage.sync.set({ [AP_ENABLED_KEY]: false }));
      return;
    }

    if (e.data.type === "d11-sync-request") {
      load();
      return;
    }

    if (e.data.type === "d11-catalog" && e.data.data && typeof e.data.data === "object") {
      const c = e.data.data;
      safe(() =>
        chrome.storage.local.set({
          d11Catalog: {
            fetchedAt: Date.now(),
            nationalities: sanitizeCatalogList(c.nationalities),
            positions: sanitizeCatalogList(c.positions),
            origins: sanitizeCatalogList(c.origins),
            lifestyles: sanitizeCatalogList(c.lifestyles),
            entourages: sanitizeCatalogList(c.entourages),
          },
        })
      );
      return;
    }

    if (e.data.type === "d11-hunt-progress" && e.data.hunt && typeof e.data.hunt === "object") {
      const h = e.data.hunt;
      const ids = (list) =>
        Array.isArray(list)
          ? list.filter((x) => typeof x === "string").slice(0, 16).map((x) => x.slice(0, 30))
          : [];
      safe(() =>
        chrome.storage.local.set({
          d11HuntProgress: {
            target: HUNT_TARGET_IDS.includes(h.target) ? h.target : "",
            badge: h.badge === true,
            flagged: h.flagged === true,
            attempts: Math.max(0, Math.min(99999, Number(h.attempts) || 0)),
            perks: ids(h.perks),
            owned: ids(h.owned),
            updatedAt: Number(h.updatedAt) || Date.now(),
          },
        })
      );
      return;
    }

    if (e.data.type === "d11-autopilot-status" && e.data.status && typeof e.data.status === "object") {
      const st = e.data.status;
      safe(() =>
        chrome.storage.local.set({
          d11AutopilotStatus: {
            state: String(st.state || "idle").slice(0, 20),
            detail: String(st.detail || "").slice(0, 120),
            updatedAt: Number(st.updatedAt) || Date.now(),
            goalPeak: Math.max(0, Math.min(99, Number(st.goalPeak) || 0)),
            goalOvr: Math.max(0, Math.min(99, Number(st.goalOvr) || 0)),
          },
        })
      );
      return;
    }
  }

  window.addEventListener("message", onPageMessage);

  load();
})();
