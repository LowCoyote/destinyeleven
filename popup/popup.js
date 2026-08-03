(() => {
  const COACH_KEY = "d11CoachEnabled";
  const AP_KEY = "d11AutopilotSettings";
  // `enabled` vit dans sa propre clé (écritures mono-clé : le kill switch de
  // la page ne peut pas être écrasé par un read-modify-write du popup)
  const AP_ENABLED_KEY = "d11AutopilotEnabled";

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

  // Profils optimaux mesurés en simulant le moteur du jeu v10.3.1. `rate` =
  // probabilité par carrière SOUS la politique de chasse (règle d'abandon
  // comprise), utilisée pour afficher la progression cumulée.
  const HUNT_META = {
    early_cap: {
      label: "🐤 Chasser « Premier de cordée »",
      short: "Premier de cordée",
      rate: 0.0265,
      // v10.3.1 : les seuils à 18 ans sont tombés à 74 d'OVR / 36 de réputation,
      // mais la convocation exige désormais un club en D1 ou Élite. Les grandes
      // nations, qui en ont le plus, l'emportent donc largement — l'inverse de
      // la v9.9, où il fallait une nation de poids moyen. `sportif` reste
      // indispensable : sa réputation de départ (32) frôle la barre des 36.
      preset: { nationality: "fr", position: "att", origin: "sportif", lifestyle: "pro", entourage: "shark" },
    },
    triple: {
      label: "🎯 Chasser « Triplé mythique »",
      short: "Triplé mythique",
      rate: 0.0049,
      // Le poids CDM n'est plus élevé au carré en v10.3.1, mais reste dominant.
      // Attaquant devance nettement défenseur, contrairement à la v9.9.
      preset: { nationality: "fr", position: "att", origin: "quartier", lifestyle: "pro", entourage: "shark" },
    },
    goat: {
      label: "🐐 Chasser « Goat »",
      short: "Goat",
      rate: 0.00083,
      // Il faut 4 Ballons d'Or ET une Coupe du Monde. Le Ballon d'Or exige un
      // club d'élite européen (+2,2 pts contre +0,8 ailleurs) et un OVR ≥ 85 :
      // la France cumule le poids maximal (1,0), quatre clubs d'élite et le
      // continent qui paie. L'Argentine, malgré un poids CDM de 1,0, n'a aucun
      // club d'élite. Attaquant et milieu sont à égalité ; défenseur est éliminé.
      preset: { nationality: "fr", position: "att", origin: "quartier", lifestyle: "pro", entourage: "shark" },
    },
  };
  const HUNT_PERKS = [["scout", "Déjà repéré"], ["gifted", "Don précoce"]];

  // Listes embarquées (jeu v9.9) — remplacées par le catalogue live quand la
  // page du jeu en a publié un (d11Catalog), pour suivre les mises à jour.
  const FALLBACK_OPTIONS = {
    nationality: [
      ["fr", "France"], ["de", "Allemagne"], ["es", "Espagne"], ["it", "Italie"],
      ["en", "Angleterre"], ["br", "Brésil"], ["ar", "Argentine"], ["nl", "Pays-Bas"],
      ["pt", "Portugal"], ["be", "Belgique"], ["hr", "Croatie"], ["uy", "Uruguay"],
      ["ma", "Maroc"], ["mx", "Mexique"], ["co", "Colombie"], ["ch", "Suisse"],
      ["sn", "Sénégal"], ["tr", "Turquie"], ["cm", "Cameroun"], ["ci", "Côte d'Ivoire"],
      ["dz", "Algérie"], ["tn", "Tunisie"], ["no", "Norvège"], ["cd", "RDC"],
      ["gn", "Guinée"], ["bj", "Bénin"],
    ],
    position: [["att", "Attaquant"], ["mil", "Milieu"], ["def", "Défenseur"], ["gk", "Gardien"]],
    origin: [
      ["formation", "Centre de formation classique"], ["sportif", "Fils de sportif pro"],
      ["quartier", "Quartier populaire"], ["futsal", "Prodige du futsal"],
      ["tardif", "Révélé sur le tard"],
    ],
    lifestyle: [["pro", "Hygiène de pro"], ["balance", "Équilibré"], ["street", "La belle vie"]],
    entourage: [
      ["family", "Famille encadrante"], ["shark", "Agent ambitieux"],
      ["crew", "La bande du quartier"],
    ],
  };

  const CATALOG_KEYS = {
    nationality: "nationalities",
    position: "positions",
    origin: "origins",
    lifestyle: "lifestyles",
    entourage: "entourages",
  };

  const STATUS_LABELS = {
    idle: "inactif",
    running: "en cours",
    paused: "en pause",
    stalled: "bloqué",
    goal: "objectif atteint",
    hunt: "chasse au défi",
    "hunt-done": "défi débloqué",
    "waiting-user": "en attente d'une confirmation",
    background: "onglet en arrière-plan : en pause",
  };

  const coachToggle = document.getElementById("toggle");
  const apEnabled = document.getElementById("ap-enabled");
  const apLoop = document.getElementById("ap-loop");
  const apBackground = document.getElementById("ap-background");
  const apGoalEnabled = document.getElementById("ap-goal-enabled");
  const apGoalOvr = document.getElementById("ap-goal-ovr");
  const speedRow = document.getElementById("ap-speed");
  const statusEl = document.getElementById("ap-status");
  // Une entrée par cible de HUNT_META : le markup porte l'id `ap-hunt-<cible>`.
  const huntBtns = Object.fromEntries(
    Object.keys(HUNT_META).map((t) => [t, document.getElementById("ap-hunt-" + t)])
  );
  const huntWarn = document.getElementById("ap-hunt-warn");
  const huntStatusEl = document.getElementById("ap-hunt-status");
  const prefSelects = {
    nationality: document.getElementById("pref-nationality"),
    position: document.getElementById("pref-position"),
    origin: document.getElementById("pref-origin"),
    lifestyle: document.getElementById("pref-lifestyle"),
    entourage: document.getElementById("pref-entourage"),
  };

  let settings = AP_DEFAULTS;
  let catalog = null;
  let hunt = null;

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
      // Migration : la première version de la chasse n'avait qu'un booléen
      huntTarget: HUNT_META[s.huntTarget]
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

  function optionsFor(prefKey) {
    const live = catalog && catalog[CATALOG_KEYS[prefKey]];
    if (Array.isArray(live) && live.length) {
      return live.map((x) => [x.id, x.name]);
    }
    return FALLBACK_OPTIONS[prefKey];
  }

  function renderSelects() {
    for (const [prefKey, select] of Object.entries(prefSelects)) {
      const opts = optionsFor(prefKey);
      const current = settings.prefs[prefKey];
      select.innerHTML = "";
      let found = false;
      for (const [id, name] of opts) {
        const o = document.createElement("option");
        o.value = id;
        o.textContent = name;
        if (id === current) found = true;
        select.appendChild(o);
      }
      if (!found && current) {
        const o = document.createElement("option");
        o.value = current;
        o.textContent = "(inconnu) " + current;
        select.appendChild(o);
      }
      select.value = current;
    }
  }

  function renderControls() {
    apEnabled.checked = settings.enabled;
    apLoop.checked = settings.loop;
    apBackground.checked = settings.background;
    apGoalEnabled.checked = settings.goalEnabled;
    apGoalOvr.value = settings.goalOvr; // réécrit la valeur clampée
    speedRow.querySelectorAll("button").forEach((b) => {
      b.classList.toggle("active", b.dataset.speed === settings.speed);
    });
    renderHunt();
  }

  function renderHunt() {
    const active = settings.huntTarget;
    const meta = HUNT_META[active] || null;
    // La progression publiée par la page peut concerner l'autre cible : ne s'y
    // fier que si elle correspond à la chasse en cours.
    const h = hunt && (!hunt.target || hunt.target === active) ? hunt : null;
    const done = !!(h && h.badge);

    for (const [target, btn] of Object.entries(huntBtns)) {
      if (!btn) continue;
      const isActive = target === active;
      btn.classList.toggle("on", isActive);
      btn.disabled = done && isActive;
      btn.textContent = done && isActive
        ? "✔ Défi débloqué"
        : isActive ? "⏹ Arrêter la chasse" : HUNT_META[target].label;
    }

    if (!meta) {
      huntWarn.hidden = true;
      huntStatusEl.textContent = "chasse : inactive";
      huntStatusEl.className = "status";
      return;
    }
    if (done) {
      huntWarn.hidden = true;
      huntStatusEl.textContent = "chasse : « " + meta.short + " » débloqué 🎉";
      huntStatusEl.className = "status goal";
      return;
    }

    // Avertissements : les deux erreurs qui coûtent le plus cher.
    const problems = [];
    if (h && Array.isArray(h.perks)) {
      const missing = HUNT_PERKS.filter(([id]) => !h.perks.includes(id));
      if (missing.length) {
        const owned = h.owned || [];
        problems.push(
          "Perks à équiper : " +
            missing.map(([id, name]) => name + (owned.includes(id) ? "" : " (à acheter)")).join(", ") +
            "."
        );
      }
    }
    const off = Object.entries(meta.preset).filter(([k, v]) => settings.prefs[k] !== v);
    if (off.length) {
      problems.push("Profil modifié (" + off.length + " réglage" + (off.length > 1 ? "s" : "") +
        ") : recliquez le bouton pour restaurer le profil optimal.");
    }
    huntWarn.hidden = !problems.length;
    huntWarn.textContent = problems.join(" ");

    const n = h ? h.attempts : 0;
    let txt = meta.short + " · tentative " + (n + 1);
    if (h && h.flagged) txt += " · défi acquis, carrière à finir";
    else if (n > 0) txt += " · " + Math.round(100 * (1 - Math.pow(1 - meta.rate, n))) + " % de chances écoulées";
    huntStatusEl.textContent = "chasse : " + txt;
    huntStatusEl.className = "status " + (h && h.flagged ? "goal" : "running");
  }

  function renderStatus(status) {
    if (!settings.enabled) {
      statusEl.textContent = "statut : autopilote désactivé";
      statusEl.className = "status";
      return;
    }
    // Le statut est re-posté toutes les ~4 s par la page : au-delà de 30 s,
    // aucune page du jeu n'est ouverte.
    if (!status || !status.updatedAt || Date.now() - status.updatedAt > 30000) {
      statusEl.textContent = "statut : aucune page du jeu ouverte";
      statusEl.className = "status";
      return;
    }
    let txt = STATUS_LABELS[status.state] || status.state;
    if (status.detail && status.state !== "background") txt += " (" + status.detail + ")";
    if (status.goalOvr) {
      txt += " · OVR max carrière " + (status.goalPeak || 0) + "/" + status.goalOvr;
    }
    statusEl.textContent = "statut : " + txt;
    statusEl.className = "status " + status.state;
  }

  function refreshStatus() {
    chrome.storage.local.get(["d11AutopilotStatus", "d11HuntProgress"], (res) => {
      renderStatus(res.d11AutopilotStatus);
      hunt = res.d11HuntProgress || hunt;
      renderHunt();
    });
  }

  // Read-modify-write de l'objet réglages (loop/vitesse/prefs) : écriture
  // atomique, pas d'état partiel. `enabled` n'y transite JAMAIS — il a sa
  // propre clé, sinon un snapshot périmé pourrait ressusciter l'autopilote
  // juste après un kill switch depuis la page.
  function saveSettings(mutate) {
    chrome.storage.sync.get({ [AP_KEY]: AP_DEFAULTS }, (res) => {
      const s = normalizeSettings(res[AP_KEY]);
      mutate(s);
      // Liste blanche : `enabled` n'y transite jamais (clé dédiée). Tout nouveau
      // réglage DOIT être ajouté ici, sinon il est perdu à la prochaine écriture.
      const stored = {
        loop: s.loop, background: s.background, speed: s.speed,
        goalEnabled: s.goalEnabled, goalOvr: s.goalOvr,
        huntTarget: s.huntTarget, prefs: s.prefs,
      };
      s.enabled = settings.enabled;
      settings = s;
      chrome.storage.sync.set({ [AP_KEY]: stored });
      renderControls();
      renderSelects();
      refreshStatus();
    });
  }

  /* ----- hydrate ----- */

  chrome.storage.sync.get(
    { [COACH_KEY]: true, [AP_ENABLED_KEY]: false, [AP_KEY]: AP_DEFAULTS },
    (res) => {
      coachToggle.checked = res[COACH_KEY] !== false;
      settings = normalizeSettings(res[AP_KEY]);
      settings.enabled = res[AP_ENABLED_KEY] === true;
      renderControls();
      renderSelects();
      refreshStatus();
    }
  );

  chrome.storage.local.get(["d11Catalog", "d11HuntProgress"], (res) => {
    catalog = res.d11Catalog || null;
    hunt = res.d11HuntProgress || null;
    renderSelects();
    renderHunt();
  });

  /* ----- listeners ----- */

  coachToggle.addEventListener("change", () => {
    chrome.storage.sync.set({ [COACH_KEY]: coachToggle.checked });
  });

  apEnabled.addEventListener("change", () => {
    settings.enabled = apEnabled.checked;
    chrome.storage.sync.set({ [AP_ENABLED_KEY]: apEnabled.checked });
    refreshStatus();
  });

  // Un seul geste : profil optimal + relance auto + Turbo + chasse + autopilote.
  // `enabled` a sa propre clé (jamais dans l'objet réglages) — deux écritures.
  for (const [target, btn] of Object.entries(huntBtns)) {
    if (!btn) continue;
    btn.addEventListener("click", () => {
      const turningOn = settings.huntTarget !== target;
      saveSettings((s) => {
        s.huntTarget = turningOn ? target : "";
        if (turningOn) {
          s.loop = true;
          s.speed = "fast";
          s.prefs = { ...s.prefs, ...HUNT_META[target].preset };
        }
      });
      settings.enabled = turningOn;
      chrome.storage.sync.set({ [AP_ENABLED_KEY]: turningOn });
      renderControls();
      renderHunt();
    });
  }

  apLoop.addEventListener("change", () => {
    saveSettings((s) => { s.loop = apLoop.checked; });
  });

  apBackground.addEventListener("change", () => {
    saveSettings((s) => { s.background = apBackground.checked; });
  });

  apGoalEnabled.addEventListener("change", () => {
    saveSettings((s) => { s.goalEnabled = apGoalEnabled.checked; });
  });

  // `change` et non `input` : `input` spammerait chrome.storage.sync à chaque frappe
  apGoalOvr.addEventListener("change", () => {
    const n = Math.round(Number(apGoalOvr.value));
    saveSettings((s) => { s.goalOvr = Number.isFinite(n) ? n : AP_DEFAULTS.goalOvr; });
  });

  speedRow.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-speed]");
    if (!b) return;
    saveSettings((s) => { s.speed = b.dataset.speed; });
  });

  for (const [prefKey, select] of Object.entries(prefSelects)) {
    select.addEventListener("change", () => {
      saveSettings((s) => { s.prefs[prefKey] = select.value; });
    });
  }

  // Rafraîchissement live : changements venant de la pill en jeu, d'un autre
  // onglet, ou statut re-posté par la page pendant que le popup est ouvert.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync") {
      if (changes[COACH_KEY]) coachToggle.checked = changes[COACH_KEY].newValue !== false;
      if (changes[AP_ENABLED_KEY]) {
        settings.enabled = changes[AP_ENABLED_KEY].newValue === true;
        renderControls();
        refreshStatus();
      }
      if (changes[AP_KEY]) {
        const en = settings.enabled;
        settings = normalizeSettings(changes[AP_KEY].newValue);
        settings.enabled = en;
        renderControls();
        renderSelects();
        refreshStatus();
      }
    }
    if (area === "local") {
      if (changes.d11Catalog) {
        catalog = changes.d11Catalog.newValue || null;
        renderSelects();
      }
      if (changes.d11AutopilotStatus) renderStatus(changes.d11AutopilotStatus.newValue);
      if (changes.d11HuntProgress) {
        hunt = changes.d11HuntProgress.newValue || null;
        renderHunt();
      }
    }
  });

  setInterval(refreshStatus, 5000);
})();
