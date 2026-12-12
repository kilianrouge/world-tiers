// Le schéma : nœuds, flèches tracées à main levée (façon Loopy), sélection.
// Gestes :
//   - glisser depuis un nœud vers un autre nœud : flèche ;
//   - glisser depuis un nœud et revenir dessus : boucle ;
//   - glisser depuis un nœud vers une flèche : modulation ;
//   - toucher : sélectionner ; appui long puis glisser : déplacer un nœud ;
//   - glisser dans le vide : déplacer la vue ; molette ou deux doigts : zoom.

const NS = "http://www.w3.org/2000/svg";
const SIZE = { var: { r: 30 }, stock: { w: 96, h: 56 }, param: { w: 84, h: 34 } };
const LONG_PRESS = 380;
const TAP = 7; // px écran

const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
};

function inside(n, x, y, pad = 0) {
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

function distToPolyline(p, pts) {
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

// Texte d'un symbole : « R_{max} » → R + indice.
function symbol(parent, tex, x, y, size) {
  const t = el("text", { x, y, class: "sym", "text-anchor": "middle", "font-size": size }, parent);
  const m = tex.match(/^\\bar\{(.+)\}$/);
  const raw = m ? m[1] : tex;
  const [main, sub] = raw.split("_");
  const a = el("tspan", {}, t);
  a.textContent = main;
  if (sub) {
    const s = el("tspan", { class: "sub", "baseline-shift": "sub", "font-size": size * 0.62 }, t);
    s.textContent = sub.replace(/[{}]/g, "");
  }
  return t;
}

export function createCanvas(svg, cb) {
  let model = null, sel = null, kinds = {};
  let view = { x: -400, y: -300, w: 800, h: 600 };
  let userView = false;
  let geom = {};
  let press = null;
  const pointers = new Map();
  let pinch = null;
  let hoverTarget = null;

  const root = el("g", {}, svg);
  const gLinks = el("g", { class: "links" }, root);
  const gNodes = el("g", { class: "nodes" }, root);
  const draft = el("path", { class: "draft" }, root);
  // pointe de flèche
  const defs = el("defs", {}, svg);
  for (const [id, cls] of [["tip-pos", "pos"], ["tip-neg", "neg"], ["tip-mod", "mod"], ["tip-sel", "sel"]]) {
    const mk = el("marker", { id, viewBox: "0 0 10 10", refX: 8.5, refY: 5, markerWidth: 7, markerHeight: 7,
      orient: "auto-start-reverse", markerUnits: "userSpaceOnUse" }, defs);
    el("path", { d: "M0,0.5 L10,5 L0,9.5 z", class: `tip ${cls}` }, mk);
    mk.setAttribute("markerWidth", 11); mk.setAttribute("markerHeight", 11);
  }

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

  function fit() {
    if (!model || !model.nodes.length) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of model.nodes) {
      x0 = Math.min(x0, n.x - 70); x1 = Math.max(x1, n.x + 70);
      y0 = Math.min(y0, n.y - 150); y1 = Math.max(y1, n.y + 60);
    }
    const r = svg.getBoundingClientRect();
    const aspect = (r.width || 4) / (r.height || 3);
    let w = Math.max(x1 - x0 + 80, 560), h = Math.max(y1 - y0 + 60, 360);
    if (w / h < aspect) w = h * aspect; else h = w / aspect;
    view = { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w, h };
    applyView();
  }

  // ----- géométrie des flèches -----
  function computeGeom() {
    geom = {};
    const N = Object.fromEntries(model.nodes.map((n) => [n.id, n]));
    for (const L of model.links) {
      if (L.toLink) continue;
      const A = N[L.from], B = N[L.to];
      let fn;
      if (L.from === L.to) {
        const top = A.kind === "var" ? -SIZE.var.r : -SIZE[A.kind].h / 2;
        const s = [A.x - 24, A.y + top + 6], e = [A.x + 24, A.y + top + 6];
        const c1 = [A.x - 105, A.y + top - 112], c2 = [A.x + 105, A.y + top - 112];
        fn = (t) => cubic(s, c1, c2, e, t);
        const t0 = exitT(fn, A, 0, 0.5, 2), t1 = 1 - exitT((t) => fn(1 - t), A, 0, 0.5, 4);
        geom[L.id] = sample(fn, t0, t1);
      } else {
        const p0 = [A.x, A.y], p2 = [B.x, B.y];
        const dx = p2[0] - p0[0], dy = p2[1] - p0[1], d = Math.hypot(dx, dy) || 1;
        const c = [(p0[0] + p2[0]) / 2 - (dy / d) * 0.2 * d, (p0[1] + p2[1]) / 2 + (dx / d) * 0.2 * d];
        fn = (t) => quad(p0, c, p2, t);
        const t0 = exitT(fn, A, 0, 1, 2);
        const t1 = 1 - exitT((t) => fn(1 - t), B, 0, 1, 5);
        geom[L.id] = sample(fn, t0, t1);
      }
    }
    for (const L of model.links) {
      if (!L.toLink || !geom[L.toLink]) continue;
      const A = N[L.from];
      const target = geom[L.toLink].mid;
      const p0 = [A.x, A.y];
      const dx = target[0] - p0[0], dy = target[1] - p0[1], d = Math.hypot(dx, dy) || 1;
      const p2 = [target[0] - (dx / d) * 9, target[1] - (dy / d) * 9];
      const c = [(p0[0] + p2[0]) / 2 - (dy / d) * 0.12 * d, (p0[1] + p2[1]) / 2 + (dx / d) * 0.12 * d];
      const fn = (t) => quad(p0, c, p2, t);
      geom[L.id] = sample(fn, exitT(fn, A, 0, 1, 3), 1);
      geom[L.id].target = target;
    }
  }
  function sample(fn, t0, t1, n = 36) {
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(fn(t0 + ((t1 - t0) * i) / n));
    const d = "M" + pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" L");
    return { pts, d, mid: pts[Math.floor(n / 2)] };
  }

  // ----- dessin -----
  function render(m, selection, linkKinds) {
    model = m; sel = selection; kinds = linkKinds || {};
    computeGeom();
    gLinks.replaceChildren();
    gNodes.replaceChildren();
    for (const L of model.links) {
      const g = geom[L.id];
      if (!g) continue;
      const kind = kinds[L.id];
      const cls = kind === "modulation" ? "mod" : L.sign < 0 ? "neg" : "pos";
      const isSel = sel?.type === "link" && sel.id === L.id;
      const grp = el("g", { class: `link ${cls}${isSel ? " selected" : ""}${hoverTarget === L.id ? " target" : ""}`, "data-link": L.id }, gLinks);
      if (isSel) el("path", { d: g.d, class: "halo" }, grp);
      el("path", { d: g.d, class: "stroke", "marker-end": `url(#tip-${isSel ? "sel" : cls})` }, grp);
      el("path", { d: g.d, class: "hit" }, grp);
      if (kind === "modulation") {
        el("circle", { cx: g.target[0], cy: g.target[1], r: 3.5, class: "mod-dot" }, grp);
      } else {
        // polarité, à la manière des diagrammes causaux : près de la pointe
        const n = g.pts.length - 1, i = Math.round(n * 0.8);
        const [x0, y0] = g.pts[i - 1], [x1, y1] = g.pts[i + 1];
        const d = Math.hypot(x1 - x0, y1 - y0) || 1;
        const px = g.pts[i][0] + (-(y1 - y0) / d) * 13, py = g.pts[i][1] + ((x1 - x0) / d) * 13;
        const t = el("text", { x: px, y: py + 6, "text-anchor": "middle", class: "polarite" }, grp);
        t.textContent = L.sign < 0 ? "−" : "+";
      }
    }
    for (const n of model.nodes) {
      const isSel = sel?.type === "node" && sel.id === n.id;
      const g = el("g", { class: `node ${n.kind}${isSel ? " selected" : ""}${hoverTarget === n.id ? " target" : ""}`, "data-node": n.id,
        transform: `translate(${n.x},${n.y})` }, gNodes);
      if (n.kind === "var") el("circle", { r: SIZE.var.r, class: "shape" }, g);
      else {
        const s = SIZE[n.kind];
        el("rect", { x: -s.w / 2, y: -s.h / 2, width: s.w, height: s.h, class: "shape" }, g);
      }
      symbol(g, n.tex, 0, n.kind === "param" ? -4 : 8, n.kind === "param" ? 22 : 25);
      const name = el("text", { x: 0, y: n.kind === "param" ? 31 : (n.kind === "var" ? SIZE.var.r : SIZE[n.kind].h / 2) + 19, "text-anchor": "middle", class: "nom" }, g);
      name.textContent = n.nom;
    }
    if (!userView) fit();
  }

  // ----- tests de position -----
  const nodeAt = (p, pad = 6) => {
    for (let i = model.nodes.length - 1; i >= 0; i--) if (inside(model.nodes[i], p[0], p[1], pad)) return model.nodes[i];
    return null;
  };
  const linkAt = (p) => {
    let best = null, bd = 14 * scale();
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
    if (n) return { node: n };
    const L = linkAt(p);
    if (L && L.from !== from.id) return { link: L };
    return null;
  }

  // ----- gestes -----
  svg.addEventListener("pointerdown", (e) => {
    if (!model) return;
    try { svg.setPointerCapture(e.pointerId); } catch { /* pointeur synthétique */ }
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) {
      clearTimeout(press?.timer);
      press = null;
      draft.setAttribute("d", "");
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), view: { ...view } };
      return;
    }
    const p = toSvg(e);
    const n = nodeAt(p);
    const c = [e.clientX, e.clientY];
    if (n) {
      press = { type: "node", node: n, c0: c, path: [[n.x, n.y], p], maxD: 0 };
      press.timer = setTimeout(() => {
        if (press?.type === "node") { press.type = "move"; svg.classList.add("moving"); }
      }, LONG_PRESS);
    } else {
      const L = linkAt(p);
      press = L ? { type: "link", link: L, c0: c } : { type: "pan", c0: c, view: { ...view } };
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
    if (press.type === "node" && moved > TAP) {
      clearTimeout(press.timer);
      press.type = "draw";
    }
    if (press.type === "draw") {
      const p = toSvg(e);
      press.path.push(p);
      press.maxD = Math.max(press.maxD, Math.hypot(p[0] - press.node.x, p[1] - press.node.y));
      draft.setAttribute("d", "M" + press.path.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(" L"));
      const tg = targetOf(p, press.node);
      const id = tg?.node?.id ?? tg?.link?.id ?? null;
      const want = tg?.node?.id === press.node.id && press.maxD < 60 ? null : id;
      if (want !== hoverTarget) { hoverTarget = want; render(model, sel, kinds); }
    } else if (press.type === "move") {
      const p = toSvg(e);
      press.node.x = p[0]; press.node.y = p[1];
      render(model, sel, kinds);
    } else if (press.type === "pan" && moved > TAP) {
      const s = scale();
      view.x = press.view.x - (c[0] - press.c0[0]) * s;
      view.y = press.view.y - (c[1] - press.c0[1]) * s;
      userView = true;
      applyView();
    }
  });

  const end = (e) => {
    pointers.delete(e.pointerId);
    if (pinch) { if (pointers.size < 2) pinch = null; return; }
    if (!press) return;
    clearTimeout(press.timer);
    svg.classList.remove("moving");
    const pr = press;
    press = null;
    draft.setAttribute("d", "");
    const hadHover = hoverTarget;
    hoverTarget = null;
    if (e.type === "pointercancel") { if (hadHover) render(model, sel, kinds); return; }
    if (pr.type === "node") cb.onSelect({ type: "node", id: pr.node.id });
    else if (pr.type === "link") cb.onSelect({ type: "link", id: pr.link.id });
    else if (pr.type === "pan") {
      const moved = Math.hypot(e.clientX - pr.c0[0], e.clientY - pr.c0[1]);
      if (moved <= TAP) cb.onSelect(null);
    } else if (pr.type === "move") cb.onMoved(pr.node);
    else if (pr.type === "draw") {
      const p = toSvg(e);
      const tg = targetOf(p, pr.node);
      if (tg?.node && tg.node.id === pr.node.id) {
        if (pr.maxD >= 60) cb.onLink({ from: pr.node.id, to: pr.node.id });
        else cb.onSelect({ type: "node", id: pr.node.id });
      } else if (tg?.node) cb.onLink({ from: pr.node.id, to: tg.node.id });
      else if (tg?.link) cb.onLink({ from: pr.node.id, toLink: tg.link.id });
      else { cb.onHint("Terminez la flèche sur une variable, ou sur une autre flèche."); render(model, sel, kinds); }
    }
  };
  svg.addEventListener("pointerup", end);
  svg.addEventListener("pointercancel", end);

  // Zoom : pincement sur pavé tactile (ctrlKey) ou Ctrl/Cmd + molette.
  // La molette seule laisse défiler la page.
  svg.addEventListener("wheel", (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const p = toSvg(e);
    let k = Math.exp(e.deltaY * 0.01);
    k = Math.min(Math.max(k, 240 / view.w), 6000 / view.w);
    view = { x: p[0] - (p[0] - view.x) * k, y: p[1] - (p[1] - view.y) * k, w: view.w * k, h: view.h * k };
    userView = true;
    applyView();
  }, { passive: false });

  window.addEventListener("resize", () => { if (!userView) fit(); });

  return {
    render,
    recenter() { userView = false; fit(); },
  };
}
