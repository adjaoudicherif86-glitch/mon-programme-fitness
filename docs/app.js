/* Mon Programme Fitness — V6
   Stockage : localStorage de ce navigateur (toujours en premier, marche sans réseau)
   + synchronisation Supabase optionnelle (compte personnel) + export/import JSON. */
(() => {
"use strict";

const APP_VERSION = "9.2.0";
const KEY = "mpf.v5"; // ne jamais changer : c'est là que sont tes séances sur chaque appareil
const EX = window.EXERCISES, SES = window.SESSIONS, MUS = window.MUSCLES, CARDIO = window.CARDIO, ANA = window.ANATOMY;
const EXI = Object.fromEntries(EX.map(e => [e.id, e]));
/* Exercices ajoutés (bibliothèque ou créés par toi) : leur fiche voyage avec la séance (w.defs). */
const DEFS = {};
function exOf(id) {
  if (EXI[id]) return EXI[id];
  if (DEFS[id]) return DEFS[id];
  const scan = d => { if (d) for (const k in d) DEFS[k] = d[k]; };
  try { for (const w of DB.workouts) scan(w.defs); scan(DB.draft && DB.draft.defs); scan(DB.editBuf && DB.editBuf.defs); for (const k in (DB.settings.extras || {})) for (const d of DB.settings.extras[k]) DEFS[d.id] = d; } catch (e) {}
  return DEFS[id] || null;
}
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const view = $("#view");

/* ───────────── Utilitaires ───────────── */
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
const pad2 = n => String(n).padStart(2, "0");
const isoDay = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const parseDay = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const fmtDay = (s, o = { weekday: "long", day: "numeric", month: "long" }) => parseDay(s).toLocaleDateString("fr-FR", o);
const fmtShort = s => parseDay(s).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const num = v => { if (v === "" || v == null) return null; const n = Number(String(v).replace(",", ".").trim()); return Number.isFinite(n) ? n : NaN; };
const fmtKg = n => (n == null ? "–" : (Math.round(n * 100) / 100).toLocaleString("fr-FR"));
const fmtVol = v => v >= 1000 ? (v / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) + " t" : Math.round(v).toLocaleString("fr-FR") + " kg";
const mondayOf = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); const k = (x.getDay() + 6) % 7; x.setDate(x.getDate() - k); return x; };
const repTxt = e => `${e.reps[0]}–${e.reps[1]}${e.type === "time" ? " s" : ""}${e.parBras ? " /bras" : ""}`;
const restTxt = s => s >= 60 ? `${Math.floor(s / 60)}:${pad2(s % 60)}` : `${s} s`;
const img = (id, i = 0) => { const e = exOf(id); if (e && e.lib) return i === 0 ? e.img0 : (e.img1 || e.img0); return `img/ex/${id}-${i}.jpg`; };
const thumb = id => { const e = exOf(id); if (e && e.lib) return e.thumb; if (e && e.custom) return null; return `img/ex/${id}-0.jpg`; };
const thumbHTML = (id, cls = "thumb") => { const t = thumb(id); if (t) return `<img class="${cls}" src="${t}" alt="" loading="lazy">`; const e = exOf(id); return `<span class="${cls} ph-body">${e ? bodySVG("front", partState(e.P, e.S)) : ""}</span>`; };

/* ───────────── Stockage ───────────── */
let storageOK = true;
function blankDB() {
  return { app: "mon-programme-fitness", version: 6, workouts: [], weights: [], meals: [], draft: null, editBuf: null,
    settings: { autoRest: true, goalKg: 77, startKg: null, profileUpdatedAt: null, profileDirty: false },
    sync: { url: "", key: "", userId: null, email: null, cursor: {}, lastAt: null, lastError: null } };
}
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blankDB();
    const d = JSON.parse(raw);
    const b = blankDB();
    if (!d.version || d.version < 6) {
      // Avant toute migration, on garde une copie intacte des données de l'ancienne version.
      try { if (!localStorage.getItem("mpf.backup.v5")) localStorage.setItem("mpf.backup.v5", raw); } catch (e) {}
    }
    const out = { ...b, ...d, version: 6,
      settings: { ...b.settings, ...(d.settings || {}) },
      sync: { ...b.sync, ...(d.sync || {}), cursor: { ...((d.sync || {}).cursor || {}) } },
      workouts: Array.isArray(d.workouts) ? d.workouts : [],
      weights: Array.isArray(d.weights) ? d.weights : [], meals: Array.isArray(d.meals) ? d.meals : [] };
    // tout ce qui n'a jamais été envoyé au cloud est marqué « à envoyer »
    for (const w of out.workouts) if (!w.syncedAt && w.dirty === undefined) w.dirty = true;
    return out;
  } catch (e) { storageOK = false; return blankDB(); }
}
let DB = load();
let saveT = null;
function saveNow() {
  clearTimeout(saveT); saveT = null;
  try { localStorage.setItem(KEY, JSON.stringify(DB)); storageOK = true; }
  catch (e) { storageOK = false; toast("Impossible d'enregistrer dans ce navigateur. Exporte une sauvegarde (Réglages)."); }
}
const save = () => { clearTimeout(saveT); saveT = setTimeout(saveNow, 250); };
addEventListener("pagehide", () => saveT && saveNow());
document.addEventListener("visibilitychange", () => { if (document.hidden && saveT) saveNow(); });
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
saveNow();

/* Toute modification d'une séance terminée, d'une pesée ou de l'objectif passe par ici :
   la donnée est datée et marquée « à synchroniser ». */
function markDirty(rec) { rec.updatedAt = new Date().toISOString(); rec.dirty = true; rec._v = (rec._v || 0) + 1; scheduleSync(); }

const live = () => DB.workouts.filter(w => !w.deleted && w.status === "done");
const sorted = () => live().sort((a, b) => (b.date + (b.finishedAt || "")).localeCompare(a.date + (a.finishedAt || "")));

/* ───────────── Calculs ───────────── */
const doneSets = (w, exId) => ((w.entries[exId] || {}).sets || []).filter(s => s.done && num(s.reps) > 0);
function setVol(e, s) { if (e.type === "time" || e.assist) return 0; const k = num(s.kg), r = num(s.reps); return k > 0 && r > 0 ? k * r : 0; }
function wVol(w) { let v = 0; for (const id in w.entries) { const e = exOf(id); if (!e) continue; for (const s of doneSets(w, id)) v += setVol(e, s); } return v; }
function wSets(w) { let n = 0; for (const id in w.entries) n += doneSets(w, id).length; return n; }
function wTotalSets(w) { let n = 0; for (const id in w.entries) n += (w.entries[id].sets || []).length; return n; }
function prevFor(exId, excludeId, maxDate) {
  for (const w of sorted()) { if (w.id === excludeId || (maxDate && w.date > maxDate)) continue; const ds = (w.entries[exId] || {}).sets || []; if (ds.some(s => s.done && num(s.reps) > 0)) return { w, sets: ds }; }
  return null;
}
const e1rm = (k, r) => k * (1 + r / 30);
function bestOf(exId, w) {
  const e = exOf(exId); let best = null;
  for (const s of doneSets(w, exId)) {
    const k = num(s.kg) || 0, r = num(s.reps);
    let score;
    if (e.type === "time") score = r;
    else if (e.assist) score = -k * 1000 + r; // moins d'assistance = mieux
    else score = e1rm(k, r);
    if (!best || score > best.score) best = { k, r, score };
  }
  return best;
}
function prFor(exId) {
  let pr = null;
  for (const w of live()) { const b = bestOf(exId, w); if (b && (!pr || b.score > pr.score)) pr = { ...b, date: w.date }; }
  return pr;
}
/* ───────────── Coach de progression (double progression) ───────────── */
const INC = { presse: 5, "dc-halteres": 2, "curl-halteres": 2, "curl-marteau": 2, "elevations-laterales": 1, planche: 5 };
const incOf = e => INC[e.id] || 2.5;
function coach(exId, beforeDate, excludeId) {
  const e = exOf(exId); const last = prevFor(exId, excludeId, beforeDate); if (!last) return null;
  const done = last.sets.filter(s => s.done && num(s.reps) > 0); if (!done.length) return null;
  const top = e.reps[1], reps = done.map(s => num(s.reps));
  const allTop = done.length >= e.series && reps.every(r => r >= top);
  // stagnation : 3 dernières séances sans amélioration du meilleur score
  const hist = sorted().filter(w => (!beforeDate || w.date <= beforeDate) && w.id !== excludeId && doneSets(w, exId).length).slice(0, 4).map(w => bestOf(exId, w).score);
  const stall = hist.length >= 4 && Math.max(hist[0], hist[1], hist[2]) <= hist[3];
  if (e.type === "time") {
    const best = Math.max(...reps);
    return allTop ? { up: true, txt: `Objectif : ${best + incOf(e)} s par série`, stall } : { up: false, txt: `Objectif : tenir ${Math.min(top, best + 5)} s sur chaque série`, stall };
  }
  const kgs = done.map(s => num(s.kg) || 0); const work = e.assist ? Math.min(...kgs) : Math.max(...kgs);
  if (allTop) {
    const nk = e.assist ? Math.max(0, work - incOf(e)) : work + incOf(e);
    return { up: true, kg: nk, txt: e.assist ? `Réduis l'aide à ${fmtKg(nk)} kg (≈ un cran) et vise ${e.reps[0]} reps` : `Monte à ${fmtKg(nk)} kg (≈ un cran) et vise ${e.reps[0]} reps`, stall };
  }
  const tgt = reps.map(r => Math.min(top, r + 1));
  const same = kgs.every(k => k === kgs[0]);
  return { up: false, kg: work, txt: same ? `Garde ${fmtKg(work)} kg et vise ${tgt.join(" · ")} reps` : `Mêmes charges (${kgs.map(fmtKg).join(" · ")} kg), vise ${tgt.join(" · ")} reps`, stall };
}

/* ───────────── Poids ───────────── */
const wgLive = () => DB.weights.filter(x => !x.deleted && num(x.kg) > 0).sort((a, b) => a.date.localeCompare(b.date) || (a.updatedAt || "").localeCompare(b.updatedAt || ""));
function wgDaily() { const m = new Map(); for (const x of wgLive()) m.set(x.date, x); return [...m.values()]; }
const dayNum = s => Math.round(parseDay(s).getTime() / 864e5);
function wgAvg(daily, i) { const d0 = dayNum(daily[i].date); const pts = daily.filter((x, k) => k <= i && dayNum(x.date) > d0 - 7); return pts.reduce((a, x) => a + num(x.kg), 0) / pts.length; }
function wgStats() {
  const daily = wgDaily(); if (!daily.length) return null;
  const goal = num(DB.settings.goalKg) || 77;
  const start = num(DB.settings.startKg) || num(daily[0].kg);
  const cur = wgAvg(daily, daily.length - 1), last = num(daily[daily.length - 1].kg);
  const lastDay = dayNum(daily[daily.length - 1].date);
  const win = daily.filter(x => dayNum(x.date) > lastDay - 28);
  let slope = null;
  if (win.length >= 3 && dayNum(win[win.length - 1].date) - dayNum(win[0].date) >= 6) {
    const xs = win.map(x => dayNum(x.date)), ys = win.map(x => num(x.kg));
    const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
    let n = 0, d = 0; xs.forEach((x, i) => { n += (x - mx) * (ys[i] - my); d += (x - mx) ** 2; });
    slope = d ? n / d * 7 : null; // kg par semaine
  }
  let eta = null;
  if (slope != null && slope < -0.05 && cur > goal) { const days = (cur - goal) / (-slope / 7); if (days < 3 * 365) { const t = new Date(); t.setDate(t.getDate() + Math.round(days)); eta = t; } }
  const low = Math.min(...daily.map(x => num(x.kg)));
  const pct = start > goal ? Math.max(0, Math.min(100, (start - cur) / (start - goal) * 100)) : (cur <= goal ? 100 : 0);
  // variation sur 7 jours de la moyenne
  let wk = null; { const i7 = [...daily.keys()].filter(i => dayNum(daily[i].date) <= lastDay - 7).pop(); if (i7 != null) wk = cur - wgAvg(daily, i7); }
  return { daily, goal, start, cur, last, slope, eta, low, pct, wk, left: Math.max(0, cur - goal), lost: start - cur };
}

const setTxt = (e, s) => e.type === "time" ? `${num(s.reps)} s${num(s.kg) ? " +" + fmtKg(num(s.kg)) + " kg" : ""}` : `${fmtKg(num(s.kg) || 0)} kg × ${num(s.reps)}`;

/* ───────────── Icônes ───────────── */
const I = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 12h2M20 12h2M6 7v10M18 7v10M4 9v6M20 9v6M6 12h12"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>',
  hist: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="17" rx="3"/><path d="M3 9h18M8 2v4M16 2v4"/></svg>',
  chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 20h18M5 16l4-5 4 3 6-8"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5L20 6.5"/></svg>',
  video: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>',
  dl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>',
  ul: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M7 8l5-5 5 5M4 21h16"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  food: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M17 21V3c-2.2 0-4 2.5-4 6v4h4"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  barcode: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6v12M7 6v12M11 6v12M14 6v12M18 6v12M20 6v12"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
  pen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  scale: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"/><path d="M8.5 9.5a5 5 0 0 1 7 0L13 12"/></svg>',
  cloud: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19.5 10 4 4 0 0 1 18 18z"/></svg>'
};

/* ───────────── Anatomie (SVG) ───────────── */
(function buildSprite() {
  let s = '<svg width="0" height="0" style="position:absolute"><defs>' +
    '<pattern id="hatch" patternUnits="userSpaceOnUse" width="9" height="9" patternTransform="rotate(45)"><rect width="9" height="9" fill="#3a3a3a"/><rect width="3.4" height="9" fill="#d0d0d0"/></pattern>' +
    '<clipPath id="clipUpperChest"><rect x="0" y="0" width="1448" height="372"/></clipPath>';
  for (const side of ["front", "back"]) {
    s += `<path id="an-${side}-outline" d="${ANA[side].outline}"/>`;
    for (const [k, d] of Object.entries(ANA[side].parts)) s += `<path id="an-${side}-${k}" d="${d}"/>`;
  }
  $("#sprite").innerHTML = s + "</defs></svg>";
})();
function partState(P, S) {
  const st = { front: {}, back: {} };
  for (const m of S) for (const [side, p] of (MUS[m]?.parts || [])) st[side][p] = "s";
  for (const m of P) for (const [side, p] of (MUS[m]?.parts || [])) st[side][p] = "p";
  return st;
}
function bodySVG(side, st, cls = "") {
  const A = ANA[side];
  let s = `<svg class="${cls}" viewBox="${A.vb}" role="img" aria-label="Vue ${side === "front" ? "de face" : "de dos"}">`;
  s += `<use href="#an-${side}-outline" fill="#161616" stroke="#4a4a4a" stroke-width="3"/>`;
  const upper = st[side]["chest-upper"];
  for (const k of Object.keys(A.parts)) {
    let state = st[side][k];
    if (k === "chest" && upper && !state) state = "s";
    const fill = k === "head" || k === "base" || k === "neck" ? "#262626" : state === "p" ? "#ffffff" : state === "s" ? "url(#hatch)" : "#333333";
    s += `<use href="#an-${side}-${k}" fill="${fill}"/>`;
    if (k === "chest" && upper) s += `<use href="#an-${side}-chest" fill="#ffffff" clip-path="url(#clipUpperChest)"/>`;
  }
  return s + "</svg>";
}
function anatomyBlock(P, S) {
  const st = partState(P, S);
  const li = (arr, c) => arr.map(m => `<li><i class="sw ${c}"></i>${esc(MUS[m].nom)}</li>`).join("");
  return `<div class="card">
    <div class="ana"><figure>${bodySVG("front", st)}<figcaption>FACE</figcaption></figure><figure>${bodySVG("back", st)}<figcaption>DOS</figcaption></figure></div>
    <div class="legend">
      <h4>Muscles principaux</h4><ul>${li(P, "p")}</ul>
      ${S.length ? `<h4>Muscles secondaires</h4><ul>${li(S, "s")}</ul>` : ""}
    </div></div>`;
}
const miniBody = e => { const st = partState(e.P, e.S); return `<div class="mini" aria-hidden="true">${bodySVG("front", st)}${bodySVG("back", st)}</div>`; };

/* ───────────── Logo FONTE (V8) ─────────────
   Le O est un disque olympique à trois poignées ; une goutte de métal coule de la barre du T. */
const LOGO = (h = 24, bg = "var(--bg)") => `<svg class="wm" height="${h}" viewBox="-6 -10 482 130" role="img" aria-label="FONTE"><g fill="var(--txt)"><path d="M0 0 H66 V24 H26 V40 H56 V62 H26 V100 H0 Z"/><path fill-rule="evenodd" d="M128 0 a50 50 0 1 1 0 100 a50 50 0 1 1 0 -100 Z M128 38 a12 12 0 1 0 0 24 a12 12 0 1 0 0 -24 Z"/><path d="M190 0 H215 L250 56 V0 H275 V100 H250 L215 44 V100 H190 Z"/><path d="M284 0 H360 V24 H335 V100 H309 V24 H284 Z"/><path d="M370 0 H434 V24 H396 V39 H428 V61 H396 V76 H434 V100 H370 Z"/></g><circle cx="128" cy="50" r="27" fill="none" stroke="${bg}" stroke-width="7" stroke-linecap="round" stroke-dasharray="33 23.5" transform="rotate(-62 128 50)"/><circle cx="128" cy="50" r="6" fill="#FF4D00"/><path d="M352 24 q0 9 5 15 a6.5 6.5 0 1 1 -10 0 q5 -6 5 -15 Z" fill="#FF4D00"/></svg>`;
const DISC = (sz = 86, fill = "#23272B", ring = "var(--bg)", label = "", lc = "#E3E5E2") => `<svg width="${sz}" height="${sz}" viewBox="0 0 100 100" aria-hidden="true"><path fill-rule="evenodd" fill="${fill}" d="M50 2 a48 48 0 1 1 0 96 a48 48 0 1 1 0 -96 Z M50 39 a11 11 0 1 0 0 22 a11 11 0 1 0 0 -22 Z"/><circle cx="50" cy="50" r="26" fill="none" stroke="${ring}" stroke-width="7" stroke-linecap="round" stroke-dasharray="31 23.5" transform="rotate(-62 50 50)"/>${label ? `<text x="50" y="${label.length > 3 ? 55 : 57}" text-anchor="middle" font-family="Barlow Condensed, sans-serif" font-weight="800" font-size="${label.length > 3 ? 15 : 20}" fill="${lc}">${label}</text>` : ""}</svg>`;

/* ───────────── Matériel dessiné (V8) : disques, haltères, pile de poids ─────────────
   Couleurs officielles des disques de compétition : rouge 25, bleu 20, jaune 15, vert 10, blanc 5. */
const PLATES = [[25, "#D52B2B", "#fff", 1], [20, "#2457B8", "#fff", 1], [15, "#EDC229", "#23272B", .82], [10, "#2F8F5B", "#fff", .64], [5, "#F7F7F4", "#23272B", .44], [2.5, "#3A4046", "#E3E5E2", .32], [1.25, "#9AA0A4", "#23272B", .26]];
function gearKind(e) {
  if (!e || e.type === "time" || e.assist) return null;
  const m = normQ((e.machine || "") + " " + (e.nom || "") + " " + (e.en || ""));
  if (/poulie|pulldown|tirage|cable|machine guidee|smith/.test(m) && e.id !== "presse") return "stack";
  if (e.id === "presse" || /leg press|presse a cuisses|barre|barbell|soulev|deadlift/.test(m)) return "plates";
  if (/halter|dumbbell/.test(m)) return "db";
  return "stack";
}
const barOf = e => e.id === "presse" || /leg press|presse/.test(normQ(e.nom || "")) ? num(DB.settings.sledKg) || 0 : 20;
function platesFor(total, bar) {
  let side = Math.max(0, (total - bar) / 2); const out = [];
  for (const [w] of PLATES) while (side >= w - 1e-9 && out.length < 12) { out.push(w); side -= w; }
  return { list: out, rest: Math.round(side * 100) / 100 };
}
const plateTxt = l => l.map(w => fmtKg(w)).join(", ");
function plateRig(e, kg, big) {
  const kind = gearKind(e); if (!kind || !(kg > 0)) return "";
  const W = big ? 390 : 132, H = big ? 168 : 40, cy = H / 2;
  let s = `<svg class="${big ? "rig" : ""}" ${big ? "" : `width="${W}"`} viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(gearLabel(e, kg))}">`;
  if (kind === "plates") {
    const { list } = platesFor(kg, barOf(e));
    const bw = big ? 12 : 4, pw = big ? 28 : 9, gap = big ? 3 : 1.5;
    s += `<rect x="0" y="${cy - bw / 2}" width="${W}" height="${bw}" fill="var(--bar)"/>`;
    if (big) s += `<rect x="0" y="${cy - bw / 2}" width="${W}" height="3" fill="#BCC1C4"/>`;
    let x = big ? 132 : 30;
    s += `<rect x="${x - (big ? 16 : 6)}" y="${cy - (big ? 15 : 6)}" width="${big ? 14 : 5}" height="${big ? 30 : 12}" rx="2" fill="#5E646A"/>`;
    for (const w of list) {
      const [, c, t, f] = PLATES.find(p => p[0] === w); const ph = (H - (big ? 4 : 2)) * f, ww = w >= 10 ? pw : pw * .62;
      s += `<rect x="${x}" y="${cy - ph / 2}" width="${ww}" height="${ph}" rx="${big ? 6 : 2}" fill="${c}" ${w === 5 ? 'stroke="#23272B" stroke-width="' + (big ? 1.5 : .8) + '"' : ""}/>`;
      if (big && w >= 10) s += `<text x="${x + ww / 2}" y="${cy + 4}" text-anchor="middle" font-family="Barlow Condensed, sans-serif" font-weight="800" font-size="13" fill="${t}" transform="rotate(-90 ${x + ww / 2} ${cy})">${fmtKg(w)}</text>`;
      x += ww + gap;
    }
    s += `<rect x="${x + 1}" y="${cy - (big ? 17 : 6)}" width="${big ? 12 : 4}" height="${big ? 34 : 12}" rx="2" fill="#23272B"/>`;
  } else if (kind === "db") {
    const one = (y, sc) => { const hw = (big ? 46 : 16) * sc, hh = (big ? 70 : 26) * sc, hl = big ? 120 : 40, cx = W / 2;
      return `<rect x="${cx - hl / 2}" y="${y - (big ? 6 : 2)}" width="${hl}" height="${big ? 12 : 4}" rx="3" fill="var(--bar)"/>` +
        `<rect x="${cx - hl / 2 - hw}" y="${y - hh / 2}" width="${hw}" height="${hh}" rx="${big ? 10 : 3}" fill="#3A4046"/><rect x="${cx + hl / 2}" y="${y - hh / 2}" width="${hw}" height="${hh}" rx="${big ? 10 : 3}" fill="#3A4046"/>`; };
    const sc = Math.min(1, .55 + kg / 60);
    s += big ? one(52, sc) + one(122, sc) : one(cy, sc);
    if (big) s += `<text x="${W / 2}" y="${cy + 8}" text-anchor="middle" font-family="Barlow, sans-serif" font-weight="600" font-size="15" fill="var(--mut)">2 × ${fmtKg(kg)} kg</text>`;
  } else {
    const n = big ? 14 : 10, step = 5, on = Math.max(1, Math.min(n, Math.round(kg / step)));
    const bh = big ? 9 : 2.6, gap = big ? 2.2 : .9, bw = big ? 120 : 44, x0 = (W - bw) / 2;
    s += `<rect x="${W / 2 - (big ? 3 : 1)}" y="0" width="${big ? 6 : 2}" height="${H}" fill="var(--bar)"/>`;
    for (let i = 0; i < n; i++) { const y = (big ? 8 : 4) + i * (bh + gap); const lit = i < on;
      s += `<rect x="${x0}" y="${y}" width="${bw}" height="${bh}" rx="${big ? 3 : 1}" fill="${lit ? "#3A4046" : "var(--s3)"}"/>`;
      if (i === on - 1) s += `<rect x="${x0 + bw}" y="${y + bh / 2 - (big ? 3 : 1)}" width="${big ? 26 : 9}" height="${big ? 6 : 2}" rx="2" fill="#FF4D00"/><circle cx="${x0 + bw + (big ? 28 : 10)}" cy="${y + bh / 2}" r="${big ? 6 : 2.2}" fill="#FF4D00"/>`; }
  }
  return s + "</svg>";
}
function gearLabel(e, kg) {
  const k = gearKind(e);
  if (k === "plates") { const b = barOf(e), r = platesFor(kg, b); return r.list.length ? `De chaque côté : ${plateTxt(r.list)} kg${r.rest ? ` (+${fmtKg(r.rest)} kg à ajuster)` : ""}${b ? `, barre de ${b} kg` : ""}` : `Barre seule (${b} kg)`; }
  if (k === "db") return `Deux haltères de ${fmtKg(kg)} kg`;
  if (k === "stack") return `Goupille sur ${fmtKg(kg)} kg`;
  return "";
}
/* Charge proposée aujourd'hui : conseil du coach (ajusté à la forme du jour), sinon la dernière charge. */
const formeToday = () => { const f = DB.settings.forme; return f && f.d === isoDay() ? f.v : 1; };
function formeAdj(ch, e) {
  if (!ch || e.type === "time" || e.assist) return ch;
  const f = formeToday();
  if (f === 0 && ch.up) { const k = Math.max(0, ch.kg - incOf(e)); return { ...ch, up: false, kg: k, txt: `Forme moyenne aujourd'hui : garde ${fmtKg(k)} kg, la montée attendra la prochaine fois` }; }
  if (f === 2 && !ch.up) return { ...ch, txt: ch.txt + `. En forme : tente ${fmtKg(ch.kg + incOf(e))} kg sur la dernière série` };
  if (f === 3 && !ch.up) { const k = ch.kg + incOf(e); return { ...ch, up: true, kg: k, txt: `Au top aujourd'hui : monte à ${fmtKg(k)} kg (≈ un cran) et vise ${e.reps[0]} reps` }; }
  return ch;
}
function todayKg(e) {
  const ch = formeAdj(coach(e.id), e); if (ch && ch.kg != null) return ch.kg;
  const p = prevFor(e.id); if (!p) return null;
  const ks = p.sets.filter(s => s.done).map(s => num(s.kg) || 0); return ks.length ? Math.max(...ks) : null;
}
const roundTo = (x, st) => Math.max(st, Math.round(x / st) * st);

/* ───────────── V8.1 · Mouvement ─────────────
   Animations sobres, toujours en réponse à une action, coupées si « réduire les animations » est activé. */
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const buzz = p => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} };
function countUp(root) {
  if (calm()) return;
  for (const el of $$("[data-n]", root)) {
    const to = +el.dataset.n, dec = +(el.dataset.dec || 0); if (!isFinite(to) || to === 0) continue;
    const t0 = performance.now(), dur = 700, f = x => dec ? (Math.round(x * 10 ** dec) / 10 ** dec).toLocaleString("fr-FR", { minimumFractionDigits: dec, maximumFractionDigits: dec }) : Math.round(x).toLocaleString("fr-FR");
    const final = el.firstChild && el.firstChild.nodeType === 3 ? el.firstChild : null; if (!final) continue;
    const step = now => { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); final.nodeValue = f(to * e); if (k < 1 && el.isConnected) requestAnimationFrame(step); else final.nodeValue = f(to); };
    final.nodeValue = f(0); requestAnimationFrame(step);
  }
}
/* Pluie de disques pour un record : les vraies couleurs des disques, rien d'autre. */
function plateRain() {
  if (calm()) return;
  const c = document.createElement("canvas"); c.className = "rain"; c.setAttribute("aria-hidden", "true"); document.body.appendChild(c);
  const dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight; c.width = W * dpr; c.height = H * dpr; const g = c.getContext("2d"); g.scale(dpr, dpr);
  const cols = ["#D52B2B", "#2457B8", "#EDC229", "#2F8F5B", "#F7F7F4", "#FF4D00"];
  const ps = Array.from({ length: 42 }, (_, i) => ({ x: Math.random() * W, y: -20 - Math.random() * H * .6, r: 6 + Math.random() * 12, vy: 2 + Math.random() * 3, vx: (Math.random() - .5) * 1.6, a: Math.random() * 6, va: (Math.random() - .5) * .2, c: cols[i % cols.length], s: .35 + Math.random() * .65 }));
  const t0 = performance.now();
  const draw = now => {
    g.clearRect(0, 0, W, H); const age = now - t0;
    for (const p of ps) {
      p.vy += .12; p.x += p.vx; p.y += p.vy; p.a += p.va;
      if (p.y > H - p.r && p.vy > 0) { p.y = H - p.r; p.vy *= -.35; p.vx *= .8; }
      g.save(); g.translate(p.x, p.y); g.scale(Math.abs(Math.cos(p.a)) * p.s + .15, 1); g.globalAlpha = age > 2000 ? Math.max(0, 1 - (age - 2000) / 600) : 1;
      g.fillStyle = p.c; g.beginPath(); g.arc(0, 0, p.r, 0, 7); g.fill();
      g.fillStyle = "rgba(35,39,43,.55)"; g.beginPath(); g.arc(0, 0, p.r * .25, 0, 7); g.fill(); g.restore();
    }
    if (age < 2600) requestAnimationFrame(draw); else c.remove();
  };
  requestAnimationFrame(draw);
}

/* ───────────── V8.2 · La barre de l'accueil ───────────── */
let rigWorld = null;
/* Mini-jeux de l'accueil (V8.2), moteur maison sans dépendance :
   - disques : « Charge ta barre » — glisse les disques du râtelier sur la barre (les deux côtés se chargent
     ensemble) pour atteindre la charge du jour, le plus vite possible. Touche un disque chargé pour l'enlever.
   - pile de poids : « Place la goupille » — fais glisser la goupille orange sur la bonne plaque.
   - haltères : « Fais tes reps » — touche les haltères pour enchaîner les répétitions.
   L'état du jeu survit aux rafraîchissements de l'écran (forme du jour, eau…). */
const RG = { key: "" };
const rigBest = () => { try { return JSON.parse(localStorage.getItem("mpf.rigbest") || "{}"); } catch (e) { return {}; } };
function mountRig() {
  const box = $("#rigbox");
  if (rigWorld && (!box || rigWorld.box !== box)) { rigWorld.stop(); rigWorld = null; }
  if (!box || rigWorld) return;
  const e = exOf(box.dataset.ex), kg = +box.dataset.kg, kind = gearKind(e); if (!e || !kind) return;
  const key = `${e.id}|${kg}|${isoDay()}`;
  if (RG.key !== key) Object.assign(RG, { key, kind, loaded: [], pin: 0, reps: 0, t0: 0, done: false, time: 0, auto: false });
  const cv = $("canvas", box), stat = $(".rigstat", box), dpr = Math.min(2, devicePixelRatio || 1);
  const W = box.clientWidth, H = kind === "plates" ? 262 : 236; cv.width = W * dpr; cv.height = H * dpr; cv.style.height = H + "px";
  const g = cv.getContext("2d"); g.scale(dpr, dpr);
  const FONT = w => `800 ${w}px 'Barlow Condensed', sans-serif`;
  const rr = (x, y, w, h, r) => { r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const PL = w => PLATES.find(p => p[0] === w);
  let raf = 0, drag = null, fx = { lift: 0, liftV: 0, shake: 0 }, flying = [], msg = "", msgT = 0;
  const bar = barOf(e), target = kg;
  /* ── géométrie : disques ── */
  const by = 96, cL = W / 2 - 64, cR = W / 2 + 64, rackY = H - 32;
  const pw = w => w >= 10 ? 22 : w >= 5 ? 15 : 11, ph = w => 156 * PL(w)[3];
  const rack = PLATES.map(([w], i) => ({ w, x: 26 + i * ((W - 52) / (PLATES.length - 1)), y: rackY, r: w >= 10 ? 21 : w >= 5 ? 17 : 14 }));
  const sideSum = () => RG.loaded.reduce((a, w) => a + w, 0);
  const total = () => kind === "plates" ? bar + 2 * sideSum() : kind === "stack" ? (RG.pin + 1) * 5 : RG.reps;
  const slots = () => { let xr = cR + 3, out = []; for (const w of RG.loaded) { out.push({ w, xr, xl: W - xr - pw(w) }); xr += pw(w) + 2; } return out; };
  // sprites des disques chargés : position animée vers la cible
  let spr = [];
  const syncSpr = (fromX, fromY) => { const S = slots(); spr = S.map((s, i) => { const o = spr[i]; return o && o.w === s.w ? Object.assign(o, { txr: s.xr, txl: s.xl }) : { w: s.w, xr: fromX ?? s.xr + 60, xl: fromX != null ? W - fromX : s.xl - 60, y: fromY ?? by, txr: s.xr, txl: s.xl }; }); };
  syncSpr(); for (const s of spr) { s.xr = s.txr; s.xl = s.txl; s.y = by; }
  /* ── géométrie : pile ── */
  const n = Math.max(12, Math.round(target / 5) + 2), bh = Math.min(13, (H - 30) / n - 3), sx = W / 2 - 62, sw = 124;
  const brickY = i => 14 + i * (bh + 3);
  const want = Math.max(0, Math.round(target / 5) - 1);
  let pinY = brickY(RG.pin) + bh / 2, lift = 0;
  /* ── haltères ── */
  const repGoal = (e.reps && e.reps[0]) || 10; let dbA = [0, 0];

  const say = (t, ms = 1800) => { msg = t; msgT = performance.now() + ms; };
  const fmtT = ms => (ms / 1000).toFixed(1).replace(".", ",") + " s";
  const updStat = () => {
    const tot = total(); let h;
    if (kind === "plates") h = `<b class="${tot > target + 1e-9 ? "over" : RG.done ? "ok" : ""}">${fmtKg(tot)}</b><span>/ ${fmtKg(target)} kg</span>`;
    else if (kind === "stack") h = `<b class="${RG.done ? "ok" : ""}">${fmtKg(tot)}</b><span>/ ${fmtKg(target)} kg</span>`;
    else h = `<b class="${RG.done ? "ok" : ""}">${tot}</b><span>/ ${repGoal} reps</span>`;
    const best = rigBest()[kind + target];
    h += `<em>${RG.done ? (RG.auto ? "Solution affichée" : RG.time < 300 ? "Bien vu" : `En ${fmtT(RG.time)}${RG.rec ? ", nouveau record" : best && best < RG.time - 50 ? `, record ${fmtT(best)}` : ""}`) : RG.t0 ? "Chrono lancé" : best ? `Record ${fmtT(best)}` : kind === "plates" ? "Charge ta barre" : kind === "stack" ? "Place la goupille" : "Fais tes reps"}</em>`;
    stat.innerHTML = h;
  };
  const start = () => { if (!RG.t0 && !RG.done) RG.t0 = performance.now(); };
  const win = () => {
    if (RG.done) return; RG.done = true; RG.time = RG.t0 ? performance.now() - RG.t0 : 0; RG.rec = false;
    if (!RG.auto && RG.time >= 300) { const B = rigBest(), k = kind + target; const had = B[k]; if (!had || RG.time < had) { B[k] = Math.round(RG.time); RG.rec = !!had; try { localStorage.setItem("mpf.rigbest", JSON.stringify(B)); } catch (x) {} } }
    fx.liftV = -7; buzz([20, 40, 60]); if (!RG.auto) plateRain(); say(kind === "db" ? "Série faite !" : kind === "stack" ? "Goupille en place !" : "Barre prête !", 2200); updStat();
  };
  const check = () => { const t = total();
    if (kind === "plates") { if (Math.abs(t - target) < 1e-9) win(); else if (t > target) { fx.shake = 1; buzz([30, 30, 30]); say(`Trop lourd de ${fmtKg(t - target)} kg, touche un disque pour l'enlever`, 2600); } }
    if (kind === "stack") { if (RG.pin === want) win(); else { fx.shake = 1; buzz(30); say(RG.pin < want ? "Trop léger, descends la goupille" : "Trop lourd, remonte la goupille"); } }
    updStat(); };
  const addPlate = (w, fromX, fromY) => {
    const used = slots().reduce((a, s) => a + pw(s.w) + 2, 0);
    if (cR + 3 + used + pw(w) > W - 4) { say("Plus de place sur la barre"); buzz(30); return false; }
    RG.loaded.push(w); syncSpr(fromX, fromY); buzz(10); check(); return true;
  };
  const removeOuter = () => { const w = RG.loaded.pop(); if (w == null) return; const s = spr.pop();
    flying.push({ w, x: s.xr, y: s.y, vx: 3 + Math.random() * 2, vy: -6, a: 0, va: .12 }, { w, x: s.xl, y: s.y, vx: -3 - Math.random() * 2, vy: -6, a: 0, va: -.12 });
    if (RG.done) { RG.done = false; RG.t0 = 0; RG.auto = false; } buzz(8); updStat(); };
  // boutons
  box.querySelector("[data-rg=reset]").onclick = () => { for (const w of RG.loaded.slice()) removeOuter(); Object.assign(RG, { pin: 0, reps: 0, t0: 0, done: false, auto: false }); dbA = [0, 0]; updStat(); wake(); };
  box.querySelector("[data-rg=solve]").onclick = () => {
    Object.assign(RG, { t0: 0, done: false, auto: true });
    if (kind === "plates") { while (RG.loaded.length) removeOuter(); const L = platesFor(target, bar).list; L.forEach((w, i) => setTimeout(() => { if (rigWorld && rigWorld.box === box) { addPlate(w, W + 30, by); wake(); } }, 180 * i + 250)); }
    else if (kind === "stack") { RG.pin = want; check(); }
    else { RG.reps = repGoal; win(); }
    wake();
  };
  /* ── dessin ── */
  const plateSide = (x, y, w, alpha = 1) => { const [, c, t] = PL(w), wd = pw(w), h = ph(w); g.globalAlpha = alpha; rr(x, y - h / 2, wd, h, 5); g.fillStyle = c; g.fill(); if (w === 5) { g.lineWidth = 1.5; g.strokeStyle = "#23272B"; g.stroke(); }
    if (w >= 10) { g.save(); g.translate(x + wd / 2, y); g.rotate(-Math.PI / 2); g.fillStyle = t; g.font = FONT(12); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(fmtKg(w), 0, 1); g.restore(); } g.globalAlpha = 1; };
  const plateFace = (x, y, r, w, lifted) => { const [, c, t] = PL(w); g.save(); if (lifted) { g.shadowColor = "rgba(35,39,43,.35)"; g.shadowBlur = 14; g.shadowOffsetY = 6; }
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = c; g.fill(); g.shadowColor = "transparent"; if (w === 5) { g.lineWidth = 1.5; g.strokeStyle = "#23272B"; g.stroke(); }
    g.beginPath(); g.arc(x, y, r * .22, 0, 7); g.fillStyle = "#E3E5E2"; g.fill(); g.fillStyle = t; g.font = FONT(r > 18 ? 12 : 10); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(fmtKg(w), x, y - r * .55 + 2); g.restore(); };
  const draw = now => {
    g.clearRect(0, 0, W, H);
    // effets communs : petit saut de la barre réussie, tremblement si erreur
    fx.liftV += .9; fx.lift += fx.liftV; if (fx.lift > 0) { fx.lift = 0; fx.liftV = Math.abs(fx.liftV) > 2 ? -fx.liftV * .35 : 0; }
    const sh = fx.shake > 0 ? Math.sin(now / 22) * 6 * fx.shake : 0; fx.shake = Math.max(0, fx.shake - .05);
    g.save(); g.translate(sh, fx.lift);
    if (kind === "plates") {
      g.fillStyle = "#9AA0A4"; g.fillRect(0, by - 6, W, 12); g.fillStyle = "#BCC1C4"; g.fillRect(0, by - 6, W, 3);
      g.fillStyle = "#23272B"; rr(cL - 12, by - 17, 12, 34, 2); g.fill(); rr(cR, by - 17, 12, 34, 2); g.fill();
      g.fillStyle = "#5E646A"; g.fillRect(cL, by - 4, cR - cL, 8);
      for (const s of spr) { s.xr += (s.txr - s.xr) * .28; s.xl += (s.txl - s.xl) * .28; s.y += (by - s.y) * .28; plateSide(s.xr + 12, s.y, s.w); plateSide(s.xl - 12, s.y, s.w); }
    } else if (kind === "stack") {
      g.fillStyle = "#9AA0A4"; g.fillRect(W / 2 - 3, 0, 6, H);
      lift += ((RG.done ? -22 : 0) - lift) * .18;
      for (let i = 0; i < n; i++) { const up = i <= RG.pin && RG.done ? lift : 0, y = brickY(i) + up;
        rr(sx, y, sw, bh, 3); g.fillStyle = i === want && !RG.done ? "#3A4046" : "#3A4046"; g.fill();
        g.fillStyle = "#9AA0A4"; g.font = FONT(11); g.textAlign = "right"; g.textBaseline = "middle"; g.fillText(String((i + 1) * 5), sx - 8, y + bh / 2 + 1); }
      const ty = drag ? drag.y : brickY(RG.pin) + bh / 2; pinY += (ty - pinY) * (drag ? 1 : .3);
      const py = pinY + (RG.done ? lift : 0);
      g.fillStyle = "#FF4D00"; g.fillRect(sx + sw - 4, py - 3, 34, 6); g.beginPath(); g.arc(sx + sw + 34, py, 9, 0, 7); g.fill();
      g.fillStyle = "#23272B"; g.beginPath(); g.arc(sx + sw + 34, py, 3, 0, 7); g.fill();
    } else {
      const sc = Math.min(1, .6 + kg / 60);
      for (let k = 0; k < 2; k++) { dbA[k] *= .82; const cx = W / 2 + (k ? 78 : -78), cy = H - 60 - dbA[k] * 70, ang = dbA[k] * (k ? -.9 : .9);
        g.save(); g.translate(cx, cy); g.rotate(ang); const hw = 30 * sc, hh = 52 * sc, hl = 70;
        g.fillStyle = "#9AA0A4"; rr(-hl / 2, -5, hl, 10, 3); g.fill(); g.fillStyle = "#3A4046"; rr(-hl / 2 - hw, -hh / 2, hw, hh, 8); g.fill(); rr(hl / 2, -hh / 2, hw, hh, 8); g.fill();
        g.fillStyle = "#E3E5E2"; g.font = FONT(12); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(fmtKg(kg), -hl / 2 - hw / 2, 1); g.fillText(fmtKg(kg), hl / 2 + hw / 2, 1); g.restore(); }
    }
    g.restore();
    if (kind === "plates") {
      // disques qui tombent
      for (const f of flying) { f.vy += .7; f.x += f.vx; f.y += f.vy; f.a += f.va; g.save(); g.translate(f.x, f.y); g.rotate(f.a); plateSide(-pw(f.w) / 2, 0, f.w, .9); g.restore(); }
      flying = flying.filter(f => f.y < H + 120);
      // râtelier
      g.fillStyle = "#C9CDCB"; rr(8, rackY + 6, W - 16, 22, 11); g.fill();
      for (const r of rack) { const d = drag && drag.r === r; if (!d) plateFace(r.x, r.y, r.r, r.w); }
      if (drag && drag.r) plateFace(drag.x, drag.y, drag.r.r * 1.15, drag.r.w, true);
    }
    if (msg && now < msgT) { g.font = "600 14px Barlow, sans-serif"; const tw = g.measureText(msg).width + 24; const mx = Math.max(8, Math.min(W - tw - 8, W / 2 - tw / 2));
      g.fillStyle = "rgba(35,39,43,.92)"; rr(mx, 6, tw, 30, 15); g.fill(); g.fillStyle = "#E3E5E2"; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(msg, mx + 12, 22); }
  };
  const busy = () => drag || flying.length || Math.abs(fx.lift) > .3 || fx.liftV || fx.shake > 0 || spr.some(s => Math.abs(s.txr - s.xr) > .4 || Math.abs(by - s.y) > .4) || (kind === "stack" && Math.abs(brickY(RG.pin) + bh / 2 - pinY) > .4) || (kind === "stack" && RG.done && Math.abs(lift + 22) > .4) || dbA.some(a => a > .01) || (msg && performance.now() < msgT + 50);
  const loop = now => { raf = 0; if (!box.isConnected) return stop(); draw(now); if (busy()) raf = requestAnimationFrame(loop); };
  const wake = () => { if (!raf) raf = requestAnimationFrame(loop); };
  /* ── doigt ── */
  const pt = ev => { const r = cv.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
  const hitWhat = p => {
    if (kind === "plates") { const r = rack.find(r => Math.hypot(p.x - r.x, p.y - r.y) < r.r + 8); if (r) return { r };
      if (RG.loaded.length && p.y > by - 85 && p.y < by + 85 && (p.x > cR || p.x < cL)) return { off: true }; return null; }
    if (kind === "stack") { if (p.x > sx - 30 && p.x < sx + sw + 50 && p.y < brickY(n - 1) + bh + 6) return { pin: true }; return null; }
    const k = p.x < W / 2 ? 0 : 1; return p.y > H - 140 ? { db: k } : null;
  };
  const onTouch = ev => { const t = ev.touches[0]; if (t && hitWhat(pt(t))) ev.preventDefault(); };
  cv.addEventListener("touchstart", onTouch, { passive: false });
  cv.onpointerdown = ev => {
    const p = pt(ev), h = hitWhat(p); if (!h) return; ev.preventDefault(); try { cv.setPointerCapture(ev.pointerId); } catch (x) {}
    if (RG.done && !h.off && kind !== "db") return;
    if (h.r) { start(); drag = { ...h, x: p.x, y: p.y, x0: p.x, y0: p.y, t0: performance.now(), id: ev.pointerId }; buzz(5); }
    else if (h.off) { removeOuter(); }
    else if (h.pin) { start(); drag = { pin: true, y: p.y, id: ev.pointerId }; }
    else if (h.db != null) { if (RG.done) { RG.reps = 0; RG.done = false; RG.t0 = 0; } start(); dbA[h.db] = 1; RG.reps++; buzz(12); if (RG.reps >= repGoal) win(); else { if (RG.reps === Math.ceil(repGoal / 2)) say("La moitié, continue"); updStat(); } }
    wake();
  };
  cv.onpointermove = ev => { if (!drag || ev.pointerId !== drag.id) return; const p = pt(ev); drag.x = p.x; drag.y = drag.pin ? Math.max(brickY(0), Math.min(brickY(n - 1) + bh, p.y)) : p.y; wake(); };
  const end = ev => { if (!drag || (ev && ev.pointerId !== drag.id)) return; const d = drag; drag = null;
    if (d.r) { const tap = Math.hypot(d.x - d.x0, d.y - d.y0) < 10; if (tap || d.y < rackY - 40) addPlate(d.r.w, tap ? W + 30 : d.x, tap ? by : d.y); }
    if (d.pin) { RG.pin = Math.max(0, Math.min(n - 1, Math.round((d.y - 14 - bh / 2) / (bh + 3)))); buzz(8); check(); }
    wake(); };
  cv.onpointerup = end; cv.onpointercancel = end; cv.onlostpointercapture = end;
  function stop() { cancelAnimationFrame(raf); raf = 0; cv.removeEventListener("touchstart", onTouch); }
  rigWorld = { box, stop };
  box.classList.add("live"); updStat(); wake();
}

/* ───────────── V8.1 · Eau ───────────── */
const waterOf = d => +((DB.settings.water || {})[d] || 0);
function setWater(d, n) {
  const W = DB.settings.water = { ...(DB.settings.water || {}) }; W[d] = Math.max(0, Math.min(16, n));
  const lim = new Date(); lim.setDate(lim.getDate() - 30); for (const k of Object.keys(W)) if (k < isoDay(lim)) delete W[k];
  profileTouch();
}
function profileTouch(ms) { DB.settings.profileUpdatedAt = new Date().toISOString(); DB.settings.profileDirty = true; saveNow(); scheduleSync(ms); }
const GLASS = '<svg viewBox="0 0 20 26" aria-hidden="true"><path d="M2 2h16l-2 21a2 2 0 0 1-2 1.8H6A2 2 0 0 1 4 23z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path class="w" d="M4.2 9h11.6l-1.3 14H5.5z"/></svg>';
function waterHTML(day) {
  const n = waterOf(day), goal = 8;
  return `<div class="water"><div><b>Eau</b><small>${n ? `${fmtKg(n * .25)} L sur 2 L` : "Un verre = 25 cl"}</small></div>
    <div class="glasses">${Array.from({ length: goal }, (_, i) => `<button type="button" class="gl ${i < n ? "on" : ""}" data-act="water" data-d="${day}" data-n="${i < n && i === n - 1 ? i : i + 1}" aria-label="${i + 1} verre${i ? "s" : ""}">${GLASS}</button>`).join("")}</div></div>`;
}

/* ───────────── V8.1 · Repas habituels (un appui = ajouté) ───────────── */
function usualMeals() {
  const lim = new Date(); lim.setDate(lim.getDate() - 60); const L = isoDay(lim), by = new Map();
  for (const m of DB.meals) { if (m.deleted || m.flag || !m.name || m.date < L || m.src === "oubli") continue;
    const k = normQ(m.name); const x = by.get(k) || { n: 0, m: null, slots: {} }; x.n++; x.slots[m.slot] = (x.slots[m.slot] || 0) + 1; if (!x.m || m.date >= x.m.date) x.m = m; by.set(k, x); }
  return [...by.values()].filter(x => x.n >= 2).sort((a, b) => b.n - a.n).slice(0, 8).map(x => ({ ...x, slot: Object.entries(x.slots).sort((a, b) => b[1] - a[1])[0][0] }));
}

/* ───────────── V8.1 · Ton mois en chiffres ───────────── */
function monthRecap() {
  const now = new Date(), first = isoDay(new Date(now.getFullYear(), now.getMonth(), 1));
  const ws = live().filter(w => w.date >= first), vol = ws.reduce((a, w) => a + wVol(w), 0);
  const prs = prEvents().filter(p => p.date >= first).length;
  const wl = wgLive().filter(x => x.date >= first).sort((a, b) => a.date < b.date ? -1 : 1);
  const wd = wl.length > 1 ? Math.round((wl[wl.length - 1].kg - wl[0].kg) * 10) / 10 : null;
  const days = new Set(DB.meals.filter(m => !m.deleted && !m.flag && m.date >= first).map(m => m.date)).size;
  const mois = now.toLocaleDateString("fr-FR", { month: "long" });
  return `<section class="month"><h2>${esc(mois[0].toUpperCase() + mois.slice(1))} en chiffres</h2>
    <div class="mgrid">
      <div><b class="num" data-n="${ws.length}">${ws.length}</b><small>séance${ws.length > 1 ? "s" : ""}</small></div>
      <div><b class="num" data-n="${Math.round(vol / 1000 * 10) / 10}" data-dec="1">${fmtKg(Math.round(vol / 100) / 10)}</b><small>tonnes soulevées</small></div>
      <div><b class="num" data-n="${prs}">${prs}</b><small>record${prs > 1 ? "s" : ""} battu${prs > 1 ? "s" : ""}</small></div>
      <div><b class="num">${wd == null ? "–" : (wd > 0 ? "+" : wd < 0 ? "−" : "") + fmtKg(Math.abs(wd))}</b><small>${wd == null ? "deux pesées pour comparer" : "kg sur la balance"}</small></div>
    </div>
    <p>${days ? `Repas notés ${days} jour${days > 1 ? "s" : ""} sur ${now.getDate()}.` : "Aucun repas noté ce mois-ci."}</p></section>`;
}

/* ───────────── V8.3 · Ton année FONTE ─────────────
   Récap de fin d'année en cartes qui défilent (comme des stories), visible dans Progrès en décembre et en janvier. */
const yearOfRecap = () => { const d = new Date(); return d.getMonth() === 11 ? d.getFullYear() : d.getMonth() === 0 ? d.getFullYear() - 1 : null; };
function yearStats(Y) {
  const ws = live().filter(w => w.date.startsWith(Y + "-")).sort((a, b) => a.date.localeCompare(b.date)); if (!ws.length) return null;
  const vol = ws.reduce((a, w) => a + wVol(w), 0), sets = ws.reduce((a, w) => a + wSets(w), 0);
  const durs = ws.map(durOf).filter(Boolean), avg = durs.length ? durs.reduce((a, b) => a + b, 0) / durs.length : 70;
  const hours = Math.round(ws.length * avg / 60);
  const prs = prEvents().filter(p => p.date.startsWith(Y + "-")).length;
  let top = null;
  for (const e of usedExercises()) { if (e.type === "time" || e.assist) continue; const pts = ws.filter(w => doneSets(w, e.id).length).map(w => bestOf(e.id, w).k).filter(k => k > 0); if (pts.length < 3) continue;
    const g = (Math.max(...pts) - pts[0]) / pts[0]; if (!top || g > top.g) top = { e, g, from: pts[0], to: Math.max(...pts) }; }
  const cnt = a => { const m = {}; for (const x of a) m[x] = (m[x] || 0) + 1; return Object.entries(m).sort((a, b) => b[1] - a[1])[0]; };
  const dow = cnt(ws.map(w => parseDay(w.date).getDay())), ses = cnt(ws.filter(w => w.session !== "L").map(w => w.session));
  const weeks = {}; for (const w of ws) { const k = isoDay(mondayOf(parseDay(w.date))); weeks[k] = (weeks[k] || 0) + 1; }
  let run = 0, bestRun = 0; const wk0 = mondayOf(parseDay(ws[0].date)), wkN = mondayOf(new Date());
  for (let d = new Date(wk0); d <= wkN; d.setDate(d.getDate() + 7)) { if ((weeks[isoDay(d)] || 0) >= 3) { run++; bestRun = Math.max(bestRun, run); } else if (isoDay(d) !== isoDay(wkN)) run = 0; }
  const days = new Set(DB.meals.filter(m => !m.deleted && !m.flag && m.date.startsWith(Y + "-")).map(m => m.date)).size;
  const wl = wgLive().filter(x => x.date.startsWith(Y + "-")), wd = wl.length > 1 ? num(wl[wl.length - 1].kg) - num(wl[0].kg) : null;
  return { Y, ws, n: ws.length, vol, sets, hours, prs, top, dow: dow && +dow[0], ses: ses && ses[0], bestRun, days, wd, first: ws[0].date };
}
function yearCard() {
  const Y = yearOfRecap(); if (!Y || !yearStats(Y)) return "";
  return `<button type="button" class="yearcard" data-act="year-open"><span class="yc-d">${DISC(54, "#D52B2B", "#23272B", String(Y).slice(2), "#fff")}</span><span><b>Ton année ${Y}</b><small>Séances, tonnes, records : ton récap en 6 cartes.</small></span><em>Voir</em></button>`;
}
let story = null;
function yearOpen() {
  const st = yearStats(yearOfRecap()); if (!st) return;
  const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  const t = st.vol / 1000, cars = t / 1.2, eleph = t / 6;
  const cmp = eleph >= 2 ? `Autant que <b>${fmtKg(Math.round(eleph * 10) / 10)} éléphants</b> d'Afrique.` : `Autant que <b>${fmtKg(Math.round(cars))} voitures</b> citadines.`;
  const goal = num(DB.settings.goalKg) || 77, ws = wgStats();
  const discs = Math.min(60, st.n);
  const slides = [
    { bg: "#23272B", fg: "#E3E5E2", h: `<div class="st-logo">${LOGO(34, "#23272B")}</div><div class="st-k">Ton année</div><div class="st-big" style="color:#FF4D00">${st.Y}</div><p>Depuis ta première séance de l'année, le ${esc(fmtDay(st.first, { day: "numeric", month: "long" }))}.</p><p class="st-tap">Touche l'écran pour avancer</p>` },
    { bg: "#D52B2B", fg: "#fff", h: `<div class="st-k">Tu as terminé</div><div class="st-big"><span data-n="${st.n}">${st.n}</span></div><div class="st-u">séances</div><div class="st-discs">${Array.from({ length: discs }, (_, i) => `<i style="animation-delay:${.3 + i * .04}s"></i>`).join("")}</div><p>${st.sets.toLocaleString("fr-FR")} séries validées, environ ${st.hours} heures à la salle.</p>` },
    { bg: "#2457B8", fg: "#fff", h: `<div class="st-k">Tu as soulevé</div><div class="st-big"><span data-n="${Math.round(t * 10) / 10}" data-dec="1">${fmtKg(Math.round(t * 10) / 10)}</span></div><div class="st-u">tonnes</div><p class="st-cmp">${cmp}</p>` },
    { bg: "#EDC229", fg: "#23272B", h: `<div class="st-k">Records battus</div><div class="st-big"><span data-n="${st.prs}">${st.prs}</span></div>${st.top ? `<p>Ta plus belle progression :<br><b>${esc(st.top.e.nom)}</b>, de ${fmtKg(st.top.from)} à ${fmtKg(st.top.to)} kg.</p><div class="st-pct">+${Math.round(st.top.g * 100)} %</div>` : "<p>Les records viennent avec les semaines : continue.</p>"}` },
    { bg: "#2F8F5B", fg: "#fff", h: `<div class="st-k">Tes habitudes</div><ul class="st-list">
      ${st.dow != null ? `<li><small>Ton jour préféré</small><b>le ${DAYS[st.dow]}</b></li>` : ""}
      ${st.ses ? `<li><small>Ta séance la plus faite</small><b>la séance ${esc(st.ses)}</b></li>` : ""}
      <li><small>Meilleure série</small><b>${st.bestRun ? `${st.bestRun} semaine${st.bestRun > 1 ? "s" : ""} complète${st.bestRun > 1 ? "s" : ""} d'affilée` : "la première semaine complète arrive"}</b></li>
      ${st.days ? `<li><small>Repas notés</small><b>${st.days} jours</b></li>` : ""}
      ${st.wd != null ? `<li><small>Sur la balance</small><b>${st.wd <= 0 ? "−" : "+"}${fmtKg(Math.abs(Math.round(st.wd * 10) / 10))} kg</b></li>` : ""}</ul>` },
    { bg: "#E3E5E2", fg: "#23272B", h: `<div class="st-k">Rendez-vous en</div><div class="st-big" style="color:#D52B2B">${st.Y + 1}</div>
      <p>${ws && ws.left > .05 ? `Prochain objectif : ${fmtKg(goal)} kg, encore ${fmtKg(Math.round(ws.left * 10) / 10)} kg.` : "Garde le rythme : 3 séances par semaine."}<br>Et une semaine complète pour commencer l'année.</p>
      <div class="st-btns"><button type="button" class="btn pri" data-st="again">Revoir</button><button type="button" class="btn sec" data-st="close">Fermer</button></div>` }];
  const el = document.createElement("div"); el.className = "story"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", `Ton année ${st.Y}`);
  el.innerHTML = `<div class="st-bars">${slides.map(() => "<i><b></b></i>").join("")}</div><button type="button" class="st-x" data-st="close" aria-label="Fermer">✕</button>${slides.map((x, i) => `<section class="st-slide" style="--bg:${x.bg};--fg:${x.fg}" data-i="${i}">${x.h}</section>`).join("")}`;
  document.body.appendChild(el); document.body.classList.add("storying");
  story = { el, i: -1, n: slides.length, t: null };
  el.addEventListener("click", ev => {
    const b = ev.target.closest("[data-st]"); if (b) { ev.stopPropagation(); return b.dataset.st === "close" ? yearClose() : yearGo(0); }
    const x = ev.clientX / innerWidth; yearGo(story.i + (x < .3 ? -1 : 1));
  });
  yearGo(0);
}
function yearGo(i) {
  if (!story) return; const S = story; if (i >= S.n) return; i = Math.max(0, i); clearTimeout(S.t); S.i = i;
  $$(".st-slide", S.el).forEach((x, k) => x.classList.toggle("on", k === i)); S.el.style.color = $$(".st-slide", S.el)[i].style.getPropertyValue("--fg");
  $$(".st-bars i", S.el).forEach((x, k) => { x.className = k < i ? "done" : k === i ? "cur" : ""; });
  const cur = $$(".st-slide", S.el)[i]; countUp(cur); buzz(6);
  if (i === 2 || i === 3) setTimeout(() => { if (story && story.i === i) plateRain(); }, 700);
  if (i < S.n - 1) S.t = setTimeout(() => yearGo(i + 1), 6000);
}
function yearClose() { if (!story) return; clearTimeout(story.t); story.el.remove(); story = null; document.body.classList.remove("storying"); }
addEventListener("keydown", ev => { if (story && ev.key === "Escape") yearClose(); if (story && ev.key === "ArrowRight") yearGo(story.i + 1); if (story && ev.key === "ArrowLeft") yearGo(story.i - 1); });
addEventListener("hashchange", yearClose);

/* ───────────── V8.1 · Rappels (notifications push) ─────────────
   Le téléphone s'abonne ici ; l'abonnement part dans ton dépôt privé avec le reste du profil.
   Une tâche GitHub Actions de ce dépôt lit ton carnet et envoie au plus 3 messages par jour. */
const VAPID_PUBLIC = "BM_LCFmHcombp0UzYMbA4rE7vMmAHvL2e7L3nTP-SDnOt-IjLn3dlzZdvIsrjjno3hOcpJ05D1J4zF_4H9HGshA";
const NOTIF_DEF = { on: false, times: ["08:00", "13:30", "20:00"], tone: "pote", kinds: { repas: true, seance: true, motiv: true } };
const notifCfg = () => ({ ...NOTIF_DEF, ...(DB.settings.notif || {}), kinds: { ...NOTIF_DEF.kinds, ...((DB.settings.notif || {}).kinds || {}) } });
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const pushOK = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
function setLive() {
  const d = DB.draft; const nl = d ? { s: d.session, at: d.startedAt } : null;
  if (JSON.stringify(nl) === JSON.stringify(DB.settings.live || null)) return;
  DB.settings.live = nl; profileTouch(4000);
}
const b64u = s => { const p = "=".repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, c => c.charCodeAt(0)); };
async function notifEnable() {
  if (!pushOK()) return toast("Ce navigateur ne gère pas les notifications.");
  if (isIOS() && !standalone()) return notifHowto();
  if (!ghCfg()) return toast("Connecte d'abord la synchronisation GitHub (plus bas) : les rappels lisent ton carnet là-bas.");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") { render(true); return sheet(`<h2 class="disp">Notifications refusées</h2><p>Ton téléphone a bloqué les notifications pour FONTE. Pour les autoriser :</p>
    <ol class="steps"><li>${isIOS() ? "Ouvre <b>Réglages</b> sur l'iPhone, puis <b>Notifications</b>." : "Ouvre les <b>Paramètres</b> du téléphone, puis <b>Applications</b>."}</li><li>Touche <b>FONTE</b>.</li><li>Active <b>Autoriser les notifications</b>, puis reviens ici et touche à nouveau « Activer les rappels ».</li></ol>
    <div class="btns"><button class="btn pri" data-close>Compris</button></div>`); }
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(VAPID_PUBLIC) });
    const j = sub.toJSON(); const dev = isIOS() ? "iPhone" : /android/i.test(navigator.userAgent) ? "Android" : "Ordinateur";
    DB.settings.push = [...(DB.settings.push || []).filter(x => x.endpoint !== j.endpoint), { endpoint: j.endpoint, keys: j.keys, dev, at: new Date().toISOString() }].slice(-4);
    DB.settings.notif = { ...notifCfg(), on: true };
    profileTouch(); syncNow(false); render(true);
    toast("Rappels activés ✓"); notifTest();
  } catch (e) { toast("Activation impossible : " + (e && e.message || e)); }
}
async function notifOff() {
  DB.settings.notif = { ...notifCfg(), on: false };
  try { const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if (sub) { DB.settings.push = (DB.settings.push || []).filter(x => x.endpoint !== sub.endpoint); await sub.unsubscribe(); } } catch (e) {}
  profileTouch(); render(true); toast("Rappels coupés.");
}
async function notifTest() {
  try { const reg = await navigator.serviceWorker.ready; await reg.showNotification("FONTE", { body: "C'est bon, les rappels arrivent bien sur ce téléphone.", icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: "fonte-test" }); }
  catch (e) { toast("Essai impossible : " + (e && e.message || e)); }
}
function notifHowto() {
  sheet(`<h2 class="disp">D'abord, installe FONTE</h2>
    <p>Sur iPhone, les notifications ne marchent que si FONTE est ouverte depuis l'écran d'accueil (iOS 16.4 ou plus récent).</p>
    <ol class="steps">
      <li>Ouvre FONTE dans <b>Safari</b> (pas Chrome).</li>
      <li>Touche le bouton <b>Partager</b> : le carré avec une flèche vers le haut, en bas de l'écran.</li>
      <li>Fais défiler et touche <b>Sur l'écran d'accueil</b>, puis <b>Ajouter</b>.</li>
      <li>Ferme Safari et ouvre FONTE depuis sa nouvelle icône.</li>
      <li>Reviens dans Réglages, section Rappels, et touche <b>Activer les rappels</b>.</li>
    </ol>
    <div class="btns"><button class="btn pri" data-close>Compris</button></div>`);
}
function notifPanel() {
  const N = notifCfg(), perm = "Notification" in window ? Notification.permission : "unsupported";
  const on = N.on && perm === "granted" && (DB.settings.push || []).length;
  const opts = []; for (let m = 6 * 60; m <= 22 * 60; m += 30) opts.push(`${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`);
  let head;
  if (!pushOK() && !(isIOS() && !standalone())) head = `<p class="mut">Ce navigateur ne gère pas les notifications. Sur iPhone, installe FONTE sur l'écran d'accueil depuis Safari.</p>`;
  else if (on) head = `<p>Activés sur ${esc((DB.settings.push || []).map(x => x.dev).join(", "))}. Trois messages par jour au plus, seulement s'il reste quelque chose à faire.</p>
    <div class="btns row"><button class="btn sec sm" data-act="notif-test">M'envoyer un essai</button><button class="btn ghost sm" data-act="notif-off">Couper</button></div>`;
  else head = `<p>Un repas oublié, une séance restée ouverte, un record à portée : FONTE te prévient, trois fois par jour au plus.</p>
    <button class="btn pri block" data-act="notif-on">Activer les rappels</button>${isIOS() && !standalone() ? `<p class="mut" style="font-size:13px;margin:8px 0 0">Sur iPhone, il faut d'abord ajouter FONTE à l'écran d'accueil. Le bouton t'explique comment.</p>` : ""}`;
  return `<div class="card pad notif">${head}
    <div class="field" style="margin-top:14px"><label>Heures</label><div class="ntimes">${N.times.map((t, i) => `<select class="sel" data-nt="${i}" aria-label="Rappel ${i + 1}">${opts.map(o => `<option ${o === t ? "selected" : ""}>${o}</option>`).join("")}</select>`).join("")}</div></div>
    <div class="field"><label>Ton du coach</label><div class="seg" role="radiogroup">${[["pote", "Pote de salle"], ["sobre", "Sobre"]].map(([k, l]) => `<button type="button" role="radio" aria-checked="${N.tone === k}" class="${N.tone === k ? "on" : ""}" data-act="notif-tone" data-v="${k}">${l}</button>`).join("")}</div></div>
    <div class="nkinds">${[["repas", "Repas oubliés"], ["seance", "Séances à faire ou restées ouvertes"], ["motiv", "Résultats et encouragements"]].map(([k, l]) => `<label><input type="checkbox" data-nk="${k}" ${N.kinds[k] ? "checked" : ""}><span>${l}</span></label>`).join("")}</div>
  </div>`;
}
function quickWeigh() {
  const st = wgStats(); const last = wgLive().slice(-1)[0]; const v = last ? last.kg : num(DB.settings.startKg) || 80;
  sheet(`<h2 class="disp">Pesée du jour</h2><p class="mut">Le matin, à jeun, c'est le plus fiable.</p>
    <div class="stepper"><button type="button" data-qw="-0.1" aria-label="Moins 100 g">−</button><output id="qw-v" data-v="${v}">${fmtKg(v)}</output><span>kg</span><button type="button" data-qw="0.1" aria-label="Plus 100 g">+</button></div>
    <div class="qwchips">${[-1, -.5, .5, 1].map(d => `<button type="button" class="chip" data-qw="${d}">${d > 0 ? "+" : "−"}${fmtKg(Math.abs(d))}</button>`).join("")}</div>
    ${st ? `<p class="mut" style="text-align:center;font-size:14px">Dernière pesée : ${fmtKg(last.kg)} kg, ${esc(fmtShort(last.date))}</p>` : ""}
    <div class="btns"><button class="btn pri" data-act="qw-save">Enregistrer</button><button class="btn ghost" data-close>Annuler</button></div>`);
  const out = $("#qw-v"); let hold;
  const bump = d => { const n = Math.round((+out.dataset.v + d) * 10) / 10; if (n < 30 || n > 250) return; out.dataset.v = n; out.textContent = fmtKg(n); buzz(4); };
  for (const b of $$("[data-qw]")) {
    b.onclick = () => bump(+b.dataset.qw);
    if (Math.abs(+b.dataset.qw) < .2) { b.onpointerdown = () => { clearInterval(hold); let k = 0; hold = setInterval(() => { if (++k > 3) bump(+b.dataset.qw); }, 110); }; b.onpointerup = b.onpointerleave = b.onpointercancel = () => clearInterval(hold); }
  }
}

/* ───────────── Navigation ───────────── */
function navHTML(cur) {
  const has = !!DB.draft;
  const a = (h, k, ic, lb, extra = "") => `<a href="${h}" class="${cur === k ? "on" : ""} ${extra}" ${cur === k ? 'aria-current="page"' : ""}>${ic}<span>${lb}</span></a>`;
  return a("#/", "home", I.home, "Accueil") + a("#/programme/" + todaySession(), "prog", I.list, "Programme") +
    `<a href="#/seance" class="go ${cur === "wk" ? "on" : ""}" aria-label="${has ? "Reprendre la séance en cours" : "Démarrer une séance"}"><span class="pill">${I.play}</span>${has ? '<i class="dot"></i>' : ""}<span>Séance</span></a>` +
    a("#/progres", "prog2", I.chart, "Progrès") + a("#/nutrition", "nutri", I.food, "Nutrition");
}
/* Programme personnalisé : exercices retirés d'une séance (l'historique est conservé) */
const removedOf = s => ((DB.settings.removed || {})[s] || []);
const progEx = s => EX.filter(e => e.s === s && !removedOf(s).includes(e.id));
/* Jours libres : la séance proposée est simplement la suivante dans l'ordre A → B → C. */
const ORDER = ["A", "B", "C"];
/* Séance libre (« L ») : on y ajoute ses propres exercices. Elle compte comme une séance dans la semaine,
   mais ne change pas l'ordre A → B → C du programme. */
const FREE = { nom: "Séance libre", focus: "Tes exercices du jour, au choix" };
const sesOf = k => SES[k] || (k === "L" ? FREE : { nom: "Séance " + k, focus: "" });
function lastDone() { return sorted().find(w => w.session !== "L") || null; }
function todaySession() { const l = lastDone(); return l ? ORDER[(ORDER.indexOf(l.session) + 1) % ORDER.length] : "A"; }
const nextSession = todaySession;
function lastOf(s) { return sorted().find(w => w.session === s) || null; }
function weekLeft() { const dow = (new Date().getDay() + 6) % 7; const n = live().filter(w => parseDay(w.date) >= mondayOf(new Date())).length; return { n, need: Math.max(0, 3 - n), daysLeft: 7 - dow }; }

/* ───────────── Écrans ───────────── */
/* ═══════════════ V9 · Nouvel accueil ═══════════════
   Corps anatomique en relief (planches react-native-body-highlighter montées en 3D, three.js), muscles colorés selon
   la progression ; séance du soir ; forme du jour avec contour lumineux ; poids ; haltères en fonte ; dernière séance en courbe. */
const PART_NOM = { chest: "Pectoraux", delt: "Épaules", biceps: "Biceps", triceps: "Triceps", forearm: "Avant-bras", abs: "Abdos", obliques: "Obliques",
  quads: "Quadriceps", adductors: "Adducteurs", hams: "Ischios", glutes: "Fessiers", calves: "Mollets", lats: "Dorsaux", teres: "Grand rond", traps: "Trapèzes", lowerback: "Lombaires", tibialis: "Tibial" };
const partsOfMuscle = m => (((MUS[m] || {}).parts) || []).map(([, p]) => p === "chest-upper" ? "chest" : p);
/* Pour chaque zone musculaire : séries des 14 derniers jours, tendance de force (14 j contre les 4 semaines d'avant), charge récente. */
function bodyMap() {
  const day = n => { const d = new Date(); d.setDate(d.getDate() - n); return isoDay(d); };
  const d14 = day(14), d42 = day(42), P = {};
  const get = k => P[k] || (P[k] = { s14: 0, ex: new Set() });
  for (const w of live()) {
    if (w.date < d42) continue;
    for (const id in w.entries) {
      const e = exOf(id); if (!e) continue; const n = doneSets(w, id).length; if (!n) continue;
      for (const m of e.P || []) for (const k of partsOfMuscle(m)) { const o = get(k); if (w.date >= d14) o.s14 += n; o.ex.add(id); }
      for (const m of e.S || []) for (const k of partsOfMuscle(m)) { const o = get(k); if (w.date >= d14) o.s14 += n * 0.5; }
    }
  }
  // zones du programme (muscles principaux de A, B, C)
  const prog = new Set(); for (const s of ORDER) for (const e of [...progEx(s), ...((DB.settings.extras || {})[s] || []).map(d => exOf(d.id)).filter(Boolean)]) for (const m of e.P || []) for (const k of partsOfMuscle(m)) prog.add(k);
  const trend = id => {
    const e = exOf(id); if (!e || e.type === "time" || e.assist) return null;
    let a = 0, b = 0; for (const w of live()) { if (w.date < d42) continue; const x = bestOf(id, w); if (!x) continue; if (w.date >= d14) a = Math.max(a, x.score); else b = Math.max(b, x.score); }
    return a && b ? (a - b) / b : null;
  };
  const out = {};
  for (const k of new Set([...Object.keys(P), ...prog])) {
    if (!PART_NOM[k]) continue;
    const o = P[k] || { s14: 0, ex: new Set() };
    const tr = [...o.ex].map(trend).filter(x => x != null), avg = tr.length ? tr.reduce((x, y) => x + y, 0) / tr.length : null;
    let st = null;
    if (o.s14 < 3) st = prog.has(k) || o.ex.size ? "low" : null;
    else st = avg != null && avg > 0.015 ? "up" : "flat";
    if (!st) continue;
    // charge récente : l'exercice de cette zone fait le plus récemment
    let kg = null, last = "";
    for (const id of o.ex) { const pv = prevFor(id); if (!pv || pv.w.date < last) continue; const e = exOf(id); if (e.type === "time") continue; const ks = pv.sets.filter(s => s.done).map(s => num(s.kg) || 0); if (ks.length) { kg = e.assist ? Math.min(...ks) : Math.max(...ks); last = pv.w.date; } }
    out[k] = { st, s14: o.s14, kg, d: st === "low" ? "à travailler" : st === "up" ? `+${Math.max(1, Math.round(avg * 100))} %` : "stable" };
  }
  return out;
}
function bodyOpts(s) {
  const map = bodyMap(), status = {}; for (const k in map) status[k] = map[k].st;
  const today = new Set(); for (const e of progEx(s)) for (const m of e.P || []) for (const k of partsOfMuscle(m)) today.add(k);
  const keys = Object.keys(map).sort((a, b) => (today.has(b) - today.has(a)) || (map[b].s14 - map[a].s14)).slice(0, 9);
  const labels = keys.map(k => ({ id: k, n: PART_NOM[k], v: map[k].kg != null ? fmtKg(map[k].kg) + " kg" : "—", d: map[k].d }));
  return { status, labels, key: JSON.stringify([status, labels]) };
}
/* Le corps reste monté entre deux rafraîchissements de l'écran : on déplace son canevas au lieu de le recréer. */
const HB = { el: null, ctl: null, key: "", loading: null, pose: "air" };
const HBB = { el: null, ctl: null, key: "", seen: false };
const V3 = ["vendor/three-0.147.0.min.js?v=", "vendor/SVGLoader-0.147.0.js?v=", "vendor/meshopt_decoder-0.147.0.js?v=", "vendor/GLTFLoader-0.147.0.js?v=", "fonte3d.js?v="];
function load3D() { if (window.Fonte3D) return Promise.resolve(); if (!HB.loading) HB.loading = V3.reduce((p, u) => p.then(() => loadScript(u + APP_VERSION)), Promise.resolve()).catch(e => { HB.loading = null; throw e; }); return HB.loading; }
let introShown = false;
function mountHome() {
  const stage = $("#bodystage"), bst = $("#bellstage");
  if (!stage) { if (HB.ctl) HB.ctl.pause && HB.ctl.pause(); if (HBB.ctl) HBB.ctl.pause && HBB.ctl.pause(); return; }
  const o = bodyOpts(stage.dataset.s), intro = introShown === "now";
  load3D().then(() => {
    if (!stage.isConnected) return;
    if (!HB.el) { HB.el = document.createElement("div"); HB.el.className = "bodywrap"; HB.el.innerHTML = `<canvas aria-label="Ton corps en relief : muscles colorés selon ta progression. Glisse du doigt pour le tourner."></canvas><canvas aria-hidden="true" class="lbl"></canvas>`; }
    stage.appendChild(HB.el);
    if (!HB.ctl || HB.key !== o.key) {
      if (HB.ctl) HB.ctl.dispose();
      const [c, l] = HB.el.querySelectorAll("canvas");
      const bo = { theme: "fonderie", pose: HB.pose, status: o.status, labels: o.labels, delay: HB.key ? 0 : (intro ? 2.0 : 0.15) };
      // vrai corps 3D ; si le modèle ne se charge pas, on revient au corps en relief (planches)
      HB.ctl = Fonte3D.body3d(c, l, Object.assign({ url: "models/corps.glb?v=" + APP_VERSION, onError: () => { if (HB.ctl) HB.ctl.dispose(); if (HB.pose === "profil") HB.pose = "air"; HB.ctl = Fonte3D.body(c, l, Object.assign({}, bo, { theme: "atelier", pose: HB.pose })); HB.flat = true; } }, bo));
      HB.key = o.key;
    } else if (HB.ctl.resume) HB.ctl.resume();
    if (bst) {
      const done = +bst.dataset.done;
      if (!HBB.el) { HBB.el = document.createElement("canvas"); HBB.el.className = "bells"; HBB.el.setAttribute("aria-label", "Un haltère posé au sol pour chaque séance faite cette semaine"); }
      bst.appendChild(HBB.el);
      const go = () => { if (HBB.ctl && HBB.key === String(done)) { HBB.ctl.resume && HBB.ctl.resume(); return; } if (HBB.ctl) HBB.ctl.dispose(); HBB.ctl = Fonte3D.bells(HBB.el, { theme: "atelier", count: 3, done }); HBB.key = String(done); };
      if (HBB.seen || !("IntersectionObserver" in window)) go();
      else { const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io.disconnect(); HBB.seen = true; go(); } }, { threshold: 0.4 }); io.observe(bst); }
    }
  }).catch(() => { stage.innerHTML = `<p class="mut" style="text-align:center;padding:40px 20px">Le corps en 3D n'a pas pu se charger. Vérifie ta connexion puis rouvre l'appli.</p>`; });
  if (introShown === "now") introShown = true;
}
/* Ouverture : le mot FONTE se monte lettre par lettre, le O est un disque qui tourne, un reflet passe. Une fois par lancement. */
function introFx() {
  if (introShown || calm()) { introShown = true; return; }
  introShown = "now";
  const d = document.createElement("div"); d.className = "intro"; d.setAttribute("aria-hidden", "true");
  d.innerHTML = `<div class="iw"><span class="molten"><span class="il" style="--d:.05s">F</span><span class="iplate"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" stroke-width="15"/><circle cx="50" cy="50" r="25" fill="none" stroke="currentColor" stroke-width="3" opacity=".35"/><circle cx="50" cy="50" r="8" fill="currentColor"/></svg></span><span class="il" style="--d:.18s">N</span><span class="il" style="--d:.26s">T</span><span class="il" style="--d:.34s">E</span></span><i class="isweep"></i></div><i class="iline"></i><span class="il isub" style="--d:.55s">Soulève, note, progresse.</span>`;
  document.body.appendChild(d); document.body.classList.add("intro-on"); setTimeout(() => { d.remove(); document.body.classList.remove("intro-on"); }, 2800);
}
/* Forme du jour : contour lumineux autour de l'écran, gris d'abord puis la couleur de la forme. */
const FORMES = [
  { l: "Fatigué", c: "#DE4B4B", g: ["#DE4B4B", "#F07A6A", "#B8324A"], t: "Le coach garde tes charges aujourd'hui, sans monter. On récupère." },
  { l: "Normal", c: "#E2A23B", g: ["#E2A23B", "#F2C46B", "#D9822B"], t: "Le coach suit ton plan habituel : mêmes charges, une répétition de plus." },
  { l: "En forme", c: "#34B27B", g: ["#34B27B", "#6FD3A0", "#2A9A8A"], t: "Le coach te propose de pousser la dernière série de chaque exercice." },
  { l: "Au top", c: "#9A86E8", g: ["#9A86E8", "#C58BE8", "#6F8BE8"], t: "Grosse journée : le coach te propose de monter d'un cran sur tes premiers exercices." }];
function siriFx(i) {
  $$(".siri").forEach(x => x.remove()); if (calm()) return;
  const f = FORMES[i], d = document.createElement("div"); d.className = "siri"; d.setAttribute("aria-hidden", "true");
  d.style.cssText = `--c1:${f.g[0]};--c2:${f.g[1]};--c3:${f.g[2]}`;
  d.innerHTML = `<i class="ring ring-grey"></i><i class="ring ring-col"></i><i class="ring ring-blur"></i>`;
  document.body.appendChild(d); setTimeout(() => d.remove(), 3000);
}
const DOW = ["L", "M", "M", "J", "V", "S", "D"];
const volTxt = v => v >= 1000 ? `${fmtKg(Math.round(v / 100) / 10)} tonnes soulevées` : `${Math.round(v)} kg soulevés`;
function vHome() {
  introFx();
  const s = todaySession(), S = SES[s], exs = progEx(s);
  const ws = sorted(), last = ws[0];
  const mon = mondayOf(new Date()), thisWeek = ws.filter(w => parseDay(w.date) >= mon);
  const weekVol = thisWeek.reduce((a, w) => a + wVol(w), 0);
  const evening = new Date().getHours() >= 16;
  const allEx = [...exs, ...((DB.settings.extras || {})[s] || []).map(d => exOf(d.id)).filter(Boolean)];
  const fv = formeToday(), fset = DB.settings.forme && DB.settings.forme.d === isoDay();
  const draft = DB.draft ? (isStale(DB.draft) ? staleCard(DB.draft) : `<a class="hcont" href="#/seance"><span class="dotlive"></span><span><b>${esc(sesOf(DB.draft.session).nom)} en cours</b><small>${wSets(DB.draft)} / ${wTotalSets(DB.draft)} séries validées</small></span><em>Reprendre</em></a>`) : "";
  const dateTxt = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  // poids
  const st = wgStats();
  let weight;
  if (!st) weight = `<section class="hsec"><span class="hk">Poids, objectif ${fmtKg(num(DB.settings.goalKg) || 77)} kg</span><h2 class="hh">Ta première pesée</h2><p class="hp">Le matin, à jeun. L'appli calcule ensuite ta tendance et ta date d'arrivée.</p><button class="hbtn" data-act="qw-open">Me peser</button></section>`;
  else {
    const p = Math.max(0, Math.min(1, st.pct / 100)), ang = Math.PI * (1 - p), mx = (175 + 130 * Math.cos(ang)).toFixed(1), my = (155 - 130 * Math.sin(ang)).toFixed(1);
    const lost = Math.round(st.lost * 10) / 10;
    weight = `<section class="hsec hw" data-anim="w">
      <div class="hwtop"><div><span class="hk">Poids, objectif ${fmtKg(st.goal)} kg</span><div class="hbig"><b class="num" data-n="${Math.round(st.cur * 10) / 10}" data-dec="1">${fmtKg(Math.round(st.cur * 10) / 10)}</b><span>kg</span></div></div>
        <span class="hdelta ${lost >= 0 ? "ok" : "ko"}">${lost >= 0 ? "−" : "+"}${fmtKg(Math.abs(lost))} kg depuis le départ</span></div>
      <svg class="arcsvg" viewBox="0 0 350 170" role="img" aria-label="${Math.round(st.pct)} % du chemin entre ${fmtKg(st.start)} kg et ${fmtKg(st.goal)} kg">
        <path d="M 45 155 A 130 130 0 0 1 305 155" fill="none" class="arc0" stroke-width="10" stroke-linecap="round"/>
        <path d="M 45 155 A 130 130 0 0 1 305 155" fill="none" class="arc1" stroke-width="10" stroke-linecap="round" style="--off:${(409 * (1 - p)).toFixed(1)}"/>
        <g class="arcm" style="transform-origin:${mx}px ${my}px"><circle cx="${mx}" cy="${my}" r="12" class="arcdot" stroke-width="3"/><circle class="arcpulse" cx="${mx}" cy="${my}" r="12" fill="none" stroke-width="2" style="transform-origin:${mx}px ${my}px"/></g>
        <text x="175" y="128" text-anchor="middle" class="arcpct">${Math.round(st.pct)} %</text><text x="175" y="152" text-anchor="middle" class="arcsub">du chemin</text>
        <text x="45" y="168" text-anchor="middle" class="arcsub">${fmtKg(st.start)}</text><text x="305" y="168" text-anchor="middle" class="arcsub">${fmtKg(st.goal)}</text></svg>
      <p class="hp">${st.left > 0.05 ? `Encore ${fmtKg(Math.round(st.left * 10) / 10)} kg.${st.eta ? ` À ce rythme, objectif atteint en ${esc(st.eta.toLocaleDateString("fr-FR", { month: "long" }))}.` : " Il faut quelques pesées de plus pour estimer la date d'arrivée."}` : "Objectif atteint. Bravo."}</p></section>`;
  }
  // semaine
  const n3 = Math.min(3, thisWeek.length), wdays = new Set(thisWeek.map(w => (parseDay(w.date).getDay() + 6) % 7)), todayI = (new Date().getDay() + 6) % 7;
  const weekTxt = thisWeek.length >= 3 ? "Semaine bouclée. Les séances en plus comptent pour le volume." : `${3 - thisWeek.length === 1 ? "Une séance" : (3 - thisWeek.length) + " séances"} de plus avant dimanche et la semaine est bouclée.`;
  // dernière séance : chaque exercice comparé à son meilleur d'avant
  let perf = "";
  if (last) {
    const ids = Object.keys(last.entries).filter(id => { const e = exOf(id); return e && doneSets(last, id).length && e.type !== "time" && !e.assist; }).slice(0, 7);
    const pts = ids.map(id => { const e = exOf(id), b = bestOf(id, last); let prev = null; for (const x of live()) { if (x.id === last.id || x.date > last.date) continue; const pb = bestOf(id, x); if (pb && (prev == null || pb.score > prev)) prev = pb.score; }
      const ratio = prev ? b.score / prev : 1; return { e, b, rec: prev != null && b.score > prev + 1e-9, ratio: Math.max(0.8, Math.min(1.05, ratio)) }; });
    if (pts.length >= 2) {
      const n = pts.length, xs = pts.map((_, i) => 30 + i * (330 / (n - 1))), ys = pts.map(p => 215 - (p.ratio - 0.8) / 0.25 * 160);
      let d = `M ${xs[0]} ${ys[0].toFixed(1)}`;
      for (let i = 0; i < n - 1; i++) { const x0 = xs[Math.max(0, i - 1)], y0 = ys[Math.max(0, i - 1)], x1 = xs[i], y1 = ys[i], x2 = xs[i + 1], y2 = ys[i + 1], x3 = xs[Math.min(n - 1, i + 2)], y3 = ys[Math.min(n - 1, i + 2)];
        d += ` C ${(x1 + (x2 - x0) / 6).toFixed(1)} ${(y1 + (y2 - y0) / 6).toFixed(1)} ${(x2 - (x3 - x1) / 6).toFixed(1)} ${(y2 - (y3 - y1) / 6).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`; }
      const recY = (215 - 0.2 / 0.25 * 160).toFixed(1), nrec = pts.filter(p => p.rec).length;
      const short = t => { const w = t.split(/\s+/); let o = w[0]; if (o.length < 6 && w[1]) o += " " + w[1]; return o.length > 12 ? o.slice(0, 11) + "…" : o; };
      perf = `<section class="hsec hperf" data-anim="p"><span class="hk">Dernière séance</span>
        <h2 class="hh">${esc(fmtDay(last.date, { weekday: "long" }).replace(/^./, c => c.toUpperCase()))}, ${esc(sesOf(last.session).nom.replace(/^Séance/, "séance"))}</h2>
        <p class="hp">${volTxt(wVol(last))}${nrec ? `, ${nrec} record${nrec > 1 ? "s" : ""}` : ""}. Plus la ligne monte, plus tu es près de ton record${nrec ? " (points en fusion : records battus)" : ""}.</p>
        <a href="#/historique/${last.id}" class="perfsvg" aria-label="Voir la séance">
        <svg viewBox="0 0 390 268" role="img" aria-label="Chaque exercice de la séance comparé à ton record">
          <line x1="0" x2="390" y1="${recY}" y2="${recY}" class="prec" stroke-width="1.5" stroke-dasharray="3 6"/>
          <path class="curve" d="${d}" fill="none" stroke-width="2.5" stroke-linecap="round"/>
          ${pts.map((p, i) => { const up = i % 2 === 0, x = xs[i], y = ys[i], anchor = i === 0 ? "start" : i === n - 1 ? "end" : "middle", tx = Math.min(380, Math.max(10, x));
            return `<g class="ppt ${p.rec ? "rec" : ""}" style="--d:${(0.3 + i * 0.2).toFixed(2)}s;transform-origin:${x}px ${y.toFixed(1)}px"><circle cx="${x}" cy="${y.toFixed(1)}" r="${p.rec ? 7 : 5}" stroke-width="2.5"/>
              <text x="${tx}" y="${(up ? y - 30 : y + 26).toFixed(1)}" text-anchor="${anchor}" class="pv">${esc(setTxt(p.e, { kg: p.b.k, reps: p.b.r }).replace(" kg × ", " × "))}</text>
              <text x="${tx}" y="${(up ? y - 16 : y + 40).toFixed(1)}" text-anchor="${anchor}" class="pn">${esc(short(p.e.nom))}</text></g>`; }).join("")}
        </svg></a></section>`;
    }
  }
  const alerts = coachAlerts().filter(x => x.lvl === "warn");
  return `<div class="hm">
  <header class="hhead rise" style="--d:0s"><div><span class="hlogo">FONTE</span><span class="hdate">${esc(dateTxt)}</span></div>
    <a class="hicon" href="#/reglages" aria-label="Réglages et sauvegardes">${I.gear}</a></header>
  ${draft ? `<div class="rise" style="--d:.05s">${draft}</div>` : ""}
  <section class="hbody">
    <h1 class="hh1 rise" style="--d:.08s">Ton corps<br>cette semaine</h1>
    <div class="forge-glow" aria-hidden="true"></div><div id="bodystage" data-s="${s}"></div>
    <div class="hposes rise" style="--d:.16s"><div class="hseg" role="radiogroup" aria-label="Position du corps">${[["air", "En l'air"], ["face", "Face"], ["profil", "Profil"], ["dos", "Dos"]].filter(([k]) => !(HB.flat && k === "profil")).map(([k, l]) => `<button type="button" role="radio" aria-checked="${HB.pose === k}" class="${HB.pose === k ? "on" : ""}" data-act="pose" data-v="${k}">${l}</button>`).join("")}</div>
      <div class="hlegend"><span><i class="fu"></i>En fusion : progresse</span><span><i class="ti"></i>Tiède : stagne</span><span><i class="fr"></i>Froid : à travailler</span></div></div>
  </section>
  ${alerts.length ? `<a class="hcont halert" href="#/coach"><span><b>Coach, ${alerts.length} alerte${alerts.length > 1 ? "s" : ""}</b><small>${esc(alerts[0].t)}${alerts[0].m ? " : " + esc(alerts[0].m.length > 90 ? alerts[0].m.slice(0, 88) + "…" : alerts[0].m) : ""}</small></span><em>Voir</em></a>` : ""}
  <section class="hsec">
    <span class="hk">${evening ? "Ce soir" : "Aujourd'hui"} à la forge</span>
    <h2 class="hbigt">Séance ${s}</h2>
    <p class="hp">${esc(S.focus.replace(/ · /g, ", "))}. ${allEx.length} exercices, environ 55 minutes.</p>
    <div class="hexos">${allEx.map(e => { const ch = formeAdj(coach(e.id), e), k = e.type === "time" ? null : ch && ch.kg != null ? ch.kg : todayKg(e);
      return `<span>${esc(e.nom)}<sup class="${ch && ch.up ? "up" : ""}">${e.type === "time" ? esc(repTxt(e)) : k != null ? fmtKg(k) + " kg" : e.series + " × " + esc(repTxt(e))}</sup></span>`; }).join("")}</div>
    <div class="hcta"><button class="hgo" data-act="start" data-s="${s}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z" fill="currentColor"/></svg>Allumer la forge</button>
      <button class="hbtn" data-act="other-ses">Autre séance</button></div>
    <div class="hquick">
      <label class="hq">${I.camera}<span>Photo du repas</span><input type="file" accept="image/*" id="nu-photo" class="sr"></label>
      <button type="button" class="hq" data-act="qw-open">${I.scale || I.chart}<span>Pesée</span></button>
      <button type="button" class="hq" data-act="water" data-d="${isoDay()}" data-n="${waterOf(isoDay()) + 1}">${GLASS}<span>Eau${waterOf(isoDay()) ? `, ${waterOf(isoDay())} verre${waterOf(isoDay()) > 1 ? "s" : ""}` : ""}</span></button>
    </div>
  </section>
  <section class="hsec">
    <h2 class="hh">Ta forme du jour</h2>
    <div class="hforme" role="radiogroup" aria-label="Forme du jour">${FORMES.map((f, i) => { const on = fset && fv === i;
      return `<button type="button" role="radio" aria-checked="${on}" class="${on ? "on" : ""}" style="--fc:${f.c}" data-act="forme" data-v="${i}"><span class="fo"><i></i></span><span class="fl">${f.l}</span></button>`; }).join("")}</div>
    <p class="hp hft">${fset ? FORMES[fv].t : "Touche ce qui te ressemble aujourd'hui : le coach ajuste les charges proposées."}</p>
  </section>
  ${weighCard()}
  ${weight}
  <section class="hsec hweek">
    <span class="hk">Cette semaine ${syncBadge()}</span>
    <h2 class="hbigt hbigt2">${n3} sur 3</h2>
    <p class="hp">${weekTxt}${weekVol ? ` ${volTxt(weekVol).replace(/^./, c => c.toUpperCase())}.` : ""}</p>
    <div id="bellstage" data-done="${n3}"></div>
    <div class="hdays">${DOW.map((l, i) => `<span class="${i === todayI ? "now" : ""}">${l}<i class="${wdays.has(i) ? "on" : ""}"></i></span>`).join("")}</div>
  </section>
  ${perf}
  ${!notifCfg().on && !DB.settings.notifAsked ? `<div class="hcont nprompt2"><span><b>Rappels</b><small>Trois messages par jour au plus : repas oublié, séance restée ouverte, record à portée.</small></span><a class="hbtn sm" href="#/reglages/rappels">Activer</a><button class="hbtn sm ghost" data-act="notif-later">Plus tard</button></div>` : ""}
  <p class="hcredit">${ws.length} séance${ws.length > 1 ? "s" : ""} terminée${ws.length > 1 ? "s" : ""} au total. Corps 3D : Z-Anatomy (CC BY-SA 4.0), d'après BodyParts3D © DBCLS.</p>
  </div>`;
}
/* Animations à l'entrée dans le champ (arc du poids, courbe de la dernière séance). */
function homeSeen() {
  const els = $$(".hm [data-anim]"); if (!els.length) return;
  if (!("IntersectionObserver" in window) || calm()) { els.forEach(e => e.classList.add("seen")); return; }
  const io = new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting) { x.target.classList.add("seen"); io.unobserve(x.target); } }), { threshold: 0.35 });
  els.forEach(e => io.observe(e));
}

/* Séance restée ouverte : on propose de la clore à l'heure de la dernière série. */
function staleCard(d) {
  const t = lastAct(d), day = isoDay(new Date(t)) === isoDay() ? "" : ` de ${fmtDay(isoDay(new Date(t)), { weekday: "long" })}`;
  return `<div class="card pad stale"><div class="eyebrow">Séance restée ouverte</div>
    <div class="disp" style="font-size:24px;margin-top:4px">${esc(sesOf(d.session).nom)}${esc(day)} finie à ${esc(hhmm(endOf(d)))} ?</div>
    <p>${wSets(d)} série${wSets(d) > 1 ? "s" : ""} validée${wSets(d) > 1 ? "s" : ""}, la dernière à ${esc(hhmm(t))}. On l'enregistre avec sa vraie durée.</p>
    <div class="btns row"><button class="btn pri sm" data-act="draft-close">Enregistrer</button><a class="btn ghost sm" href="#/seance">Je continue</a></div></div>`;
}
/* La barre de la semaine : chaque séance terminée charge un disque ; trois disques, semaine bouclée. */
function weekBar(ws) {
  const cols = [["#D52B2B", "#fff"], ["#2457B8", "#fff"], ["#EDC229", "#23272B"]], n = Math.min(3, ws.length), W = 340;
  let s = `<svg class="weekbar" viewBox="0 0 ${W} 92" role="img" aria-label="${n} séance${n > 1 ? "s" : ""} sur 3 cette semaine"><rect x="0" y="42" width="${W}" height="8" rx="2" fill="#9AA0A4"/><rect x="96" y="30" width="10" height="32" rx="2" fill="#23272B"/>`;
  for (let i = 0; i < 3; i++) { const x = 112 + i * 30, w = ws.slice().reverse()[i];
    s += i < n ? `<g class="wp" style="animation-delay:${.15 + i * .12}s"><rect x="${x}" y="4" width="26" height="84" rx="6" fill="${cols[i][0]}"/><text x="${x + 13}" y="50" text-anchor="middle" transform="rotate(-90 ${x + 13} 46)" font-family="Barlow Condensed, sans-serif" font-weight="800" font-size="12" fill="${cols[i][1]}">${esc(w ? (w.session === "L" ? "LIBRE" : w.session) : "")}</text></g>`
      : `<rect x="${x + 1}" y="5" width="24" height="82" rx="6" fill="none" stroke="#AEB3B1" stroke-width="2" stroke-dasharray="5 5"/>`; }
  s += `<rect x="${112 + 3 * 30 + 2}" y="28" width="10" height="36" rx="2" fill="#23272B"/>`;
  const txt = n >= 3 ? "Semaine bouclée. Les séances en plus comptent pour le volume." : `${3 - n} disque${3 - n > 1 ? "s" : ""} à charger avant dimanche.`;
  return `<div class="weekwrap">${s}</svg><p>${txt}</p></div>`;
}
/* V8.3 · La pesée du lundi : une pesée par semaine, le lundi matin à jeun. Rappel aussi après 10 jours sans pesée. */
function weighCard() {
  const today = isoDay(); if (DB.settings.weighSkip === today || DB.weights.some(x => !x.deleted && x.date === today)) return "";
  const last = wgLive().slice(-1)[0], gap = last ? dayNum(today) - dayNum(last.date) : null;
  const monday = new Date().getDay() === 1 && new Date().getHours() < 14;
  if (!monday && !(gap != null && gap >= 10)) return "";
  const dial = `<svg class="dial" viewBox="0 0 120 70" aria-hidden="true"><path d="M10 64 A50 50 0 0 1 110 64" fill="none" stroke="#C9CDCB" stroke-width="10" stroke-linecap="round"/><path d="M10 64 A50 50 0 0 1 60 14" fill="none" stroke="var(--acc)" stroke-width="10" stroke-linecap="round" opacity=".9"/>${[0, 1, 2, 3, 4].map(i => { const a = Math.PI * (1 - i / 4); return `<line x1="${60 + 38 * Math.cos(a)}" y1="${64 - 38 * Math.sin(a)}" x2="${60 + 31 * Math.cos(a)}" y2="${64 - 31 * Math.sin(a)}" stroke="#23272B" stroke-width="2.5" stroke-linecap="round"/>`; }).join("")}<g class="needle"><line x1="60" y1="64" x2="60" y2="22" stroke="#FF4D00" stroke-width="4" stroke-linecap="round"/></g><circle cx="60" cy="64" r="7" fill="#23272B"/></svg>`;
  return `<div class="card pad weigh">${dial}<div><div class="eyebrow">${monday ? "Pesée du lundi" : "Pesée oubliée"}</div>
    <b>${monday ? "À jeun, avant le café" : `${gap} jours sans pesée`}</b>
    <p>${monday ? (gap != null ? `Dernière pesée il y a ${gap} jour${gap > 1 ? "s" : ""}. ` : "") + "Une par semaine suffit pour suivre ta tendance." : "Ta courbe et ta date d'arrivée ont besoin d'une pesée par semaine."}</p>
    <div class="btns row"><button class="btn pri sm" data-act="qw-open">Me peser</button><button class="btn ghost sm" data-act="weigh-later">Plus tard</button></div></div></div>`;
}
/* Tour de taille aberrant : 172 cm, c'est la taille (hauteur), pas le tour de ventre. */
const waistOdd = v => { const w = num(v), h = num((DB.settings.nutri || {}).height); return w > 0 && (w > 160 || (h > 0 && Math.abs(w - h) <= 2)); };
function weightCardHome() {
  const st = wgStats();
  if (!st) return `<a class="card pad wcard" href="#/poids" style="margin-top:14px"><div><div class="eyebrow">Poids · objectif ${fmtKg(num(DB.settings.goalKg) || 77)} kg</div>
    <div class="disp" style="font-size:24px;margin-top:6px">Ajoute ta première pesée</div></div><span class="btn pri sm">Peser</span></a>`;
  return `<a class="card pad wcard" href="#/poids" style="margin-top:14px">
    <div style="flex:1;min-width:0"><div class="eyebrow">Poids · objectif ${fmtKg(st.goal)} kg</div>
      <div class="wrow"><b class="disp">${fmtKg(Math.round(st.cur * 10) / 10)}<small> kg</small></b>
      <span class="mut">${st.left > 0.05 ? "encore " + fmtKg(Math.round(st.left * 10) / 10) + " kg" : "objectif atteint ✓"}</span></div>
      <div class="pbar"><i style="width:${st.pct.toFixed(1)}%"></i></div></div></a>`;
}

function vProgramme(s) {
  if (!SES[s]) s = "A";
  const exs = progEx(s);
  return `
  <header class="top"><div><div class="eyebrow">Programme full body · 3 × / semaine</div><h1 class="disp" style="margin-top:6px">Programme</h1></div></header>
  <div class="seg" role="tablist">${Object.entries(SES).map(([k, v]) => `<button role="tab" aria-selected="${k === s}" class="${k === s ? "on" : ""}" data-go="#/programme/${k}">Séance ${k}<small>${k === todaySession() ? "prochaine" : lastOf(k) ? esc(fmtShort(lastOf(k).date)) : "–"}</small></button>`).join("")}</div>
  ${nextPlan(s)}
  <p class="mut" style="margin:16px 2px 4px;font-size:14px">${esc(SES[s].focus)}</p>
  ${exs.map((e, i) => {
    const pv = prevFor(e.id);
    const b = pv ? bestOf(e.id, pv.w) : null;
    return `<a class="card excard" href="#/exercice/${e.id}">
      <div class="ph"><img src="${img(e.id)}" alt="${esc(e.nom)} — position de départ" loading="${i < 2 ? "eager" : "lazy"}"><span class="num">${pad2(i + 1)}</span>
        <div class="ttl"><h3 class="disp">${esc(e.nom)}</h3><p>${esc(e.machine)}</p></div></div>
      <div class="meta"><div><div class="stat"><div><b>${e.series}</b><small>séries</small></div><div><b>${repTxt(e)}</b><small>${e.type === "time" ? "durée" : "reps"}</small></div><div><b>${restTxt(e.repos)}</b><small>repos</small></div></div>
        <div class="chips" style="margin-top:12px">${e.P.map(m => `<span class="chip p">${esc(MUS[m].nom.split(" (")[0])}</span>`).join("")}</div></div>
        ${miniBody(e)}
        ${b ? `<div class="prev"><span>Dernière fois · ${esc(fmtShort(pv.w.date))}</span><b>${e.type === "time" ? b.r + " s" : fmtKg(b.k) + " kg × " + b.r}</b></div>` : ""}
      </div></a>`;
  }).join("")}
  <div class="card excard" style="cursor:default">
    <div class="meta" style="grid-template-columns:1fr auto"><div><div class="eyebrow">Après la musculation</div><h3 class="disp" style="font-size:28px;margin-top:6px">${esc(CARDIO.nom)}</h3>
      <p class="mut" style="font-size:13px;margin:6px 0 0">${CARDIO.duree[0]}–${CARDIO.duree[1]} min · ${esc(CARDIO.conseil)}</p></div>${miniBody(CARDIO)}</div>
    <div class="lvl">${CARDIO.niveaux.map(n => `<div><b>${n.nom}</b><span>${n.incl}</span><span>${n.vit}</span></div>`).join("")}</div>
  </div>
  ${((DB.settings.extras || {})[s] || []).length ? `<div class="sec-title"><h2 class="disp">Ajoutés par toi</h2></div><div class="card" style="padding:4px 16px">${DB.settings.extras[s].map(d => `<div class="pr pr3"><a href="#/exercice/${d.id}" style="text-decoration:none">${esc(d.nom)}</a><span class="mut" style="font-size:12px">${d.series || 3} séries</span><button class="chip" data-act="rm-keep" data-s="${s}" data-id="${d.id}" aria-label="Retirer de la séance ${s}">✕</button></div>`).join("")}</div>` : ""}
  <div class="sec-title"><h2 class="disp">Modifier la séance ${s}</h2></div>
  <div class="card" style="padding:4px 16px">
    ${EX.filter(e => e.s === s).map(e => { const off = removedOf(s).includes(e.id);
      return `<div class="pr pr3 ${off ? "off" : ""}"><span>${esc(e.nom)}${off ? '<span class="badge">retiré</span>' : ""}</span><span class="mut" style="font-size:12px">${e.series} × ${repTxt(e)}</span>
        <button class="chip ${off ? "" : ""}" data-act="${off ? "prog-restore" : "prog-remove"}" data-s="${s}" data-id="${e.id}">${off ? "Remettre" : "Retirer"}</button></div>`; }).join("")}
  </div>
  <button class="btn sec block" style="margin-top:10px" data-act="prog-add" data-s="${s}">+ Ajouter un exercice à la séance ${s}</button>
  <p class="dim" style="font-size:12px;margin:8px 2px 0">Retirer un exercice ne supprime pas tes anciennes séries : elles restent dans l'historique et les records. Les changements sont synchronisés avec tes autres appareils.</p>
  <button class="btn pri block" style="margin-top:18px" data-act="start" data-s="${s}">${I.play}Commencer la séance ${s}</button>`;
}

/* V8.3 · Ta prochaine séance : avant d'aller à la salle, ce que le coach prévoit pour chaque exercice. */
function nextPlan(s) {
  const all = [...progEx(s), ...((DB.settings.extras || {})[s] || []).map(d => exOf(d.id)).filter(Boolean)];
  const rows = all.map(e => ({ e, ch: coach(e.id), pv: prevFor(e.id) })).filter(x => x.ch);
  if (!rows.length) return "";
  const up = rows.filter(x => x.ch.up), keep = rows.filter(x => !x.ch.up);
  const last = lastOf(s), ago = last ? dayNum(isoDay()) - dayNum(last.date) : null;
  const prevKg = x => { const ks = x.pv ? x.pv.sets.filter(y => y.done).map(y => num(y.kg) || 0) : []; return ks.length ? (x.e.assist ? Math.min(...ks) : Math.max(...ks)) : null; };
  const line = x => x.e.type === "time" ? `<li><span>${esc(x.e.nom)}</span><b>${esc(x.ch.txt.replace(/^Objectif : /, ""))}</b></li>`
    : `<li><span>${esc(x.e.nom)}</span><b>${fmtKg(x.ch.kg)} kg${prevKg(x) != null && x.ch.kg !== prevKg(x) ? `<small>${x.ch.kg > prevKg(x) ? "+" : "−"}${fmtKg(Math.abs(x.ch.kg - prevKg(x)))}</small>` : ""}</b></li>`;
  return `<section class="nextplan"><div class="eyebrow">${s === todaySession() ? "Ta prochaine séance" : `Séance ${s}`}${ago != null ? `, la dernière il y a ${ago} jour${ago > 1 ? "s" : ""}` : ""}</div>
    <h2>${up.length ? `Tu montes d'un cran sur ${up.length} exercice${up.length > 1 ? "s" : ""}` : "Pas de montée cette fois : une répétition de plus par série"}</h2>
    ${up.length ? `<ul>${up.map(line).join("")}</ul>` : ""}
    ${keep.length ? `<p>${up.length ? `Sur les ${keep.length} autre${keep.length > 1 ? "s" : ""}` : `Sur tes ${keep.length} exercices`}, mêmes charges et une répétition de plus par série.</p>` : ""}</section>`;
}
function vExercise(id) {
  const e = exOf(id) || (LIB && LIB.byId[id] ? libDef(LIB.byId[id]) : null);
  if (!e) { if (!LIB && /^lib-/.test(id)) { loadLib().then(() => render(true)).catch(() => {}); return `<div class="empty"><div class="disp">Chargement…</div></div>`; } return vNotFound(); }
  if (!EXI[id]) return vExtraExercise(id, e);
  const pv = prevFor(id), pr = prFor(id);
  const hist = sorted().filter(w => doneSets(w, id).length).slice(0, 12).reverse();
  return `
  <header class="top"><button class="back" data-act="back">${I.back}Retour</button><span class="chip">Séance ${e.s}</span></header>
  <div class="gal" id="gal">
    <figure><img src="${img(id, 0)}" alt="${esc(e.nom)} : position de départ"><figcaption>1 · DÉPART</figcaption></figure>
    <figure><img src="${img(id, 1)}" alt="${esc(e.nom)} : position d'arrivée"><figcaption>2 · ARRIVÉE</figcaption></figure>
  </div>
  <div class="dots" id="dots"><i class="on"></i><i></i></div>
  <div class="dh"><h1 class="disp">${esc(e.nom)}</h1><p>${esc(e.machine)}</p></div>
  <div class="kv"><div><b>${e.series}</b><small>séries</small></div><div><b>${repTxt(e)}</b><small>${e.type === "time" ? "secondes" : "répétitions"}</small></div><div><b>${restTxt(e.repos)}</b><small>repos</small></div></div>
  <div class="sec-title" style="margin-top:6px"><h2 class="disp">Muscles ciblés</h2></div>
  ${anatomyBlock(e.P, e.S)}
  <div class="sec-title"><h2 class="disp">Réglage</h2></div>
  <div class="note-box">${esc(e.reglage)}</div>
  <div class="sec-title"><h2 class="disp">Exécution</h2></div>
  <ol class="steps">${e.etapes.map(t => `<li><span>${esc(t)}</span></li>`).join("")}</ol>
  <div class="sec-title"><h2 class="disp">À éviter</h2></div>
  <ul class="errs">${e.erreurs.map(t => `<li><span>${esc(t)}</span></li>`).join("")}</ul>
  <a class="btn sec block" style="margin-top:20px" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=${encodeURIComponent(e.video)}">${I.video}Vidéos de démonstration</a>
  <div class="sec-title"><h2 class="disp">Mes performances</h2></div>
  ${pv ? `<div class="tiles" style="grid-template-columns:1fr 1fr">
      <div class="tile"><b>${pr ? (e.type === "time" ? pr.r + " s" : fmtKg(pr.k) + " kg") : "–"}</b><small>record${e.type === "time" ? "" : " · " + (pr ? pr.r + " reps" : "")}${e.assist ? " (moins = mieux)" : ""} · ${pr ? esc(fmtShort(pr.date)) : ""}</small></div>
      <div class="tile"><b>${hist.length}</b><small>séances avec cet exercice</small></div></div>
    ${(() => { const ch = coach(id); return ch ? `<div style="margin-top:10px">${coachHTML(ch)}</div>` : ""; })()}
    <div class="card pad" style="margin-top:10px"><div class="eyebrow" style="margin-bottom:10px">Dernière fois · ${esc(fmtDay(pv.w.date))}</div>
      ${pv.sets.filter(x => x.done).map((x, i) => `<div class="pr"><span>Série ${i + 1}</span><b>${setTxt(e, x)}</b></div>`).join("")}</div>
    ${hist.length > 1 ? `<div class="card pad" style="margin-top:10px">${lineChart(hist.map(w => ({ x: w.date, y: e.type === "time" ? bestOf(id, w).r : bestOf(id, w).k })), e.type === "time" ? "s" : "kg")}</div>` : ""}`
    : `<div class="card empty" style="padding:26px">Pas encore de données. Elles apparaîtront ici après ta première séance.</div>`}`;
}

function perfBlock(id, e) {
  const pv = prevFor(id), pr = prFor(id);
  const hist = sorted().filter(w => doneSets(w, id).length).slice(0, 12).reverse();
  if (!pv) return `<div class="card empty" style="padding:26px">Pas encore de données. Elles apparaîtront ici après ta première séance avec cet exercice.</div>`;
  const ch = coach(id);
  return `<div class="tiles" style="grid-template-columns:1fr 1fr">
      <div class="tile"><b>${pr ? (e.type === "time" ? pr.r + " s" : fmtKg(pr.k) + " kg") : "–"}</b><small>record${e.type === "time" ? "" : " · " + (pr ? pr.r + " reps" : "")} · ${pr ? esc(fmtShort(pr.date)) : ""}</small></div>
      <div class="tile"><b>${hist.length}</b><small>séances avec cet exercice</small></div></div>
    ${ch ? `<div style="margin-top:10px">${coachHTML(ch)}</div>` : ""}
    <div class="card pad" style="margin-top:10px"><div class="eyebrow" style="margin-bottom:10px">Dernière fois · ${esc(fmtDay(pv.w.date))}</div>
      ${pv.sets.filter(x => x.done).map((x, i) => `<div class="pr"><span>Série ${i + 1}</span><b>${setTxt(e, x)}</b></div>`).join("")}</div>
    ${hist.length > 1 ? `<div class="card pad" style="margin-top:10px">${lineChart(hist.map(w => ({ x: w.date, y: e.type === "time" ? bestOf(id, w).r : bestOf(id, w).k })), e.type === "time" ? "s" : "kg")}</div>` : ""}`;
}
function vExtraExercise(id, e) {
  const L = LIB && LIB.byId[id];
  if (e.lib && !LIB) loadLib().then(() => { if (route().name === "ex") render(true); }).catch(() => {});
  const ins = L ? L.ins : [];
  return `
  <header class="top"><button class="back" data-act="back">${I.back}Retour</button><span class="chip">${e.lib ? "Bibliothèque" : "Mon exercice"}</span></header>
  ${e.lib ? `<div class="gal" id="gal">
    <figure><img src="${e.img0}" alt="${esc(e.nom)} : position de départ" class="bw"><figcaption>1 · DÉPART</figcaption></figure>
    ${e.img1 ? `<figure><img src="${e.img1}" alt="${esc(e.nom)} : position d'arrivée" class="bw"><figcaption>2 · ARRIVÉE</figcaption></figure>` : ""}
  </div>${e.img1 ? `<div class="dots" id="dots"><i class="on"></i><i></i></div>` : ""}` : ""}
  <div class="dh"><h1 class="disp">${esc(e.nom)}</h1><p>${esc([e.machine, e.en].filter(Boolean).join(" · "))}</p></div>
  <div class="sec-title" style="margin-top:6px"><h2 class="disp">Muscles ciblés</h2></div>
  ${e.P.length ? anatomyBlock(e.P, e.S || []) : `<div class="card empty" style="padding:20px">Muscles non renseignés.</div>`}
  ${ins.length ? `<div class="sec-title"><h2 class="disp">Exécution</h2><span class="mut" style="font-size:12px">texte d'origine en anglais</span></div>
  <ol class="steps">${ins.map(t => `<li><span lang="en">${esc(t)}</span></li>`).join("")}</ol>` : ""}
  <a class="btn sec block" style="margin-top:20px" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=${encodeURIComponent((e.en || e.nom) + " exercise form")}">${I.video}Vidéos de démonstration</a>
  <div class="sec-title"><h2 class="disp">Mes performances</h2></div>
  ${perfBlock(id, e)}`;
}

/* ───────────── Bibliothèque d'exercices ───────────── */
let LIB = null, libP = null;
function loadLib() {
  if (LIB) return Promise.resolve(LIB);
  if (!libP) libP = fetch("library.json?v=" + APP_VERSION).then(r => { if (!r.ok) throw new Error("lib"); return r.json(); }).then(d => { d.byId = Object.fromEntries(d.exercises.map(e => [e.id, e])); LIB = d; return d; }).catch(e => { libP = null; throw e; });
  return libP;
}
function libDef(e) {
  const d = { id: e.id, nom: e.fr, en: e.en, machine: e.eq, series: 3, reps: e.t === "time" ? [20, 45] : [8, 12], repos: 90, P: e.P, S: e.S,
    img0: LIB.imgBase + e.f + "/0.jpg", img1: e.n > 1 ? LIB.imgBase + e.f + "/1.jpg" : null, thumb: "img/lib/" + e.id + ".jpg", lib: true };
  if (e.t === "time") d.type = "time";
  return d;
}
const normQ = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const PICK_MUSC = [["", "Tous"], ["pec", "Pectoraux"], ["dos", "Dos"], ["epa", "Épaules"], ["bic", "Biceps"], ["tri", "Triceps"], ["jam", "Jambes"], ["mol", "Mollets"], ["abs", "Abdos"], ["card", "Cardio"]];
const PICK_KEYS = { pec: ["pecs", "pecs-haut"], dos: ["dorsaux", "grand-rond", "trapezes", "lombaires"], epa: ["epaules", "delt-ant", "delt-lat", "delt-post"], bic: ["biceps", "avant-bras"], tri: ["triceps"], jam: ["quadriceps", "ischios", "fessiers", "adducteurs", "abducteurs"], mol: ["mollets"], abs: ["abdos", "obliques"] };
const PICK_EQ = [["", "Tout matériel"], ["barre", "Barre"], ["haltères", "Haltères"], ["machine", "Machine"], ["poulie", "Poulie"], ["poids du corps", "Poids du corps"], ["kettlebell", "Kettlebell"], ["barre EZ", "Barre EZ"], ["élastique", "Élastique"]];
const pick = { q: "", m: "", eq: "" };
function pickCtx() {
  if (pick.prog) { const s = pick.prog; const entries = {}; for (const e of progEx(s)) entries[e.id] = 1; for (const d of ((DB.settings.extras || {})[s] || [])) entries[d.id] = 1; return { session: s, entries, prog: true }; }
  return editorTarget();
}
function pickerList() {
  const w = pickCtx(); if (!w || !LIB) return `<p class="mut">Chargement de la bibliothèque…</p>`;
  const words = normQ(pick.q).split(/\s+/).filter(Boolean);
  const inW = id => !!w.entries[id];
  const prog = EX.filter(e => e.s !== w.session || removedOf(w.session).includes(e.id)).map(e => ({ id: e.id, fr: e.nom, en: "Mon programme · séance " + e.s, eq: e.machine, P: e.P, q: normQ(e.nom + " " + e.machine), prog: true, cat: "Musculation" }));
  let list = prog.concat(LIB.exercises);
  if (pick.m === "card") list = list.filter(e => e.cat === "Cardio");
  else if (pick.m) list = list.filter(e => e.P.some(k => PICK_KEYS[pick.m].includes(k)));
  if (pick.eq) list = list.filter(e => e.prog ? normQ(e.eq).includes(normQ(pick.eq)) : e.eq === pick.eq);
  if (words.length) list = list.filter(e => words.every(t => e.q.includes(t)));
  const full = normQ(pick.q).trim();
  const score = e => { const f = normQ(e.fr); return (e.prog ? -3 : 0) + (e.m ? -2 : 0) + (full && f.startsWith(full) ? -4 : full && f.includes(full) ? -2 : 0) + (words.length && f.startsWith(words[0]) ? -1 : 0); };
  list = list.slice().sort((a, b) => score(a) - score(b));
  const total = list.length; list = list.slice(0, 80);
  if (!total) return `<div class="empty" style="padding:24px">Aucun exercice trouvé.<br>Essaie un autre mot (en français ou en anglais), ou crée le tien ci-dessous.</div>`;
  return list.map(e => `<button type="button" class="li pk" data-act="pick-ex" data-id="${e.id}" ${inW(e.id) ? "disabled" : ""}>
      ${e.prog ? `<img class="thumb" src="img/ex/${e.id}-0.jpg" alt="" loading="lazy">` : `<img class="thumb" src="img/lib/${e.id}.jpg" alt="" loading="lazy">`}
      <span class="t"><b>${esc(e.fr)}</b><small>${esc(e.prog ? e.en : e.en + " · " + e.eq)}</small></span>${inW(e.id) ? '<span class="badge">ajouté</span>' : ""}</button>`).join("")
    + (total > 80 ? `<p class="mut" style="font-size:13px;text-align:center;margin:12px 0">${total - 80} autres résultats : précise ta recherche.</p>` : "");
}
function openPicker() {
  sheet(`<div class="picker">
    <div class="pk-head"><h2 class="disp">Ajouter un exercice</h2>
      <input id="pk-q" type="search" placeholder="Rechercher : curl barre, squat, rowing…" autocomplete="off" value="${esc(pick.q)}" aria-label="Rechercher un exercice">
      <div class="chips pk-chips" data-pk="m">${PICK_MUSC.map(([k, l]) => `<button type="button" class="chip ${pick.m === k ? "on" : ""}" data-pkm="${k}">${l}</button>`).join("")}</div>
      <div class="chips pk-chips" data-pk="eq">${PICK_EQ.map(([k, l]) => `<button type="button" class="chip ${pick.eq === k ? "on" : ""}" data-pkeq="${esc(k)}">${l}</button>`).join("")}</div>
    </div>
    <div id="pk-list" class="pk-list">${pickerList()}</div>
    <div class="pk-foot"><button type="button" class="btn sec block" data-act="custom-ex">+ Créer mon propre exercice</button>
      <p class="dim" style="font-size:11px;margin:8px 0 0;text-align:center">${LIB ? LIB.exercises.length + " exercices · photos free-exercise-db (domaine public)" : ""}</p></div></div>`);
  const q = $("#pk-q"); let t;
  q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { pick.q = q.value; $("#pk-list").innerHTML = pickerList(); $("#pk-list").scrollTop = 0; }, 120); });
  $(".picker").addEventListener("click", ev => {
    const m = ev.target.closest("[data-pkm]"), eq = ev.target.closest("[data-pkeq]");
    if (m) { pick.m = m.dataset.pkm; $$("[data-pkm]").forEach(b => b.classList.toggle("on", b === m)); }
    else if (eq) { pick.eq = eq.dataset.pkeq; $$("[data-pkeq]").forEach(b => b.classList.toggle("on", b === eq)); }
    else return;
    $("#pk-list").innerHTML = pickerList();
  });
  if (!LIB) loadLib().then(() => { const l = $("#pk-list"); if (l) l.innerHTML = pickerList(); }).catch(() => { const l = $("#pk-list"); if (l) l.innerHTML = `<p class="mut">Bibliothèque indisponible hors connexion (ouvre-la une fois avec du réseau). Tu peux créer ton propre exercice.</p>`; });
}
function confirmPick(def) {
  const w = pickCtx(); if (!w) return;
  if (w.prog) {
    sheet(`<h2 class="disp">${esc(def.nom)}</h2><p>${esc([def.machine, def.en].filter(Boolean).join(" · "))}</p>
      ${def.lib ? `<img src="${def.thumb}" alt="" style="width:100%;border-radius:14px;margin-bottom:12px">` : ""}
      <div class="field"><label for="pk-n">Séries</label><input id="pk-n" inputmode="numeric" value="${def.series || 3}"></div>
      <div class="btns"><button class="btn pri" data-act="pick-ok">Ajouter à la ${esc(sesOf(w.session).nom.toLowerCase())}</button><button class="btn ghost" data-act="pick-back">Retour à la liste</button></div>`);
    pick.def = def; return;
  }
  sheet(`<h2 class="disp">${esc(def.nom)}</h2><p>${esc([def.machine, def.en].filter(Boolean).join(" · "))}</p>
    ${def.lib ? `<img src="${def.thumb}" alt="" style="width:100%;border-radius:14px;margin-bottom:12px">` : ""}
    <div class="row2"><div class="field"><label for="pk-n">Séries</label><input id="pk-n" inputmode="numeric" value="3"></div>
      <div class="field"><label>Type</label><input value="${def.type === "time" ? "Durée (secondes)" : "Répétitions"}" disabled></div></div>
    ${route().name === "wk" && w.session !== "L" ? `<label class="set-item" style="padding:12px 0;border:0;cursor:pointer"><input type="checkbox" id="pk-keep" style="width:22px;height:22px"><div><b>L'ajouter aussi aux prochaines séances ${w.session}</b><small>Il sera proposé automatiquement. Tu peux le retirer depuis l'onglet Programme.</small></div></label>` : ""}
    <div class="btns"><button class="btn pri" data-act="pick-ok">Ajouter à la séance</button><button class="btn ghost" data-act="pick-back">Retour à la liste</button></div>`);
  pick.def = def;
}
function addToProgram(s, def, n) {
  if (EXI[def.id] && EXI[def.id].s === s) { DB.settings.removed = DB.settings.removed || {}; DB.settings.removed[s] = removedOf(s).filter(x => x !== def.id); }
  else { const slim = { ...def, series: n }; delete slim.ins; DB.settings.extras = DB.settings.extras || {}; const L = DB.settings.extras[s] = DB.settings.extras[s] || [];
    if (!L.some(x => x.id === def.id)) L.push(slim); DEFS[def.id] = DEFS[def.id] || slim; }
  DB.settings.profileUpdatedAt = new Date().toISOString(); DB.settings.profileDirty = true; saveNow(); scheduleSync();
  pick.prog = null; closeSheet(); render(true); toast(`${def.nom} ajouté à la séance ${s} ✓`);
}
function addExtra(def, n, keep) {
  if (pick.prog) return addToProgram(pick.prog, def, n);
  const w = editorTarget(); if (!w) return;
  const slim = { ...def }; delete slim.ins;
  w.defs = w.defs || {}; w.defs[def.id] = slim; DEFS[def.id] = slim;
  if (!w.entries[def.id]) w.entries[def.id] = { sets: Array.from({ length: Math.max(1, Math.min(10, n || 3)) }, () => ({ kg: "", reps: "", done: false })), note: "", extra: true };
  if (keep) { DB.settings.extras = DB.settings.extras || {}; const L = DB.settings.extras[w.session] = DB.settings.extras[w.session] || []; if (!L.some(x => x.id === def.id)) L.push(slim); DB.settings.profileUpdatedAt = new Date().toISOString(); DB.settings.profileDirty = true; }
  touch(w); saveNow(); closeSheet(); render(true);
  setTimeout(() => { const el = $("#wx-" + def.id); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); }, 60);
  toast("Exercice ajouté ✓");
}
function customForm() {
  const groups = [["pecs", "Pectoraux"], ["dorsaux", "Dos (grand dorsal)"], ["trapezes", "Trapèzes"], ["epaules", "Épaules"], ["biceps", "Biceps"], ["triceps", "Triceps"], ["avant-bras", "Avant-bras"], ["abdos", "Abdos"], ["quadriceps", "Quadriceps"], ["ischios", "Ischio-jambiers"], ["fessiers", "Fessiers"], ["adducteurs", "Adducteurs"], ["mollets", "Mollets"], ["lombaires", "Lombaires"]];
  sheet(`<h2 class="disp">Mon exercice</h2><p>Pour un mouvement introuvable dans la bibliothèque.</p>
    <div class="field"><label for="cx-name">Nom</label><input id="cx-name" placeholder="Ex. : Curl barre debout (barre 20 kg)" autocomplete="off"></div>
    <div class="row2"><div class="field"><label for="cx-m">Muscle principal</label><select id="cx-m">${groups.map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></div>
      <div class="field"><label for="cx-eq">Matériel</label><select id="cx-eq">${PICK_EQ.slice(1).map(([k, l]) => `<option value="${esc(k)}">${l}</option>`).join("")}<option value="autre">Autre</option></select></div></div>
    <div class="row2"><div class="field"><label for="cx-t">Mesure</label><select id="cx-t"><option value="reps">Charge + répétitions</option><option value="time">Durée (secondes)</option></select></div>
      <div class="field"><label for="cx-n">Séries</label><input id="cx-n" inputmode="numeric" value="3"></div></div>
    <div class="btns"><button class="btn pri" data-act="custom-ok">Créer et ajouter</button><button class="btn ghost" data-act="pick-back">Retour à la liste</button></div>`);
}

/* ───────────── Séance (saisie) ───────────── */
function newWorkout(s) {
  const entries = {};
  for (const e of progEx(s)) {
    const pv = prevFor(e.id);
    const n = Math.max(e.series, pv ? pv.sets.filter(x => x.done).length : 0);
    entries[e.id] = { sets: Array.from({ length: n }, () => ({ kg: "", reps: "", done: false })), note: "" };
  }
  const defs = {};
  for (const d of ((DB.settings.extras || {})[s] || [])) { const pv = prevFor(d.id); const n = Math.max(d.series || 3, pv ? pv.sets.filter(x => x.done).length : 0);
    entries[d.id] = { sets: Array.from({ length: n }, () => ({ kg: "", reps: "", done: false })), note: "", extra: true }; defs[d.id] = d; }
  const now = new Date().toISOString();
  return { id: uid(), session: s, date: isoDay(), startedAt: now, updatedAt: now, status: "draft", rev: 0, entries, defs, cardio: { min: "", incl: "", vit: "", done: false }, note: "" };
}
function startSession(s) {
  const d = DB.draft;
  if (d && (d.session !== s || d.date !== isoDay())) {
    if (!wSets(d)) { DB.draft = null; saveNow(); } // séance ouverte sans aucune série validée : on la remplace
    else return sheet(`<h2 class="disp">Séance en cours</h2><p>La ${esc(sesOf(d.session).nom)} du ${esc(fmtDay(d.date, { weekday: "long", day: "numeric", month: "long" }))} est encore ouverte (${wSets(d)} série${wSets(d) > 1 ? "s" : ""} validée${wSets(d) > 1 ? "s" : ""}). Que veux-tu faire ?</p>
      <div class="btns"><button class="btn pri" data-act="save-draft-start" data-s="${s}">L'enregistrer et démarrer la ${esc(sesOf(s).nom.toLowerCase())}</button>
      <a class="btn sec" href="#/seance" data-close>Reprendre la ${esc(sesOf(d.session).nom)}</a>
      <button class="btn ghost" data-act="discard-start" data-s="${s}">L'abandonner et démarrer la ${esc(sesOf(s).nom.toLowerCase())}</button>
      <button class="btn ghost" data-close>Annuler</button></div>`);
  }
  if (!DB.draft) { DB.draft = newWorkout(s); saveNow(); }
  setLive(); location.hash = "#/seance";
}

function setRowHTML(e, w, i, prev) {
  const s = w.entries[e.id].sets[i];
  const p = prev && prev.sets.filter(x => x.done)[i];
  const pvTxt = p ? (e.type === "time" ? `${num(p.reps)} s` : `${fmtKg(num(p.kg) || 0)}×${num(p.reps)}`) : "–";
  const phK = p ? fmtKg(num(p.kg) || 0) : (e.type === "time" ? "0" : "kg");
  const phR = p ? String(num(p.reps)) : String(e.reps[0]);
  return `<div class="srow ${s.done ? "done" : ""}" data-ex="${e.id}" data-i="${i}">
    <span class="n">${i + 1}</span>
    <button type="button" class="pv" data-act="copyprev" ${p ? "" : "disabled"} aria-label="Reprendre la valeur précédente">${pvTxt}</button>
    <input inputmode="decimal" enterkeyhint="next" autocomplete="off" data-f="kg" value="${esc(s.kg)}" placeholder="${esc(phK)}" aria-label="Série ${i + 1} : charge en kg">
    <input inputmode="numeric" enterkeyhint="done" autocomplete="off" data-f="reps" value="${esc(s.reps)}" placeholder="${esc(phR)}" aria-label="Série ${i + 1} : ${e.type === "time" ? "secondes" : "répétitions"}">
    <button type="button" class="ck" data-act="ck" aria-pressed="${s.done}" aria-label="Valider la série ${i + 1}">${I.check}</button></div>`;
}
const coachHTML = ch => `<div class="coach ${ch.up ? "up" : ""}"><span class="ci">${ch.up ? "↑" : "→"}</span><span>${esc(ch.txt)}${ch.stall ? `<small>3 séances sans progrès : garde la charge, soigne la technique, le sommeil et les protéines.</small>` : ""}</span></div>`;
function exBlockHTML(e, w, mode, first) {
  const ent = w.entries[e.id]; const prev = prevFor(e.id, w.id, w.date);
  const pb = prev ? prev.sets.filter(x => x.done) : [];
  const ch = mode === "edit" ? null : formeAdj(coach(e.id, w.date, w.id), e);
  const gk = mode === "edit" ? null : (ch && ch.kg != null ? ch.kg : pb.length ? Math.max(...pb.map(x => num(x.kg) || 0)) : null);
  const kind = gearKind(e), stp = kind === "db" ? 2 : kind === "plates" ? 5 : 2.5;
  const gearHTML = gk > 0 && kind ? `<div class="gearline">${plateRig(e, gk, false)}<span><b>${fmtKg(gk)} kg</b><br>${esc(gearLabel(e, gk))}</span></div>` : "";
  const warmHTML = first && gk >= 20 && kind ? `<div class="warm"><b>Échauffement conseillé</b> avant la première série : 8 répétitions à ${fmtKg(roundTo(gk * .5, stp))} kg, puis 5 à ${fmtKg(roundTo(gk * .7, stp))} kg.</div>` : "";
  return `<section class="card wex" id="wx-${e.id}">
    <div class="hd">${thumbHTML(e.id, "hdimg")}<div class="t"><h3 class="disp">${esc(e.nom)}</h3><small>Objectif ${e.series} × ${repTxt(e)} · repos ${restTxt(e.repos)}</small></div>
      <a class="iconbtn" href="#/exercice/${e.id}" aria-label="Fiche de l'exercice">${I.info}</a></div>
    ${!EXI[e.id] || e.s !== w.session ? `<div class="last"><span class="badge" style="margin:0 6px 0 0">ajouté</span>${esc(e.machine || "")}${e.en ? " · " + esc(e.en) : ""}</div>` : ""}
    ${prev ? `<div class="last">Dernière fois (${esc(fmtShort(prev.w.date))}) : <b>${pb.map(x => e.type === "time" ? num(x.reps) + " s" : fmtKg(num(x.kg) || 0) + "×" + num(x.reps)).join(" · ")}</b></div>` : `<div class="last">Première fois : ${e.type === "time" ? `vise ${e.reps[0]} secondes en gardant le corps bien aligné.` : e.assist ? "commence avec beaucoup d'aide, puis réduis-la au fil des semaines." : `choisis une charge qui te permet de faire ${e.reps[0]} reps proprement.`}</div>`}
    ${ch ? coachHTML(ch) : ""}
    ${gearHTML}${warmHTML}
    ${e.assist ? `<div class="last">Ici le poids est une <b>aide</b> : moins de kg = plus difficile.</div>` : ""}
    <div class="sets">
      <div class="sr-h"><span>#</span><span>Précédent</span><span>${e.assist ? "Aide kg" : e.type === "time" ? "Lest kg" : "kg"}</span><span>${e.type === "time" ? "sec" : "reps"}</span><span></span></div>
      ${ent.sets.map((_, i) => setRowHTML(e, w, i, prev)).join("")}
    </div>
    <div class="errmsg" data-err="${e.id}" hidden></div>
    <div class="tools"><button type="button" data-act="addset">+ Série</button>${ent.sets.length > 1 ? `<button type="button" data-act="rmset">− Retirer la dernière</button>` : ""}
      <button type="button" data-act="note">${ent.note ? "Modifier la note" : "Ajouter une note"}</button>
      ${!EXI[e.id] || e.s !== w.session ? `<button type="button" data-act="rm-ex">Retirer l'exercice</button>` : ""}</div>
    <div class="nt" ${ent.note ? "" : "hidden"}><textarea data-f="note" placeholder="Ex. : siège cran 4, douleur épaule gauche…" aria-label="Note personnelle">${esc(ent.note)}</textarea></div>
  </section>`;
}
function cardioHTML(w) {
  const c = w.cardio || {};
  return `<section class="card wex" id="wx-cardio">
    <div class="hd"><div class="t"><div class="eyebrow">Cardio · ${CARDIO.duree[0]}–${CARDIO.duree[1]} min</div><h3 class="disp">${esc(CARDIO.nom)}</h3></div>
      <button type="button" class="iconbtn" data-act="cardiock" aria-pressed="${!!c.done}" aria-label="Valider le cardio" style="${c.done ? "background:var(--txt);color:var(--inv)" : ""}">${I.check}</button></div>
    <div class="lvl">${CARDIO.niveaux.map(n => `<div><b>${n.nom}</b><span>${n.incl}</span><span>${n.vit}</span></div>`).join("")}</div>
    <div class="cardio-g">
      <div class="field"><label for="c-min">Minutes</label><input id="c-min" inputmode="numeric" data-c="min" value="${esc(c.min)}" placeholder="20"></div>
      <div class="field"><label for="c-incl">Pente %</label><input id="c-incl" inputmode="decimal" data-c="incl" value="${esc(c.incl)}" placeholder="8"></div>
      <div class="field"><label for="c-vit">km/h</label><input id="c-vit" inputmode="decimal" data-c="vit" value="${esc(c.vit)}" placeholder="5"></div>
    </div></section>`;
}
function editorTarget() { return route().name === "edit" ? DB.editBuf : DB.draft; }

function vWorkout() {
  const w = DB.draft;
  if (!w) {
    const t = todaySession();
    return `<header class="top"><div><div class="eyebrow">Démarrer</div><h1 class="disp" style="margin-top:6px">Quelle séance ?</h1></div></header>
      ${Object.entries(SES).map(([k, v]) => `<button class="card hcard" style="width:100%;text-align:left;${k === t ? "box-shadow:inset 0 0 0 2px var(--txt)" : ""}" data-act="start" data-s="${k}">
        <span class="L disp">${k}</span><span><b>${esc(v.nom)}</b><small>${esc(v.focus)}${lastOf(k) ? ` · dernière : ${esc(fmtShort(lastOf(k).date))}` : ""}</small></span><span class="v">${k === t ? '<span class="badge" style="color:var(--txt);border-color:var(--txt)">Prochaine</span>' : ""}</span></button>`).join("")}
      <button class="card hcard" style="width:100%;text-align:left" data-act="start" data-s="L"><span class="L disp">+</span><span><b>Séance libre</b><small>Tu choisis tes exercices dans la bibliothèque · compte comme une séance de la semaine</small></span><span class="v"></span></button>
      <p class="mut" style="font-size:13px;margin-top:16px">Tes séries sont enregistrées automatiquement à chaque saisie. Tu peux fermer l'application et reprendre plus tard.</p>`;
  }
  return editorHTML(w, "draft");
}
function editorHTML(w, mode) {
  const exs = EX.filter(e => e.s === w.session && (w.entries[e.id] || !removedOf(w.session).includes(e.id)));
  for (const e of exs) if (!w.entries[e.id]) w.entries[e.id] = { sets: Array.from({ length: e.series }, () => ({ kg: "", reps: "", done: false })), note: "" };
  const done = wSets(w), tot = wTotalSets(w);
  const isEdit = mode === "edit";
  return `<div class="wk-head"><div class="r">
      ${isEdit ? `<button class="back" data-act="edit-cancel">${I.back}Annuler</button>` : `<div><div class="eyebrow">${esc(fmtDay(w.date, { weekday: "long" }))} · ${esc(fmtShort(w.date))}</div><h1 class="disp">${esc(sesOf(w.session).nom)}</h1></div>`}
      ${isEdit ? `<div class="disp" style="font-size:22px">Modifier</div>` : `<div class="clock" id="clock"></div>`}
    </div><div class="prog"><i id="progbar" style="width:${tot ? (done / tot) * 100 : 0}%"></i></div></div>
    ${!isEdit && isStale(w) ? `<div class="stale-in"><span>Dernière série à ${esc(hhmm(lastAct(w)))}. Tu as fini ?</span><button class="btn pri sm" data-act="draft-close">Enregistrer à ${esc(hhmm(endOf(w)))}</button></div>` : ""}
    ${isEdit ? `<div class="field" style="margin-top:16px"><label for="w-date">Date de la séance</label><input type="date" id="w-date" data-w="date" value="${esc(w.date)}" max="${isoDay()}"></div>` : ""}
    ${exs.map((e, i) => exBlockHTML(e, w, mode, i === 0)).join("")}
    ${Object.keys(w.entries).filter(id => !exs.some(e => e.id === id) && exOf(id)).map(id => exBlockHTML(exOf(id), w, mode)).join("")}
    ${w.session === "L" && !Object.keys(w.entries).length ? `<div class="card empty" style="padding:22px;margin-top:16px"><div class="disp" style="font-size:22px">Séance libre</div>Ajoute les exercices que tu fais aujourd'hui : bibliothèque de 750 exercices, ceux de ton programme, ou les tiens.</div>` : ""}
    <button type="button" class="btn ${w.session === "L" && !Object.keys(w.entries).length ? "pri" : "sec"} block addex" data-act="add-ex">+ Ajouter un exercice</button>
    ${cardioHTML(w)}
    <div class="field" style="margin-top:16px"><label for="w-note">Note de séance</label><textarea id="w-note" data-w="note" placeholder="Forme du jour, sommeil, sensations…">${esc(w.note || "")}</textarea></div>
    ${isEdit
      ? `<button class="btn pri block" data-act="edit-save" style="margin-top:10px">Enregistrer les modifications</button>`
      : `<button class="btn pri block" data-act="finish" style="margin-top:10px">${I.check}Terminer la séance</button>
         <button class="btn ghost block" data-act="discard" style="margin-top:10px">Abandonner la séance</button>`}`;
}

/* validation */
function validSet(e, s) {
  const k = num(s.kg), r = num(s.reps);
  if (s.kg !== "" && (Number.isNaN(k) || k < 0 || k > 500)) return "Charge invalide (0 à 500 kg).";
  if (s.reps === "" || r == null) return e.type === "time" ? "Indique la durée en secondes." : "Indique le nombre de répétitions.";
  if (Number.isNaN(r) || !Number.isInteger(r) || r < 1 || r > (e.type === "time" ? 900 : 200)) return e.type === "time" ? "Durée invalide (1 à 900 s)." : "Répétitions invalides (nombre entier de 1 à 200).";
  return null;
}
function rowRefresh(row, e, s) {
  row.classList.toggle("done", !!s.done);
  $(".ck", row).setAttribute("aria-pressed", !!s.done);
  $('[data-f="kg"]', row).value = s.kg; $('[data-f="reps"]', row).value = s.reps;
}
function progRefresh(w) { const b = $("#progbar"); if (b) { const t = wTotalSets(w); b.style.width = (t ? wSets(w) / t * 100 : 0) + "%"; } }
function showErr(exId, msg) { const el = $(`[data-err="${exId}"]`); if (!el) return; el.hidden = !msg; el.textContent = msg ? "⚠ " + msg : ""; }
function touch(w) { w.updatedAt = new Date().toISOString(); save(); }
/* V8.3 · Fin de séance automatique : chaque série validée garde son heure (s.at).
   Une séance oubliée ouverte est close à l'heure de sa dernière série, pas au moment où on rouvre l'appli. */
const STALE_MIN = 40;
function lastAct(w) {
  let t = 0;
  for (const id in w.entries || {}) for (const s of w.entries[id].sets || []) if (s.done && s.at) t = Math.max(t, Date.parse(s.at) || 0);
  if (w.cardio && w.cardio.done && w.cardio.at) t = Math.max(t, Date.parse(w.cardio.at) || 0);
  return t || Date.parse(w.updatedAt || w.startedAt) || Date.now();
}
const isStale = w => !!w && wSets(w) > 0 && Date.now() - lastAct(w) > STALE_MIN * 60000;
/* Heure de fin retenue : maintenant, ou la dernière série + 3 min (rangement, étirements) si la séance est restée ouverte. */
const endOf = w => isStale(w) ? Math.max(Date.parse(w.startedAt) || 0, lastAct(w) + 3 * 60000) : Date.now();
const hhmm = t => { const d = new Date(t); return `${d.getHours()} h ${pad2(d.getMinutes())}`; };
/* Durée affichable : les vieilles séances fermées le lendemain (40 h…) ne sont pas montrées. */
const durOf = w => w && w.durationMin > 0 && w.durationMin <= 300 ? w.durationMin : null;
function closeWorkout(w, end) {
  w.status = "done"; w.finishedAt = new Date(end).toISOString(); w.rev = (w.rev || 0) + 1;
  const mins = Math.round((end - new Date(w.startedAt)) / 60000); w.durationMin = mins > 0 && mins <= 300 ? mins : null; markDirty(w);
  if (!DB.workouts.some(x => x.id === w.id)) DB.workouts.push(w);
}

function toggleSet(row) {
  const w = editorTarget(); if (!w) return;
  const e = exOf(row.dataset.ex), i = +row.dataset.i, s = w.entries[e.id].sets[i];
  if (s.done) { s.done = false; delete s.at; rowRefresh(row, e, s); showErr(e.id, ""); touch(w); progRefresh(w); return; }
  const kIn = $('[data-f="kg"]', row), rIn = $('[data-f="reps"]', row);
  // valeurs vides → on reprend les valeurs proposées (placeholder) si elles viennent de la séance précédente
  const prev = prevFor(e.id, w.id, w.date); const p = prev && prev.sets.filter(x => x.done)[i];
  if (s.kg === "" && p) s.kg = String(num(p.kg) || 0);
  if (s.reps === "" && p) s.reps = String(num(p.reps));
  if (s.kg === "" && e.type !== "time" && !e.assist && !p) { kIn.classList.add("bad"); kIn.focus(); showErr(e.id, "Indique la charge utilisée (0 si poids du corps)."); return; }
  s.kg = String(s.kg).replace(",", ".");
  const err = validSet(e, s);
  if (err) { (s.reps === "" || Number.isNaN(num(s.reps)) ? rIn : kIn).classList.add("bad"); showErr(e.id, err); rowRefresh(row, e, { ...s, done: false }); return; }
  kIn.classList.remove("bad"); rIn.classList.remove("bad"); showErr(e.id, "");
  s.done = true; if (route().name === "wk") s.at = new Date().toISOString(); rowRefresh(row, e, s); touch(w); progRefresh(w);
  if (!calm()) { row.classList.remove("pop"); void row.offsetWidth; row.classList.add("pop"); }
  buzz(15);
  if (route().name === "wk" && DB.settings.autoRest) startRest(e.repos, e.nom);
}

function finishSheet() {
  const w = DB.draft; if (!w) return;
  let filledNotDone = 0, done = wSets(w);
  for (const id in w.entries) for (const s of w.entries[id].sets) if (!s.done && (s.kg !== "" || s.reps !== "")) filledNotDone++;
  const end = endOf(w), stale = isStale(w), mins = Math.max(1, Math.round((end - new Date(w.startedAt)) / 60000));
  sheet(`<h2 class="disp">Terminer la séance</h2>
    <p>${done} série${done > 1 ? "s" : ""} validée${done > 1 ? "s" : ""} · ${fmtVol(wVol(w))} soulevés${mins <= 300 ? ` · ${mins} min` : ""}</p>
    ${stale ? `<div class="note-box">Ta dernière série date de ${esc(hhmm(lastAct(w)))}. La séance est enregistrée comme finie à ${esc(hhmm(end))}, pas maintenant.</div>` : ""}
    ${done === 0 ? `<div class="note-box">Aucune série validée. Appuie sur ✓ à droite de chaque série réalisée, sinon la séance sera vide.</div>` : ""}
    ${filledNotDone ? `<div class="note-box" style="margin-top:10px">${filledNotDone} série(s) remplie(s) mais non cochée(s). Elles seront gardées comme « non terminées ».</div>
      <button class="btn sec block" style="margin-top:10px" data-act="checkall">Les valider toutes</button>` : ""}
    <div class="field" style="margin-top:14px"><label for="f-date">Date</label><input type="date" id="f-date" value="${esc(w.date)}" max="${isoDay()}"></div>
    <div class="btns"><button class="btn pri" data-act="finish-ok" ${done === 0 ? "disabled style='opacity:.4'" : ""}>Enregistrer dans l'historique</button><button class="btn ghost" data-close>Continuer la séance</button></div>`);
}
function finishOK() {
  const w = DB.draft; if (!w) return;
  const d = $("#f-date"); if (d && /^\d{4}-\d{2}-\d{2}$/.test(d.value)) w.date = d.value;
  closeWorkout(w, endOf(w));
  DB.draft = null; saveNow(); closeSheet(); stopRest(); setLive();
  const recs = workoutPRs(w);
  location.hash = "#/historique/" + w.id;
  setTimeout(() => recs.length ? recordSheet(w, recs) : toast("Séance enregistrée ✓"), 80);
}
/* Records battus pendant une séance (comparés à toutes les séances précédentes). */
function workoutPRs(w) {
  const out = [];
  for (const id in w.entries) {
    const e = exOf(id); if (!e) continue; const b = bestOf(id, w); if (!b) continue;
    let prev = null; for (const x of live()) { if (x.id === w.id || x.date > w.date) continue; const pb = bestOf(id, x); if (pb && (prev == null || pb.score > prev.score)) prev = { ...pb, date: x.date }; }
    if (prev && b.score > prev.score + 1e-9) out.push({ e, b, prev });
  }
  return out;
}
function recordSheet(w, recs) {
  const r = recs[0], e = r.e, t = thumb(e.id);
  const v = x => e.type === "time" ? x.r + " s" : fmtKg(x.k) + " kg × " + x.r;
  const weeks = Math.max(1, Math.round((parseDay(w.date) - parseDay(r.prev.date)) / 6048e5));
  sheet(`${t ? `<div class="recph"><img src="${esc(img(e.id, 1))}" alt=""></div>` : ""}
    <div style="font-size:17px;font-weight:600;color:var(--coulee-txt);margin-top:${t ? "-6px" : "0"};position:relative;z-index:3">Nouveau record</div>
    <h2 class="disp" style="margin:2px 0 6px">${esc(e.nom)}</h2>
    <div class="recnum">${e.type === "time" ? r.b.r : fmtKg(r.b.k)}<span> ${e.type === "time" ? "s" : "kg × " + r.b.r}</span></div>
    <p style="color:var(--txt);font-size:16px">Ton record précédent : ${esc(v(r.prev))}, il y a ${weeks} semaine${weeks > 1 ? "s" : ""}.</p>
    ${recs.length > 1 ? `<ul class="reclist">${recs.slice(1).map(x => `<li><span>${esc(x.e.nom)}</span><b>${esc(x.e.type === "time" ? x.b.r + " s" : fmtKg(x.b.k) + " kg × " + x.b.r)}</b></li>`).join("")}</ul>` : ""}
    <div class="btns"><button class="btn pri" data-close>Bien joué, fermer</button></div>`);
  plateRain(); buzz([30, 60, 30, 60, 80]);
}

/* ───────────── Historique ───────────── */
function vHistory() {
  const ws = sorted();
  const head = `<header class="top"><div><div class="eyebrow">${ws.length} séance${ws.length > 1 ? "s" : ""}</div><h1 class="disp" style="margin-top:6px">Progrès</h1></div>${syncBadge(true)}</header>${progSeg("hist")}`;
  if (!ws.length) return head + `<div class="card empty" style="margin-top:14px"><div class="disp">Vide pour l'instant</div>Chaque séance terminée apparaîtra ici, datée, avec toutes tes séries.</div>`;
  let html = head;
  let cur = "";
  for (const w of ws) {
    const m = parseDay(w.date).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
    if (m !== cur) { cur = m; html += `<div class="hgrp eyebrow">${esc(m)}</div>`; }
    html += `<a class="card hcard" href="#/historique/${w.id}"><span class="L disp">${w.session}</span>
      <span><b>${esc(fmtDay(w.date))}${w.importedFrom ? '<span class="badge">import</span>' : ""}${w.conflict ? '<span class="badge">conflit</span>' : ""}</b><small>${w.session === "L" ? "Séance libre · " : ""}${wSets(w)} séries${durOf(w) ? " · " + durOf(w) + " min" : ""}${w.cardio && w.cardio.done ? " · cardio ✓" : ""}</small></span>
      <span class="v">${fmtVol(wVol(w))}<small class="mut">volume</small></span></a>`;
  }
  return html;
}
function vHistDetail(id) {
  const w = DB.workouts.find(x => x.id === id && !x.deleted); if (!w) return vNotFound();
  const exs = Object.keys(w.entries).filter(k => exOf(k));
  const c = w.cardio || {};
  return `<header class="top"><button class="back" data-go="#/historique">${I.back}Historique</button><span class="chip">${esc(sesOf(w.session).nom)}</span></header>
    <div class="eyebrow">${esc(fmtDay(w.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}</div>
    <h1 class="disp" style="font-size:40px;margin:6px 0 16px">${esc(sesOf(w.session).nom)}</h1>
    <div class="kv"><div><b>${wSets(w)}</b><small>séries</small></div><div><b>${fmtVol(wVol(w))}</b><small>volume</small></div><div><b>${durOf(w) || "–"}</b><small>minutes</small></div></div>
    <div class="card">${exs.map(k => {
      const e = exOf(k), sets = w.entries[k].sets || [];
      return `<div class="hx"><h4><a href="#/exercice/${k}" style="text-decoration:none">${esc(e.nom)}</a><span class="mut" style="font-weight:500;font-size:13px">${sets.filter(s => s.done).length}/${sets.length}</span></h4>
        <table><thead><tr><th>Série</th><th>${e.assist ? "Aide" : "Charge"}</th><th>${e.type === "time" ? "Durée" : "Reps"}</th><th>Statut</th></tr></thead><tbody>
        ${sets.map((s, i) => `<tr><td>${i + 1}</td><td class="${s.done ? "" : "x"}">${s.kg !== "" ? fmtKg(num(s.kg)) + " kg" : "–"}</td><td class="${s.done ? "" : "x"}">${s.reps !== "" ? esc(s.reps) + (e.type === "time" ? " s" : "") : "–"}</td><td class="${s.done ? "" : "x"}">${s.done ? "✓ fait" : "non fait"}</td></tr>`).join("")}
        </tbody></table>${w.entries[k].note ? `<div class="note-box" style="margin-top:8px">${esc(w.entries[k].note)}</div>` : ""}</div>`;
    }).join("")}
    ${c.min || c.done ? `<div class="hx"><h4>${esc(CARDIO.nom)}<span class="mut" style="font-weight:500;font-size:13px">${c.done ? "✓ fait" : "non fait"}</span></h4><span class="mut">${esc(c.min || "?")} min · pente ${esc(c.incl || "?")} % · ${esc(c.vit || "?")} km/h</span></div>` : ""}
    </div>
    ${w.note ? `<div class="note-box" style="margin-top:14px">${esc(w.note)}</div>` : ""}
    <p class="dim" style="font-size:12px;margin-top:14px">Enregistrée le ${new Date(w.finishedAt || w.updatedAt).toLocaleString("fr-FR")}${w.editedAt ? " · modifiée le " + new Date(w.editedAt).toLocaleString("fr-FR") : ""}</p>
    <div class="row2" style="margin-top:14px"><button class="btn sec" data-act="edit" data-id="${w.id}">Modifier</button><button class="btn ghost" data-act="del" data-id="${w.id}">${I.trash}Supprimer</button></div>`;
}
function vEdit(id) {
  if (!DB.editBuf || DB.editBuf.id !== id) {
    const w = DB.workouts.find(x => x.id === id && !x.deleted); if (!w) return vNotFound();
    DB.editBuf = JSON.parse(JSON.stringify(w)); saveNow();
  }
  return editorHTML(DB.editBuf, "edit");
}
function editSave() {
  const b = DB.editBuf; if (!b) return;
  for (const id in b.entries) { const e = exOf(id); if (!e) continue; for (const s of b.entries[id].sets) if (s.done) { const err = validSet(e, s); if (err) { toast(e.nom + " : " + err); return; } } }
  const i = DB.workouts.findIndex(x => x.id === b.id); if (i < 0) return;
  b.editedAt = new Date().toISOString(); b.rev = (b.rev || 0) + 1; markDirty(b);
  DB.workouts[i] = b; DB.editBuf = null; saveNow();
  location.hash = "#/historique/" + b.id; setTimeout(() => toast("Modifications enregistrées ✓"), 50);
}

/* ───────────── Progrès ───────────── */
const startDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
function weeklyData(n = 12) {
  const m0 = mondayOf(new Date()); const out = [];
  for (let k = n - 1; k >= 0; k--) {
    const a = new Date(m0); a.setDate(a.getDate() - 7 * k); const b = new Date(a); b.setDate(b.getDate() + 7);
    const ws = live().filter(w => { const d = parseDay(w.date); return d >= a && d < b; });
    out.push({ start: a, label: a.toLocaleDateString("fr-FR", { day: "numeric", month: "numeric" }), vol: ws.reduce((x, w) => x + wVol(w), 0), n: ws.length, sets: ws.reduce((x, w) => x + wSets(w), 0), ws });
  }
  return out;
}
function streakWeeks() {
  const wk = weeklyData(52); let s = 0; let i = wk.length - 1;
  if (wk[i].n >= 3) s++; i--; // semaine en cours : comptée seulement si déjà complète
  for (; i >= 0; i--) { if (wk[i].n >= 3) s++; else break; }
  return s;
}
function usedExercises() {
  const ids = new Set(); for (const w of live()) for (const id in w.entries) if (doneSets(w, id).length) ids.add(id);
  const prog = EX.filter(e => ids.has(e.id));
  const extra = [...ids].filter(id => !EXI[id]).map(exOf).filter(Boolean).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  return prog.concat(extra);
}
const PLATE_BADGE = b => { const lc = b.lc || "#FFFFFF", fs = b.l.length > 3 ? 19 : b.l.length > 2 ? 24 : 30;
  return `<svg width="86" height="86" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" fill="${b.c}"${b.c === "#F7F7F4" ? ' stroke="#23272B" stroke-width="1.5"' : ""}/><circle cx="50" cy="50" r="40" fill="none" stroke="${lc}" stroke-opacity=".3" stroke-width="1.5"/><circle cx="50" cy="16" r="3" fill="${lc}" fill-opacity=".45"/><text x="50" y="${50 + fs * .36}" text-anchor="middle" font-family="Barlow Condensed, sans-serif" font-weight="800" font-size="${fs}" fill="${lc}">${b.l}</text></svg>`; };
/* Disques de collection : objectifs débloqués à partir de l'historique (couleurs des disques). */
function badges() {
  const ws = live(), n = ws.length, vols = ws.map(wVol), maxVol = vols.length ? Math.max(...vols) : 0;
  const prs = prEvents().length, streak = streakWeeks(), st = wgStats();
  const mealDays = new Set(DB.meals.filter(m => !m.deleted && !m.flag).map(m => m.date)).size;
  const B = [
    { t: "Première séance", l: "1", c: "#F7F7F4", lc: "#23272B", ok: n >= 1, need: "Termine ta première séance" },
    { t: "10 séances", l: "10", c: "#2F8F5B", ok: n >= 10, need: `${Math.max(0, 10 - n)} séances à faire` },
    { t: "25 séances", l: "25", c: "#EDC229", lc: "#23272B", ok: n >= 25, need: `${Math.max(0, 25 - n)} séances à faire` },
    { t: "50 séances", l: "50", c: "#2457B8", ok: n >= 50, need: `${Math.max(0, 50 - n)} séances à faire` },
    { t: "100 séances", l: "100", c: "#D52B2B", ok: n >= 100, need: `${Math.max(0, 100 - n)} séances à faire` },
    { t: "Semaine complète", l: "ABC", c: "#23272B", ok: streak >= 1 || weeklyData(12).some(x => x.n >= 3), need: "3 séances dans la même semaine" },
    { t: "4 semaines d'affilée", l: "4×3", c: "#2457B8", ok: streak >= 4, need: `${Math.max(0, 4 - streak)} semaines complètes de plus` },
    { t: "5 records", l: "PR5", c: "#FF4D00", lc: "#23272B", ok: prs >= 5, need: `${Math.max(0, 5 - prs)} records à battre` },
    { t: "20 records", l: "PR20", c: "#D52B2B", ok: prs >= 20, need: `${Math.max(0, 20 - prs)} records à battre` },
    { t: "10 tonnes en une séance", l: "10 t", c: "#3A4046", ok: maxVol >= 10000, need: `record actuel : ${fmtVol(maxVol)}` },
    { t: "30 jours de repas notés", l: "30 j", c: "#2F8F5B", ok: mealDays >= 30, need: `${mealDays} jours notés` },
    { t: `Objectif ${fmtKg(st ? st.goal : num(DB.settings.goalKg) || 77)} kg`, l: fmtKg(st ? st.goal : num(DB.settings.goalKg) || 77), c: "#FF4D00", lc: "#23272B", ok: !!(st && st.left <= 0.05), need: st ? `encore ${fmtKg(Math.round(st.left * 10) / 10)} kg` : "ajoute une pesée" }
  ];
  return B;
}
function prEvents() {
  const ev = []; const chrono = sorted().slice().reverse();
  for (const e of usedExercises()) {
    let best = null;
    for (const w of chrono) { const b = bestOf(e.id, w); if (!b) continue; if (best != null && b.score > best + 1e-9) ev.push({ ex: e, date: w.date, b }); if (best == null || b.score > best) best = b.score; }
  }
  return ev;
}
const GROUPS = [
  { nom: "Pectoraux", keys: ["pecs", "pecs-haut"] }, { nom: "Dos", keys: ["dorsaux", "grand-rond", "trapezes", "lombaires"] },
  { nom: "Épaules", keys: ["epaules", "delt-ant", "delt-lat", "delt-post"] }, { nom: "Biceps", keys: ["biceps", "avant-bras"] },
  { nom: "Triceps", keys: ["triceps"] }, { nom: "Abdos", keys: ["abdos", "obliques"] },
  { nom: "Quadriceps", keys: ["quadriceps"] }, { nom: "Ischios", keys: ["ischios"] },
  { nom: "Fessiers", keys: ["fessiers", "abducteurs"] }, { nom: "Mollets", keys: ["mollets"] }];
function muscleWeek(ws) {
  const g = GROUPS.map(x => ({ ...x, n: 0 }));
  for (const w of ws) for (const id in w.entries) {
    const e = exOf(id); if (!e) continue; const n = doneSets(w, id).length; if (!n) continue;
    for (const gr of g) { if (e.P.some(m => gr.keys.includes(m))) gr.n += n; else if (e.S.some(m => gr.keys.includes(m))) gr.n += n * 0.5; }
  }
  return g;
}
function calHeat() {
  const wk = weeklyData(12); const cs = 20, gap = 4, left = 22, top = 4;
  const W = left + wk.length * (cs + gap), H = top + 7 * (cs + gap) + 16; const today = isoDay();
  let s = `<svg class="chart cal" viewBox="0 0 ${W} ${H}" role="img" aria-label="Séances des 12 dernières semaines">`;
  ["L", "M", "M", "J", "V", "S", "D"].forEach((d, i) => { s += `<text x="0" y="${top + i * (cs + gap) + 14}">${d}</text>`; });
  wk.forEach((w, k) => {
    for (let i = 0; i < 7; i++) {
      const day = new Date(w.start); day.setDate(day.getDate() + i); const ds = isoDay(day);
      const x = left + k * (cs + gap), y = top + i * (cs + gap);
      const sess = w.ws.find(z => z.date === ds);
      if (ds > today) { s += `<rect x="${x}" y="${y}" width="${cs}" height="${cs}" rx="5" fill="none" stroke="var(--line)"/>`; continue; }
      s += `<rect x="${x}" y="${y}" width="${cs}" height="${cs}" rx="5" fill="${sess ? "var(--txt)" : "var(--s3)"}" ${ds === today ? 'stroke="var(--coulee)" stroke-width="2"' : ""}/>`;
      if (sess) s += `<text x="${x + cs / 2}" y="${y + 14}" text-anchor="middle" style="fill:var(--inv);font-weight:800;font-size:11px">${sess.session}</text>`;
    }
    if (k % 3 === 0) s += `<text x="${left + k * (cs + gap)}" y="${H - 2}">${w.label}</text>`;
  });
  return s + "</svg>";
}
function barChart(data) {
  const W = 340, H = 180, pl = 8, pb = 26, pt = 22; const max = Math.max(1, ...data.map(d => d.vol));
  const bw = (W - pl * 2) / data.length;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Volume par semaine">`;
  data.forEach((d, i) => {
    const h = d.vol ? Math.max(3, (H - pb - pt) * d.vol / max) : 3, x = pl + i * bw + 3, y = H - pb - h, last = i === data.length - 1;
    s += `<rect class="${d.vol ? "bar" : "bar0"}" x="${x}" y="${y}" width="${bw - 6}" height="${h}" rx="4" ${last && d.vol ? 'style="fill:url(#hatch)"' : ""}/>`;
    if (d.vol && (i % 2 === 1 || last)) s += `<text class="lbl" x="${x + (bw - 6) / 2}" y="${y - 6}" text-anchor="middle">${d.vol >= 1000 ? (d.vol / 1000).toFixed(1).replace(".", ",") : Math.round(d.vol)}</text>`;
    if (i % 2 === 1 || last) s += `<text x="${x + (bw - 6) / 2}" y="${H - 8}" text-anchor="middle">${d.label}</text>`;
  });
  return s + "</svg>";
}
function lineChart(pts, unit, opt = {}) {
  const W = 340, H = 190, pl = 36, pr = 14, pt = 18, pb = 28;
  const ys = pts.map(p => p.y).concat(opt.goal != null ? [opt.goal] : []).concat(opt.avg ? opt.avg.map(p => p.y) : []);
  let lo = Math.min(...ys), hi = Math.max(...ys); if (hi - lo < 1) { lo -= 1; hi += 1; }
  const span = hi - lo; lo = Math.max(0, lo - span * .12); hi = hi + span * .12;
  const timeX = !!opt.time; const t0 = timeX ? dayNum(pts[0].x) : 0, t1 = timeX ? Math.max(t0 + 1, dayNum(pts[pts.length - 1].x)) : 0;
  const X = (p, i) => timeX ? pl + (dayNum(p.x) - t0) / (t1 - t0) * (W - pl - pr) : pl + (pts.length === 1 ? (W - pl - pr) / 2 : i * (W - pl - pr) / (pts.length - 1));
  const Y = v => pt + (H - pt - pb) * (1 - (v - lo) / (hi - lo));
  const dec = hi - lo < 6 ? 1 : 0;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Évolution">`;
  for (let g = 0; g <= 3; g++) { const v = lo + (hi - lo) * g / 3; s += `<line class="grid" x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${pl - 6}" y="${Y(v) + 4}" text-anchor="end">${v.toFixed(dec).replace(".", ",")}</text>`; }
  if (opt.goal != null) s += `<line x1="${pl}" x2="${W - pr}" y1="${Y(opt.goal)}" y2="${Y(opt.goal)}" stroke="var(--coulee)" stroke-dasharray="5 5" stroke-width="1.5"/><text x="${W - pr}" y="${Y(opt.goal) - 6}" text-anchor="end" class="lbl">objectif ${fmtKg(opt.goal)}</text>`;
  if (opt.avg) {
    s += pts.map((p, i) => `<circle cx="${X(p, i)}" cy="${Y(p.y)}" r="2.6" fill="#777"/>`).join("");
    s += `<path class="ln" d="${opt.avg.map((p, i) => (i ? "L" : "M") + X(p, i).toFixed(1) + " " + Y(p.y).toFixed(1)).join("")}"/>`;
  } else {
    s += `<path class="ln" d="${pts.map((p, i) => (i ? "L" : "M") + X(p, i).toFixed(1) + " " + Y(p.y).toFixed(1)).join("")}"/>`;
    pts.forEach((p, i) => { s += `<circle class="pt" cx="${X(p, i)}" cy="${Y(p.y)}" r="4"/>`; });
  }
  const step = Math.ceil(pts.length / 5);
  pts.forEach((p, i) => { if (i % step === 0 || i === pts.length - 1) s += `<text x="${Math.min(W - pr - 14, Math.max(pl + 14, X(p, i)))}" y="${H - 8}" text-anchor="middle">${fmtShort(p.x).replace(".", "")}</text>`; });
  s += `<text x="${pl}" y="11" class="lbl">${unit}</text>`;
  return s + "</svg>";
}
const pctTxt = v => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(Math.round(v)) + " %";
const delta = (a, b) => b ? (a - b) / b * 100 : null;
function progSeg(cur) { const b = (k, h, l) => `<button role="tab" aria-selected="${cur === k}" class="${cur === k ? "on" : ""}" data-go="${h}">${l}${k === "coach" && alertCount() ? ` <i class="adot">${alertCount()}</i>` : ""}</button>`;
  return `<div class="seg" role="tablist">${b("stats", "#/progres", "Stats")}${b("coach", "#/coach", "Coach")}${b("hist", "#/historique", "Historique")}</div>`; }
function metricPts(e, metric) {
  return sorted().filter(w => doneSets(w, e.id).length).reverse().map(w => {
    const b = bestOf(e.id, w);
    const y = e.type === "time" ? b.r : metric === "1rm" && !e.assist ? Math.round(e1rm(b.k, b.r) * 10) / 10 : metric === "vol" ? doneSets(w, e.id).reduce((a, s) => a + setVol(e, s), 0) : b.k;
    return { x: w.date, y, w };
  });
}
function vProgress(q, metric) {
  const ws = live();
  const head = `<header class="top"><div><div class="eyebrow">${ws.length ? "Depuis le " + esc(fmtShort(sorted().slice(-1)[0].date)) : "Tes statistiques"}</div><h1 class="disp" style="margin-top:6px">Progrès</h1></div>${syncBadge(true)}</header>${progSeg("stats")}${ws.length ? monthRecap() : ""}`;
  if (!ws.length) return head + `<div class="card empty" style="margin-top:14px"><div class="disp">Pas encore de courbe</div>Termine ta première séance : tes indicateurs apparaîtront ici.</div>`;
  const wk = weeklyData(12), cur = wk[11], prev = wk[10];
  const d28 = startDay(new Date()); d28.setDate(d28.getDate() - 27);
  const n28 = ws.filter(w => parseDay(w.date) >= d28).length;
  const prs = prEvents(); const d30 = startDay(new Date()); d30.setDate(d30.getDate() - 29);
  const prs30 = prs.filter(p => parseDay(p.date) >= d30);
  const streak = streakWeeks();
  const vd = delta(cur.vol, prev.vol);
  const mw = muscleWeek(cur.ws.length ? cur.ws : prev.ws); const mwLabel = cur.ws.length ? "cette semaine" : "la semaine dernière";
  const mwMax = Math.max(10, ...mw.map(g => g.n));
  const strong = mw.filter(g => g.n >= 4).flatMap(g => g.keys), weak = mw.filter(g => g.n > 0 && g.n < 4).flatMap(g => g.keys);
  const st = partState(strong, weak);
  const used = usedExercises();
  const sel = exOf(q) && used.includes(exOf(q)) ? q : used[0].id; const e = exOf(sel);
  const mets = e.type === "time" ? [["max", "Durée"]] : e.assist ? [["max", "Aide"]] : [["max", "Charge max"], ["1rm", "1RM estimé"], ["vol", "Volume"]];
  const m = mets.some(x => x[0] === metric) ? metric : mets[0][0];
  const pts = metricPts(e, m);
  const first = pts[0], last = pts[pts.length - 1];
  const gain = pts.length > 1 ? (e.assist ? -delta(last.y, first.y) : delta(last.y, first.y)) : null;
  const pr = prFor(sel); const ch = coach(sel);
  const unit = e.type === "time" ? "s" : m === "vol" ? "kg" : "kg";
  return head + yearCard() + `
  <div class="sec-title"><h2 class="disp">Vue d'ensemble</h2></div>
  <div class="kgrid">
    <div class="tile"><b>${cur.n}<span class="dim">/3</span></b><small>séances cette semaine</small></div>
    <div class="tile"><b>${Math.min(100, Math.round(n28 / 12 * 100))}<span class="dim"> %</span></b><small>assiduité sur 4 semaines (${n28}/12)</small></div>
    <div class="tile"><b>${streak}</b><small>semaine${streak > 1 ? "s" : ""} complète${streak > 1 ? "s" : ""} d'affilée (3 séances)</small></div>
    <div class="tile"><b>${prs30.length}</b><small>record${prs30.length > 1 ? "s" : ""} battu${prs30.length > 1 ? "s" : ""} en 30 jours</small></div>
    <div class="tile"><b>${fmtVol(cur.vol).replace(/ (t|kg)$/, "<span class='dim' style='font-size:15px'> $1</span>")}</b><small>volume cette semaine${vd != null && prev.vol ? ` · <span class="tag">${pctTxt(vd)}</span> vs sem. dernière` : ""}</small></div>
    <div class="tile"><b>${ws.length}</b><small>séances au total · ${ws.reduce((a, w) => a + wSets(w), 0)} séries</small></div>
  </div>
  <div class="sec-title"><h2 class="disp">Disques de collection</h2><span class="mut" style="font-size:13px">${badges().filter(b => b.ok).length} sur ${badges().length}</span></div>
  <div class="card pad"><div class="discs">${badges().map(b => `<div class="disc ${b.ok ? "" : "off"}">${b.ok ? PLATE_BADGE(b) : `<svg width="86" height="86" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47" fill="none" stroke="var(--line2)" stroke-width="2" stroke-dasharray="5 5"/><text x="50" y="57" text-anchor="middle" font-family="Barlow Condensed, sans-serif" font-weight="700" font-size="20" fill="var(--dim)">${b.l}</text></svg>`}${esc(b.t)}<small>${esc(b.ok ? b.got || "obtenu" : b.need)}</small></div>`).join("")}</div></div>
  <div class="sec-title"><h2 class="disp">Régularité</h2><span class="mut" style="font-size:13px">12 semaines</span></div>
  <div class="card pad">${calHeat()}</div>
  <div class="sec-title"><h2 class="disp">Muscles travaillés</h2><span class="mut" style="font-size:13px">${mwLabel}</span></div>
  <div class="card">
    <div class="ana" style="padding-bottom:10px"><figure>${bodySVG("front", st)}<figcaption>FACE</figcaption></figure><figure>${bodySVG("back", st)}<figcaption>DOS</figcaption></figure></div>
    <div class="legend">
      <ul class="mbars">${mw.slice().sort((a, b) => b.n - a.n).map(g => `<li><span>${g.nom}</span><i><b style="width:${(g.n / mwMax * 100).toFixed(0)}%"></b></i><em>${fmtKg(g.n)}</em></li>`).join("")}</ul>
      ${(() => { const lag = mw.filter(g => g.n > 0 && g.n < 4).concat(cur.ws.length ? [] : []).map(g => g.nom); const zero = cur.ws.length >= 2 ? mw.filter(g => g.n === 0).map(g => g.nom) : []; const l = [...zero, ...lag].slice(0, 3); return l.length ? `<div class="lag">En retard ${mwLabel} : <b>${esc(l.join(", "))}</b>. Ajoute 2 ou 3 séries à ta prochaine séance pour équilibrer.</div>` : ""; })()}
      <p class="mut" style="font-size:12px;margin:10px 0 0">Séries par muscle (une série secondaire compte pour ½). En blanc : 4 séries ou plus · hachuré : moins de 4. Repère courant : autour de 10 séries par muscle et par semaine.</p>
    </div></div>
  <div class="sec-title"><h2 class="disp">Volume / semaine</h2><span class="mut" style="font-size:13px">tonnes · hachuré = en cours</span></div>
  <div class="card pad">${barChart(wk)}</div>
  <div class="sec-title"><h2 class="disp">Par exercice</h2></div>
  <select class="sel" id="exsel" aria-label="Choisir un exercice">${used.map(x => `<option value="${x.id}" ${x.id === sel ? "selected" : ""}>${x.s ? x.s : "+"} · ${esc(x.nom)}</option>`).join("")}</select>
  <div class="kgrid" style="margin-top:10px">
    <div class="tile"><b>${e.type === "time" ? pr.r + "<span class='dim' style='font-size:15px'> s</span>" : fmtKg(pr.k) + "<span class='dim' style='font-size:15px'> kg</span>"}</b><small>record${e.type === "time" ? "" : " · × " + pr.r}${e.assist ? " (aide, moins = mieux)" : ""} · ${esc(fmtShort(pr.date))}</small></div>
    <div class="tile"><b>${e.type === "time" || e.assist ? pts.length : fmtKg(Math.round(e1rm(bestOf(sel, last.w).k, bestOf(sel, last.w).r)))}${e.type === "time" || e.assist ? "" : "<span class='dim' style='font-size:15px'> kg</span>"}</b><small>${e.type === "time" || e.assist ? "séances" : "1RM estimé actuel"}</small></div>
    <div class="tile"><b>${gain == null ? "–" : pctTxt(gain)}</b><small>progression depuis le ${esc(fmtShort(first.x))}</small></div>
  </div>
  ${ch ? `<div style="margin-top:10px">${coachHTML(ch)}</div>` : ""}
  <div class="card pad" style="margin-top:10px">
    ${mets.length > 1 ? `<div class="chips" style="margin-bottom:12px">${mets.map(([k, l]) => `<button class="chip ${k === m ? "on" : ""}" data-go="#/progres/${sel}/${k}">${l}</button>`).join("")}</div>` : `<div class="eyebrow" style="margin-bottom:8px">${mets[0][1]}${e.assist ? " — plus bas = plus fort" : ""}</div>`}
    ${pts.length > 1 ? lineChart(pts, unit) : `<p class="mut" style="margin:0">Une seule séance pour l'instant. La courbe apparaîtra à la prochaine.</p>`}
    <table class="mini-t">${pts.slice(-5).reverse().map(p => { const b = bestOf(sel, p.w); return `<tr><td>${esc(fmtShort(p.x))}</td><td>${setTxt(e, { kg: b.k, reps: b.r })}</td><td class="mut">${doneSets(p.w, sel).length} séries</td></tr>`; }).join("")}</table>
  </div>
  <div class="sec-title"><h2 class="disp">Records</h2><span class="mut" style="font-size:13px">gain depuis la 1re séance</span></div>
  <div class="card" style="padding:4px 16px">${used.map(x => { const p = prFor(x.id); const mp = metricPts(x, "max"); const g = mp.length > 1 ? (x.assist ? -delta(mp[mp.length - 1].y, mp[0].y) : delta(mp[mp.length - 1].y, mp[0].y)) : null;
    return `<a class="pr pr3" href="#/progres/${x.id}" style="text-decoration:none"><span>${esc(x.nom)}</span><b>${x.type === "time" ? p.r + " s" : fmtKg(p.k) + " kg × " + p.r}</b><em>${g == null ? "–" : pctTxt(g)}</em></a>`; }).join("")}</div>`;
}

/* ───────────── Coach : alertes automatiques (sans IA, hors ligne) ───────────── */
function coachAlerts() {
  const out = []; const ws = sorted(); const today = startDay(new Date());
  if (!ws.length) return out;
  // 1. régularité
  const last = ws[0]; const days = Math.round((today - parseDay(last.date)) / 864e5);
  if (days >= 6) out.push({ lvl: "warn", t: "Régularité", m: `Dernière séance il y a ${days} jours (${fmtDay(last.date, { weekday: "long", day: "numeric", month: "long" })}). Reprends avec la séance ${todaySession()}, même plus légère.` });
  const wk = weeklyData(5); const cur = wk[4]; const dow = (new Date().getDay() + 6) % 7; // 0 = lundi
  const wl = weekLeft();
  if (wl.need > 0 && wl.daysLeft < wl.need && days < 6) out.push({ lvl: "info", t: "Semaine en cours", m: `${cur.n} séance${cur.n > 1 ? "s" : ""} cette semaine. Il reste ${7 - dow} jour${7 - dow > 1 ? "s" : ""} pour viser 3 séances.` });
  // 2. stagnation / prêt à monter / baisse de forme
  const used = usedExercises(); const stall = [], up = [], drop = [];
  for (const e of used) {
    const ch = coach(e.id); if (ch && ch.stall) stall.push(e.nom); if (ch && ch.up) up.push(`${e.nom} (${ch.kg != null ? fmtKg(ch.kg) + " kg" : ch.txt.replace("Objectif : ", "")})`);
    const h = ws.filter(w => doneSets(w, e.id).length).slice(0, 2);
    if (h.length === 2 && e.type !== "time" && !e.assist) { const a = bestOf(e.id, h[0]).score, b = bestOf(e.id, h[1]).score; if (b > 0 && a < b * 0.9) drop.push(e.nom); }
  }
  if (stall.length) out.push({ lvl: "warn", t: "Stagnation", m: `3 séances sans progrès : ${stall.join(", ")}. Garde la charge, vise +1 répétition, soigne la technique, le sommeil et les protéines. Si ça dure encore 2 séances, baisse de 10 % et remonte.` });
  if (drop.length >= 2) out.push({ lvl: "warn", t: "Baisse de forme", m: `Performance en baisse de plus de 10 % sur ${drop.join(", ")}. Fatigue, manque de sommeil ou déficit calorique trop fort ? Une séance plus légère peut aider.` });
  if (up.length) out.push({ lvl: "good", t: "Prêt à monter", m: `Tu as atteint le haut de la fourchette : ${up.join(" · ")}.` });
  // 3. records récents
  const d7 = new Date(today); d7.setDate(d7.getDate() - 6);
  const prs = prEvents().filter(p => parseDay(p.date) >= d7);
  if (prs.length) out.push({ lvl: "good", t: "Records", m: `${prs.length} record${prs.length > 1 ? "s" : ""} battu${prs.length > 1 ? "s" : ""} cette semaine : ${[...new Set(prs.map(p => p.ex.nom))].join(", ")}. Bravo !` });
  // 4. volume
  const avg = (wk[0].vol + wk[1].vol + wk[2].vol + wk[3].vol) / 4;
  if (dow >= 5 && avg > 0 && cur.vol < avg * 0.6 && cur.n > 0) out.push({ lvl: "info", t: "Volume", m: `Volume de la semaine (${fmtVol(cur.vol)}) nettement sous ta moyenne des 4 dernières semaines (${fmtVol(avg)}).` });
  // 5. muscles délaissés (14 jours)
  const d14 = new Date(today); d14.setDate(d14.getDate() - 13);
  const mw = muscleWeek(ws.filter(w => parseDay(w.date) >= d14));
  const progKeys = new Set(["A", "B", "C"].flatMap(s => progEx(s).flatMap(e => e.P).concat(((DB.settings.extras || {})[s] || []).flatMap(d => (exOf(d.id) || d).P || []))));
  const zero = mw.filter(g => g.n === 0 && g.keys.some(k => progKeys.has(k))).map(g => g.nom);
  if (zero.length && ws.length >= 3) out.push({ lvl: "info", t: "Équilibre", m: `Aucune série en 14 jours pour : ${zero.join(", ")}.` });
  // 6. poids
  const st = wgStats();
  if (st) {
    const lastW = st.daily[st.daily.length - 1]; const dw = Math.round((today - parseDay(lastW.date)) / 864e5);
    if (st.slope != null && st.slope < -1) out.push({ lvl: "warn", t: "Poids", m: `Tu perds ${fmtKg(Math.abs(Math.round(st.slope * 10) / 10))} kg par semaine : c'est rapide. Vise 0,4 à 0,8 kg par semaine pour garder ton muscle (mange un peu plus, surtout des protéines).` });
    else if (st.slope != null && st.slope > 0.2 && st.cur > st.goal) out.push({ lvl: "info", t: "Poids", m: `Ta moyenne remonte (+${fmtKg(Math.round(st.slope * 10) / 10)} kg/semaine) alors que ton objectif est ${fmtKg(st.goal)} kg.` });
    else if (st.slope != null && st.slope < -0.2 && st.cur > st.goal) out.push({ lvl: "good", t: "Poids", m: `Bonne tendance : ${fmtKg(Math.round(st.slope * 10) / 10)} kg par semaine${st.eta ? `, arrivée estimée à ${fmtKg(st.goal)} kg en ${st.eta.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}` : ""}.` });
    if (dw >= 7) out.push({ lvl: "info", t: "Pesée", m: `Pas de pesée depuis ${dw} jours. Une pesée par semaine (le matin, à jeun) suffit pour suivre la tendance.` });
  } else out.push({ lvl: "info", t: "Pesée", m: "Ajoute une pesée dans l'onglet Poids pour suivre ton objectif de " + fmtKg(num(DB.settings.goalKg) || 77) + " kg." });
  return out;
}
let alertCache = null;
function alertCount() { if (!alertCache) alertCache = coachAlerts(); return alertCache.filter(a => a.lvl === "warn").length; }
const alertHTML = a => `<div class="alert ${a.lvl}"><span class="ai-ic">${a.lvl === "warn" ? "!" : a.lvl === "good" ? "↑" : "i"}</span><div><b>${esc(a.t)}</b><p>${esc(a.m)}</p></div></div>`;

/* ───────────── Coach IA (Gemini, clé personnelle gardée sur l'appareil) ───────────── */
const AI_API = () => window.__mpfAiApi || "https://generativelanguage.googleapis.com/v1beta";
const aiKey = () => { try { return localStorage.getItem("mpf.aikey") || ""; } catch (e) { return ""; } };
function aiChat() { try { return JSON.parse(localStorage.getItem("mpf.coach") || "[]"); } catch (e) { return []; } }
function aiSaveChat(c) { try { localStorage.setItem("mpf.coach", JSON.stringify(c.slice(-30))); } catch (e) {} }
let aiBusy = false;
async function aiModels(force) {
  try { const c = JSON.parse(localStorage.getItem("mpf.aimodel") || "null"); if (c && c.all && !force && Date.now() - c.at < 864e5) return c; } catch (e) {}
  const r = await fetch(`${AI_API()}/models?pageSize=200`, { headers: { "x-goog-api-key": aiKey() } });
  if (!r.ok) { const e = new Error("AI " + r.status + " " + (await r.text().catch(() => "")).slice(0, 200)); e.status = r.status; throw e; }
  const j = await r.json();
  const ok = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes("generateContent")).map(m => m.name.replace(/^models\//, ""))
    .filter(n => /flash/.test(n) && !/(preview|exp|tts|live|image|audio|embed|thinking|8b)/.test(n));
  const ver = n => (n.match(/gemini-(\d+(?:\.\d+)?)/) || [0, "0"])[1] * 1;
  const best = arr => arr.sort((a, b) => ver(b) - ver(a) || a.length - b.length)[0];
  const main = best(ok.filter(n => !/lite/.test(n))) || best(ok.slice());
  const lite = best(ok.filter(n => /lite/.test(n))) || main;
  if (!main) throw new Error("NO_MODEL");
  /* modèles de secours quand Google est surchargé (503) : les autres « flash » récents, du plus récent au plus ancien */
  const all = [...new Set([main, ...ok.filter(n => !/lite/.test(n)).sort((a, b) => ver(b) - ver(a) || a.length - b.length), lite, ...ok.filter(n => /lite/.test(n)).sort((a, b) => ver(b) - ver(a) || a.length - b.length)])].filter(n => ver(n) >= 2).slice(0, 5);
  const c = { main, lite, all, at: Date.now() }; try { localStorage.setItem("mpf.aimodel", JSON.stringify(c)); } catch (e) {} return c;
}
/* Google surchargé ou en panne passagère : on attend un peu et on réessaie, puis on passe à un autre modèle. */
const aiOverload = e => !!e && (e.status === 500 || e.status === 502 || e.status === 503 || e.status === 504 || /UNAVAILABLE|overloaded|high demand/i.test(String(e.message)));
const aiWait = ms => new Promise(ok => setTimeout(ok, ms));
const aiOrder = (m, liteFirst) => { const base = liteFirst ? [m.lite, m.main] : [m.main, m.lite]; return [...new Set([...base, ...(m.all || [])].filter(Boolean))].slice(0, 4); };
function aiContext() {
  const L = [];
  L.push(`Date du jour : ${new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}.`);
  L.push(`Programme : full body 3 fois par semaine, jours libres choisis par Chérif, en enchaînant les séances dans l'ordre A → B → C (prochaine : séance ${todaySession()}), séries de 3, + 15–20 min de marche inclinée. Objectif : perdre du gras en gardant/gagnant du muscle.`);
  for (const s of ["A", "B", "C"]) { const ex = progEx(s).map(e => `${e.nom} ${e.series}×${repTxt(e)}`).concat(((DB.settings.extras || {})[s] || []).map(d => (exOf(d.id) || d).nom + " (ajouté)")); L.push(`Séance ${s} : ${ex.join(" ; ")}.`); }
  const ws = sorted();
  L.push(`Séances terminées : ${ws.length}. Assiduité 4 dernières semaines : ${ws.filter(w => (startDay(new Date()) - parseDay(w.date)) / 864e5 < 28).length}/12. Semaines complètes d'affilée : ${streakWeeks()}.`);
  L.push("Volume par semaine (kg, de la plus ancienne à la semaine en cours) : " + weeklyData(8).map(w => Math.round(w.vol)).join(", ") + ".");
  L.push("Dernières séances (charge×répétitions des séries validées) :");
  for (const w of ws.slice(0, 8)) {
    const parts = Object.keys(w.entries).map(id => { const e = exOf(id); const d = doneSets(w, id); return e && d.length ? `${e.nom}: ${d.map(s => e.type === "time" ? num(s.reps) + "s" : `${fmtKg(num(s.kg) || 0)}×${num(s.reps)}`).join(", ")}${e.assist ? " (kg = aide)" : ""}` : null; }).filter(Boolean);
    L.push(`- ${w.date} ${sesOf(w.session).nom.toLowerCase()}${durOf(w) ? " (" + durOf(w) + " min)" : ""} : ${parts.join(" | ")}${w.note ? " — note : " + w.note : ""}`);
  }
  L.push("Par exercice (record · conseil de progression) :");
  for (const e of usedExercises()) { const p = prFor(e.id), ch = coach(e.id); L.push(`- ${e.nom} : record ${e.type === "time" ? p.r + " s" : fmtKg(p.k) + " kg × " + p.r}${ch ? " · " + ch.txt + (ch.stall ? " · STAGNATION" : "") : ""}`); }
  if (DB.settings.aiShareWeight !== false) {
    const st = wgStats();
    if (st) L.push(`Poids : moyenne 7 j ${fmtKg(Math.round(st.cur * 10) / 10)} kg, départ ${fmtKg(st.start)} kg, objectif ${fmtKg(st.goal)} kg, tendance ${st.slope == null ? "inconnue" : fmtKg(Math.round(st.slope * 100) / 100) + " kg/semaine"}. Dernières pesées : ${st.daily.slice(-8).map(x => x.date + " " + fmtKg(num(x.kg))).join(", ")}.`);
    else L.push(`Objectif de poids : ${fmtKg(num(DB.settings.goalKg) || 77)} kg (pas encore de pesée).`);
  }
  const nd = nutriDays(7).filter(x => x.n && !x.incomplete); const ndSkip = nutriDays(7).filter(x => x.incomplete).length;
  if (nd.length) { const t = nutriTargets(); L.push(`Nutrition (${nd.length} jour(s) complets notés sur 7${ndSkip ? `, ${ndSkip} jour(s) marqué(s) incomplet(s) par Chérif et donc ignorés` : ""}) : moyenne ${Math.round(nd.reduce((a, x) => a + x.kcal, 0) / nd.length)} kcal et ${Math.round(nd.reduce((a, x) => a + x.p, 0) / nd.length)} g de protéines par jour${t ? ` (objectifs ${t.kcal} kcal, ${t.p} g de protéines)` : ""}. Aujourd'hui : ${Math.round(nd[nd.length - 1].date === isoDay() ? nd[nd.length - 1].kcal : 0)} kcal.`); }
  L.push("Alertes automatiques : " + (coachAlerts().map(a => a.t + " — " + a.m).join(" / ") || "aucune") + ".");
  return L.join("\n");
}
const AI_SYSTEM = `Tu es le coach de musculation personnel de Chérif, dans son application « Mon Programme Fitness ». Il est débutant/intermédiaire, s'entraîne en salle (Basic-Fit) et veut perdre du gras pour atteindre son objectif de poids tout en progressant.
Règles :
- Réponds en français, en le tutoyant, de façon concrète, encourageante et courte (8 à 15 lignes maximum sauf si on te demande plus). Utilise des listes courtes et du **gras** pour l'essentiel.
- Appuie-toi sur SES données fournies (charges, répétitions, dates, poids) et cite des chiffres précis. N'invente jamais de données ; si une info manque, dis-le.
- Donne des actions précises pour la prochaine séance (charges, répétitions, repos, technique).
- Progression : double progression (monter la charge quand le haut de la fourchette est atteint sur toutes les séries).
- Perte de poids : rythme sain 0,4 à 0,8 kg par semaine, apport suffisant en protéines (environ 1,6 à 2 g/kg), pas de régime extrême.
- Sécurité : tu n'es pas médecin. En cas de douleur articulaire, douleur vive, malaise ou problème de santé, recommande d'arrêter l'exercice concerné et de consulter un professionnel. Pas de conseils sur des produits dopants.
- Si la question n'a rien à voir avec le sport, la nutrition ou la récupération, réponds brièvement et ramène vers l'entraînement.`;
/* Appel en flux (les mots s'affichent au fur et à mesure) + modèles du plus rapide adapté au plus robuste */
function aiBody(contents, opts, thinkingOff) {
  const gc = { temperature: 0.5, maxOutputTokens: opts.brief ? 900 : 1500 };
  if (thinkingOff) gc.thinkingConfig = { thinkingBudget: 0 };
  return JSON.stringify({ systemInstruction: { parts: [{ text: AI_SYSTEM }] }, contents, generationConfig: gc });
}
async function aiStreamOnce(model, body, onText) {
  const ctrl = new AbortController(); let got = false;
  const t1 = setTimeout(() => { if (!got) ctrl.abort(); }, 25000), t2 = setTimeout(() => ctrl.abort(), 90000);
  try {
    const r = await fetch(`${AI_API()}/models/${model}:streamGenerateContent?alt=sse`, { method: "POST", headers: { "x-goog-api-key": aiKey(), "Content-Type": "application/json" }, body, signal: ctrl.signal });
    if (!r.ok) { const e = new Error("AI " + r.status + " " + (await r.text().catch(() => "")).slice(0, 300)); e.status = r.status; throw e; }
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "", out = "";
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      buf += dec.decode(value, { stream: true }); let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith("data:")) continue;
        try { const j = JSON.parse(line.slice(5)); const t = (((j.candidates || [])[0] || {}).content || {}).parts || [];
          const s = t.filter(p => !p.thought).map(p => p.text || "").join(""); if (s) { got = true; out += s; onText && onText(out); } } catch (e) {}
      }
    }
    if (!out.trim()) throw new Error("EMPTY");
    return out.trim();
  } catch (e) { if (e.name === "AbortError") { const x = new Error("SLOW"); x.slow = true; throw x; } throw e; }
  finally { clearTimeout(t1); clearTimeout(t2); }
}
async function aiAsk(question, opts = {}) {
  if (!aiKey()) throw new Error("NO_KEY");
  if (!navigator.onLine) throw new Error("OFFLINE");
  let m = await aiModels();
  const hist = [];
  if (!opts.noHistory) { const c = aiChat(); for (let i = 0; i < c.length - 1; i++) if (c[i].r === "u" && c[i + 1].r === "a" && !c[i + 1].err) { hist.push(c[i], c[i + 1]); i++; } hist.splice(0, Math.max(0, hist.length - 6)); }
  const contents = [{ role: "user", parts: [{ text: "Voici mes données d'entraînement à jour :\n" + aiContext() }] }, { role: "model", parts: [{ text: "Bien reçu, j'ai tes données." }] }];
  for (const h of hist) contents.push({ role: h.r === "u" ? "user" : "model", parts: [{ text: h.t }] });
  contents.push({ role: "user", parts: [{ text: question }] });
  let last;
  for (const model of aiOrder(m, opts.brief)) {
    for (let att = 0, off = true; att < 3; att++) {
      try { return await aiStreamOnce(model, aiBody(contents, opts, off), opts.onText); }
      catch (e) {
        last = e;
        if (off && e.status === 400) { off = false; continue; } // modèle qui refuse le réglage « réflexion » : on réessaie sans
        if (aiOverload(e) && att < 1) { await aiWait(2000); continue; } // surcharge passagère : un nouvel essai
        if (e.status === 404) { m = await aiModels(true); }
        break; // 429 (quota), lenteur, 404… → modèle suivant
      }
    }
    if (last && !(last.status === 400 || last.status === 429 || last.slow || last.status === 404 || last.status >= 500)) break;
  }
  throw last || new Error("EMPTY");
}
function aiErr(e) {
  const m = String(e && e.message || e);
  if (/NO_KEY/.test(m)) return "Ajoute d'abord ta clé Gemini.";
  if (/OFFLINE|Failed to fetch|Load failed|NetworkError/.test(m)) return "Pas de connexion : le coach IA a besoin d'Internet (les alertes, elles, marchent hors ligne).";
  if (/API key not valid|API_KEY_INVALID/.test(m) || / 400 /.test(m) && /key/i.test(m)) return "Clé Gemini invalide : vérifie-la dans Google AI Studio.";
  if (/^AI 50[0234] /.test(m) || /UNAVAILABLE|overloaded|high demand/i.test(m)) return "Les serveurs de Google sont surchargés en ce moment (ce n'est pas ta clé). J'ai déjà réessayé avec plusieurs modèles : réessaie dans 1 à 2 minutes.";
  if (/ 429 /.test(m)) return "Quota gratuit du jour atteint. Réessaie demain (il se remet à zéro chaque nuit).";
  if (/ 403 /.test(m)) return "Accès refusé par Google (clé restreinte ou service non activé pour ce projet).";
  if (/NO_MODEL/.test(m)) return "Aucun modèle Gemini disponible avec cette clé.";
  if (/EMPTY/.test(m)) return "Réponse vide (filtrée par Google). Reformule ta question.";
  if (/SLOW/.test(m)) return "Google met trop de temps à répondre. Réessaie dans un instant.";
  let g = ""; try { g = JSON.parse(m.replace(/^AI \d+ /, "")).error.message; } catch (x) { g = m.replace(/^AI \d+ /, ""); }
  return `Erreur du service IA (${(m.match(/^AI (\d+)/) || [0, "?"])[1]}) : ${g.slice(0, 220)}`;
}
function mdLite(t) {
  let h = esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|\n)#{1,4} *(.+)/g, "$1<b>$2</b>");
  const lines = h.split("\n"); let out = "", inList = false;
  for (const l of lines) {
    const m = l.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)/);
    if (m) { if (!inList) { out += "<ul>"; inList = true; } out += `<li>${m[1]}</li>`; }
    else { if (inList) { out += "</ul>"; inList = false; } out += l.trim() ? `<p>${l}</p>` : ""; }
  }
  return out + (inList ? "</ul>" : "");
}
/* ───────────── Bilan de la semaine (calculé sur l'appareil, instantané) ───────────── */
function weekReport() {
  const wk = weeklyData(6); let k = 5;
  const dow = (new Date().getDay() + 6) % 7;
  if (wk[5].n === 0 && dow <= 1) k = 4; // lundi/mardi sans séance : on présente la semaine passée
  const W = wk[k], P = wk[k - 1]; const label = k === 5 ? "Cette semaine" : "Semaine dernière";
  const wsW = W.ws.slice().sort((a, b) => a.date.localeCompare(b.date));
  const good = [], bad = [], next = [], prs = [];
  const end = new Date(W.start); end.setDate(end.getDate() + 7);
  for (const p of prEvents()) { const d = parseDay(p.date); if (d >= W.start && d < end) prs.push(p); }
  // régularité
  if (W.n >= 3) good.push(`<b>${W.n} séances</b> : semaine complète${streakWeeks() > 1 ? `, ${streakWeeks()} semaines d'affilée` : ""}.`);
  else if (k === 4 || (7 - dow) < (3 - W.n)) bad.push(`<b>${W.n} séance${W.n > 1 ? "s" : ""} sur 3</b>${k === 5 ? ` : il ne reste que ${7 - dow} jour${7 - dow > 1 ? "s" : ""}` : ""}.`);
  else if (W.n) good.push(`<b>${W.n} séance${W.n > 1 ? "s" : ""}</b> déjà faite${W.n > 1 ? "s" : ""} : encore ${3 - W.n} à placer d'ici dimanche (${7 - dow} jour${7 - dow > 1 ? "s" : ""} restant${7 - dow > 1 ? "s" : ""}).`);
  // volume
  if (P.vol > 0 && W.vol > 0) { const d = (W.vol - P.vol) / P.vol * 100; if (d >= 5) good.push(`Volume en hausse : <b>${fmtVol(W.vol)}</b> (${pctTxt(d)} vs semaine d'avant).`); else if (d <= -20 && (k === 4 || dow >= 5)) bad.push(`Volume en baisse : <b>${fmtVol(W.vol)}</b> (${pctTxt(d)}).`); }
  // exercices : progrès / recul
  const upEx = [], downEx = [];
  for (const w of wsW) for (const id in w.entries) {
    const e = exOf(id); if (!e || !doneSets(w, id).length) continue;
    const prev = prevFor(id, w.id, w.date); if (!prev || prev.w.date >= w.date) continue;
    const a = bestOf(id, w), b = bestOf(id, prev.w); if (!a || !b) continue;
    if (a.score > b.score + 1e-9) upEx.push(e.nom); else if (b.score > 0 && a.score < b.score * 0.93 && !e.assist) downEx.push(e.nom);
  }
  if (upEx.length) good.push(`En progrès par rapport à la séance précédente : <b>${esc([...new Set(upEx)].join(", "))}</b>.`);
  if (downEx.length) bad.push(`En recul : <b>${esc([...new Set(downEx)].join(", "))}</b> (fatigue, sommeil, alimentation ?).`);
  // séries non validées
  let planned = 0, done = 0; for (const w of wsW) { planned += wTotalSets(w); done += wSets(w); }
  if (planned && done / planned < 0.85) bad.push(`<b>${planned - done} série${planned - done > 1 ? "s" : ""} non validée${planned - done > 1 ? "s" : ""}</b> sur ${planned}.`);
  // cardio
  const cardio = wsW.filter(w => w.cardio && w.cardio.done).length;
  if (W.n) (cardio >= Math.min(2, W.n) ? good : bad).push(`Cardio fait <b>${cardio}/${W.n}</b> séance${W.n > 1 ? "s" : ""}.`);
  // alertes
  for (const a of coachAlerts()) { if (a.lvl === "warn" && a.t !== "Poids" && a.t !== "Stagnation") bad.push(`<b>${esc(a.t)}</b> : ${esc(a.m)}`); if (a.t === "Stagnation" || a.t === "Équilibre") bad.push(esc(a.m).replace(/^([^:]+):/, "<b>$1</b> :")); if (a.t === "Poids") (a.lvl === "good" ? good : bad).push(esc(a.m)); }
  // nutrition
  const nd = nutriDays(7).filter(x => x.n && !x.incomplete), nt = nutriTargets();
  if (nd.length >= 3 && nt) {
    const ap = nd.reduce((a, x) => a + x.p, 0) / nd.length, ak = nd.reduce((a, x) => a + x.kcal, 0) / nd.length;
    if (ap >= nt.p * 0.9) good.push(`Protéines au rendez-vous : <b>${Math.round(ap)} g/jour</b> en moyenne (objectif ${nt.p} g).`);
    else if (ap < nt.p * 0.75) bad.push(`Protéines trop basses : <b>${Math.round(ap)} g/jour</b> pour un objectif de ${nt.p} g.`);
    if (ak > nt.kcal * 1.1) bad.push(`Calories au-dessus de l'objectif : <b>${Math.round(ak)} kcal/jour</b> (objectif ${nt.kcal}).`);
    else if (ak < nt.kcal * 0.75) bad.push(`Calories très basses : <b>${Math.round(ak)} kcal/jour</b>. Mange un peu plus pour garder ton muscle.`);
    else good.push(`Calories dans la cible : <b>${Math.round(ak)} kcal/jour</b> en moyenne.`);
  }
  // poids de la semaine
  const st = wgStats(); let wdelta = null;
  if (st) { const inW = st.daily.filter(x => { const d = parseDay(x.date); return d >= W.start && d < end; }); if (inW.length) wdelta = st.wk; }
  // priorités
  const ups = usedExercises().map(e => ({ e, ch: coach(e.id) })).filter(x => x.ch && x.ch.up).slice(0, 2);
  for (const x of ups) next.push(`<b>${esc(x.e.nom)}</b> : ${esc(x.ch.txt)}.`);
  const stalls = usedExercises().filter(e => { const c = coach(e.id); return c && c.stall; });
  if (stalls.length) next.push(`<b>${esc(stalls[0].nom)}</b> : garde la charge et vise +1 répétition par série.`);
  if (k === 5 && W.n < 3) next.push(`Place tes <b>${3 - W.n} séance${3 - W.n > 1 ? "s" : ""} restante${3 - W.n > 1 ? "s" : ""}</b> d'ici dimanche : la prochaine est la <b>séance ${todaySession()}</b>.`);
  else if (W.n < 3) next.push(`Prévois tes <b>3 séances</b> de la semaine, aux jours qui t'arrangent (idéalement avec un jour de repos entre deux).`);
  if (!st || (st && Math.round((startDay(new Date()) - parseDay(st.daily[st.daily.length - 1].date)) / 864e5) >= 6)) next.push(`<b>Pèse-toi</b> une fois cette semaine, le matin à jeun.`);
  return { label, W, P, good, bad, next: next.slice(0, 3), prs, wdelta, st };
}
function reportHTML() {
  const r = weekReport(); const W = r.W;
  if (!live().length) return `<div class="card empty" style="padding:22px">Termine ta première séance : le coach préparera ton bilan automatiquement.</div>`;
  const li = (arr, cls) => arr.length ? `<ul class="rlist ${cls}">${arr.map(x => `<li>${x}</li>`).join("")}</ul>` : `<p class="mut" style="font-size:13px;margin:4px 0 0">Rien à signaler.</p>`;
  return `<div class="card report">
    <div class="rhead"><div><div class="eyebrow">${r.label}</div><div class="disp" style="font-size:22px;margin-top:4px">${W.start.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} – ${new Date(W.start.getTime() + 6 * 864e5).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</div></div></div>
    <div class="rkpi">
      <div><b>${W.n}<span class="dim">/3</span></b><small>séances</small></div>
      <div><b>${W.sets}</b><small>séries</small></div>
      <div><b>${W.vol >= 1000 ? (W.vol / 1000).toFixed(1).replace(".", ",") : Math.round(W.vol)}<span class="dim">${W.vol >= 1000 ? " t" : " kg"}</span></b><small>volume</small></div>
      <div><b>${r.prs.length}</b><small>record${r.prs.length > 1 ? "s" : ""}</small></div>
      <div><b>${r.wdelta == null ? "–" : (r.wdelta <= 0 ? "−" : "+") + fmtKg(Math.abs(Math.round(r.wdelta * 10) / 10))}</b><small>poids</small></div>
    </div>
    <div class="rsec"><h4>✓ Points positifs</h4>${li(r.good, "good")}</div>
    <div class="rsec"><h4>! À améliorer</h4>${li(r.bad, "bad")}</div>
    ${r.prs.length ? `<div class="rsec"><h4>★ Records</h4><ul class="rlist">${r.prs.map(p => `<li><b>${esc(p.ex.nom)}</b> : ${setTxt(p.ex, { kg: p.b.k, reps: p.b.r })} <span class="mut">(${esc(fmtShort(p.date))})</span></li>`).join("")}</ul></div>` : ""}
    <div class="rsec"><h4>→ Priorités pour la suite</h4>${li(r.next, "next")}</div>
  </div>`;
}

/* ───────────── Analyse IA automatique (mise en cache, rafraîchie quand tes données changent) ───────────── */
const dataHash = () => [isoDay(), live().length, live().reduce((a, w) => a > (w.updatedAt || "") ? a : (w.updatedAt || ""), ""), wgLive().length, (wgLive().slice(-1)[0] || {}).kg, DB.settings.aiShareWeight].join("|");
function briefCache() { try { return JSON.parse(localStorage.getItem("mpf.coachbrief") || "null"); } catch (e) { return null; } }
let briefBusy = false, briefText = "", briefErr = "";
async function runBrief(force) {
  if (briefBusy || !aiKey() || !live().length) return;
  const c = briefCache(); if (!force && c && c.hash === dataHash()) return;
  briefBusy = true; briefText = ""; briefErr = ""; paintBrief();
  try {
    const t = await aiAsk("Analyse ma semaine d'entraînement sans que je te pose de question. Réponds en 4 parties courtes avec ces titres en gras : **Points positifs**, **À améliorer**, **Records**, **Mes 3 priorités** (actions concrètes avec charges et répétitions pour mes prochaines séances). 150 mots maximum, phrases courtes, cite mes chiffres.", { brief: true, noHistory: true, onText: s => { briefText = s; paintBrief(); } });
    try { localStorage.setItem("mpf.coachbrief", JSON.stringify({ hash: dataHash(), at: Date.now(), text: t })); } catch (e) {}
    briefText = "";
  } catch (e) { briefErr = aiErr(e); }
  finally { briefBusy = false; paintBrief(); }
}
function briefInner() {
  const c = briefCache();
  if (briefBusy) return `<div class="ai-body">${briefText ? mdLite(briefText) : `<p class="mut typing">Le coach analyse ta semaine…</p>`}</div>`;
  if (briefErr) return `<div class="ai-body"><p class="mut">⚠ ${esc(briefErr)}</p></div><button class="chip" data-act="brief-refresh">Réessayer</button>`;
  if (c) return `<div class="ai-body">${mdLite(c.text)}</div><div class="ai-foot"><span class="dim">Analyse ${ago(new Date(c.at).toISOString())}${c.hash !== dataHash() ? " · nouvelles données" : ""}</span><button class="chip" data-act="brief-refresh">Actualiser</button></div>`;
  return `<div class="ai-body"><p class="mut typing">Le coach analyse ta semaine…</p></div>`;
}
function paintBrief() { const el = $("#brief"); if (el) el.innerHTML = briefInner(); }

const AI_SUGG = ["Est-ce que je progresse bien ?", "Pourquoi je stagne et que faire ?", "Comment bien faire le développé couché ?", "Que manger après la séance pour perdre du gras ?", "Par quoi remplacer une machine occupée ?", "Combien de temps pour atteindre mon objectif de poids ?"];
let chatPending = null; // { q, text }
function vCoach() {
  const alerts = (alertCache = coachAlerts());
  const chat = aiChat(); const key = aiKey();
  const head = `<header class="top"><div><div class="eyebrow">Ton coach a analysé tes données</div><h1 class="disp" style="margin-top:6px">Progrès</h1></div>${syncBadge(true)}</header>${progSeg("coach")}`;
  const rep = `<div class="sec-title"><h2 class="disp">Bilan</h2><span class="mut" style="font-size:12px">automatique · instantané</span></div>${reportHTML()}`;
  const brief = key && live().length ? `<div class="sec-title"><h2 class="disp">L'avis du coach IA</h2><span class="mut" style="font-size:12px">Gemini</span></div><div class="card pad aicard" id="brief">${briefInner()}</div>` : "";
  const warn = alerts.filter(a => a.lvl === "warn");
  const al = warn.length ? `<div class="sec-title"><h2 class="disp">Alertes</h2></div>${warn.map(alertHTML).join("")}` : "";
  let ia;
  if (!key) ia = `<div class="sec-title"><h2 class="disp">Coach IA</h2><span class="mut" style="font-size:12px">Gemini</span></div><div class="card pad">
      <p style="margin:0 0 10px">Active le coach IA : il commentera ton bilan automatiquement et répondra à tes questions en connaissant tes séances, tes records et ton poids. Gratuit avec ta propre clé Gemini.</p>
      <ol class="mini-steps"><li>Va sur <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> et connecte-toi avec ton compte Google.</li><li>Touche <b>Créer une clé API</b>, puis copie-la.</li><li>Colle-la ci-dessous (et nulle part ailleurs).</li></ol>
      <div class="field"><label for="ai-key">Clé Gemini</label><input id="ai-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Colle ta clé Gemini"></div>
      <p class="dim" style="font-size:12px;margin:0 0 12px">La clé reste uniquement sur cet appareil (jamais dans le code, la synchro ou les sauvegardes). Un résumé de tes séances${DB.settings.aiShareWeight === false ? "" : " et de ton poids"} est envoyé à Google pour répondre ; sur l'offre gratuite, Google peut utiliser ces échanges pour améliorer ses services.</p>
      <button class="btn pri block" data-act="ai-key">Activer le coach IA</button></div>`;
  else ia = `<div class="sec-title"><h2 class="disp">Poser une question</h2></div>
    <div class="chips sugg">${AI_SUGG.map(s => `<button class="chip" data-act="ai-sugg">${esc(s)}</button>`).join("")}</div>
    <div class="ask"><textarea id="ai-q" rows="2" placeholder="Ta question au coach…" aria-label="Question au coach"></textarea><button class="btn pri" data-act="ai-send" ${chatPending ? "disabled" : ""} aria-label="Envoyer">↑</button></div>
    ${chat.length || chatPending ? `<div class="card pad chat" id="chat">
      ${chatPending ? `<div class="msg me">${esc(chatPending.q)}</div><div class="msg ai" id="pending">${chatPending.text ? mdLite(chatPending.text) : `<span class="mut typing">Le coach écrit…</span>`}</div>` : ""}
      ${chat.slice().reverse().map(h => `<div class="msg ${h.r === "u" ? "me" : "ai"}">${h.r === "u" ? esc(h.t) : mdLite(h.t)}</div>`).join("")}
    </div>` : ""}
    <div class="row2" style="margin-top:10px"><label class="chip" style="height:auto;padding:8px 12px;cursor:pointer"><input type="checkbox" id="ai-w" ${DB.settings.aiShareWeight === false ? "" : "checked"} > Partager mon poids</label>
      <button class="chip" data-act="ai-clear" style="justify-content:center">Effacer la conversation</button></div>
    <button class="btn ghost sm block" style="margin-top:10px" data-act="ai-off">Retirer la clé Gemini de cet appareil</button>
    <p class="dim" style="font-size:12px;margin:8px 2px 0">Conseils générés par une IA à partir de tes données : ils peuvent se tromper et ne remplacent pas un coach ou un médecin.</p>`;
  if (key) setTimeout(() => runBrief(false), 0);
  return head + rep + brief + ia;
}
async function aiSend(q) {
  q = (q || "").trim(); if (!q || chatPending) return;
  chatPending = { q, text: "" }; render(true);
  const paint = () => { const el = $("#pending"); if (el) el.innerHTML = chatPending.text ? mdLite(chatPending.text) : `<span class="mut typing">Le coach écrit…</span>`; };
  const scroll = () => { const el = $("#pending"); if (el) el.scrollIntoView({ block: "nearest" }); };
  setTimeout(scroll, 30);
  let answer, err = false;
  try { answer = await aiAsk(q, { onText: s => { chatPending.text = s; paint(); } }); }
  catch (e) { answer = "⚠ " + aiErr(e); err = true; }
  const c = aiChat(); c.push({ r: "u", t: q, at: Date.now() }); c.push({ r: "a", t: answer, at: Date.now(), err }); aiSaveChat(c);
  chatPending = null;
  if (route().name === "coach") render(true);
}

/* ───────────── Nutrition ───────────── */
const SLOTS = [["pdj", "Petit-déjeuner"], ["dej", "Déjeuner"], ["col", "Collation"], ["din", "Dîner"]];
const slotNow = () => { const h = new Date().getHours() + new Date().getMinutes() / 60; return h < 10.5 ? "pdj" : h < 15 ? "dej" : h < 18 ? "col" : "din"; };
const r1 = x => Math.round(x * 10) / 10;
const f1 = x => fmtKg(r1(x));
/* Un jour peut être marqué « incomplet » (repas oubliés) : il reste visible mais n'entre plus dans les moyennes ni dans l'analyse du coach.
   Le marqueur est un enregistrement spécial du journal (flag) : il se synchronise comme un repas. */
const mealsOf = d => DB.meals.filter(m => !m.deleted && m.date === d && !m.flag);
const dayFlag = d => DB.meals.find(m => !m.deleted && m.date === d && m.flag === "incomplete") || null;
function dayTotals(d) { const t = { kcal: 0, p: 0, c: 0, f: 0, n: 0, date: d, incomplete: !!dayFlag(d) }; for (const m of mealsOf(d)) { t.kcal += +m.kcal || 0; t.p += +m.p || 0; t.c += +m.c || 0; t.f += +m.f || 0; t.n++; } return t; }
function nutriDays(n, end = isoDay()) { const out = []; const e = parseDay(end); for (let i = n - 1; i >= 0; i--) { const d = new Date(e); d.setDate(d.getDate() - i); out.push(dayTotals(isoDay(d))); } return out; }
function nutriTargets() {
  const N = DB.settings.nutri || {};
  if (N.mode === "manuel" && N.kcal) return { kcal: N.kcal, p: N.p, c: N.c, f: N.f, manual: true };
  const st = wgStats(); const w = st ? st.cur : (num(DB.settings.startKg) || null);
  if (!w || !N.height || !N.age) return null;
  const bmr = 10 * w + 6.25 * N.height - 5 * N.age + (N.sex === "f" ? -161 : 5);
  const tdee = bmr * (N.activity || 1.45);
  const goal = num(DB.settings.goalKg) || w;
  let def = w > goal + 0.5 ? Math.min(600, Math.max(300, w * 0.005 * 7700 / 7), tdee * 0.25) : 0;
  const kcal = Math.max(N.sex === "f" ? 1200 : 1500, Math.round((tdee - def) / 10) * 10);
  const p = Math.round(Math.min(2.0 * goal, 1.8 * w)), f = Math.round(0.8 * w), c = Math.max(0, Math.round((kcal - p * 4 - f * 9) / 4));
  return { kcal, p, c, f, bmr: Math.round(bmr), tdee: Math.round(tdee), def: Math.round(def), w };
}
function nutriSeg(cur) { return `<div class="seg seg2" role="tablist"><button role="tab" class="${cur === "repas" ? "on" : ""}" data-go="#/nutrition">Repas</button><button role="tab" class="${cur === "poids" ? "on" : ""}" data-go="#/poids">Poids</button></div>`; }
const barRow = (lb, v, t, u) => `<div class="mrow"><span>${lb}</span><i><b style="width:${t ? Math.min(100, v / t * 100).toFixed(0) : 0}%" class="${t && v > t * 1.05 ? "over" : ""}"></b></i><em>${Math.round(v)}${t ? `<span class="dim"> / ${t}</span>` : ""} ${u}</em></div>`;
function vNutri(d) {
  const day = d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : isoDay();
  const prev = new Date(parseDay(day)); prev.setDate(prev.getDate() - 1); const next = new Date(parseDay(day)); next.setDate(next.getDate() + 1);
  const t = dayTotals(day), T = nutriTargets();
  const week = nutriDays(7, day);
  const logged = week.filter(x => x.n && !x.incomplete); const skipped = week.filter(x => x.incomplete).length;
  let html = `<header class="top"><div><div class="eyebrow">${T ? `Objectif ${T.kcal} kcal · ${T.p} g de protéines` : "Journal alimentaire"}</div><h1 class="disp" style="margin-top:6px">Nutrition</h1></div>${syncBadge(true)}</header>${nutriSeg("repas")}
  <div class="daynav"><button class="iconbtn" data-go="#/nutrition/${isoDay(prev)}" aria-label="Jour précédent">${I.back}</button>
    <b>${day === isoDay() ? "Aujourd'hui" : esc(fmtDay(day, { weekday: "long", day: "numeric", month: "long" }))}</b>
    <button class="iconbtn" data-go="#/nutrition/${isoDay(next)}" ${day >= isoDay() ? "disabled style='opacity:.25'" : ""} aria-label="Jour suivant" style="transform:scaleX(-1)">${I.back}</button></div>
  <section class="hero kcal ${t.incomplete ? "skipday" : ""}">
    <div class="eyebrow">Calories${t.incomplete ? ' <span class="badge" style="color:var(--txt);border-color:var(--txt)">jour non compté</span>' : ""}</div>
    <div class="kbig disp"><span data-n="${Math.round(t.kcal)}">${Math.round(t.kcal).toLocaleString("fr-FR")}</span><small>${T ? " / " + T.kcal.toLocaleString("fr-FR") : ""} kcal</small></div>
    ${T ? `<div class="pbar pbar-lg"><i style="width:${Math.min(100, t.kcal / T.kcal * 100).toFixed(1)}%"></i></div><div class="focus" style="margin:8px 0 0">${t.kcal <= T.kcal ? `Reste <b>${Math.round(T.kcal - t.kcal)} kcal</b>` : `<b>${Math.round(t.kcal - T.kcal)} kcal</b> au-dessus de l'objectif`}</div>` : `<div class="focus" style="margin:6px 0 0">Renseigne ta taille et ton âge plus bas pour calculer tes objectifs.</div>`}
    <div style="margin-top:14px">${barRow("Protéines", t.p, T && T.p, "g")}${barRow("Glucides", t.c, T && T.c, "g")}${barRow("Lipides", t.f, T && T.f, "g")}</div>
  </section>
  ${T && T.p && !t.incomplete ? protBar(t.p, T.p, day) : ""}
  ${day === isoDay() && T && !t.incomplete ? mealIdea(T, t) : ""}
  <div class="daytools">
    <label class="dayskip"><input type="checkbox" data-act="nu-skip" data-d="${day}" ${t.incomplete ? "checked" : ""}><span><b>Journée incomplète</b><small>${t.incomplete ? "Ce jour n'est pas compté dans tes moyennes ni par le coach." : "J'ai oublié des repas : ne pas compter ce jour dans mes moyennes."}</small></span></label>
    <button class="chip" data-act="nu-forgot">+ Repas oublié</button>
  </div>
  <div class="addgrid">
    <label class="addbtn">${I.camera}<span>Photo du plat</span><input type="file" accept="image/*" id="nu-photo" class="sr"></label>
    <button class="addbtn" data-act="nu-scan">${I.barcode}<span>Code-barres</span></button>
    <button class="addbtn" data-act="nu-search">${I.search}<span>Rechercher</span></button>
    <button class="addbtn" data-act="nu-manual">${I.pen}<span>Saisie libre</span></button>
  </div>
  ${(() => { const U = usualMeals(); return U.length ? `<div class="usual"><h3>Tes habituels <small>un appui pour ajouter</small></h3><div class="uscroll">${U.map(x => `<button type="button" class="uchip" data-act="usual" data-id="${x.m.id}" data-slot="${x.slot}"><b>${esc(x.m.name.length > 34 ? x.m.name.slice(0, 32) + "…" : x.m.name)}</b><small>${Math.round(x.m.kcal || 0)} kcal · ${Math.round(x.m.p || 0)} g prot.</small></button>`).join("")}</div></div>` : ""; })()}
  ${waterHTML(day)}`;
  for (const [k, lb] of SLOTS) {
    const ms = mealsOf(day).filter(m => (m.slot || "dej") === k);
    const sk = ms.reduce((a, m) => a + (+m.kcal || 0), 0);
    html += `<div class="sec-title"><h2 class="disp" style="font-size:19px">${lb}</h2><span class="mut" style="font-size:13px">${ms.length ? Math.round(sk) + " kcal" : ""}</span></div>`;
    html += ms.length ? `<div class="card" style="padding:2px 16px">${plates(ms).map(g => g.one ? mealRow(g.one) : plateRow(g.items)).join("")}</div>`
      : `<button class="empty-slot" data-act="nu-search" data-slot="${k}">+ Ajouter</button>`;
  }
  // 7 jours
  if (logged.length) {
    const ak = Math.round(logged.reduce((a, x) => a + x.kcal, 0) / logged.length), ap = Math.round(logged.reduce((a, x) => a + x.p, 0) / logged.length);
    html += `<div class="sec-title"><h2 class="disp">7 derniers jours</h2><span class="mut" style="font-size:13px">${logged.length} jour${logged.length > 1 ? "s" : ""} complet${logged.length > 1 ? "s" : ""}${skipped ? ` · ${skipped} ignoré${skipped > 1 ? "s" : ""}` : ""}</span></div>
    <div class="kgrid" style="grid-template-columns:1fr 1fr"><div class="tile"><b>${ak}<span class="dim" style="font-size:15px"> kcal</span></b><small>moyenne par jour noté${T ? " · objectif " + T.kcal : ""}</small></div>
      <div class="tile"><b>${ap}<span class="dim" style="font-size:15px"> g</span></b><small>protéines par jour${T ? " · objectif " + T.p : ""}</small></div></div>
    <div class="card pad" style="margin-top:10px">${kcalChart(week, T && T.kcal)}</div>`;
  }
  // objectifs
  const N = DB.settings.nutri || {};
  html += `<details class="goals" ${T ? "" : "open"}><summary><span class="disp">Mes objectifs</span><small>${T ? `${T.kcal.toLocaleString("fr-FR")} kcal, ${T.p} g de protéines` : "À renseigner"}</small></summary><div class="card pad">
    ${T && !T.manual ? `<p class="mut" style="font-size:13px;margin:0 0 12px">Calcul : métabolisme de base ${T.bmr} kcal × activité ${N.activity || 1.45} = ${T.tdee} kcal de dépense${T.def ? `, moins ${T.def} kcal pour perdre environ ${fmtKg(r1(T.def * 7 / 7700))} kg par semaine` : ""}. Protéines : ${T.p} g (environ 1,8 g par kg). Poids utilisé : ${fmtKg(r1(T.w))} kg.</p>` : ""}
    <div class="wform" style="grid-template-columns:repeat(3,1fr)">
      <div class="field"><label for="nu-h">Taille cm</label><input id="nu-h" inputmode="numeric" value="${esc(N.height || "")}" placeholder="178"></div>
      <div class="field"><label for="nu-a">Âge</label><input id="nu-a" inputmode="numeric" value="${esc(N.age || "")}" placeholder="30"></div>
      <div class="field"><label for="nu-s">Sexe</label><select id="nu-s"><option value="h" ${N.sex !== "f" ? "selected" : ""}>Homme</option><option value="f" ${N.sex === "f" ? "selected" : ""}>Femme</option></select></div>
    </div>
    <div class="field"><label for="nu-act">Activité</label><select id="nu-act">${[[1.3, "Assis toute la journée + 3 séances"], [1.45, "Un peu actif + 3 séances (recommandé)"], [1.6, "Travail debout / très actif + 3 séances"]].map(([v, l]) => `<option value="${v}" ${(N.activity || 1.45) == v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
    <label class="set-item" style="padding:6px 0 12px;border:0;cursor:pointer"><input type="checkbox" id="nu-man" ${N.mode === "manuel" ? "checked" : ""} style="width:22px;height:22px"><div><b>Fixer mes objectifs moi-même</b></div></label>
    <div class="wform" id="nu-manbox" style="grid-template-columns:repeat(4,1fr);${N.mode === "manuel" ? "" : "display:none"}">
      ${[["kcal", "kcal"], ["p", "Prot. g"], ["c", "Gluc. g"], ["f", "Lip. g"]].map(([k, l]) => `<div class="field"><label for="nu-m${k}">${l}</label><input id="nu-m${k}" inputmode="numeric" value="${esc(N[k] || (T ? T[k] : ""))}"></div>`).join("")}
    </div>
    <button class="btn sec block" data-act="nu-goal">Enregistrer mes objectifs</button>
    <p class="dim" style="font-size:12px;margin:10px 0 0">Repères généraux pour un adulte en bonne santé, pas un avis médical. Valeurs nutritionnelles : table Ciqual 2025 (Anses) et Open Food Facts. Les estimations par photo sont approximatives.</p>
  </div></details>`;
  return html;
}
/* V8.3 · Une photo = une assiette : les aliments reconnus sur une même photo forment une seule ligne du journal.
   Nouveaux repas : champ grp commun. Anciens : aliments photo du même repas enregistrés à quelques secondes d'écart. */
const isPhoto = m => /^(photo|compo)$/.test(m.src || "");
function plates(ms) {
  const out = [], byG = new Map(); let prev = null;
  for (const m of ms) {
    let key = m.grp ? "g:" + m.grp : null; const t = Date.parse(m.updatedAt || "") || 0;
    if (!key && isPhoto(m)) key = prev && Math.abs(t - prev.t) < 4000 ? prev.key : "l:" + m.id;
    if (!key) { out.push({ one: m }); prev = null; continue; }
    let g = byG.get(key); if (!g) { g = { key, items: [] }; byG.set(key, g); out.push(g); }
    g.items.push(m); prev = key[0] === "l" ? { key, t } : null;
  }
  return out.map(g => g.one || g.items.length > 1 ? g : { one: g.items[0] });
}
/* Fixe le groupe d'un ancien plat avant d'en modifier un aliment, pour qu'il reste rangé avec les autres. */
function pinPlate(m) {
  if (m.grp) return; const g = plates(mealsOf(m.date).filter(x => (x.slot || "dej") === (m.slot || "dej"))).find(x => x.items && x.items.includes(m)); if (!g) return;
  const id = uid(); for (const x of g.items) { x.grp = id; if (x !== m) markDirty(x); }
}
const mealRow = m => `<button class="meal" data-act="nu-edit" data-id="${m.id}"><span><b>${esc(m.name)}</b><small>${m.g ? fmtKg(m.g) + " g · " : ""}P ${Math.round(m.p || 0)} · G ${Math.round(m.c || 0)} · L ${Math.round(m.f || 0)}${m.src === "photo" ? " · estimation photo" : m.ing ? ` · ${m.ing.length} ingrédient${m.ing.length > 1 ? "s" : ""}` : ""}${m.conflict ? " · conflit" : ""}</small></span><em>${Math.round(m.kcal || 0)}<small> kcal</small></em></button>`;
const sumM = ms => ms.reduce((a, m) => ({ kcal: a.kcal + (+m.kcal || 0), p: a.p + (+m.p || 0), c: a.c + (+m.c || 0), f: a.f + (+m.f || 0) }), { kcal: 0, p: 0, c: 0, f: 0 });
const PLATE_IC = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
function plateRow(items) {
  const t = sumM(items), names = items.map(m => m.name);
  return `<button class="meal plate" data-act="nu-plate" data-ids="${items.map(m => m.id).join(",")}"><i class="plic">${PLATE_IC}<b>${items.length}</b></i><span><b>Assiette, ${items.length} aliments</b><small>${esc(names.slice(0, 3).join(", "))}${names.length > 3 ? "…" : ""}</small><small>P ${Math.round(t.p)} · G ${Math.round(t.c)} · L ${Math.round(t.f)}</small></span><em>${Math.round(t.kcal)}<small> kcal</small></em></button>`;
}
function plateSheet(ids) {
  const ms = ids.map(id => DB.meals.find(x => x.id === id && !x.deleted)).filter(Boolean); if (!ms.length) return closeSheet();
  const tot = k => { const t = sumM(ms); return `<b>${Math.round(t.kcal * k)} kcal</b><span>${k !== 1 ? `×${fmtKg(k)} · ` : ""}P ${f1(t.p * k)} g · G ${f1(t.c * k)} g · L ${f1(t.f * k)} g</span>`; };
  const ids2 = ms.map(m => m.id).join(",");
  sheet(`<h2 class="disp">Ton assiette</h2><p class="mut">Touche un aliment pour le corriger.</p>
    <div class="card" style="padding:2px 14px;margin-bottom:12px">${ms.map(mealRow).join("")}</div>
    ${multHTML("Multiplier l'assiette")}
    <div class="qres" id="pl-tot">${tot(1)}</div>
    ${slotSelect(ms[0].slot || "dej")}
    <div class="btns"><button class="btn pri" data-act="pl-save" data-ids="${ids2}">Enregistrer</button><button class="btn ghost" data-act="pl-del" data-ids="${ids2}">${I.trash}Supprimer l'assiette</button><button class="btn ghost" data-close>Fermer</button></div>`);
  bindMult(k => { const el = $("#pl-tot"); if (el) el.innerHTML = tot(k); });
}
/* V8.3 · Barre de protéines : chaque tranche de 25 g charge un disque rouge (le disque de 25 kg).
   Les disques se chargent à droite puis à gauche, comme à la salle. Barre pleine = objectif atteint. */
let protLast = null;
function protBar(p, goal, day) {
  const unit = Math.max(25, goal / 8), n = Math.min(8, Math.ceil(goal / unit)), full = p >= goal - .5;
  const k = full ? n : Math.min(n, Math.floor(p / unit)), frac = full ? 0 : Math.min(1, (p - k * unit) / unit);
  const fresh = protLast && protLast.day === day ? protLast.k : k; protLast = { day, k };
  const W = 340, H = 118, cy = 59, pw = 22, gap = 3, cL = 104, cR = 236;
  let s = `<svg class="pbbar ${full ? "full" : ""}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${k} disque${k > 1 ? "s" : ""} sur ${n}">
    <rect x="0" y="${cy - 4}" width="${W}" height="8" rx="2" fill="#9AA0A4"/><rect x="${cL}" y="${cy - 3}" width="${cR - cL}" height="6" fill="#5E646A"/>
    <rect x="${cL}" y="${cy - 16}" width="10" height="32" rx="2" fill="#23272B"/><rect x="${cR - 10}" y="${cy - 16}" width="10" height="32" rx="2" fill="#23272B"/>`;
  for (let i = 0; i < n; i++) {
    const right = i % 2 === 0, j = Math.floor(i / 2), x = right ? cR + 2 + j * (pw + gap) : cL - 2 - pw - j * (pw + gap), y = cy - 50;
    if (i < k) s += `<g class="pp ${i >= fresh ? "new" : ""}" style="--dx:${right ? 90 : -90}px;animation-delay:${(i >= fresh ? 0 : i * .09) + .1}s"><rect x="${x}" y="${y}" width="${pw}" height="100" rx="6" fill="#D52B2B"/><text x="${x + pw / 2}" y="${cy + 4}" text-anchor="middle" transform="rotate(-90 ${x + pw / 2} ${cy})" font-family="Barlow Condensed, sans-serif" font-weight="800" font-size="13" fill="#fff">${Math.round(unit)} g</text></g>`;
    else { s += `<rect x="${x + 1}" y="${y + 1}" width="${pw - 2}" height="98" rx="6" fill="none" stroke="#AEB3B1" stroke-width="2" stroke-dasharray="5 5"/>`;
      if (i === k && frac > .02) s += `<rect class="pfrac" x="${x + 3}" y="${y + 3 + 94 * (1 - frac)}" width="${pw - 6}" height="${94 * frac}" rx="4" fill="#D52B2B" opacity=".35"/>`; }
  }
  s += `</svg>`;
  const left = Math.max(0, Math.round(goal - p)), dl = n - k;
  const txt = full ? "Barre chargée : objectif de protéines atteint." : k === 0 && p < 1 ? `Chaque tranche de ${Math.round(unit)} g de protéines charge un disque. Objectif : ${n} disques.` : `${k} disque${k > 1 ? "s" : ""} sur ${n}. Encore ${left} g, soit ${dl} disque${dl > 1 ? "s" : ""}${frac > .02 ? " (le prochain est entamé)" : ""}.`;
  return `<section class="protbar" id="protbar" data-full="${full && day === isoDay() ? 1 : 0}"><div class="pb-h"><b>Barre de protéines</b><span><em>${Math.round(p)}</em> / ${Math.round(goal)} g</span></div>${s}<p>${esc(txt)}</p></section>`;
}
function protFx() {
  const el = $("#protbar"); if (!el || el.dataset.full !== "1") return;
  let seen = ""; try { seen = localStorage.getItem("mpf.protday") || ""; } catch (e) {}
  if (seen === isoDay()) return;
  try { localStorage.setItem("mpf.protday", isoDay()); } catch (e) {}
  el.classList.add("lift"); buzz([20, 40, 60]); setTimeout(plateRain, 250); toast("Barre de protéines chargée ✓");
}
/* Idée de repas : de quoi combler les protéines restantes sans dépasser les calories du jour. */
const IDEAS = [
  { n: "un skyr nature (150 g)", k: 98, p: 15 }, { n: "150 g de blanc de poulet", k: 165, p: 35 }, { n: "une boîte de thon au naturel (140 g)", k: 160, p: 36 },
  { n: "3 œufs", k: 215, p: 19 }, { n: "200 g de fromage blanc 0 %", k: 94, p: 16 }, { n: "une dose de whey (30 g)", k: 120, p: 24 },
  { n: "150 g de saumon", k: 300, p: 31 }, { n: "200 g de lentilles cuites", k: 230, p: 18 }, { n: "100 g de jambon blanc", k: 110, p: 21 },
  { n: "150 g de steak haché 5 %", k: 190, p: 31 }, { n: "100 g de tofu ferme", k: 145, p: 15 }];
function mealIdea(T, t) {
  const pLeft = Math.round(T.p - t.p), kLeft = Math.round(T.kcal - t.kcal);
  if (pLeft < 15 || kLeft < 120) return "";
  let best = null;
  for (let i = 0; i < IDEAS.length; i++) for (let j = i; j < IDEAS.length; j++) {
    const c = i === j ? [IDEAS[i]] : [IDEAS[i], IDEAS[j]]; const k = c.reduce((a, x) => a + x.k, 0), p = c.reduce((a, x) => a + x.p, 0);
    if (k > kLeft + 60) continue;
    const sc = Math.min(p, pLeft) * 10 - Math.max(0, p - pLeft) * 2 - k / 50 - (c.length - 1) * 4;
    if (!best || sc > best.sc) best = { c, k, p, sc };
  }
  if (!best) return "";
  const after = Math.max(0, pLeft - best.p);
  return `<div class="idea"><small>Il te reste ${pLeft} g de protéines et ${kLeft} kcal</small><p>Idée : ${esc(best.c.map(x => x.n).join(" et "))}. Environ ${best.p} g de protéines pour ${best.k} kcal${after ? `, il t'en manquera encore ${after} g` : ", et ta journée est complète"}.</p></div>`;
}
function kcalChart(week, target) {
  const W = 340, H = 160, pb = 24, pt = 16; const max = Math.max(target || 0, ...week.map(d => d.kcal), 1) * 1.1; const bw = W / week.length;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Calories des 7 derniers jours">`;
  week.forEach((d, i) => { const h = d.kcal ? Math.max(3, (H - pb - pt) * d.kcal / max) : 3; const x = i * bw + 6;
    s += `<rect class="${d.kcal ? "bar" : "bar0"}" x="${x}" y="${H - pb - h}" width="${bw - 12}" height="${h}" rx="4" ${d.incomplete ? 'style="fill:url(#hatch);opacity:.6"' : ""}/>`;
    if (d.incomplete) s += `<text x="${x + (bw - 12) / 2}" y="${H - pb - h - 5}" text-anchor="middle">ignoré</text>`;
    s += `<text x="${x + (bw - 12) / 2}" y="${H - 8}" text-anchor="middle">${parseDay(d.date).toLocaleDateString("fr-FR", { weekday: "short" }).slice(0, 3)}</text>`; });
  if (target) { const y = H - pb - (H - pb - pt) * target / max; s += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="var(--coulee)" stroke-dasharray="5 5" stroke-width="1.5"/><text x="${W}" y="${y - 5}" text-anchor="end" class="lbl">${target} kcal</text>`; }
  return s + "</svg>";
}

/* --- Ajouter : base Ciqual (recherche) --- */
let CIQ = null, ciqP = null;
function loadCiq() { if (CIQ) return Promise.resolve(CIQ); if (!ciqP) ciqP = fetch("ciqual.json?v=" + APP_VERSION).then(r => r.json()).then(d => { d.foods.forEach(f => f.q = normQ(f[1])); CIQ = d; return d; }).catch(e => { ciqP = null; throw e; }); return ciqP; }
const nu = { slot: null, q: "", item: null, photo: null };
function recentFoods() { const seen = new Set(), out = []; for (const m of DB.meals.filter(m => !m.deleted && m.per100).slice().reverse()) { const k = m.name.toLowerCase(); if (seen.has(k)) continue; seen.add(k); out.push(m); if (out.length >= 12) break; } return out; }
function slotSelect(cur) { return `<div class="field"><label for="nu-slot">Repas</label><select id="nu-slot">${SLOTS.map(([k, l]) => `<option value="${k}" ${k === cur ? "selected" : ""}>${l}</option>`).join("")}</select></div>`; }
function searchList() {
  const words = normQ(nu.q).split(/\s+/).filter(Boolean);
  if (!words.length) { const rec = recentFoods(); return rec.length ? `<div class="eyebrow" style="margin:6px 0">Récents</div>` + rec.map(m => `<button class="li pk" data-act="nu-pick-recent" data-id="${m.id}"><span class="t"><b>${esc(m.name)}</b><small>${Math.round(m.per100.kcal)} kcal / 100 g · dernière portion ${m.g ? fmtKg(m.g) + " g" : "–"}</small></span></button>`).join("") : `<p class="mut" style="font-size:14px">Tape un aliment : « riz basmati », « poulet », « banane », « pain complet »…</p>`; }
  if (!CIQ) return `<p class="mut">Chargement de la table des aliments…</p>`;
  const full = normQ(nu.q).trim();
  let list = CIQ.foods.filter(f => words.every(w => f.q.includes(w)));
  list.sort((a, b) => (a.q.startsWith(full) ? 0 : 1) - (b.q.startsWith(full) ? 0 : 1) || a[1].length - b[1].length);
  const total = list.length; list = list.slice(0, 60);
  if (!total) return `<p class="mut" style="font-size:14px">Aucun aliment trouvé. Essaie un autre mot, ou utilise la saisie libre.</p>`;
  return list.map(f => `<button class="li pk" data-act="nu-pick-ciq" data-code="${f[0]}"><span class="t"><b>${esc(f[1])}</b><small>${Math.round(f[3])} kcal · P ${f[4]} · G ${f[5]} · L ${f[6]} pour 100 g</small></span></button>`).join("") + (total > 60 ? `<p class="mut" style="font-size:12px;text-align:center">${total - 60} autres : précise ta recherche.</p>` : "");
}
function openSearch(slot) {
  nu.slot = slot || nu.slot || slotNow(); nu.q = "";
  sheet(`<div class="picker"><div class="pk-head"><h2 class="disp">Ajouter un aliment</h2>
    <input id="nu-q" type="search" placeholder="Rechercher un aliment…" autocomplete="off" aria-label="Rechercher un aliment"></div>
    <div id="nu-list" class="pk-list">${searchList()}</div>
    <div class="pk-foot"><p class="dim" style="font-size:11px;margin:0;text-align:center">3 341 aliments · Table Ciqual 2025 (Anses)</p></div></div>`);
  const q = $("#nu-q"); let tm;
  q.addEventListener("input", () => { clearTimeout(tm); tm = setTimeout(() => { nu.q = q.value; $("#nu-list").innerHTML = searchList(); }, 120); });
  loadCiq().then(() => { const l = $("#nu-list"); if (l && nu.q) l.innerHTML = searchList(); }).catch(() => {});
}
/* fiche quantité commune (Ciqual, code-barres, récents) */
/* Multiplicateur de portions (×½, ×2, ×3 ou n'importe quel nombre) */
const multHTML = (lbl = "Portions") => `<div class="multrow"><span>${lbl}</span><div class="multchips">${[["0.5", "×½"], ["1", "×1"], ["2", "×2"], ["3", "×3"]].map(([v, l]) => `<button type="button" class="chip ${v === "1" ? "on" : ""}" data-mult="${v}">${l}</button>`).join("")}</div>
  <label class="multin">× <input id="nu-mult" inputmode="decimal" value="1" aria-label="Multiplier par"></label></div>`;
const multVal = () => { const v = num(($("#nu-mult") || {}).value); return v > 0 && v <= 50 ? v : 1; };
function bindMult(cb) {
  const inp = $("#nu-mult"); if (!inp) return;
  const sync = () => { const v = multVal(); $$(".sheet [data-mult]").forEach(b => b.classList.toggle("on", +b.dataset.mult === v)); cb && cb(v); };
  $$(".sheet [data-mult]").forEach(b => b.onclick = () => { inp.value = String(b.dataset.mult).replace(".", ","); sync(); });
  inp.addEventListener("input", sync);
}
const multTxt = k => k === 1 ? "" : ` (×${fmtKg(k)})`;
function qtySheet(item) {
  nu.item = item; const g0 = item.g || 100;
  sheet(`<h2 class="disp" style="font-size:24px">${esc(item.name)}</h2><p>${esc(item.sub || "")}${item.per100 ? ` · ${Math.round(item.per100.kcal)} kcal pour 100 g` : ""}</p>
    ${item.img ? `<img src="${esc(item.img)}" alt="" style="max-height:120px;border-radius:12px;margin:0 auto 12px;display:block" class="bw">` : ""}
    <div class="field"><label for="nu-g">Quantité (g)</label><input id="nu-g" inputmode="decimal" value="${g0}"></div>
    <div class="chips" style="margin-bottom:12px">${(item.portions || [50, 100, 150, 200, 250]).map(v => `<button class="chip" data-g="${v}">${v} g</button>`).join("")}</div>
    ${multHTML()}
    <div class="qres" id="nu-res"></div>
    ${slotSelect(nu.slot || slotNow())}
    <div class="btns"><button class="btn pri" data-act="nu-add">Ajouter au journal</button><button class="btn ghost" data-close>Annuler</button></div>`);
  const upd = () => { const k = multVal(), g = (num($("#nu-g").value) || 0) * k; const p = item.per100; $("#nu-res").innerHTML = `<b>${Math.round(p.kcal * g / 100)} kcal</b><span>${k !== 1 ? `${fmtKg(Math.round(g))} g au total · ` : ""}P ${f1(p.p * g / 100)} g · G ${f1(p.c * g / 100)} g · L ${f1(p.f * g / 100)} g</span>`; };
  $("#nu-g").addEventListener("input", upd); $$(".sheet [data-g]").forEach(b => b.onclick = () => { $("#nu-g").value = b.dataset.g; upd(); }); bindMult(upd); upd();
}
function addMeal(o) {
  const m = { id: uid(), date: o.date || nu.day || isoDay(), slot: o.slot || slotNow(), name: o.name, g: o.g || null, kcal: r1(o.kcal), p: r1(o.p), c: r1(o.c), f: r1(o.f), per100: o.per100 || null, src: o.src, ref: o.ref || null };
  if (o.grp) m.grp = o.grp;
  if (o.ing && o.ing.length) m.ing = o.ing.map(x => ({ name: x.name, g: r1(x.g), per100: x.per100, src: x.src || null, ref: x.ref || null }));
  markDirty(m); DB.meals.push(m); return m;
}
/* --- Code-barres : caméra (ZXing) + Open Food Facts --- */
let scanCtl = null;
async function stopScan() { try { if (scanCtl) scanCtl.reset(); } catch (e) {} scanCtl = null; }
function openScan() {
  nu.slot = nu.slot || slotNow();
  sheet(`<h2 class="disp">Code-barres</h2><p>Vise le code-barres du produit. Les valeurs viennent d'Open Food Facts.</p>
    <div class="scanbox"><video id="nu-video" playsinline muted></video><div class="scanline"></div></div>
    <p class="mut" id="nu-scanmsg" style="font-size:13px;margin:8px 0">Démarrage de la caméra…</p>
    <div class="row2"><div class="field" style="margin:0"><label for="nu-ean">Ou tape les chiffres</label><input id="nu-ean" inputmode="numeric" placeholder="3017620422003"></div>
      <button class="btn sec" data-act="nu-ean" style="align-self:end">Chercher</button></div>
    <div class="btns"><button class="btn ghost" data-act="nu-scan-close">Fermer</button></div>`);
  const msg = t => { const el = $("#nu-scanmsg"); if (el) el.textContent = t; };
  (async () => {
    try {
      if (!window.ZXing) await loadScript("vendor/zxing-0.21.3.min.js");
      const Z = window.ZXing; const hints = new Map(); hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]);
      scanCtl = new Z.BrowserMultiFormatReader(hints, 300);
      msg("Vise le code-barres, bien à plat et éclairé.");
      await scanCtl.decodeFromConstraints({ video: { facingMode: "environment" } }, "nu-video", (res) => { if (res && scanCtl) { const code = res.getText(); stopScan(); if (navigator.vibrate) navigator.vibrate(40); lookupOFF(code); } });
    } catch (e) { msg(/NotAllowed|Permission/i.test(String(e && (e.name || e.message))) ? "Accès à la caméra refusé : autorise-le dans Réglages > Safari (ou tape les chiffres)." : "Caméra indisponible ici : tape les chiffres du code-barres."); }
  })();
}
async function lookupOFF(code) {
  code = String(code).replace(/\D/g, ""); if (code.length < 8) { toast("Code-barres invalide."); return; }
  const el = $("#nu-scanmsg"); if (el) el.textContent = "Recherche du produit " + code + "…";
  try {
    const base = window.__mpfOffApi || "https://world.openfoodfacts.org";
    const r = await fetch(`${base}/api/v2/product/${code}.json?fields=product_name,product_name_fr,brands,nutriments,serving_quantity,serving_size,image_front_small_url`);
    const j = await r.json();
    if (!r.ok || j.status !== 1 || !j.product) throw new Error("NF");
    const P = j.product, n = P.nutriments || {};
    const kcal = n["energy-kcal_100g"] != null ? +n["energy-kcal_100g"] : n["energy_100g"] != null ? +n["energy_100g"] / 4.184 : null;
    if (kcal == null) throw new Error("NONUT");
    const name = (P.product_name_fr || P.product_name || "Produit " + code).trim();
    await stopScan();
    qtySheet({ name, sub: [P.brands, "Open Food Facts"].filter(Boolean).join(" · "), img: P.image_front_small_url, per100: { kcal, p: +n.proteins_100g || 0, c: +n.carbohydrates_100g || 0, f: +n.fat_100g || 0 },
      g: +P.serving_quantity || 100, portions: [...new Set([+P.serving_quantity || 0, 30, 50, 100, 150, 200].filter(Boolean))].slice(0, 5), src: "code", ref: code });
  } catch (e) {
    const t = /NF/.test(e.message) ? `Produit ${code} introuvable dans Open Food Facts. Utilise la recherche ou la saisie libre.` : /NONUT/.test(e.message) ? "Ce produit n'a pas de valeurs nutritionnelles dans Open Food Facts. Utilise la saisie libre." : "Recherche impossible (pas de connexion ?).";
    const el2 = $("#nu-scanmsg"); if (el2) el2.textContent = t; else toast(t);
  }
}
/* --- Photo du plat : estimation par Gemini (même clé que le coach) --- */
function resizeImage(file, max = 1024) {
  return new Promise((ok, ko) => { const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => { const s = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c.toDataURL("image/jpeg", 0.8)); };
    img.onerror = () => { URL.revokeObjectURL(url); ko(new Error("IMG")); }; img.src = url; });
}
const PHOTO_PROMPT = `Analyse cette photo de repas. Identifie chaque aliment visible, estime sa quantité en grammes (portion réellement présente dans l'assiette) et ses valeurs nutritionnelles pour cette quantité, en t'appuyant sur des valeurs de référence (table Ciqual). Pense aux matières grasses de cuisson et aux sauces visibles. Si ce n'est pas de la nourriture, renvoie une liste vide. Noms en français, courts.`;
const PHOTO_SCHEMA = { type: "OBJECT", properties: { aliments: { type: "ARRAY", items: { type: "OBJECT", properties: { nom: { type: "STRING" }, grammes: { type: "NUMBER" }, kcal: { type: "NUMBER" }, proteines: { type: "NUMBER" }, glucides: { type: "NUMBER" }, lipides: { type: "NUMBER" } }, required: ["nom", "grammes", "kcal", "proteines", "glucides", "lipides"] } }, commentaire: { type: "STRING" } }, required: ["aliments"] };
async function aiJson(contents, schema, maxTok = 1500) {
  if (!aiKey()) throw new Error("NO_KEY");
  if (!navigator.onLine) throw new Error("OFFLINE");
  let m = await aiModels(); const tried = [];
  let last;
  for (const model of aiOrder(m)) {
    tried.push(model);
    for (let att = 0, off = true; att < 4; att++) {
      const gc = { temperature: 0.2, maxOutputTokens: maxTok, responseMimeType: "application/json", responseSchema: schema }; if (off) gc.thinkingConfig = { thinkingBudget: 0 };
      const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), 45000);
      try {
        const r = await fetch(`${AI_API()}/models/${model}:generateContent`, { method: "POST", headers: { "x-goog-api-key": aiKey(), "Content-Type": "application/json" }, body: JSON.stringify({ contents, generationConfig: gc }), signal: ctrl.signal });
        if (!r.ok) { const e = new Error("AI " + r.status + " " + (await r.text().catch(() => "")).slice(0, 300)); e.status = r.status; throw e; }
        const j = await r.json(); const txt = ((((j.candidates || [])[0] || {}).content || {}).parts || []).filter(p => !p.thought).map(p => p.text || "").join("");
        return JSON.parse(txt.replace(/^```(json)?|```$/g, "").trim());
      } catch (e) {
        last = e.name === "AbortError" ? Object.assign(new Error("SLOW"), { slow: true }) : e;
        if (off && e.status === 400) { off = false; continue; }
        if (aiOverload(e) && att < 1) { await aiWait(1500); continue; } // surcharge : 1 nouvel essai sur ce modèle, puis modèle suivant
        if (e.status === 404) { try { localStorage.removeItem("mpf.aimodel"); } catch (x) {} }
        break;
      } finally { clearTimeout(tm); }
    }
    if (last && !(last.status === 400 || last.status === 429 || last.slow || last.status === 404 || last.status >= 500 || last instanceof SyntaxError)) break;
  }
  if (last) last.tried = tried;
  throw last || new Error("EMPTY");
}
async function analyzePhoto(dataUrl) {
  const o = await aiJson([{ role: "user", parts: [{ inlineData: { mimeType: "image/jpeg", data: dataUrl.split(",")[1] } }, { text: PHOTO_PROMPT }] }], PHOTO_SCHEMA);
  return { items: (o.aliments || []).filter(a => a && a.nom).map(a => ({ name: String(a.nom).slice(0, 80), g: Math.max(1, +a.grammes || 100), kcal: +a.kcal || 0, p: +a.proteines || 0, c: +a.glucides || 0, f: +a.lipides || 0 })), note: o.commentaire || "" };
}
const ING_SCHEMA = { type: "OBJECT", properties: { nom: { type: "STRING" }, kcal: { type: "NUMBER" }, proteines: { type: "NUMBER" }, glucides: { type: "NUMBER" }, lipides: { type: "NUMBER" } }, required: ["nom", "kcal", "proteines", "glucides", "lipides"] };
async function estimateIngredient(text) {
  const o = await aiJson([{ role: "user", parts: [{ text: `Donne les valeurs nutritionnelles moyennes POUR 100 GRAMMES de cet aliment tel qu'on le mange : « ${text} ». Appuie-toi sur la table Ciqual quand c'est possible. Nom court en français.` }] }], ING_SCHEMA, 400);
  return { name: String(o.nom || text).slice(0, 80), per100: { kcal: +o.kcal || 0, p: +o.proteines || 0, c: +o.glucides || 0, f: +o.lipides || 0 } };
}

/* ───── Composition d'un plat : ingrédients + grammes → calories et macros calculées ───── */
const sumIng = ing => ing.reduce((a, x) => { const k = (+x.g || 0) / 100; return { g: a.g + (+x.g || 0), kcal: a.kcal + x.per100.kcal * k, p: a.p + x.per100.p * k, c: a.c + x.per100.c * k, f: a.f + x.per100.f * k }; }, { g: 0, kcal: 0, p: 0, c: 0, f: 0 });
const ingLine = x => { const k = (+x.g || 0) / 100; return `${Math.round(x.per100.kcal * k)} kcal · P ${f1(x.per100.p * k)} · G ${f1(x.per100.c * k)} · L ${f1(x.per100.f * k)}`; };
function openComp(o) { nu.comp = { name: o.name || "", ing: (o.ing || []).map(x => ({ ...x, per100: { ...x.per100 } })), back: o.back, idx: o.idx, mealId: o.mealId, q: "", est: o.est || null }; compSheet(); }
function compList() {
  const c = nu.comp; const words = normQ(c.q).split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  if (!CIQ) return `<p class="mut" style="font-size:13px">Chargement de la table des aliments…</p>`;
  const full = normQ(c.q).trim();
  const list = CIQ.foods.filter(f => words.every(w => f.q.includes(w))).sort((a, b) => (a.q.startsWith(full) ? 0 : 1) - (b.q.startsWith(full) ? 0 : 1) || a[1].length - b[1].length).slice(0, 8);
  return list.map(f => `<button class="li pk" data-act="cp-pick" data-code="${f[0]}"><span class="t"><b>${esc(f[1])}</b><small>${Math.round(f[3])} kcal · P ${f1(f[4])} · G ${f1(f[5])} · L ${f1(f[6])} / 100 g</small></span></button>`).join("")
    + (aiKey() ? `<button class="li pk" data-act="cp-ai"><span class="t"><b>✦ Estimer « ${esc(c.q.trim())} » avec l'IA</b><small>Si l'aliment n'est pas dans la liste</small></span></button>` : (list.length ? "" : `<p class="mut" style="font-size:13px">Aucun aliment trouvé : essaie un autre mot.</p>`));
}
function compSheet() {
  const c = nu.comp; const t = sumIng(c.ing);
  sheet(`<h2 class="disp">Composition</h2>
    <div class="field"><label for="cp-name">Nom du plat</label><input id="cp-name" value="${esc(c.name)}" placeholder="Ex. : Salade de pâtes" autocomplete="off"></div>
    ${c.est && !c.ing.length ? `<p class="dim" style="font-size:12px;margin:0 0 10px">Estimation actuelle : ${Math.round(c.est.kcal)} kcal pour ${Math.round(c.est.g)} g. Ajoute les ingrédients : les valeurs seront recalculées à partir des grammes.</p>` : ""}
    ${c.ing.length ? `<div class="card" style="padding:2px 14px;margin-bottom:12px">${c.ing.map((x, i) => `<div class="pitem"><div><b>${esc(x.name)}</b><small data-cis="${i}">${ingLine(x)}${x.src === "ia" ? " · estimation IA" : ""}</small></div>
      <input inputmode="decimal" value="${Math.round(x.g)}" data-ci="${i}" aria-label="Grammes de ${esc(x.name)}"><span class="mut">g</span><button class="chip" data-act="cp-del" data-i="${i}" aria-label="Retirer">✕</button></div>`).join("")}</div>
    <div class="qres" id="cp-tot"><b>${Math.round(t.kcal)} kcal</b><span>${Math.round(t.g)} g · P ${f1(t.p)} · G ${f1(t.c)} · L ${f1(t.f)}</span></div>` : `<p class="mut" style="font-size:14px">Aucun ingrédient pour l'instant. Exemple pour une salade de pâtes : pâtes cuites 150 g, thon au naturel 60 g, maïs 30 g, mayonnaise 15 g…</p>`}
    <div class="field" style="margin-top:6px"><label for="cp-q">Ajouter un ingrédient</label><input id="cp-q" type="search" placeholder="pâtes cuites, thon, maïs, tomate…" autocomplete="off" value="${esc(c.q)}"></div>
    <div id="cp-list">${compList()}</div>
    <div class="btns"><button class="btn pri" data-act="cp-ok" ${c.ing.length || c.back !== "new" ? "" : "disabled style='opacity:.4'"}>Valider</button><button class="btn ghost" data-act="cp-back">Retour</button></div>`);
  $("#cp-name").addEventListener("input", e => { c.name = e.target.value; });
  const q = $("#cp-q"); let tm;
  q.addEventListener("input", () => { clearTimeout(tm); tm = setTimeout(() => { c.q = q.value; $("#cp-list").innerHTML = compList(); }, 120); });
  if (!CIQ) loadCiq().then(() => { const l = $("#cp-list"); if (l) l.innerHTML = compList(); }).catch(() => {});
  $$(".sheet [data-ci]").forEach(inp => inp.addEventListener("input", () => {
    const i = +inp.dataset.ci, g = num(inp.value); if (!(g >= 0)) return; c.ing[i].g = g;
    const s1 = $(`[data-cis="${i}"]`); if (s1) s1.textContent = ingLine(c.ing[i]);
    const s = sumIng(c.ing); const tt = $("#cp-tot"); if (tt) tt.innerHTML = `<b>${Math.round(s.kcal)} kcal</b><span>${Math.round(s.g)} g · P ${f1(s.p)} · G ${f1(s.c)} · L ${f1(s.f)}</span>`; }));
}
function compDone() {
  const c = nu.comp; const name = (c.name || "").trim() || "Plat";
  const s = sumIng(c.ing); const has = c.ing.length && s.g > 0;
  if (c.back === "photo" || c.back === "new") {
    const P = nu.photo;
    if (c.back === "new") { if (has) P.items.push({ name, g: s.g, kcal: s.kcal, p: s.p, c: s.c, f: s.f, ing: c.ing }); }
    else { const x = P.items[c.idx]; x.name = name; if (has) Object.assign(x, { g: s.g, kcal: s.kcal, p: s.p, c: s.c, f: s.f, ing: c.ing }); }
    nu.comp = null; photoSheet(); return;
  }
  if (c.back === "meal") {
    const m = DB.meals.find(x => x.id === c.mealId); if (!m) { closeSheet(); return; }
    m.name = name;
    if (has) Object.assign(m, { g: r1(s.g), kcal: r1(s.kcal), p: r1(s.p), c: r1(s.c), f: r1(s.f), ing: c.ing, per100: { kcal: s.kcal * 100 / s.g, p: s.p * 100 / s.g, c: s.c * 100 / s.g, f: s.f * 100 / s.g } });
    markDirty(m); saveNow(); nu.comp = null; closeSheet(); render(true); toast("Repas mis à jour ✓");
  }
}
/* Analyse d'une photo avec relances automatiques si Google est saturé (503) : 3 relances espacées (20 s, 45 s, 90 s). */
const PH_WAIT = [20, 45, 90];
let phTimer = null;
function photoRun(round = 0) {
  const P = nu.photo; if (!P || !P.img) return; clearInterval(phTimer); P.round = round; P.err = null; photoSheet("loading");
  const run = P.run = {};
  (async () => {
    try { const res = await analyzePhoto(P.img); if (P.run !== run || !$(".sheet-bg")) return; P.items = res.items; P.note = res.note; photoSheet(); }
    catch (e) {
      if (P.run !== run || !$(".sheet-bg")) return;
      P.err = aiErr(e); P.tried = e.tried || null;
      if ((aiOverload(e) || e.slow) && round < PH_WAIT.length) {
        let left = PH_WAIT[round]; photoSheet("wait", left);
        phTimer = setInterval(() => { if (P.run !== run || !$("#ph-left")) { clearInterval(phTimer); return; } left--; if (left <= 0) { clearInterval(phTimer); photoRun(round + 1); } else $("#ph-left").textContent = left; }, 1000);
      } else photoSheet("error");
    }
  })();
}
function photoSheet(state, left) {
  const P = nu.photo;
  if (state === "loading") return sheet(`<h2 class="disp">Analyse du plat</h2>${P && P.img ? `<img src="${P.img}" alt="" class="photo-prev">` : ""}<p class="typing">${P && P.round ? `Nouvel essai (${P.round}/${PH_WAIT.length})…` : "Le coach identifie les aliments et estime les portions…"}</p><div class="btns"><button class="btn ghost" data-close>Annuler</button></div>`);
  if (state === "wait") return sheet(`<h2 class="disp">Google est saturé</h2>${P.img ? `<img src="${P.img}" alt="" class="photo-prev">` : ""}<p>Les serveurs de Google sont débordés en ce moment (ce n'est pas ta clé). L'appli réessaie toute seule dans <b id="ph-left">${left}</b> s — garde cette fenêtre ouverte.</p>
    <div class="btns"><button class="btn pri" data-act="nu-pretry">Réessayer maintenant</button><button class="btn sec" data-act="nu-pnew">Composer mon plat moi-même</button><button class="btn ghost" data-close>Annuler</button></div>`);
  if (state === "error") return sheet(`<h2 class="disp">Analyse impossible</h2><p>${esc(P.err)}</p><div class="btns">${!aiKey() ? `<a class="btn pri" href="#/coach" data-close>Activer ma clé Gemini (Coach)</a>` : P.img ? `<button class="btn pri" data-act="nu-pretry">Réessayer avec la même photo</button><button class="btn sec" data-act="nu-pnew">Composer mon plat moi-même</button>` : ""}<button class="btn sec" data-act="nu-search">Rechercher les aliments</button><button class="btn ghost" data-close>Fermer</button></div>${P.tried ? `<p class="dim" style="font-size:11px;margin:10px 0 0">Modèles essayés : ${esc(P.tried.join(", "))}</p>` : ""}`);
  const it = P.items;
  const tot = it.reduce((a, x) => ({ kcal: a.kcal + x.kcal, p: a.p + x.p, c: a.c + x.c, f: a.f + x.f }), { kcal: 0, p: 0, c: 0, f: 0 });
  sheet(`<h2 class="disp">Ton assiette</h2>${P.img ? `<img src="${P.img}" alt="" class="photo-prev">` : ""}
    ${it.length ? `<p>Estimation à vérifier : corrige les grammes si besoin, les valeurs suivent.</p>
    <div class="card" style="padding:2px 14px;margin-bottom:12px">${it.map((x, i) => `<div class="pitem"><div><b>${esc(x.name)}</b><small data-pis="${i}">${Math.round(x.kcal)} kcal · P ${f1(x.p)} · G ${f1(x.c)} · L ${f1(x.f)}</small>
        <button class="linkbtn" data-act="nu-pcomp" data-i="${i}">${x.ing ? `✎ ${x.ing.length} ingrédient${x.ing.length > 1 ? "s" : ""} · modifier` : "✎ Modifier / détailler les ingrédients"}</button></div>
      <input inputmode="decimal" value="${Math.round(x.g)}" data-pi="${i}" aria-label="Grammes de ${esc(x.name)}"><span class="mut">g</span><button class="chip" data-act="nu-pdel" data-i="${i}" aria-label="Retirer">✕</button></div>`).join("")}
      <button class="linkbtn" style="padding:12px 0" data-act="nu-pnew">+ Ajouter un aliment oublié</button></div>
    ${multHTML("Nombre d'assiettes")}
    <div class="qres" id="nu-ptot"><b>${Math.round(tot.kcal)} kcal</b><span>P ${f1(tot.p)} g · G ${f1(tot.c)} g · L ${f1(tot.f)} g</span></div>
    ${P.note ? `<p class="dim" style="font-size:12px">${esc(P.note)}</p>` : ""}
    ${slotSelect(nu.slot || slotNow())}
    <div class="btns"><button class="btn pri" data-act="nu-padd">Ajouter au journal</button><button class="btn ghost" data-close>Annuler</button></div>`
    : `<p>Aucun aliment reconnu sur cette photo. Essaie une photo prise du dessus, bien éclairée, ou indique toi-même ce qu'il y a dans l'assiette.</p><div class="btns"><button class="btn pri" data-act="nu-pnew">Composer mon plat</button><button class="btn sec" data-act="nu-search">Rechercher les aliments</button><button class="btn ghost" data-close>Fermer</button></div>`}`);
  $$(".sheet [data-pi]").forEach(inp => inp.addEventListener("input", () => {
    const i = +inp.dataset.pi, x = P.items[i], g = num(inp.value); if (!(g > 0)) return; const k = g / x.g;
    Object.assign(x, { g, kcal: x.kcal * k, p: x.p * k, c: x.c * k, f: x.f * k }); if (x.ing) x.ing.forEach(y => { y.g = y.g * k; });
    const s1 = $(`[data-pis="${i}"]`); if (s1) s1.textContent = `${Math.round(x.kcal)} kcal · P ${f1(x.p)} · G ${f1(x.c)} · L ${f1(x.f)}`;
    photoTot(); }));
  bindMult(photoTot); photoTot();
}
function photoTot() {
  const P = nu.photo; if (!P || !P.items) return; const k = multVal();
  const t = P.items.reduce((a, y) => ({ kcal: a.kcal + y.kcal * k, p: a.p + y.p * k, c: a.c + y.c * k, f: a.f + y.f * k }), { kcal: 0, p: 0, c: 0, f: 0 });
  const tt = $("#nu-ptot"); if (tt) tt.innerHTML = `<b>${Math.round(t.kcal)} kcal</b><span>${k !== 1 ? `×${fmtKg(k)} · ` : ""}P ${f1(t.p)} g · G ${f1(t.c)} g · L ${f1(t.f)} g</span>`;
}
function editMealSheet(m) {
  sheet(`<h2 class="disp" style="font-size:24px">${esc(m.name)}</h2><p>${Math.round(m.kcal)} kcal · P ${f1(m.p)} · G ${f1(m.c)} · L ${f1(m.f)}${m.src === "photo" ? " · estimation photo" : ""}</p>
    ${m.per100 || m.g ? `<div class="field"><label for="nu-eg">Quantité (g)</label><input id="nu-eg" inputmode="decimal" value="${m.g || 100}"></div>` : `<div class="field"><label for="nu-ek">Calories</label><input id="nu-ek" inputmode="numeric" value="${Math.round(m.kcal)}"></div>`}
    ${multHTML("Multiplier ce repas")}
    <div class="qres" id="nu-eres" hidden></div>
    <button class="btn sec block" style="margin-bottom:12px" data-act="nu-mcomp" data-id="${m.id}">${m.ing ? `✎ Ingrédients (${m.ing.length})` : "✎ Modifier / détailler les ingrédients"}</button>
    ${m.ing ? `<p class="dim" style="font-size:12px;margin:-4px 0 12px">${m.ing.map(x => `${esc(x.name)} ${Math.round(x.g)} g`).join(" · ")}</p>` : ""}
    ${slotSelect(m.slot)}
    <div class="btns"><button class="btn pri" data-act="nu-esave" data-id="${m.id}">Enregistrer</button><button class="btn ghost" data-act="nu-del" data-id="${m.id}">${I.trash}Supprimer</button><button class="btn ghost" data-close>Annuler</button></div>`);
  bindMult(k => { const el = $("#nu-eres"); if (!el) return; el.hidden = k === 1; el.innerHTML = `<b>${Math.round(m.kcal * k)} kcal</b><span>×${fmtKg(k)} · P ${f1(m.p * k)} · G ${f1(m.c * k)} · L ${f1(m.f * k)}</span>`; });
}
function forgotSheet() {
  sheet(`<h2 class="disp">Repas oublié</h2><p>Tu ne te souviens pas exactement ? Choisis une estimation : elle sera notée « repas oublié (estimation) ». Tu peux aussi plutôt marquer la journée comme incomplète.</p>
    <div class="forgot">${[["Léger", "salade, sandwich, yaourt…", 400, 20, 45, 14], ["Normal", "assiette classique", 650, 35, 70, 22], ["Copieux", "fast-food, resto, plat en sauce", 950, 40, 95, 42]].map(([l, d, k, p, c, f]) => `<button class="forgotbtn" data-act="nu-forgot-add" data-k="${k}" data-p="${p}" data-c="${c}" data-f="${f}" data-l="${l}"><b>${l}</b><small>${d}</small><em>≈ ${k} kcal</em></button>`).join("")}</div>
    ${slotSelect(nu.slot || slotNow())}
    <div class="btns"><button class="btn sec" data-act="nu-manual">Je connais les calories (saisie libre)</button><button class="btn ghost" data-close>Annuler</button></div>`);
}
function manualPreview() {
  const k = multVal(), el = $("#nu-mres"); if (!el) return; const v = x => (num($("#nu-m-" + x).value) || 0) * k;
  el.hidden = !(num($("#nu-m-k").value) > 0); el.innerHTML = `<b>${Math.round(v("k"))} kcal</b><span>${k !== 1 ? `${fmtKg(k)} portions · ` : ""}P ${f1(v("p"))} · G ${f1(v("c"))} · L ${f1(v("f"))}</span>`;
}
function manualSheet() {
  sheet(`<h2 class="disp">Saisie libre</h2><p>Pour un plat dont tu connais les valeurs (étiquette, restaurant, appli…).</p>
    <div class="field"><label for="nu-mn">Nom</label><input id="nu-mn" placeholder="Ex. : Bowl poulet riz" autocomplete="off"></div>
    <p class="dim" style="font-size:12px;margin:0 0 6px">Valeurs pour <b>une</b> portion :</p>
    <div class="wform" style="grid-template-columns:repeat(4,1fr)">${[["k", "kcal"], ["p", "Prot. g"], ["c", "Gluc. g"], ["f", "Lip. g"]].map(([k, l]) => `<div class="field"><label for="nu-m-${k}">${l}</label><input id="nu-m-${k}" inputmode="decimal"></div>`).join("")}</div>
    ${multHTML("Nombre de portions")}
    <div class="qres" id="nu-mres" hidden></div>
    ${slotSelect(nu.slot || slotNow())}
    <div class="btns"><button class="btn pri" data-act="nu-madd">Ajouter au journal</button><button class="btn ghost" data-close>Annuler</button></div>`);
  bindMult(manualPreview); $$(".sheet .wform input").forEach(i => i.addEventListener("input", manualPreview));
}

/* ───────────── Poids ───────────── */
function vWeight(range) {
  const st = wgStats(); const goal = num(DB.settings.goalKg) || 77;
  const lastE = wgLive().slice(-1)[0];
  const today = DB.weights.find(x => !x.deleted && x.date === isoDay());
  let html = `<header class="top"><div><div class="eyebrow">Objectif ${fmtKg(goal)} kg</div><h1 class="disp" style="margin-top:6px">Poids</h1></div>${syncBadge(true)}</header>${nutriSeg("poids")}
  <div class="card pad">
    <div class="eyebrow" style="margin-bottom:10px">${today ? "Pesée du jour (modifier)" : "Nouvelle pesée"}</div>
    <div class="wform">
      <div class="field"><label for="wg-kg">Poids kg</label><input id="wg-kg" inputmode="decimal" autocomplete="off" value="${today ? esc(String(today.kg).replace(".", ",")) : ""}" placeholder="${lastE ? esc(String(lastE.kg).replace(".", ",")) : "85,0"}"></div>
      <div class="field"><label for="wg-date">Date</label><input id="wg-date" type="date" value="${isoDay()}" max="${isoDay()}"></div>
      <div class="field"><label for="wg-waist">Tour de taille</label><input id="wg-waist" inputmode="decimal" autocomplete="off" value="${today && today.waist ? esc(String(today.waist).replace(".", ",")) : ""}" placeholder="cm, option."></div>
    </div>
    <div class="errmsg" id="wg-err" style="margin:0 0 10px" hidden></div>
    <button class="btn pri block" data-act="wsave">Enregistrer la pesée</button>
  </div>`;
  if (!st) return html + `<div class="card empty" style="margin-top:14px"><div class="disp">Point de départ</div>Note ton poids aujourd'hui : l'appli calculera ta tendance, le reste à perdre jusqu'à ${fmtKg(goal)} kg et une date d'arrivée estimée.</div>` + weightTips() + weightSettings();
  const r = range === "30" ? 30 : range === "tout" ? 99999 : 90;
  const lastDay = dayNum(st.daily[st.daily.length - 1].date);
  const idx = [...st.daily.keys()].filter(i => dayNum(st.daily[i].date) > lastDay - r);
  const pts = idx.map(i => ({ x: st.daily[i].date, y: num(st.daily[i].kg) }));
  const avg = idx.map(i => ({ x: st.daily[i].date, y: Math.round(wgAvg(st.daily, i) * 100) / 100 }));
  const fast = st.slope != null && st.slope < -1;
  const odd = wgLive().filter(x => waistOdd(x.waist));
  if (odd.length) html += `<div class="note-box oddw" style="margin-top:14px"><b>Tour de taille à vérifier</b><p>${odd.map(x => `${fmtKg(num(x.waist))} cm le ${esc(fmtShort(x.date))}`).join(", ")} : ça ressemble à ta taille (hauteur), pas à ton tour de ventre.</p><button class="btn sec sm" data-act="wfixwaist">Effacer ${odd.length > 1 ? "ces valeurs" : "cette valeur"}</button></div>`;
  html += `
  <section class="hero" style="margin-top:14px">
    <div class="eyebrow">Moyenne 7 jours</div>
    <div class="wbig disp">${fmtKg(Math.round(st.cur * 10) / 10)}<small> kg</small></div>
    <div class="focus" style="margin:4px 0 14px">${st.wk != null ? `<span class="tag">${st.wk <= 0 ? "−" : "+"}${fmtKg(Math.abs(Math.round(st.wk * 10) / 10))} kg</span> en 7 jours · ` : ""}dernière pesée ${fmtKg(st.last)} kg le ${esc(fmtShort(st.daily[st.daily.length - 1].date))}</div>
    <div class="pbar pbar-lg"><i style="width:${st.pct.toFixed(1)}%"></i></div>
    <div class="pscale"><span>${fmtKg(st.start)} kg<small>départ</small></span><b>${Math.round(st.pct)} %</b><span style="text-align:right">${fmtKg(goal)} kg<small>objectif</small></span></div>
  </section>
  <div class="kgrid" style="margin-top:12px">
    <div class="tile"><b>${st.left > 0.05 ? fmtKg(Math.round(st.left * 10) / 10) : "0"}<span class="dim" style="font-size:15px"> kg</span></b><small>${st.left > 0.05 ? "restants jusqu'à " + fmtKg(goal) + " kg" : "objectif atteint ✓"}</small></div>
    <div class="tile"><b>${st.slope == null ? "–" : (st.slope <= 0 ? "−" : "+") + fmtKg(Math.abs(Math.round(st.slope * 10) / 10))}<span class="dim" style="font-size:15px">${st.slope == null ? "" : " kg"}</span></b><small>${st.slope == null ? "tendance : 7 jours de pesées nécessaires" : "par semaine (tendance 4 sem.)"}</small></div>
    <div class="tile"><b style="font-size:24px">${st.eta ? esc(st.eta.toLocaleDateString("fr-FR", { month: "short", year: "numeric" })) : "–"}</b><small>${st.eta ? "arrivée estimée à ce rythme" : st.left <= 0.05 ? "objectif atteint" : "date estimée : tendance à la baisse nécessaire"}</small></div>
    <div class="tile"><b>${st.lost >= 0 ? "−" : "+"}${fmtKg(Math.abs(Math.round(st.lost * 10) / 10))}<span class="dim" style="font-size:15px"> kg</span></b><small>depuis le départ</small></div>
    <div class="tile"><b>${fmtKg(st.low)}<span class="dim" style="font-size:15px"> kg</span></b><small>pesée la plus basse</small></div>
    <div class="tile"><b>${st.daily.length}</b><small>pesées</small></div>
  </div>
  ${fast ? `<div class="note-box" style="margin-top:12px">Tu perds plus de 1 kg par semaine. Un rythme de 0,4 à 0,8 kg par semaine aide à garder ton muscle et ta force : n'hésite pas à manger un peu plus, surtout des protéines.</div>` : ""}
  <div class="sec-title"><h2 class="disp">Courbe</h2></div>
  <div class="card pad">
    <div class="chips" style="margin-bottom:12px">${[["30", "30 j"], ["90", "90 j"], ["tout", "Tout"]].map(([k, l]) => `<button class="chip ${(range || "90") === k ? "on" : ""}" data-go="#/poids/${k}">${l}</button>`).join("")}</div>
    ${pts.length > 1 ? lineChart(pts, "kg", { goal, avg, time: true }) : `<p class="mut" style="margin:0">La courbe apparaît dès la 2e pesée.</p>`}
    <p class="mut" style="font-size:12px;margin:10px 0 0">Points gris : pesées · trait blanc : moyenne sur 7 jours · pointillés : objectif.</p>
  </div>
  <div class="sec-title"><h2 class="disp">Pesées</h2></div>
  <div class="card" style="padding:4px 16px">${wgLive().slice(-12).reverse().map(x => `<div class="pr pr3"><span>${esc(fmtDay(x.date, { weekday: "short", day: "numeric", month: "short" }))}${x.conflict ? '<span class="badge">conflit</span>' : ""}</span><b>${fmtKg(num(x.kg))} kg${x.waist ? `<small class="mut" style="font-weight:500"> · ${fmtKg(num(x.waist))} cm</small>` : ""}</b><button class="chip" data-act="wdel" data-id="${x.id}" aria-label="Supprimer cette pesée">✕</button></div>`).join("")}</div>`;
  return html + weightTips() + weightSettings();
}
const weightTips = () => `<div class="note-box" style="margin-top:14px">Pèse-toi le matin, à jeun, après être passé aux toilettes. Le poids du jour varie de ±1 kg (eau, sel, glucides) : regarde la moyenne sur 7 jours, pas le chiffre du jour.</div>`;
const weightSettings = () => `<div class="sec-title"><h2 class="disp">Réglages</h2></div>
  <div class="card pad"><div class="wform" style="grid-template-columns:1fr 1fr">
    <div class="field"><label for="wg-goal">Objectif (kg)</label><input id="wg-goal" inputmode="decimal" value="${esc(String(DB.settings.goalKg ?? 77).replace(".", ","))}"></div>
    <div class="field"><label for="wg-start">Départ (kg)</label><input id="wg-start" inputmode="decimal" value="${DB.settings.startKg ? esc(String(DB.settings.startKg).replace(".", ",")) : ""}" placeholder="1re pesée"></div>
  </div><button class="btn sec block" data-act="wgoal">Enregistrer</button></div>`;
function saveWeight() {
  const kg = num($("#wg-kg").value || ""), date = $("#wg-date").value, waist = num($("#wg-waist").value || "");
  const err = $("#wg-err"); const fail = m => { err.hidden = false; err.textContent = "⚠ " + m; };
  if (kg == null || Number.isNaN(kg) || kg < 30 || kg > 250) return fail("Indique ton poids en kg (ex. 84,6).");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > isoDay()) return fail("Date invalide.");
  if (waist != null && (Number.isNaN(waist) || waist < 40 || waist > 200)) return fail("Tour de taille invalide (en cm).");
  if (waist != null && waistOdd(waist)) return fail(`${fmtKg(waist)} cm, c'est sans doute ta taille (hauteur). Ici, c'est le tour de ventre mesuré au nombril, souvent entre 70 et 120 cm. Laisse vide si tu ne l'as pas mesuré.`);
  const ex = DB.weights.find(x => !x.deleted && x.date === date);
  if (ex) { const old = { kg: ex.kg, waist: ex.waist }; ex.kg = Math.round(kg * 100) / 100; ex.waist = waist; markDirty(ex); saveNow(); render();
    toast("Pesée du " + fmtShort(date) + " mise à jour", () => { ex.kg = old.kg; ex.waist = old.waist; markDirty(ex); saveNow(); render(); }); return; }
  const rec = { id: uid(), date, kg: Math.round(kg * 100) / 100, waist };
  markDirty(rec); DB.weights.push(rec);
  if (!DB.settings.startKg && wgLive().length === 1) { DB.settings.startKg = rec.kg; DB.settings.profileUpdatedAt = new Date().toISOString(); DB.settings.profileDirty = true; }
  saveNow(); render(); toast("Pesée enregistrée ✓");
}
/* ───────────── Réglages & sauvegardes ───────────── */
function vSettings() {
  const del = DB.workouts.filter(w => w.deleted);
  return `<header class="top"><button class="back" data-go="#/">${I.back}Accueil</button></header>
    <h1 class="disp" style="font-size:40px;margin-bottom:6px">Réglages</h1>
    <p class="mut" style="font-size:14px;margin:0 0 18px">${live().length} séance(s) et ${wgLive().length} pesée(s) dans <b>ce navigateur</b> (${esc(location.host || "fichier local")})${storageOK ? "" : " — ⚠ stockage indisponible"}.</p>
    <div class="card">
      <button class="set-item" data-act="export">${I.dl}<div><b>Exporter une sauvegarde</b><small>Fichier .json avec tout ton historique. À faire régulièrement.</small></div></button>
      <label class="set-item" style="cursor:pointer">${I.ul}<div><b>Importer une sauvegarde</b><small>Fusionne sans doublon (V5 ou ancien fichier V4).</small></div><input type="file" accept="application/json,.json" id="imp" class="sr"></label>
      <label class="set-item" style="cursor:pointer"><span style="width:22px"></span><div><b>Minuteur de repos automatique</b><small>Se lance quand tu valides une série.</small></div>
        <input type="checkbox" id="autorest" ${DB.settings.autoRest ? "checked" : ""} style="width:24px;height:24px"></label>
    </div>
    <div class="sec-title" id="rappels"><h2 class="disp">Rappels</h2></div>
    ${notifPanel()}
    <div class="sec-title"><h2 class="disp">Synchronisation</h2>${syncBadge(true)}</div>
    ${syncPanel()}
    ${del.length ? `<div class="sec-title"><h2 class="disp">Corbeille</h2></div><div class="card" style="padding:4px 16px">${del.map(w => `<div class="pr"><span>${esc(sesOf(w.session).nom)} · ${esc(fmtShort(w.date))}</span><button class="chip" data-act="restore" data-id="${w.id}">Restaurer</button></div>`).join("")}</div>` : ""}
    <div class="sec-title"><h2 class="disp">Zone sensible</h2></div>
    <button class="btn ghost block" data-act="wipe">${I.trash}Tout effacer de ce navigateur</button>
    <div class="credits">
      Version ${APP_VERSION}. <button class="chip" data-act="check-update" style="height:24px">Vérifier les mises à jour</button>${localStorage.getItem("mpf.backup.v5") ? ` <button class="chip" data-act="dl-backup" style="height:24px">Copie de sécurité V5</button>` : ""}<br>
      Photos : <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noopener">free-exercise-db</a> (dédiées au domaine public, licence Unlicense), converties en noir et blanc.<br>
      Synchronisation : <a href="https://github.com/supabase/supabase-js" target="_blank" rel="noopener">supabase-js</a> (licence MIT).<br>
      Planches anatomiques : tracés de <a href="https://github.com/HichamELBSI/react-native-body-highlighter" target="_blank" rel="noopener">react-native-body-highlighter</a> (licence MIT, © 2022 ELABBASSI Hicham), recolorés.<br>Police : Barlow (licence SIL Open Font).<br>
      Les conseils ne remplacent pas l'avis d'un coach ou d'un professionnel de santé.
    </div>`;
}
function doExport() {
  const data = { app: "mon-programme-fitness", version: 6, exportedAt: new Date().toISOString(), workouts: DB.workouts, weights: DB.weights, meals: DB.meals, settings: DB.settings, draft: DB.draft };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob); const a = document.createElement("a");
  a.href = url; a.download = `programme-fitness-${isoDay()}.json`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast("Sauvegarde exportée ✓");
}
function fingerprint(w) { return [w.session, w.date, JSON.stringify(w.entries)].join("|"); }
function mergeWorkouts(list) {
  let added = 0, updated = 0, skipped = 0;
  const fps = new Set(DB.workouts.map(fingerprint));
  for (const w0 of list) {
    if (!w0 || !w0.id || !w0.entries || !(SES[w0.session] || w0.session === "L")) { skipped++; continue; }
    const w = { ...w0 }; delete w.syncedAt; delete w._v;
    const i = DB.workouts.findIndex(x => x.id === w.id);
    if (i >= 0) { if ((w.updatedAt || "") > (DB.workouts[i].updatedAt || "")) { const keep = DB.workouts[i].syncedAt; DB.workouts[i] = w; w.syncedAt = keep; w.dirty = true; w._v = 1; updated++; } else skipped++; }
    else if (fps.has(fingerprint(w))) skipped++;
    else { w.dirty = true; w._v = 1; DB.workouts.push(w); fps.add(fingerprint(w)); added++; }
  }
  return { added, updated, skipped };
}
function mergeWeights(list) {
  let added = 0, updated = 0, skipped = 0;
  for (const x0 of list || []) {
    if (!x0 || !x0.id || !x0.date || !(num(x0.kg) > 0)) { skipped++; continue; }
    const x = { ...x0 }; delete x.syncedAt; delete x._v;
    const i = DB.weights.findIndex(y => y.id === x.id);
    if (i >= 0) { if ((x.updatedAt || "") > (DB.weights[i].updatedAt || "")) { const keep = DB.weights[i].syncedAt; DB.weights[i] = x; x.syncedAt = keep; x.dirty = true; x._v = 1; updated++; } else skipped++; }
    else if (DB.weights.some(y => !y.deleted && y.date === x.date && num(y.kg) === num(x.kg))) skipped++;
    else { x.dirty = true; x._v = 1; DB.weights.push(x); added++; }
  }
  return { added, updated, skipped };
}
function fromV4(d) {
  // V4 : 18 exercices × 3 séries × [kg, reps], dans l'ordre d'affichage.
  const out = [], now = new Date().toISOString();
  for (const s of ["A", "B", "C"]) {
    const entries = {}; let any = false;
    EX.forEach((e, ei) => {
      if (e.s !== s) return;
      const sets = [0, 1, 2].map(k => {
        const kg = String(d.entries[ei * 6 + k * 2] || "").replace(",", ".").trim(), reps = String(d.entries[ei * 6 + k * 2 + 1] || "").trim();
        if (kg || reps) any = true;
        return { kg, reps, done: !!reps && !Number.isNaN(num(reps)) };
      });
      entries[e.id] = { sets, note: "" };
    });
    if (any) out.push({ id: uid(), session: s, date: (d.date || now).slice(0, 10), startedAt: now, finishedAt: now, updatedAt: now, status: "done", rev: 1, entries, cardio: {}, note: "Importé depuis l'ancienne version (V4).", importedFrom: "v4" });
  }
  return out;
}
function doImport(file) {
  const r = new FileReader();
  r.onload = () => {
    try {
      const d = JSON.parse(r.result);
      let res;
      if (Array.isArray(d.workouts)) { res = mergeWorkouts(d.workouts); const r2 = mergeWeights(d.weights); res.added += r2.added; res.updated += r2.updated; res.skipped += r2.skipped;
        for (const m of (d.meals || [])) { if (!m || !m.id || !m.date) continue; const i = DB.meals.findIndex(x => x.id === m.id); if (i < 0) { DB.meals.push({ ...m, dirty: true, _v: 1, syncedAt: undefined }); res.added++; } else if ((m.updatedAt || "") > (DB.meals[i].updatedAt || "")) { DB.meals[i] = { ...m, dirty: true, _v: 1 }; res.updated++; } else res.skipped++; }
        if (d.settings && d.settings.goalKg && (!DB.settings.profileUpdatedAt || (d.settings.profileUpdatedAt || "") > DB.settings.profileUpdatedAt)) { DB.settings.goalKg = d.settings.goalKg; DB.settings.startKg = d.settings.startKg ?? DB.settings.startKg; DB.settings.profileUpdatedAt = d.settings.profileUpdatedAt || new Date().toISOString(); DB.settings.profileDirty = true; } }
      else if (Array.isArray(d.entries)) res = mergeWorkouts(fromV4(d));
      else throw new Error("format");
      saveNow(); render(); scheduleSync();
      toast(`Import : ${res.added} ajoutée(s), ${res.updated} mise(s) à jour, ${res.skipped} ignorée(s)`);
    } catch (e) { toast("Fichier non reconnu : choisis un export .json de l'application."); }
  };
  r.readAsText(file);
}

/* ───────────── Synchronisation (Supabase) ─────────────
   Principe : chaque appareil garde tout en local. Quand tu es connecté :
   1) on récupère ce qui a changé dans ton compte depuis la dernière fois ;
   2) on envoie ce qui a changé ici.
   Si la même séance a été modifiée des deux côtés, on garde les DEUX versions
   (la tienne est marquée « conflit ») : rien n'est écrasé en silence. */
const CFG = window.MPF_CONFIG || {};
const syncCfg = () => { const u = (CFG.supabaseUrl || DB.sync.url || "").trim(), k = (CFG.supabaseKey || DB.sync.key || "").trim(); return u && k ? { u, k } : null; };
let SB = null, syncing = false, syncT = null, lastVisSync = 0;
const loadScript = src => new Promise((ok, ko) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => ko(new Error("script")); document.head.appendChild(s); });
/* --- Variante GitHub : un fichier JSON dans un dépôt PRIVÉ, écrit avec un jeton limité à ce dépôt.
   Le jeton reste sur l'appareil (jamais dans le code, jamais dans les exports). --- */
const GH_DEFAULT_REPO = "adjaoudicherif86-glitch/mon-programme-fitness-data";
const ghToken = () => { try { return localStorage.getItem("mpf.ghtoken") || ""; } catch (e) { return ""; } };
const ghCfg = () => { const t = ghToken().trim(); return t ? { token: t, repo: (DB.sync.ghRepo || GH_DEFAULT_REPO).trim(), path: "carnet.json" } : null; };
const syncOn = () => !!(window.__mpfFakeRemote || ghCfg() || syncCfg());
function ghRemote(c) {
  const API = window.__mpfGhApi || "https://api.github.com";
  const H = { Authorization: "Bearer " + c.token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  const url = `${API}/repos/${c.repo}/contents/${c.path}`;
  let doc = null, sha = null, changed = false;
  const fail = async r => { const e = new Error("GH " + r.status + " " + (await r.text().catch(() => "")).slice(0, 140)); e.status = r.status; return e; };
  const b64d = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), ch => ch.charCodeAt(0)));
  const b64e = s => { const by = new TextEncoder().encode(s); let bin = ""; for (let i = 0; i < by.length; i += 0x8000) bin += String.fromCharCode(...by.subarray(i, i + 0x8000)); return btoa(bin); };
  return {
    kind: "github",
    async user() { return { id: "gh:" + c.repo.toLowerCase(), email: c.repo }; },
    async check() {
      const r = await fetch(`${API}/repos/${c.repo}`, { headers: H, cache: "no-store" });
      if (!r.ok) throw await fail(r);
      const j = await r.json();
      if (!j.private) { const e = new Error("PUBLIC_REPO"); throw e; }
      if (j.permissions && j.permissions.push === false) { const e = new Error("NO_WRITE"); throw e; }
      return j;
    },
    async begin() {
      changed = false;
      const r = await fetch(url, { headers: H, cache: "no-store" });
      if (r.status === 404) { doc = { app: "mon-programme-fitness", format: 1, workouts: [], weights: [], profil: null }; sha = null; return; }
      if (!r.ok) throw await fail(r);
      const j = await r.json(); sha = j.sha;
      let txt;
      if (j.content && j.encoding === "base64") txt = b64d(j.content);
      else { const r2 = await fetch(url, { headers: { ...H, Accept: "application/vnd.github.raw+json" }, cache: "no-store" }); if (!r2.ok) throw await fail(r2); txt = await r2.text(); }
      doc = JSON.parse(txt || "{}"); doc.workouts = doc.workouts || []; doc.weights = doc.weights || []; doc.profil = doc.profil || null;
    },
    async select(t) { if (t === "profil") return doc.profil ? [doc.profil] : []; return (doc[t] || []).slice(); },
    async upsert(t, rows) {
      const out = [];
      for (const r of rows) {
        const st = new Date().toISOString() + "~" + Math.random().toString(36).slice(2, 8);
        const row = { ...r, updated_at: st };
        if (t === "profil") { doc.profil = row; out.push({ user_id: r.user_id, updated_at: st }); continue; }
        doc[t] = doc[t] || []; const i = doc[t].findIndex(x => x.id === r.id); if (i >= 0) doc[t][i] = row; else doc[t].push(row);
        out.push({ id: r.id, updated_at: st });
      }
      changed = true; return out;
    },
    async commit() {
      if (!changed) return; changed = false;
      doc.updatedAt = new Date().toISOString();
      const body = { message: "Synchro carnet " + new Date().toLocaleString("fr-FR"), content: b64e(JSON.stringify(doc)) };
      if (sha) body.sha = sha;
      const r = await fetch(url, { method: "PUT", headers: { ...H, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (r.status === 409 || r.status === 422) { const e = new Error("SHA_CONFLICT"); e.retry = true; throw e; }
      if (!r.ok) throw await fail(r);
      const j = await r.json(); sha = j.content && j.content.sha;
    },
    async signOut() { try { localStorage.removeItem("mpf.ghtoken"); } catch (e) {} }
  };
}
async function remote() {
  if (window.__mpfFakeRemote) return window.__mpfFakeRemote;
  const g = ghCfg(); if (g) return ghRemote(g);
  const c = syncCfg(); if (!c) return null;
  if (!SB) {
    if (!window.supabase) await loadScript("vendor/supabase-2.117.2.js");
    SB = window.supabase.createClient(c.u, c.k, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "mpf.auth" } });
  }
  const C = SB;
  const all = async (t, since) => {
    let out = [], from = 0;
    for (;;) {
      let q = C.from(t).select("*").order("updated_at", { ascending: true }).range(from, from + 999);
      if (since) q = q.gt("updated_at", since);
      const { data, error } = await q; if (error) throw error;
      out = out.concat(data); if (data.length < 1000) return out; from += 1000;
    }
  };
  return {
    async user() { const { data } = await C.auth.getSession(); return data.session ? data.session.user : null; },
    async signIn(email, password) { const { data, error } = await C.auth.signInWithPassword({ email, password }); if (error) throw error; return data.user; },
    async signUp(email, password) { const { data, error } = await C.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } }); if (error) throw error; return data; },
    async signOut() { await C.auth.signOut(); },
    select: all,
    async upsert(t, rows, onConflict = "id") { const { data, error } = await C.from(t).upsert(rows, { onConflict }).select(onConflict + ",updated_at"); if (error) throw error; return data; }
  };
}
const stripSync = o => { const x = { ...o }; delete x.dirty; delete x._v; delete x.syncedAt; return x; };
const sameW = (a, b) => JSON.stringify([a.session, a.date, !!a.deleted, a.entries, a.cardio || {}, a.note || "", a.defs || {}]) === JSON.stringify([b.session, b.date, !!b.deleted, b.entries, b.cardio || {}, b.note || "", b.defs || {}]);
const sameG = (a, b) => a.date === b.date && num(a.kg) === num(b.kg) && (num(a.waist) || null) === (num(b.waist) || null) && !!a.deleted === !!b.deleted;
const TABLES = {
  workouts: { list: () => DB.workouts, toR: w => ({ id: w.id, session: w.session, date: w.date, deleted: !!w.deleted, data: stripSync(w) }),
    fromR: r => ({ ...r.data, id: r.id, session: r.session, date: r.date, deleted: !!r.deleted, status: "done", syncedAt: r.updated_at, dirty: false }), same: sameW,
    pending: () => DB.workouts.filter(w => w.dirty && w.status === "done") },
  weights: { list: () => DB.weights, toR: x => ({ id: x.id, date: x.date, kg: num(x.kg), waist: num(x.waist) || null, deleted: !!x.deleted, client_updated_at: x.updatedAt || new Date().toISOString() }),
    fromR: r => ({ id: r.id, date: r.date, kg: Number(r.kg), waist: r.waist == null ? null : Number(r.waist), deleted: !!r.deleted, updatedAt: r.client_updated_at || r.updated_at, syncedAt: r.updated_at, dirty: false }), same: sameG,
    pending: () => DB.weights.filter(x => x.dirty) },
  meals: { list: () => DB.meals, toR: x => ({ id: x.id, date: x.date, deleted: !!x.deleted, data: stripSync(x) }),
    fromR: r => ({ ...r.data, id: r.id, date: r.date, deleted: !!r.deleted, syncedAt: r.updated_at, dirty: false }),
    same: (a, b) => JSON.stringify([a.date, a.slot, a.name, a.g, a.kcal, a.p, a.c, a.f, !!a.deleted]) === JSON.stringify([b.date, b.slot, b.name, b.g, b.kcal, b.p, b.c, b.f, !!b.deleted]),
    pending: () => DB.meals.filter(x => x.dirty) }
};
function applyRemote(T, r, stats) {
  const list = T.list(); const inc = T.fromR(r); const i = list.findIndex(x => x.id === r.id);
  if (i < 0) { list.push(inc); stats.down++; return; }
  const l = list[i];
  if (!l.dirty) { if (l.syncedAt === r.updated_at) return; list[i] = inc; stats.down++; return; }
  if (l.syncedAt === r.updated_at) return; // c'est notre propre envoi
  if (T.same(l, inc)) { l.syncedAt = r.updated_at; l.dirty = false; return; }
  // conflit : modifié ici ET ailleurs → on garde les deux
  const copy = { ...JSON.parse(JSON.stringify(l)), id: uid(), syncedAt: null, conflict: true, dirty: true, _v: 1 };
  if (copy.entries) copy.note = "⚠ Copie en conflit (modifiée sur deux appareils). " + (copy.note || "");
  list[i] = inc; list.push(copy); stats.conflicts++;
}
async function syncOnce(R, stats) {
    const user = await R.user();
    if (!user) { DB.sync.userId = null; return false; }
    if (DB.sync.userId && DB.sync.userId !== user.id) { DB.sync.cursor = {}; for (const w of DB.workouts) w.dirty = true; for (const x of DB.weights) x.dirty = true; DB.settings.profileDirty = true; }
    DB.sync.userId = user.id; DB.sync.email = user.email;
    if (R.begin) await R.begin();
    // 1) réception
    for (const t of Object.keys(TABLES)) {
      const rows = await R.select(t, R.kind === "github" ? null : DB.sync.cursor[t]);
      for (const r of rows) { applyRemote(TABLES[t], r, stats); if (R.kind !== "github" && (!DB.sync.cursor[t] || r.updated_at > DB.sync.cursor[t])) DB.sync.cursor[t] = r.updated_at; }
    }
    const prof = (await R.select("profil")).find(p => p.user_id === user.id);
    if (prof && !DB.settings.profileDirty && prof.updated_at !== DB.settings.profileSyncedAt) {
      if (prof.goal_kg != null) DB.settings.goalKg = Number(prof.goal_kg);
      if (prof.start_kg != null) DB.settings.startKg = Number(prof.start_kg);
      if (prof.extras && typeof prof.extras === "object") DB.settings.extras = prof.extras;
      if (prof.removed && typeof prof.removed === "object") DB.settings.removed = prof.removed;
      if (prof.nutri && typeof prof.nutri === "object") DB.settings.nutri = prof.nutri;
      if (Array.isArray(prof.push)) DB.settings.push = prof.push;
      if (prof.notif && typeof prof.notif === "object") DB.settings.notif = prof.notif;
      if (prof.water && typeof prof.water === "object") DB.settings.water = prof.water;
      if ("live" in prof && !DB.draft) DB.settings.live = prof.live || null;
      DB.settings.profileSyncedAt = prof.updated_at;
    }
    // 2) envoi (les résultats ne sont appliqués qu'une fois l'écriture confirmée)
    const done = [];
    for (const t of Object.keys(TABLES)) {
      const T = TABLES[t]; const pend = T.pending(); if (!pend.length) continue;
      for (let k = 0; k < pend.length; k += 200) {
        const chunk = pend.slice(k, k + 200); const vers = new Map(chunk.map(x => [x.id, x._v]));
        done.push([T, await R.upsert(t, chunk.map(T.toR)), vers]);
      }
    }
    let profRes = null;
    if (DB.settings.profileDirty) profRes = await R.upsert("profil", [{ user_id: user.id, goal_kg: num(DB.settings.goalKg), start_kg: num(DB.settings.startKg) || null, extras: DB.settings.extras || {}, removed: DB.settings.removed || {}, nutri: DB.settings.nutri || null, ...(R.kind === "github" ? { push: DB.settings.push || [], notif: DB.settings.notif || null, water: DB.settings.water || {}, live: DB.draft ? { s: DB.draft.session, at: DB.draft.startedAt } : (DB.settings.live || null) } : {}) }], "user_id");
    if (R.commit) await R.commit();
    for (const [T, res, vers] of done) for (const r of res) { const rec = T.list().find(x => x.id === r.id); if (!rec) continue; rec.syncedAt = r.updated_at; if (rec._v === vers.get(r.id)) rec.dirty = false; stats.up++; }
    if (profRes) { DB.settings.profileDirty = false; if (profRes[0]) DB.settings.profileSyncedAt = profRes[0].updated_at; }
    return true;
}
async function syncNow(manual) {
  if (syncing) return;
  let R; try { R = await remote(); } catch (e) { DB.sync.lastError = "Module de synchronisation indisponible (hors ligne ?)"; return; }
  if (!R) return;
  if (!navigator.onLine) { DB.sync.lastError = null; DB.sync.offline = true; refreshSyncUI(); return; }
  DB.sync.offline = false;
  syncing = true; refreshSyncUI();
  const stats = { up: 0, down: 0, conflicts: 0 };
  try {
    for (let attempt = 0; ; attempt++) {
      try { if (!(await syncOnce(R, stats))) return; break; }
      catch (e) { if (e.retry && attempt < 3) { await new Promise(ok => setTimeout(ok, 400 * (attempt + 1))); continue; } throw e; }
    }
    DB.sync.lastAt = new Date().toISOString(); DB.sync.lastError = null;
    if (stats.conflicts) setTimeout(() => toast(`${stats.conflicts} conflit(s) : les deux versions sont gardées (badge « conflit »).`), 50);
    else if (manual) setTimeout(() => toast(`Synchronisé ✓ (${stats.up} envoyé(s), ${stats.down} reçu(s))`), 50);
  } catch (e) {
    DB.sync.lastError = frErr(e);
  } finally {
    syncing = false; saveNow();
    const r = route().name; const busy = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if (!busy && ["home", "hist", "prog2", "poids", "set", "hd"].includes(r) && !$(".sheet-bg")) render(true); else refreshSyncUI();
  }
}
function frErr(e) {
  const m = String((e && (e.message || e.error_description || e.msg)) || e);
  if (/PUBLIC_REPO/.test(m)) return "Ce dépôt est PUBLIC : tes données seraient visibles par tous. Crée un dépôt privé.";
  if (/NO_WRITE/.test(m)) return "Le jeton ne peut pas écrire : donne-lui « Contents : Read and write ».";
  if (/^GH 401/.test(m)) return "Jeton GitHub invalide ou expiré : crée un nouveau jeton.";
  if (/^GH 403/.test(m)) return "Le jeton n'a pas accès à ce dépôt (vérifie « Repository access » et « Contents : Read and write »).";
  if (/^GH 404/.test(m)) return "Dépôt introuvable : vérifie son nom et que le jeton y a accès.";
  if (/Invalid login credentials/i.test(m)) return "E-mail ou mot de passe incorrect.";
  if (/Email not confirmed/i.test(m)) return "Confirme d'abord ton adresse : clique sur le lien reçu par e-mail.";
  if (/already registered|already exists/i.test(m)) return "Ce compte existe déjà : utilise « Se connecter ».";
  if (/Password should be/i.test(m)) return "Mot de passe trop court (8 caractères minimum conseillés).";
  if (/Signups not allowed/i.test(m)) return "Les nouvelles inscriptions sont désactivées pour ce projet.";
  if (/relation .* does not exist|Could not find the table/i.test(m)) return "Les tables n'existent pas encore : exécute le fichier supabase/schema.sql.";
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return "Pas de connexion au serveur. Réessaie avec du réseau.";
  if (/Invalid API key|No API key/i.test(m)) return "Clé du projet invalide : vérifie l'URL et la clé publique.";
  return m.slice(0, 160);
}
function scheduleSync(ms = 1500) { if (!syncOn()) return; clearTimeout(syncT); syncT = setTimeout(() => syncNow(false), ms); }
function pendingCount() { return DB.workouts.filter(w => w.dirty && w.status === "done").length + DB.weights.filter(x => x.dirty).length + DB.meals.filter(x => x.dirty).length + (DB.settings.profileDirty ? 1 : 0); }
function ago(iso) { const s = (Date.now() - new Date(iso)) / 1000; if (s < 60) return "à l'instant"; if (s < 3600) return `il y a ${Math.round(s / 60)} min`; if (s < 86400) return `il y a ${Math.round(s / 3600)} h`; return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }); }
function syncBadge(small) {
  const on = syncOn() && DB.sync.userId; const p = pendingCount();
  let t, cls = "";
  if (!on) { if (small !== true) return ""; t = "Local"; cls = "off"; }
  else if (syncing) t = "Synchro…";
  else if (DB.sync.lastError) { t = "Erreur synchro"; cls = "err"; }
  else if (DB.sync.offline || !navigator.onLine) { t = p ? `Hors ligne · ${p} en attente` : "Hors ligne"; cls = "off"; }
  else if (p) t = `${p} en attente`;
  else t = DB.sync.lastAt ? "Synchronisé" : "Connecté";
  return `<a class="sbadge ${cls}" href="#/reglages" data-sync-badge>${I.cloud}<span>${t}</span></a>`;
}
function refreshSyncUI() { $$("[data-sync-badge]").forEach(b => { const t = document.createElement("div"); t.innerHTML = syncBadge(true); if (t.firstElementChild) b.replaceWith(t.firstElementChild); }); const sp = $("#syncpanel"); if (sp) sp.outerHTML = syncPanel(); }
function syncPanel() {
  const c = syncCfg();
  const g = ghCfg();
  if (g || (!c && !window.__mpfFakeRemote && DB.sync.mode !== "supabase")) {
    const err = DB.sync.lastError ? `<div class="note-box" style="margin-bottom:12px">⚠ ${esc(DB.sync.lastError)}</div>` : "";
    if (g && DB.sync.userId) { const p = pendingCount(); return `<div class="card pad" id="syncpanel">${err}
      <div class="pr" style="border:0;padding-top:0"><span>Stockage</span><b>GitHub · dépôt privé</b></div>
      <div class="pr"><span>Dépôt</span><b style="font-size:12px;word-break:break-all;text-align:right">${esc(g.repo)}</b></div>
      <div class="pr"><span>Dernière synchro</span><b>${DB.sync.lastAt ? ago(DB.sync.lastAt) : "jamais"}</b></div>
      <div class="pr"><span>En attente d'envoi</span><b>${p}</b></div>
      <div class="row2" style="margin-top:12px"><button class="btn pri" data-act="sb-sync" ${syncing ? "disabled" : ""}>${syncing ? "Synchro…" : "Synchroniser"}</button><button class="btn ghost" data-act="gh-out">Déconnecter</button></div>
      <p class="dim" style="font-size:12px;margin:10px 0 0">Automatique : à l'ouverture, après chaque séance ou pesée, au retour du réseau. Déconnecter retire le jeton de cet appareil sans rien effacer.</p></div>`; }
    return `<div class="card pad" id="syncpanel">${err}
      <p class="mut" style="font-size:14px;margin:0 0 12px">Tes séances et pesées sont enregistrées dans un fichier de ton <b>dépôt GitHub privé</b>, et chaque appareil connecté le lit et le met à jour.</p>
      <div class="field"><label for="gh-repo">Dépôt privé (propriétaire/nom)</label><input id="gh-repo" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(DB.sync.ghRepo || GH_DEFAULT_REPO)}"></div>
      <div class="field"><label for="gh-token">Jeton GitHub (fine-grained)</label><input id="gh-token" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…"></div>
      <p class="dim" style="font-size:12px;margin:0 0 12px">Le jeton reste uniquement sur cet appareil. Il n'est jamais mis dans le code ni dans les sauvegardes exportées.</p>
      <button class="btn pri block" data-act="gh-in">Connecter et synchroniser</button>
      ${!g ? `<button class="btn ghost sm block" style="margin-top:10px" data-act="sb-mode">Utiliser Supabase à la place</button>` : ""}</div>`;
  }
  if (!c && !window.__mpfFakeRemote) return `<div class="card pad" id="syncpanel">
    <p class="mut" style="font-size:14px;margin:0 0 12px">Relie l'appli à ton compte <b>Supabase</b> (gratuit) pour retrouver les mêmes séances et pesées sur ton iPhone et ton ordinateur. Les étapes sont dans le README du projet.</p>
    <div class="field"><label for="sb-url">URL du projet</label><input id="sb-url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://xxxx.supabase.co" value="${esc(DB.sync.url)}"></div>
    <div class="field"><label for="sb-key">Clé publique (publishable / anon)</label><input id="sb-key" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sb_publishable_…" value="${esc(DB.sync.key)}"></div>
    <p class="dim" style="font-size:12px;margin:0 0 12px">Ne colle jamais la clé « secret » ou « service_role » ici.</p>
    <button class="btn sec block" data-act="sb-save">Enregistrer</button>
    <button class="btn ghost sm block" style="margin-top:10px" data-act="gh-mode">Utiliser GitHub à la place</button></div>`;
  const err = DB.sync.lastError ? `<div class="note-box" style="margin-bottom:12px">⚠ ${esc(DB.sync.lastError)}</div>` : "";
  if (!DB.sync.userId) return `<div class="card pad" id="syncpanel">${err}
    <p class="mut" style="font-size:14px;margin:0 0 12px">Connecte-toi avec le même compte sur chaque appareil. Tes données locales seront envoyées dans ton compte, sans rien effacer.</p>
    <div class="field"><label for="sb-email">E-mail</label><input id="sb-email" type="email" autocomplete="username" autocapitalize="off" value="${esc(DB.sync.email || "")}"></div>
    <div class="field"><label for="sb-pw">Mot de passe</label><input id="sb-pw" type="password" autocomplete="current-password"></div>
    <div class="row2"><button class="btn pri" data-act="sb-in">Se connecter</button><button class="btn sec" data-act="sb-up">Créer mon compte</button></div>
    ${CFG.supabaseUrl ? "" : `<button class="btn ghost sm block" style="margin-top:10px" data-act="sb-reset">Changer de projet Supabase</button>`}</div>`;
  const p = pendingCount();
  return `<div class="card pad" id="syncpanel">${err}
    <div class="pr" style="border:0;padding-top:0"><span>Compte</span><b>${esc(DB.sync.email || "")}</b></div>
    <div class="pr"><span>Dernière synchro</span><b>${DB.sync.lastAt ? ago(DB.sync.lastAt) : "jamais"}</b></div>
    <div class="pr"><span>En attente d'envoi</span><b>${p}</b></div>
    <div class="row2" style="margin-top:12px"><button class="btn pri" data-act="sb-sync" ${syncing ? "disabled" : ""}>${syncing ? "Synchro…" : "Synchroniser"}</button><button class="btn ghost" data-act="sb-out">Se déconnecter</button></div>
    <p class="dim" style="font-size:12px;margin:10px 0 0">La synchro se fait toute seule : à l'ouverture, après chaque séance ou pesée, et au retour du réseau. Se déconnecter n'efface rien sur cet appareil.</p></div>`;
}
addEventListener("online", () => scheduleSync(300));
document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - lastVisSync > 60000) { lastVisSync = Date.now(); scheduleSync(500); } });

/* ───────────── Minuteur de repos ───────────── */
const rest = { end: 0, total: 0, t: null };
function startRest(sec, label) {
  rest.total = sec; rest.end = Date.now() + sec * 1000; $("#restLb").textContent = label || "";
  $("#rest").classList.add("on"); clearInterval(rest.t); rest.t = setInterval(tickRest, 250); tickRest();
}
function tickRest() {
  const left = Math.ceil((rest.end - Date.now()) / 1000);
  if (left <= 0) { if (!$("#rackg").hidden && !RK.done) { const st = $("#rk-st"); if (st) st.textContent = "Repos fini, à la barre !"; } $("#restTm").textContent = "GO"; if (navigator.vibrate) navigator.vibrate([120, 80, 120]); clearInterval(rest.t); rest.t = setTimeout(stopRest, 2500); return; }
  $("#restTm").textContent = `${Math.floor(left / 60)}:${pad2(left % 60)}`;
  const rb = $("#restBar"); if (rb) rb.style.transform = `scaleX(${Math.max(0, Math.min(1, (rest.end - Date.now()) / (rest.total * 1000)))})`;
}
function stopRest() { clearInterval(rest.t); clearTimeout(rest.t); $("#rest").classList.remove("on"); rackClose(); }
/* V8.3 · Mini-jeu du repos « Range le râtelier » : des disques traînent par terre, range-les du plus lourd
   au plus léger avant la fin du repos. Facultatif, s'arrête tout seul au GO. Record gardé sur l'appareil. */
const RK = { left: [], t0: 0, done: false, miss: 0 };
function rackClose() { const g = $("#rackg"); if (g) { g.hidden = true; g.innerHTML = ""; } $("#rest").classList.remove("gaming"); }
function rackOpen() {
  const g = $("#rackg"); if (!g) return;
  const pool = [25, 25, 20, 20, 15, 15, 10, 10, 5, 5, 2.5];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const ws = pool.slice(0, 7); Object.assign(RK, { left: ws.slice(), t0: 0, done: false, miss: 0 });
  const cells = [0, 1, 2, 3, 4, 5, 6, 7].sort(() => Math.random() - .5);
  const size = w => ({ 25: 58, 20: 54, 15: 48, 10: 44, 5: 38, 2.5: 32 })[w];
  const best = rigBest().rack;
  g.innerHTML = `<div class="rk-h"><b>Range le râtelier</b><span id="rk-st">${best ? `Record ${(best / 1000).toFixed(1).replace(".", ",")} s` : "Du plus lourd au plus léger"}</span><button type="button" class="rk-x" data-rk="x" aria-label="Fermer le jeu">✕</button></div>
    <div class="rk-floor"><div class="rk-area">${ws.map((w, i) => { const [, c, t] = PLATES.find(p => p[0] === w), cell = cells[i], cx = 1 + (cell % 4) * 22 + Math.random() * 4, cy = 4 + Math.floor(cell / 4) * 50 + Math.random() * 8;
      return `<button type="button" class="rd" data-rk="d" data-w="${w}" style="left:${cx}%;top:${cy}%;width:${size(w)}px;height:${size(w)}px;--c:${c};--t:${t};--r:${Math.round(Math.random() * 40 - 20)}deg" aria-label="Disque de ${fmtKg(w)} kg">${fmtKg(w)}</button>`; }).join("")}</div>
      <div class="rk-peg"><i></i><div class="rk-stack" id="rk-stack"></div></div></div>`;
  g.hidden = false; $("#rest").classList.add("gaming");
}
function rackTap(b) {
  if (RK.done) return; const w = +b.dataset.w, need = Math.max(...RK.left), st = $("#rk-st");
  if (w !== need) { RK.miss++; b.classList.remove("no"); void b.offsetWidth; b.classList.add("no"); buzz([25, 30, 25]); if (st) st.textContent = `Le plus lourd d'abord : ${fmtKg(need)} kg`; return; }
  if (!RK.t0) RK.t0 = performance.now();
  RK.left.splice(RK.left.indexOf(w), 1); buzz(8);
  const [, c] = PLATES.find(p => p[0] === w), stack = $("#rk-stack"), r = b.getBoundingClientRect(), sr = stack.getBoundingClientRect();
  b.style.setProperty("--fx", `${sr.left + sr.width / 2 - (r.left + r.width / 2)}px`); b.style.setProperty("--fy", `${sr.top + sr.height / 2 - (r.top + r.height / 2)}px`); b.classList.add("go");
  setTimeout(() => { b.remove(); const i = document.createElement("i"); i.style.background = c; i.style.height = (100 * PLATES.find(p => p[0] === w)[3]) + "%"; if (w === 5) i.style.boxShadow = "inset 0 0 0 1.5px #23272B"; stack.appendChild(i); }, calm() ? 0 : 230);
  if (st) st.textContent = `${7 - RK.left.length} / 7`;
  if (!RK.left.length) {
    RK.done = true; const ms = performance.now() - RK.t0, B = rigBest(), rec = !B.rack || ms < B.rack;
    if (rec) { B.rack = Math.round(ms); try { localStorage.setItem("mpf.rigbest", JSON.stringify(B)); } catch (e) {} }
    const t = (ms / 1000).toFixed(1).replace(".", ",");
    setTimeout(() => { const s2 = $("#rk-st"); if (s2) s2.innerHTML = `<b>Rangé en ${t} s</b>${rec ? ", record" : ""}${RK.miss ? ` (${RK.miss} erreur${RK.miss > 1 ? "s" : ""})` : ""}`;
      const fl = $(".rk-floor"); if (fl) fl.insertAdjacentHTML("beforeend", `<button type="button" class="rk-again" data-rk="again">Rejouer</button>`); $("#rk-stack") && $("#rk-stack").classList.add("win"); buzz([20, 40, 60]); }, 260);
  }
}
$("#rest").addEventListener("click", ev => {
  const k = ev.target.closest("[data-rk]");
  if (k) { const a = k.dataset.rk; if (a === "d") rackTap(k); else if (a === "x") rackClose(); else if (a === "again") rackOpen(); return; }
  const b = ev.target.closest("[data-rest]"); if (!b) return;
  const v = b.dataset.rest; if (v === "skip") return stopRest(); if (v === "game") return $("#rest").classList.contains("gaming") ? rackClose() : rackOpen();
  rest.end += (+v) * 1000; if (rest.end < Date.now()) return stopRest(); tickRest();
});

/* ───────────── Feuilles & toasts ───────────── */
function sheet(html) { closeSheet(); const bg = document.createElement("div"); bg.className = "sheet-bg"; bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`; document.body.appendChild(bg);
  bg.addEventListener("click", ev => { if (ev.target === bg || ev.target.closest("[data-close]")) closeSheet(); handleAct(ev); }); }
function closeSheet() { $$(".sheet-bg").forEach(x => { try { if (x.isConnected) x.remove(); } catch (e) {} }); if (typeof scanCtl !== "undefined" && scanCtl) stopScan(); }
addEventListener("hashchange", () => { pick.prog = null; });
let toastT;
function toast(msg, undo, label = "Annuler") {
  $$(".toast").forEach(x => x.remove()); clearTimeout(toastT);
  const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status");
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? `<button type="button">${esc(label)}</button>` : ""}`;
  if (undo) t.querySelector("button").onclick = () => { undo(); t.remove(); };
  document.body.appendChild(t); toastT = setTimeout(() => t.remove(), undo ? 6000 : 3200);
}

/* ───────────── Routeur ───────────── */
function route() {
  const h = location.hash.replace(/^#\/?/, ""); const [a, b, c] = h.split("/");
  if (!a) return { name: "home" };
  if (a === "programme") return { name: "prog", s: b || "A" };
  if (a === "exercice") return { name: "ex", id: b };
  if (a === "seance") return { name: "wk" };
  if (a === "historique" && b && c === "modifier") return { name: "edit", id: b };
  if (a === "historique" && b) return { name: "hd", id: b };
  if (a === "historique") return { name: "hist" };
  if (a === "progres") return { name: "prog2", q: b, m: c };
  if (a === "poids") return { name: "poids", r: b };
  if (a === "coach") return { name: "coach" };
  if (a === "nutrition") return { name: "nutri", d: b };
  if (a === "reglages") return { name: "set", sub: b };
  return { name: "404" };
}
function vNotFound() { return `<div class="empty"><div class="disp">Introuvable</div><a class="btn sec" href="#/">Retour à l'accueil</a></div>`; }
let clockT, enterT;
function render(keepScroll) {
  const r = route(); if (keepScroll !== true) closeSheet(); const y = scrollY;
  const map = { home: vHome, prog: () => vProgramme(r.s), ex: () => vExercise(r.id), wk: vWorkout, hist: vHistory, hd: () => vHistDetail(r.id), edit: () => vEdit(r.id), prog2: () => vProgress(r.q, r.m), poids: () => vWeight(r.r), coach: vCoach, nutri: () => vNutri(r.d), set: vSettings };
  view.innerHTML = (map[r.name] || vNotFound)();
  const navKey = r.name === "ex" ? "prog" : ["hd", "edit", "hist", "coach"].includes(r.name) ? "prog2" : r.name === "poids" ? "nutri" : r.name;
  alertCache = null;
  $("#nav").innerHTML = navHTML(navKey);
  document.body.classList.toggle("dark", r.name === "wk" && !!DB.draft);
  document.body.dataset.tab = r.name === "wk" ? "wk" : r.name === "set" ? "set" : navKey;
  if (keepScroll !== true) { view.classList.remove("enter"); void view.offsetWidth; view.classList.add("enter"); clearTimeout(enterT); enterT = setTimeout(() => view.classList.remove("enter"), 900); countUp(view); }
  mountRig(); protFx(); mountHome(); homeSeen();
  for (const x of $$("[data-nt]")) x.onchange = () => { const N = notifCfg(); N.times = [...N.times]; N.times[+x.dataset.nt] = x.value; N.times = [...new Set(N.times)].sort(); DB.settings.notif = N; profileTouch(); toast("Heures enregistrées ✓"); render(true); };
  for (const x of $$("[data-nk]")) x.onchange = () => { const N = notifCfg(); N.kinds = { ...N.kinds, [x.dataset.nk]: x.checked }; DB.settings.notif = N; profileTouch(); };
  if (r.name === "set" && r.sub === "rappels" && keepScroll !== true) setTimeout(() => { const n = $("#rappels"); if (n) n.scrollIntoView({ block: "start" }); }, 30);
  const tc = $('meta[name="theme-color"]'); if (tc) tc.content = r.name === "wk" && DB.draft ? "#23272B" : r.name === "home" ? "#121110" : "#E3E5E2";
  if (r.name !== "edit" && DB.editBuf) { DB.editBuf = null; save(); }
  clearInterval(clockT);
  if (r.name === "wk" && DB.draft) { const tick = () => { const c = $("#clock"); if (!c) return; const m = Math.floor((Date.now() - new Date(DB.draft.startedAt)) / 60000); c.textContent = m < 60 ? m + " min" : Math.floor(m / 60) + " h " + pad2(m % 60); }; tick(); clockT = setInterval(tick, 20000); }
  const gal = $("#gal"); if (gal) gal.addEventListener("scroll", () => { const i = Math.round(gal.scrollLeft / gal.clientWidth); $$("#dots i").forEach((d, k) => d.classList.toggle("on", k === i)); }, { passive: true });
  const sel = $("#exsel"); if (sel) sel.onchange = () => { location.hash = "#/progres/" + sel.value; };
  const np = $("#nu-photo"); if (np) np.onchange = async () => { const f = np.files[0]; if (!f) return; nu.day = route().d || isoDay(); nu.slot = slotNow();
    try { const img = await resizeImage(f); nu.photo = { img, items: [] }; photoRun(0); }
    catch (e) { nu.photo = { ...(nu.photo || {}), err: aiErr(e) }; photoSheet("error"); }
    np.value = ""; };
  const nm = $("#nu-man"); if (nm) nm.onchange = () => { $("#nu-manbox").style.display = nm.checked ? "" : "none"; };
  const aw = $("#ai-w"); if (aw) aw.onchange = () => { DB.settings.aiShareWeight = aw.checked; saveNow(); };
  const aq = $("#ai-q"); if (aq) aq.onkeydown = ev => { if (ev.key === "Enter" && !ev.shiftKey && matchMedia("(pointer:fine)").matches) { ev.preventDefault(); aiSend(aq.value); } };
  const wk = $("#wg-kg"); if (wk) wk.onkeydown = ev => { if (ev.key === "Enter") { ev.preventDefault(); saveWeight(); } };
  const imp = $("#imp"); if (imp) imp.onchange = () => imp.files[0] && doImport(imp.files[0]);
  const ar = $("#autorest"); if (ar) ar.onchange = () => { DB.settings.autoRest = ar.checked; saveNow(); };
  if (keepScroll === true) window.scrollTo(0, y); else if (!["wk", "edit"].includes(r.name)) window.scrollTo(0, 0);
}
addEventListener("hashchange", render);

/* ───────────── Événements ───────────── */
function handleAct(ev) {
  const go = ev.target.closest("[data-go]"); if (go) { location.hash = go.dataset.go; return; }
  const el = ev.target.closest("[data-act]"); if (!el) return;
  const act = el.dataset.act; const w = editorTarget();
  switch (act) {
    case "back": history.length > 1 ? history.back() : (location.hash = "#/"); break;
    case "start": startSession(el.dataset.s); break;
    case "save-draft-start": { const w = DB.draft; if (w) { closeWorkout(w, endOf(w)); DB.draft = null; saveNow(); }
      closeSheet(); toast("Séance précédente enregistrée ✓"); startSession(el.dataset.s); break; }
    case "discard-start": DB.draft = null; saveNow(); closeSheet(); startSession(el.dataset.s); break;
    case "ck": toggleSet(el.closest(".srow")); break;
    case "copyprev": {
      const row = el.closest(".srow"); const e = exOf(row.dataset.ex), i = +row.dataset.i; const prev = prevFor(e.id, w.id, w.date); const p = prev && prev.sets.filter(x => x.done)[i]; if (!p) break;
      const s = w.entries[e.id].sets[i]; s.kg = String(num(p.kg) || 0); s.reps = String(num(p.reps)); rowRefresh(row, e, s); touch(w); break;
    }
    case "addset": case "rmset": {
      const sec = el.closest(".wex"); const id = sec.id.slice(3); const e = exOf(id); const sets = w.entries[id].sets;
      if (act === "addset") { const last = sets[sets.length - 1] || {}; sets.push({ kg: last.kg || "", reps: "", done: false }); }
      else if (sets.length > 1) { const last = sets[sets.length - 1]; if (last.done && !confirm("La dernière série est validée. La retirer ?")) break; sets.pop(); }
      touch(w); sec.outerHTML = exBlockHTML(e, w, route().name === "edit" ? "edit" : "draft"); progRefresh(w); break;
    }
    case "note": { const nt = $(".nt", el.closest(".wex")); nt.hidden = false; $("textarea", nt).focus(); break; }
    case "cardiock": { w.cardio = w.cardio || {}; w.cardio.done = !w.cardio.done; if (w.cardio.done && route().name === "wk") w.cardio.at = new Date().toISOString(); else delete w.cardio.at; touch(w); $("#wx-cardio").outerHTML = cardioHTML(w); break; }
    case "finish": finishSheet(); break;
    case "water": { const d = el.dataset.d, n = +el.dataset.n; setWater(d, n); buzz(6); if (n === 8) toast("2 litres, objectif atteint ✓"); render(true); break; }
    case "qw-open": quickWeigh(); break;
    case "qw-save": { const v = +$("#qw-v").dataset.v, d = isoDay(); const ex = DB.weights.find(y => !y.deleted && y.date === d);
      if (ex) { ex.kg = v; markDirty(ex); } else { const rec = { id: uid(), date: d, kg: v, waist: null }; markDirty(rec); DB.weights.push(rec); if (!DB.settings.startKg && wgLive().length === 1) { DB.settings.startKg = v; DB.settings.profileUpdatedAt = new Date().toISOString(); DB.settings.profileDirty = true; } }
      saveNow(); scheduleSync(); closeSheet(); render(true); toast(`Pesée enregistrée : ${fmtKg(v)} kg ✓`); break; }
    case "usual": { const m = DB.meals.find(x => x.id === el.dataset.id); if (!m) break; const day = route().d || isoDay(); const slot = day === isoDay() ? slotNow() : el.dataset.slot;
      const n = addMeal({ date: day, slot, name: m.name, g: m.g, kcal: m.kcal, p: m.p, c: m.c, f: m.f, per100: m.per100, src: m.src === "photo" ? "habituel" : m.src, ref: m.ref, ing: m.ing }); saveNow(); scheduleSync(); buzz(8); render(true);
      toast(`${m.name.length > 28 ? m.name.slice(0, 26) + "…" : m.name} ajouté (${SLOTS.find(x => x[0] === slot)[1].toLowerCase()})`, () => { n.deleted = true; markDirty(n); saveNow(); render(true); }); break; }
    case "notif-on": notifEnable(); break;
    case "notif-off": notifOff(); break;
    case "notif-test": notifTest(); break;
    case "notif-tone": { DB.settings.notif = { ...notifCfg(), tone: el.dataset.v }; profileTouch(); render(true); break; }
    case "notif-later": DB.settings.notifAsked = true; saveNow(); render(true); toast("Tu les trouveras dans Réglages."); break;
    case "year-open": yearOpen(); break;
    case "weigh-later": DB.settings.weighSkip = isoDay(); saveNow(); render(true); break;
    case "wfixwaist": { const odd = wgLive().filter(x => waistOdd(x.waist)); for (const x of odd) { x.waist = null; markDirty(x); } saveNow(); render(true); toast(`${odd.length} tour${odd.length > 1 ? "s" : ""} de taille effacé${odd.length > 1 ? "s" : ""} ✓`); break; }
    case "forme": { const v = +el.dataset.v; DB.settings.forme = { d: isoDay(), v }; saveNow(); siriFx(v); buzz([10, 30, 14]); render(true); break; }
    case "pose": { HB.pose = el.dataset.v; if (HB.ctl) HB.ctl.setPose(HB.pose); $$(".hseg button").forEach(b => { const on = b.dataset.v === HB.pose; b.classList.toggle("on", on); b.setAttribute("aria-checked", on); }); buzz(6); break; }
    case "other-ses": sheet(`<h2 class="disp">Autre séance</h2><p class="mut">La séance proposée suit l'ordre A, B, C. Tu peux en choisir une autre aujourd'hui.</p>
      <div class="btns">${ORDER.filter(k => k !== todaySession()).map(k => `<button class="btn sec" data-act="start" data-s="${k}">Séance ${k}<small style="font-weight:500;margin-left:8px;opacity:.7">${esc(SES[k].focus.replace(/ · /g, ", "))}</small></button>`).join("")}<button class="btn sec" data-act="start" data-s="L">Séance libre</button><button class="btn ghost" data-close>Annuler</button></div>`); break;
    case "checkall": {
      const w2 = DB.draft; let bad = 0;
      for (const id in w2.entries) for (const s of w2.entries[id].sets) if (!s.done && (s.kg !== "" || s.reps !== "")) { if (validSet(exOf(id), s)) bad++; else s.done = true; }
      touch(w2); saveNow(); closeSheet(); render(); finishSheet(); if (bad) toast(bad + " série(s) incomplète(s) laissée(s) non validée(s)."); break;
    }
    case "finish-ok": finishOK(); break;
    case "draft-close": { const w = DB.draft; if (!w || !wSets(w)) break; const recs = (closeWorkout(w, endOf(w)), workoutPRs(w)); DB.draft = null; saveNow(); stopRest(); setLive(); closeSheet();
      location.hash = "#/historique/" + w.id; setTimeout(() => recs.length ? recordSheet(w, recs) : toast(`Séance enregistrée, finie à ${hhmm(Date.parse(w.finishedAt))} ✓`), 80); break; }
    case "discard": sheet(`<h2 class="disp">Abandonner ?</h2><p>Les séries saisies dans cette séance seront perdues. Ton historique n'est pas touché.</p>
      <div class="btns"><button class="btn pri" data-act="discard-ok">Oui, abandonner</button><button class="btn ghost" data-close>Non, continuer</button></div>`); break;
    case "discard-ok": DB.draft = null; setLive(); saveNow(); stopRest(); closeSheet(); location.hash = "#/"; break;
    case "edit": DB.editBuf = null; location.hash = `#/historique/${el.dataset.id}/modifier`; break;
    case "edit-cancel": { const id = DB.editBuf && DB.editBuf.id; DB.editBuf = null; saveNow(); location.hash = id ? "#/historique/" + id : "#/historique"; break; }
    case "edit-save": editSave(); break;
    case "del": {
      const id = el.dataset.id; const x = DB.workouts.find(y => y.id === id); if (!x) break;
      x.deleted = true; markDirty(x); saveNow(); location.hash = "#/historique";
      setTimeout(() => toast("Séance déplacée dans la corbeille", () => { x.deleted = false; markDirty(x); saveNow(); render(); }), 50); break;
    }
    case "restore": { const x = DB.workouts.find(y => y.id === el.dataset.id); if (x) { x.deleted = false; markDirty(x); saveNow(); render(); toast("Séance restaurée ✓"); } break; }
    case "export": doExport(); break;
    case "nu-search": nu.day = route().d || isoDay(); openSearch(el.dataset.slot); break;
    case "nu-scan": nu.day = route().d || isoDay(); nu.slot = slotNow(); openScan(); break;
    case "nu-scan-close": stopScan(); closeSheet(); break;
    case "nu-ean": lookupOFF(($("#nu-ean") || {}).value || ""); break;
    case "nu-manual": nu.day = route().d || isoDay(); manualSheet(); break;
    case "nu-forgot": nu.day = route().d || isoDay(); forgotSheet(); break;
    case "nu-forgot-add": { const d = el.dataset; addMeal({ slot: $("#nu-slot").value, name: `Repas oublié (estimation ${d.l.toLowerCase()})`, kcal: +d.k, p: +d.p, c: +d.c, f: +d.f, src: "oubli" }); saveNow(); closeSheet(); render(true); toast("Repas oublié ajouté ✓"); break; }
    case "nu-skip": {
      const day = el.dataset.d, f = dayFlag(day);
      if (el.checked && !f) { const m = { id: uid(), date: day, flag: "incomplete", name: "Journée incomplète", kcal: 0, p: 0, c: 0, f: 0 }; markDirty(m); DB.meals.push(m); }
      else if (!el.checked && f) { f.deleted = true; markDirty(f); }
      saveNow(); render(true); toast(el.checked ? "Ce jour ne sera pas compté dans tes moyennes" : "Ce jour est de nouveau compté"); break;
    }
    case "nu-pick-ciq": { const f = CIQ && CIQ.foods.find(x => String(x[0]) === el.dataset.code); if (!f) break; qtySheet({ name: f[1], sub: f[2], per100: { kcal: f[3], p: f[4], c: f[5], f: f[6] }, src: "ciqual", ref: f[0] }); break; }
    case "nu-pick-recent": { const m = DB.meals.find(x => x.id === el.dataset.id); if (!m) break; qtySheet({ name: m.name, sub: "Récent", per100: m.per100, g: m.g || 100, src: m.src, ref: m.ref }); break; }
    case "nu-add": { nu.day = route().d || nu.day || isoDay(); const it = nu.item; const g = num($("#nu-g").value) * multVal(); if (!(g > 0 && g < 20000)) { toast("Quantité invalide."); break; }
      const p = it.per100; addMeal({ slot: $("#nu-slot").value, name: it.name, g, kcal: p.kcal * g / 100, p: p.p * g / 100, c: p.c * g / 100, f: p.f * g / 100, per100: p, src: it.src, ref: it.ref });
      saveNow(); closeSheet(); render(true); toast(it.name.slice(0, 30) + " ajouté ✓"); break; }
    case "nu-madd": { const name = $("#nu-mn").value.trim(), k = num($("#nu-m-k").value); if (!name || !(k >= 0 && k < 10000)) { toast("Indique au moins un nom et les calories."); break; }
      const mu = multVal(); addMeal({ slot: $("#nu-slot").value, name: name + multTxt(mu), kcal: k * mu, p: (num($("#nu-m-p").value) || 0) * mu, c: (num($("#nu-m-c").value) || 0) * mu, f: (num($("#nu-m-f").value) || 0) * mu, src: "manuel" }); saveNow(); closeSheet(); render(true); toast("Ajouté ✓"); break; }
    case "nu-edit": { const m = DB.meals.find(x => x.id === el.dataset.id); if (m) editMealSheet(m); break; }
    case "nu-plate": plateSheet(el.dataset.ids.split(",")); break;
    case "pl-save": { const ms = el.dataset.ids.split(",").map(id => DB.meals.find(x => x.id === id && !x.deleted)).filter(Boolean); if (!ms.length) break;
      const mu = multVal(), slot = $("#nu-slot").value, grp = ms[0].grp || uid();
      for (const m of ms) { m.grp = grp; m.slot = slot; if (mu !== 1) { Object.assign(m, { g: m.g ? r1(m.g * mu) : m.g, kcal: r1(m.kcal * mu), p: r1(m.p * mu), c: r1(m.c * mu), f: r1(m.f * mu) }); if (m.ing) m.ing.forEach(y => { y.g = r1(y.g * mu); }); } markDirty(m); }
      saveNow(); closeSheet(); render(true); toast(mu !== 1 ? `Assiette multipliée par ${fmtKg(mu)} ✓` : "Assiette enregistrée ✓"); break; }
    case "pl-del": { const ms = el.dataset.ids.split(",").map(id => DB.meals.find(x => x.id === id && !x.deleted)).filter(Boolean);
      for (const m of ms) { m.deleted = true; markDirty(m); } saveNow(); closeSheet(); render(true);
      toast(`Assiette supprimée (${ms.length} aliments)`, () => { for (const m of ms) { m.deleted = false; markDirty(m); } saveNow(); render(true); }); break; }
    case "nu-esave": { const m = DB.meals.find(x => x.id === el.dataset.id); if (!m) break; pinPlate(m);
      const eg = $("#nu-eg"); if (eg) { const g = num(eg.value); if (!(g > 0 && g < 5000)) { toast("Quantité invalide."); break; } const k = m.per100 ? null : g / (m.g || g);
        if (m.ing && m.g) { const k2 = g / m.g; m.ing.forEach(y => { y.g = r1(y.g * k2); }); }
        if (m.per100) Object.assign(m, { g, kcal: r1(m.per100.kcal * g / 100), p: r1(m.per100.p * g / 100), c: r1(m.per100.c * g / 100), f: r1(m.per100.f * g / 100) }); else Object.assign(m, { g, kcal: r1(m.kcal * k), p: r1(m.p * k), c: r1(m.c * k), f: r1(m.f * k) }); }
      else { const k = num($("#nu-ek").value); if (k >= 0) m.kcal = k; }
      const mu = multVal();
      if (mu !== 1) { Object.assign(m, { g: m.g ? r1(m.g * mu) : m.g, kcal: r1(m.kcal * mu), p: r1(m.p * mu), c: r1(m.c * mu), f: r1(m.f * mu) }); if (m.ing) m.ing.forEach(y => { y.g = r1(y.g * mu); }); }
      m.slot = $("#nu-slot").value; markDirty(m); saveNow(); closeSheet(); render(true); if (mu !== 1) toast(`Repas multiplié par ${fmtKg(mu)} ✓`); break; }
    case "nu-del": { const m = DB.meals.find(x => x.id === el.dataset.id); if (!m) break; m.deleted = true; markDirty(m); saveNow(); closeSheet(); render(true);
      toast("Supprimé", () => { m.deleted = false; markDirty(m); saveNow(); render(true); }); break; }
    case "nu-pcomp": { nu.slot = $("#nu-slot") ? $("#nu-slot").value : nu.slot; const i = +el.dataset.i, x = nu.photo.items[i]; openComp({ name: x.name, ing: x.ing, back: "photo", idx: i, est: x }); break; }
    case "nu-pretry": { const P = nu.photo; if (!P || !P.img) break; photoRun(Math.min(P.round || 0, PH_WAIT.length - 1)); break; }
    case "nu-pnew": { clearInterval(phTimer); if ($("#nu-slot")) nu.slot = $("#nu-slot").value; nu.photo = nu.photo || { items: [] }; nu.photo.run = null; nu.photo.items = nu.photo.items || []; openComp({ name: "", ing: [], back: "new" }); break; }
    case "nu-mcomp": { const m = DB.meals.find(x => x.id === el.dataset.id); if (!m) break; openComp({ name: m.name, ing: m.ing, back: "meal", mealId: m.id, est: m }); break; }
    case "cp-pick": { const f = CIQ && CIQ.foods.find(x => String(x[0]) === el.dataset.code); if (!f) break; const c = nu.comp; c.name = $("#cp-name").value;
      c.ing.push({ name: f[1], g: 100, per100: { kcal: f[3], p: f[4], c: f[5], f: f[6] }, src: "ciqual", ref: f[0] }); c.q = ""; compSheet();
      setTimeout(() => { const ins = $$(".sheet [data-ci]"); const last = ins[ins.length - 1]; if (last) { last.focus(); last.select(); } }, 50); break; }
    case "cp-ai": { const c = nu.comp; const q = c.q.trim(); if (!q) break; c.name = $("#cp-name").value; el.disabled = true; el.querySelector("b").textContent = "Estimation en cours…";
      (async () => { try { const r = await estimateIngredient(q); c.ing.push({ name: r.name, g: 100, per100: r.per100, src: "ia" }); c.q = ""; compSheet(); }
        catch (e) { toast(aiErr(e)); el.disabled = false; el.querySelector("b").textContent = `✦ Estimer « ${q} » avec l'IA`; } })(); break; }
    case "cp-del": { const c = nu.comp; c.name = $("#cp-name").value; c.ing.splice(+el.dataset.i, 1); compSheet(); break; }
    case "cp-ok": compDone(); break;
    case "cp-back": { const c = nu.comp; nu.comp = null; if (c && c.back === "meal") { const m = DB.meals.find(x => x.id === c.mealId); if (m) editMealSheet(m); else closeSheet(); } else photoSheet(); break; }
    case "nu-pdel": { nu.slot = $("#nu-slot").value; nu.photo.items.splice(+el.dataset.i, 1); photoSheet(); break; }
    case "nu-padd": { const slot = $("#nu-slot").value, mu = multVal(), grp = nu.photo.items.length > 1 ? uid() : null; for (const x of nu.photo.items) addMeal({ grp, slot, name: x.name, g: Math.round(x.g * mu), kcal: x.kcal * mu, p: x.p * mu, c: x.c * mu, f: x.f * mu, per100: { kcal: x.kcal * 100 / x.g, p: x.p * 100 / x.g, c: x.c * 100 / x.g, f: x.f * 100 / x.g }, src: x.ing ? "compo" : "photo", ing: x.ing ? x.ing.map(y => ({ ...y, g: y.g * mu })) : null });
      saveNow(); closeSheet(); render(true); toast("Repas ajouté ✓"); break; }
    case "nu-goal": {
      const N = DB.settings.nutri = { ...(DB.settings.nutri || {}) };
      const h = num($("#nu-h").value), a = num($("#nu-a").value);
      if ((h != null && !(h >= 120 && h <= 230)) || (a != null && !(a >= 14 && a <= 100))) { toast("Taille (cm) ou âge invalide."); break; }
      N.height = h; N.age = a; N.sex = $("#nu-s").value; N.activity = +$("#nu-act").value; N.mode = $("#nu-man").checked ? "manuel" : "auto";
      if (N.mode === "manuel") { for (const k of ["kcal", "p", "c", "f"]) N[k] = Math.round(num($("#nu-m" + k).value) || 0); if (!(N.kcal >= 1000 && N.kcal <= 6000)) { toast("Calories entre 1000 et 6000."); break; } }
      N.updatedAt = new Date().toISOString(); DB.settings.profileUpdatedAt = N.updatedAt; DB.settings.profileDirty = true; saveNow(); scheduleSync(); render(true); toast("Objectifs enregistrés ✓"); break;
    }
    case "ai-key": { const k = $("#ai-key").value.trim(); if (!/^[A-Za-z0-9._~-]{20,}$/.test(k)) { toast("Clé invalide : colle la clé complète copiée depuis Google AI Studio (sans espace)."); break; }
      try { localStorage.setItem("mpf.aikey", k); localStorage.removeItem("mpf.aimodel"); } catch (e) {}
      el.disabled = true;
      (async () => { try { await aiModels(true); render(true); toast("Coach IA activé ✓"); } catch (e) { try { localStorage.removeItem("mpf.aikey"); } catch (x) {} render(true); toast(aiErr(e)); } })(); break; }
    case "ai-send": aiSend($("#ai-q").value); break;
    case "ai-sugg": aiSend(el.textContent); break;
    case "ai-clear": aiSaveChat([]); render(true); break;
    case "brief-refresh": runBrief(true); break;
    case "ai-off": try { localStorage.removeItem("mpf.aikey"); localStorage.removeItem("mpf.aimodel"); localStorage.removeItem("mpf.coachbrief"); } catch (e) {} render(true); toast("Clé retirée de cet appareil."); break;
    case "check-update": (async () => {
      toast("Recherche d'une nouvelle version…");
      try {
        const r = await fetch("index.html?check=" + Date.now(), { cache: "no-store" }); const t = await r.text();
        const m = t.match(/app\.js\?v=([\d.]+)/); const latest = m ? m[1] : null;
        if (latest && latest !== APP_VERSION) {
          if (window.__mpfReg) { try { await window.__mpfReg.update(); } catch (e) {} }
          if ("caches" in window) { const ks = await caches.keys(); await Promise.all(ks.filter(k => k.startsWith("mpf-") && k !== "mpf-img" && k !== "mpf-fonts").map(k => caches.delete(k))); }
          toast("Version " + latest + " trouvée : rechargement…"); setTimeout(() => location.reload(), 800);
        } else toast(latest ? "Tu as déjà la dernière version (" + APP_VERSION + ") ✓" : "Impossible de vérifier (hors connexion ?)");
      } catch (e) { toast("Impossible de vérifier (hors connexion ?)"); }
    })(); break;
    case "wsave": saveWeight(); break;
    case "wdel": { const x = DB.weights.find(y => y.id === el.dataset.id); if (!x) break; x.deleted = true; markDirty(x); saveNow(); render(true);
      toast("Pesée supprimée", () => { x.deleted = false; markDirty(x); saveNow(); render(true); }); break; }
    case "wgoal": {
      const g = num($("#wg-goal").value), s0 = $("#wg-start").value.trim() === "" ? null : num($("#wg-start").value);
      if (!(g >= 30 && g <= 250) || (s0 != null && !(s0 >= 30 && s0 <= 250))) { toast("Valeurs invalides (entre 30 et 250 kg)."); break; }
      DB.settings.goalKg = g; DB.settings.startKg = s0; DB.settings.profileUpdatedAt = new Date().toISOString(); DB.settings.profileDirty = true; saveNow(); scheduleSync(); render(true); toast("Objectif enregistré ✓"); break;
    }
    case "sb-save": {
      const u = $("#sb-url").value.trim().replace(/\/+$/, ""), k = $("#sb-key").value.trim();
      if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(u)) { toast("URL attendue : https://xxxx.supabase.co"); break; }
      let isSecret = /service_role|sb_secret_/i.test(k);
      if (!isSecret && k.split(".").length === 3) { try { isSecret = /service_role/.test(atob(k.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); } catch (e) {} }
      if (isSecret) { toast("Ceci est une clé SECRÈTE : ne l'utilise jamais dans l'appli. Prends la clé publique."); break; }
      if (k.length < 20) { toast("Clé publique invalide."); break; }
      DB.sync.url = u; DB.sync.key = k; SB = null; saveNow(); render(true); break;
    }
    case "sb-reset": DB.sync.url = ""; DB.sync.key = ""; DB.sync.userId = null; DB.sync.cursor = {}; SB = null; saveNow(); render(true); break;
    case "sb-in": case "sb-up": {
      const email = $("#sb-email").value.trim(), pw = $("#sb-pw").value;
      if (!/^\S+@\S+\.\S+$/.test(email) || pw.length < 6) { toast("Indique ton e-mail et un mot de passe (8 caractères ou plus)."); break; }
      el.disabled = true; DB.sync.email = email;
      (async () => {
        try {
          const R = await remote();
          if (act === "sb-up") { const d = await R.signUp(email, pw); if (!d.session) { DB.sync.lastError = null; saveNow(); render(true); sheet(`<h2 class="disp">Vérifie tes e-mails</h2><p>Un lien de confirmation a été envoyé à <b>${esc(email)}</b>. Clique dessus, puis reviens ici et touche « Se connecter ».</p><div class="btns"><button class="btn pri" data-close>Compris</button></div>`); return; } }
          else await R.signIn(email, pw);
          DB.sync.lastError = null; await syncNow(true);
        } catch (e) { DB.sync.lastError = frErr(e); saveNow(); render(true); }
      })(); break;
    }
    case "sb-sync": syncNow(true); break;
    case "prog-add": pick.prog = el.dataset.s; pick.q = ""; pick.m = ""; pick.eq = ""; openPicker(); break;
    case "prog-remove": {
      const s0 = el.dataset.s, e = EXI[el.dataset.id];
      sheet(`<h2 class="disp">Retirer ?</h2><p><b>${esc(e.nom)}</b> ne sera plus proposé dans la séance ${s0}. Tes anciennes séries restent dans l'historique et les records. Tu peux le remettre à tout moment.</p>
        <div class="btns"><button class="btn pri" data-act="prog-remove-ok" data-s="${s0}" data-id="${e.id}">Retirer de la séance ${s0}</button><button class="btn ghost" data-close>Annuler</button></div>`); break;
    }
    case "prog-remove-ok": case "prog-restore": {
      const s0 = el.dataset.s, id = el.dataset.id; DB.settings.removed = DB.settings.removed || {};
      const L = removedOf(s0).filter(x => x !== id); if (act === "prog-remove-ok") L.push(id); DB.settings.removed[s0] = L;
      DB.settings.profileUpdatedAt = new Date().toISOString(); DB.settings.profileDirty = true; saveNow(); scheduleSync(); closeSheet(); render(true);
      toast(act === "prog-restore" ? `${EXI[id].nom} remis dans la séance ${s0} ✓` : `${EXI[id].nom} retiré de la séance ${s0}`); break;
    }
    case "add-ex": pick.prog = null; pick.q = ""; pick.m = ""; pick.eq = ""; openPicker(); setTimeout(() => { const q = $("#pk-q"); if (q && matchMedia("(pointer:fine)").matches) q.focus(); }, 50); break;
    case "pick-back": openPicker(); break;
    case "pick-ex": {
      const id = el.dataset.id;
      if (EXI[id]) { const e = EXI[id]; confirmPick({ id: e.id, nom: e.nom, machine: e.machine, series: e.series, type: e.type }); break; }
      if (LIB && LIB.byId[id]) confirmPick(libDef(LIB.byId[id])); break;
    }
    case "pick-ok": { const d = pick.def; if (!d) break; const n = parseInt(($("#pk-n") || {}).value, 10) || 3; const keep = !!($("#pk-keep") && $("#pk-keep").checked);
      if (pick.prog) { addToProgram(pick.prog, d, n); break; }
      if (EXI[d.id]) { const w = editorTarget(); w.entries[d.id] = { sets: Array.from({ length: n }, () => ({ kg: "", reps: "", done: false })), note: "", extra: true }; if (keep) { DB.settings.extras = DB.settings.extras || {}; const L = DB.settings.extras[w.session] = DB.settings.extras[w.session] || []; if (!L.some(x => x.id === d.id)) L.push({ id: d.id, nom: d.nom, series: n }); DB.settings.profileDirty = true; } touch(w); saveNow(); closeSheet(); render(true); toast("Exercice ajouté ✓"); }
      else addExtra({ ...d, series: n }, n, keep); break; }
    case "custom-ex": customForm(); break;
    case "custom-ok": {
      const name = $("#cx-name").value.trim(); if (name.length < 2) { toast("Donne un nom à ton exercice."); break; }
      const t = $("#cx-t").value, n = parseInt($("#cx-n").value, 10) || 3;
      const d = { id: "perso-" + uid().slice(0, 13).replace(/[^a-z0-9]/gi, ""), nom: name, machine: $("#cx-eq").value, series: n, reps: t === "time" ? [20, 45] : [8, 12], repos: 90, P: [$("#cx-m").value], S: [], custom: true };
      if (t === "time") d.type = "time";
      pick.def = d; addExtra(d, n, false); break;
    }
    case "rm-ex": {
      const sec = el.closest(".wex"); const id = sec.id.slice(3); const ent = w.entries[id];
      if (ent && ent.sets.some(x => x.done) && !confirm("Des séries sont déjà validées pour cet exercice. Le retirer de la séance ?")) break;
      delete w.entries[id]; touch(w); saveNow(); render(true); toast("Exercice retiré de la séance"); break;
    }
    case "rm-keep": { const L = (DB.settings.extras || {})[el.dataset.s] || []; DB.settings.extras[el.dataset.s] = L.filter(x => x.id !== el.dataset.id); DB.settings.profileUpdatedAt = new Date().toISOString(); DB.settings.profileDirty = true; saveNow(); scheduleSync(); render(true); toast("Retiré des prochaines séances " + el.dataset.s); break; }
    case "sb-mode": DB.sync.mode = "supabase"; saveNow(); render(true); break;
    case "gh-mode": DB.sync.mode = "github"; saveNow(); render(true); break;
    case "gh-in": {
      const repo = $("#gh-repo").value.trim().replace(/^https?:\/\/github\.com\//, "").replace(/\.git$/, "").replace(/\/+$/, "");
      const tok = $("#gh-token").value.trim();
      if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { toast("Dépôt attendu sous la forme propriétaire/nom."); break; }
      if (!/^(github_pat_|ghp_)[\w]{20,}$/.test(tok)) { toast("Jeton invalide : il commence par github_pat_"); break; }
      el.disabled = true;
      (async () => {
        DB.sync.ghRepo = repo; DB.sync.mode = "github";
        try { localStorage.setItem("mpf.ghtoken", tok); } catch (e) {}
        try {
          await ghRemote(ghCfg()).check();
          DB.sync.lastError = null; DB.settings.profileDirty = DB.settings.profileDirty || !!DB.settings.profileUpdatedAt;
          await syncNow(true);
        } catch (e) { try { localStorage.removeItem("mpf.ghtoken"); } catch (x) {} DB.sync.userId = null; DB.sync.lastError = frErr(e); saveNow(); render(true); }
      })(); break;
    }
    case "gh-out": try { localStorage.removeItem("mpf.ghtoken"); } catch (e) {} DB.sync.userId = null; DB.sync.lastError = null; saveNow(); render(true); toast("Déconnecté. Tes données restent sur cet appareil."); break;
    case "sb-out": (async () => { try { const R = await remote(); await R.signOut(); } catch (e) {} DB.sync.userId = null; DB.sync.lastError = null; saveNow(); render(true); toast("Déconnecté. Tes données restent sur cet appareil."); })(); break;
    case "dl-backup": { const raw = localStorage.getItem("mpf.backup.v5"); if (!raw) break; const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([raw], { type: "application/json" })); a.download = "programme-fitness-copie-v5.json"; document.body.appendChild(a); a.click(); a.remove(); break; }
    case "wipe": sheet(`<h2 class="disp">Tout effacer ?</h2><p>Cela supprime les ${DB.workouts.length} séance(s) et ${DB.weights.length} pesée(s) de ce navigateur. Ce qui est déjà synchronisé dans ton compte reste dans le cloud et reviendra à la prochaine connexion. Exporte une sauvegarde avant si tu as un doute.</p>
      <div class="btns"><button class="btn ghost" data-act="export">Exporter d'abord</button><button class="btn pri" data-act="wipe-ok">Effacer définitivement</button><button class="btn ghost" data-close>Annuler</button></div>`); break;
    case "wipe-ok": { const keep = DB.sync; DB = blankDB(); DB.sync = { ...DB.sync, url: keep.url, key: keep.key }; saveNow(); } closeSheet(); render(); toast("Données effacées."); break;
  }
}
view.addEventListener("click", handleAct);
view.addEventListener("input", ev => {
  const t = ev.target; const w = editorTarget(); if (!w) return;
  if (t.dataset.f === "kg" || t.dataset.f === "reps") {
    const row = t.closest(".srow"); const s = w.entries[row.dataset.ex].sets[+row.dataset.i];
    let v = t.value.replace(/[^\d.,]/g, ""); if (t.dataset.f === "reps") v = v.replace(/[.,]/g, "");
    if (v !== t.value) t.value = v;
    s[t.dataset.f] = v; t.classList.remove("bad");
    if (s.done) { const err = validSet(exOf(row.dataset.ex), s); if (err) { s.done = false; rowRefresh(row, exOf(row.dataset.ex), s); progRefresh(w); } }
    touch(w);
  } else if (t.dataset.f === "note") { w.entries[t.closest(".wex").id.slice(3)].note = t.value; touch(w); }
  else if (t.dataset.c) { w.cardio = w.cardio || {}; w.cardio[t.dataset.c] = t.value.replace(/[^\d.,]/g, ""); touch(w); }
  else if (t.dataset.w) { if (t.dataset.w === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(t.value)) return; w[t.dataset.w] = t.value; touch(w); }
});
view.addEventListener("keydown", ev => {
  if (ev.key !== "Enter") return; const t = ev.target; if (!t.dataset.f || t.dataset.f === "note") return;
  ev.preventDefault();
  if (t.dataset.f === "kg") $('[data-f="reps"]', t.closest(".srow")).focus();
  else { t.blur(); toggleSet(t.closest(".srow")); }
});

/* ───────────── PWA ───────────── */
if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(reg => {
    window.__mpfReg = reg;
    reg.addEventListener("updatefound", () => {
      const nw = reg.installing; nw && nw.addEventListener("statechange", () => {
        if (nw.state === "installed" && navigator.serviceWorker.controller) toast("Nouvelle version disponible", () => location.reload(), "Recharger");
      });
    });
  }).catch(() => {});
}

window.__mpf = { get db() { return DB; }, version: APP_VERSION, syncNow, mountRig };
render();
scheduleSync(800);
})();
