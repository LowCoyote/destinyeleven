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
  const PROGRESS_KEY = "destinDeChampion_progress"; // chiffré depuis la v10.3.1, même codec que la save
  const LEVEL_RANK = { regional: 0, d2: 1, d1: 2, elite: 3 };

  /* ----- chasse aux défis -------------------------------------------------
   * Chaque cible décrit un badge et la façon dont l'autopilote doit dévier de
   * sa politique « maximiser la carrière » pour l'obtenir. Tous les chiffres
   * ci-dessous sont mesurés en simulant le vrai moteur du jeu (v10.3.1).
   *
   * « Premier de cordée » (early_cap) : le flag est posé quand la sélection A
   * s'active à 18 ans ou moins. ATTENTION, la v10.3.1 a inversé la stratégie :
   * le fx `natCall` (« le sélectionneur appelle ») pose désormais LUI-MÊME le
   * flag (engine.js), alors qu'en v9.9 il rendait `natTeam.active` vrai sans le
   * poser et condamnait donc le défi. Il faut maintenant SAISIR la convocation,
   * pas la refuser. Seuils tombés à OVR 74 / rép. 36 à 18 ans, mais une
   * condition est apparue : club en D1 ou Élite. Passé 19 ans, plus rien à
   * espérer → abandon. ~1 réussite / 38 carrières.
   *
   * « Triplé mythique » (triple) : championnat + Coupe des Champions + Coupe du
   * Monde la MÊME saison. La CDM n'a lieu que les années ≡ 2 (mod 4), donc aux
   * âges 20, 24, 28, 32, 36 et 40 (17 ans minimum pour y participer). Le levier
   * dominant reste de NE PAS raccrocher à 34 ans : jouer jusqu'à 40 donne 0,49 %
   * contre 0,35 % en s'arrêtant à 36. Aucune règle d'abandon précoce n'aide
   * (re-mesuré) — les carrières mal parties finissent par rapporter.
   * ~1 réussite / 204 carrières. */
  /* « GOAT » : `Engine.goatRating(c) > 0`, c'est-à-dire 4 Ballons d'Or + 1 Coupe
   * du Monde (note 98) ou 5 + 2 (note 99). C'est le seul moyen de dépasser 97 à
   * la fiche finale, dont la branche ordinaire est plafonnée.
   * Le goulot est le Ballon d'Or, gardé par trois portes dures — club elite/d1
   * NON exotique, OVR ≥ 85, réputation ≥ 73 — puis freiné par `ballonMomentum` :
   * ×1,2 pour les 2ᵉ et 3ᵉ, mais ×0,2 à partir du 4ᵉ. Et `ageFactor` l'éteint
   * après 34 ans (×0,35 puis ×0,15), alors que la Coupe du Monde, elle, n'en
   * dépend pas — d'où un `playUntil` bien plus court que celui du triplé.
   * Valeurs mesurées par Monte Carlo sur le moteur v10.3.1 (tools/simx.mjs). */
  const GOAT_PLAY_UNTIL = 36;

  /* Règle d'abandon, mesurée sur 150 000 carrières : GOAT est en pratique un
   * badge de PRODIGE. `flags.prodigy` force `potCap` à 90-97, et la probabilité
   * de succès s'effondre en dessous — 0,31 % à 1,3 % pour un potCap ≥ 90, contre
   * 0,03 % en dessous. 76 % des réussites viennent des 4,5 % de carrières
   * prodiges. Abandonner tout le reste divise par 8,4 le nombre de saisons à
   * jouer par badge (18 640 → 2 218), et le verdict tombe dès la création de la
   * carrière : une tentative ratée ne coûte pas une seule saison.
   * Testé et battu : les seuils sur `potCap` (meilleur : 2 887) et les contrôles
   * de pic d'OVR à 22/24/26 ans, seuls ou combinés (meilleur : 2 717). */
  function goatAbandon(c) {
    if (c.flags && c.flags.prodigy) return null;
    return "carrière sans don précoce";
  }

  /* ----- défis apparus en v10.11.1 (BADGES : 37 → 44) ----------------------
   * Taux mesurés sur le moteur v10.11.1 avec la politique réelle de l'extension
   * (tools/newbadges.mjs, tools/hunt_new.mjs), sans perk équipé.
   *
   * Trois « badges de volume » ne demandent qu'un poste et une carrière menée
   * jusqu'au bout : le taux y est monotone en nombre de saisons, et le jeu ferme
   * lui-même la carrière à `ageMax` (42) — d'où `playUntil: 42`, qui revient à
   * ne jamais cliquer `#btn-retire`. Mesuré à 34/38/42 ans : « Monté sur corner »
   * 25 → 40 → 48 %, « L'hymne et le but » 10 → 19 → 29 %, « Distributeur de
   * caviars » 8 → 16 → 19 %. Aucune règle d'abandon ne peut rentabiliser un
   * rechargement à ces taux.
   *
   * ATTENTION : ne jamais abandonner sur un critère qui dépend des préférences
   * (le poste, par exemple). `goatAbandon` se rejoue à chaque nouvelle carrière,
   * donc il converge ; une règle liée aux préférences serait vraie à CHAQUE tick
   * après le rechargement → boucle de rechargement sans fin, que
   * `HUNT_ABANDON_FLOOR` ne fait que ralentir. Le popup avertit déjà quand le
   * profil ne correspond pas au défi.
   *
   * « Vieux Lion » (`vieux_lion`) : un Joueur d'Or à 33 ans ou plus. `ageFactor`
   * vaut encore 1 jusqu'à 34 ans inclus, puis 0,35 (35-36) : la fenêtre utile est
   * 33-34 et le taux plafonne dès `playUntil = 36` (2,55 / 2,95 / 2,95 / 2,73 %
   * à 34/36/38/42 ans). Jouer au-delà ne coûte que du temps. ~1 / 36 carrières.
   *
   * « Le Roi » (`roi_mondial`) : TROIS Coupes du Monde, une édition tous les
   * 4 ans (années ≡ 2 mod 4), donc 6 rendez-vous entre 17 et 40 ans. Le plus dur
   * des nouveaux défis, ~10× GOAT : 15 réussites sur 60 000 carrières
   * (histogramme des titres {0: 52 850, 1: 6 706, 2: 429, 3: 15}). La règle
   * d'abandon est indispensable — voir ci-dessous.
   *
   * « Le Taulier » (`taulier`) : `flags.captain` ET `natTeam.role === 'leader'`
   * à la fin. Jamais obtenu en 2 500 carrières sous la politique normale ; deux
   * verrous INDÉPENDANTS, chacun manipulable :
   *  1. Le brassard ne vient que de 2 événements (voir `careerFxScore`). Rester
   *     au même club à partir de 20 ans ouvre `ev_captain_vote` (`minClubSeasons`
   *     3, `minTeam` 62) et TRIPLE le taux de flag : 1,2 % → 4,3 %. C'est le seul
   *     levier de mercato qui paie : mesuré en A/B (tools/ab_taulier.mjs, 12 000
   *     carrières par variante), `preferStayFrom` porte tout le gain (2,92 %
   *     contre 1,31 % sans lui) et `avoidEliteUntil` est strictement neutre — il
   *     ne sert que quand le jeu ne propose PAS de rester (fin de contrat,
   *     transfert forcé), cas que le harnais ne sait pas reproduire. Gardé parce
   *     qu'il ne coûte rien de mesurable, pas parce qu'il rapporte.
   *  2. Le rôle « Cadre » exige un score ≥ 13 contre une barre
   *     `68 + 8×nationality.weight` : le Cap-Vert (`weight` 0,12) l'abaisse de
   *     ~7 points d'OVR. « Cadre » en fin de carrière = 56 % avec le Cap-Vert
   *     contre 34 % avec la France. Le score prend −3 dès 34 ans, d'où une
   *     retraite pile à `retireUnlockAge` (34), le plus tôt que le jeu autorise.
   *     À noter : `fx.natRetire` GÈLE le rôle (plus aucun recalcul).
   * Recette mesurée : Cap-Vert · milieu · quartier · pro · agent = 2,9 % (1/34),
   * soit mieux que « Premier de cordée ». */
  const VOLUME_PLAY_UNTIL = 42; // le jeu clôt lui-même la carrière à `ageMax`

  const HUNT_TARGETS = {
    early_cap: {
      badge: "early_cap",
      playUntil: 0,
      seekNatCall: true, // v10.3.1 : la convocation POSE le flag, il faut la saisir
      detect: (c) => !!(c.flags && c.flags.early_cap),
      abandon: (c) => (c.age >= 19 ? c.age + " ans sans convocation" : null),
    },
    // playUntil : âge jusqu'auquel refuser la retraite (dernier Mondial à 40 ans),
    // puis raccrocher — les saisons 41-42 ne contiennent aucune CDM.
    triple: {
      badge: "triple",
      playUntil: 40,
      wcFocus: true,
      stopAfterFlag: true, // le triplé acquis, aucune saison de plus à jouer
      detect: (c) => tripleDone(c),
      abandon: () => null,
    },
    goat: {
      badge: "goat",
      playUntil: GOAT_PLAY_UNTIL,
      wcFocus: true,
      ballonFocus: true,
      stopAfterFlag: true,
      // Le badge suit `Engine.goatRating`, pas un flag de carrière. `goatRating`
      // lit `trophies` sans le vérifier : garder la garde ici, `detect` tourne à
      // chaque tick et une exception bloquerait l'autopilote.
      detect: (c) => {
        const E = Engine();
        if (!c || !c.trophies) return false;
        return !!(E && typeof E.goatRating === "function" && E.goatRating(c) > 0);
      },
      abandon: goatAbandon,
    },

    /* ----- v10.11.1 ----- */
    def_scorer: {
      badge: "def_scorer",
      playUntil: VOLUME_PLAY_UNTIL,
      stopAfterFlag: true,
      detect: (c) =>
        !!c.position && c.position.id === "def" && ((c.totals && c.totals.goals) || 0) >= 60,
      abandon: () => null,
    },
    nat_scorer: {
      badge: "nat_scorer",
      playUntil: VOLUME_PLAY_UNTIL,
      stopAfterFlag: true,
      detect: (c) => ((c.natTeam && c.natTeam.goals) || 0) >= 50,
      abandon: () => null,
    },
    playmaker: {
      badge: "playmaker",
      playUntil: VOLUME_PLAY_UNTIL,
      stopAfterFlag: true,
      // Le jeu n'impose aucun poste : 350 passes décisives, d'où qu'elles viennent.
      detect: (c) => ((c.totals && c.totals.assists) || 0) >= 350,
      abandon: () => null,
    },
    vieux_lion: {
      badge: "vieux_lion",
      playUntil: 36,
      ballonFocus: true,
      stopAfterFlag: true,
      detect: (c) => !!(c.flags && c.flags.late_ballon),
      abandon: () => null,
    },
    roi_mondial: {
      badge: "roi_mondial",
      playUntil: 40,
      wcFocus: true,
      stopAfterFlag: true,
      detect: (c) => ((c.trophies && c.trophies.worldCup) || 0) >= 3,
      // Mesuré sur 60 000 carrières : celles qui comptent au moins un titre
      // mondial à 28 ans ne sont que 2,4 % du total, et fournissent 100 % des
      // réussites de l'échantillon. Sans cette règle la chasse est inexploitable.
      abandon: (c) =>
        c.age >= 29 && ((c.trophies && c.trophies.worldCup) || 0) < 1
          ? "29 ans sans titre mondial"
          : null,
    },
    taulier: {
      badge: "taulier",
      playUntil: 34, // le score de rôle perd 3 points dès 34 ans : raccrocher au plus tôt
      seekCaptain: true,
      avoidEliteUntil: 25, // `ev_captain_or_leave` : 21-24 ans, club D2/D1 seulement
      preferStayFrom: 20,  // `ev_captain_vote` : 3 saisons au même club, teamRel ≥ 62
      stopAfterFlag: true,
      detect: (c) =>
        !!(c.flags && c.flags.captain) && !!c.natTeam && c.natTeam.role === "leader",
      abandon: (c) => {
        const nat = c.natTeam || {};
        // La fenêtre du brassard se referme à 31 ans (`ev_captain_vote`, aMax 31).
        if (!(c.flags && c.flags.captain) && c.age >= 32) {
          return c.age + " ans sans brassard";
        }
        // Rôle gelé par la retraite internationale : il ne remontera jamais.
        if (nat.retired && nat.role !== "leader") {
          return "retraite internationale sans être cadre";
        }
        return null;
      },
    },
  };
  // Plancher entre deux abandons (un abandon = un rechargement de page). Un
  // emballement est déjà structurellement impossible — après le reload la
  // sauvegarde n'existe plus, donc plus aucune carrière trop âgée à abandonner —
  // ceci ne couvre que le cas pathologique d'une sauvegarde qui ne s'effacerait pas.
  const HUNT_ABANDON_FLOOR = 1500;
  // Coupe des Champions : le pays du club multiplie la chance de la gagner
  // (`COUNTRIES[].contMult`). Un club d'élite portugais ou néerlandais divise
  // par ~3 la composante la plus rare du triplé, un club japonais ou coréen la
  // multiplie par 1,6. Lu EN DIRECT : la v10.11.1 a ajouté `kr` et `eg` à une
  // liste qui n'en comptait que trois, et le repli n'est là que si la table du
  // jeu disparaît.
  const CONT_MULT_FALLBACK = { pt: 0.3, nl: 0.35, jp: 1.6, kr: 1.6, eg: 1.4 };
  function contMultOf(countryId) {
    if (!countryId) return null;
    const table = typeof COUNTRIES !== "undefined" ? COUNTRIES : null;
    if (Array.isArray(table)) {
      const hit = table.find((c) => c && c.id === countryId);
      if (hit) return hit.contMult != null ? hit.contMult : 1;
    }
    const f = CONT_MULT_FALLBACK[countryId];
    return f != null ? f : null;
  }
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

  // Poids des effets « sélection » apparus en v10.3.1. Voir `careerFxScore`
  // pour leur justification mécanique ; valeurs calibrées par Monte Carlo.
  const NAT_BONUS = {
    selector: 0.3,    // par point (0-100)
    standing: 0.18,   // par point (0-100)
    natRole: 14,      // par cran de rôle (sub → rotation → starter → leader)
    tourMinutes: 20,  // par unité de bonus de temps de jeu (clampé ±0,6)
    natNumber: 2,
  };

  // Moment clé décisif : bonus appliqué au succès. La finale de Coupe du Monde
  // ne se compare à rien d'autre — réussir y vaut `standing +8`, `selector +6`,
  // un but ou une passe, et surtout +25 points d'impact sur les cotes de la
  // finale (−15 en cas d'échec). Le bonus est volontairement grand pour que la
  // PROBABILITÉ de réussite l'emporte sur le trait ou la réputation gagnés.
  const KM_BONUS = { wc_final: 70, cup_final: 20, promo_playoff: 16, default: 12 };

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
      // v10.11.1 : 27 → 35 nationalités. `cv` (Cap-Vert) est le profil du défi
      // « Le Taulier » — sans cette entrée, `findSetupCard` retombe sur la
      // première carte et choisit silencieusement la mauvaise nationalité.
      us: "États-Unis", kr: "Corée du Sud", eg: "Égypte", pl: "Pologne",
      se: "Suède", ca: "Canada", ml: "Mali", cv: "Cap-Vert",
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
      // Le jeu versionne son enveloppe (v1 en 9.9, v6 en 10.3.1) et migre en
      // interne les anciennes avant de réécrire à la version courante. On accepte
      // donc toute enveloppe versionnée : tester une valeur exacte revient à se
      // recasser à chaque mise à jour du jeu — c'est ce qui est arrivé en v10.
      if (blob && blob.v >= 1 && blob.g) val = blob.g;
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
    // « Premier de cordée » : depuis la v10.3.1 la convocation ordinaire pose
    // elle-même `flags.early_cap` si elle tombe à 18 ans ou moins. C'est donc
    // exactement ce qu'il faut saisir, alors qu'en v9.9 il fallait la refuser.
    if (fx.natCall) score += HUNT.seekNatCall ? 400 : 10;
    // La sélection est la porte d'entrée de la Coupe du Monde : y renoncer ferme
    // définitivement tout défi qui passe par un titre mondial.
    if (fx.natRetire) score -= WC.wcFocus ? 200 : 6;
    if (fx.retire) score -= 40;
    if (fx.end) score -= 1000;
    if (fx.inj) score -= 2.5 * fx.inj;
    if (fx.ban) score -= 1.5 * fx.ban;
    if (fx.pot) score += 2.5 * fx.pot;

    if (fx.trait) {
      score += TRAIT_BONUS[fx.trait] != null ? TRAIT_BONUS[fx.trait] : 6;
      // `clutch` pèse deux fois sur un titre mondial : +0,15 sur le poids
      // « champion » du tirage de la CDM et +0,08 sur la finale au penalty.
      if (fx.trait === "clutch" && WC.wcFocus) score += 20;
    }
    // `flags.captain` ne vient que de DEUX événements de tout le jeu :
    // `ev_captain_or_leave` (21-24 ans, club D2/D1, rép. ≥ 35) dont l'option
    // « Prendre le brassard » le pose sur 100 % de ses issues, et
    // `ev_captain_vote` (24-31 ans, 3 saisons au club, teamRel ≥ 62) à 55 %.
    // En chasse du Taulier, en rater un coûte toute la carrière.
    if (fx.flag) score += fx.flag === "captain" && HUNT.seekCaptain ? 400 : 4;

    /* --- économie de la sélection (v10.3.1) ------------------------------
     * `tourContribution` pondère l'apport du joueur dans un tour de tournoi :
     *   impact = (35·role.impact + 25·output + 20·selector + 10·standing
     *             + 10·(form+moral)/2) / 100
     * d'où le rapport selector:standing = 2:1, et la domination de `natRole`
     * (un cran vaut 15 à 20 points d'impact). `selector` et `standing` comptent
     * en plus DEUX fois : ils pilotent aussi la progression de rôle d'une saison
     * sur l'autre (`assignNatRole` : + (selector-55)/8). Hors sélection ils ne
     * valent qu'une option future, d'où la décote.
     * Poids calibrés par Monte Carlo sur le vrai moteur (voir tools/simx.mjs). */
    const natScale = WC.natActive ? 1 : 0.25;
    if (fx.selector) score += NAT_BONUS.selector * fx.selector * natScale;
    if (fx.standing) score += NAT_BONUS.standing * fx.standing * natScale;
    if (fx.natRole) score += NAT_BONUS.natRole * fx.natRole * natScale;
    // `tourMinutes` : bonus de temps de jeu du tournoi en cours, clampé ±0,6 par
    // le moteur. Plus de minutes = plus de buts/passes = `output`, et l'accès aux
    // distinctions de tournoi (`wc_golden_ball` exige au moins 3 matchs joués).
    if (fx.tourMinutes) score += NAT_BONUS.tourMinutes * fx.tourMinutes * natScale;
    // Numéro « prime » : quasi cosmétique, un peu de réputation.
    if (fx.natNumber) score += NAT_BONUS.natNumber;

    // `wc_fresh` (« se préserver pour le Mondial ») : ne vaut rien hors année de
    // Coupe du Monde, puisqu'il est consommé au Mondial suivant.
    if (fx.flag === "wc_fresh") score += WC.wcYear ? 20 : -4;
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

  /* Sources de choix indexées par `data-opt`. Deux familles, et un piège :
   *  - EVENTS : `data-opt` est l'index dans le tableau d'options D'ORIGINE ;
   *  - NAT_DILEMMAS (dilemmes de sélection, v10.3.1) : le jeu n'affiche que les
   *    options éligibles et `data-opt` indexe ce tableau FILTRÉ
   *    (game.js : `options.filter(optionEligible)`, avec repli sur la liste
   *    complète si le filtre ne laisse rien).
   * Confondre les deux ferait cliquer la mauvaise option. */
  function choiceSources(career) {
    const out = [];
    const events = typeof EVENTS !== "undefined" ? EVENTS : null;
    if (Array.isArray(events)) {
      for (const ev of events) if (ev && ev.options && ev.options.length) out.push({ def: ev, options: ev.options });
    }
    const dilemmas = typeof NAT_DILEMMAS !== "undefined" ? NAT_DILEMMAS : null;
    if (Array.isArray(dilemmas)) {
      const E = Engine();
      const canFilter = career && E && typeof E.optionEligible === "function";
      for (const d of dilemmas) {
        if (!d || !d.options || !d.options.length) continue;
        let shown = d.options;
        if (canFilter) {
          const ok = d.options.filter((o) => E.optionEligible(career, o));
          if (ok.length) shown = ok;
        }
        out.push({ def: d, options: shown, dilemma: true });
      }
    }
    return out;
  }

  function findEventByButtons(buttons, career) {
    const sources = choiceSources(career);
    if (!sources.length) return null;

    const labels = buttons.map(buttonLabel).filter(Boolean);
    if (!labels.length) return null;

    let best = null;
    let bestScore = 0;

    for (const src of sources) {
      const opts = src.options || [];
      if (!opts.length) continue;
      const optLabels = opts.map((o) => normalizeText(o.label));
      let hits = 0;
      for (const l of labels) {
        if (optLabels.some((ol) => ol === l || ol.includes(l) || l.includes(ol))) hits++;
      }
      const score = hits / Math.max(labels.length, optLabels.length);
      if (hits >= Math.min(2, labels.length) && score > bestScore) {
        bestScore = score;
        best = src;
      } else if (hits === labels.length && hits > 0 && score >= bestScore) {
        bestScore = score;
        best = src;
      }
    }

    // single-option / weak match fallback: require all visible labels present
    if (!best) {
      for (const src of sources) {
        const optLabels = src.options.map((o) => normalizeText(o.label));
        if (labels.every((l) => optLabels.some((ol) => ol === l))) {
          best = src;
          break;
        }
      }
    }
    return best;
  }

  // Renvoie `{ key, options }` : `key` est la clé de premier niveau de
  // KEY_MOMENTS (`wc_final`, `cup_final`, `derby`, …), indispensable pour savoir
  // ce qu'un succès vaut réellement — une finale de Mondial n'est pas un derby.
  function findKeyMomentOptions(buttons) {
    const KM = typeof KEY_MOMENTS !== "undefined" ? KEY_MOMENTS : null;
    if (!KM) return null;
    const labels = buttons.map(buttonLabel);
    const ids = buttons.map((b) => b.dataset.km).filter(Boolean);

    function walk(node, key, out) {
      if (!node) return;
      if (Array.isArray(node)) {
        node.forEach((n) => walk(n, key, out));
        return;
      }
      if (node.options) out.push({ key, options: node.options });
      for (const k of Object.keys(node)) {
        if (k === "options") continue;
        const v = node[k];
        if (v && typeof v === "object") walk(v, key, out);
      }
    }

    const moments = [];
    for (const k of Object.keys(KM)) walk(KM[k], k, moments);

    for (const m of moments) {
      const opts = m.options || [];
      if (ids.length && ids.every((id) => opts.some((o) => o.id === id))) return m;
      const optLabels = opts.map((o) => normalizeText(o.label));
      if (labels.length && labels.every((l) => optLabels.some((ol) => ol === l || ol.includes(l)))) {
        return m;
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

  function scoreKeyMomentOption(opt, career, momentKey) {
    const p = estimateKeyMomentSuccess(opt, career);
    // Ce que vaut un succès dépend entièrement du moment : la finale de Coupe du
    // Monde pèse sur le titre lui-même, un derby ne pèse que sur la réputation.
    const decisive = KM_BONUS[momentKey] != null ? KM_BONUS[momentKey] : KM_BONUS.default;
    // Et plus le moment est décisif, moins ses gains ANNEXES (réputation, trait)
    // doivent peser : sur une finale de Mondial, ce qui est en jeu c'est l'issue,
    // pas le trait qu'on empoche au passage. Sans cette décote, un « geste
    // légendaire » à 46 % l'emportait sur le geste sûr à 50 % parce qu'il
    // rapportait `clutch`. Vaut 1 sur un moment ordinaire, 0,17 sur une finale.
    const sideWeight = KM_BONUS.default / decisive;
    const winScore =
      sideWeight * careerFxScore({ rep: opt.repWin || 2, trait: opt.traitWin }) + decisive;
    const failScore = sideWeight * careerFxScore({ rep: opt.repFail || -2 });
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

  // Le jeu traduit ses libellés en place (locale `en` depuis la v10.3.1) : on
  // lit d'abord `LEVELS` vivant, dont les `short`/`name` sont dans la langue
  // affichée, et on ne retombe sur les littéraux français qu'à défaut.
  function parseLevelText(t) {
    t = normalizeText(t);
    if (!t) return null;

    const levels = typeof LEVELS !== "undefined" ? LEVELS : null;
    if (levels) {
      // Du plus spécifique au moins spécifique : « D1 · Élite » contient « D1 ».
      let best = null;
      for (const id of ["elite", "d1", "d2", "regional"]) {
        const def = levels[id];
        if (!def) continue;
        for (const label of [def.name, def.short]) {
          const n = normalizeText(label);
          if (!n || !t.includes(n)) continue;
          if (!best || n.length > best.len) best = { id, len: n.length };
        }
      }
      if (best) return best.id;
    }

    if (t.includes("élite") || t.includes("elite")) return "elite";
    if (t.includes("d1") || t.includes("première")) return "d1";
    if (t.includes("d2") || t.includes("deuxième")) return "d2";
    if (t.includes("rég") || t.includes("reg")) return "regional";
    return null;
  }

  // Les clubs « exotiques » (Arabie saoudite, États-Unis) paient très bien mais
  // sont exclus du Ballon d'Or par le moteur : ils ne sont donc PAS un niveau,
  // ils se cumulent avec lui. `LEVELS` ne les décrit pas — repli sur le pictogramme.
  function isExoticHint(text) {
    const t = normalizeText(text);
    return t.includes("💰") || t.includes("exotique") || t.includes("exotic");
  }

  function parseLevelFromHint(btn) {
    const hint = btn.querySelector(".opt-hint");
    const text = hint ? hint.textContent : "";
    const level = parseLevelText(text);
    // Une offre exotique sans niveau lisible reste un club huppé : on la traite
    // comme `elite` faute de mieux, mais l'appelant voit le drapeau `exotic`.
    return { level: level || (isExoticHint(text) ? "elite" : null), exotic: isExoticHint(text) };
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

  // Note : `#btn-continue-career` / `#btn-retire-now` ont disparu en v10.3.1.
  // La retraite se pilote désormais depuis le bandeau — voir `retirePolicy`.
  function scoreMercatoButton(btn, career) {
    if (btn.dataset.stay === "1") {
      const curLvl = career && career.club ? LEVEL_RANK[career.club.level] || 0 : 1;
      // `ev_captain_vote` exige 3 saisons au MÊME club et `teamRel >= 62`, que
      // seule l'ancienneté construit : mesuré, la stabilité à partir de 20 ans
      // triple le taux de brassard (1,2 % → 4,3 %). Le bonus doit dominer une
      // offre d'Élite (rang 3 → 24 + salaire×0,4 + 10 de promotion).
      const stayBonus = HUNT.preferStay ? 60 : 0;
      // Staying is fine if already elite / solid
      return { ev: 4 + curLvl * 2 + stayBonus, worst: 0, endP: 0, tone: "neutral" };
    }

    const { level: lvl, exotic } = parseLevelFromHint(btn);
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
    // Club exotique (Arabie saoudite, États-Unis) : très bien payé, mais le
    // moteur en exclut le Ballon d'Or (`rollBallon` refuse `country.exotic`) et
    // la visibilité média y est divisée par deux. L'argent ne compense pas quand
    // la carrière vise les distinctions individuelles.
    if (exotic) {
      ev += WC.ballonFocus ? -30 : 2;
    }
    // Quand la Coupe des Champions compte (triplé), le pays du club pèse : à
    // niveau égal, fuir le Portugal et les Pays-Bas, préférer le Japon.
    if (WC.wcFocus) {
      const mult = contMultOf(clubCountryFromButton(btn));
      if (mult != null) ev -= 14 * (1 - mult);
    }
    // Le Ballon d'Or est refusé hors club `elite`/`d1` : viser une carrière de
    // distinctions individuelles interdit de descendre, quel que soit le salaire.
    if (WC.ballonFocus && rank < LEVEL_RANK.d1) ev -= 40;
    // Symétriquement, `ev_captain_or_leave` n'est proposé qu'en D2/D1 : monter en
    // Élite avant 25 ans ferme la seule source GARANTIE de `flags.captain`.
    if (HUNT.avoidElite && rank >= LEVEL_RANK.elite) ev -= 60;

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
    const isOffer = buttons.some((b) => b.dataset.offer != null || b.dataset.stay === "1");

    if (isEvent && Engine() && typeof EVENTS !== "undefined") {
      const match = findEventByButtons(buttons, career);
      if (match) {
        for (const btn of buttons) {
          const idx = Number(btn.dataset.opt);
          const opt = match.options[idx];
          if (!opt) {
            scored.push({ btn, ev: -999, worst: -999, endP: 0, tone: "neutral" });
            continue;
          }
          // Les options d'un dilemme sont déjà filtrées par éligibilité en amont
          // (c'est ce que `data-opt` indexe) : re-tester les écarterait toutes.
          if (!match.dilemma && career && Engine().optionEligible && !Engine().optionEligible(career, opt)) {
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
      const moment = findKeyMomentOptions(buttons);
      const opts = moment ? moment.options : null;
      // Sans correspondance, un tournoi en cours signe une finale de Mondial.
      const momentKey = moment ? moment.key : WC.tourLive ? "wc_final" : null;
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
          const s = scoreKeyMomentOption({ base, label: buttonLabel(btn) }, career, momentKey);
          scored.push({ btn, ...s });
        } else {
          scored.push({ btn, ...scoreKeyMomentOption(opt, career, momentKey) });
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
      const match = findEventByButtons(buttons, career);
      if (match) {
        for (const btn of buttons) {
          const label = buttonLabel(btn);
          const opt =
            (btn.dataset.opt != null && match.options[Number(btn.dataset.opt)]) ||
            match.options.find((o) => normalizeText(o.label) === label);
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
    retireClickAt: 0, // horodatage du clic sur #btn-retire (arme la confirmation)
  };

  const HUNT = {
    // Relus à chaque tick par le scoring. Tous neutres hors chasse → la
    // politique normale du coach est alors inchangée.
    seekNatCall: false,  // saisir natCall tant que « Premier de cordée » est jouable
    seekCaptain: false,  // « Le Taulier » : ne jamais rater une option qui pose flags.captain
    avoidElite: false,   // « Le Taulier » : l'Élite ferme ev_captain_or_leave (levels d2/d1)
    preferStay: false,   // « Le Taulier » : la stabilité au club ouvre ev_captain_vote
    wcYear: false,       // année de Coupe du Monde : « se préserver » devient utile
    playUntil: 0,        // âge jusqu'auquel refuser la retraite (0 = politique normale)
    done: false, // badge présent dans la progression du jeu : plus rien à chasser
    flagged: false, // objectif déjà atteint sur la carrière en cours
    abandons: 0,      // carrières abandonnées par la chasse (fenêtre fermée)
    baseCareers: 0,   // `careersPlayed` du jeu au démarrage de la chasse
    lastAbandonAt: 0,
    lastPostAt: 0,
  };

  /* ----- volet international ------------------------------------------------
   * Réécrit en v10.3.1 : la Coupe du Monde est un tournoi en 5 tours et la
   * sélection a sa propre économie (`selector`, `standing`, `natRole`). Cet état
   * est recalculé à chaque tick par `wcTick` et lu par le scoring. Il est
   * volontairement SÉPARÉ de `HUNT.playUntil`, qui servait jusqu'ici de proxy
   * implicite « je chasse le triplé » : une cible qui joue longtemps n'est pas
   * forcément une cible qui vise un titre mondial. */
  const WC = {
    natActive: false,   // le joueur est dans le groupe A
    tourLive: false,    // un tournoi est en cours (`natTeam.current`)
    wcYear: false,      // année de Coupe du Monde (année ≡ 2 mod 4)
    wcFocus: false,     // la chasse en cours vise un titre mondial
    ballonFocus: false, // la chasse en cours vise le Ballon d'Or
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

  /* La v10.3.1 a supprimé les boutons `#btn-continue-career` / `#btn-retire-now`
   * de la carte de fin de saison : raccrocher passe désormais par `#btn-retire`,
   * un bouton permanent du bandeau (hors `#game-card`, donc invisible pour
   * `analyzeCard`), masqué tant que `flags.retireOpen` est faux — le jeu ne
   * l'ouvre qu'à `BALANCE.retireUnlockAge` (34 ans). Sans ce pilotage, aucune
   * carrière ne raccroche et toutes courent jusqu'à `ageMax` (42 ans). */
  function retirePolicy(career) {
    if (!career || typeof career.age !== "number") return null;
    // Jamais au milieu d'un tournoi : ce serait abandonner une Coupe du Monde
    // en cours, c'est-à-dire exactement ce qu'on cherche à gagner.
    if (WC.tourLive) return "continue";
    const age = career.age;
    if (HUNT.playUntil) return age >= HUNT.playUntil ? "retire" : "continue";
    const E = Engine();
    const ovr = E && typeof E.ovr === "function" ? E.ovr(career) : 0;
    const peak = career.peakOvr || ovr;
    if (age >= 36) return "retire";
    if (age >= 34 && ovr < peak - 3) return "retire";
    return "continue";
  }

  // La confirmation de retraite est la SEULE modale que l'autopilote s'autorise.
  // Trois verrous : l'autopilote pilote (pas un clic humain), c'est bien lui qui
  // a cliqué `#btn-retire`, et la modale a suivi de moins de 4 s. Le marqueur est
  // à usage unique — remis à zéro dès qu'il est consommé ou qu'un autre bouton
  // est cliqué (`fireClick`). Sans ces verrous, on confirmerait des modales qui
  // effacent la carrière.
  const RETIRE_CONFIRM_WINDOW = 4000;

  function retireConfirmArmed() {
    if (!AP.settings.enabled || AP.orphan) return false;
    if (!AP.retireClickAt) return false;
    return Date.now() - AP.retireClickAt <= RETIRE_CONFIRM_WINDOW;
  }

  function retireButton() {
    const b = document.getElementById("btn-retire");
    if (!b || b.hidden || b.disabled) return null;
    return getComputedStyle(b).display === "none" ? null : b;
  }

  function resolveTarget(screenId) {
    if (screenId === "screen-game") {
      // Avant la carte : la décision de raccrocher se prend dans le bandeau.
      const rb = retireButton();
      if (rb && retirePolicy(getCareer()) === "retire") {
        return { el: rb, sig: "game␞retire", extraDelay: apDelay() };
      }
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
      // Modale = décision humaine, toujours. Unique exception : celle que
      // l'autopilote vient lui-même d'ouvrir en cliquant `#btn-retire`, dans une
      // fenêtre courte et à usage unique. Toute autre modale efface la carrière.
      if (retireConfirmArmed()) {
        const ok = document.getElementById("modal-confirm");
        AP.retireClickAt = 0; // usage unique, quoi qu'il arrive
        if (ok && !ok.disabled) {
          clearPending();
          clickWithTurbo(ok);
          AP.lastClickAt = Date.now();
          setStatus("running", "retraite confirmée");
          return;
        }
      }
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
    // Seul cas où l'autopilote s'autorisera ensuite à confirmer une modale :
    // celle que CE clic va ouvrir. Voir `retireConfirmArmed`.
    AP.retireClickAt = el.id === "btn-retire" ? now : 0;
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

  // Progression du jeu. Depuis la v10.3.1 elle est chiffrée avec le MÊME codec
  // que la sauvegarde ; `decodeSave` retombe sur `JSON.parse` brut quand le
  // préfixe `v1.` est absent, donc l'ancien format en clair reste lisible.
  function gameProgress() {
    try {
      const o = decodeSave(localStorage.getItem(PROGRESS_KEY));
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
    // Publié même sans chasse en cours : le popup affiche les perks à équiper
    // pour la cible SÉLECTIONNÉE, donc avant tout lancement. Sans cible, il n'y
    // a en revanche ni badge ni tentative à décrire.
    const target = AP.settings.huntTarget;
    window.postMessage(
      {
        type: "d11-hunt-progress",
        hunt: {
          target,
          badge: target ? HUNT.done : false,
          flagged: target ? HUNT.flagged : false,
          attempts: target ? huntAttempts() : 0,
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
  /* Le jeu réécrit sa sauvegarde à CHAQUE transition d'écran (13 appels à sa
   * fonction de rendu, tous suivis d'un `setItem`), à partir de la carrière
   * qu'il garde en mémoire. Or `location.reload()` est asynchrone : entre notre
   * `removeItem` et le déchargement réel, un timer déjà armé peut se déclencher
   * et RESSUSCITER la sauvegarde. En Turbo les temporisations du jeu tombent à
   * 10 ms, donc il y a presque toujours un timer en vol — d'où des abandons qui
   * rechargent la page pour rien : « Reprendre » réapparaît et l'autopilote
   * repart sur la carrière qu'on venait de jeter.
   * On mure donc la clé jusqu'au rechargement, plutôt que de courir après.
   * Le filet de sécurité rétablit l'écriture si le rechargement n'a pas lieu :
   * sans lui, un reload bloqué laisserait le jeu incapable de sauvegarder. */
  const SAVE_SEAL_RELEASE = 8000;

  function sealSaveKey() {
    let proto;
    try {
      proto = Object.getPrototypeOf(localStorage);
    } catch (_) {
      return;
    }
    if (!proto || !proto.setItem || proto.__d11Sealed) return;
    const native = proto.setItem;
    proto.setItem = function (key, value) {
      if (key === SAVE_KEY) return; // muré : la carrière abandonnée ne revient pas
      return native.call(this, key, value);
    };
    proto.__d11Sealed = true;
    setT(() => {
      try {
        proto.setItem = native;
        delete proto.__d11Sealed;
      } catch (_) {}
    }, SAVE_SEAL_RELEASE);
  }

  function huntAbandon(reason) {
    const now = Date.now();
    // Plancher dur : un abandon = un rechargement de page. Borne les reloads à
    // 1 / 2,5 s quoi qu'il arrive (bug de lecture d'âge, sauvegarde figée…).
    if (now - HUNT.lastAbandonAt < HUNT_ABANDON_FLOOR) return;
    HUNT.abandons++;
    HUNT.lastAbandonAt = now;
    saveHuntState();
    // Murer AVANT de supprimer : sinon la course est déjà perdue.
    sealSaveKey();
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
    HUNT.seekNatCall = false;
    HUNT.seekCaptain = false;
    HUNT.avoidElite = false;
    HUNT.preferStay = false;
    HUNT.playUntil = 0;
    HUNT.flagged = false;
    WC.wcFocus = false;
    WC.ballonFocus = false;
  }

  /* Les badges ne sont décernés que si `!careerEnded` ET `!storyId` (v10.11.1) :
   * une carrière du mode Histoire n'en débloque AUCUN. Comme `#btn-resume`
   * reprend n'importe quel mode sauvegardé, une chasse lancée par-dessus une
   * partie Histoire tournerait indéfiniment à vide. Le Défi du jour et le Duel
   * ont leur propre progression, hors carrière libre : même traitement. */
  function unbadgeableMode(c) {
    if (!c) return null;
    if (c.storyId) return "mode Histoire : aucun badge n'y est décerné";
    if (c.dailyDate) return "Défi du jour : aucun badge n'y est décerné";
    if (c.duel) return "Duel : aucun badge n'y est décerné";
    return null;
  }

  // État du volet international, relu par le scoring. Indépendant de la chasse :
  // `natActive` / `tourLive` / `wcYear` décrivent la carrière, pas l'objectif.
  function wcTick(c, spec) {
    const nat = (c && c.natTeam) || null;
    WC.natActive = !!(nat && nat.active);
    WC.tourLive = !!(nat && nat.current);
    WC.wcYear = !!(c && isWcYear(c.year));
    WC.wcFocus = !!(spec && spec.wcFocus);
    WC.ballonFocus = !!(spec && spec.ballonFocus);
  }

  function huntTick() {
    const spec = huntSpec();
    if (!spec) {
      huntReset();
      wcTick(getCareer(), null); // le volet international vaut aussi hors chasse
      postHuntProgress(false); // pour l'affichage des perks dans le popup
      return;
    }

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
      // Écrans de création / accueil : pas de carrière à juger. Les leviers qui
      // dépendent de l'âge restent au repos ; aucun mercato n'y est proposé.
      HUNT.flagged = false;
      HUNT.seekNatCall = !!spec.seekNatCall;
      HUNT.seekCaptain = !!spec.seekCaptain;
      HUNT.avoidElite = false;
      HUNT.preferStay = false;
      wcTick(null, spec);
      postHuntProgress(false);
      return;
    }

    // Carrière d'un mode qui ne décerne aucun badge : l'autopilote continue de
    // jouer (c'est peut-être un choix du joueur) mais la chasse s'abstient — ni
    // déviation de politique, ni abandon, ni tentative comptée.
    const dead = unbadgeableMode(c);
    if (dead) {
      huntReset();
      wcTick(c, null);
      setStatus("hunt", dead);
      postHuntProgress(false);
      return;
    }

    wcTick(c, spec);
    HUNT.flagged = !!spec.detect(c);

    const nat = c.natTeam || {};
    // v10.3.1 : `fx.natCall` pose LUI-MÊME `flags.early_cap` quand la convocation
    // tombe à 18 ans ou moins (engine.js). En v9.9 c'était l'inverse — accepter
    // condamnait le défi — d'où l'ancien blocage, devenu un sabotage.
    HUNT.seekNatCall =
      !!spec.seekNatCall && !HUNT.flagged && !nat.active && !nat.retired && (c.age || 0) <= 18;

    // Leviers du Taulier. Les deux premiers ne servent plus une fois le brassard
    // obtenu : les relâcher rend la fin de carrière (et donc l'OVR à 34 ans, qui
    // décide du rôle « Cadre ») à la politique normale.
    const hasCaptain = !!(c.flags && c.flags.captain);
    HUNT.seekCaptain = !!spec.seekCaptain && !hasCaptain;
    HUNT.avoidElite =
      spec.avoidEliteUntil > 0 && !hasCaptain && (c.age || 0) < spec.avoidEliteUntil;
    HUNT.preferStay = spec.preferStayFrom > 0 && (c.age || 0) >= spec.preferStayFrom;
    postHuntProgress(false);

    // Objectif acquis : il reste à mener la carrière à la retraite, sinon le
    // badge n'est jamais calculé. L'autopilote normal s'en charge — rien à
    // forcer ici (la pastille passe à « CHASSE ★», le popup détaille l'état).
    if (HUNT.flagged) {
      // Objectif atteint : plus une seule saison à jouer au-delà, on raccroche
      // dès que le jeu le permet pour que le badge soit calculé au plus vite.
      if (spec.stopAfterFlag) HUNT.playUntil = Math.min(HUNT.playUntil, c.age || 0);
      return;
    }

    // Abandon précoce : chaque cible décide. Mesuré : pour le triplé aucune règle
    // n'améliore l'efficacité (les carrières mal parties finissent par rapporter) ;
    // pour early_cap et GOAT la fenêtre se ferme pour de bon.
    if (typeof c.age !== "number" || c.careerEnded) return;
    const reason = spec.abandon(c);
    if (!reason) return;

    // L'abandon recharge la page : réservé à l'autopilote. En jeu manuel, la
    // chasse se contente d'ajuster les recommandations et d'afficher l'état.
    if (AP.settings.enabled && !AP.orphan) huntAbandon(reason);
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
      // huntTick avant annotateCard : il fixe HUNT.seekNatCall, que le scoring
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
        window.__d11 = {
          AP, AP_SPEEDS, getCareer, goalTick, apTick, huntTick,
          gameProgress, decodeSave, careerFxScore, scoreOption, huntSpec, HUNT, WC,
          HUNT_TARGETS, NAT_BONUS, KM_BONUS, findEventByButtons, retirePolicy, sealSaveKey,
          scoreMercatoButton, contMultOf, unbadgeableMode,
        };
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
