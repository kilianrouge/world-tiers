// Icônes au trait (24 × 24), dessinées pour World⅓.

const P = {
  fleche: '<path d="M5.5 3.5 L18.5 12 L12.6 13.3 L15.6 19.6 L13.1 20.7 L10.1 14.4 L5.5 18.3 Z"/>',
  crayon: '<path d="M4 20l1.2-4.6L15.6 5a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8z"/><path d="M13.8 6.8l3.4 3.4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  moins: '<path d="M5 12h14"/>',
  annuler: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  retablir: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  cadrer: '<path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4"/><circle cx="12" cy="12" r="2.2"/>',
  corbeille: '<path d="M4 7h16M9.5 7V4.8h5V7M6.5 7l.9 12.2a1 1 0 0 0 1 .8h7.2a1 1 0 0 0 1-.8L17.5 7"/>',
  sigma: '<path d="M17 5H7l5.5 7L7 19h10"/>',
  lien: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"/>',
  croix: '<path d="M6 6l12 12M18 6L6 18"/>',
  copier: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  telecharger: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
  stock: '<rect x="3.5" y="6.5" width="17" height="11" rx="3"/>',
  var: '<circle cx="12" cy="12" r="7.5"/>',
  param: '<rect x="3" y="8.5" width="18" height="7" rx="3.5"/>',
};

export const icone = (nom, cls = "") =>
  `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[nom] ?? ""}</svg>`;

/** Remplace chaque <i data-icone="…"> par son icône. */
export function poserIcones(root = document) {
  root.querySelectorAll("i[data-icone]").forEach((i) => { i.outerHTML = icone(i.dataset.icone); });
}
