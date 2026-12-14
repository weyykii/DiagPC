/*
 * Identification des fabricants et liens vers leurs sites de support.
 * Utilisé par l'interface (window.Vendors) et par le générateur de
 * rapport côté main (module.exports).
 */
(function (root) {
  const RULES = [
    { re: /dell/i, name: 'Dell', url: 'https://www.dell.com/support/home/fr-fr' },
    { re: /hewlett|(^|\W)hp(\W|$)/i, name: 'HP', url: 'https://support.hp.com/fr-fr' },
    { re: /lenovo/i, name: 'Lenovo', url: 'https://pcsupport.lenovo.com/fr/fr' },
    { re: /asus/i, name: 'ASUS', url: 'https://www.asus.com/fr/support/' },
    { re: /acer/i, name: 'Acer', url: 'https://www.acer.com/fr-fr/support' },
    { re: /micro-star|(^|\W)msi(\W|$)/i, name: 'MSI', url: 'https://fr.msi.com/support' },
    { re: /gigabyte/i, name: 'Gigabyte', url: 'https://www.gigabyte.com/fr/Support' },
    { re: /razer/i, name: 'Razer', url: 'https://mysupport.razer.com' },
    { re: /microsoft|surface/i, name: 'Microsoft', url: 'https://support.microsoft.com/fr-fr' },
    { re: /apple/i, name: 'Apple', url: 'https://support.apple.com/fr-fr' },
    { re: /intel/i, name: 'Intel', url: 'https://www.intel.fr/content/www/fr/fr/support.html' },
    { re: /nvidia|geforce|quadro|rtx|gtx/i, name: 'NVIDIA', url: 'https://www.nvidia.com/fr-fr/drivers/' },
    { re: /(^|\W)amd(\W|$)|radeon|ryzen/i, name: 'AMD', url: 'https://www.amd.com/fr/support' },
    { re: /samsung/i, name: 'Samsung', url: 'https://www.samsung.com/fr/support/' },
    { re: /crucial/i, name: 'Crucial', url: 'https://www.crucial.fr/support' },
    { re: /micron/i, name: 'Micron', url: 'https://www.crucial.fr/support' },
    { re: /kingston/i, name: 'Kingston', url: 'https://www.kingston.com/fr/support' },
    { re: /corsair/i, name: 'Corsair', url: 'https://www.corsair.com/fr/fr/support' },
    { re: /g\.?skill/i, name: 'G.Skill', url: 'https://www.gskill.com' },
    { re: /sk ?hynix/i, name: 'SK Hynix', url: 'https://www.skhynix.com' },
    { re: /western ?digital|wdc|(^|\W)wd(\W|$)/i, name: 'Western Digital', url: 'https://support-fr.wd.com' },
    { re: /seagate/i, name: 'Seagate', url: 'https://www.seagate.com/fr/fr/support/' },
    { re: /kioxia|toshiba/i, name: 'Kioxia', url: 'https://www.kioxia.com/fr-fr/support.html' },
    { re: /sandisk/i, name: 'SanDisk', url: 'https://support-fr.sandisk.com' },
    { re: /realtek/i, name: 'Realtek', url: 'https://www.realtek.com/Download/List?cate_id=584' },
    { re: /displaylink|synaptics/i, name: 'DisplayLink', url: 'https://www.synaptics.com/products/displaylink-graphics/downloads' },
    { re: /parsec/i, name: 'Parsec', url: 'https://parsec.app' },
    { re: /(^|\W)lg(\W|$)|lg electronics/i, name: 'LG', url: 'https://www.lg.com/fr/support' },
    { re: /benq/i, name: 'BenQ', url: 'https://www.benq.eu/fr-fr/support.html' },
    { re: /iiyama/i, name: 'Iiyama', url: 'https://iiyama.com/fr_fr/support/' },
    { re: /(^|\W)aoc(\W|$)/i, name: 'AOC', url: 'https://aoc.com/fr/support' },
    { re: /philips/i, name: 'Philips', url: 'https://www.philips.fr/c-w/support-hub.html' },
    { re: /viewsonic/i, name: 'ViewSonic', url: 'https://www.viewsonic.com/fr/support' },
    { re: /nuvoton/i, name: 'Nuvoton', url: 'https://www.nuvoton.com' }
  ];

  /* Codes fabricant EDID (3 lettres) des écrans */
  const EDID_CODES = {
    DEL: 'Dell', SAM: 'Samsung', LEN: 'Lenovo', HPN: 'HP', HWP: 'HP', ACR: 'Acer',
    AUS: 'ASUS', BNQ: 'BenQ', LGD: 'LG Display', GSM: 'LG', AOC: 'AOC', PHL: 'Philips',
    VSC: 'ViewSonic', IVM: 'Iiyama', MSI: 'MSI', GBT: 'Gigabyte',
    BOE: 'BOE', CMN: 'Innolux', SHP: 'Sharp', NCP: 'Sharp', AUO: 'AU Optronics'
  };

  function vendorFor(text) {
    if (!text || text === 'N/A') return null;
    for (const r of RULES) {
      if (r.re.test(text)) return { name: r.name, url: r.url };
    }
    return null;
  }

  /* Lien support constructeur du PC, avec numéro de série quand le site le gère */
  function systemSupport(manufacturer, serial) {
    const v = vendorFor(manufacturer);
    if (!v) return null;
    const s = serial && serial !== 'N/A' ? encodeURIComponent(serial.trim()) : null;
    if (v.name === 'Dell' && s) {
      return { name: 'Dell', url: `https://www.dell.com/support/home/fr-fr/product-support/servicetag/${s}` };
    }
    if (v.name === 'Lenovo' && s) {
      return { name: 'Lenovo', url: `https://pcsupport.lenovo.com/fr/fr/products?serialNumber=${s}` };
    }
    if (v.name === 'HP' && s) {
      return { name: 'HP', url: `https://support.hp.com/fr-fr/product-serial/search?q=${s}` };
    }
    return v;
  }

  /* Fiche technique CPU chez le fondeur */
  function cpuLink(brand) {
    if (!brand || brand === 'N/A') return null;
    const clean = brand.replace(/\(R\)|\(TM\)|®|™/g, '').replace(/\d+(st|nd|rd|th) Gen /i, '').trim();
    if (/intel/i.test(brand)) {
      return { name: 'Intel ARK', url: `https://ark.intel.com/content/www/fr/fr/ark/search.html?_charset_=UTF-8&q=${encodeURIComponent(clean)}` };
    }
    if (/amd|ryzen/i.test(brand)) {
      return { name: 'AMD', url: `https://www.amd.com/fr/search/site-search.html#q=${encodeURIComponent(clean)}` };
    }
    return vendorFor(brand);
  }

  function monitorVendor(edidCode, model) {
    let v = null;
    if (edidCode && EDID_CODES[edidCode]) {
      v = vendorFor(EDID_CODES[edidCode]) || { name: EDID_CODES[edidCode], url: null };
    } else {
      v = vendorFor(model);
    }
    return v ? { ...v, color: BRAND_COLORS[v.name] || null } : null;
  }

  /* Couleurs officielles des marques pour les badges "logo" */
  const BRAND_COLORS = {
    'Dell': '#007DB8', 'HP': '#0096D6', 'Lenovo': '#E2231A', 'ASUS': '#00539B',
    'Acer': '#83B81A', 'MSI': '#D40029', 'Gigabyte': '#F58220', 'Razer': '#44D62C',
    'Microsoft': '#0078D4', 'Apple': '#555555',
    'Intel': '#0068B5', 'Intel ARK': '#0068B5', 'NVIDIA': '#76B900', 'AMD': '#000000',
    'Samsung': '#1428A0', 'Crucial': '#003A70', 'Crucial (Micron)': '#003A70', 'Micron': '#003A70',
    'Kingston': '#E4002B', 'Corsair': '#101820', 'G.Skill': '#CC0000', 'SK Hynix': '#F37021',
    'Western Digital': '#005DA5', 'Seagate': '#6EBE49', 'Kioxia': '#E60027', 'SanDisk': '#ED1B24',
    'Realtek': '#0060A9', 'DisplayLink': '#00A0DF', 'Parsec': '#6E56CF',
    'LG': '#A50034', 'LG Display': '#A50034', 'BenQ': '#4B286D', 'Iiyama': '#B01C2E',
    'AOC': '#E2231A', 'Philips': '#0B5ED7', 'ViewSonic': '#CE0E2D', 'Nuvoton': '#0072BC',
    'Sharp': '#E60012', 'BOE': '#0055A5', 'Innolux': '#00539F', 'AU Optronics': '#00A0E9'
  };

  /* Badge de marque : nom + couleur officielle (rendu façon logo, sans image) */
  function brandOf(text, fallbackModel) {
    const v = vendorFor(text) || vendorFor(fallbackModel);
    if (v) return { name: v.name, color: BRAND_COLORS[v.name] || null, url: v.url };
    return null;
  }

  /* Lien de secours : recherche web sur le modèle exact du composant */
  function searchLink(model, name = 'Rechercher') {
    if (!model || model === 'N/A') return null;
    const q = String(model).replace(/\(R\)|\(TM\)|®|™/g, '').trim();
    return { name, url: `https://www.google.com/search?q=${encodeURIComponent(q + ' fiche technique')}` };
  }

  /* Meilleur lien disponible pour un composant : fabricant connu, sinon recherche */
  function bestLink(vendorText, model) {
    return vendorFor(vendorText) || vendorFor(model) || searchLink(model);
  }

  const api = { vendorFor, systemSupport, cpuLink, monitorVendor, searchLink, bestLink, brandOf, BRAND_COLORS, EDID_CODES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Vendors = api;
})(typeof window !== 'undefined' ? window : globalThis);
