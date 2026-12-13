// Le schéma : briques et flèches, avec deux outils.
//   - Sélection : toucher pour sélectionner, glisser une brique pour la déplacer,
//     glisser dans le vide pour déplacer la vue, double-toucher le vide pour ajouter une brique.
//   - Lien (crayon) : glisser d'une brique A à une brique B = flèche : A devient disponible dans
//     l'équation de B. Les boucles ne se tracent pas : elles apparaissent quand une grandeur
//     figure dans sa propre équation.
// Zoom : pincement, ou Ctrl/Cmd + molette.

import { SIZE, inside, distToPolyline, layout } from "./trace.js";

export { SIZE };
const NS = "http://www.w3.org/2000/svg";
const TAP = 6; // px écran

const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
};

// Symbole d'une brique, avec les polices de KaTeX : « R_{max} » → R italique + indice droit.
function symbol(parent, tex, y, size) {
  const t = el("text", { x: 0, y, class: "sym", "text-anchor": "middle", "font-size": size }, parent);
  const m = tex.match(/^\\bar\{(.+)\}$/);
  const raw = m ? m[1] : tex;
  const i = raw.indexOf("_");
  const main = i < 0 ? raw : raw.slice(0, i), sub = i < 0 ? "" : raw.slice(i + 1);
  const greek = { alpha: "α", beta: "β", gamma: "γ", delta: "δ", eta: "η", kappa: "κ", lambda: "λ", mu: "μ",
    pi: "π", rho: "ρ", sigma: "σ", tau: "τ", phi: "φ", theta: "θ", epsilon: "ε", omega: "ω",
    chi: "χ", psi: "ψ", Delta: "Δ", Gamma: "Γ", Lambda: "Λ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Omega: "Ω" };
  const clean = (s) => s.replace(/\\(mathit|mathrm|text)\{([^}]*)\}/g, "$2")
    .replace(/\\([a-zA-Z]+)\s*/g, (_, g) => greek[g] ?? g).replace(/[{}]/g, "");
  el("tspan", {}, t).textContent = clean(main);
  if (sub) {
    const s = el("tspan", { class: "sub", dy: size * 0.22, "font-size": size * 0.6 }, t);
    s.textContent = clean(sub);
  }
  return t;
}

export function createCanvas(svg, cb) {
  let model = null, sel = null, info = { signes: {}, inutiles: new Set(), boucles: [], bad: new Set() };
  let view = { x: -400, y: -300, w: 800, h: 600 };
  let userView = false;
  let fitted = false;
  let lastW = 0, lastH = 0;
  let geom = {};
  let press = null;
  let tool = "select";
  const pointers = new Map();
  let pinch = null;
  let hoverTarget = null;
  let lastTap = { t: 0, x: 0, y: 0 };

  const defs = el("defs", {}, svg);
  const f = el("filter", { id: "ombre", x: "-30%", y: "-30%", width: "160%", height: "170%" }, defs);
  el("feDropShadow", { dx: 0, dy: 1.5, stdDeviation: 1.6, "flood-color": "#0d2a2d", "flood-opacity": 0.10 }, f);
  el("feDropShadow", { dx: 0, dy: 6, stdDeviation: 7, "flood-color": "#0d2a2d", "flood-opacity": 0.10 }, f);
  for (const cls of ["pos", "neg", "inutile", "sel"]) {
    const mk = el("marker", { id: `tip-${cls}`, viewBox: "0 0 12 12", refX: 9, refY: 6, markerWidth: 12, markerHeight: 12,
      orient: "auto-start-reverse", markerUnits: "userSpaceOnUse" }, defs);
    el("path", { d: "M1,1.5 L10.5,6 L1,10.5 Q3.2,6 1,1.5 z", class: `tip ${cls}` }, mk);
  }
  const root = el("g", {}, svg);
  const gLinks = el("g", { class: "links" }, root);
  const gNodes = el("g", { class: "nodes" }, root);
  const draft = el("path", { class: "draft" }, root);

  const applyView = () => svg.setAttribute("viewBox", `${view.x} ${view.y} ${view.w} ${view.h}`);
  const scale = () => {
    const r = svg.getBoundingClientRect();
    return Math.max(view.w / (r.width || 1), view.h / (r.height || 1));
  };
  const toSvg = (e) => {
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    return [p.x, p.y];
  };

  // Cadre la vue sur les briques, dans la zone laissée libre par la barre et le panneau.
  function fit() {
    if (!model) return;
    const r = svg.getBoundingClientRect();
    const W = r.width || 800, H = r.height || 600;
    const ins = cb.insets?.() ?? { top: 0, right: 0, bottom: 0, left: 0 };
    const aw = Math.max(W - ins.left - ins.right, 160), ah = Math.max(H - ins.top - ins.bottom, 160);
    let x0 = -120, y0 = -60, x1 = 120, y1 = 60;
    if (model.nodes.length) {
      x0 = y0 = Infinity; x1 = y1 = -Infinity;
      for (const n of model.nodes) {
        x0 = Math.min(x0, n.x - 80); x1 = Math.max(x1, n.x + 80);
        y0 = Math.min(y0, n.y - 60); y1 = Math.max(y1, n.y + 70);
      }
      for (const g of Object.values(geom)) {
        x0 = Math.min(x0, g.box[0] - 20); y0 = Math.min(y0, g.box[1] - 20);
        x1 = Math.max(x1, g.box[2] + 20); y1 = Math.max(y1, g.box[3] + 20);
      }
    }
    const s = Math.max((x1 - x0) / aw, (y1 - y0) / ah, 1 / 1.15);
    view = { w: W * s, h: H * s, x: (x0 + x1) / 2 - (ins.left + aw / 2) * s, y: (y0 + y1) / 2 - (ins.top + ah / 2) * s };
    applyView();
  }

  // ----- géométrie des flèches : voir trace.js -----
  // les boucles (déduites des équations) sont tracées comme des flèches d'une brique vers elle-même
  function computeGeom() {
    geom = layout({ nodes: model.nodes, links: [...model.links, ...info.boucles.map((b) => ({ id: b.id, from: b.node, to: b.node }))] });
  }

  // ----- dessin -----
  function nodeShape(n, g, cls, pad = 0) {
    if (n.kind === "var") return el("circle", { r: SIZE.var.r + pad, class: cls }, g);
    const s = SIZE[n.kind];
    const rx = n.kind === "aux" ? s.h / 2 + pad : 14 + pad;
    return el("rect", { x: -s.w / 2 - pad, y: -s.h / 2 - pad, width: s.w + 2 * pad, height: s.h + 2 * pad, rx, class: cls }, g);
  }

  /** info : { signes: {id → ±1|0}, inutiles: Set, boucles: [{ id, node, sign }], bad: Set(ids de briques) }. */
  function render(m, selection, inf = info) {
    model = m; sel = selection; info = { signes: {}, inutiles: new Set(), boucles: [], bad: new Set(), ...inf };
    computeGeom();
    gLinks.replaceChildren();
    gNodes.replaceChildren();
    const traits = [
      ...model.links.map((L) => ({ id: L.id, signe: info.signes[L.id] ?? 0, inutile: info.inutiles.has(L.id), boucle: false })),
      ...info.boucles.map((b) => ({ id: b.id, signe: b.sign, inutile: false, boucle: true })),
    ];
    for (const T of traits) {
      const g = geom[T.id];
      if (!g) continue;
      const cls = T.inutile ? "inutile" : T.signe < 0 ? "neg" : "pos";
      const isSel = sel?.type === "link" && sel.id === T.id;
      const grp = el("g", { class: `link ${cls}${T.boucle ? " boucle" : ""}${isSel ? " selected" : ""}`,
        ...(T.boucle ? {} : { "data-link": T.id }) }, gLinks);
      el("path", { d: g.d, class: "detour" }, grp); // coupe les traits déjà dessinés : un croisement se lit
      if (isSel) el("path", { d: g.d, class: "halo" }, grp);
      el("path", { d: g.d, class: "stroke", "marker-end": `url(#tip-${isSel ? "sel" : cls})` }, grp);
      if (!T.boucle) el("path", { d: g.d, class: "hit" }, grp);
      if (!T.inutile && T.signe && g.signe) {
        // signe à côté du trait, à l'endroit le plus dégagé (voir trace.js)
        el("circle", { cx: g.signe[0], cy: g.signe[1], r: 7.5, class: "badge-fond" }, grp);
        const t = el("text", { x: g.signe[0], y: g.signe[1] + 5.5, "text-anchor": "middle", class: "badge-t" }, grp);
        t.textContent = T.signe < 0 ? "−" : "+";
      }
    }
    for (const n of model.nodes) {
      const isSel = sel?.type === "node" && sel.id === n.id;
      const g = el("g", { class: `node ${n.kind}${isSel ? " selected" : ""}${hoverTarget === n.id ? " target" : ""}${info.bad.has(n.id) ? " invalide" : ""}`, "data-node": n.id,
        transform: `translate(${n.x},${n.y})` }, gNodes);
      if (isSel || hoverTarget === n.id) nodeShape(n, g, "ring", 6);
      nodeShape(n, g, "shape");
      const petit = n.kind === "aux" || n.tex.replace(/[\\{}]|mathit/g, "").length > 2; // c_R, R_max : un peu plus petit
      symbol(g, n.tex, petit ? 7 : 9, petit ? 21 : 27);
      const below = n.kind === "var" ? SIZE.var.r : SIZE[n.kind].h / 2;
      const name = el("text", { x: 0, y: below + 20, "text-anchor": "middle", class: "nom" }, g);
      name.textContent = n.nom;
    }
    // La vue ne bouge jamais d'elle-même : seulement au premier affichage et sur « recentrer ».
    if (!fitted) { fitted = true; fit(); }
  }

  // ----- tests de position -----
  const nodeAt = (p, pad = 6) => {
    for (let i = model.nodes.length - 1; i >= 0; i--) if (inside(model.nodes[i], p[0], p[1], pad)) return model.nodes[i];
    return null;
  };
  const linkAt = (p) => {
    let best = null, bd = 12 * scale();
    for (const L of model.links) {
      const g = geom[L.id];
      if (!g) continue;
      const d = distToPolyline(p, g.pts);
      if (d < bd) { bd = d; best = L; }
    }
    return best;
  };
  function targetOf(p, from) {
    const n = nodeAt(p, 10);
    return n ? { node: n } : null;
  }

  // ----- gestes -----
  svg.addEventListener("pointerdown", (e) => {
    if (!model || e.button > 0) return;
    try { svg.setPointerCapture(e.pointerId); } catch { /* pointeur synthétique */ }
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) {
      press = null;
      draft.setAttribute("d", "");
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), view: { ...view } };
      return;
    }
    const p = toSvg(e);
    const n = nodeAt(p);
    const c = [e.clientX, e.clientY];
    if (n) press = { type: "node", node: n, c0: c, p0: p, n0: [n.x, n.y], path: [[n.x, n.y], p], maxD: 0 };
    else {
      const L = linkAt(p);
      press = L ? { type: "link", link: L, c0: c } : { type: "pan", c0: c, p0: p, view: { ...view } };
    }
  });

  svg.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      let k = pinch.d / (d || 1);
      k = Math.min(Math.max(k, 240 / pinch.view.w), 6000 / pinch.view.w);
      const cx = pinch.view.x + pinch.view.w / 2, cy = pinch.view.y + pinch.view.h / 2;
      view = { w: pinch.view.w * k, h: pinch.view.h * k, x: cx - (pinch.view.w * k) / 2, y: cy - (pinch.view.h * k) / 2 };
      userView = true;
      applyView();
      return;
    }
    if (!press) return;
    const c = [e.clientX, e.clientY];
    const moved = Math.hypot(c[0] - press.c0[0], c[1] - press.c0[1]);
    if (press.type === "node" && moved > TAP) press.type = tool === "link" ? "draw" : "move";
    if (press.type === "draw") {
      const p = toSvg(e);
      press.path.push(p);
      press.maxD = Math.max(press.maxD, Math.hypot(p[0] - press.node.x, p[1] - press.node.y));
      draft.setAttribute("d", "M" + press.path.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(" L"));
      const tg = targetOf(p, press.node);
      const id = tg?.node?.id ?? null;
      const want = tg?.node?.id === press.node.id && press.maxD < 60 ? null : id;
      if (want !== hoverTarget) { hoverTarget = want; render(model, sel, info); }
    } else if (press.type === "move") {
      const p = toSvg(e);
      press.node.x = Math.round(press.n0[0] + p[0] - press.p0[0]);
      press.node.y = Math.round(press.n0[1] + p[1] - press.p0[1]);
      svg.classList.add("moving");
      render(model, sel, info);
    } else if (press.type === "pan" && moved > TAP) {
      const s = scale();
      view.x = press.view.x - (c[0] - press.c0[0]) * s;
      view.y = press.view.y - (c[1] - press.c0[1]) * s;
      userView = true;
      svg.classList.add("panning");
      applyView();
    }
  });

  const end = (e) => {
    pointers.delete(e.pointerId);
    if (pinch) { if (pointers.size < 2) pinch = null; return; }
    if (!press) return;
    svg.classList.remove("moving", "panning");
    const pr = press;
    press = null;
    draft.setAttribute("d", "");
    const hadHover = hoverTarget;
    hoverTarget = null;
    if (e.type === "pointercancel") { if (hadHover) render(model, sel, info); return; }
    if (pr.type === "node") cb.onSelect({ type: "node", id: pr.node.id });
    else if (pr.type === "link") cb.onSelect({ type: "link", id: pr.link.id });
    else if (pr.type === "pan") {
      const moved = Math.hypot(e.clientX - pr.c0[0], e.clientY - pr.c0[1]);
      if (moved > TAP) return;
      const now = Date.now();
      if (now - lastTap.t < 380 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 24) {
        lastTap.t = 0;
        cb.onAddAt?.(pr.p0);
      } else {
        lastTap = { t: now, x: e.clientX, y: e.clientY };
        cb.onSelect(null);
      }
    } else if (pr.type === "move") cb.onMoved(pr.node);
    else if (pr.type === "draw") {
      const p = toSvg(e);
      const tg = targetOf(p, pr.node);
      if (tg?.node && tg.node.id === pr.node.id) {
        if (pr.maxD >= 60) cb.onLink({ from: pr.node.id, to: pr.node.id });
        else cb.onSelect({ type: "node", id: pr.node.id });
      } else if (tg?.node) cb.onLink({ from: pr.node.id, to: tg.node.id });
      else { cb.onHint("Terminez la flèche sur une brique."); render(model, sel, info); }
    }
  };
  svg.addEventListener("pointerup", end);
  svg.addEventListener("pointercancel", end);

  svg.addEventListener("wheel", (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    zoomAt(toSvg(e), Math.exp(e.deltaY * 0.01));
  }, { passive: false });

  function zoomAt(p, k) {
    k = Math.min(Math.max(k, 240 / view.w), 6000 / view.w);
    view = { x: p[0] - (p[0] - view.x) * k, y: p[1] - (p[1] - view.y) * k, w: view.w * k, h: view.h * k };
    userView = true;
    applyView();
  }

  // Redimensionnement : on garde l'échelle et le centre (rien ne saute).
  new ResizeObserver(() => {
    const r = svg.getBoundingClientRect();
    if (!r.width || !r.height) return;
    if (!fitted || !lastW) { lastW = r.width; lastH = r.height; if (model) { fitted = true; fit(); } return; }
    const s = view.w / lastW, cx = view.x + view.w / 2, cy = view.y + view.h / 2;
    view = { w: r.width * s, h: r.height * s, x: cx - (r.width * s) / 2, y: cy - (r.height * s) / 2 };
    lastW = r.width; lastH = r.height;
    applyView();
  }).observe(svg);

  // Zone visible, en unités du schéma, hors barres et panneaux.
  function visible(mx = 0, my = 0) {
    const r = svg.getBoundingClientRect();
    const s = view.w / (r.width || 1);
    const ins = cb.insets?.() ?? { top: 0, right: 0, bottom: 0, left: 0 };
    const v = { x0: view.x + (ins.left + mx) * s, x1: view.x + (r.width - ins.right - mx) * s,
      y0: view.y + (ins.top + my) * s, y1: view.y + (r.height - ins.bottom - my) * s };
    if (v.x0 > v.x1) v.x0 = v.x1 = (v.x0 + v.x1) / 2;
    if (v.y0 > v.y1) v.y0 = v.y1 = (v.y0 + v.y1) / 2;
    return v;
  }

  return {
    render,
    recenter() { userView = false; fit(); },
    /** Recadre seulement si l'utilisateur n'a pas déplacé la vue. */
    ajuster() {
      if (!model) return;
      const v = visible(10, 10);
      if (model.nodes.some((n) => n.x < v.x0 || n.x > v.x1 || n.y < v.y0 || n.y > v.y1)) fit();
    },
    zoom(k) { zoomAt([view.x + view.w / 2, view.y + view.h / 2], k); },
    setTool(t) { tool = t; svg.dataset.outil = t; },
    /** Un point libre, dans la zone visible : près de pref si possible, à l'écart des briques et des flèches. */
    freeSpot(pref) {
      const v = visible(80, 60);
      const center = [(v.x0 + v.x1) / 2, (v.y0 + v.y1) / 2];
      const clamp = (p) => [Math.min(Math.max(p[0], v.x0), v.x1), Math.min(Math.max(p[1], v.y0), v.y1)];
      const start = pref ? clamp(pref) : center;
      const inside = (p) => p[0] >= v.x0 && p[0] <= v.x1 && p[1] >= v.y0 && p[1] <= v.y1;
      const free = (p) => !model.nodes.some((n) => Math.abs(n.x - p[0]) < 150 && Math.abs(n.y - p[1]) < 115)
        && !model.links.some((L) => geom[L.id] && distToPolyline(p, geom[L.id].pts) < 55);
      for (let rad = 0; rad <= 900; rad += 30) {
        const steps = rad ? Math.ceil((2 * Math.PI * rad) / 45) : 1;
        for (let k = 0; k < steps; k++) {
          const a = (k / steps) * 2 * Math.PI;
          const p = [start[0] + rad * Math.cos(a), start[1] + rad * 0.75 * Math.sin(a)];
          if (inside(p) && free(p)) return [Math.round(p[0]), Math.round(p[1])];
        }
      }
      return start.map(Math.round);
    },
  };
}
