// Icônes au trait (24 × 24), dessinées pour World⅓.

const P = {
  fleche: '<path d="M5.2 4.4 L19 10.5 Q19.6 10.8 19 11.1 L12.9 12.9 L11.1 19 Q10.8 19.6 10.5 19 Z"/>',
  crayon: '<path d="M4 20l1.2-4.6L15.6 5a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8z"/><path d="M13.8 6.8l3.4 3.4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  moins: '<path d="M5 12h14"/>',
  annuler: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  retablir: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  cadrer: '<path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4"/><circle cx="12" cy="12" r="2.2"/>',
  corbeille: '<path d="M4 7h16M9.5 7V4.8h5V7M6.5 7l.9 12.2a1 1 0 0 0 1 .8h7.2a1 1 0 0 0 1-.8L17.5 7"/>',
  sigma: '<path d="M17 5H7l5.5 7L7 19h10"/>',
  lien: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"/>',
  curseurs: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  croix: '<path d="M6 6l12 12M18 6L6 18"/>',
  coche: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  replier: '<path d="M6 14l6-6 6 6"/>',
  deplier: '<path d="M6 10l6 6 6-6"/>',
  copier: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  telecharger: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
  stock: '<rect x="3.5" y="6.5" width="17" height="11" rx="3"/>',
  var: '<circle cx="12" cy="12" r="7.5"/>',
  aux: '<rect x="3" y="8.5" width="18" height="7" rx="3.5" stroke-dasharray="3 2.2"/>',
  panneau: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M9.5 4.5v15"/>',
  ecran: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  retour: '<path d="M15 5l-7 7 7 7"/>',
};

export const icone = (nom, cls = "") =>
  `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[nom] ?? ""}</svg>`;

/** Remplace chaque <i data-icone="…"> par son icône. */
export function poserIcones(root = document) {
  root.querySelectorAll("i[data-icone]").forEach((i) => { i.outerHTML = icone(i.dataset.icone); });
}
