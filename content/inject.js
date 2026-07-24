(() => {
  "use strict";

  const SAVE_KEY = "destinyEleven_current";
  const SAVE_SECRET = "d11·5c3n3·k3y·v1·2026";
  const FLAG = "d11_coach_enabled";
  const LEVEL_RANK = { regional: 0, d2: 1, d1: 2, elite: 3 };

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

  function getCareer() {
    try {
      const blob = decodeSave(localStorage.getItem(SAVE_KEY));
      if (blob && blob.v === 1 && blob.g) return blob.g;
    } catch (_) {}
    return null;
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
    if (fx.natCall) score += 10;
    if (fx.natRetire) score -= 6;
    if (fx.retire) score -= 40;
    if (fx.end) score -= 1000;
    if (fx.inj) score -= 2.5 * fx.inj;
    if (fx.ban) score -= 1.5 * fx.ban;
    if (fx.pot) score += 2.5 * fx.pot;

    if (fx.trait) {
      score += TRAIT_BONUS[fx.trait] != null ? TRAIT_BONUS[fx.trait] : 6;
    }
    if (fx.flag) score += 4;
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

  function parseLevelFromHint(btn) {
    const hint = btn.querySelector(".opt-hint");
    const t = normalizeText(hint ? hint.textContent : "");
    if (t.includes("élite") || t.includes("elite")) return "elite";
    if (t.includes("d1") || t.includes("première")) return "d1";
    if (t.includes("d2") || t.includes("deuxième")) return "d2";
    if (t.includes("rég") || t.includes("reg")) return "regional";
    if (t.includes("exotique") || t.includes("💰")) return "elite"; // exotic = high money, treat as elite-ish
    return null;
  }

  function scoreMercatoButton(btn, career) {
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

    return {
      ev,
      worst: ev - 4,
      endP: 0,
      tone: rank > curRank ? "great" : rank < curRank ? "bad" : "good",
    };
  }

  /* ---------------- UI ---------------- */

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

  function cardSignature(card) {
    const btns = [...card.querySelectorAll(".opt-btn")];
    return btns.map((b) => b.outerHTML).join("|").slice(0, 800);
  }

  function annotateCard() {
    updatePill();
    if (!enabled) return;

    const card = document.getElementById("game-card");
    if (!card) return;
    const buttons = [...card.querySelectorAll(".opt-btn")].filter(
      (b) => !b.disabled && !b.classList.contains("thinking")
    );
    if (!buttons.length) return;

    const sig = cardSignature(card);
    if (sig === lastSig && card.querySelector(".d11-coach-badge")) return;

    // Fresh card — wipe previous meta if DOM was reused oddly
    card.querySelectorAll(".d11-coach-meta, .d11-coach-badge").forEach((n) => n.remove());
    buttons.forEach((b) => b.classList.remove("d11-coach-best", "d11-coach-scored"));

    const career = getCareer();
    const scored = [];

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
    }

    if (!scored.length && isKm) {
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
      for (const btn of buttons) {
        scored.push({ btn, ...scoreMercatoButton(btn, career) });
      }
    }

    // Fallback: if still nothing, try event match anyway
    if (!scored.length) {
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
        for (const btn of buttons) {
          scored.push({ btn, ...scoreMercatoButton(btn, career) });
        }
      }
    }

    if (!scored.length) return;

    const best = pickBest(scored);
    annotateButtons(
      scored.map((s) => s.btn),
      scored,
      best
    );
    lastSig = sig;
  }

  let annotateTimer = null;
  function annotateSoon() {
    clearTimeout(annotateTimer);
    annotateTimer = setTimeout(annotateCard, 60);
  }

  function waitForEngine(cb) {
    let n = 0;
    const t = setInterval(() => {
      n++;
      if (window.Engine && typeof EVENTS !== "undefined") {
        clearInterval(t);
        cb();
      } else if (n > 200) {
        clearInterval(t);
        cb(); // still try DOM-only heuristics
      }
    }, 100);
  }

  function start() {
    ensurePill();
    annotateSoon();

    const root = document.getElementById("app") || document.body;
    const obs = new MutationObserver(() => {
      ensurePill();
      updatePill();
      annotateSoon();
    });
    obs.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  }

  // Listen for popup → page sync via postMessage from bridge
  window.addEventListener("message", (e) => {
    if (!e.data || e.data.type !== "d11-coach-sync") return;
    enabled = !!e.data.enabled;
    try {
      localStorage.setItem(FLAG, enabled ? "1" : "0");
    } catch (_) {}
    if (!enabled) clearAnnotations();
    updatePill();
    if (enabled) annotateSoon();
  });

  waitForEngine(start);
})();
