/*
 * diagPC — moteur d'estimation de valeur du matériel.
 * PC de marque (Dell, HP, Lenovo…) : estimation du prix machine constructeur.
 * PC assemblé / gamer : estimation composant par composant.
 * Valeurs indicatives (marché FR), dépréciation ~16 %/an, plancher 25 %.
 * Utilisé par l'interface (window.Pricing) et par le rapport (module.exports).
 */
(function (root) {
  const YEAR = new Date().getFullYear();

  const OEM_BRANDS = /dell|hewlett|(^|\W)hp(\W|$)|lenovo|acer|toshiba|fujitsu|medion|huawei|honor|samsung|microsoft|apple/i;
  const DIY_BOARDS = /asus|msi|micro-star|gigabyte|asrock|evga|biostar|nzxt/i;

  function round10(v) { return Math.max(0, Math.round(v / 10) * 10); }

  function depreciate(priceNew, ageYears) {
    const factor = Math.max(0.25, 1 - 0.16 * Math.max(0, ageYears));
    return priceNew * factor;
  }

  /* Année de sortie approximative du CPU → âge de la machine */
  function cpuYear(brand) {
    const b = brand || '';
    let m;
    if ((m = b.match(/Core\s*(?:\(TM\))?\s*Ultra/i))) {
      return /series\s*2|2\d{2}[VU]/i.test(b) ? 2024 : 2023;
    }
    if ((m = b.match(/i[3579]-?(\d{2})\d{2,3}/i))) {
      const gen = parseInt(m[1], 10);
      const map = { 10: 2020, 11: 2021, 12: 2022, 13: 2023, 14: 2024 };
      return map[gen] || (gen >= 6 ? 2014 + gen - 5 : 2013);
    }
    if ((m = b.match(/i[3579]-?(\d)\d{3}/i))) {
      return 2012 + parseInt(m[1], 10);
    }
    if ((m = b.match(/Ryzen\s*\d\s*(\d)\d{3}/i))) {
      const s = parseInt(m[1], 10);
      const map = { 1: 2017, 2: 2018, 3: 2019, 4: 2020, 5: 2021, 6: 2022, 7: 2023, 8: 2024, 9: 2024 };
      return map[s] || 2020;
    }
    return YEAR - 3;
  }

  function cpuClassPrice(brand) {
    const b = brand || '';
    if (/celeron|pentium|athlon/i.test(b)) return { tier: 'Entrée de gamme', desktop: 70, laptopBase: 380 };
    if (/i9|ryzen\s*9|ultra\s*9/i.test(b)) return { tier: 'Très haut de gamme', desktop: 520, laptopBase: 1450 };
    if (/i7|ryzen\s*7|ultra\s*7/i.test(b)) return { tier: 'Haut de gamme', desktop: 360, laptopBase: 1050 };
    if (/i5|ryzen\s*5|ultra\s*5/i.test(b)) return { tier: 'Milieu de gamme', desktop: 230, laptopBase: 750 };
    if (/i3|ryzen\s*3|ultra\s*3/i.test(b)) return { tier: 'Entrée de gamme', desktop: 130, laptopBase: 520 };
    return { tier: 'Standard', desktop: 150, laptopBase: 600 };
  }

  const GPU_TABLE = [
    [/RTX\s*5090/i, 2300], [/RTX\s*5080/i, 1200], [/RTX\s*5070/i, 650], [/RTX\s*5060/i, 380],
    [/RTX\s*4090/i, 1700], [/RTX\s*4080/i, 1050], [/RTX\s*4070/i, 560], [/RTX\s*4060/i, 300], [/RTX\s*4050/i, 250],
    [/RTX\s*3090/i, 700], [/RTX\s*3080/i, 420], [/RTX\s*3070/i, 310], [/RTX\s*3060/i, 230], [/RTX\s*3050/i, 170],
    [/RTX\s*20\d0/i, 200], [/GTX\s*16\d0/i, 130], [/GTX\s*10\d0/i, 90],
    [/RX\s*7900/i, 750], [/RX\s*7800/i, 470], [/RX\s*7700/i, 380], [/RX\s*7600/i, 250],
    [/RX\s*6800/i, 350], [/RX\s*6700/i, 280], [/RX\s*6600/i, 190], [/RX\s*6500/i, 130],
    [/Arc\s*B580/i, 280], [/Arc\s*B570/i, 230], [/Arc\s*A7\d0/i, 210], [/Arc\s*A5\d0/i, 150], [/Arc\s*A3\d0/i, 100]
  ];

  function gpuPrice(model) {
    for (const [re, price] of GPU_TABLE) {
      if (re.test(model)) {
        // Les déclinaisons Ti / SUPER / XT se placent au-dessus du modèle de base
        if (/\bti\s*super\b/i.test(model)) return Math.round(price * 1.55);
        if (/\bti\b/i.test(model)) return Math.round(price * 1.35);
        if (/\bsuper\b/i.test(model)) return Math.round(price * 1.25);
        if (/\bxtx\b/i.test(model)) return Math.round(price * 1.3);
        if (/\bxt\b/i.test(model)) return Math.round(price * 1.15);
        return price;
      }
    }
    return null; // iGPU / virtuel / inconnu
  }

  function isIgpuOrVirtual(model) {
    return /intel.*(graphics|iris|uhd|hd)|radeon.*graphics|vega\s*\d|displaylink|parsec|virtual|basic (display|render)|microsoft/i.test(model || '');
  }

  function parseGb(s) {
    const m = String(s || '').match(/([\d.]+)\s*Go/i);
    return m ? parseFloat(m[1]) : 0;
  }

  function ramPrice(slots, totalGb) {
    const ddr5 = slots.some(s => /DDR5/i.test(s.type));
    const ddr3 = slots.every(s => /DDR3/i.test(s.type || 'DDR3'));
    const perGb = ddr5 ? 3.2 : ddr3 ? 1.2 : 2.2;
    return totalGb * perGb;
  }

  function diskPrice(disk) {
    const gb = parseGb(disk.size);
    if (!gb) return 0;
    const t = `${disk.type} ${disk.busType}`;
    const perGb = /nvme/i.test(t) ? 0.075 : /ssd/i.test(t) ? 0.065 : 0.022;
    return gb * perGb;
  }

  function screenPrice(s) {
    const size = parseInt(s.size) || 24;
    const hz = parseInt(s.refreshRate) || 60;
    let p = size >= 34 ? 350 : size >= 32 ? 260 : size >= 27 ? 180 : size >= 24 ? 120 : 90;
    if (hz >= 240) p += 140; else if (hz >= 144) p += 80; else if (hz >= 120) p += 40;
    return p;
  }

  /* PC de marque ou PC assemblé ? */
  function detectMode(data) {
    const sys = data.system || {};
    const isLaptop = /portable/i.test(sys.type || '');
    if (isLaptop) return 'prebuilt';
    if (OEM_BRANDS.test(sys.manufacturer || '')) return 'prebuilt';
    if (DIY_BOARDS.test(sys.motherboard || '') || /to be filled|system manufacturer|default/i.test(sys.manufacturer || '')) return 'custom';
    return OEM_BRANDS.test(sys.motherboard || '') ? 'prebuilt' : 'custom';
  }

  function estimate(data) {
    const sys = data.system || {};
    const cpu = data.cpu || {};
    const gfx = data.graphics || { gpus: [] };
    const mem = data.memory || { slots: [] };
    const sto = data.storage || { disks: [] };
    const dis = data.displays || { screens: [] };

    const mode = detectMode(data);
    const isLaptop = /portable/i.test(sys.type || '');
    const year = cpuYear(cpu.brand);
    const age = Math.max(0, YEAR - year);
    const cls = cpuClassPrice(cpu.brand);
    const totalGb = Math.round(mem.totalGb || 0);
    const items = [];

    const dgpus = gfx.gpus.filter(g => !isIgpuOrVirtual(g.model));

    if (mode === 'prebuilt') {
      let base = isLaptop ? cls.laptopBase : cls.desktop / 0.28; // tour OEM ≈ CPU / 28 % du prix
      const model = `${sys.manufacturer || ''} ${sys.model || ''}`;
      if (/latitude|thinkpad|elitebook|probook|pro\s?\d|precision(?!.*tower)/i.test(model)) base *= 1.15;
      if (/precision|zbook|thinkpad p/i.test(model)) base *= 1.35;
      if (/alienware|legion|omen|rog|tuf|predator|nitro|katana|raider/i.test(model)) base *= 1.25;
      if (totalGb > 8) base += (totalGb - 8) * 3;
      const diskGb = sto.disks.reduce((a, d) => a + parseGb(d.size), 0);
      if (diskGb > 256) base += (diskGb - 256) * 0.07;
      for (const g of dgpus) {
        const p = gpuPrice(g.model);
        if (p) base += p * 0.8;
      }
      items.push({
        label: `${sys.manufacturer} ${sys.model}`.trim() || 'Machine',
        detail: `PC de marque — ${cls.tier} · ${cpu.brand || ''} · ${totalGb} Go RAM · ${Math.round(diskGb)} Go`,
        priceNew: round10(base),
        priceNow: round10(depreciate(base, age))
      });
    } else {
      const cpuNew = cls.desktop;
      items.push({
        label: cpu.brand || 'Processeur',
        detail: `Processeur — ${cls.tier}`,
        priceNew: round10(cpuNew),
        priceNow: round10(depreciate(cpuNew, age))
      });
      for (const g of dgpus) {
        const p = gpuPrice(g.model);
        if (p) {
          items.push({
            label: g.model, detail: 'Carte graphique',
            priceNew: round10(p), priceNow: round10(depreciate(p, age))
          });
        }
      }
      if (totalGb) {
        const p = ramPrice(mem.slots, totalGb);
        const type = mem.slots[0]?.type || 'RAM';
        items.push({
          label: `${totalGb} Go ${type} (${mem.slots.length} barrette${mem.slots.length > 1 ? 's' : ''})`,
          detail: 'Mémoire vive',
          priceNew: round10(p), priceNow: round10(depreciate(p, Math.min(age, 4)))
        });
      }
      for (const d of sto.disks) {
        const p = diskPrice(d);
        if (p) {
          items.push({
            label: `${d.name} (${d.size})`, detail: `Stockage ${d.type}`,
            priceNew: round10(p), priceNow: round10(depreciate(p, Math.min(age, 4)))
          });
        }
      }
      items.push({
        label: 'Carte mère', detail: sys.motherboard || 'Carte mère',
        priceNew: 140, priceNow: round10(depreciate(140, age))
      });
      items.push({
        label: 'Alimentation + boîtier', detail: 'Forfait estimatif',
        priceNew: 150, priceNow: round10(depreciate(150, age))
      });
    }

    // Écrans externes : toujours estimés à part
    for (const s of dis.screens) {
      if (/interne|lvds|edp|embarqué/i.test(s.connection || '') || /portable/i.test(s.model || '')) continue;
      const p = screenPrice(s);
      const sAge = s.year && s.year !== 'N/A' ? Math.max(0, YEAR - s.year) : age;
      items.push({
        label: `Écran ${s.model}`.trim(),
        detail: `${s.size || ''} ${s.resolution || ''} ${s.refreshRate || ''}`.trim(),
        priceNew: round10(p), priceNow: round10(depreciate(p, sAge))
      });
    }

    const totalNew = round10(items.reduce((a, i) => a + i.priceNew, 0));
    const totalNow = round10(items.reduce((a, i) => a + i.priceNow, 0));

    return {
      mode,
      modeLabel: mode === 'prebuilt'
        ? `PC de marque${sys.manufacturer && sys.manufacturer !== 'N/A' ? ' (' + sys.manufacturer.replace(/ Inc\.?| Corporation/i, '') + ')' : ''} — estimation machine complète`
        : 'PC assemblé — estimation composant par composant',
      ageYears: age,
      items,
      totalNew,
      totalNow,
      note: `Estimation indicative basée sur les prix du marché français${age ? ` et un âge estimé de ${age} an${age > 1 ? 's' : ''}` : ''}. Ne constitue ni une cote officielle ni une offre de reprise.`
    };
  }

  const api = { estimate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Pricing = api;
})(typeof window !== 'undefined' ? window : globalThis);
