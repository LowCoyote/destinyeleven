(() => {
  "use strict";

  // Références natives capturées avant toute chose. Le mode turbo remplace
  // window.setTimeout pendant les clics : ces alias garantissent que les
  // timers de l'extension ne sont JAMAIS accélérés par son propre patch.
  const nSetTimeout = window.setTimeout;
  const nClearTimeout = window.clearTimeout;
  const nSetInterval = window.setInterval;
  const nClearInterval = window.clearInterval;
  const setT = (fn, ms) => nSetTimeout.call(window, fn, ms);
  const clearT = (id) => nClearTimeout.call(window, id);
  const setI = (fn, ms) => nSetInterval.call(window, fn, ms);
  const clearI = (id) => nClearInterval.call(window, id);

  const SAVE_KEY = "destinyEleven_current";
  const SAVE_SECRET = "d11·5c3n3·k3y·v1·2026";
  const FLAG = "d11_coach_enabled";
  const AP_MIRROR = "d11_autopilot_settings";
  const GOAL_MIRROR = "d11_autopilot_goal";
  const HUNT_MIRROR = "d11_hunt_state";
  const PROGRESS_KEY = "destinDeChampion_progress"; // JSON clair, écrit par le jeu
  const LEVEL_RANK = { regional: 0, d2: 1, d1: 2, elite: 3 };

  /* ----- chasse aux défis -------------------------------------------------
   * Chaque cible décrit un badge et la façon dont l'autopilote doit dévier de
   * sa politique « maximiser la carrière » pour l'obtenir. Tous les chiffres
   * ci-dessous sont mesurés en simulant le vrai moteur du jeu (v9.9).
   *
   * « Premier de cordée » (early_cap) : le flag n'est posé qu'à un seul endroit,
   * dans Engine.advanceYear, si la convocation en A tombe à 17 ou 18 ans — il
   * faut y être à OVR ~78-81 ET réputation ~53-58. Deux conséquences :
   *   1. le fx `natCall` (événement « le sélectionneur appelle », dès OVR 66 /
   *      rép. 35) rend `natTeam.active` vrai SANS poser le flag, et le contrôle
   *      qui le pose exige `!natTeam.active` → accepter tue le défi pour de bon ;
   *   2. passé 19 ans sans le flag, la carrière ne peut plus rien donner.
   * D'où : refus de natCall puis abandon dès 19 ans. 487 saisons jouées par
   * badge, contre 4 002 en bouclant des carrières entières (×8,2 moins de clics).
   *
   * « Triplé mythique » (triple) : championnat + Coupe des Champions + Coupe du
   * Monde la MÊME saison. La CDM n'a lieu que les années ≡ 2 (mod 4), donc aux
   * âges 16, 20, 24, 28, 32, 36, 40 — et 94 % de la probabilité se joue à partir
   * de 28 ans, dont 47 % aux Mondiaux de 36 et 40 ans. Le levier dominant est
   * donc de NE PAS raccrocher à 34 ans : jouer jusqu'à 40 vaut ×1,9. Ici aucune
   * règle d'abandon précoce n'aide (mesuré) — les carrières mal parties finissent
   * par rapporter, on les joue donc jusqu'au bout. ~1 réussite / 265 carrières. */
  const HUNT_TARGETS = {
    early_cap: { badge: "early_cap", deadlineAge: 19, blocksNatCall: true, playUntil: 0 },
    // playUntil : âge jusqu'auquel refuser la retraite (dernier Mondial à 40 ans),
    // puis raccrocher — les saisons 41-42 ne contiennent aucune CDM.
    triple: { badge: "triple", deadlineAge: 0, blocksNatCall: false, playUntil: 40 },
  };
  // Plancher entre deux abandons (un abandon = un rechargement de page). Un
  // emballement est déjà structurellement impossible — après le reload la
  // sauvegarde n'existe plus, donc plus aucune carrière trop âgée à abandonner —
  // ceci ne couvre que le cas pathologique d'une sauvegarde qui ne s'effacerait pas.
  const HUNT_ABANDON_FLOOR = 1500;
  // Coupe des Champions : le pays du club multiplie la chance de la gagner.
  // 1 partout, sauf ces deux-là — un club d'élite portugais ou néerlandais
  // divise par ~3 la seule composante déjà la plus rare du triplé.
  const CONT_MULT = { pt: 0.3, nl: 0.35 };
  const isWcYear = (year) => Number(year) % 4 === 2;

  const TURBO_CAP = 10; // plafond appliqué aux temporisations du jeu
  const TURBO_MAX = 999; // au-delà : intact (1000 = revokeObjectURL, 2500 = libellé)

  const TRAIT_BONUS = {
    clutch: 14,
    ironman: 12,
    genius: 16,
    leader: 10,
    showman: 6,
    loyal: 4,
    zen: 5,
    mercenary: 3,
    party: -8,
    glass: -14,
  };

  const TROPHY_BONUS = {
    worldCup: 20,
    ballon: 18,
    continental: 9,
    league: 4,
    cup: 2,
    goldenBoot: 5,
  };

  const AP_DEFAULTS = {
    enabled: false,
    loop: false,
    background: false,
    speed: "normal",
    goalEnabled: false,
    goalOvr: 90,
    huntTarget: "", // "" | "early_cap" | "triple"
    prefs: {
      nationality: "fr",
      position: "att",
      origin: "formation",
      lifestyle: "pro",
      entourage: "family",
    },
  };

  // Fallback si les globales du jeu disparaissent (mise à jour) : id → nom affiché
  const BUNDLED_NAMES = {
    nationality: {
      fr: "France", de: "Allemagne", es: "Espagne", it: "Italie", en: "Angleterre",
      br: "Brésil", ar: "Argentine", nl: "Pays-Bas", pt: "Portugal", be: "Belgique",
      hr: "Croatie", uy: "Uruguay", ma: "Maroc", mx: "Mexique", co: "Colombie",
      ch: "Suisse", sn: "Sénégal", tr: "Turquie", cm: "Cameroun", ci: "Côte d'Ivoire",
      dz: "Algérie", tn: "Tunisie", no: "Norvège", cd: "RDC", gn: "Guinée", bj: "Bénin",
    },
    position: { att: "Attaquant", mil: "Milieu", def: "Défenseur", gk: "Gardien" },
    origin: {
      formation: "Centre de formation classique", sportif: "Fils de sportif pro",
      quartier: "Quartier populaire", futsal: "Prodige du futsal", tardif: "Révélé sur le tard",
    },
    lifestyle: { pro: "Hygiène de pro", balance: "Équilibré", street: "La belle vie" },
    entourage: { family: "Famille encadrante", shark: "Agent ambitieux", crew: "La bande du quartier" },
  };

  const SETUP_STEPS = {
    "screen-nationality": { list: "#nationality-grid", sel: ".nat-card", global: "NATIONALITIES", pref: "nationality" },
    "screen-position": { list: "#position-list", sel: ".origin-card", global: "POSITIONS", pref: "position" },
    "screen-origin": { list: "#origin-list", sel: ".origin-card", global: "ORIGINS", pref: "origin" },
    "screen-lifestyle": { list: "#lifestyle-list", sel: ".origin-card", global: "LIFESTYLES", pref: "lifestyle" },
    "screen-entourage": { list: "#entourage-list", sel: ".origin-card", global: "ENTOURAGES", pref: "entourage" },
    "screen-academy": { list: "#academy-list", sel: ".origin-card", global: null, pref: null },
  };

  // Table de cadence : source de vérité unique. `slow` et `normal` reprennent
  // à l'identique les littéraux qui étaient dispersés dans le code.
  const AP_SPEEDS = {
    slow: {
      base: 2600, jit: 900, debounce: 60, floor: 450, retry: 300, retryMax: 8,
      watchBase: 6000, watchStep: 4000, finalBase: 6000, finalJit: 3000,
      politeMs: 5000, politeAdd: 2000, burst: 80, pumpMs: 1000,
    },
    normal: {
      base: 1400, jit: 600, debounce: 60, floor: 450, retry: 300, retryMax: 8,
      watchBase: 6000, watchStep: 4000, finalBase: 6000, finalJit: 3000,
      politeMs: 5000, politeAdd: 2000, burst: 80, pumpMs: 1000,
    },
    // Turbo : les temporisations du jeu sont plafonnées à TURBO_CAP pendant nos
    // clics, donc la cadence utile descend à ~50 ms. `floor` reste le vrai
    // garde-fou de débit ; `retry` × `retryMax` couvre un moment clé non patché.
    fast: {
      base: 25, jit: 20, debounce: 10, floor: 30, retry: 40, retryMax: 30,
      watchBase: 1200, watchStep: 800, finalBase: 1200, finalJit: 600,
      politeMs: 1500, politeAdd: 300, burst: 1800, pumpMs: 50,
    },
  };

  function apSp() {
    return AP_SPEEDS[AP.settings.speed] || AP_SPEEDS.normal;
  }

  let enabled = true;
  let lastSig = "";
  let pillEl = null;

  try {
    enabled = localStorage.getItem(FLAG) !== "0";
  } catch (_) {}

  window.addEventListener("d11-coach-toggle", (e) => {
    enabled = !!(e.detail && e.detail.enabled);
    if (!enabled) clearAnnotations();
    updatePill();
    if (enabled) annotateSoon();
  });

  /* ---------------- save decode (same as game.js) ---------------- */

  function seedFromSecret() {
    let s = 0;
    for (let i = 0; i < 0x15; i++) {
      s = (Math.imul(s, 0x83) + SAVE_SECRET.charCodeAt(i)) | 0;
    }
    return s >>> 0 || 1;
  }

  function hmacLike(payload) {
    const seed = seedFromSecret();
    const str = payload + SAVE_SECRET;
    let a = 0xdeadbeef ^ seed;
    let b = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      a = Math.imul(a ^ c, 0x9e3779b1);
      b = Math.imul(b ^ c, 0x5f356495);
    }
    a = Math.imul(a ^ (a >>> 16), 0x85ebca6b) ^ Math.imul(b ^ (b >>> 13), 0xc2b2ae35);
    b = Math.imul(b ^ (b >>> 16), 0x85ebca6b) ^ Math.imul(a ^ (a >>> 13), 0xc2b2ae35);
    return (0x100000000 * (0x1fffff & b) + (a >>> 0)).toString(36);
  }

  function xorCipher(text) {
    let state = seedFromSecret();
    let out = "";
    for (let i = 0; i < text.length; i++) {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      out += String.fromCharCode(text.charCodeAt(i) ^ (((t ^ (t >>> 14)) >>> 0) & 0xff));
    }
    return out;
  }

  function decodeSave(raw) {
    if (raw == null) return null;
    if (raw.slice(0, 3) === "v1.") {
      try {
        const dot = raw.indexOf(".", 3);
        const mac = raw.slice(3, dot);
        const body = decodeURIComponent(escape(xorCipher(atob(raw.slice(dot + 1)))));
        if (hmacLike(body) !== mac) return null;
        return JSON.parse(body);
      } catch (_) {
        return null;
      }
    }
    try {
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  // Mémoïsée sur le texte chiffré brut : un décodage coûte 0,3–2 ms (xorCipher +
  // hmacLike char-par-char), or la sonde d'OVR et analyzeCard appellent ceci à
  // chaque tick. ⚠ L'objet retourné est PARTAGÉ — les appelants ne doivent que lire.
  let careerMemo = { raw: null, val: null };

  function getCareer() {
    let raw = null;
    try {
      raw = localStorage.getItem(SAVE_KEY);
    } catch (_) {}
    if (raw === careerMemo.raw) return careerMemo.val;
    let val = null;
    try {
      const blob = decodeSave(raw);
      if (blob && blob.v === 1 && blob.g) val = blob.g;
    } catch (_) {}
    careerMemo = { raw, val };
    return val;
  }

  /* ---------------- scoring ---------------- */

  function Engine() {
    return window.Engine;
  }

  function careerFxScore(fx) {
    if (!fx) return 0;
    const E = Engine();
    let score = 0;

    // Stats → peak OVR (weights mirror Engine.ovr)
    score += 1.0 * (0.4 * (fx.t || 0) + 0.25 * (fx.p || 0) + 0.2 * (fx.m || 0) + 0.15 * (fx.c || 0));
    score += 0.45 * (fx.rep || 0);

    // Soft long-term helpers (form/moral help seasons → trophies)
    score += 0.35 * (fx.form || 0);
    score += 0.25 * (fx.mor || 0);
    score += 0.2 * (fx.dis || 0);
    score += 0.25 * (fx.coach || 0);
    score += 0.2 * (fx.team || 0);
    score += 0.05 * (fx.money || 0);

    if (fx.trophy) score += TROPHY_BONUS[fx.trophy] || 8;
    if (fx.award) score += 3;
    // En chasse, une convocation « ordinaire » condamne le défi : le flag
    // early_cap ne se pose que via Engine.advanceYear, qui exige !natTeam.active.
    if (fx.natCall) score += HUNT.blockNatCall ? -400 : 10;
    // En chasse du triplé, la sélection est la porte d'entrée de la Coupe du
    // Monde : y renoncer ferme définitivement le défi.
    if (fx.natRetire) score -= HUNT.playUntil ? 200 : 6;
    if (fx.retire) score -= 40;
    if (fx.end) score -= 1000;
    if (fx.inj) score -= 2.5 * fx.inj;
    if (fx.ban) score -= 1.5 * fx.ban;
    if (fx.pot) score += 2.5 * fx.pot;

    if (fx.trait) {
      score += TRAIT_BONUS[fx.trait] != null ? TRAIT_BONUS[fx.trait] : 6;
      // `clutch` pèse deux fois sur un titre mondial : +0,15 sur le poids
      // « champion » du tirage de la CDM et +0,08 sur la finale au penalty.
      if (fx.trait === "clutch" && HUNT.playUntil) score += 20;
    }
    if (fx.flag) score += 4;
    // `wc_fresh` (« se préserver pour le Mondial ») : +0,1 sur le facteur CDM,
    // mais consommé dès le Mondial suivant — ne vaut rien hors année de CDM.
    if (fx.flag === "wc_fresh" && HUNT.playUntil && HUNT.wcYear) score += 20;
    if (fx.clearFlag) score += 1;
    if (fx.archetype) score += 8;
    if (fx.salaryMult && fx.salaryMult > 1) score += 2 * (fx.salaryMult - 1);
    if (fx.clubBoost) score += 3;
    if (fx.sched) score += 5;

    if (fx.transfer) {
      const lvl = fx.transfer.toLevel || (fx.transfer.direct && fx.transfer.toLevel);
      if (lvl && LEVEL_RANK[lvl] != null) score += 6 * LEVEL_RANK[lvl];
      else score += 4;
      if (fx.transfer.direct) score += 3;
    }
    if (fx.loan) score += 5;

    // Blend a bit of engine netImpact for consistency
    if (E && typeof E.netImpact === "function") {
      score += 0.35 * E.netImpact(fx);
    }

    return score;
  }

  function scoreOption(option) {
    const outcomes = option.outcomes || [];
    if (!outcomes.length) return { ev: 0, worst: 0, endP: 0, tone: "neutral" };

    let totalW = 0;
    for (const o of outcomes) totalW += o.weight || 1;
    if (!totalW) totalW = outcomes.length;

    let ev = 0;
    let worst = Infinity;
    let endP = 0;
    let greatP = 0;

    for (const o of outcomes) {
      const w = (o.weight || 1) / totalW;
      const fx = o.fx || {};
      const s = careerFxScore(fx);
      ev += w * s;
      if (s < worst) worst = s;
      if (fx.end) endP += w;
      if (fx.trophy || fx.natCall || s >= 9) greatP += w;
    }

    let tone = "neutral";
    if (endP > 0.05) tone = "risk";
    else if (ev >= 9 || greatP >= 0.4) tone = "great";
    else if (ev >= 3) tone = "good";
    else if (ev <= -12) tone = "terrible";
    else if (ev <= -3) tone = "bad";

    return { ev, worst: worst === Infinity ? 0 : worst, endP, tone };
  }

  function pickBest(scored) {
    let best = null;
    for (const s of scored) {
      if (!best) {
        best = s;
        continue;
      }
      if (s.ev > best.ev + 0.05) best = s;
      else if (Math.abs(s.ev - best.ev) <= 0.05 && s.worst > best.worst) best = s;
    }
    return best;
  }

  /* ---------------- event matching ---------------- */

  function normalizeText(s) {
    return String(s || "")
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function buttonLabel(btn) {
    const clone = btn.cloneNode(true);
    clone.querySelectorAll(".opt-hint, .d11-coach-meta, .d11-coach-badge").forEach((n) => n.remove());
    return normalizeText(clone.textContent);
  }

  function findEventByButtons(buttons) {
    const events = typeof EVENTS !== "undefined" ? EVENTS : null;
    if (!events || !events.length) return null;

    const labels = buttons.map(buttonLabel).filter(Boolean);
    if (!labels.length) return null;

    let best = null;
    let bestScore = 0;

    for (const ev of events) {
      const opts = ev.options || [];
      if (!opts.length) continue;
      const optLabels = opts.map((o) => normalizeText(o.label));
      let hits = 0;
      for (const l of labels) {
        if (optLabels.some((ol) => ol === l || ol.includes(l) || l.includes(ol))) hits++;
      }
      const score = hits / Math.max(labels.length, optLabels.length);
      if (hits >= Math.min(2, labels.length) && score > bestScore) {
        bestScore = score;
        best = ev;
      } else if (hits === labels.length && hits > 0 && score >= bestScore) {
        bestScore = score;
        best = ev;
      }
    }

    // single-option / weak match fallback: require all visible labels present
    if (!best) {
      for (const ev of events) {
        const optLabels = (ev.options || []).map((o) => normalizeText(o.label));
        if (labels.every((l) => optLabels.some((ol) => ol === l))) {
          best = ev;
          break;
        }
      }
    }
    return best;
  }

  function findKeyMomentOptions(buttons) {
    const KM = typeof KEY_MOMENTS !== "undefined" ? KEY_MOMENTS : null;
    if (!KM) return null;
    const labels = buttons.map(buttonLabel);
    const ids = buttons.map((b) => b.dataset.km).filter(Boolean);

    function walk(node, out) {
      if (!node) return;
      if (Array.isArray(node)) {
        node.forEach((n) => walk(n, out));
        return;
      }
      if (node.options) out.push(node);
      for (const k of Object.keys(node)) {
        if (k === "options") continue;
        const v = node[k];
        if (v && typeof v === "object") walk(v, out);
      }
    }

    const moments = [];
    walk(KM, moments);

    for (const m of moments) {
      const opts = m.options || [];
      if (ids.length && ids.every((id) => opts.some((o) => o.id === id))) return opts;
      const optLabels = opts.map((o) => normalizeText(o.label));
      if (labels.length && labels.every((l) => optLabels.some((ol) => ol === l || ol.includes(l)))) {
        return opts;
      }
    }
    return null;
  }

  function estimateKeyMomentSuccess(opt, career) {
    let p = opt.base != null ? opt.base : 0.5;
    if (career && Engine()) {
      const E = Engine();
      const ovr = E.ovr(career);
      if (career.position && career.position.id === "gk") {
        p += (career.stats.m - 60) / 300;
      } else {
        p += (career.stats.t - 70) / 350;
      }
      p += (career.form - 60) / 500;
      if (E.hasTrait && E.hasTrait(career, "clutch")) p += 0.08;
      // ovr soft nudge
      p += (ovr - 70) / 400;
    }
    return Math.max(0.15, Math.min(0.92, p));
  }

  function scoreKeyMomentOption(opt, career) {
    const p = estimateKeyMomentSuccess(opt, career);
    // Decisive moments (CDM, coupe…) : succès très valorisé pour le score de carrière
    const winScore =
      careerFxScore({ rep: opt.repWin || 2, trait: opt.traitWin }) + 12;
    const failScore = careerFxScore({ rep: opt.repFail || -2 });
    const ev = p * winScore + (1 - p) * failScore;
    return {
      ev,
      worst: failScore,
      endP: 0,
      tone: p >= 0.6 ? "good" : p >= 0.45 ? "neutral" : "risk",
      p,
    };
  }

  /* ---------------- mercato / loan / retire ---------------- */

  function parseLevelText(t) {
    t = normalizeText(t);
    if (t.includes("élite") || t.includes("elite")) return "elite";
    if (t.includes("d1") || t.includes("première")) return "d1";
    if (t.includes("d2") || t.includes("deuxième")) return "d2";
    if (t.includes("rég") || t.includes("reg")) return "regional";
    if (t.includes("exotique") || t.includes("💰")) return "elite"; // exotic = high money, treat as elite-ish
    return null;
  }

  function parseLevelFromHint(btn) {
    const hint = btn.querySelector(".opt-hint");
    return parseLevelText(hint ? hint.textContent : "");
  }

  // Le bouton d'offre contient le nom du club en clair : on le retrouve dans la
  // table CLUBS du jeu (accessible, on tourne dans le monde MAIN) pour connaître
  // son pays. Le nom le plus long gagne — « Milan » est un préfixe d'autres noms.
  function clubCountryFromButton(btn) {
    const clubs = typeof CLUBS !== "undefined" ? CLUBS : null;
    if (!clubs) return null;
    const txt = normalizeText(btn.textContent);
    let best = null;
    for (const c of clubs) {
      const name = normalizeText(c.name);
      if (!name || !txt.includes(name)) continue;
      if (!best || name.length > normalizeText(best.name).length) best = c;
    }
    return best ? best.countryId : null;
  }

  function scoreMercatoButton(btn, career) {
    // En chasse du triplé, l'âge de retraite est LE levier : 94 % de la
    // probabilité se joue à partir de 28 ans et 47 % aux Mondiaux de 36 et
    // 40 ans. Jouer jusqu'à 40 au lieu de raccrocher à 34 vaut ×1,9. Passé le
    // dernier Mondial, on raccroche : les saisons 41-42 ne rapportent rien.
    if (HUNT.playUntil && career && typeof career.age === "number") {
      if (btn.id === "btn-continue-career") {
        const ev = career.age < HUNT.playUntil ? 200 : -50;
        return { ev, worst: ev, endP: 0, tone: ev > 0 ? "great" : "bad" };
      }
      if (btn.id === "btn-retire-now") {
        const ev = career.age >= HUNT.playUntil ? 60 : -200;
        return { ev, worst: ev, endP: 0, tone: ev > 0 ? "good" : "bad" };
      }
    }
    if (btn.id === "btn-continue-career") {
      const age = career ? career.age : 32;
      const ovr = career && Engine() ? Engine().ovr(career) : 70;
      const peak = career ? career.peakOvr || ovr : ovr;
      // Continue while still young or still near peak
      const ev = age <= 34 || ovr >= peak - 3 ? 25 - Math.max(0, age - 30) : -5;
      return { ev, worst: ev, endP: 0, tone: ev > 0 ? "good" : "bad" };
    }
    if (btn.id === "btn-retire-now") {
      const age = career ? career.age : 35;
      const ev = age >= 36 ? 8 : age >= 34 ? 0 : -20;
      return { ev, worst: ev, endP: 0, tone: ev >= 0 ? "neutral" : "bad" };
    }

    if (btn.dataset.stay === "1") {
      const curLvl = career && career.club ? LEVEL_RANK[career.club.level] || 0 : 1;
      // Staying is fine if already elite / solid
      return { ev: 4 + curLvl * 2, worst: 0, endP: 0, tone: "neutral" };
    }

    const lvl = parseLevelFromHint(btn);
    const rank = lvl != null ? LEVEL_RANK[lvl] : 1;
    const curRank =
      career && career.club ? LEVEL_RANK[career.club.level] || 0 : 0;
    const text = normalizeText(btn.textContent);
    const isLoan = text.includes("prêt") || text.includes("pret");
    const salaryMatch = btn.textContent.match(/([\d.,]+)\s*M€/);
    let salary = 0;
    if (salaryMatch) salary = parseFloat(salaryMatch[1].replace(",", ".")) || 0;

    let ev = rank * 8 + salary * 0.4;
    if (rank > curRank) ev += 10 * (rank - curRank);
    if (rank < curRank) ev -= 12 * (curRank - rank);
    if (isLoan) {
      // Loans good for young / low playing time proxies
      const age = career ? career.age : 20;
      ev += age <= 21 ? 8 : age <= 23 ? 4 : -2;
      if (rank >= curRank) ev += 3;
    }
    // Exotic money bump already in hint
    if (normalizeText((btn.querySelector(".opt-hint") || {}).textContent || "").includes("exotique")) {
      ev += 2; // money, but visibility mixed
    }
    // Chasse au triplé : à niveau égal, fuir le Portugal et les Pays-Bas, dont
    // les clubs d'élite voient leur chance de Coupe des Champions divisée par ~3.
    if (HUNT.playUntil) {
      const mult = CONT_MULT[clubCountryFromButton(btn)];
      if (mult != null) ev -= 14 * (1 - mult);
    }

    return {
      ev,
      worst: ev - 4,
      endP: 0,
      tone: rank > curRank ? "great" : rank < curRank ? "bad" : "good",
    };
  }

  /* ---------------- card analysis (shared coach / autopilot) ---------------- */

  // Signature invariante aux annotations coach : texte de carte + boutons,
  // calculée sur un clone débarrassé des nœuds/classes injectés.
  function cardSignature(card) {
    const clone = card.cloneNode(true);
    clone.querySelectorAll(".d11-coach-meta, .d11-coach-badge").forEach((n) => n.remove());
    clone.querySelectorAll(".d11-coach-best, .d11-coach-scored").forEach((b) => {
      b.classList.remove("d11-coach-best", "d11-coach-scored");
    });
    const btns = [...clone.querySelectorAll("button")];
    return (
      normalizeText(clone.textContent).slice(0, 300) +
      "␞" +
      btns.map((b) => b.outerHTML).join("|")
    ).slice(0, 1100);
  }

  let lastAnalysis = null;

  function getAnalysis() {
    const card = document.getElementById("game-card");
    if (!card) {
      lastAnalysis = null;
      return null;
    }
    const sig = cardSignature(card);
    // Fraîcheur du mémo : le jeu peut remplacer le DOM par un contenu
    // identique (même sig) — ne jamais garder des boutons détachés.
    if (
      lastAnalysis &&
      lastAnalysis.sig === sig &&
      lastAnalysis.card === card &&
      lastAnalysis.buttons.every((b) => b.isConnected)
    ) {
      return lastAnalysis;
    }
    lastAnalysis = analyzeCard(card, sig);
    return lastAnalysis;
  }

  function analyzeCard(card, sig) {
    const buttons = [...card.querySelectorAll(".opt-btn")].filter(
      (b) => !b.disabled && !b.classList.contains("thinking")
    );

    if (!buttons.length) {
      // Cartes « continuer » : #btn-next, #btn-wc, tout bouton seul de la carte
      // (class .btn btn-secondary — jamais vues par le pipeline .opt-btn)
      const cont = [...card.querySelectorAll("button")].filter(
        (b) => !b.disabled && !b.classList.contains("thinking")
      );
      if (!cont.length) return null;
      const target = cont.find((b) => b.id === "btn-next") || cont[0];
      return { card, sig, buttons: cont, scored: null, best: { btn: target }, kind: "continue" };
    }

    const career = getCareer();
    let scored = [];
    let kind = "event";

    const isEvent = buttons.some((b) => b.dataset.opt != null && b.dataset.opt !== "");
    const isKm = buttons.some((b) => b.dataset.km);
    const isOffer =
      buttons.some((b) => b.dataset.offer != null || b.dataset.stay === "1") ||
      buttons.some((b) => b.id === "btn-continue-career" || b.id === "btn-retire-now");

    if (isEvent && Engine() && typeof EVENTS !== "undefined") {
      const ev = findEventByButtons(buttons);
      if (ev) {
        for (const btn of buttons) {
          const idx = Number(btn.dataset.opt);
          const opt = ev.options[idx];
          if (!opt) {
            scored.push({ btn, ev: -999, worst: -999, endP: 0, tone: "neutral" });
            continue;
          }
          if (career && Engine().optionEligible && !Engine().optionEligible(career, opt)) {
            scored.push({ btn, ev: -999, worst: -999, endP: 0, tone: "bad" });
            continue;
          }
          const s = scoreOption(opt);
          scored.push({ btn, ...s });
        }
      }
      // Garde basse confiance : si tout est à -999 (mauvais match d'événement /
      // toutes options inéligibles), ne pas cliquer aveuglément — heuristique.
      if (scored.length && scored.every((s) => s.ev <= -900)) {
        console.warn("[Coach D11] match d'événement peu fiable, repli heuristique");
        scored = [];
      }
    }

    if (!scored.length && isKm) {
      kind = "km";
      const opts = findKeyMomentOptions(buttons);
      for (const btn of buttons) {
        let opt = null;
        if (opts) {
          opt = opts.find((o) => o.id === btn.dataset.km) ||
            opts.find((o) => normalizeText(o.label) === buttonLabel(btn));
        }
        if (!opt) {
          // Heuristic from hint alone
          const hint = normalizeText((btn.querySelector(".opt-hint") || {}).textContent || "");
          const base = hint.includes("sûr") || hint.includes("sur") || hint.includes("froid") || hint.includes("patient")
            ? 0.7
            : hint.includes("légendaire") || hint.includes("folie")
              ? 0.4
              : 0.55;
          const s = scoreKeyMomentOption({ base, label: buttonLabel(btn) }, career);
          scored.push({ btn, ...s });
        } else {
          scored.push({ btn, ...scoreKeyMomentOption(opt, career) });
        }
      }
    }

    if (!scored.length && isOffer) {
      kind = "offer";
      for (const btn of buttons) {
        scored.push({ btn, ...scoreMercatoButton(btn, career) });
      }
    }

    // Fallback: if still nothing, try event match anyway
    if (!scored.length) {
      kind = "event";
      const ev = findEventByButtons(buttons);
      if (ev) {
        for (const btn of buttons) {
          const label = buttonLabel(btn);
          const opt =
            (btn.dataset.opt != null && ev.options[Number(btn.dataset.opt)]) ||
            ev.options.find((o) => normalizeText(o.label) === label);
          if (opt) scored.push({ btn, ...scoreOption(opt) });
          else scored.push({ btn, ...scoreMercatoButton(btn, career) });
        }
      } else {
        kind = "offer";
        for (const btn of buttons) {
          scored.push({ btn, ...scoreMercatoButton(btn, career) });
        }
      }
    }

    if (!scored.length) return null;

    return { card, sig, buttons, scored, best: pickBest(scored), kind };
  }

  /* ---------------- coach UI ---------------- */

  function clearAnnotations() {
    document.querySelectorAll(".d11-coach-meta, .d11-coach-badge").forEach((n) => n.remove());
    document.querySelectorAll(".opt-btn.d11-coach-best, .opt-btn.d11-coach-scored").forEach((b) => {
      b.classList.remove("d11-coach-best", "d11-coach-scored");
    });
    lastSig = "";
  }

  function fmtEv(n) {
    const v = Math.round(n * 10) / 10;
    return (v >= 0 ? "+" : "") + v;
  }

  function annotateButtons(buttons, scores, best) {
    buttons.forEach((btn, i) => {
      const s = scores[i];
      if (!s) return;
      btn.classList.add("d11-coach-scored");
      if (best && btn === best.btn) {
        btn.classList.add("d11-coach-best");
        if (!btn.querySelector(".d11-coach-badge")) {
          const badge = document.createElement("span");
          badge.className = "d11-coach-badge";
          badge.textContent = "MEILLEUR";
          btn.prepend(badge);
        }
      }
      if (!btn.querySelector(".d11-coach-meta")) {
        const meta = document.createElement("span");
        meta.className = "d11-coach-meta tone-" + s.tone;
        let txt = "EV " + fmtEv(s.ev);
        if (s.endP > 0.01) txt += " · risque fin " + Math.round(s.endP * 100) + "%";
        else if (s.p != null) txt += " · succès ~" + Math.round(s.p * 100) + "%";
        meta.textContent = txt;
        btn.appendChild(meta);
      }
    });
  }

  function ensurePill() {
    if (pillEl && document.body.contains(pillEl)) return pillEl;
    pillEl = document.createElement("button");
    pillEl.type = "button";
    pillEl.id = "d11-coach-pill";
    pillEl.addEventListener("click", () => {
      enabled = !enabled;
      try {
        localStorage.setItem(FLAG, enabled ? "1" : "0");
      } catch (_) {}
      window.dispatchEvent(
        new CustomEvent("d11-coach-toggle", { detail: { enabled } })
      );
      // Notify extension storage via custom bridge event for popup sync
      window.postMessage({ type: "d11-coach-set", enabled }, "*");
      if (!enabled) clearAnnotations();
      else annotateSoon();
      updatePill();
    });
    document.body.appendChild(pillEl);
    updatePill();
    return pillEl;
  }

  function updatePill() {
    if (!pillEl) return;
    const onGame = !!document.querySelector("#screen-game.active");
    pillEl.hidden = !onGame;
    pillEl.classList.toggle("off", !enabled);
    pillEl.textContent = enabled ? "Coach D11 · ON" : "Coach D11 · OFF";
  }

  function annotateCard() {
    updatePill();
    if (!enabled && !AP.settings.enabled) return;

    const a = getAnalysis();
    if (!a || !enabled) return;
    if (a.kind === "continue") return; // pas de badge MEILLEUR sur un « Continuer » seul

    if (a.sig === lastSig && a.card.querySelector(".d11-coach-badge")) return;

    // Fresh card — wipe previous meta if DOM was reused oddly
    a.card.querySelectorAll(".d11-coach-meta, .d11-coach-badge").forEach((n) => n.remove());
    a.buttons.forEach((b) => b.classList.remove("d11-coach-best", "d11-coach-scored"));

    annotateButtons(
      a.scored.map((s) => s.btn),
      a.scored,
      a.best
    );
    lastSig = a.sig;
  }

  /* ---------------- autopilot ---------------- */

  const AP = {
    settings: AP_DEFAULTS,
    pending: null, // { sig, screenId, timer, delay }
    lastClickSig: "",
    lastClickAt: 0,
    lastScreenId: "",
    clicksLog: [],
    fireRetries: 0,
    stalled: false,
    lastUserPointerAt: 0,
    watch: null, // { sig, tries }
    watchTimer: null,
    watchAt: 0,
    autoPillEl: null,
    lockState: "none", // none | pending | held | denied
    status: { state: "idle", detail: "" },
    lastStatusPostAt: 0,
    goal: null, // { peak, age } — pic d'OVR de la carrière en cours
    orphan: false, // extension rechargée : plus de lien avec le popup
  };

  const HUNT = {
    // Relus à chaque tick par le scoring. Tous neutres hors chasse → la
    // politique normale du coach est alors inchangée.
    blockNatCall: false, // refuser natCall tant que « Premier de cordée » est jouable
    wcYear: false,       // année de Coupe du Monde : « se préserver » devient utile
    playUntil: 0,        // âge jusqu'auquel refuser la retraite (0 = politique normale)
    done: false, // badge présent dans la progression du jeu : plus rien à chasser
    flagged: false, // objectif déjà atteint sur la carrière en cours
    abandons: 0,      // carrières abandonnées par la chasse (fenêtre fermée)
    baseCareers: 0,   // `careersPlayed` du jeu au démarrage de la chasse
    lastAbandonAt: 0,
    lastPostAt: 0,
  };

  const huntSpec = () => HUNT_TARGETS[AP.settings.huntTarget] || null;

  function normalizeApSettings(raw) {
    const s = raw && typeof raw === "object" ? raw : {};
    const p = s.prefs && typeof s.prefs === "object" ? s.prefs : {};
    const d = AP_DEFAULTS;
    return {
      enabled: s.enabled === true,
      loop: s.loop === true,
      background: s.background === true,
      // NB : bridge.js et popup.js valident la vitesse contre le littéral
      // ["slow","normal","fast"] — garder les deux listes synchronisées.
      speed: AP_SPEEDS[s.speed] ? s.speed : d.speed,
      goalEnabled: s.goalEnabled === true,
      // typeof strict : Number(null) donnerait 0 → clamp 60 → « arrêt à la 1ʳᵉ carrière »
      goalOvr: typeof s.goalOvr === "number" && Number.isFinite(s.goalOvr)
        ? Math.max(60, Math.min(99, Math.round(s.goalOvr)))
        : d.goalOvr,
      // Migration : la première version de la chasse n'avait qu'un booléen
      huntTarget: HUNT_TARGETS[s.huntTarget] ? s.huntTarget : (s.huntEarlyCap === true ? "early_cap" : ""),
      prefs: {
        nationality: typeof p.nationality === "string" ? p.nationality : d.prefs.nationality,
        position: typeof p.position === "string" ? p.position : d.prefs.position,
        origin: typeof p.origin === "string" ? p.origin : d.prefs.origin,
        lifestyle: typeof p.lifestyle === "string" ? p.lifestyle : d.prefs.lifestyle,
        entourage: typeof p.entourage === "string" ? p.entourage : d.prefs.entourage,
      },
    };
  }

  try {
    AP.settings = normalizeApSettings(JSON.parse(localStorage.getItem(AP_MIRROR)));
  } catch (_) {}
  AP.goal = loadGoal();
  loadHuntState();
  HUNT.done = badgeUnlocked();

  function activeScreenId() {
    const s = document.querySelector("section.screen.active");
    return s ? s.id : "";
  }

  function modalOpen() {
    const m = document.getElementById("modal-overlay");
    return !!(m && !m.hidden);
  }

  function apDelay() {
    const sp = apSp();
    let d = sp.base + Math.random() * sp.jit;
    // politesse : l'humain vient de cliquer, il a la main
    if (Date.now() - AP.lastUserPointerAt < sp.politeMs) d += sp.politeAdd;
    return d;
  }

  function setStatus(state, detail) {
    detail = detail || "";
    const changed = AP.status.state !== state || AP.status.detail !== detail;
    AP.status = { state, detail };
    updateAutoPill();
    // Re-poster périodiquement même sans changement pour que le popup
    // puisse détecter la fraîcheur du statut.
    const now = Date.now();
    if (changed || now - AP.lastStatusPostAt > 4000) {
      AP.lastStatusPostAt = now;
      // goalPeak/goalOvr ne participent pas au test `changed` : les inclure
      // provoquerait une écriture storage par saison (~1,2/s en turbo).
      window.postMessage(
        {
          type: "d11-autopilot-status",
          status: {
            state, detail, updatedAt: now,
            goalPeak: AP.goal ? AP.goal.peak : 0,
            goalOvr: AP.settings.goalEnabled ? AP.settings.goalOvr : 0,
          },
        },
        "*"
      );
    }
  }

  function ensureTabLock() {
    if (!("locks" in navigator) || !navigator.locks) {
      AP.lockState = "held"; // vieux navigateur : ne pas bloquer
      return;
    }
    // Sortir aussi sur "denied" : sinon chaque apTick redemande le verrou
    // (~30 requêtes/s en turbo). Le heartbeat repasse l'état à "none" pour réessayer.
    if (AP.lockState !== "none") return;
    AP.lockState = "pending";
    navigator.locks
      .request("d11-autopilot", { ifAvailable: true }, (lock) => {
        if (!lock) {
          AP.lockState = "denied";
          return;
        }
        AP.lockState = "held";
        return new Promise(() => {}); // tenu jusqu'à fermeture de l'onglet
      })
      .catch(() => {
        AP.lockState = "held";
      });
  }

  function clearPending() {
    if (AP.pending) {
      clearT(AP.pending.timer);
      AP.pending = null;
    }
  }

  function clearWatchdog() {
    clearT(AP.watchTimer);
    AP.watchTimer = null;
    AP.watch = null;
    AP.watchAt = 0;
  }

  function apStop(statusState) {
    clearPending();
    clearWatchdog();
    AP.fireRetries = 0;
    setStatus(statusState || "idle");
  }

  // L'extension a été rechargée : le pont est mort, le popup et la pastille ne
  // peuvent plus rien piloter. Un autopilote sans télécommande ne doit pas
  // continuer à cliquer — on le coupe localement (sans persister : au prochain
  // chargement de la page, les réglages réels de l'extension reprennent la main).
  function apOrphan() {
    if (AP.orphan) return;
    AP.orphan = true;
    AP.settings = { ...AP.settings, enabled: false };
    clearPending();
    clearWatchdog();
    ensureAutoPill();
    updateAutoPill();
    console.warn(
      "[Coach D11] autopilote coupé : l'extension a été rechargée. " +
        "Rechargez la page du jeu (⌘R) pour le réactiver."
    );
  }

  function clearStall() {
    if (!AP.stalled) return;
    AP.stalled = false;
    // Ne pas laisser la pill sur « BLOQUÉ » : le prochain tick affinera
    if (AP.status.state === "stalled") setStatus("idle");
  }

  /* ----- setup screens ----- */

  function setupCards(step) {
    const listEl = document.querySelector(step.list);
    if (!listEl) return [];
    return [...listEl.querySelectorAll(step.sel)].filter(
      (c) => !c.classList.contains("locked") && !c.disabled
    );
  }

  function cardName(c) {
    const n = c.querySelector(".origin-name");
    return normalizeText(n ? n.textContent : c.textContent);
  }

  function findSetupCard(step, cards) {
    const prefId = AP.settings.prefs[step.pref];
    const dataArr = step.global && typeof window[step.global] !== "undefined" ? window[step.global] : null;
    const entry =
      (Array.isArray(dataArr) && dataArr.find((x) => x && x.id === prefId)) ||
      (BUNDLED_NAMES[step.pref][prefId] ? { name: BUNDLED_NAMES[step.pref][prefId] } : null);

    if (entry && entry.name) {
      const want = normalizeText(entry.name);
      const hit = cards.find((c) => cardName(c).includes(want));
      if (hit) return hit;
    }
    // Fallback 1 : alignement par index, seulement si les comptes correspondent
    if (Array.isArray(dataArr) && cards.length === dataArr.length) {
      const i = dataArr.findIndex((x) => x && x.id === prefId);
      if (i >= 0) return cards[i];
    }
    // Fallback 2 : ne jamais bloquer la boucle sur une préférence introuvable
    console.warn("[Coach D11] préférence introuvable (" + step.pref + "=" + prefId + "), première carte choisie");
    return cards[0] || null;
  }

  function pickAcademyCard(cards) {
    let best = null;
    let bestEv = -Infinity;
    for (const c of cards) {
      let lvl = null;
      const tag = c.querySelector(".level-tag");
      if (tag) {
        const m = String(tag.className).match(/level-(elite|d1|d2|regional)/);
        if (m) lvl = m[1];
      }
      if (!lvl) lvl = parseLevelText(c.textContent);
      const ev = lvl != null && LEVEL_RANK[lvl] != null ? LEVEL_RANK[lvl] * 8 : 0;
      if (ev > bestEv) {
        bestEv = ev;
        best = c;
      }
    }
    // Aucun niveau reconnu (mise à jour du jeu) → première carte :
    // une académie aléatoire est récupérable, un blocage non.
    return best || cards[0] || null;
  }

  /* ----- target resolution (per screen policy) ----- */

  function resolveTarget(screenId) {
    if (screenId === "screen-game") {
      const a = getAnalysis();
      if (!a || !a.best || !a.best.btn) return null;
      return { el: a.best.btn, sig: "game␞" + a.sig, extraDelay: 0 };
    }

    if (SETUP_STEPS[screenId]) {
      const step = SETUP_STEPS[screenId];
      const cards = setupCards(step);
      if (!cards.length) return null;
      const el = step.pref ? findSetupCard(step, cards) : pickAcademyCard(cards);
      if (!el) return null;
      return {
        el,
        sig: screenId + "␞" + cards.length + "␞" + cardName(el).slice(0, 120),
        extraDelay: 0,
      };
    }

    if (screenId === "screen-home") {
      // Inactivité utilisateur requise : ne pas voler la navigation
      if (Date.now() - AP.lastUserPointerAt < apSp().politeMs) return null;
      const resume = document.getElementById("btn-resume");
      const resumeVisible = resume && getComputedStyle(resume).display !== "none";
      if (resumeVisible) {
        return { el: resume, sig: "screen-home␞resume", extraDelay: apDelay() };
      }
      // Jamais #btn-start quand #btn-resume est visible (modale destructive) ;
      // ici pas de save → pas de modale.
      const start = document.getElementById("btn-start");
      if (start && getComputedStyle(start).display !== "none") {
        return { el: start, sig: "screen-home␞start", extraDelay: apDelay() };
      }
      return null;
    }

    if (screenId === "screen-final") {
      if (!AP.settings.loop) return null;
      // Objectif d'OVR atteint : on stationne sur la fiche finale au lieu de relancer
      if (goalReached()) return null;
      // Défi débloqué à l'instant : ne pas relancer par-dessus la fiche qui
      // l'annonce (huntTick coupe l'autopilote, mais au tick suivant).
      if (AP.settings.huntTarget && badgeUnlocked()) return null;
      const sp = apSp();
      if (Date.now() - AP.lastUserPointerAt < sp.politeMs) return null;
      const replay = document.getElementById("btn-replay");
      if (!replay) return null;
      // Délai franc : laisser le temps de regarder la fiche finale
      return {
        el: replay,
        sig: "screen-final␞replay",
        extraDelay: sp.finalBase + Math.random() * sp.finalJit,
      };
    }

    return null; // écran non géré → idle poli
  }

  const SCREEN_LABELS = {
    "screen-shop": "Boutique", "screen-badges": "Badges", "screen-quests": "Quêtes",
    "screen-pantheon": "Panthéon", "screen-duel": "Duel", "screen-story": "Histoire",
  };

  /* ----- scheduler ----- */

  function apTick() {
    if (!AP.settings.enabled) return;

    const screenId = activeScreenId();
    if (screenId !== AP.lastScreenId) {
      // Nouvel écran : débloquer les sigs (les boucles revisitent des états
      // identiques) et lever un éventuel stall — changer d'écran peut débloquer.
      AP.lastScreenId = screenId;
      AP.lastClickSig = "";
      AP.fireRetries = 0;
      clearWatchdog();
      clearStall();
    }
    if (AP.stalled) return;

    ensureTabLock();
    if (AP.lockState === "denied") {
      setStatus("paused", "autre onglet actif");
      return;
    }

    if (modalOpen()) {
      // Modale = décision humaine, toujours (toutes destructives). Pause dure.
      clearPending();
      setStatus("waiting-user", "confirmation demandée");
      return;
    }

    if (document.hidden) {
      if (!AP.settings.background) {
        setStatus("background", "onglet en arrière-plan");
        return;
      }
      ensureApWorker(); // continue en arrière-plan, cadencé par le worker
    }

    // Circuit breaker : jamais de mitraillage, quel que soit le bug. Le vrai
    // garde-fou de débit est le plancher `floor` de fireClick ; ceci est la
    // ceinture par-dessus les bretelles.
    const now = Date.now();
    AP.clicksLog = AP.clicksLog.filter((t) => now - t < 60000);
    if (AP.clicksLog.length >= apSp().burst) {
      clearPending();
      setStatus("paused", "protection anti-emballement");
      return;
    }

    const target = resolveTarget(screenId);
    if (!target) {
      // L'ordre compte : sans relance auto, l'objectif est hors sujet.
      if (SCREEN_LABELS[screenId]) setStatus("paused", SCREEN_LABELS[screenId]);
      else if (screenId === "screen-final") {
        if (!AP.settings.loop) setStatus("idle", "carrière terminée");
        else if (goalReached()) {
          setStatus("goal", "OVR " + AP.goal.peak + " ≥ " + AP.settings.goalOvr);
        }
      }
      return;
    }

    if (target.sig === AP.lastClickSig) return;
    if (AP.pending) {
      if (AP.pending.sig === target.sig) return; // déjà programmé
      clearPending(); // l'état a changé sous le clic programmé → reprogrammer
    }

    const delay = apDelay() + (target.extraDelay || 0);
    AP.pending = {
      sig: target.sig,
      screenId,
      delay,
      fireAt: now + delay,
      timer: setT(() => fireClick(target.sig, screenId, delay), delay),
    };
    setStatus("running", document.hidden ? "arrière-plan ralenti" : "");
  }

  // Revalidation complète au moment du tir : ne jamais faire confiance
  // à un élément capturé avant le délai.
  function fireClick(expectSig, screenId, delayUsed) {
    AP.pending = null;
    if (!AP.settings.enabled || AP.stalled) return;
    if (AP.lockState === "denied") return; // un autre onglet pilote la save
    if (document.hidden && !AP.settings.background) {
      // Onglet masqué après la programmation du clic : la pause l'emporte
      setStatus("background", "onglet en arrière-plan");
      return;
    }
    if (modalOpen()) {
      setStatus("waiting-user", "confirmation demandée");
      return;
    }
    if (activeScreenId() !== screenId) return;
    if (expectSig === AP.lastClickSig) return;

    const target = resolveTarget(screenId);
    if (!target || target.sig !== expectSig) return; // carte changée (utilisateur / jeu) → abandon

    const el = target.el;
    if (!document.contains(el)) return;
    const sp = apSp();
    if (el.disabled || el.classList.contains("thinking")) {
      // Animation en cours : petit retry court
      AP.fireRetries++;
      if (AP.fireRetries <= sp.retryMax) {
        AP.pending = {
          sig: expectSig,
          screenId,
          delay: sp.retry,
          fireAt: Date.now() + sp.retry,
          timer: setT(() => fireClick(expectSig, screenId, delayUsed), sp.retry),
        };
      }
      return;
    }

    const now = Date.now();
    if (now - AP.lastClickAt < sp.floor) {
      // Plancher dur entre deux clics : le vrai garde-fou anti-emballement
      AP.pending = {
        sig: expectSig,
        screenId,
        delay: sp.floor,
        fireAt: now + sp.floor,
        timer: setT(() => fireClick(expectSig, screenId, delayUsed), sp.floor),
      };
      return;
    }

    AP.fireRetries = 0;
    clickWithTurbo(el);
    AP.lastClickSig = expectSig;
    AP.lastClickAt = now;
    AP.clicksLog.push(now);
    armWatchdog(expectSig, screenId, delayUsed || 0);
    setStatus("running");
  }

  /* ----- watchdog ----- */

  function armWatchdog(sig, screenId, delayUsed) {
    clearT(AP.watchTimer);
    const sp = apSp();
    const tries = AP.watch && AP.watch.sig === sig ? AP.watch.tries : 0;
    AP.watch = { sig, screenId, tries };
    const wait = delayUsed + sp.watchBase + tries * sp.watchStep;
    AP.watchAt = Date.now() + wait;
    AP.watchTimer = setT(watchdogCheck, wait);
  }

  function watchdogCheck() {
    if (!AP.settings.enabled || AP.stalled || !AP.watch) return;
    // Un non-avancement dû à une modale, à un onglet caché ou au verrou
    // multi-onglet n'est pas imputable au clic : ne pas compter d'essai.
    if (modalOpen() || (document.hidden && !AP.settings.background) || AP.lockState === "denied") {
      clearWatchdog();
      return;
    }
    const screenId = activeScreenId();
    if (screenId !== AP.watch.screenId) {
      clearWatchdog(); // l'écran a changé → progression
      return;
    }
    const target = resolveTarget(screenId);
    if (!target || target.sig !== AP.watch.sig) {
      clearWatchdog(); // l'état a changé → progression
      return;
    }
    AP.watch.tries++;
    if (AP.watch.tries >= 3) {
      AP.stalled = true;
      setStatus("stalled", "aucune progression après 3 essais");
      console.warn("[Coach D11] autopilote bloqué sur :", AP.watch.sig);
      return;
    }
    // Le clic n'a rien changé (parti trop tôt ?) : re-clic via le chemin normal
    AP.lastClickSig = "";
    const sp = apSp();
    const wait = sp.watchBase + AP.watch.tries * sp.watchStep;
    AP.watchAt = Date.now() + wait;
    AP.watchTimer = setT(watchdogCheck, wait);
    apTick();
  }

  /* ----- background worker clock ----- */

  // En onglet caché, Chrome bride les timers de la page (≥1 s, puis ~1/min
  // après 5 min) — mais pas ceux des Web Workers. Ce worker sert de métronome
  // pour tirer les clics/watchdogs à l'heure malgré le bridage.
  let apWorker = null;
  let apWorkerMs = 0;

  function ensureApWorker() {
    const ms = apSp().pumpMs;
    // Le métronome doit suivre la cadence : à 1000 ms il plafonnerait le turbo
    // à ~1 clic/s en onglet caché. Recréer le worker si la vitesse a changé.
    if (apWorker === false) return; // CSP a bloqué : on subit le bridage
    if (apWorker && apWorkerMs === ms) return;
    if (apWorker) {
      apWorker.terminate();
      apWorker = null;
    }
    try {
      const url = URL.createObjectURL(
        new Blob(["setInterval(function(){postMessage(0)}," + ms + ")"], { type: "text/javascript" })
      );
      apWorker = new Worker(url);
      apWorker.onmessage = apPump;
      apWorkerMs = ms;
      URL.revokeObjectURL(url); // le worker garde son script, l'URL ne sert plus
    } catch (_) {
      apWorker = false;
    }
  }

  function apPump() {
    if (!AP.settings.enabled || !AP.settings.background || !document.hidden) return;
    const now = Date.now();
    if (AP.pending && now >= AP.pending.fireAt) {
      const p = AP.pending;
      clearT(p.timer);
      AP.pending = null;
      fireClick(p.sig, p.screenId, p.delay);
    }
    if (AP.watch && AP.watchAt && now >= AP.watchAt) {
      clearT(AP.watchTimer);
      AP.watchAt = 0;
      watchdogCheck();
    }
    // Fraîcheur du statut + détection des changements (l'observer et le
    // heartbeat de la page sont eux aussi bridés en arrière-plan)
    setStatus(AP.status.state, AP.status.detail);
    goalTick();
    huntTick();
    apTick();
  }

  /* ----- objectif d'OVR ----- */

  // Le verrou stocke le pic d'OVR observé pour la carrière EN COURS. Il doit
  // survivre à un rechargement, et la sauvegarde du jeu est supprimée à la fin
  // de la carrière : on mémorise donc le pic pendant qu'il monte.
  function loadGoal() {
    try {
      const o = JSON.parse(localStorage.getItem(GOAL_MIRROR));
      if (o && typeof o.peak === "number" && o.peak > 0) {
        return {
          peak: Math.max(0, Math.min(99, Math.round(o.peak))),
          age: typeof o.age === "number" ? o.age : null,
        };
      }
    } catch (_) {}
    return null;
  }

  function saveGoal(g) {
    AP.goal = g;
    try {
      if (g) localStorage.setItem(GOAL_MIRROR, JSON.stringify(g));
      else localStorage.removeItem(GOAL_MIRROR);
    } catch (_) {}
  }

  // Porte relue à chaque tick (pas un booléen figé) : décocher l'option ou
  // relever le seuil rouvre immédiatement la relance.
  function goalReached() {
    return AP.settings.goalEnabled && !!AP.goal && AP.goal.peak >= AP.settings.goalOvr;
  }

  // #hh-ovr est en innerHTML : "72" ou "72 <span class='ovr-up'>▲</span>"
  function ovrFromHud() {
    const el = document.getElementById("hh-ovr");
    if (!el) return 0;
    const n = parseInt(el.textContent, 10);
    return Number.isFinite(n) && n > 0 && n <= 99 ? n : 0;
  }

  function goalTick() {
    const screenId = activeScreenId();

    // Reset primaire : une nouvelle carrière se crée.
    if (SETUP_STEPS[screenId]) {
      if (AP.goal) saveGoal(null);
      return;
    }
    if (!AP.settings.goalEnabled && !AP.goal) return;

    const c = getCareer(); // mémoïsé → quasi gratuit
    let peak = ovrFromHud();
    let age = null;
    if (c) {
      if (typeof c.age === "number") age = c.age;
      // peakOvr couvre une carrière déjà en déclin dont le pic a dépassé le seuil
      if (typeof c.peakOvr === "number") peak = Math.max(peak, c.peakOvr);
      const E = Engine();
      if (E && typeof E.ovr === "function") {
        try {
          peak = Math.max(peak, E.ovr(c));
        } catch (_) {}
      }
    }

    // Reset secondaire : l'âge ne recule jamais dans une carrière — une
    // régression signale une autre carrière (défi du jour, chemin non identifié).
    if (AP.goal && age != null && AP.goal.age != null && age < AP.goal.age) saveGoal(null);

    const prev = AP.goal;
    const nextPeak = Math.max(peak, prev ? prev.peak : 0);
    const nextAge = age != null ? age : prev ? prev.age : null;
    if (nextPeak > 0 && (!prev || nextPeak !== prev.peak || nextAge !== prev.age)) {
      saveGoal({ peak: nextPeak, age: nextAge });
    }
  }

  /* ----- chasse au défi « Premier de cordée » ----- */

  function loadHuntState() {
    try {
      const o = JSON.parse(localStorage.getItem(HUNT_MIRROR));
      if (o && typeof o === "object") {
        HUNT.abandons = Number(o.abandons) > 0 ? Math.min(99999, Math.round(o.abandons)) : 0;
        HUNT.baseCareers = Number(o.baseCareers) > 0 ? Math.round(o.baseCareers) : 0;
        HUNT.lastAbandonAt = Number(o.lastAbandonAt) || 0;
      }
    } catch (_) {}
  }

  function saveHuntState() {
    try {
      localStorage.setItem(
        HUNT_MIRROR,
        JSON.stringify({ abandons: HUNT.abandons, baseCareers: HUNT.baseCareers,
          lastAbandonAt: HUNT.lastAbandonAt })
      );
    } catch (_) {}
  }

  // Tentatives = carrières abandonnées (fenêtre fermée) + carrières menées à
  // leur terme depuis le début de la chasse. Les deux sont disjointes : une
  // carrière abandonnée n'atteint jamais la fin, donc n'incrémente pas
  // `careersPlayed` côté jeu.
  function huntAttempts() {
    const p = gameProgress();
    const played = p && Number(p.careersPlayed) > 0 ? Math.round(p.careersPlayed) : 0;
    return HUNT.abandons + Math.max(0, played - HUNT.baseCareers);
  }

  // Progression du jeu : JSON clair (pas la sauvegarde chiffrée).
  function gameProgress() {
    try {
      const o = JSON.parse(localStorage.getItem(PROGRESS_KEY));
      if (o && typeof o === "object") return o;
    } catch (_) {}
    return null;
  }

  function badgeUnlocked() {
    const spec = huntSpec();
    if (!spec) return false;
    const p = gameProgress();
    return !!(p && Array.isArray(p.unlockedBadges) && p.unlockedBadges.includes(spec.badge));
  }

  // Publié vers le popup : état de la chasse + perks équipés (le taux de réussite
  // s'écroule sans « Déjà repéré » + « Don précoce »).
  function postHuntProgress(force) {
    const now = Date.now();
    if (!force && now - HUNT.lastPostAt < 4000) return;
    HUNT.lastPostAt = now;
    const p = gameProgress();
    window.postMessage(
      {
        type: "d11-hunt-progress",
        hunt: {
          target: AP.settings.huntTarget,
          badge: HUNT.done,
          flagged: HUNT.flagged,
          attempts: huntAttempts(),
          perks: p && Array.isArray(p.equippedPerks) ? p.equippedPerks.slice(0, 8) : [],
          owned: p && Array.isArray(p.ownedPerks) ? p.ownedPerks.slice(0, 16) : [],
          updatedAt: now,
        },
      },
      "*"
    );
  }

  // Passé 19 ans sans le flag, la carrière est stérile. Aucun bouton du jeu ne
  // permet de quitter en cours de route : on retire la sauvegarde et on recharge.
  // Sans sauvegarde, #btn-resume disparaît et #btn-start n'ouvre AUCUNE modale
  // destructive — l'autopilote enchaîne seul sur une nouvelle carrière.
  function huntAbandon(reason) {
    const now = Date.now();
    // Plancher dur : un abandon = un rechargement de page. Borne les reloads à
    // 1 / 2,5 s quoi qu'il arrive (bug de lecture d'âge, sauvegarde figée…).
    if (now - HUNT.lastAbandonAt < HUNT_ABANDON_FLOOR) return;
    HUNT.abandons++;
    HUNT.lastAbandonAt = now;
    saveHuntState();
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch (_) {}
    try {
      localStorage.removeItem(GOAL_MIRROR);
    } catch (_) {}
    postHuntProgress(true);
    setStatus("hunt", reason);
    console.info("[Coach D11] chasse : tentative " + huntAttempts() + " abandonnée (" + reason + ")");
    location.reload();
  }

  // Le triplé est acquis dès qu'une saison cumule les trois trophées — même
  // test que le jeu, qui ne le vérifie qu'à la fin de la carrière.
  function tripleDone(c) {
    if (!c || !Array.isArray(c.seasons)) return false;
    return c.seasons.some((s) => {
      const t = s && Array.isArray(s.trophies) ? s.trophies : null;
      return !!t && t.includes("league") && t.includes("continental") && t.includes("worldCup");
    });
  }

  function huntReset() {
    HUNT.blockNatCall = false;
    HUNT.wcYear = false;
    HUNT.playUntil = 0;
    HUNT.flagged = false;
  }

  function huntTick() {
    const spec = huntSpec();
    if (!spec) { huntReset(); return; }

    // Terminal : le badge est dans la progression du jeu → il a bien été
    // décerné (les badges ne sont calculés qu'à la fin d'une carrière menée à
    // son terme). On coupe l'autopilote plutôt que de relancer dans le vide.
    if (badgeUnlocked()) {
      HUNT.done = true;
      huntReset();
      postHuntProgress(true);
      if (AP.settings.enabled) {
        applyApSettings({ ...AP.settings, enabled: false });
        window.postMessage({ type: "d11-autopilot-set", patch: { enabled: false } }, "*");
      }
      setStatus("hunt-done", "défi débloqué en " + huntAttempts() + " tentatives");
      return;
    }

    // La politique de retraite ne dépend pas de la carrière en cours : l'armer
    // avant toute sortie, sinon l'écran de choix des 34 ans passerait au travers.
    HUNT.playUntil = spec.playUntil || 0;

    const c = getCareer(); // mémoïsé
    if (!c) {
      // Écrans de création / accueil : pas de carrière à juger.
      HUNT.flagged = false;
      HUNT.wcYear = false;
      HUNT.blockNatCall = spec.blocksNatCall; // par défaut prudent dès la 1ʳᵉ carte
      postHuntProgress(false);
      return;
    }

    HUNT.wcYear = isWcYear(c.year);
    HUNT.flagged = spec.badge === "triple"
      ? tripleDone(c)
      : !!(c.flags && c.flags[spec.badge]);

    const nat = c.natTeam || {};
    // Ne bloquer natCall que si le défi concerné est encore jouable : une fois
    // le flag acquis (ou la sélection A déjà active), il reprend sa valeur normale.
    HUNT.blockNatCall = spec.blocksNatCall && !HUNT.flagged && !nat.active && !nat.retired;
    postHuntProgress(false);

    // Objectif acquis : il reste à mener la carrière à la retraite, sinon le
    // badge n'est jamais calculé. L'autopilote normal s'en charge — rien à
    // forcer ici (la pastille passe à « CHASSE ★», le popup détaille l'état).
    if (HUNT.flagged) {
      // Le triplé est dans la poche : plus une seule saison à jouer au-delà.
      if (spec.badge === "triple") HUNT.playUntil = Math.min(HUNT.playUntil, c.age || 0);
      return;
    }

    // Abandon précoce : seulement pour les défis à fenêtre fermée (early_cap).
    // Mesuré : pour le triplé, aucune règle d'abandon n'améliore l'efficacité —
    // les carrières mal parties finissent par rapporter, on les joue en entier.
    if (!spec.deadlineAge) return;

    // L'abandon recharge la page : réservé à l'autopilote. En jeu manuel, la
    // chasse se contente d'ajuster les recommandations et d'afficher l'état.
    if (
      AP.settings.enabled &&
      !AP.orphan &&
      typeof c.age === "number" &&
      c.age >= spec.deadlineAge &&
      !c.careerEnded
    ) {
      huntAbandon(c.age + " ans sans convocation");
    }
  }

  /* ----- turbo : plafonnement des temporisations du jeu ----- */

  function turboCap(delay) {
    const ms = Number(delay) || 0; // setTimeout(fn) → NaN → 0 → intact
    return ms > TURBO_CAP && ms <= TURBO_MAX ? TURBO_CAP : ms;
  }

  // Fonction classique (usage de `arguments`), pas une flèche.
  function turboSetTimeout(handler, delay) {
    if (arguments.length > 2) {
      // setTimeout(fn, d, a, b) : préserver les arguments supplémentaires
      const a = Array.prototype.slice.call(arguments);
      a[1] = turboCap(delay);
      return nSetTimeout.apply(window, a);
    }
    return nSetTimeout.call(window, handler, turboCap(delay)); // id NATIF
  }

  // Patch CHIRURGICAL : le jeu crée ses setTimeout(420/720) DANS son handler de
  // clic, synchronement. On ne remplace donc window.setTimeout que le temps du
  // clic (~1 ms) au lieu d'un patch ambiant. Conséquences : aucun timer de
  // l'extension n'est affecté (les callbacks de MutationObserver sont des
  // microtâches, exécutées après le finally), les clics manuels de l'utilisateur
  // gardent la vitesse normale, et aucun état n'est à maintenir.
  function clickWithTurbo(el) {
    const on = AP.settings.enabled && AP.settings.speed === "fast";
    if (!on || window.setTimeout !== nSetTimeout) {
      el.click(); // une autre extension a patché : on la laisse tranquille
      return;
    }
    window.setTimeout = turboSetTimeout;
    try {
      el.click();
    } finally {
      // Restauration à l'identique : la référence capturée, pas un .bind()
      if (window.setTimeout === turboSetTimeout) window.setTimeout = nSetTimeout;
    }
  }

  /* ----- autopilot pill ----- */

  function ensureAutoPill() {
    if (AP.autoPillEl && document.body.contains(AP.autoPillEl)) return AP.autoPillEl;
    const el = document.createElement("button");
    el.type = "button";
    el.id = "d11-auto-pill";
    el.addEventListener("click", () => {
      if (AP.orphan) {
        // La pastille affiche « RECHARGER LA PAGE » : faire ce qu'elle annonce.
        // Le jeu sauvegarde à chaque carte, la carrière reprend au chargement.
        location.reload();
        return;
      }
      // Kill switch uniquement : l'activation passe par le popup
      applyApSettings({ ...AP.settings, enabled: false });
      window.postMessage({ type: "d11-autopilot-set", patch: { enabled: false } }, "*");
    });
    document.body.appendChild(el);
    AP.autoPillEl = el;
    updateAutoPill();
    return el;
  }

  function updateAutoPill() {
    const el = AP.autoPillEl;
    if (!el) return;
    if (AP.orphan) {
      // Rester visible : c'est le seul canal restant pour prévenir l'utilisateur
      el.hidden = false;
      el.classList.remove("paused", "waiting", "goal");
      el.classList.add("stalled");
      el.textContent = "AUTO · RECHARGER LA PAGE";
      el.title = "L'extension a été rechargée. Rechargez la page (⌘R) pour reconnecter l'autopilote.";
      return;
    }
    el.hidden = !AP.settings.enabled;
    if (!AP.settings.enabled) return;
    const st = AP.status.state;
    el.classList.toggle("stalled", st === "stalled");
    el.classList.toggle("waiting", st === "waiting-user");
    el.classList.toggle("goal", st === "goal" || st === "hunt-done");
    el.classList.toggle("paused", st === "paused" || st === "background" || st === "idle");
    const hunting = !!AP.settings.huntTarget && !HUNT.done;
    el.textContent =
      st === "hunt-done" ? "AUTO · DÉFI ✔" :
      st === "goal" ? "AUTO · OBJECTIF ✔" :
      st === "stalled" ? "AUTO · BLOQUÉ" :
      st === "waiting-user" ? "AUTO · EN ATTENTE" :
      st === "paused" || st === "background" ? "AUTO · PAUSE" :
      hunting && HUNT.flagged ? "AUTO · CHASSE ★" : // flag acquis, on finit la carrière
      hunting ? "AUTO · CHASSE " + (huntAttempts() + 1) :
      goalReached() ? "AUTO · ON ★" : // verrou armé, la carrière se termine
      "AUTO · ON";
    el.title = AP.status.detail || "Cliquer pour couper l'autopilote";
  }

  /* ----- settings application ----- */

  function applyApSettings(next) {
    const wasEnabled = AP.settings.enabled;
    const wasSpeed = AP.settings.speed;
    const wasHunting = AP.settings.huntTarget;
    AP.settings = normalizeApSettings(next);
    if (AP.settings.huntTarget) {
      HUNT.done = badgeUnlocked();
      // Changer de cible (ou démarrer) remet le compteur de tentatives à zéro
      if (wasHunting !== AP.settings.huntTarget) {
        const p = gameProgress();
        HUNT.abandons = 0;
        HUNT.baseCareers = p && Number(p.careersPlayed) > 0 ? Math.round(p.careersPlayed) : 0;
        HUNT.lastAbandonAt = 0;
        saveHuntState();
      }
      postHuntProgress(true);
    }
    try {
      localStorage.setItem(AP_MIRROR, JSON.stringify(AP.settings));
    } catch (_) {}
    // Un clic programmé à la cadence turbo ne doit pas tirer après un passage
    // en Lent (et inversement) : reprogrammer à la nouvelle cadence.
    if (wasSpeed !== AP.settings.speed) clearPending();
    if (!AP.settings.enabled) {
      if (wasEnabled) apStop("idle");
      AP.stalled = false;
      updateAutoPill();
      return;
    }
    if (!wasEnabled) {
      clearStall();
      AP.lastClickSig = "";
    }
    if (AP.settings.background) ensureApWorker();
    ensureAutoPill();
    updateAutoPill();
    annotateSoon();
  }

  /* ---------------- shared debounce + boot ---------------- */

  let annotateTimer = null;
  function annotateSoon() {
    clearT(annotateTimer);
    annotateTimer = setT(() => {
      // goalTick d'abord : il amorce la mémo de getCareer pour analyzeCard et
      // rafraîchit le verrou avant que apTick ne consulte la porte.
      goalTick();
      // huntTick avant annotateCard : il fixe HUNT.blockNatCall, que le scoring
      // du coach doit voir sur la carte en cours (badge MEILLEUR compris).
      huntTick();
      annotateCard();
      apTick();
    }, apSp().debounce);
  }

  function waitForEngine(cb) {
    let n = 0;
    const t = setI(() => {
      n++;
      if (window.Engine && typeof EVENTS !== "undefined") {
        clearI(t);
        cb();
      } else if (n > 200) {
        clearI(t);
        cb(); // still try DOM-only heuristics
      }
    }, 100);
  }

  function broadcastCatalog() {
    function pick(name) {
      const arr = window[name];
      if (!Array.isArray(arr)) return null;
      return arr
        .filter((x) => x && typeof x.id === "string" && typeof x.name === "string")
        .map((x) => ({ id: x.id, name: x.name }));
    }
    const data = {
      nationalities: pick("NATIONALITIES"),
      positions: pick("POSITIONS"),
      origins: pick("ORIGINS"),
      lifestyles: pick("LIFESTYLES"),
      entourages: pick("ENTOURAGES"),
    };
    if (Object.values(data).some((v) => v && v.length)) {
      window.postMessage({ type: "d11-catalog", data }, "*");
    }
  }

  function start() {
    ensurePill();
    ensureAutoPill();
    annotateSoon();
    broadcastCatalog();

    const root = document.getElementById("app") || document.body;
    const obs = new MutationObserver(() => {
      ensurePill();
      updatePill();
      annotateSoon();
    });
    obs.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });

    // Heartbeat : couvre la modale et les bannières (hors #app, invisibles pour
    // l'observer), le throttling d'onglet, et les états sans mutation DOM.
    setI(() => {
      // Avant la garde `enabled` : le verrou d'objectif doit être remis à zéro
      // même autopilote coupé (création de carrière à la main).
      goalTick();
      huntTick();
      if (!AP.settings.enabled) return;
      if (AP.lockState === "denied") AP.lockState = "none"; // re-tenter le verrou
      // Re-poster le statut courant (throttlé à 4 s) : le popup s'appuie sur
      // sa fraîcheur pour distinguer « bloqué/en pause » de « aucune page ».
      setStatus(AP.status.state, AP.status.detail);
      apTick();
    }, 5000);

    document.addEventListener(
      "pointerdown",
      () => {
        AP.lastUserPointerAt = Date.now();
        if (AP.stalled) {
          clearStall(); // un clic humain peut débloquer la situation
          AP.lastClickSig = "";
        }
      },
      true
    );

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        if (!AP.settings.enabled) return;
        if (AP.settings.background) {
          ensureApWorker();
        } else {
          clearPending(); // aucun clic ne doit rester armé pendant la pause
          setStatus("background", "onglet en arrière-plan");
        }
      } else {
        clearStall();
        clearPending(); // un timer bridé peut rester coalescé : re-planifier proprement
        annotateSoon();
      }
    });

    // Demande de re-publication des réglages (corrige la course
    // document_start / document_idle au chargement)
    window.postMessage({ type: "d11-sync-request" }, "*");

    // Poignée de diagnostic (AP est enfermé dans l'IIFE) : à activer à la main
    // via localStorage.d11_debug = "1". Le bridge n'accepte de la page que
    // {enabled:false}, donc rien de ce qui est touché ici ne persiste.
    try {
      if (localStorage.getItem("d11_debug") === "1") {
        window.__d11 = { AP, AP_SPEEDS, getCareer, goalTick, apTick };
      }
    } catch (_) {}
  }

  // Listen for popup → page sync via postMessage from bridge
  window.addEventListener("message", (e) => {
    if (!e.data || e.source !== window) return;
    if (e.data.type === "d11-coach-sync") {
      enabled = !!e.data.enabled;
      try {
        localStorage.setItem(FLAG, enabled ? "1" : "0");
      } catch (_) {}
      if (!enabled) clearAnnotations();
      updatePill();
      if (enabled) annotateSoon();
      return;
    }
    if (e.data.type === "d11-bridge-dead") {
      apOrphan();
      return;
    }
    if (e.data.type === "d11-autopilot-sync") {
      if (AP.orphan) return; // pont mort : ne pas se rallumer sur un snapshot périmé
      applyApSettings(e.data.settings);
    }
  });

  waitForEngine(start);
})();
