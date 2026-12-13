// Tracé des flèches, sans DOM : pour chaque flèche on essaie quelques formes
// (courbure d'une flèche, côté d'une boucle, point d'accroche d'un lien sur une flèche)
// et on garde celle qui gêne le moins : pas de trait à travers une brique ou son nom,
// pas deux traits qui courent l'un sur l'autre, des arrivées distinctes sur une même brique.
// Les croisements francs restent permis : ils se lisent (le trait du dessus est détouré).

export const SIZE = { var: { r: 34 }, stock: { w: 112, h: 64 }, param: { w: 92, h: 36 } };

export function inside(n, x, y, pad = 0) {
  const dx = x - n.x, dy = y - n.y;
  if (n.kind === "var") return Math.hypot(dx, dy) <= SIZE.var.r + pad;
  const s = SIZE[n.kind];
  return Math.abs(dx) <= s.w / 2 + pad && Math.abs(dy) <= s.h / 2 + pad;
}

const quad = (p0, c, p2, t) => [
  (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p2[0],
  (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p2[1],
];
const cubic = (p0, c1, c2, p3, t) => {
  const u = 1 - t;
  return [
    u ** 3 * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t ** 3 * p3[0],
    u ** 3 * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t ** 3 * p3[1],
  ];
};

// Premier t (en partant de a vers b) où le point sort de la forme du nœud.
function exitT(fn, n, a, b, pad) {
  let lo = a, hi = b;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    const [x, y] = fn(mid);
    if (inside(n, x, y, pad)) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

export function distToPolyline(p, pts) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i - 1], [x2, y2] = pts[i];
    const dx = x2 - x1, dy = y2 - y1;
    const L2 = dx * dx + dy * dy || 1;
    let t = ((p[0] - x1) * dx + (p[1] - y1) * dy) / L2;
    t = Math.max(0, Math.min(1, t));
    best = Math.min(best, Math.hypot(p[0] - (x1 + t * dx), p[1] - (y1 + t * dy)));
  }
  return best;
}

const chemin = (pts) => "M" + pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" L");
function sample(fn, t0, t1, n = 36) {
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(fn(t0 + ((t1 - t0) * i) / n));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  // grossier : un point sur trois, pour mesurer vite la gêne
  const grossier = pts.filter((_, i) => i % 3 === 0 || i === n);
  return { pts, grossier, mid: pts[Math.floor(n / 2)], box: [x0, y0, x1, y1] };
}

// ----- les formes possibles -----
// Flèche : arc de A à B, courbé de k × la distance (k > 0 : vers la gauche du sens de la flèche,
// si bien que A → B et B → A se séparent d'eux-mêmes).
export const COURBURES = [0.2, 0.3, 0.12, 0.42, 0.04, -0.12, -0.2, -0.3, -0.42];
function arc(A, B, k) {
  const p0 = [A.x, A.y], p2 = [B.x, B.y];
  const dx = p2[0] - p0[0], dy = p2[1] - p0[1], d = Math.hypot(dx, dy) || 1;
  const c = [(p0[0] + p2[0]) / 2 - dy * k, (p0[1] + p2[1]) / 2 + dx * k];
  const fn = (t) => quad(p0, c, p2, t);
  return sample(fn, exitT(fn, A, 0, 1, 2), 1 - exitT((t) => fn(1 - t), B, 0, 1, 5));
}

// Boucle : une oreille posée sur le bord de la brique, dans la direction a (degrés, -90 = au-dessus).
export const COTES = [-90, -45, -135, 0, 180, 45, 135, 90];
function reach(n, u) {
  if (n.kind === "var") return SIZE.var.r;
  const s = SIZE[n.kind];
  return Math.min(s.w / 2 / (Math.abs(u[0]) || 1e-9), s.h / 2 / (Math.abs(u[1]) || 1e-9));
}
function boucle(A, deg) {
  const a = (deg * Math.PI) / 180, u = [Math.cos(a), Math.sin(a)], v = [-u[1], u[0]];
  const ext = reach(A, u);
  const P = (r, s) => [A.x + u[0] * r + v[0] * s, A.y + u[1] * r + v[1] * s];
  const pied = (s) => { // un pied à l'intérieur de la brique, près du bord
    let r = ext - 6;
    while (r > 0 && !inside(A, ...P(r, s), -2)) r -= 3;
    return P(r, s);
  };
  const s = pied(-24), e = pied(24), c1 = P(ext + 112, -105), c2 = P(ext + 112, 105);
  const fn = (t) => cubic(s, c1, c2, e, t);
  return sample(fn, exitT(fn, A, 0, 0.5, 2), 1 - exitT((t) => fn(1 - t), A, 0, 0.5, 4));
}

// Lien sur une flèche : il rejoint la flèche et s'y fond, comme un affluent, au point d'accroche f
// (fraction de la flèche) : il arrive dans le sens de la flèche, tangent à elle. k : courbure du départ.
const ACCROCHES = [0.45, 0.3, 0.6, 0.2, 0.72];
const COURBURES_LIEN = [0.1, -0.1, 0.24, -0.24, 0.4, -0.4, 0];
export const FUSION = 40; // longueur sur laquelle le lien se confond avec la flèche
function lien(A, hote, f, k) {
  const n = hote.pts.length - 1, it = Math.min(Math.max(Math.round(n * f), 1), n - 1);
  const T = hote.pts[it];
  const [h0, h1] = [hote.pts[it - 1], hote.pts[it + 1]];
  const hl = Math.hypot(h1[0] - h0[0], h1[1] - h0[1]) || 1, h = [(h1[0] - h0[0]) / hl, (h1[1] - h0[1]) / hl];
  const p0 = [A.x, A.y];
  const dx = T[0] - p0[0], dy = T[1] - p0[1], d = Math.hypot(dx, dy) || 1;
  const Lc = Math.min(Math.max(0.45 * d, 30), 110);
  const c1 = [p0[0] + dx * 0.35 - dy * k, p0[1] + dy * 0.35 + dx * k];
  const c2 = [T[0] - h[0] * Lc, T[1] - h[1] * Lc];
  const fn = (t) => cubic(p0, c1, c2, T, t);
  const g = sample(fn, exitT(fn, A, 0, 1, 3), 1);
  g.target = T;
  // une source en aval du point d'accroche obligerait le lien à faire demi-tour
  g.demiTour = Math.max(0, (-dx * h[0] - dy * h[1]) / d);
  return g;
}

// ----- ce qui gêne -----
const PRES = 14; // deux traits à moins de 14 unités courent l'un sur l'autre

// Le nom écrit sous une brique est aussi un obstacle.
function obstacles(nodes) {
  const out = [];
  for (const n of nodes) {
    const below = n.kind === "var" ? SIZE.var.r : SIZE[n.kind].h / 2;
    const w = (n.nom?.length ?? 6) * 7 + 10;
    out.push({ id: n.id, n, nom: [n.x - w / 2, n.y + below + 6, n.x + w / 2, n.y + below + 25] });
  }
  return out;
}
const dansRect = (r, x, y, pad) => x >= r[0] - pad && x <= r[2] + pad && y >= r[1] - pad && y <= r[3] + pad;
const loin = (a, b, m) => a[0] > b[2] + m || b[0] > a[2] + m || a[1] > b[3] + m || b[1] > a[3] + m;

function gene(g, propre, autres, obs, opts = {}) {
  let c = 0;
  const pts = g.pts;
  for (let i = 0; i < pts.length; i += 2) {
    const [x, y] = pts[i];
    for (const o of obs) {
      if (!propre.has(o.id) && inside(o.n, x, y, 10)) c += 60;
      if (dansRect(o.nom, x, y, 2)) c += 30;
    }
  }
  for (const [id, h] of autres) {
    // deux liens qui visent le même point d'une flèche (même s'ils arrivent de part et d'autre)
    if (g.target && h.target) {
      const d = Math.hypot(g.target[0] - h.target[0], g.target[1] - h.target[1]);
      if (d < 34) c += 12 * (34 - d);
    }
    if (loin(g.box, h.box, PRES)) continue;
    for (let i = 0; i < pts.length; i += 2) {
      if (opts.hote === id && Math.hypot(pts[i][0] - g.target[0], pts[i][1] - g.target[1]) < FUSION + 10) continue;
      const d = distToPolyline(pts[i], h.grossier);
      if (d < PRES) c += 2 * (PRES - d);
    }
  }
  if (g.demiTour) c += g.demiTour * 160;
  return c;
}

/**
 * La géométrie de toutes les flèches : { [id]: { pts, d, mid, box, target?, signe? } }.
 * signe : où écrire + ou − (à côté du trait, là où rien d'autre n'est écrit).
 */
export function layout(model) {
  const N = Object.fromEntries(model.nodes.map((n) => [n.id, n]));
  const obs = obstacles(model.nodes);
  const fleches = model.links.filter((L) => !L.toLink && N[L.from] && N[L.to]);
  const liens = model.links.filter((L) => L.toLink && N[L.from]);
  const geom = {};

  // Une passe : chaque flèche prend la forme la moins gênante, compte tenu des autres déjà posées.
  const placer = (L) => {
    const surElle = new Set(model.links.filter((M) => M.toLink === L.id).map((M) => M.id));
    const autres = Object.entries(geom).filter(([id]) => id !== L.id && !surElle.has(id));
    let best = null, bc = Infinity;
    const essayer = (g, pref, propre, opts) => {
      const c = pref + gene(g, propre, autres, obs, opts);
      if (c < bc - 1e-6) { bc = c; best = g; }
    };
    if (L.toLink) {
      const hote = geom[L.toLink];
      if (!hote) { delete geom[L.id]; return; }
      ACCROCHES.forEach((f, i) => COURBURES_LIEN.forEach((k, j) =>
        essayer(lien(N[L.from], hote, f, k), 6 * i + 3 * j, new Set([L.from]), { hote: L.toLink })));
    } else if (L.from === L.to) {
      COTES.forEach((a) => {
        const ecart = Math.abs(((a + 90 + 540) % 360) - 180); // 0 au-dessus, 180 en dessous
        essayer(boucle(N[L.from], a), ecart * 0.25, new Set([L.from]));
      });
    } else {
      COURBURES.forEach((k) => essayer(arc(N[L.from], N[L.to], k), Math.abs(k - 0.2) * 40, new Set([L.from, L.to])));
    }
    geom[L.id] = best;
  };
  for (let passe = 0; passe < 2; passe++) {
    for (const L of fleches) placer(L);
    for (const L of liens) placer(L);
  }

  // Les signes : à côté du trait, du côté et à l'endroit les plus dégagés.
  const poses = [];
  for (const L of fleches) {
    const g = geom[L.id];
    const n = g.pts.length - 1;
    const boucleL = L.from === L.to;
    const fractions = boucleL ? [0.22, 0.78, 0.35, 0.65] : [0.55, 0.45, 0.65, 0.35, 0.72, 0.28];
    let best = null, bc = Infinity;
    fractions.forEach((f, fi) => [boucleL ? -1 : 1, boucleL ? 1 : -1].forEach((cote, ci) => {
      const i = Math.min(Math.max(Math.round(n * f), 1), n - 1);
      const [x0, y0] = g.pts[i - 1], [x1, y1] = g.pts[i + 1];
      const d = Math.hypot(x1 - x0, y1 - y0) || 1;
      const p = [g.pts[i][0] - ((y1 - y0) / d) * 13 * cote, g.pts[i][1] + ((x1 - x0) / d) * 13 * cote];
      let c = fi * 2 + ci * 3;
      for (const [id, h] of Object.entries(geom)) {
        const dd = distToPolyline(p, h.pts);
        const min = id === L.id ? 10 : 15;
        if (dd < min) c += (min - dd) * 8;
      }
      for (const o of obs) {
        if (inside(o.n, p[0], p[1], 8)) c += 100;
        if (dansRect(o.nom, p[0], p[1], 6)) c += 60;
      }
      for (const q of poses) { const dq = Math.hypot(p[0] - q[0], p[1] - q[1]); if (dq < 18) c += (18 - dq) * 8; }
      if (c < bc) { bc = c; best = p; }
    }));
    g.signe = best;
    poses.push(best);
  }
  for (const g of Object.values(geom)) {
    g.d = chemin(g.pts);
    if (g.target) { // le détourage s'arrête là où le lien se fond dans la flèche, sinon il la couperait
      const avant = g.pts.filter((p) => Math.hypot(p[0] - g.target[0], p[1] - g.target[1]) > FUSION);
      g.detour = avant.length > 1 ? chemin(avant) : "";
    }
  }
  return geom;
}
