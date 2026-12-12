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

export function drawChart(host, { t, y, ghost, log = false, unit = "" }) {
  host.replaceChildren();
  const W = Math.max(260, host.clientWidth || 360), H = 190;
  const m = { l: 40, r: 6, t: 10, b: 26 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  let vals = Array.from(y);
  if (ghost) vals = vals.concat(Array.from(ghost));
  vals = vals.filter(Number.isFinite);

  let ticks, sy, lo, hi;
  if (log) {
    const pos = vals.filter((v) => v > 0);
    lo = pos.length ? Math.min(...pos) : 1e-3;
    hi = pos.length ? Math.max(...pos) : 1;
    const l0 = Math.floor(Math.log10(lo)), l1 = Math.max(Math.ceil(Math.log10(hi)), l0 + 1);
    ticks = [];
    for (let e = l0; e <= l1; e++) ticks.push(10 ** e);
    sy = (v) => m.t + ih - ((Math.log10(Math.max(v, 10 ** l0)) - l0) / (l1 - l0)) * ih;
  } else {
    lo = Math.min(0, ...vals);
    hi = Math.max(...vals);
    if (hi - lo < 1e-9) hi = lo + (Math.abs(lo) || 1);
    ticks = niceTicks(lo, hi * 1.06);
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
  for (const tt of [0, 50, 100, 150, 200]) {
    const last = tt === 200;
    s += `<text class="tick" x="${last ? W - m.r : sx(tt)}" y="${H - 6}" text-anchor="${last ? "end" : "middle"}">${tt}${last ? " ans" : ""}</text>`;
  }
  s += `<defs><linearGradient id="aire-grad" x1="0" x2="0" y1="0" y2="1"><stop offset="0" class="aire-haut"/><stop offset="1" class="aire-bas"/></linearGradient></defs>`;
  const d = path(y);
  if (!log && d && !d.slice(1).includes("M")) {
    const base = sy(Math.max(lo, 0)).toFixed(1);
    s += `<path class="aire" d="${d}L${sx(t[t.length - 1]).toFixed(1)},${base}L${sx(t[0]).toFixed(1)},${base}Z"/>`;
  }
  if (ghost) s += `<path class="ghost" d="${path(ghost)}"/>`;
  s += `<path class="serie" d="${d}"/>`;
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
