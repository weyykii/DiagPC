/*
 * diagPC — illustration vectorielle de la machine analysée.
 *
 * Aucune photo produit n'est disponible hors ligne : diagPC dessine donc une
 * représentation fidèle au type de machine détecté (portable, tour gamer avec
 * éclairage RGB, tour bureautique, mini-PC), habillée aux couleurs du
 * constructeur. Le point d'extension `photoUrl` permettra au futur backend de
 * substituer la vraie photo produit du modèle.
 */
(function (root) {

  /* Détermine la silhouette à dessiner */
  function machineKind(data) {
    const sys = data.system || {};
    const gfx = data.graphics || { gpus: [] };
    const model = `${sys.manufacturer || ''} ${sys.model || ''} ${sys.motherboard || ''}`;
    const isLaptop = sys.battery || /portable|laptop|notebook|convertible|detachable|tablet|mobile/i.test([sys.type, sys.chassis].join(' '));

    const hasGamingGpu = (gfx.gpus || []).some(g =>
      /RTX|GTX|Radeon RX|Arc [AB]\d/i.test(g.model || ''));
    const gamingBrand = /alienware|omen|legion|rog|tuf|predator|nitro|katana|raider|aorus|msi|gaming/i.test(model);

    if (isLaptop) return hasGamingGpu || gamingBrand ? 'laptop-gaming' : 'laptop';
    if (/^mini$/i.test(sys.model) || /\b(mini pc|nuc|tiny|micro pc|sff|all.in.one|mini desktop|small form factor)\b|optiplex 3\d\d\d|thinkcentre m\d+q/i.test([sys.model, sys.chassis].join(' '))) return 'mini';
    return (hasGamingGpu || gamingBrand) ? 'tower-gaming' : 'tower';
  }

  function kindLabel(kind) {
    return {
      'laptop': 'PC portable',
      'laptop-gaming': 'PC portable gamer',
      'tower': 'Tour bureautique',
      'tower-gaming': 'Tour gamer',
      'mini': 'Mini-PC'
    }[kind] || 'Ordinateur';
  }

  /* ---- Silhouettes (viewBox 200x140) ---- */

  function laptop(accent, gaming) {
    const glow = gaming ? `
      <defs>
        <linearGradient id="kbGlow" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#ff3b6b"/><stop offset="50%" stop-color="#8b5cf6"/>
          <stop offset="100%" stop-color="#22d3ee"/>
        </linearGradient>
      </defs>` : '';
    return `<svg viewBox="0 0 200 140" xmlns="http://www.w3.org/2000/svg">
      ${glow}
      <!-- écran -->
      <rect x="42" y="18" width="116" height="76" rx="6" fill="#2b2f38"/>
      <rect x="48" y="24" width="104" height="60" rx="3" fill="${accent}" opacity=".16"/>
      <rect x="48" y="24" width="104" height="60" rx="3" fill="none" stroke="${accent}" stroke-width="1.5" opacity=".55"/>
      <circle cx="100" cy="89" r="1.8" fill="#5a6070"/>
      <!-- base -->
      <path d="M26 100h148l10 16H16z" fill="#3a3f4a"/>
      <path d="M26 100h148l3 5H23z" fill="#4a505d"/>
      <rect x="${gaming ? 52 : 56}" y="105" width="96" height="4" rx="2"
        fill="${gaming ? 'url(#kbGlow)' : '#585f6d'}" opacity="${gaming ? '.95' : '.7'}"/>
      <rect x="84" y="112" width="32" height="2.5" rx="1.2" fill="#565c69"/>
    </svg>`;
  }

  function tower(accent, gaming) {
    const rgb = gaming ? `
      <defs>
        <linearGradient id="rgbSide" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#22d3ee"/><stop offset="50%" stop-color="#8b5cf6"/>
          <stop offset="100%" stop-color="#ff3b6b"/>
        </linearGradient>
      </defs>
      <rect x="72" y="16" width="56" height="108" rx="4" fill="url(#rgbSide)" opacity=".18"/>
      <circle cx="88" cy="44" r="11" fill="none" stroke="url(#rgbSide)" stroke-width="3"/>
      <circle cx="88" cy="76" r="11" fill="none" stroke="url(#rgbSide)" stroke-width="3"/>
      <circle cx="88" cy="108" r="11" fill="none" stroke="url(#rgbSide)" stroke-width="3"/>
      <rect x="104" y="58" width="20" height="34" rx="3" fill="url(#rgbSide)" opacity=".55"/>` : `
      <circle cx="88" cy="46" r="10" fill="none" stroke="#6b7280" stroke-width="3"/>
      <circle cx="88" cy="78" r="10" fill="none" stroke="#6b7280" stroke-width="3"/>
      <rect x="104" y="58" width="20" height="30" rx="3" fill="${accent}" opacity=".3"/>`;
    return `<svg viewBox="0 0 200 140" xmlns="http://www.w3.org/2000/svg">
      <rect x="68" y="12" width="64" height="116" rx="7" fill="#2b2f38"/>
      <rect x="72" y="16" width="56" height="108" rx="4" fill="#171a21"/>
      ${rgb}
      <rect x="76" y="20" width="20" height="3" rx="1.5" fill="${accent}" opacity=".8"/>
      <circle cx="122" cy="22" r="2.4" fill="${gaming ? '#22d3ee' : accent}"/>
    </svg>`;
  }

  function mini(accent) {
    return `<svg viewBox="0 0 200 140" xmlns="http://www.w3.org/2000/svg">
      <rect x="52" y="52" width="96" height="44" rx="8" fill="#2b2f38"/>
      <rect x="56" y="56" width="88" height="36" rx="5" fill="#171a21"/>
      <circle cx="68" cy="74" r="4" fill="${accent}"/>
      <rect x="82" y="70" width="46" height="3" rx="1.5" fill="#4a505d"/>
      <rect x="82" y="78" width="30" height="3" rx="1.5" fill="#4a505d"/>
      <rect x="66" y="96" width="68" height="5" rx="2.5" fill="#22262f"/>
    </svg>`;
  }

  /*
   * Rend l'illustration de la machine.
   * data   : jeu de données du diagnostic
   * accent : couleur de la marque (badge constructeur)
   */
  function render(data, accent = '#2456e0') {
    const kind = machineKind(data);
    const svg = kind.startsWith('laptop') ? laptop(accent, kind.endsWith('gaming'))
      : kind.startsWith('tower') ? tower(accent, kind.endsWith('gaming'))
        : mini(accent);
    return { kind, label: kindLabel(kind), svg };
  }

  // Schéma générique du matériel pour le HTML autonome, sans téléchargement.
  function reportArt(data) {
    if (!machineKind(data).startsWith('tower')) return render(data);
    const slots = [0, 1, 2, 3].map(i =>
      `<rect x="${131 + i * 7}" y="17" width="4" height="62" rx="1" fill="${i % 2 ? '#7dd3fc' : '#475569'}"/>`).join('');
    const svg = `<svg viewBox="0 0 200 140" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="34" y="5" width="132" height="130" rx="6" fill="#192337"/>
      <path d="M75 5V24H60V68H35V5M34 87H60L75 103H34M166 90H135L115 110V135H166" fill="#33445f"/>
      <path d="M63 56L87 80H109L129 100M41 112H105L118 99M96 53V70L114 88H160M132 13H115L102 26"
        fill="none" stroke="#38bdf8" stroke-width="1.5"/>
      <g fill="#94a3b8">
        <rect x="31" y="14" width="23" height="16"/><rect x="31" y="33" width="23" height="17"/>
        <rect x="31" y="53" width="23" height="20"/><rect x="72" y="24" width="46" height="46" rx="4"/>
      </g>
      <rect x="77" y="29" width="36" height="36" rx="3" fill="#e2e8f0" stroke="#64748b" stroke-width="3"/>
      ${slots}
      <rect x="54" y="88" width="69" height="6" rx="1" fill="#cbd5e1"/>
      <rect x="54" y="104" width="61" height="6" rx="1" fill="#94a3b8"/>
      <rect x="54" y="120" width="41" height="5" rx="1" fill="#475569"/>
      <rect x="128" y="94" width="28" height="29" rx="3" fill="#1e293b"/>
      <path d="M133 116L149 100M139 116L151 104" stroke="#67e8f9" stroke-width="3"/>
    </svg>`;
    return { label: 'Carte mère', svg };
  }

  const api = { reportArt, render, machineKind, kindLabel };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MachineArt = api;
})(typeof window !== 'undefined' ? window : globalThis);
