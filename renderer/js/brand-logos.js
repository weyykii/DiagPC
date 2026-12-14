/*
 * diagPC — logos vectoriels des marques.
 *
 * Chaque logo est un SVG dessiné ici (formes simples reconnaissables aux
 * couleurs officielles de la marque), afin de rester autonome hors ligne et
 * de ne pas embarquer de fichiers sous licence. Toute marque non répertoriée
 * reçoit automatiquement un monogramme coloré : l'affichage fonctionne donc
 * sur n'importe quelle machine, même avec un composant exotique.
 */
(function (root) {

  /* Fabriques de formes courantes (viewBox 100x100, fond transparent) */
  const wordmark = (text, color, size = 30) =>
    `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <text x="50" y="50" text-anchor="middle" dominant-baseline="central"
        font-family="Inter, Segoe UI, sans-serif" font-weight="800" font-size="${size}"
        letter-spacing="-1" fill="${color}">${text}</text>
    </svg>`;

  const LOGOS = {
    /* Intel — cercle enveloppant le mot */
    'Intel': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="34" fill="none" stroke="${c}" stroke-width="7"/>
      <text x="50" y="52" text-anchor="middle" dominant-baseline="central"
        font-family="Inter, sans-serif" font-weight="700" font-size="26" fill="${c}">intel</text>
    </svg>`,

    /* AMD — chevron montant caractéristique */
    'AMD': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M18 70 L46 30 L46 46 L30 70 Z" fill="${c}"/>
      <path d="M52 30 L82 30 L82 60 L70 48 L70 42 L58 42 Z" fill="${c}"/>
    </svg>`,

    /* NVIDIA — œil stylisé */
    'NVIDIA': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M14 50c14-16 30-24 46-24s28 8 32 24c-10 16-22 24-36 24S24 66 14 50z"
        fill="none" stroke="${c}" stroke-width="8" stroke-linejoin="round"/>
      <circle cx="52" cy="50" r="11" fill="${c}"/>
    </svg>`,

    /* MSI — bouclier avec tête de dragon simplifiée */
    'MSI': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M50 14 L82 26 v26c0 20-14 30-32 36-18-6-32-16-32-36V26z" fill="${c}"/>
      <path d="M34 42 l10 22 6-14 6 14 10-22" fill="none" stroke="#fff" stroke-width="6"
        stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,

    /* ASUS / ROG — losange anguleux */
    'ASUS': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M50 16 L86 50 L50 84 L14 50 Z" fill="none" stroke="${c}" stroke-width="8"/>
      <path d="M50 34 L68 50 L50 66 L32 50 Z" fill="${c}"/>
    </svg>`,

    /* Gigabyte — G carré */
    'Gigabyte': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M74 34a28 28 0 1 0 0 32H54" fill="none" stroke="${c}" stroke-width="10"
        stroke-linecap="square"/>
    </svg>`,

    /* Dell — cercle avec E ajouré */
    'Dell': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="34" fill="none" stroke="${c}" stroke-width="7"/>
      <path d="M36 40h22M36 50h18M36 60h22" stroke="${c}" stroke-width="7" stroke-linecap="round"/>
    </svg>`,

    /* HP — deux barres obliques dans un cercle */
    'HP': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="34" fill="none" stroke="${c}" stroke-width="7"/>
      <path d="M38 36 L32 64M38 50h24M62 36 L56 64" stroke="${c}" stroke-width="7"
        stroke-linecap="round"/>
    </svg>`,

    /* Lenovo — cadre plein */
    'Lenovo': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <rect x="16" y="30" width="68" height="40" rx="5" fill="${c}"/>
      <text x="50" y="51" text-anchor="middle" dominant-baseline="central"
        font-family="Inter, sans-serif" font-weight="800" font-size="22" fill="#fff">Le</text>
    </svg>`,

    /* Acer — arche */
    'Acer': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M18 66c8-24 22-36 32-36s24 12 32 36" fill="none" stroke="${c}" stroke-width="9"
        stroke-linecap="round"/>
      <circle cx="50" cy="66" r="7" fill="${c}"/>
    </svg>`,

    /* Razer — trois serpents stylisés */
    'Razer': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M30 22c0 22 6 34 20 44M50 18c0 24 0 38 0 48M70 22c0 22-6 34-20 44"
        fill="none" stroke="${c}" stroke-width="8" stroke-linecap="round"/>
    </svg>`,

    /* Microsoft — quatre carrés */
    'Microsoft': () => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <rect x="16" y="16" width="32" height="32" fill="#F25022"/>
      <rect x="52" y="16" width="32" height="32" fill="#7FBA00"/>
      <rect x="16" y="52" width="32" height="32" fill="#00A4EF"/>
      <rect x="52" y="52" width="32" height="32" fill="#FFB900"/>
    </svg>`,

    /* Apple — pomme simplifiée */
    'Apple': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M66 52c0-9 7-13 7-13-4-6-10-6-12-6-5-1-10 3-12 3s-6-3-11-3c-6 0-11 3-14 9
        -6 10-2 26 4 34 3 4 6 8 11 8 4 0 6-3 11-3s6 3 11 3 8-4 11-8c2-3 3-6 4-8-6-2-10-8-10-16z"
        fill="${c}"/>
      <path d="M56 26c3-3 4-8 4-10-4 0-8 2-10 5-2 2-4 6-3 10 4 0 7-2 9-5z" fill="${c}"/>
    </svg>`,

    /* Samsung — ellipse pleine */
    'Samsung': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="50" cy="50" rx="38" ry="22" fill="${c}"/>
      <text x="50" y="51" text-anchor="middle" dominant-baseline="central"
        font-family="Inter, sans-serif" font-weight="700" font-size="17" fill="#fff">SAMSUNG</text>
    </svg>`,

    /* Corsair — voiles */
    'Corsair': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M50 14 L50 74 L26 62 Z" fill="${c}"/>
      <path d="M56 26 L74 62 L56 74 Z" fill="${c}" opacity=".65"/>
      <path d="M20 82h60" stroke="${c}" stroke-width="7" stroke-linecap="round"/>
    </svg>`,

    /* Kingston — K anguleux */
    'Kingston': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M30 24v52M30 50l26-26M30 50l28 26" stroke="${c}" stroke-width="10"
        stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    </svg>`,

    /* Crucial / Micron — cercles concentriques */
    'Crucial': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="32" fill="none" stroke="${c}" stroke-width="8"/>
      <circle cx="50" cy="50" r="12" fill="${c}"/>
    </svg>`,

    /* Western Digital — W anguleux */
    'Western Digital': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M16 30 L30 70 L44 42 L58 70 L72 30" fill="none" stroke="${c}" stroke-width="9"
        stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="82" cy="66" r="6" fill="${c}"/>
    </svg>`,

    /* Seagate — vague */
    'Seagate': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M14 62c14 0 18-24 36-24s22 24 36 24" fill="none" stroke="${c}" stroke-width="9"
        stroke-linecap="round"/>
    </svg>`,

    /* SK Hynix */
    'SK Hynix': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <rect x="14" y="32" width="72" height="36" rx="18" fill="${c}"/>
      <text x="50" y="51" text-anchor="middle" dominant-baseline="central"
        font-family="Inter, sans-serif" font-weight="800" font-size="20" fill="#fff">hynix</text>
    </svg>`,

    /* Realtek — onde sonore */
    'Realtek': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M24 44v12M38 34v32M52 26v48M66 36v28M80 44v12" stroke="${c}" stroke-width="8"
        stroke-linecap="round"/>
    </svg>`,

    /* LG — visage stylisé */
    'LG': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="34" fill="none" stroke="${c}" stroke-width="7"/>
      <circle cx="40" cy="40" r="5" fill="${c}"/>
      <path d="M34 58h16M50 50v16" stroke="${c}" stroke-width="7" stroke-linecap="round"/>
    </svg>`,

    /* DisplayLink / Synaptics — maillons */
    'DisplayLink': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <rect x="16" y="38" width="34" height="24" rx="12" fill="none" stroke="${c}" stroke-width="8"/>
      <rect x="50" y="38" width="34" height="24" rx="12" fill="none" stroke="${c}" stroke-width="8"/>
    </svg>`,

    /* Parsec — triangle de flux */
    'Parsec': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M34 24 L74 50 L34 76 Z" fill="none" stroke="${c}" stroke-width="9"
        stroke-linejoin="round"/>
    </svg>`,

    /* Nuvoton / TPM — puce sécurisée */
    'Nuvoton': (c) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <rect x="28" y="28" width="44" height="44" rx="6" fill="none" stroke="${c}" stroke-width="8"/>
      <path d="M42 50l6 6 12-12" stroke="${c}" stroke-width="7" fill="none"
        stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`
  };

  /* Alias : plusieurs marques partagent un même dessin */
  const ALIASES = {
    'Intel ARK': 'Intel',
    'Micron': 'Crucial',
    'Crucial (Micron)': 'Crucial',
    'LG Display': 'LG',
    'Kioxia': 'Seagate',
    'SanDisk': 'Western Digital',
    'G.Skill': 'Kingston'
  };

  /* Monogramme : secours universel pour toute marque non dessinée */
  function monogram(name, color) {
    const clean = String(name || '?').replace(/[^A-Za-z0-9 ]/g, ' ').trim();
    const words = clean.split(/\s+/).filter(Boolean);
    let letters = words.length >= 2
      ? (words[0][0] + words[1][0])
      : clean.slice(0, 2);
    letters = letters.toUpperCase() || '?';
    const c = color || '#6e6e73';
    return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <rect x="8" y="8" width="84" height="84" rx="22" fill="${c}"/>
      <text x="50" y="53" text-anchor="middle" dominant-baseline="central"
        font-family="Inter, Segoe UI, sans-serif" font-weight="800" font-size="40"
        letter-spacing="-2" fill="#fff">${letters}</text>
    </svg>`;
  }

  /*
   * Renvoie le SVG du logo d'une marque.
   * brand : { name, color } tel que renvoyé par Vendors.brandOf()
   */
  function logoFor(brand) {
    if (!brand || !brand.name) return monogram('?', null);
    const key = ALIASES[brand.name] || brand.name;
    const draw = LOGOS[key];
    return draw ? draw(brand.color || '#1d1d1f') : monogram(brand.name, brand.color);
  }

  /* Le logo existe-t-il en version dessinée (vs monogramme) ? */
  function hasLogo(brand) {
    if (!brand || !brand.name) return false;
    return !!LOGOS[ALIASES[brand.name] || brand.name];
  }

  const api = { logoFor, hasLogo, monogram, wordmark };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BrandLogos = api;
})(typeof window !== 'undefined' ? window : globalThis);
