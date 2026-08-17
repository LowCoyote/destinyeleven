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

  // Boutique du jeu (`PERKS`) : nom, coût en jetons, et ce que le perk apporte
  // à une chasse. Le jeu n'en laisse équiper que DEUX à la fois, donc chaque
  // liste ci-dessous en compte exactement deux.
  const PERK_INFO = {
    scout: { icon: "📣", name: "Déjà repéré", cost: 200, why: "réputation de départ +15" },
    nest_egg: { icon: "💰", name: "Cuillère d'argent", cost: 250, why: "+2 M€ au départ" },
    gifted: { icon: "🎓", name: "Don précoce", cost: 400, why: "+4 en technique" },
    prodige: { icon: "🌟", name: "Pépite", cost: 600, why: "plafond de potentiel plus haut" },
    captain: { icon: "🗣️", name: "Tempérament de chef", cost: 800, why: "trait Leader au départ" },
    ironman: { icon: "🦾", name: "Chevilles en titane", cost: 700, why: "déclin et blessures réduits" },
    genius: { icon: "🧠", name: "Vision du jeu", cost: 700, why: "technique accélérée avant 23 ans" },
  };
  const MAX_EQUIPPED = 2;
  // Perks par défaut : la réputation de départ et la technique de départ pèsent
  // sur toutes les chasses qui visent des distinctions individuelles.
  const DEFAULT_PERKS = ["scout", "gifted"];
  // Les défis qui exigent une carrière menée à 42 ans (ou un OVR encore haut à
  // 34) préfèrent la longévité : le trait `ironman` réduit de 30 à 40 % le
  // déclin physique après 34 ans et raccourcit les blessures de 40 %.
  const LONGEVITY_PERKS = ["scout", "ironman"];

  // Profils optimaux mesurés en simulant le moteur du jeu (v10.3.1 pour les
  // trois premières cibles, v10.11.1 pour les suivantes). `rate` = probabilité
  // par carrière SOUS la politique de chasse (règle d'abandon comprise),
  // utilisée pour afficher la progression cumulée. `group` classe l'entrée dans
  // la liste déroulante, `hint` est l'explication affichée sous le bouton.
  const HUNT_META = {
    early_cap: {
      label: "🐤 Premier de cordée",
      short: "Premier de cordée",
      group: "rare",
      rate: 0.0265,
      perks: DEFAULT_PERKS,
      hint:
        "<strong>🐤 Premier de cordée</strong> — être convoqué en sélection A avant 19 ans. " +
        "Profil <em>France · Attaquant · Fils de sportif pro</em>. Depuis la v10.3.1 la convocation " +
        "« ordinaire » <strong>donne</strong> le défi au lieu de le condamner : la chasse l'accepte " +
        "désormais, et elle exige un club en D1 ou Élite, d'où le choix d'une grande nation. " +
        "<strong>Abandonne la carrière dès 19 ans</strong> sans convocation. ~1 réussite / " +
        "<strong>38 carrières</strong>, quelques minutes en Turbo.",
      // v10.3.1 : les seuils à 18 ans sont tombés à 74 d'OVR / 36 de réputation,
      // mais la convocation exige désormais un club en D1 ou Élite. Les grandes
      // nations, qui en ont le plus, l'emportent donc largement — l'inverse de
      // la v9.9, où il fallait une nation de poids moyen. `sportif` reste
      // indispensable : sa réputation de départ (32) frôle la barre des 36.
      preset: { nationality: "fr", position: "att", origin: "sportif", lifestyle: "pro", entourage: "shark" },
    },
    triple: {
      label: "🎯 Triplé mythique",
      short: "Triplé mythique",
      group: "rare",
      rate: 0.0049,
      perks: DEFAULT_PERKS,
      hint:
        "<strong>🎯 Triplé mythique</strong> — championnat + Coupe des Champions + Coupe du Monde " +
        "la même saison. Profil <em>France · Attaquant · Quartier populaire</em>. La Coupe du Monde " +
        "n'a lieu qu'une année sur quatre (à 20, 24, 28, 32, 36 et 40 ans) : la chasse " +
        "<strong>refuse la retraite jusqu'à 40 ans</strong> puis raccroche, les saisons 41-42 ne " +
        "contenant aucun Mondial. Pas d'abandon précoce — mesuré inutile. ~1 réussite / " +
        "<strong>217 carrières</strong>, de l'ordre de <strong>1 h en Turbo</strong>.",
      // Le poids CDM n'est plus élevé au carré en v10.3.1, mais reste dominant.
      // Attaquant devance nettement défenseur, contrairement à la v9.9.
      preset: { nationality: "fr", position: "att", origin: "quartier", lifestyle: "pro", entourage: "shark" },
    },
    goat: {
      label: "🐐 Goat",
      short: "Goat",
      group: "rare",
      rate: 0.00083,
      perks: DEFAULT_PERKS,
      hint:
        "<strong>🐐 Goat</strong> — <strong>4 Ballons d'Or et une Coupe du Monde</strong>, la seule " +
        "façon de dépasser 97 à la fiche finale (98, ou 99 avec 5 et 2). Profil <em>France · " +
        "Attaquant · Quartier populaire</em>, retraite à 36 ans (le Ballon d'Or s'éteint après 34, " +
        "pas le Mondial). Mesuré sur 150 000 carrières : les <strong>prodiges</strong> fournissent " +
        "76 % des réussites, donc la chasse <strong>abandonne aussitôt toute carrière sans don " +
        "précoce</strong> — 8× moins de saisons à jouer par badge, et une tentative ratée ne coûte " +
        "rien. ~1 réussite / <strong>1 200 carrières</strong>, mais l'essentiel est écarté d'emblée : " +
        "comptez <strong>1 h 30 en Turbo</strong>. La v10.11.1 a assoupli le 4ᵉ Ballon d'Or (frein " +
        "×0,5 au lieu de ×0,2 quand la saison est énorme), pour un gain mesuré d'environ 15 % qui " +
        "reste dans le bruit. Le badge est hors « Palmarès Absolu ».",
      // Il faut 4 Ballons d'Or ET une Coupe du Monde. Le Ballon d'Or exige un
      // club d'élite européen (+2,2 pts contre +0,8 ailleurs) et un OVR ≥ 85 :
      // la France cumule le poids maximal (1,0), quatre clubs d'élite et le
      // continent qui paie. L'Argentine, malgré un poids CDM de 1,0, n'a aucun
      // club d'élite. Attaquant et milieu sont à égalité ; défenseur est éliminé.
      preset: { nationality: "fr", position: "att", origin: "quartier", lifestyle: "pro", entourage: "shark" },
    },

    /* ----- défis de la v10.11.1 ----- */
    def_scorer: {
      label: "🛡️ Monté sur corner",
      short: "Monté sur corner",
      group: "facile",
      rate: 0.485,
      perks: LONGEVITY_PERKS,
      hint:
        "<strong>🛡️ Monté sur corner</strong> — 60 buts en carrière <strong>en tant que " +
        "défenseur</strong>. Profil <em>France · Défenseur · Quartier populaire</em>. Le seul levier " +
        "est la durée : la chasse <strong>ne raccroche jamais avant le seuil</strong> et laisse le " +
        "jeu clore la carrière à 42 ans. Mesuré 25 % en s'arrêtant à 34 ans, 40 % à 38, " +
        "<strong>48 % à 42</strong> — soit à peu près une carrière sur deux, sans aucun abandon.",
      preset: { nationality: "fr", position: "def", origin: "quartier", lifestyle: "pro", entourage: "shark" },
    },
    nat_scorer: {
      label: "🎽 L'hymne et le but",
      short: "L'hymne et le but",
      group: "facile",
      rate: 0.29,
      perks: LONGEVITY_PERKS,
      hint:
        "<strong>🎽 L'hymne et le but</strong> — 50 buts en sélection nationale. Profil " +
        "<em>France · Attaquant · Quartier populaire</em>. Les buts internationaux tombent par " +
        "saison de sélection : là encore seule la durée compte, et la chasse joue jusqu'à 42 ans. " +
        "Mesuré 10 % à 34 ans, 19 % à 38, <strong>29 % à 42</strong>.",
      preset: { nationality: "fr", position: "att", origin: "quartier", lifestyle: "pro", entourage: "shark" },
    },
    playmaker: {
      label: "🎩 Distributeur de caviars",
      short: "Distributeur de caviars",
      group: "facile",
      rate: 0.19,
      perks: LONGEVITY_PERKS,
      hint:
        "<strong>🎩 Distributeur de caviars</strong> — 350 passes décisives en carrière. Profil " +
        "<em>France · Milieu · Quartier populaire</em> : le milieu a un taux de passe de 0,40 contre " +
        "0,18 pour l'attaquant et 0,09 pour le défenseur, aucun autre poste n'y arrive. Carrière " +
        "menée jusqu'à 42 ans. Mesuré 8 % à 34 ans, 16 % à 38, <strong>19 % à 42</strong>.",
      preset: { nationality: "fr", position: "mil", origin: "quartier", lifestyle: "pro", entourage: "shark" },
    },
    taulier: {
      label: "🎖️ Le Taulier",
      short: "Le Taulier",
      group: "rare",
      rate: 0.029,
      perks: LONGEVITY_PERKS,
      hint:
        "<strong>🎖️ Le Taulier</strong> — porter le brassard en club <strong>et</strong> être cadre " +
        "de sa sélection à la fin. Profil <em>Cap-Vert · Milieu · Quartier populaire</em>. Deux " +
        "verrous indépendants : le brassard ne vient que de <strong>deux événements</strong> de tout " +
        "le jeu, dont un qui exige trois saisons au même club — la chasse <strong>préfère donc " +
        "rester à partir de 20 ans</strong>, ce qui triple le taux de brassard (1,2 % → 4,3 %) et " +
        "fait passer le défi de 1,3 % à 2,9 %. Et le rang « Cadre » se mesure contre une " +
        "barre proportionnelle au poids de la nation : une petite sélection l'abaisse de ~7 points " +
        "d'OVR (56 % de réussite contre 34 % avec la France). Comme le score perd 3 points à 34 ans, " +
        "la chasse <strong>raccroche dès que le jeu l'autorise</strong>. Abandon à 32 ans sans " +
        "brassard, ou sur une retraite internationale hors « Cadre ». ~1 réussite / " +
        "<strong>34 carrières</strong>.",
      preset: { nationality: "cv", position: "mil", origin: "quartier", lifestyle: "pro", entourage: "shark" },
    },
    vieux_lion: {
      label: "🦁 Vieux Lion",
      short: "Vieux Lion",
      group: "rare",
      rate: 0.0295,
      perks: LONGEVITY_PERKS,
      hint:
        "<strong>🦁 Vieux Lion</strong> — remporter le Joueur d'Or <strong>à 33 ans ou plus</strong>. " +
        "Profil <em>France · Milieu · Quartier populaire</em>. Le facteur d'âge du Ballon d'Or vaut " +
        "encore 1 jusqu'à 34 ans inclus, puis s'effondre à 0,35 : la fenêtre utile est 33-34 ans, et " +
        "le taux plafonne dès une retraite à 36 ans (2,6 % en s'arrêtant à 34, <strong>3,0 % à " +
        "36</strong>, puis plus rien). Jouer au-delà ne coûte que du temps. ~1 réussite / " +
        "<strong>34 carrières</strong>.",
      preset: { nationality: "fr", position: "mil", origin: "quartier", lifestyle: "pro", entourage: "shark" },
    },
    roi_mondial: {
      label: "👑 Le Roi",
      short: "Le Roi",
      group: "rare",
      rate: 0.00025,
      perks: DEFAULT_PERKS,
      hint:
        "<strong>👑 Le Roi</strong> — <strong>trois</strong> Coupes du Monde. Profil <em>Argentine · " +
        "Attaquant · Prodige du futsal</em>. Le défi le plus dur du jeu après le Palmarès Absolu, " +
        "~10× Goat : une édition tous les quatre ans, donc six rendez-vous dans une carrière, et " +
        "15 réussites seulement sur 60 000 carrières simulées. La chasse <strong>abandonne à 29 ans " +
        "toute carrière sans titre mondial</strong> — mesuré, ces 2,4 % de carrières fournissent la " +
        "totalité des réussites, ce qui divise par 20 à 40 le temps par badge. Comptez malgré tout " +
        "<strong>plusieurs heures en Turbo</strong>.",
      preset: { nationality: "ar", position: "att", origin: "futsal", lifestyle: "pro", entourage: "shark" },
    },
  };
  // Ordre d'affichage dans la liste déroulante, du plus accessible au plus rare.
  const HUNT_ORDER = [
    "def_scorer", "nat_scorer", "playmaker",
    "vieux_lion", "taulier", "early_cap", "triple", "goat", "roi_mondial",
  ];
  const HUNT_GROUPS = { facile: "Accessibles", rare: "Rares" };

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
  // Une liste déroulante pour les 9 cibles + un bouton unique. La cible visée
  // est celle du `<select>` ; `settings.huntTarget` est celle qui TOURNE.
  const huntSelect = document.getElementById("ap-hunt-select");
  const huntGo = document.getElementById("ap-hunt-go");
  const huntWarn = document.getElementById("ap-hunt-warn");
  const huntStatusEl = document.getElementById("ap-hunt-status");
  const huntHint = document.getElementById("ap-hunt-hint");
  const huntPerksEl = document.getElementById("ap-hunt-perks");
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
  // La liste des défis n'est positionnée d'autorité qu'une fois, à l'ouverture.
  let huntSeeded = false;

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

  // Remplit la liste déroulante une fois pour toutes, groupée par difficulté.
  function fillHuntSelect() {
    if (!huntSelect || huntSelect.options.length) return;
    const groups = {};
    for (const target of HUNT_ORDER) {
      const meta = HUNT_META[target];
      if (!meta) continue;
      const g = meta.group || "rare";
      if (!groups[g]) {
        const el = document.createElement("optgroup");
        el.label = HUNT_GROUPS[g] || g;
        groups[g] = el;
        huntSelect.appendChild(el);
      }
      const o = document.createElement("option");
      o.value = target;
      o.textContent = meta.label + "  ·  1/" + Math.round(1 / meta.rate);
      groups[g].appendChild(o);
    }
  }

  /* Perks recommandés pour le défi affiché, avec leur état quand la page du jeu
   * l'a publié (`hunt.perks` = équipés, `hunt.owned` = achetés). Trois cas :
   * équipé, acheté mais pas équipé, pas encore acheté. Sans données de la page
   * (popup ouvert hors du jeu), on se contente de la liste et du coût.
   * On lit `hunt` brut et non le `h` filtré par cible : la boutique est liée au
   * COMPTE, pas à la chasse, donc l'état vaut quelle que soit la cible publiée. */
  function renderPerks(meta, h) {
    if (!huntPerksEl) return;
    const ids = (meta && meta.perks) || DEFAULT_PERKS;
    if (!ids.length) { huntPerksEl.hidden = true; return; }
    const known = h && Array.isArray(h.perks);
    const equipped = known ? h.perks : [];
    const owned = (h && Array.isArray(h.owned)) ? h.owned : [];

    huntPerksEl.textContent = "";
    const title = document.createElement("div");
    title.className = "perks__title";
    const missing = known ? ids.filter((id) => !equipped.includes(id)).length : 0;
    title.textContent = known && !missing
      ? `Perks à équiper (${ids.length}/${MAX_EQUIPPED}) — tout est prêt`
      : `Perks à équiper (${ids.length}/${MAX_EQUIPPED})`;
    huntPerksEl.appendChild(title);

    for (const id of ids) {
      const info = PERK_INFO[id] || { icon: "🎁", name: id, cost: null, why: "" };
      const state = !known
        ? { cls: "", label: "" }
        : equipped.includes(id)
          ? { cls: "is-ok", label: "✔ équipé" }
          : owned.includes(id)
            ? { cls: "is-equip", label: "⚠ à équiper" }
            : { cls: "is-buy", label: "✖ à acheter" };

      const row = document.createElement("div");
      row.className = "perk " + state.cls;
      const name = document.createElement("span");
      name.className = "perk__name";
      name.textContent = info.icon + " " + info.name;
      if (info.why) {
        const why = document.createElement("span");
        why.className = "perk__why";
        why.textContent = info.why;
        name.appendChild(why);
      }
      row.appendChild(name);
      if (info.cost != null) {
        const cost = document.createElement("span");
        cost.className = "perk__cost";
        cost.textContent = info.cost + " 🪙";
        row.appendChild(cost);
      }
      if (state.label) {
        const st = document.createElement("span");
        st.className = "perk__state";
        st.textContent = state.label;
        row.appendChild(st);
      }
      huntPerksEl.appendChild(row);
    }
    huntPerksEl.hidden = false;
  }

  function renderHunt() {
    fillHuntSelect();
    const active = settings.huntTarget;
    // La progression publiée par la page peut concerner une autre cible : ne s'y
    // fier que si elle correspond à la chasse en cours.
    const h = hunt && (!hunt.target || hunt.target === active) ? hunt : null;
    const done = !!(h && h.badge);
    const running = !!HUNT_META[active];

    // Une chasse EN COURS verrouille la liste : en changer sans arrêter
    // laisserait le profil, la retraite et les leviers désynchronisés. Une fois
    // le défi débloqué la chasse est finie — la liste se rouvre.
    const locked = running && !done;
    // La liste n'est recalée de force que si elle est verrouillée, ou à la
    // première ouverture du popup (pour retrouver la chasse mémorisée). Sinon on
    // RESPECTE le choix de l'utilisateur, sans quoi chaque sélection serait
    // aussitôt annulée par le rendu suivant.
    if (locked || (!huntSeeded && running)) {
      huntSelect.value = active;
      huntSeeded = true;
    }
    const shown = HUNT_META[huntSelect.value] ? huntSelect.value : HUNT_ORDER[0];
    if (huntSelect.value !== shown) huntSelect.value = shown;
    const meta = HUNT_META[shown];

    huntSelect.disabled = locked;
    huntGo.textContent = done && running
      ? "✔ Débloqué · terminer la chasse"
      : running ? "⏹ Arrêter la chasse" : "▶ Lancer la chasse";
    huntGo.classList.toggle("on", running);
    huntGo.disabled = false;
    if (huntHint) huntHint.innerHTML = meta && meta.hint ? meta.hint : "";
    // Les perks décrivent la cible AFFICHÉE : c'est un préparatif, on veut le
    // voir avant de lancer, pas seulement pendant.
    renderPerks(meta, hunt);

    // Statut et avertissements décrivent la chasse QUI TOURNE, pas la cible
    // affichée dans la liste : le défi débloqué se rouvre, l'utilisateur peut
    // donc déjà être en train d'en regarder un autre.
    const live = HUNT_META[active] || null;
    if (!running || !live) {
      huntWarn.hidden = true;
      huntStatusEl.textContent = "chasse : inactive";
      huntStatusEl.className = "status";
      return;
    }
    if (done) {
      huntWarn.hidden = true;
      huntStatusEl.textContent = "chasse : « " + live.short + " » débloqué 🎉";
      huntStatusEl.className = "status goal";
      return;
    }

    // Avertissement de dérive du profil. Les perks manquants ne sont plus
    // répétés ici : le bloc `#ap-hunt-perks` les détaille au-dessus, avec leur
    // coût et leur état.
    const problems = [];
    const off = Object.entries(live.preset).filter(([k, v]) => settings.prefs[k] !== v);
    if (off.length) {
      problems.push("Profil modifié (" + off.length + " réglage" + (off.length > 1 ? "s" : "") +
        ") : relancez la chasse pour restaurer le profil optimal.");
    }
    huntWarn.hidden = !problems.length;
    huntWarn.textContent = problems.join(" ");

    const n = h ? h.attempts : 0;
    let txt = live.short + " · tentative " + (n + 1);
    if (h && h.flagged) txt += " · défi acquis, carrière à finir";
    else if (n > 0) txt += " · " + Math.round(100 * (1 - Math.pow(1 - live.rate, n))) + " % de chances écoulées";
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
  huntGo.addEventListener("click", () => {
    // Bouton bascule : s'il tourne, on arrête ; sinon on lance la cible choisie.
    const turningOn = !HUNT_META[settings.huntTarget];
    const target = turningOn ? huntSelect.value : settings.huntTarget;
    if (turningOn && !HUNT_META[target]) return;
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
  });

  // Changer de cible hors chasse : rafraîchir l'explication et l'avertissement.
  huntSelect.addEventListener("change", renderHunt);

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
