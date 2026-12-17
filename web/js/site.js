/*
 * diagPC · site vitrine.
 * Animations pilotées au scroll (IntersectionObserver + rAF), sans dépendance.
 * Tout se désactive proprement si l'utilisateur préfère réduire les animations.
 */
(function () {
  'use strict';

  /*
   * Au rechargement (F5), le navigateur tente de restaurer la position de
   * défilement précédente. Avec nos sections très hautes (défilement horizontal,
   * 3D) et le `scroll-behavior:smooth`, cette restauration se faisait mal et
   * ramenait tout en bas. On la désactive et on force le haut (sauf si l'URL
   * cible une ancre précise).
   */
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  if (!location.hash) {
    window.scrollTo(0, 0);
    window.addEventListener('load', () => { if (!location.hash) window.scrollTo(0, 0); });
  }

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /*
   * Backend diagPC (Cloudflare Worker). En dur et absolu : le site peut être
   * servi par Netlify comme par le Worker lui-même, mais les compteurs et le fil
   * des diagnostics doivent toujours viser le Worker (une URL relative
   * « /api/... » échouerait sur Netlify).
   */
  const API_BASE = 'https://diagpc.weykiiifishyy.workers.dev';

  /* Exécutable portable : lien direct vers GitHub Releases. Il fonctionne toujours,
     indépendamment de l'état du Worker, et chaque téléchargement est compté
     automatiquement par GitHub (compteur global, remonté par /api/stats). */
  const DOWNLOAD_URL = 'https://github.com/weyykii/DiagPC/releases/download/v2.0.0-beta.5/DiagPC-Portable-2.0.0-beta.5-x64.exe';
  const VERSION = '2.0.0-beta.5';
  /* Dépôt GitHub qui héberge les releases (source du compteur de téléchargements). */
  const GITHUB_REPO = 'weyykii/DiagPC';

  /* ================= Barre de progression + nav ================= */

  const nav = $('#nav');
  const progress = $('#scroll-progress');

  /* Rafraîchi par la boucle de rendu en fin de fichier (voir `loop`) */
  function onScroll() {
    const y = window.scrollY;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    progress.style.width = (max > 0 ? (y / max) * 100 : 0) + '%';
    nav.classList.toggle('stuck', y > 20);
  }
  onScroll();

  /* ================= Apparition au scroll ================= */

  const io = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      e.target.style.setProperty('--d', (e.target.dataset.delay || 0) + 'ms');
      e.target.classList.add('in');
      io.unobserve(e.target);
    });
  }, { threshold: 0.16, rootMargin: '0px 0px -8% 0px' });

  $$('.anim').forEach(el => io.observe(el));

  /* ================= Titre du hero : mots en cascade ================= */

  const title = $('.hero-title');
  if (title) {
    $$('.word', title).forEach((w, i) => w.style.setProperty('--wd', 90 + i * 55 + 'ms'));
    requestAnimationFrame(() => title.classList.add('in'));
  }

  /* ================= Halo du hero réactif à la souris ================= */

  const glow = $('#hero-glow');
  if (glow && !reduced) {
    let tx = 0, ty = 0, cx = 0, cy = 0, raf = null;
    window.addEventListener('pointermove', (e) => {
      if (window.scrollY > window.innerHeight) return;
      tx = (e.clientX / window.innerWidth - 0.5) * 40;
      ty = (e.clientY / window.innerHeight - 0.5) * 26;
      if (!raf) raf = requestAnimationFrame(follow);
    }, { passive: true });

    function follow() {
      cx += (tx - cx) * 0.06;
      cy += (ty - cy) * 0.06;
      glow.style.transform = `translateX(calc(-50% + ${cx}px)) translateY(${cy}px)`;
      raf = Math.abs(tx - cx) > 0.2 || Math.abs(ty - cy) > 0.2 ? requestAnimationFrame(follow) : null;
    }
  }

  /* ================= Maquette : léger basculement au scroll ================= */

  const mockup = $('.mockup');

  function updateMockup() {
    if (!mockup || reduced) return;
    // En état « fenêtre » (agrandie/fermée), on laisse la classe piloter le rendu
    if (mockup.classList.contains('maximized') || mockup.classList.contains('closed')) return;
    const r = mockup.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) return;
    const p = Math.min(1, Math.max(0, 1 - r.top / window.innerHeight));
    mockup.style.transform = `perspective(1400px) rotateX(${(1 - p) * 7}deg) translateY(${(1 - p) * 12}px)`;
  }

  /* Boutons de fenêtre de la maquette : contrôles réellement fonctionnels */
  if (mockup) {
    const restore = $('#mac-restore');
    const showRestore = (on) => { if (restore) restore.hidden = !on; };

    $('#mac-min')?.addEventListener('click', () => {
      mockup.classList.remove('maximized', 'closed');
      mockup.classList.toggle('minimized');
      showRestore(false);
    });
    $('#mac-max')?.addEventListener('click', () => {
      mockup.classList.remove('minimized', 'closed');
      mockup.classList.toggle('maximized');
      showRestore(false);
    });
    $('#mac-close')?.addEventListener('click', () => {
      mockup.classList.remove('minimized', 'maximized');
      mockup.classList.add('closed');
      showRestore(true);
    });
    restore?.addEventListener('click', () => {
      mockup.classList.remove('closed', 'minimized', 'maximized');
      showRestore(false);
    });
  }

  /* ================= Parallaxe de profondeur ================= */

  /*
   * Tout élément portant `data-px` dérive verticalement au défilement, à une
   * vitesse proportionnelle à sa valeur, et `data-pz` le place plus ou moins
   * loin dans la scène 3D. Les éléments les plus lointains bougent le moins :
   * c'est ce décalage entre les plans qui crée la sensation de profondeur.
   */
  /*
   * Grilles marquées `.depth` : chaque élément est glissé dans un conteneur
   * qui reçoit sa propre vitesse. Les colonnes glissent alors les unes par
   * rapport aux autres au défilement, ce qui donne du relief sans déplacer
   * visiblement le contenu.
   */
  $$('.depth').forEach(grid => {
    [...grid.children].forEach(child => {
      const wrap = document.createElement('div');
      wrap.dataset.px = '0';
      wrap.dataset.pz = '0';
      child.parentNode.insertBefore(wrap, child);
      wrap.appendChild(child);
    });
  });

  /*
   * La vitesse dépend de la position horizontale réelle : la colonne centrale
   * dérive davantage que celles des bords. Recalculé au redimensionnement,
   * ce qui reste juste quel que soit le nombre de colonnes affichées.
   */
  function assignDepthSpeeds() {
    $$('.depth').forEach(grid => {
      const g = grid.getBoundingClientRect();
      const first = grid.firstElementChild?.getBoundingClientRect();
      // Sur une seule colonne, décaler n'apporte aucune profondeur : on désactive
      const singleColumn = !first || g.width / first.width < 1.6;

      [...grid.children].forEach(wrap => {
        if (singleColumn) { wrap.dataset.px = '0'; wrap.dataset.pz = '0'; return; }
        const r = wrap.getBoundingClientRect();
        const fromCenter = Math.abs((r.left + r.width / 2) - (g.left + g.width / 2)) / g.width;
        const central = fromCenter < 0.15;
        wrap.dataset.px = central ? '28' : '10';
        wrap.dataset.pz = central ? '0' : '-60';
      });
    });
  }
  assignDepthSpeeds();
  window.addEventListener('resize', assignDepthSpeeds);

  const parallaxEls = $$('[data-px]');
  let pointerX = 0, pointerY = 0;
  let scrollVel = 0;          // vélocité de défilement lissée (momentum)

  // Chaque élément retient le décor (skew au scroll rapide) qui lui va
  parallaxEls.forEach(el => {
    el.__decor = el.classList.contains('sky-layer') || el.classList.contains('streak') || el.classList.contains('orb');
  });

  /*
   * Position de repos de chaque élément, mesurée une seule fois. Lire
   * `getBoundingClientRect()` puis écrire un transform dans la même boucle
   * force un recalcul de mise en page à chaque élément (« layout thrashing »),
   * ce qui effondre la fluidité. On mesure donc en amont, et la boucle ne fait
   * plus qu'écrire.
   */
  const parallaxBase = new WeakMap();

  function measureParallax() {
    const y = window.scrollY;
    parallaxEls.forEach(el => {
      const prev = el.style.transform;
      el.style.transform = 'none';
      const r = el.getBoundingClientRect();
      parallaxBase.set(el, { top: r.top + y, height: r.height });
      el.style.transform = prev;
    });
  }

  function updateParallax() {
    if (reduced) return;
    const h = window.innerHeight;
    const y = window.scrollY;
    for (const el of parallaxEls) {
      const base = parallaxBase.get(el);
      if (!base) continue;
      const top = base.top - y;                          // position à l'écran, sans mesurer
      if (top + base.height < -200 || top > h + 200) continue;
      const speed = parseFloat(el.dataset.px) || 0;
      const z = parseFloat(el.dataset.pz) || 0;
      // -1 en haut de l'écran, +1 en bas
      const offset = ((top + base.height / 2) - h / 2) / h;
      // Un plan lointain suit la souris beaucoup moins qu'un plan proche
      const depth = Math.max(0.15, 1 + z / 700);
      // Momentum : un défilement rapide décale les plans proches puis se résorbe.
      // C'est la vélocité, pas la position, qui pilote ce décalage, d'où l'effet
      // de « traîne » élastique des sites haut de gamme.
      const tx = pointerX * depth * 0.5;
      const ty = offset * -speed + pointerY * depth * 0.4 + scrollVel * depth * 0.9;
      // Les décors purs (sans texte) se cisaillent légèrement selon la vélocité
      const skew = el.__decor ? Math.max(-4, Math.min(4, scrollVel * depth * 0.10)) : 0;
      el.style.transform =
        `translate3d(${tx.toFixed(1)}px,${ty.toFixed(1)}px,${z}px)` +
        (skew ? ` skewY(${skew.toFixed(2)}deg)` : '');
    }
  }

  measureParallax();
  window.addEventListener('resize', measureParallax);
  window.addEventListener('load', measureParallax);

  /* La souris fait aussi glisser les plans, avec inertie */
  if (!reduced && parallaxEls.length) {
    let targetX = 0, targetY = 0, raf = null;
    window.addEventListener('pointermove', (e) => {
      targetX = (e.clientX / window.innerWidth - 0.5) * 26;
      targetY = (e.clientY / window.innerHeight - 0.5) * 18;
      if (!raf) raf = requestAnimationFrame(easePointer);
    }, { passive: true });

    function easePointer() {
      pointerX += (targetX - pointerX) * 0.07;
      pointerY += (targetY - pointerY) * 0.07;
      updateParallax();
      raf = (Math.abs(targetX - pointerX) > 0.15 || Math.abs(targetY - pointerY) > 0.15)
        ? requestAnimationFrame(easePointer) : null;
    }
  }

  /* ================= Reflet suivant la souris sur les cartes ================= */

  $$('.card').forEach(card => {
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      card.style.setProperty('--my', (e.clientY - r.top) + 'px');
      if (reduced) return;
      // Bascule 3D suivant le curseur, en plus du soulèvement au survol
      const rx = ((e.clientY - r.top) / r.height - 0.5) * -6;
      const ry = ((e.clientX - r.left) / r.width - 0.5) * 6;
      card.style.transform = `translateY(-6px) rotateX(${rx}deg) rotateY(${ry}deg)`;
    });
    card.addEventListener('pointerleave', () => { card.style.transform = ''; });
  });

  /* ================= Bandeau des marques ================= */

  const BRANDS = [
    ['Intel', '#0068B5'], ['AMD', '#111'], ['NVIDIA', '#76B900'], ['MSI', '#D40029'],
    ['ASUS', '#00539B'], ['Gigabyte', '#F58220'], ['Dell', '#007DB8'], ['HP', '#0096D6'],
    ['Lenovo', '#E2231A'], ['Acer', '#83B81A'], ['Razer', '#44D62C'], ['Corsair', '#101820'],
    ['Samsung', '#1428A0'], ['Crucial', '#003A70'], ['Kingston', '#E4002B'],
    ['Western Digital', '#005DA5'], ['Seagate', '#6EBE49'], ['SK Hynix', '#F37021'],
    ['Realtek', '#0060A9'], ['LG', '#A50034'], ['BenQ', '#4B286D'], ['Microsoft', '#0078D4']
  ];

  const track = $('#marquee-track');
  if (track) {
    const pill = ([name, color]) =>
      `<span class="brand-pill"><span class="bp-dot" style="--c:${color}">${name[0]}</span>${name}</span>`;
    // Doublé pour un défilement continu sans rupture
    track.innerHTML = BRANDS.map(pill).join('') + BRANDS.map(pill).join('');
  }

  /* ================= Catégories : défilement horizontal ================= */

  const CATS = [
    ['Système & châssis', 'i-cpu', '#2456e0', 'Fabricant, modèle, numéro de série, châssis, carte mère.', ['SMBIOS', 'Service tag', 'UUID']],
    ['Batterie', 'i-zap', '#0e9f6e', 'Capacité réelle contre capacité d\'origine, santé, cycles, autonomie.', ['Santé %', 'Cycles', 'Tension']],
    ['BIOS & firmware', 'i-shield', '#e0742a', 'Version, ancienneté, verdict de mise à jour, mode de démarrage.', ['UEFI', 'Révision', 'Âge']],
    ['Sécurité', 'i-lock', '#6e56cf', 'TPM 2.0, Secure Boot, VBS, intégrité mémoire, pare-feu, antivirus.', ['TPM', 'Secure Boot', 'VBS']],
    ['Windows', 'i-windows', '#0078D4', 'Édition, build, mises à jour, programmes au démarrage, événements.', ['Build', 'KB', 'BSOD']],
    ['Processeur', 'i-cpu', '#0068B5', 'Cœurs, threads, fréquences, caches, charge par cœur, température.', ['P/E cores', 'Cache', '°C']],
    ['Carte graphique', 'i-gamepad', '#76B900', 'Modèle, VRAM, version et date des pilotes, planification matérielle.', ['VRAM', 'Pilote', 'Bus']],
    ['Mémoire', 'i-cpu', '#003A70', 'Barrettes, référence exacte, fréquence, timings, slots libres.', ['DDR', 'MT/s', 'Slots']],
    ['Stockage', 'i-disk', '#005DA5', 'SMART, usure, températures, partitions et occupation réelle.', ['SMART', 'Usure', 'Partitions']],
    ['Écrans', 'i-file', '#A50034', 'EDID : modèle exact, taille, année de fabrication, connectique.', ['EDID', 'Hz', 'Pouces']]
  ];

  const catTrack = $('#cat-track');
  if (catTrack) {
    catTrack.innerHTML = CATS.map(([title, ico, color, desc, tags], i) => `
      <article class="cat-card" style="--c:${color};--c-soft:${color}14">
        <span class="cat-num">${String(i + 1).padStart(2, '0')} / ${CATS.length}</span>
        <span class="cat-icon"><svg class="ic"><use href="#${ico}"/></svg></span>
        <h3>${title}</h3>
        <p>${desc}</p>
        <ul class="cat-list">${tags.map(t => `<li>${t}</li>`).join('')}</ul>
      </article>`).join('');
  }

  /*
   * Le défilement vertical dans la section est converti en translation
   * horizontale de la piste : la molette fait glisser les cartes sur le côté.
   */
  const hscroll = $('#categories');
  const hsFill = $('#hs-bar-fill');

  function updateHScroll() {
    if (!hscroll || !catTrack) return;
    const r = hscroll.getBoundingClientRect();
    const total = hscroll.offsetHeight - window.innerHeight;
    if (total <= 0) return;
    const p = Math.min(1, Math.max(0, -r.top / total));
    const distance = catTrack.scrollWidth - window.innerWidth;
    catTrack.style.transform = `translate3d(${-p * Math.max(0, distance)}px,0,0)`;
    if (hsFill) hsFill.style.width = (p * 100).toFixed(1) + '%';
  }

  /* Molette horizontale (trackpad, souris inclinable) prise en compte aussi */
  if (hscroll) {
    hscroll.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        window.scrollBy({ top: e.deltaX, behavior: 'instant' });
        e.preventDefault();
      }
    }, { passive: false });
  }

  /* ================= Vue 3D éclatée ================= */

  const tdSection = $('#inside');
  const scene = $('#td-scene');
  const layers = $$('.td-layer');

  /* Légende générée à partir des couches présentes */
  if (tdSection && layers.length) {
    const legend = document.createElement('div');
    legend.className = 'td-legend';
    legend.innerHTML = layers.map((l, i) => {
      const color = l.style.getPropertyValue('--c');
      const name = $('.td-tag', l).textContent;
      return `<span class="td-key" data-k="${i}" style="--c:${color}" title="Afficher cette couche"><i></i>${name}</span>`;
    }).join('');
    const hint = document.createElement('p');
    hint.className = 'td-hint';
    hint.textContent = 'Cliquez une couche pour l\'examiner de face';
    $('.td-sticky').appendChild(legend);
    $('.td-sticky').appendChild(hint);
  }

  const keys = $$('.td-key');

  /*
   * Mise en avant d'une couche au clic : la pile glisse à gauche, la couche
   * choisie vient à droite redressée face à l'écran. Plutôt qu'un état binaire
   * (qui « sautait » au moindre scroll), on anime une valeur continue
   * `focusAmount` (0 = pile éclatée pilotée par le scroll, 1 = fiche mise en
   * avant). Les positions des deux états sont mélangées par cette valeur : la
   * transition est donc parfaitement fluide dans les deux sens, et le
   * défilement la ramène doucement à 0 en refondant la fiche dans les cinq.
   */
  const lerp = (a, b, t) => a + (b - a) * t;
  let focusIndex = null;      // couche mise en avant (ou en cours de fermeture)
  let focusTarget = 0;        // 0 fermé, 1 ouvert
  let focusAmount = 0;        // valeur animée entre les deux
  let focusRaf = null;
  let focusAnchorY = 0;       // position de défilement à l'ouverture
  let tdW = 460, tdH = 280;   // dimensions de la scène (hors transform)

  function measureScene() {
    if (scene) { tdW = scene.offsetWidth || tdW; tdH = scene.offsetHeight || tdH; }
  }

  function syncKeys() {
    keys.forEach((k, i) => k.classList.toggle('picked', i === focusIndex && focusTarget === 1));
    if (tdSection) tdSection.classList.toggle('has-focus', focusTarget === 1);
  }

  function setFocus(index) {
    if (focusIndex === index && focusTarget === 1) {
      focusTarget = 0;                       // reclic sur la même : on referme
    } else {
      focusIndex = index; focusTarget = 1;
      focusAnchorY = window.scrollY;
    }
    syncKeys();
    runFocusLoop();
  }

  /* Anime focusAmount vers focusTarget, image par image, tant qu'il reste du chemin */
  function runFocusLoop() {
    if (focusRaf) return;
    const step = () => {
      focusAmount += (focusTarget - focusAmount) * 0.18;
      if (Math.abs(focusTarget - focusAmount) < 0.004) {
        focusAmount = focusTarget;
        if (focusTarget === 0) { focusIndex = null; syncKeys(); }
        updateThreeD();
        focusRaf = null;
        return;
      }
      updateThreeD();
      focusRaf = requestAnimationFrame(step);
    };
    focusRaf = requestAnimationFrame(step);
  }

  keys.forEach((key, i) => {
    key.setAttribute('role', 'button');
    key.setAttribute('tabindex', '0');
    key.addEventListener('click', () => setFocus(i));
    key.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFocus(i); }
    });
  });

  measureScene();
  window.addEventListener('resize', measureScene);
  window.addEventListener('load', measureScene);

  /* Légère parallaxe à la souris, ajoutée à la rotation pilotée par le scroll */
  let mouseX = 0, mouseY = 0;
  if (tdSection && !reduced) {
    tdSection.addEventListener('pointermove', (e) => {
      const r = tdSection.getBoundingClientRect();
      mouseX = ((e.clientX - r.left) / r.width - 0.5) * 12;
      mouseY = ((e.clientY - r.top) / r.height - 0.5) * 8;
      updateThreeD();
    });
    tdSection.addEventListener('pointerleave', () => {
      mouseX = 0; mouseY = 0; updateThreeD();
    });
  }

  function updateThreeD() {
    if (!tdSection || !scene) return;
    const r = tdSection.getBoundingClientRect();
    const total = tdSection.offsetHeight - window.innerHeight;
    if (total <= 0) return;
    const p = Math.min(1, Math.max(0, -r.top / total));

    // Le défilement referme doucement la mise en avant (retour dans la pile)
    if (focusTarget === 1 && Math.abs(window.scrollY - focusAnchorY) > 36) {
      focusTarget = 0; syncKeys(); runFocusLoop();
    }

    const a = focusAmount;                 // 0 = pile éclatée · 1 = fiche mise en avant
    const fi = focusIndex == null ? 0 : focusIndex;

    /* ---- Orientation de la scène : mélange scroll ↔ focus ---- */
    // État scroll : la pile s'écarte (0→.5) puis pivote un peu (.5→1)
    const spread = Math.min(1, p / 0.5);
    const turn = Math.max(0, (p - 0.5) / 0.5);
    const sRotX = 58 - turn * 13 - mouseY;
    const sRotZ = -32 + turn * 26 + mouseX;
    // État focus : la scène s'incline modérément et descend sous le titre
    const fRotX = 44, fRotZ = -20, fTransY = 120;

    const rotX = lerp(sRotX, fRotX, a);
    const rotZ = lerp(sRotZ, fRotZ, a);
    const transY = lerp(0, fTransY, a);
    scene.style.transform =
      `translateY(${transY.toFixed(1)}px) rotateX(${rotX.toFixed(2)}deg) rotateZ(${rotZ.toFixed(2)}deg)`;

    /* ---- Chaque couche : interpolation entre sa place « pile » et « focus » ---- */
    const mid = (layers.length - 1) / 2;
    layers.forEach((layer, i) => {
      // Place dans la pile éclatée (état scroll)
      const idx = layers.length - 1 - i;   // la couche du bas s'éloigne le plus
      const d = idx - mid;
      const sx = d * 10 * spread;
      const sy = -d * 20 * spread;
      const sz = d * 86 * spread;
      const sOp = 0.6 + 0.4 * spread;

      // Place en mode focus
      let fx, fy, fz, fOp, fScale, fRotLX, fRotLZ;
      if (i === fi) {
        // Contre-rotation exacte de la scène → la fiche se présente à plat
        fx = tdW * 0.40; fy = tdH * 0.42; fz = 240;
        fOp = 1; fScale = 1.02; fRotLX = -fRotX; fRotLZ = -fRotZ;
      } else {
        const dd = i - fi;
        fx = -tdW * 0.32; fy = dd * tdH * 0.07; fz = -60 - Math.abs(dd) * 34;
        fOp = 0.28; fScale = 0.92; fRotLX = 0; fRotLZ = 0;
      }

      const x = lerp(sx, fx, a);
      const y = lerp(sy, fy, a);
      const z = lerp(sz, fz, a);
      const op = lerp(sOp, fOp, a);
      const sc = lerp(1, fScale, a);
      const rlx = lerp(0, fRotLX, a);
      const rlz = lerp(0, fRotLZ, a);

      layer.style.transform =
        `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${z.toFixed(1)}px) ` +
        `rotateZ(${rlz.toFixed(2)}deg) rotateX(${rlx.toFixed(2)}deg) scale(${sc.toFixed(3)})`;
      layer.style.opacity = op.toFixed(3);
      layer.style.zIndex = (i === fi && a > 0.02) ? '20' : '';
    });

    /* ---- Légende : suit la progression du scroll quand la pile est éclatée ---- */
    if (a < 0.4) {
      const active = Math.min(layers.length - 1, Math.floor(p * layers.length));
      keys.forEach((k, i) => k.classList.toggle('on', i === active && !k.classList.contains('picked')));
    }
  }

  /* ================= Inclinaison 3D suivant la souris ================= */

  function tilt(el, max = 7) {
    if (!el || reduced) return;
    let base = '';
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const rx = ((e.clientY - r.top) / r.height - 0.5) * -max;
      const ry = ((e.clientX - r.left) / r.width - 0.5) * max;
      el.style.transition = 'transform .12s var(--ease)';
      el.style.transform = `perspective(1200px) rotateX(${rx}deg) rotateY(${ry}deg) translateZ(6px)`;
    });
    el.addEventListener('pointerleave', () => {
      el.style.transition = 'transform .7s var(--ease)';
      el.style.transform = base;
    });
  }

  tilt($('.value-card'), 8);
  tilt($('.story-sticky'), 5);
  $$('.cat-card').forEach(c => tilt(c, 6));

  /* ================= Scrollytelling du rapport ================= */

  const steps = $$('.step');
  const panels = $$('.panel');

  function setStep(i) {
    steps.forEach(s => s.classList.toggle('on', +s.dataset.step === i));
    panels.forEach(p => p.classList.toggle('on', +p.dataset.panel === i));
  }

  /*
   * L'étape active est celle dont le centre est le plus proche du milieu de
   * l'écran. Calculé dans la boucle de rendu plutôt qu'avec un observateur :
   * le changement suit alors exactement le défilement, sans seuil capricieux.
   */
  let currentStep = -1;

  function updateStory() {
    if (!steps.length) return;
    const middle = window.innerHeight / 2;
    let best = 0, bestDistance = Infinity;
    steps.forEach((s, i) => {
      const r = s.getBoundingClientRect();
      const distance = Math.abs(r.top + r.height / 2 - middle);
      if (distance < bestDistance) { bestDistance = distance; best = i; }
    });
    if (best !== currentStep) { currentStep = best; setStep(best); }
  }

  /* Cliquer une étape amène son bloc au centre */
  steps.forEach(s => s.addEventListener('click', () => {
    const r = s.getBoundingClientRect();
    window.scrollTo({
      top: window.scrollY + r.top + r.height / 2 - window.innerHeight / 2,
      behavior: 'smooth'
    });
  }));

  /* ================= Compteurs publics ================= */

  /* Total des téléchargements + rapports partagés. Deux sources, par priorité :
     1) le Worker /api/stats (agrégé, mis en cache) s'il est déployé ;
     2) sinon l'API GitHub Releases, interrogée directement (sans backend).
     Renvoie null si aucune source n'est joignable. */
  let currentStats = null;

  async function fetchStats() {
    // Source 1 : Worker maison (compteurs globaux, D1)
    try {
      const res = await fetch(`${API_BASE}/api/stats`, { headers: { accept: 'application/json' } });
      if (res.ok) {
        const s = await res.json();
        if (typeof s.downloads === 'number') return { downloads: s.downloads, reports: s.reports || 0 };
      }
    } catch { /* worker absent : on tente GitHub */ }

    // Source 2 : API GitHub Releases (somme des download_count de tous les assets)
    if (GITHUB_REPO && !/VOTRE-COMPTE/.test(GITHUB_REPO)) {
      try {
        const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases`, {
          headers: { accept: 'application/vnd.github+json' }
        });
        if (res.ok) {
          const releases = await res.json();
          const downloads = releases.reduce((sum, r) =>
            sum + (r.assets || []).filter(a => a.name.endsWith(".exe")).reduce((s, a) => s + (a.download_count || 0), 0), 0);
          return { downloads, reports: 0 };
        }
      } catch { /* réseau indisponible */ }
    }
    return null;
  }

  const nf = (n) => Number(n).toLocaleString('fr-FR');

  async function loadStats() {
    const stats = await fetchStats();
    if (!stats) return;                 // aucune source : les compteurs restent discrets
    currentStats = stats;
    renderHeroStats(stats);
    renderDownloadCount(stats.downloads);
  }

  /* Bandeau du hero : n'affiche que les compteurs réellement > 0 */
  function renderHeroStats({ downloads, reports }) {
    const box = $('#live-stats');
    if (!box) return;
    let shown = 0;
    [['#ls-downloads', downloads], ['#ls-reports', reports]].forEach(([sel, value]) => {
      const el = $(sel);
      const item = el && el.closest('.ls-item');
      if (!el || !item) return;
      if (!value) { item.hidden = true; return; }
      el.dataset.to = value;
      counterIo.observe(el);
      shown++;
    });
    $$('.ls-sep', box).forEach(sep => { sep.hidden = shown < 2; });
    if (shown) box.hidden = false;
  }

  /* Compteur mis en avant dans la section de téléchargement */
  function renderDownloadCount(downloads) {
    const wrap = $('#dl-count'), n = $('#dl-count-n');
    if (!wrap || !n || !downloads) return;
    n.textContent = nf(downloads);
    wrap.hidden = false;
  }

  /* ================= Fil des derniers diagnostics ================= */

  const escHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  /* Horodatage relatif : « il y a 2 min », « il y a 3 h »… */
  function relTime(ts) {
    const s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
    if (s < 60) return `il y a ${s} s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `il y a ${m} min`;
    const h = Math.floor(m / 60);
    if (h < 24) return `il y a ${h} h`;
    const j = Math.floor(h / 24);
    return j < 30 ? `il y a ${j} j` : new Date(ts).toLocaleDateString('fr-FR');
  }

  /* Icône selon le type de machine détecté */
  function kindIcon(kind) {
    const k = (kind || '').toLowerCase();
    if (/portable|laptop|notebook/.test(k)) return 'i-file';
    if (/serveur|server/.test(k)) return 'i-disk';
    return 'i-cpu';
  }

  const recentList = $('#recent-list');

  async function loadRecent() {
    if (!recentList) return;
    let items = [];
    try {
      const res = await fetch(`${API_BASE}/api/recent`, { headers: { accept: 'application/json' } });
      if (res.ok) items = (await res.json()).items || [];
    } catch { /* worker injoignable : la section reste masquée */ }

    const section = $('#recent');
    if (!items.length) { if (section) section.hidden = true; return; }
    if (section) section.hidden = false;

    recentList.innerHTML = items.map(it => {
      const specs = [it.cpu, it.ram ? it.ram + ' RAM' : null].filter(Boolean).join(' · ');
      const value = Number.isFinite(+it.valueNow) && +it.valueNow > 0
        ? `<span class="rc-value">≈ ${nf(Math.round(+it.valueNow))} €</span>` : '';
      return `
        <a class="recent-card anim" data-anim="up" href="/r/${encodeURIComponent(it.id)}"
           target="_blank" rel="noopener">
          <span class="rc-icon"><svg class="ic"><use href="#${kindIcon(it.kind)}"/></svg></span>
          <span class="rc-main">
            <b class="rc-model">${escHtml(it.model || 'PC')}</b>
            <span class="rc-specs">${escHtml(specs || it.kind || '')}</span>
          </span>
          ${value}
          <time class="rc-time">${escHtml(relTime(it.createdAt))}</time>
          <svg class="ic rc-arrow"><use href="#i-arrow"/></svg>
        </a>`;
    }).join('');
    $$('.anim', recentList).forEach(el => io.observe(el));
  }

  /* ================= Compteurs animés ================= */

  const counterIo = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      const el = e.target;
      const to = +el.dataset.to;
      const t0 = performance.now();
      const dur = 1400;
      (function tick(now) {
        const t = Math.min(1, (now - t0) / dur);
        const eased = 1 - Math.pow(1 - t, 4);
        el.textContent = Math.round(to * eased).toLocaleString('fr-FR');
        if (t < 1) requestAnimationFrame(tick);
      })(t0);
      counterIo.unobserve(el);
    });
  }, { threshold: 0.6 });

  $$('.counter').forEach(el => counterIo.observe(el));
  loadStats();
  loadRecent();

  /* ================= FAQ ================= */

  const FAQ = [
    ['diagPC est-il vraiment gratuit ?',
      'Oui. L\'application de diagnostic est gratuite et sans publicité : vous la téléchargez, vous l\'utilisez, il n\'y a ni compte à créer ni fonctionnalité bloquée. La publication du rapport en ligne et le lien public sont inclus, sans frais.'],
    ['Où va mon rapport de diagnostic ?',
      'À la fin de chaque diagnostic, diagPC publie automatiquement une version allégée du rapport en ligne et l\'ouvre dans votre navigateur. Cette version ne contient aucune donnée identifiante. Le rapport complet et détaillé, lui, reste sur votre PC : il n\'est jamais transmis, et vous pouvez aussi l\'exporter en fichier HTML local.'],
    ['Que contient exactement le rapport publié ?',
      'La configuration matérielle : modèle et fabricant de la machine, processeur, carte graphique, mémoire, capacité et santé des disques, écrans, édition de Windows, état du BIOS et estimation de valeur. En sont retirés : tous les numéros de série, les identifiants uniques (UUID, SKU), le nom d\'utilisateur Windows, la liste des logiciels installés et le journal détaillé des événements. Le réseau et l\'audio ne sont pas collectés. Le lien public expire automatiquement au bout de 90 jours.'],
    ['Faut-il être administrateur ?',
      'Non, diagPC fonctionne sans droits particuliers. Certains relevés avancés (compteurs SMART détaillés, températures de certains capteurs, intégrité mémoire) nécessitent toutefois de lancer l\'application en tant qu\'administrateur pour être lisibles. Sans cela, ils s\'affichent simplement en « N/A ».'],
    ['L\'estimation de valeur est-elle fiable ?',
      'C\'est une estimation indicative, basée sur les prix moyens du marché français et une dépréciation d\'environ 16 % par an. Pour un PC de marque, diagPC estime la machine complète ; pour un PC assemblé, chaque composant est évalué séparément. Elle ne constitue ni une cote officielle, ni une offre de rachat.'],
    ['Sur quelles machines diagPC fonctionne-t-il ?',
      'Windows 10 et Windows 11 en 64 bits, sur portable comme sur fixe, du PC bureautique à la configuration gamer multi-GPU. Plus de 30 fabricants sont reconnus, et les composants non répertoriés restent affichés avec une recherche automatique sur leur modèle exact.'],
    ['Les optimisations présentent-elles un risque ?',
      'Ce sont des actions standard de Windows : purge des caches mémoire, Mode Jeu, plan d\'alimentation, fichiers temporaires, cache DNS. Rien n\'est modifié en profondeur dans le système. Le vidage de la corbeille est la seule action irréversible, et elle demande une confirmation explicite.'],
    ['Comment désinstaller l\'application ?',
      'Par Paramètres → Applications → diagPC → Désinstaller, comme n\'importe quel logiciel Windows. Aucun service ni pilote n\'est laissé derrière : diagPC ne modifie pas votre système en dehors des optimisations que vous déclenchez vous-même.']
  ];

  const faqList = $('#faq-list');
  if (faqList) {
    faqList.innerHTML = FAQ.map(([q, a], i) => `
      <div class="faq-item anim" data-anim="${i % 2 ? 'slide-r' : 'slide-l'}" data-delay="${Math.min(i * 40, 200)}">
        <button class="faq-q" aria-expanded="false">
          ${q}<svg class="ic"><use href="#i-chevron"/></svg>
        </button>
        <div class="faq-a"><div class="faq-a-in">${a}</div></div>
      </div>`).join('');

    $$('.faq-item', faqList).forEach(item => {
      const btn = $('.faq-q', item);
      const ans = $('.faq-a', item);
      btn.addEventListener('click', () => {
        const open = item.classList.toggle('open');
        btn.setAttribute('aria-expanded', String(open));
        ans.style.maxHeight = open ? ans.scrollHeight + 'px' : '0';
      });
    });
    $$('.anim', faqList).forEach(el => io.observe(el));
  }

  /* ================= Téléchargement ================= */

  function humanSize(bytes) {
    return (bytes / 1024 / 1024).toFixed(0) + ' Mo';
  }

  const isExternal = /^https?:\/\//i.test(DOWNLOAD_URL);

  async function download(e) {
    e.preventDefault();

    // Lien externe (GitHub Releases) : un HEAD échouerait en CORS. On lance
    // donc le téléchargement directement, sans pré-vérification.
    if (isExternal) {
      const a = document.createElement('a');
      a.href = DOWNLOAD_URL;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      openModal('downloading', null);
      bumpDownloadCount();
      return;
    }

    // Fichier servi localement : on vérifie sa présence avant de proposer le lien
    let available = false, size = null;
    try {
      const head = await fetch(DOWNLOAD_URL, { method: 'HEAD' });
      available = head.ok;
      size = head.headers.get('content-length');
    } catch { available = false; }

    if (available) {
      const a = document.createElement('a');
      a.href = DOWNLOAD_URL;
      a.download = `DiagPC-Portable-${VERSION}-x64.exe`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      openModal('downloading', size);
      bumpDownloadCount();
    } else {
      openModal('soon');
    }
  }

  /*
   * GitHub compte chaque téléchargement de l'installateur (compteur global,
   * remonté par /api/stats). On affiche un incrément immédiat pour le retour
   * visuel, puis on resynchronise sur le total réel un peu plus tard.
   */
  function bumpDownloadCount() {
    if (currentStats) {
      currentStats.downloads++;
      renderDownloadCount(currentStats.downloads);
      const el = $('#ls-downloads');
      if (el) { el.dataset.to = currentStats.downloads; el.textContent = nf(currentStats.downloads); }
    }
    setTimeout(loadStats, 8000);
  }

  $$('.js-download').forEach(el => el.addEventListener('click', download));

  /* ================= Modales ================= */

  const back = $('#modal-back');
  const content = $('#modal-content');

  const CONTENT = {
    downloading: (size) => `
      <h2>Téléchargement lancé</h2>
      <p>diagPC v${VERSION} pour Windows${size ? ` · ${humanSize(size)}` : ''}. Une fois le fichier
         récupéré, ouvrez <code>DiagPC-Portable-${VERSION}-x64.exe</code> pour démarrer sans installation.</p>
      <h3>À la première ouverture</h3>
      <p>Windows SmartScreen peut afficher un avertissement : l'application n'est pas encore signée
         par un certificat d'éditeur. Cliquez sur « Informations complémentaires » puis
         « Exécuter quand même ».</p>
      <h3>Ensuite</h3>
      <ul>
        <li>Lancez le diagnostic depuis la page d'accueil ;</li>
        <li>consultez le rapport en tuiles, cliquez sur un composant pour tout voir ;</li>
        <li>exportez le rapport HTML pour l'archiver ou le partager.</li>
      </ul>`,
    soon: () => `
      <h2>Téléchargement bientôt disponible</h2>
      <p>Le binaire n'est pas encore publié sur ce serveur. diagPC est terminé et fonctionnel :
         la distribution publique attend la signature de code, qui évite l'avertissement
         SmartScreen au premier lancement.</p>
      <div class="sim">Environnement de démonstration : pour tester dès maintenant, générez
        l'installateur depuis les sources avec <code>npm run pack</code>.</div>`,
    status: () => `
      <h2>État du service</h2>
      <p>Disponibilité des services diagPC en temps réel.</p>
      <div style="margin-top:22px">
        ${['Application diagPC', 'Site de téléchargement', 'API de partage de rapports', 'Génération de rapports cloud']
        .map(n => `<div class="svc"><b>${n}</b><span class="ok-tag">
            <svg class="ic"><use href="#i-check"/></svg>Opérationnel</span></div>`).join('')}
      </div>
      <div class="sim">Cet indicateur d'état est une simulation ; la publication des rapports et
        les compteurs, eux, sont bien en service.</div>`,
    cgu: () => `
      <h2>Conditions générales d'utilisation</h2>
      <h3>1. Objet</h3>
      <p>diagPC est un logiciel de diagnostic matériel et logiciel pour PC Windows. L'utilisation
         du logiciel implique l'acceptation des présentes conditions.</p>
      <h3>2. Licence</h3>
      <p>diagPC est fourni « en l'état », pour un usage personnel ou professionnel. La revente,
         la décompilation ou la redistribution sans autorisation écrite sont interdites.</p>
      <h3>3. Données personnelles</h3>
      <p>Le diagnostic s'exécute en local : diagPC lit le matériel sans compte, sans cookie et sans
         télémétrie. À la fin du diagnostic, une version <b>allégée</b> du rapport est publiée en
         ligne (voir article 4). Le rapport complet et détaillé, lui, reste sur l'ordinateur analysé
         et n'est jamais transmis.</p>
      <h3>4. Publication des rapports</h3>
      <p>À la fin de chaque diagnostic, diagPC publie automatiquement une version allégée du rapport,
         débarrassée de toute donnée identifiante : numéros de série, identifiants matériels uniques
         (UUID, SKU), nom d'utilisateur, logiciels installés et journaux d'événements en sont retirés
         avant l'envoi ; le réseau et l'audio ne sont pas collectés. Le rapport est conservé 90 jours
         puis supprimé automatiquement, et n'est pas indexé par les moteurs de recherche. Son adresse
         repose sur un identifiant aléatoire non devinable ; par ailleurs, un aperçu (modèle,
         composants, valeur estimée, horodatage) peut figurer dans le fil public « derniers
         diagnostics » du site. Comme ces rapports ne contiennent aucune donnée identifiante, ils
         sont librement consultables.</p>
      <h3>5. Statistiques</h3>
      <p>Le site affiche le nombre total de téléchargements et de rapports publiés. Ces compteurs
         sont anonymes et globaux : ils n'enregistrent ni adresse IP, ni identifiant, ni donnée
         permettant de reconnaître un utilisateur ou une machine.</p>
      <h3>6. Estimations de valeur</h3>
      <p>Les estimations de prix sont indicatives, sans garantie d'exactitude, et ne constituent
         ni une cote officielle, ni une offre d'achat, ni un conseil financier.</p>
      <h3>7. Responsabilité</h3>
      <p>L'éditeur ne saurait être tenu responsable des dommages directs ou indirects résultant de
         l'utilisation du logiciel, dans les limites autorisées par la loi.</p>`,
    legal: () => `
      <h2>Mentions légales</h2>
      <p>diagPC™ · © 2026 diagPC. Tous droits réservés.</p>
      <h3>Marques</h3>
      <p>Les marques citées (Dell, Intel, NVIDIA, AMD, Microsoft, etc.) appartiennent à leurs
         propriétaires respectifs et ne sont mentionnées qu'à des fins d'identification du matériel
         analysé.</p>
      <h3>Contact</h3>
      <p><code>contact@diagpc.example</code> · adresse de démonstration, le service n'est pas lancé.</p>`
  };

  function openModal(key, arg) {
    const build = CONTENT[key];
    if (!build) return;
    content.innerHTML = build(arg);
    back.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    back.classList.remove('open');
    document.body.style.overflow = '';
  }

  $('#modal-x').addEventListener('click', closeModal);
  back.addEventListener('click', (e) => { if (e.target === back) closeModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  $$('[data-modal]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      openModal(el.dataset.modal);
    });
  });

  /* ================= Boucle de rendu liée au défilement ================= */

  /*
   * Filet de sécurité : lors d'un défilement très rapide (ou d'une arrivée
   * directe sur une ancre), un élément peut traverser l'écran sans que
   * l'observateur ne le voie. On révèle donc tout ce qui est déjà passé.
   */
  let pendingReveals = null;

  function sweepReveals() {
    // La liste n'est constituée qu'une fois, et se vide au fur et à mesure
    if (pendingReveals === null) pendingReveals = $$('.anim:not(.in)');
    if (!pendingReveals.length) return;
    const limit = window.innerHeight * 0.92;
    pendingReveals = pendingReveals.filter(el => {
      if (el.getBoundingClientRect().top >= limit) return true;
      el.style.setProperty('--d', (el.dataset.delay || 0) + 'ms');
      el.classList.add('in');
      io.unobserve(el);
      return false;
    });
  }

  /*
   * Boucle de rendu continue plutôt qu'un simple écouteur « scroll » :
   * certains contextes (webviews, défilements programmatiques, ancres)
   * n'émettent pas l'événement, ce qui figerait toutes les animations liées
   * à la position. On ne recalcule que lorsque la position change réellement.
   */
  let lastY = window.scrollY, lastH = -1, rawY = window.scrollY, prevActive = false;

  function loop() {
    const y = window.scrollY;
    const h = window.innerHeight;

    // Vélocité lissée : delta de défilement filtré passe-bas, puis résorbé
    const delta = y - rawY;
    rawY = y;
    scrollVel += (delta - scrollVel) * 0.25;
    scrollVel = Math.max(-90, Math.min(90, scrollVel));
    if (Math.abs(scrollVel) < 0.05) scrollVel = 0;

    const moved = (y !== lastY) || (h !== lastH);
    const active = moved || scrollVel !== 0;
    // `prevActive` garantit une dernière frame de rendu quand la vélocité
    // vient d'atteindre zéro, sinon le skew résiduel ne serait jamais effacé.
    if (active || prevActive) {
      prevActive = active;
      lastY = y; lastH = h;
      try {
        onScroll();
        updateMockup();
        updateParallax();
        updateHScroll();
        updateStory();
        updateThreeD();
        sweepReveals();
      } catch (err) {
        console.error('[diagPC]', err);
      }
    }
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
})();
