// Graphe temporel sobre : lignes horizontales seules, pas de cadre,
// un titre qui énonce le résultat, une courbe fantôme pour comparer.

import { fmtNum } from "./model.js";

function niceTicks(lo, hi, n = 5) {
  const raw = (hi - lo) / n;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw) || 10 * p;
  const a = Math.floor(lo / step + 1e-9) * step, b = Math.ceil(hi / step - 1e-9) * step;
  const ticks = [];
  for (let v = a; v <= b + step / 2; v += step) ticks.push(+v.toPrecision(12));
  return ticks;
}

/** Une phrase qui dit ce que fait la courbe. */
export function headline(sujet, t, y) {
  const nom = sujet.charAt(0).toUpperCase() + sujet.slice(1);
  const n = y.length, y0 = y[0], yN = y[n - 1];
  let iMax = 0, min = Infinity;
  for (let i = 0; i < n; i++) { if (y[i] > y[iMax]) iMax = i; min = Math.min(min, y[i]); }
  const max = y[iMax];
  if ((max - min) / Math.max(Math.abs(max), 1e-9) < 1e-3) return `${nom} reste stable à ${fmtNum(y0)}`;
  const settled = Math.abs(yN - y[n - 21]) / Math.max(Math.abs(yN), 1e-9) < 0.01;
  if (iMax > 0 && iMax < n - 1) {
    const yr = Math.round(t[iMax]);
    if (yN < 0.8 * max) return `${nom} culmine à ${fmtNum(max)} en année ${yr}, puis tombe à ${fmtNum(yN)}`;
    return `${nom} culmine à ${fmtNum(max)} en année ${yr}, puis se stabilise vers ${fmtNum(yN)}`;
  }
  if (iMax === n - 1) return settled ? `${nom} monte puis se stabilise vers ${fmtNum(yN)}` : `${nom} croît jusqu'à ${fmtNum(yN)} en 200 ans`;
  return settled ? `${nom} baisse puis se stabilise vers ${fmtNum(yN)}` : `${nom} décroît jusqu'à ${fmtNum(yN)} en 200 ans`;
}

// L'ancienne courbe (fantôme) élargit l'échelle au plus d'une fois l'étendue de la courbe actuelle
// (d'une décade en échelle log) : la courbe actuelle garde au moins la moitié de la hauteur, et le
// fantôme qui dépasse est coupé au bord du graphe.
export function echelle(y, ghost, log = false) {
  const finis = (a) => Array.from(a ?? []).filter((v) => Number.isFinite(v) && (!log || v > 0));
  const Y = finis(y), G = finis(ghost);
  if (log) {
    const f = (a) => a.map(Math.log10);
    const ly = f(Y.length ? Y : [1e-3, 1]), lg = f(G);
    const lo = Math.min(...ly), hi = Math.max(...ly);
    const lo2 = lg.length ? Math.max(Math.min(lo, ...lg), lo - 1) : lo, hi2 = lg.length ? Math.min(Math.max(hi, ...lg), hi + 1) : hi;
    return { lo: 10 ** lo2, hi: 10 ** hi2, coupe: lg.some((v) => v < lo2 - 1e-9 || v > hi2 + 1e-9) };
  }
  if (!Y.length) Y.push(0, 1);
  let lo = Math.min(0, ...Y), hi = Math.max(...Y);
  if (hi - lo < 1e-9) hi = lo + (Math.abs(lo) || 1);
  const e = hi - lo;
  const lo2 = G.length ? Math.max(Math.min(lo, ...G), lo - e) : lo, hi2 = G.length ? Math.min(Math.max(hi, ...G), hi + e) : hi;
  return { lo: lo2, hi: hi2, coupe: G.some((v) => v < lo2 - 1e-9 * e || v > hi2 + 1e-9 * e) };
}

/**
 * La durée montrée : 200 ans, sauf si une grandeur s'emballe (plus de dix mille fois son départ, et plus de 10 000) ;
 * on s'arrête alors vers ce moment, sinon tout le reste serait écrasé contre l'axe.
 */
export function horizon(t, series) {
  let j = t.length - 1;
  for (const y of series) {
    const seuil = 1e4 * Math.max(1, Math.abs(y[0]));
    for (let i = 0; i < j; i++) if (!(Math.abs(y[i]) < seuil)) { j = i; break; }
  }
  return Math.min(t[t.length - 1], Math.max(20, Math.ceil(t[j] / 20) * 20));
}

let nClip = 0;
// fin : la dernière année montrée ; avec : { y, nom }, une autre grandeur de même unité, en trait fin ;
// seuil : une ligne repère (P = 1), l'échelle s'arrêtant alors à trois fois ce seuil.
export function drawChart(host, { t, y, ghost, log = false, unit = "", fin = null, avec = null, seuil = null }) {
  const nFin = fin ? t.findIndex((x) => x >= fin - 1e-9) + 1 || t.length : t.length;
  if (nFin < t.length) {
    const c = (a) => (a ? a.slice(0, nFin) : a);
    [t, y, ghost] = [c(t), c(y), c(ghost)];
    if (avec) avec = { ...avec, y: c(avec.y) };
  }
  host.replaceChildren();
  const W = Math.max(260, host.clientWidth || 360), H = 190;
  const m = { l: 40, r: 6, t: 10, b: 26 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  let { lo, hi, coupe } = echelle(y, ghost, log);
  if (avec) hi = Math.max(hi, Math.min(2 * hi, avec.y.reduce((a, v) => Math.max(a, v), 0)));
  if (seuil !== null) hi = Math.min(Math.max(hi, 1.2 * seuil), 3 * seuil);
  let ticks, sy;
  if (log) {
    const l0 = Math.floor(Math.log10(lo)), l1 = Math.max(Math.ceil(Math.log10(hi)), l0 + 1);
    ticks = [];
    for (let e = l0; e <= l1; e++) ticks.push(10 ** e);
    sy = (v) => m.t + ih - ((Math.log10(Math.max(v, 10 ** l0)) - l0) / (l1 - l0)) * ih;
  } else {
    ticks = niceTicks(lo, hi + (hi - lo) * 0.06);
    lo = ticks[0]; hi = ticks[ticks.length - 1];
    sy = (v) => m.t + ih - ((v - lo) / (hi - lo)) * ih;
  }
  const tEnd = t[t.length - 1];
  const sx = (tt) => m.l + (tt / tEnd) * iw;
  const path = (arr) => {
    let d = "", pen = false;
    for (let i = 0; i < arr.length; i++) {
      if (!Number.isFinite(arr[i]) || (log && arr[i] <= 0)) { pen = false; continue; }
      d += `${pen ? "L" : "M"}${sx(t[i]).toFixed(1)},${sy(arr[i]).toFixed(1)}`;
      pen = true;
    }
    return d;
  };
  const fmtTick = (v) => (log ? (v >= 1 ? fmtNum(v) : v.toLocaleString("fr-FR")) : fmtNum(v));

  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img">`;
  for (const v of ticks) {
    const yy = sy(v).toFixed(1);
    s += `<line class="grid${v === 0 && !log ? " zero" : ""}" x1="${m.l}" x2="${W - m.r}" y1="${yy}" y2="${yy}"/>`;
    s += `<text class="tick" x="${m.l - 8}" y="${+yy + 4}" text-anchor="end">${fmtTick(v)}</text>`;
  }
  for (const tt of [0, 1, 2, 3, 4].map((k) => Math.round((k * tEnd) / 4))) {
    const last = tt === Math.round(tEnd);
    s += `<text class="tick" x="${last ? W - m.r : sx(tt)}" y="${H - 6}" text-anchor="${last ? "end" : "middle"}">${tt}${last ? " ans" : ""}</text>`;
  }
  const d = path(y);
  const id = `cadre-${++nClip}`;
  s += `<clipPath id="${id}"><rect x="${m.l}" y="${m.t - 2}" width="${iw}" height="${ih + 4}"/></clipPath>`;
  if (seuil !== null) s += `<line class="seuil" x1="${m.l}" x2="${W - m.r}" y1="${sy(seuil).toFixed(1)}" y2="${sy(seuil).toFixed(1)}"/>`;
  if (avec) {
    s += `<path class="avec" clip-path="url(#${id})" d="${path(avec.y)}"/>`;
    // le nom, le long de la courbe, là où elle est le plus haut dans le cadre
    let k = 0;
    for (let i = 0; i < avec.y.length; i++) if (avec.y[i] <= hi && avec.y[i] >= avec.y[k]) k = i;
    const x = sx(t[k]), droite = x > W * 0.5;
    s += `<text class="tick avec-nom" x="${x + (droite ? -8 : 8)}" y="${Math.max(m.t + 10, sy(avec.y[k]) + 4)}" text-anchor="${droite ? "end" : "start"}">${avec.nom}</text>`;
  }
  if (ghost) {
    s += `<path class="ghost" clip-path="url(#${id})" d="${path(ghost)}"/>`;
    if (coupe) s += `<text class="tick fantome-note" x="${W - m.r}" y="${m.t + 10}" text-anchor="end">ancienne courbe hors cadre</text>`;
  }
  s += `<path class="serie" clip-path="url(#${id})" d="${d}"/>`;
  s += `<line class="cross" y1="${m.t}" y2="${m.t + ih}" x1="-10" x2="-10"/><circle class="dot" r="4" cx="-10" cy="-10"/>`;
  s += `<rect class="hover" x="${m.l}" y="${m.t}" width="${iw}" height="${ih}"/></svg>`;
  host.insertAdjacentHTML("beforeend", s);
  const tip = document.createElement("div");
  tip.className = "infobulle";
  host.appendChild(tip);

  const svg = host.querySelector("svg");
  const cross = svg.querySelector(".cross"), dot = svg.querySelector(".dot");
  const move = (e) => {
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(t.length - 1, Math.round(((x - m.l) / iw) * (t.length - 1))));
    const X = sx(t[i]), Y = sy(y[i]);
    cross.setAttribute("x1", X); cross.setAttribute("x2", X);
    dot.setAttribute("cx", X); dot.setAttribute("cy", Y);
    tip.innerHTML = `<b>${fmtNum(y[i])}</b>${unit} · année ${Math.round(t[i])}`;
    tip.style.left = `${(X / W) * 100}%`;
    tip.style.top = `${(Y / H) * 100}%`;
    tip.classList.toggle("left", X > W * 0.6);
    host.classList.add("hovering");
  };
  const leave = () => host.classList.remove("hovering");
  svg.addEventListener("pointermove", move);
  svg.addEventListener("pointerdown", move);
  svg.addEventListener("pointerleave", leave);
}
