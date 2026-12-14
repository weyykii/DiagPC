/*
 * diagPC — logique de l'interface (thème clair unique, esprit macOS) :
 * navigation, animations, terminal animé, scan + mini-jeux,
 * rapport en grille de tuiles (type marketplace) avec badges de marque
 * et fiche détaillée en modale, estimation de valeur, pages produit.
 */
(function () {
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => [...document.querySelectorAll(sel)];
  const V = window.Vendors;
  const P = window.Pricing;
  const L = window.BrandLogos;
  const Art = window.MachineArt;

  let lastScan = null;        // { meta, data }
  let lastReportPath = null;  // dernier rapport exporté (pour le QR local)
  let storageReport = null;   // résultat de l'analyse d'occupation disque
  let publishedShare = null;  // { id, url, expiresInDays } si déjà publié

  function esc(s) {
    return String(s ?? 'N/A').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  const icon = (name, cls = 'ic') => `<svg class="${cls}"><use href="#i-${name}"/></svg>`;
  const euros = (v) => v.toLocaleString('fr-FR') + ' €';

  /* ---------------- Animations de révélation ---------------- */

  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        e.target.classList.add('visible');
        revealObserver.unobserve(e.target);
      }
    });
  }, { threshold: 0.1 });

  function observeReveals(root = document) {
    root.querySelectorAll('.reveal:not(.visible)').forEach((el, i) => {
      el.style.setProperty('--reveal-delay', Math.min(i * 0.06, 0.35) + 's');
      revealObserver.observe(el);
    });
  }

  function countUp(el, target, ms = 900) {
    const start = performance.now();
    function tick(now) {
      const t = Math.min(1, (now - start) / ms);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = Math.round(target * eased);
      if (t < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  /* ---------------- Navigation ---------------- */

  function showPage(name) {
    $$('.page').forEach(p => p.classList.remove('active'));
    const page = $('#page-' + name);
    if (!page) return;
    page.classList.add('active');
    $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.page === name));
    window.scrollTo(0, 0);
    if (name !== 'scan') window.MiniGames.stop();
    if (name === 'home') startTerminal(); else stopTerminal();
    observeReveals(page);
  }

  $$('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      showPage(btn.dataset.page);
      if (btn.dataset.page === 'optimize') refreshOptStates();
    });
  });
  $('#brand-home').addEventListener('click', () => showPage('home'));
  $$('.f-link[data-page]').forEach(link => {
    link.addEventListener('click', () => showPage(link.dataset.page));
  });

  /* ---------------- Terminal animé (accueil) ---------------- */

  const TERM_LINES = [
    ['$ diagpc --scan --full', 't-ac'],
    ['> initialisation du moteur ............ <span class="t-ok">OK</span>', ''],
    ['> lecture SMBIOS / UEFI ............... <span class="t-ok">OK</span>', ''],
    ['> énumération PCI / USB ............... <span class="t-ok">OK</span>', ''],
    ['> capteurs batterie ................... <span class="t-ok">OK</span>', ''],
    ['> compteurs SMART ..................... <span class="t-ok">OK</span>', ''],
    ['> EDID des écrans ..................... <span class="t-ok">OK</span>', ''],
    ['> événements Windows (30 j) ........... <span class="t-ok">OK</span>', ''],
    ['> estimation de valeur ................ <span class="t-ok">OK</span>', ''],
    ['<span class="t-dim">11 catégories prêtes — lancez le rapport</span>', '']
  ];
  let termTimer = null;

  function startTerminal() {
    const body = $('#terminal-body');
    if (!body || termTimer) return;
    let li = 0;
    body.innerHTML = '';
    const step = () => {
      if (!document.getElementById('page-home').classList.contains('active')) return;
      if (li < TERM_LINES.length) {
        const [html, cls] = TERM_LINES[li++];
        const div = document.createElement('div');
        if (cls) div.className = cls;
        div.innerHTML = html;
        body.appendChild(div);
        termTimer = setTimeout(step, li === 1 ? 700 : 260 + Math.random() * 240);
      } else {
        const cur = document.createElement('div');
        cur.innerHTML = '$ <span class="terminal-cursor"></span>';
        body.appendChild(cur);
        termTimer = setTimeout(() => { body.innerHTML = ''; li = 0; step(); }, 7000);
      }
    };
    step();
  }

  function stopTerminal() {
    if (termTimer) { clearTimeout(termTimer); termTimer = null; }
  }

  /* ---------------- Toasts ---------------- */

  function toast(message, ok = true, ms = 5000) {
    const el = document.createElement('div');
    el.className = 'toast' + (ok ? '' : ' error');
    el.textContent = message;
    $('#toast-zone').appendChild(el);
    setTimeout(() => {
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 350);
    }, ms);
    return el;
  }

  /* ---------------- Marques & liens ---------------- */

  function openUrl(url) { window.userdiag.openExternal(url); }

  function brandBadge(brand) {
    if (!brand) return `<span class="brand-badge neutral">—</span>`;
    const style = brand.color ? ` style="background:${esc(brand.color)}"` : '';
    return `<span class="brand-badge${brand.color ? '' : ' neutral'}"${style}>${esc(brand.name)}</span>`;
  }

  function brandLogo(brand, large = false) {
    return `<span class="brand-logo-box${large ? ' lg' : ''}" title="${esc(brand?.name || 'Marque inconnue')}">${L.logoFor(brand)}</span>`;
  }

  /* Bouton de copie : recopie la référence exacte du composant */
  function copyBtn(text, label = 'Copier la référence') {
    if (!text || text === 'N/A') return '';
    return `<button class="copy-btn" data-copy="${esc(text)}" title="${esc(label)}">${icon('copy')}</button>`;
  }

  function bindCopyButtons(root) {
    root.querySelectorAll('.copy-btn[data-copy]').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await window.userdiag.copyText(btn.dataset.copy);
        btn.classList.add('copied');
        btn.innerHTML = icon('check');
        toast(`Copié : ${btn.dataset.copy.slice(0, 60)}`, true, 2600);
        setTimeout(() => {
          btn.classList.remove('copied');
          btn.innerHTML = icon('copy');
        }, 1600);
      });
    });
  }

  function vendorChip(v, title = 'Voir sur le site du fabricant') {
    if (!v || !v.url) return '';
    return `<button class="vendor-link" data-url="${esc(v.url)}" title="${esc(title)}">${esc(v.name)}${icon('external')}</button>`;
  }

  function bindVendorLinks(root) {
    root.querySelectorAll('[data-url]').forEach(el => {
      el.addEventListener('click', (e) => { e.stopPropagation(); openUrl(el.dataset.url); });
    });
  }

  /* ---------------- Accueil ---------------- */

  async function loadHome() {
    const [history, version] = await Promise.all([
      window.userdiag.getHistory(),
      window.userdiag.getVersion()
    ]);
    $('#hs-version').textContent = version;
    $('#footer-version').textContent = 'diagPC v' + version + ' — build Windows x64';
    countUp($('#hs-sections'), 9);
    countUp($('#hs-count'), history.length);
    const block = $('#history-block');
    if (history.length) {
      block.hidden = false;
      $('#history-list').innerHTML = history.slice(0, 8).map(historyItemHtml).join('');
      bindHistoryActions($('#history-list'));
    }
  }

  /* Une ligne d'historique : résumé + lien public direct (si publié) */
  function historyItemHtml(h) {
    const d = new Date(h.date);
    const when = `${d.toLocaleDateString('fr-FR')} ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
    const link = h.url
      ? `<span class="h-actions">
           <button class="h-btn" data-open="${esc(h.url)}" title="Ouvrir le rapport en ligne">${icon('external')}Ouvrir</button>
           <button class="h-btn" data-copy="${esc(h.url)}" title="Copier le lien">${icon('link')}Copier</button>
           <button class="h-btn" data-qr="${esc(h.url)}" title="QR code du lien">${icon('qr')}QR</button>
         </span>`
      : `<span class="h-actions"><span class="h-nolink">Non publié (hors ligne)</span></span>`;
    return `
      <div class="history-item">
        <span class="h-id">${esc(h.id)}</span>
        <span class="h-date">${when} — ${h.durationSec}s</span>
        <span class="h-sum">${esc(h.summary?.model || '')} · ${esc(h.summary?.cpu || '')} · ${esc(h.summary?.ramGb || '?')} Go RAM</span>
        ${link}
      </div>`;
  }

  function bindHistoryActions(root) {
    root.querySelectorAll('[data-open]').forEach(b =>
      b.addEventListener('click', () => window.userdiag.openExternal(b.dataset.open)));
    root.querySelectorAll('[data-copy]').forEach(b =>
      b.addEventListener('click', async () => {
        await window.userdiag.copyShareLink(b.dataset.copy);
        toast('Lien copié dans le presse-papiers.');
      }));
    root.querySelectorAll('[data-qr]').forEach(b =>
      b.addEventListener('click', () => showQrForUrl(b.dataset.qr)));
  }

  /* ---------------- Jeu pendant le scan : play / réduire / écarter ---------------- */

  const gamePanel = () => $('#scan-game');
  const scanLayout = () => $('#scan-layout');

  function gameReset() {
    window.MiniGames.stop();
    gamePanel().classList.remove('playing', 'minimized');
    scanLayout().classList.remove('game-hidden');
  }

  function gamePlay() {
    const chosen = $('.game-choice .game-tab.active')?.dataset.game || 'dino';
    gamePanel().classList.add('playing');
    scanLayout().classList.remove('game-hidden');
    window.MiniGames.start(chosen);
  }

  /* Écarter le jeu : la progression reprend toute la largeur */
  function gameDismiss() {
    window.MiniGames.stop();
    gamePanel().classList.remove('minimized');
    scanLayout().classList.add('game-hidden');
  }

  /* Réduire : le jeu continue dans une vignette en bas à droite */
  function gameMinimize() {
    gamePanel().classList.add('minimized');
    scanLayout().classList.add('game-hidden');
  }

  function gameRestore() {
    gamePanel().classList.remove('minimized');
    scanLayout().classList.remove('game-hidden');
  }

  $('#game-play').addEventListener('click', gamePlay);
  $('#game-dismiss').addEventListener('click', gameDismiss);
  $('#game-minimize').addEventListener('click', gameMinimize);
  $('#game-restore').addEventListener('click', gameRestore);
  $('#game-close').addEventListener('click', () => {
    window.MiniGames.stop();
    gamePanel().classList.remove('playing', 'minimized');
    scanLayout().classList.add('game-hidden');
  });

  /* ---------------- Scan ---------------- */

  let scanRunning = false;

  async function startScan() {
    if (scanRunning) return;
    scanRunning = true;
    storageReport = null;
    publishedShare = null;   // un nouveau diagnostic annule le partage précédent

    const sections = await window.userdiag.getSections();
    const steps = $('#scan-steps');
    steps.innerHTML = sections.map(s => `
      <li class="scan-step" data-key="${s.key}">
        ${icon(s.icon)}
        <span>${esc(s.label)}</span>
        <span class="st-status"></span>
      </li>`).join('');
    $('#scan-bar-fill').style.width = '0%';
    $('#scan-pct').textContent = '0%';

    showPage('scan');
    gameReset(); // le jeu ne démarre plus tout seul : l'utilisateur choisit

    const unsubscribe = window.userdiag.onScanProgress((p) => {
      const li = steps.querySelector(`[data-key="${p.key}"]`);
      if (li) {
        li.classList.remove('running', 'done', 'error');
        li.classList.add(p.status === 'running' ? 'running' : p.status === 'done' ? 'done' : 'error');
        li.querySelector('.st-status').innerHTML =
          p.status === 'running' ? icon('refresh', 'ic spin')
            : p.status === 'done' ? icon('check') : icon('x');
      }
      const pct = Math.round(((p.index + (p.status === 'done' ? 1 : 0.4)) / p.total) * 100);
      $('#scan-bar-fill').style.width = pct + '%';
      $('#scan-pct').textContent = pct + '%';
    });

    try {
      const result = await window.userdiag.startScan();
      lastScan = result;
      publishedShare = result.share && result.share.ok ? result.share : null;
      $('#scan-bar-fill').style.width = '100%';
      $('#scan-pct').textContent = '100%';
      $('#nav-results').disabled = false;
      setTimeout(() => {
        renderResults(result);
        showPage('results');
        loadHome();
        if (publishedShare) {
          // Le rapport expurgé est déjà publié : on l'ouvre directement en ligne.
          window.userdiag.openExternal(publishedShare.url);
          toast('Rapport publié et ouvert dans votre navigateur — lien valable 90 jours.');
        } else {
          toast('Diagnostic terminé. Publication en ligne indisponible (hors ligne) — réessayez depuis « Ouvrir le rapport en ligne ».', true, 6500);
        }
      }, 1200);
    } catch (err) {
      toast('Erreur pendant le diagnostic : ' + err.message, false);
      showPage('home');
    } finally {
      unsubscribe();
      scanRunning = false;
    }
  }

  $('#btn-start-scan').addEventListener('click', startScan);
  $('#btn-rescan').addEventListener('click', startScan);

  /* ---------------- Briques de rendu ---------------- */

  function kv(label, value, cls = '') {
    return `<div class="kv"><span class="k">${esc(label)}</span><span class="v ${cls}">${esc(value)}</span></div>`;
  }
  function grid(rows, single = false) {
    return `<div class="kv-grid${single ? ' single' : ''}">${rows}</div>`;
  }
  function meterHtml(pct, warn) {
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    return `<div class="meter${warn ? ' warn' : ''}"><div class="meter-fill" style="width:${p}%"></div></div>` +
      (warn ? `<span class="alert-chip">${icon('x')} Espace faible</span>` : '');
  }
  function subcard(title, body, chip = '') {
    return `<div class="subcard"><h3>${esc(title)}${chip}</h3>${body}</div>`;
  }

  /* ---------------- Bandeau machine + carte CONFIG ---------------- */

  function relativeDate(iso) {
    const diff = Date.now() - new Date(iso).getTime();
    const days = Math.floor(diff / 86400000);
    if (days <= 0) {
      const h = Math.floor(diff / 3600000);
      return h > 0 ? `il y a ${h}h` : 'à l\'instant';
    }
    const months = Math.floor(days / 30.44);
    const rest = days - Math.round(months * 30.44);
    return months > 0 ? `il y a ${months}m ${rest}j` : `il y a ${days}j`;
  }

  function renderTopBanner(meta, data, estimation) {
    const sys = data.system || {};
    const brand = V.brandOf(sys.manufacturer, sys.model);
    const support = V.systemSupport(sys.manufacturer, sys.serial) || V.searchLink(sys.model);
    const art = Art.render(data, brand?.color || '#2456e0');
    const date = new Date(meta.date);
    const cpu = data.cpu || {};
    const mem = data.memory || {};

    $('#results-top').innerHTML = `
      <div class="machine-card reveal from-left">
        <div class="machine-art">${art.svg}</div>
        <div class="machine-info">
          <div class="machine-kind">${icon('laptop')} ${esc(art.label)}</div>
          <div class="machine-name">${esc(sys.model || 'Ordinateur')}</div>
          <div class="machine-sub">${esc(cpu.brand || '')}<br>${esc(mem.total || '')} de RAM · ${esc(estimation ? euros(estimation.totalNow) + ' de valeur estimée' : '')}</div>
          <div class="machine-brandrow">
            ${brandLogo(brand, true)}
            ${brandBadge(brand)}
            ${copyBtn(sys.model, 'Copier le modèle')}
          </div>
          <p class="machine-note">Illustration générée d'après le matériel détecté
            (${esc(art.label.toLowerCase())}). La photo produit réelle sera disponible
            avec le service en ligne diagPC.</p>
        </div>
      </div>

      <div class="config-card reveal from-right">
        <div class="config-title">Config</div>
        <div class="config-rows">
          <div class="config-row"><span class="ck">Type de diagnostic</span><span class="cv">${esc(meta.type)}</span></div>
          <div class="config-row"><span class="ck">Diagnostics effectués</span><span class="cv" id="cfg-count">—</span></div>
          <div class="config-row"><span class="ck">Version app</span><span class="cv">${esc(meta.appVersion)}</span></div>
          <div class="config-row"><span class="ck">Effectué</span><span class="cv">${esc(relativeDate(meta.date))} (${date.toLocaleDateString('fr-FR')})</span></div>
          <div class="config-row"><span class="ck">Durée du diagnostic</span><span class="cv">${meta.durationSec}s</span></div>
          <div class="config-row"><span class="ck">ID du diagnostic</span><span class="cv">${esc(meta.id)}</span></div>
        </div>
        <div class="config-actions">
          <button class="config-action" id="cfg-open">${icon('external')}Ouvrir le rapport en ligne</button>
          <button class="config-action" id="cfg-history">${icon('clock')}Historique de mes diagnostics</button>
          <button class="config-action" id="cfg-copylink">${icon('link')}Copier le lien du rapport</button>
          <button class="config-action" id="cfg-qr">${icon('qr')}QR code du lien</button>
          <button class="config-action" id="cfg-export">${icon('download')}Exporter le rapport HTML (local)</button>
          ${support ? `<button class="config-action" data-url="${esc(support.url)}">${icon('external')}Accéder au site du constructeur</button>` : ''}
        </div>
      </div>`;

    window.userdiag.getHistory().then(h => {
      const el = $('#cfg-count');
      if (el) el.textContent = h.length;
    });

    $('#cfg-open').addEventListener('click', () => openReportOnline());
    $('#cfg-history').addEventListener('click', () => showPage('home'));
    $('#cfg-copylink').addEventListener('click', () => shareAction('link'));
    $('#cfg-qr').addEventListener('click', () => shareAction('qr'));
    $('#cfg-export').addEventListener('click', () => $('#btn-export').click());
    bindVendorLinks($('#results-top'));
    bindCopyButtons($('#results-top'));
  }

  /* ---------------- Rapport en ligne ---------------- */

  /*
   * Le rapport expurgé est publié automatiquement à la fin du scan. Ces actions
   * ne font qu'exploiter le lien déjà obtenu ; en cas d'échec réseau au scan,
   * elles relancent la publication à la demande.
   */

  function openShareModal(html) {
    $('#qr-body').innerHTML = html;
    $('#qr-backdrop').classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeQr() {
    $('#qr-backdrop').classList.remove('open');
    document.body.style.overflow = '';
  }
  $('#qr-close').addEventListener('click', closeQr);
  $('#qr-backdrop').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeQr();
  });

  /* Renvoie le lien public, en relançant la publication si elle avait échoué */
  async function ensurePublished() {
    if (publishedShare) return publishedShare;
    if (!lastScan) return null;
    toast('Publication du rapport en ligne…');
    const res = await window.userdiag.publishReport({ meta: lastScan.meta, data: lastScan.data });
    if (!res.ok) {
      toast('Publication impossible : ' + (res.message || 'service injoignable.'), false, 6000);
      return null;
    }
    publishedShare = res;
    loadHome();  // l'historique récupère le lien fraîchement obtenu
    return res;
  }

  async function openReportOnline() {
    const share = await ensurePublished();
    if (share) window.userdiag.openExternal(share.url);
  }

  async function shareAction(mode) {
    const share = await ensurePublished();
    if (share) showShareResult(share, mode);
  }

  async function showShareResult(share, mode) {
    const qr = await window.userdiag.getQrCode({ url: share.url });
    openShareModal(`
      ${mode === 'qr' && qr.ok ? `<img class="qr-img" src="${qr.dataUrl}" alt="QR code du rapport">` : ''}
      <div class="qr-url">${esc(share.url)}</div>
      <div class="qr-actions">
        <button class="btn primary" id="qr-copy">${icon('copy')}Copier le lien</button>
        <button class="btn ghost" id="qr-open">${icon('external')}Ouvrir</button>
        ${mode !== 'qr' && qr.ok ? `<button class="btn ghost" id="qr-show">${icon('qr')}Afficher le QR code</button>` : ''}
      </div>
      <div class="qr-note">Version allégée : numéros de série, nom d'utilisateur et logiciels
        installés en ont été retirés. Expire dans ${share.expiresInDays || 90} jours.</div>`);

    $('#qr-copy').addEventListener('click', async () => {
      await window.userdiag.copyShareLink(share.url);
      toast('Lien copié dans le presse-papiers.');
    });
    $('#qr-open').addEventListener('click', () => window.userdiag.openExternal(share.url));
    const showBtn = $('#qr-show');
    if (showBtn) showBtn.addEventListener('click', () => showShareResult(share, 'qr'));
  }

  /* QR code d'un lien d'historique (déjà publié) */
  async function showQrForUrl(url) {
    showShareResult({ url, expiresInDays: 90 }, 'qr');
  }

  /* ---------------- Modale fiche composant ---------------- */

  const modalStore = {}; // key → { cat, title, icon, link, body }

  function openModal(key) {
    const m = modalStore[key];
    if (!m) return;
    $('#modal-icon').innerHTML = m.brand ? L.logoFor(m.brand) : icon(m.icon);
    $('#modal-title').innerHTML =
      `<small>${esc(m.cat)}</small>${esc(m.title)}${copyBtn(m.title, 'Copier le modèle')}`;
    $('#modal-actions').innerHTML = m.link ? vendorChip(m.link) : '';
    $('#modal-body').innerHTML = m.body;
    bindVendorLinks($('#modal-actions'));
    bindVendorLinks($('#modal-body'));
    bindCopyButtons($('#modal-title'));
    bindCopyButtons($('#modal-body'));
    if (m.onOpen) m.onOpen();
    $('#modal-backdrop').classList.add('open');
    $('#modal-body').scrollTop = 0;
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    $('#modal-backdrop').classList.remove('open');
    document.body.style.overflow = '';
  }

  $('#modal-close').addEventListener('click', closeModal);
  $('#modal-backdrop').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeModal(); closeQr(); }
  });

  /* ---------------- Rendu des résultats (tuiles) ---------------- */

  function tileHtml(t) {
    return `
    <div class="tile reveal" data-modal="${t.key}" role="button" tabindex="0">
      <div class="tile-top">
        ${brandLogo(t.brand)}
        <span class="tile-cat">${esc(t.cat)}</span>
        <span class="tile-spacer"></span>
        ${copyBtn(t.name, 'Copier le modèle')}
      </div>
      <div class="tile-name">${esc(t.name)}</div>
      <div class="tile-specs">
        ${t.specs.map(([k, v, cls]) =>
          `<div class="tile-spec"><span class="k">${esc(k)}</span><span class="v ${cls || ''}">${esc(v)}</span></div>`).join('')}
      </div>
      ${t.meterPct != null ? `<div class="tile-meter"><div style="width:${t.meterPct}%"></div></div>` : ''}
      <div class="tile-footer">
        ${t.brand ? brandBadge(t.brand) : ''}
        ${t.price != null ? `<span class="tile-price">≈ ${euros(t.price)}</span>` : ''}
        <span class="tile-cta">Détails ${icon('chevron')}</span>
      </div>
    </div>`;
  }

  function renderResults({ meta, data }) {
    const d = data;
    const date = new Date(meta.date);
    $('#results-meta').textContent =
      `${meta.type} · ${date.toLocaleDateString('fr-FR')} ${date.toLocaleTimeString('fr-FR')} · ${meta.durationSec}s · ID ${meta.id} · v${meta.appVersion}`;

    const sys = d.system || {};
    const bat = sys.battery;
    const bios = d.bios || {};
    const win = d.windows || {};
    const ev = win.events || {};
    const cpu = d.cpu || {};
    const gfx = d.graphics || { gpus: [] };
    const mem = d.memory || { slots: [] };
    const sto = d.storage || { disks: [], volumes: [] };
    const dis = d.displays || { screens: [] };

    /* Estimation */
    let estimation = null;
    try { estimation = P.estimate(d); } catch { /* non bloquant */ }
    const findPrice = (pred) => estimation?.items.find(pred)?.priceNow ?? null;

    $('#price-banner').innerHTML = estimation ? `
      <div class="price-banner reveal" id="price-banner-card" role="button" tabindex="0"
           title="Voir le détail de l'estimation">
        <div class="pb-info">
          <span class="pb-mode">${icon('euro')} ${esc(estimation.modeLabel)}</span>
          <div class="pb-title">Estimation de la valeur de votre configuration</div>
          <span class="pb-cta">Voir le détail par composant ${icon('chevron')}</span>
        </div>
        <div class="pb-prices">
          <div class="pb-price"><span>Valeur à neuf</span><b>${euros(estimation.totalNew)}</b></div>
          <div class="pb-price now"><span>Valeur actuelle</span><b>${euros(estimation.totalNow)}</b></div>
        </div>
      </div>` : '';

    const tiles = [];
    Object.keys(modalStore).forEach(k => delete modalStore[k]);

    function addTile(t, modalBody, onOpen) {
      tiles.push(t);
      modalStore[t.key] = {
        cat: t.cat, title: t.name, icon: t.icon, link: t.link,
        brand: t.brand, body: modalBody, onOpen
      };
    }

    /* --- Système --- */
    const sysBrand = V.brandOf(sys.manufacturer, sys.model);
    const sysLink = V.systemSupport(sys.manufacturer, sys.serial) || V.searchLink(sys.model);
    addTile({
      key: 'system', icon: 'laptop', cat: sys.type || 'Système',
      name: sys.model || 'PC', brand: sysBrand, link: sysLink,
      specs: [
        ['Fabricant', (sys.manufacturer || '').replace(/ Inc\.?| Corporation/i, '')],
        ['N° de série', sys.serial],
        bat ? ['Santé batterie', bat.health, parseInt(bat.health) >= 80 ? 'ok' : ''] : ['Carte mère', sys.motherboard],
        bat ? ['Alimentation', bat.acConnected] : ['Châssis', sys.chassis]
      ],
      price: estimation?.mode === 'prebuilt' ? estimation.items[0]?.priceNow : null
    },
      grid([
        kv('Fabricant', sys.manufacturer),
        kv('Modèle', sys.model),
        kv('Numéro de série', sys.serial),
        kv('Carte mère', sys.motherboard),
        kv('Version carte mère', sys.motherboardVersion),
        kv('Série carte mère', sys.motherboardSerial),
        kv('SKU', sys.sku),
        kv('UUID', sys.uuid),
        kv('Châssis', `${sys.chassis} (${sys.chassisManufacturer})`),
        kv('Machine virtuelle', sys.virtual)
      ].join('')) +
      (bat ? subcard('Batterie — relevés complets', grid([
        kv('Alimentation', bat.acConnected),
        kv('Niveau actuel', bat.percent),
        kv('Capacité actuelle/nominale', bat.capacity),
        kv('Capacité brute', bat.capacityRaw),
        kv('Santé batterie', bat.health, parseInt(bat.health) >= 80 ? 'ok' : ''),
        kv('Cycles de charge', bat.cycleCount),
        kv('Tension', bat.voltage),
        kv('Autonomie estimée', bat.estimatedRuntime),
        kv('Fabricant', bat.manufacturer),
        kv('Modèle', bat.model),
        kv('État', bat.status)
      ].join(''))) : ''));

    /* --- BIOS (avec verdict sur la mise à jour du firmware) --- */
    const biosLevel = bios.updateLevel || 'ok';
    const biosDriverUrl = V.systemSupport(sys.manufacturer, sys.serial)?.url
      || V.vendorFor(bios.vendor)?.url;
    addTile({
      key: 'bios', icon: 'chip', cat: 'BIOS & sécurité',
      name: `BIOS ${bios.version || ''}`.trim(), brand: V.brandOf(bios.vendor), link: V.vendorFor(bios.vendor),
      specs: [
        ['Version', bios.version],
        ['Ancienneté', bios.ageLabel || bios.releaseDate, biosLevel === 'ok' ? 'ok' : biosLevel === 'bad' ? 'bad' : ''],
        ['TPM', bios.tpm, /présent/i.test(bios.tpm) ? 'ok' : ''],
        ['Secure Boot', bios.secureBoot, bios.secureBoot === 'Actif' ? 'ok' : 'bad']
      ]
    },
      `<div class="advice ${biosLevel === 'ok' ? '' : biosLevel}">
        ${icon(biosLevel === 'ok' ? 'check' : 'alert')}
        <span><b>${biosLevel === 'ok' ? 'Firmware à jour' : biosLevel === 'warn' ? 'Mise à jour à vérifier' : 'Mise à jour recommandée'}</b>
        ${esc(bios.updateAdvice || '')}</span>
      </div>` +
      (biosDriverUrl ? `<div style="margin-top:12px">${vendorChip({ name: 'Télécharger les pilotes et le BIOS', url: biosDriverUrl }, 'Page de téléchargement du constructeur')}</div>` : '') +
      (bios.securityNotes?.length ? bios.securityNotes.map(n =>
        `<div class="advice warn">${icon('shield')}<span>${esc(n)}</span></div>`).join('') : '') +
      grid([
        kv('Éditeur', bios.vendor),
        kv('Version', bios.version),
        kv('Date de publication', bios.releaseDate),
        kv('Ancienneté', bios.ageLabel),
        kv('Révision', bios.revision),
        kv('Mode de démarrage', bios.bootMode),
        kv('TPM', bios.tpm, /présent/i.test(bios.tpm) ? 'ok' : ''),
        kv('Détail TPM', bios.tpmDetail),
        kv('Secure Boot', bios.secureBoot, bios.secureBoot === 'Actif' ? 'ok' : '')
      ].join('')) +
      `<p style="font-size:12px;color:var(--text2);margin-top:14px;line-height:1.6">
        diagPC ne peut pas interroger le catalogue du constructeur hors ligne : ce verdict repose
        sur la date de publication du firmware installé. Le bouton ci-dessus ouvre la page officielle
        de votre machine pour vérifier la dernière version disponible.</p>`);

    /* --- Windows --- */
    addTile({
      key: 'windows', icon: 'windows', cat: 'Système d\'exploitation',
      name: (win.edition || 'Windows').replace(/^Microsoft /, ''),
      brand: { name: 'Microsoft', color: V.BRAND_COLORS['Microsoft'], url: 'https://support.microsoft.com/fr-fr/windows' },
      link: { name: 'Microsoft', url: 'https://support.microsoft.com/fr-fr/windows' },
      specs: [
        ['Version', `${win.displayVersion} (${win.build})`],
        ['Antivirus', win.antivirus],
        ['Événements 30 j', `${ev.bsod} BSOD · ${ev.errors} erreurs`, (ev.bsod > 0 || ev.whea > 0) ? 'bad' : 'ok'],
        ['Uptime', win.uptime]
      ]
    },
      grid([
        kv('Édition', win.edition),
        kv('Version', `${win.displayVersion} (${win.build})`),
        kv('Architecture', win.arch),
        kv('Installé le', win.installDate),
        kv('Dernier démarrage', win.lastBoot),
        kv('Uptime', win.uptime),
        kv('Démarrage rapide', win.fastStartup),
        kv('Antivirus', win.antivirus),
        kv('Pare-feu', win.firewall),
        kv('Isolation virtuelle (VBS)', win.vbs, win.vbs === 'Actif' ? 'ok' : ''),
        kv('Intégrité mémoire (HVCI)', win.hvci),
        kv('Protection temps réel Defender', win.defenderRealtime),
        kv('Utilisateur enregistré', win.registeredUser),
        kv('Événements (30 j)', `BSOD: ${ev.bsod} | WHEA: ${ev.whea} | Critiques: ${ev.critical} | Erreurs: ${ev.errors}`,
          (ev.bsod > 0 || ev.whea > 0) ? 'bad' : 'ok')
      ].join('')) +
      (win.startup?.length ? subcard(`Programmes au démarrage (${win.startup.length})`,
        grid(win.startup.map(s => kv(s.name, s.location)).join(''), true)) : '') +
      (win.programs?.length ? subcard('Logiciels installés récemment — modifications Windows',
        grid(win.programs.map(p => kv(`${p.name} ${p.version !== 'N/A' ? p.version : ''}`,
          `${p.publisher !== 'N/A' ? p.publisher + ' · ' : ''}${p.installedOn}`)).join(''), true)) : '') +
      (win.hotfixes?.length ? subcard(`Mises à jour Windows installées (${win.hotfixes.length})`,
        grid(win.hotfixes.map(h => kv(`${h.id} (${h.installedOn})`, h.description)).join(''))) : '') +
      (ev.last?.length ? subcard(`Derniers événements système (${ev.last.length})`,
        grid(ev.last.map(e => kv(`${e.time} — ${e.provider}`, e.message)).join(''), true)) : ''));

    /* --- CPU --- */
    const cpuName = (cpu.brand || 'Processeur').replace(/\(R\)|\(TM\)/g, '').replace(/^\d+(st|nd|rd|th) Gen /i, '');
    addTile({
      key: 'cpu', icon: 'cpu', cat: 'Processeur',
      name: cpuName, brand: V.brandOf(cpu.brand), link: V.cpuLink(cpu.brand),
      specs: [
        ['Cœurs / threads', cpu.cores],
        ['Fréquence', cpu.baseSpeed],
        ['Charge actuelle', cpu.load],
        ['Température', cpu.temperature]
      ],
      meterPct: parseInt(cpu.load) || null,
      price: findPrice(i => /processeur/i.test(i.detail))
    },
      grid([
        kv('Nom', cpu.brand),
        kv('Cœurs / threads', cpu.cores),
        kv('Fréquence de base', cpu.baseSpeed),
        kv('Fréquence actuelle', cpu.currentSpeed),
        kv('Fréquence max', cpu.maxSpeed),
        kv('Charge globale', cpu.load),
        kv('Température', cpu.temperature),
        kv('Plan d\'alimentation', cpu.powerPlan),
        kv('Virtualisation', cpu.virtualization),
        kv('Cœurs performance / efficience', `${cpu.performanceCores} / ${cpu.efficiencyCores}`),
        kv('Cache L2 / L3', `${cpu.cacheL2} / ${cpu.cacheL3}`),
        kv('Socket', cpu.socket),
        kv('Famille / stepping', `${cpu.family} / ${cpu.stepping}`),
        kv('ProcessorId', cpu.processorId)
      ].join('')) +
      (cpu.coreLoads?.length ? subcard('Charge par cœur logique',
        `<div style="display:flex;gap:6px">${cpu.coreLoads.map((l, i) =>
          `<div style="flex:1" title="Cœur ${i + 1} : ${l}%"><div class="meter" style="margin:0"><div class="meter-fill" style="width:${l}%"></div></div></div>`).join('')}</div>`) : ''));

    /* --- GPU (une tuile par carte) --- */
    gfx.gpus.forEach((g, i) => {
      addTile({
        key: 'gpu' + i, icon: 'gpu', cat: gfx.gpus.length > 1 ? `Carte graphique ${i + 1}` : 'Carte graphique',
        name: g.model, brand: V.brandOf(g.vendor, g.model), link: V.bestLink(g.vendor + ' ' + g.model, g.model),
        specs: [
          ['VRAM', g.vram],
          ['Pilote', g.driverVersion],
          ['Date pilote', g.driverDate],
          ['Statut', g.status, g.status === 'OK' ? 'ok' : '']
        ],
        price: findPrice(it => it.label === g.model)
      },
        grid([
          kv('Modèle', g.model),
          kv('Fabricant', g.vendor),
          kv('VRAM', `${g.vram} (${g.vramDynamic})`),
          kv('Version pilote', g.driverVersion),
          kv('Date pilote', g.driverDate),
          kv('Mode actuel', g.currentMode),
          kv('Fréquence', g.refreshRate),
          kv('Planification GPU matérielle', gfx.hardwareScheduling),
          kv('Bus', g.bus),
          kv('Sub-device ID', g.subDeviceId),
          kv('Identifiant PnP', g.pnpId),
          kv('Statut', g.status)
        ].join('')));
    });

    /* --- Mémoire --- */
    const usagePct = parseInt((mem.usage || '').match(/\((\d+)%\)/)?.[1] || 0);
    const slot0 = mem.slots[0] || {};
    addTile({
      key: 'memory', icon: 'ram', cat: 'Mémoire vive',
      name: `${mem.total} ${slot0.type || ''} ${slot0.clockSpeed || ''}`.trim(),
      brand: V.brandOf(slot0.manufacturer), link: V.bestLink(slot0.manufacturer, slot0.partNum),
      specs: [
        ['Configuration', mem.slots.length ? `${mem.slots.length} × ${slot0.size}` : 'N/A'],
        ['Utilisation', mem.usage],
        ['Fichier d\'échange', mem.pagefile]
      ],
      meterPct: usagePct,
      price: findPrice(i => /mémoire vive/i.test(i.detail))
    },
      grid([
        kv('Taille totale', mem.total),
        kv('Utilisation', mem.usage),
        kv('Mémoire disponible', mem.free),
        kv('Fichier d\'échange', mem.pagefile),
        kv('Détail fichier d\'échange', mem.pagefileDetail),
        kv('Swap total', mem.swapTotal)
      ].join('')) +
      mem.slots.map(s => subcard(s.slot, grid([
        kv('Fabricant', s.manufacturer),
        kv('Référence', s.partNum),
        kv('Taille / fréquence', `${s.size} - ${s.clockSpeed}`),
        kv('Type', `${s.type} ${s.formFactor}`),
        kv('Tension', s.voltage),
        kv('ECC', s.ecc),
        kv('Numéro de série', s.serialNum)
      ].join('')), vendorChip(V.bestLink(s.manufacturer, s.partNum), 'Voir ce composant'))).join('') +
      (mem.topProcesses?.length ? subcard('Processus les plus gourmands en RAM',
        grid(mem.topProcesses.map(p =>
          kv(`${p.name}${p.count > 1 ? ' ×' + p.count : ''}`, `${p.mb} Mo`)).join(''))) : ''));

    /* Le stockage a son propre panneau pleine largeur, sous les tuiles */
    sto.disks.forEach((disk, i) => {
      modalStore['disk' + i] = {
        cat: sto.disks.length > 1 ? `Stockage ${i + 1}` : 'Stockage',
        title: disk.name, icon: 'disk',
        brand: V.brandOf(disk.vendor, disk.name),
        link: V.bestLink(disk.vendor + ' ' + disk.name, disk.name),
        body: grid([
          kv('Modèle', disk.name),
          kv('Fabricant', disk.vendor),
          kv('Type', disk.type),
          kv('Capacité', disk.size),
          kv('Bus', disk.busType),
          kv('État SMART', disk.smartStatus, /ok|healthy/i.test(disk.smartStatus) ? 'ok' : ''),
          kv('Température', disk.temperature),
          kv('Temps allumé', disk.powerOnHours),
          kv('Nombre d\'allumages', disk.startStopCount),
          kv('Usure', disk.wear),
          kv('Firmware', disk.firmware),
          kv('Numéro de série', disk.serial)
        ].join('')) +
        (disk.partitions?.length ? subcard('Partitions',
          `<div class="part-strip">${disk.partitions.map(p =>
            `<div class="part-seg" style="flex:${Math.max(1, parseInt(p.size) || 1)}" title="${esc(p.label)} — ${esc(p.size)}"></div>`).join('')}</div>
          <div class="part-legend">${disk.partitions.map(p => `<span>${esc(p.label)} · ${esc(p.size)}</span>`).join('')}</div>`) : '')
      };
    });

    /* --- Écrans (une tuile par écran) --- */
    dis.screens.forEach((s, i) => {
      addTile({
        key: 'screen' + i, icon: 'monitor', cat: dis.screens.length > 1 ? `Écran ${i + 1}` : 'Écran',
        name: s.model, brand: V.monitorVendor(s.manufacturerCode, s.model),
        link: V.monitorVendor(s.manufacturerCode, s.model) || V.searchLink(s.model),
        specs: [
          ['Résolution', s.resolution],
          ['Fréquence', s.refreshRate],
          ['Connexion', s.connection],
          ['Taille', s.size]
        ],
        price: findPrice(it => it.label.includes(s.model))
      },
        grid([
          kv('Modèle', s.model),
          kv('Résolution', s.resolution),
          kv('Fréquence', s.refreshRate),
          kv('Connecté via', s.connection),
          kv('Taille', s.size),
          kv('Date de fabrication', s.year),
          kv('Code fabricant EDID', s.manufacturerCode),
          kv('Numéro de série', s.serial),
          kv('Profondeur couleur', s.depth),
          kv('Rôle', s.main)
        ].join('')));
    });

    if (estimation) {
      modalStore.pricing = {
        cat: 'Estimation de valeur', title: estimation.modeLabel, icon: 'euro', link: null,
        body: `<div class="price-list">` + estimation.items.map(i => `
          <div class="price-line">
            <div class="pl-info"><b>${esc(i.label)}</b><span>${esc(i.detail)}</span></div>
            <div class="pl-amount">${esc(euros(i.priceNow))}<em>neuf : ${esc(euros(i.priceNew))}</em></div>
          </div>`).join('') + `</div>` +
          grid([
            kv('Total à neuf', euros(estimation.totalNew)),
            kv('Total actuel estimé', euros(estimation.totalNow)),
            kv('Âge estimé de la machine', estimation.ageYears + ' an' + (estimation.ageYears > 1 ? 's' : ''))
          ].join('')) +
          `<p style="font-size:12px;color:var(--text2);margin-top:12px;line-height:1.6">${esc(estimation.note)}</p>`
      };
      const banner = $('#price-banner-card');
      banner.addEventListener('click', () => openModal('pricing'));
      banner.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openModal('pricing'); }
      });
    }

    $('#results-container').innerHTML = tiles.map(tileHtml).join('');
    renderTopBanner(meta, d, estimation);
    renderStoragePanel(sto);

    $$('.tile').forEach(tile => {
      tile.addEventListener('click', () => openModal(tile.dataset.modal));
      tile.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openModal(tile.dataset.modal); }
      });
    });
    bindVendorLinks($('#page-results'));
    bindCopyButtons($('#page-results'));
    observeReveals($('#page-results'));
  }

  /* ---------------- Panneau stockage (pleine largeur) ---------------- */

  /* Palette dédiée à la répartition de l'espace disque */
  const USAGE_COLORS = ['#2456e0', '#0c8ce9', '#00b3c7', '#6e56cf', '#e08a24', '#0e9f6e', '#c2185b', '#94a3b8'];

  const fmtSize = (mb) => mb >= 1024 ? (mb / 1024).toFixed(mb >= 10240 ? 0 : 1) + ' Go' : Math.round(mb) + ' Mo';

  function usageBars(items, totalMb, limit = 8) {
    const top = items.slice(0, limit);
    const max = Math.max(...top.map(i => i.mb), 1);
    return `<div class="bar-list">${top.map((it, i) => `
      <div class="bar-item">
        <span class="bi-name">${esc(it.name)}${it.publisher ? `<span class="bi-sub"> · ${esc(it.publisher)}</span>` : ''}</span>
        <span class="bi-val">${fmtSize(it.mb)}${totalMb ? ` · ${Math.round(it.mb / totalMb * 100)}%` : ''}</span>
        <span class="bi-track"><span class="bi-fill" style="width:${Math.round(it.mb / max * 100)}%;background:${USAGE_COLORS[i % USAGE_COLORS.length]}"></span></span>
      </div>`).join('')}</div>`;
  }

  function renderStoragePanel(sto) {
    const volumes = sto.volumes || [];
    const disks = sto.disks || [];

    const volRows = volumes.map(v => {
      const usedPct = v.usePctRaw || 0;
      return `
      <div class="vol-row">
        <div class="vol-label">
          <span class="vol-name">${esc(v.mount)}</span>
          <span class="vol-meta">${esc(v.fs)} · ${esc(v.used)} utilisés sur ${esc(v.size)}</span>
          <span class="vol-free${v.lowSpace ? ' low' : ''}">${esc(v.free)}</span>
        </div>
        <div class="vol-bar">
          <div class="vol-seg" style="flex:${usedPct};background:linear-gradient(90deg,var(--accent),var(--accent2))"
               title="Utilisé : ${esc(v.used)}"></div>
          <div class="vol-seg" style="flex:${100 - usedPct};background:var(--meter-track)"
               title="Libre : ${esc(v.free)}"></div>
        </div>
      </div>`;
    }).join('');

    const diskRows = disks.map((disk, i) => {
      const brand = V.brandOf(disk.vendor, disk.name);
      const healthy = /ok|healthy/i.test(disk.smartStatus);
      return `
      <tr data-modal="disk${i}" style="cursor:pointer">
        <td>
          <span class="dt-name">
            ${brandLogo(brand)}
            <span>${esc(disk.name)}</span>
            ${copyBtn(disk.name, 'Copier le modèle')}
          </span>
        </td>
        <td class="mono">${esc(disk.type)}</td>
        <td class="mono num">${esc(disk.size)}</td>
        <td class="mono">${esc(disk.busType)}</td>
        <td><span class="dt-badge" style="background:${healthy ? 'var(--ok)' : 'var(--warn-text)'}">${esc(disk.smartStatus)}</span></td>
        <td class="mono num">${esc(disk.temperature)}</td>
        <td class="num"><span class="tile-cta">Détails ${icon('chevron')}</span></td>
      </tr>`;
    }).join('');

    $('#storage-panel').innerHTML = `
      <section class="storage-panel reveal">
        <div class="sp-head">
          <span class="sp-icon">${icon('disk')}</span>
          <div class="sp-title"><small>Stockage</small>${disks.length} disque${disks.length > 1 ? 's' : ''} · ${volumes.length} volume${volumes.length > 1 ? 's' : ''}</div>
          <span class="sp-spacer"></span>
          <button class="btn ghost" id="btn-analyze-storage" title="Mesure ce qui occupe le disque (1 à 2 minutes)">${icon('pie')}Analyser l'espace occupé</button>
        </div>

        ${volRows}

        <div style="overflow-x:auto;margin-top:6px">
          <table class="disk-table">
            <thead><tr>
              <th>Disque</th><th>Type</th><th class="num">Capacité</th><th>Bus</th>
              <th>État</th><th class="num">Temp.</th><th></th>
            </tr></thead>
            <tbody>${diskRows}</tbody>
          </table>
        </div>

        <div id="storage-usage"></div>
      </section>`;

    $$('#storage-panel tr[data-modal]').forEach(tr => {
      tr.addEventListener('click', (e) => {
        if (e.target.closest('.copy-btn')) return;
        openModal(tr.dataset.modal);
      });
    });
    $('#btn-analyze-storage').addEventListener('click', analyzeStorageUsage);
    bindCopyButtons($('#storage-panel'));
    observeReveals($('#storage-panel'));

    if (storageReport) renderStorageUsage(storageReport);
  }

  async function analyzeStorageUsage() {
    const btn = $('#btn-analyze-storage');
    const zone = $('#storage-usage');
    btn.disabled = true;
    btn.innerHTML = `${icon('refresh', 'ic spin')}Analyse en cours…`;
    zone.innerHTML = `<div class="scan-hint">${icon('refresh', 'ic spin')}
      Parcours de l'arborescence du disque — comptez 1 à 2 minutes.
      Vous pouvez continuer à consulter le rapport pendant ce temps.</div>`;

    const res = await window.userdiag.analyzeStorage('C:');
    btn.disabled = false;
    btn.innerHTML = `${icon('refresh')}Relancer l'analyse`;

    if (!res.ok) {
      zone.innerHTML = `<div class="advice bad">${icon('alert')}<span>Analyse impossible : ${esc(res.message)}</span></div>`;
      return;
    }
    storageReport = res.data;
    renderStorageUsage(res.data);
    toast('Analyse de l\'espace disque terminée.');
  }

  function renderStorageUsage(u) {
    const total = u.usedMb || 1;
    const segments = u.folders.map((f, i) => ({ ...f, color: USAGE_COLORS[i % USAGE_COLORS.length] }));

    $('#storage-usage').innerHTML = `
      <div class="subcard" style="margin-top:20px">
        <h3>${esc(u.drive)} — répartition de l'espace utilisé (${fmtSize(u.usedMb)} sur ${fmtSize(u.totalMb)})</h3>
        <div class="vol-bar" style="height:26px">
          ${segments.map(s => `<div class="vol-seg" style="flex:${Math.max(1, s.mb)};background:${s.color}"
            title="${esc(s.name)} — ${fmtSize(s.mb)}"></div>`).join('')}
        </div>
        <div class="usage-legend">
          ${segments.map(s => `<span class="usage-key">
            <span class="usage-dot" style="background:${s.color}"></span>${esc(s.name)} <b>${fmtSize(s.mb)}</b>
          </span>`).join('')}
        </div>
      </div>

      <div class="kv-grid" style="gap:16px;margin-top:16px">
        <div class="subcard" style="margin-top:0">
          <h3>${icon('folder-x')} Dossiers personnels les plus lourds</h3>
          ${u.userFolders.length ? usageBars(u.userFolders, u.usedMb)
            : '<p style="font-size:12.5px;color:var(--text2)">Aucun dossier mesurable.</p>'}
        </div>
        <div class="subcard" style="margin-top:0">
          <h3>${icon('download')} Applications les plus volumineuses</h3>
          ${u.apps.length ? usageBars(u.apps, u.usedMb)
            : '<p style="font-size:12.5px;color:var(--text2)">Aucune application avec taille déclarée.</p>'}
        </div>
      </div>
      <p style="font-size:11.5px;color:var(--text2);margin-top:12px;line-height:1.6">
        Les tailles d'applications proviennent de leur déclaration dans le registre Windows ;
        elles peuvent différer de l'espace réellement occupé. Les fichiers protégés par le système
        ne sont pas comptabilisés.</p>`;

    // Animation des barres après insertion
    requestAnimationFrame(() => {
      $$('#storage-usage .bi-fill').forEach(el => {
        const w = el.style.width; el.style.width = '0'; requestAnimationFrame(() => { el.style.width = w; });
      });
    });
  }

  /* ---------------- Export ---------------- */

  $('#btn-export').addEventListener('click', async () => {
    if (!lastScan) return;
    const res = await window.userdiag.exportReport({
      meta: lastScan.meta,
      data: lastScan.data
    });
    if (res.ok) {
      lastReportPath = res.filePath;
      const t = toast('Rapport exporté — cliquer ici pour l\'ouvrir', true, 9000);
      t.style.cursor = 'pointer';
      t.addEventListener('click', () => window.userdiag.openReport(res.filePath));
    } else if (!res.canceled) {
      toast('Échec de l\'export', false);
    }
  });

  /* ---------------- État du service (simulation) ---------------- */

  const SERVICES = [
    { name: 'Application diagPC', desc: 'Diagnostic local sur votre machine' },
    { name: 'API de partage de rapports', desc: 'Liens publics et QR codes' },
    { name: 'Génération de rapports cloud', desc: 'Rendu HTML hébergé' },
    { name: 'Téléchargements & mises à jour', desc: 'Distribution du logiciel' }
  ];

  function seededRandom(seed) {
    let s = seed;
    return () => {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };
  }

  function renderStatus() {
    const container = $('#status-container');
    const now = new Date();
    const rows = SERVICES.map((svc, si) => {
      const rand = seededRandom(1000 + si * 77);
      let degraded = 0;
      const bars = Array.from({ length: 90 }, (_, i) => {
        const r = rand();
        const cls = r > 0.985 ? 'deg' : '';
        if (cls) degraded++;
        const day = new Date(now.getTime() - (89 - i) * 86400000);
        const label = day.toLocaleDateString('fr-FR');
        return `<div class="ub ${cls}" title="${label} — ${cls ? 'Dégradation partielle' : 'Opérationnel'}"></div>`;
      }).join('');
      const uptime = (100 - degraded * 0.011).toFixed(2);
      return `
        <div class="service-row reveal">
          <div class="sr-head">
            <span class="status-dot"></span>
            <span class="sr-name">${esc(svc.name)}</span>
            <span style="font-size:12px;color:var(--text2)">${esc(svc.desc)}</span>
            <span class="sr-state">${icon('check')} Opérationnel</span>
          </div>
          <div class="uptime-bars">${bars}</div>
          <div class="sr-legend"><span>Il y a 90 jours</span><span>Disponibilité : ${uptime} %</span><span>Aujourd'hui</span></div>
        </div>`;
    }).join('');

    container.innerHTML = `
      <div class="status-hero reveal">
        <span class="big-dot"></span>
        <div>
          <h2>Tous les systèmes sont opérationnels</h2>
          <div class="sh-sub">Dernière vérification : ${now.toLocaleTimeString('fr-FR')} — actualisation automatique</div>
        </div>
        <div class="sh-uptime"><b>99,96 %</b><span>disponibilité sur 90 jours</span></div>
      </div>
      ${rows}`;
    observeReveals(container);
  }

  /* ---------------- FAQ ---------------- */

  const FAQ = [
    ['Où va mon rapport de diagnostic ?',
      'À la fin de chaque diagnostic, diagPC publie automatiquement une version allégée du rapport en ligne et l\'ouvre dans votre navigateur. Cette version ne contient aucune donnée identifiante (voir ci-dessous). Le rapport complet et détaillé, lui, ne quitte jamais votre PC ; vous pouvez aussi l\'exporter en fichier HTML local.'],
    ['Que contient le rapport publié en ligne ?',
      'Uniquement la configuration : modèle de la machine, processeur, carte graphique, mémoire, disques, écrans, version de Windows, état du BIOS et estimation de valeur. En sont retirés tous les numéros de série, les identifiants uniques (UUID, SKU), votre nom d\'utilisateur Windows, la liste de vos logiciels et le journal des événements. Le réseau et l\'audio ne sont pas collectés. Le lien expire automatiquement au bout de 90 jours.'],
    ['L\'estimation de prix est-elle fiable ?',
      'C\'est une estimation indicative basée sur les prix moyens du marché français et une dépréciation d\'environ 16 % par an. Pour un PC de marque (Dell, HP, Lenovo…), diagPC estime la machine complète ; pour un PC assemblé, chaque composant est évalué séparément. Elle ne constitue ni une cote officielle ni une offre de reprise.'],
    ['Pourquoi certaines valeurs affichent « N/A » ?',
      'Certains relevés (compteurs SMART détaillés, températures, HVCI) nécessitent des droits administrateur ou un capteur exposé par le constructeur. Relancez diagPC en tant qu\'administrateur pour en obtenir davantage — l\'application ne plante jamais, elle affiche N/A.'],
    ['Les optimisations sont-elles sans risque ?',
      'Oui, ce sont des actions standard de Windows : purge des caches mémoire, Mode Jeu, plan d\'alimentation, fichiers temporaires, cache DNS. La corbeille est la seule action irréversible et demande une confirmation explicite.'],
    ['À quoi servent les badges de marque sur les composants ?',
      'Chaque composant est identifié par la marque de son fabricant, avec un lien direct vers sa fiche ou son support officiel : fiche produit Dell via le service tag, fiche technique Intel ARK du processeur, pilotes du GPU, page support du SSD ou de l\'écran. Quand la marque n\'est pas reconnue, diagPC propose une recherche sur le modèle exact.'],
    ['Comment partager un rapport ?',
      'C\'est déjà fait : le rapport publié à la fin du scan dispose d\'un lien public que vous pouvez copier ou transformer en QR code depuis la carte Config, ou retrouver dans l\'historique de vos diagnostics. Vous pouvez aussi exporter le rapport complet en fichier HTML local pour l\'archiver hors ligne.'],
    ['Sur quelles machines diagPC fonctionne-t-il ?',
      'Windows 10 et 11, 64 bits, portable ou fixe, du PC bureautique au PC gamer multi-GPU. Aucune installation de pilote n\'est requise.']
  ];

  function renderFaq() {
    $('#faq-list').innerHTML = FAQ.map(([q, a], i) => `
      <div class="faq-item reveal">
        <button class="faq-q" data-i="${i}">${esc(q)}${icon('chevron')}</button>
        <div class="faq-a"><div class="faq-a-inner">${esc(a)}</div></div>
      </div>`).join('');
    $$('.faq-item').forEach(item => {
      item.querySelector('.faq-q').addEventListener('click', () => {
        const answer = item.querySelector('.faq-a');
        const isOpen = item.classList.toggle('open');
        answer.style.maxHeight = isOpen ? answer.scrollHeight + 'px' : '0';
      });
    });
    observeReveals($('#faq-list'));
  }

  /* ---------------- Documentation ---------------- */

  function renderDocs() {
    $('#docs-container').innerHTML = `
      <div class="doc-card reveal">
        <h2>${icon('help')}Comment fonctionne diagPC</h2>
        <p>diagPC est une application de bureau qui lit votre matériel <b>en local</b>.
        Au lancement d'un diagnostic, le moteur interroge successivement 9 catégories :</p>
        <ul>
          <li><b>Système & batterie</b> — SMBIOS : fabricant, modèle, numéro de série, santé et capacité batterie ;</li>
          <li><b>BIOS</b> — version UEFI, TPM (via <code>tpmtool</code>), Secure Boot ;</li>
          <li><b>Windows</b> — édition, build, antivirus, pare-feu, VBS/HVCI, mises à jour, programmes au démarrage, journaux d'événements (BSOD, WHEA, erreurs) ;</li>
          <li><b>Processeur, carte graphique, mémoire, stockage</b> — identification complète, pilotes, SMART, partitions, charge en temps réel ;</li>
          <li><b>Écrans</b> — EDID : modèle exact, année de fabrication, taille, connectique.</li>
        </ul>
        <p>Chaque composant apparaît ensuite sous forme de <b>tuile</b> avec sa marque, ses relevés
        clés et son <b>estimation de valeur</b> ; un clic ouvre la fiche détaillée complète avec le
        lien vers le site officiel du fabricant.</p>
      </div>
      <div class="doc-card reveal">
        <h2>${icon('file')}Le rapport en ligne</h2>
        <p>À la fin du scan, diagPC <b>publie automatiquement</b> une version allégée du rapport
        (sans donnée identifiante) et l'ouvre dans votre navigateur : un lien public, valable
        90 jours, que vous pouvez copier, transformer en QR code ou retrouver dans l'historique.</p>
        <p>La version complète reste sur votre PC : cliquez sur une tuile pour la fiche détaillée
        (numéros de série, capteurs, partitions, événements…), ou exportez un <b>fichier HTML
        autonome</b>, lisible partout et imprimable.</p>
      </div>
      <div class="doc-card reveal">
        <h2>${icon('zap')}Les optimisations</h2>
        <ul>
          <li><b>Libérer la RAM</b> — purge des working sets des processus (API <code>EmptyWorkingSet</code>) ;</li>
          <li><b>Mode Jeu Windows</b> — bascule du registre GameBar ;</li>
          <li><b>Plans d'alimentation</b> — <code>powercfg</code> Performances élevées / Utilisation normale ;</li>
          <li><b>Nettoyage</b> — fichiers temporaires, cache DNS, corbeille (avec confirmation).</li>
        </ul>
      </div>
      <div class="doc-card reveal">
        <h2>${icon('gamepad')}Astuces</h2>
        <p>Pendant le scan, jouez au <b>Dino</b> (<span class="kbd">Espace</span> pour sauter) ou au
        <b>Snake</b> (<span class="kbd">↑ ↓ ← →</span> ou <span class="kbd">ZQSD</span>).</p>
        <p>Configuration requise : Windows 10/11 64 bits. Pour les relevés avancés (SMART détaillé,
        températures), lancez diagPC en tant qu'administrateur.</p>
      </div>`;
    observeReveals($('#docs-container'));
  }

  /* ---------------- Conditions générales ---------------- */

  function renderLegal() {
    $('#legal-container').innerHTML = `
      <div class="doc-card reveal">
        <h2>${icon('scale')}Conditions générales d'utilisation</h2>
        <h3>1. Objet</h3>
        <p>diagPC est un logiciel de diagnostic matériel et logiciel pour PC Windows. L'utilisation du
        logiciel implique l'acceptation pleine et entière des présentes conditions.</p>
        <h3>2. Licence</h3>
        <p>diagPC est fourni « en l'état », pour un usage personnel ou professionnel. La revente,
        la décompilation ou la redistribution du logiciel sans autorisation écrite sont interdites.</p>
        <h3>3. Données personnelles</h3>
        <p>Le diagnostic s'exécute intégralement en local. diagPC ne collecte aucune donnée
        personnelle, n'utilise ni compte, ni cookie, ni télémétrie, et ne transmet rien
        automatiquement. Les liens constructeurs ouvrent votre navigateur vers des sites tiers
        soumis à leurs propres politiques.</p>
        <h3>4. Partage de rapports</h3>
        <p>La publication d'un rapport résulte d'une action explicite de votre part. Seule une
        version allégée est transmise : numéros de série, identifiants matériels uniques, adresses
        réseau, nom d'utilisateur, logiciels installés et journaux d'événements en sont retirés
        avant l'envoi. Le rapport publié est conservé 90 jours puis supprimé automatiquement, n'est
        pas indexé par les moteurs de recherche, et son adresse repose sur un identifiant aléatoire
        non devinable. Toute personne disposant du lien peut le consulter : il vous appartient de ne
        le diffuser qu'aux destinataires souhaités.</p>
        <h3>5. Estimations de valeur</h3>
        <p>Les estimations de prix sont fournies à titre purement indicatif, sans garantie d'exactitude,
        et ne constituent ni une cote officielle, ni une offre d'achat ou de reprise, ni un conseil
        financier.</p>
        <h3>6. Optimisations</h3>
        <p>Les actions d'optimisation exécutent des commandes Windows standard à votre demande. Vous
        restez seul responsable de leur déclenchement, notamment du vidage de la corbeille, action
        irréversible signalée comme telle.</p>
        <h3>7. Responsabilité</h3>
        <p>L'éditeur ne saurait être tenu responsable des dommages directs ou indirects résultant de
        l'utilisation du logiciel, dans les limites autorisées par la loi.</p>
      </div>
      <div class="doc-card reveal">
        <h2>${icon('book')}Mentions légales</h2>
        <p>diagPC™ — © 2026 diagPC. Tous droits réservés.</p>
        <p>Les marques et couleurs citées (Dell, Intel, NVIDIA, AMD, Microsoft, etc.) appartiennent à
        leurs propriétaires respectifs et ne sont utilisées qu'à des fins d'identification du matériel.</p>
        <p>Contact : <code>legal@diagpc.example</code> (adresse de démonstration — service non lancé).</p>
      </div>`;
    observeReveals($('#legal-container'));
  }

  /* ---------------- Optimisations ---------------- */

  const OPTIMIZATIONS = [
    {
      key: 'freeRam', icon: 'ram', name: 'Libérer la RAM',
      desc: 'Purge les caches mémoire des processus pour récupérer de la RAM immédiatement. Idéal avant de lancer un jeu ou une grosse application.',
      btn: 'Libérer maintenant'
    },
    {
      key: 'toggleGameMode', icon: 'gamepad', name: 'Mode Jeu Windows',
      desc: 'Active ou désactive le Mode Jeu de Windows : priorité aux jeux, notifications limitées, meilleures performances en session de jeu.',
      btn: 'Basculer'
    },
    {
      key: 'powerPlanHigh', icon: 'zap', name: 'Performances maximales',
      desc: 'Bascule le plan d\'alimentation Windows sur « Performances élevées » : le CPU reste à pleine fréquence. Consomme plus de batterie.',
      btn: 'Activer'
    },
    {
      key: 'powerPlanBalanced', icon: 'gauge', name: 'Utilisation normale',
      desc: 'Revient au plan d\'alimentation équilibré recommandé par Windows : bon compromis performances / consommation.',
      btn: 'Activer'
    },
    {
      key: 'cleanTemp', icon: 'folder-x', name: 'Nettoyer les fichiers temporaires',
      desc: 'Supprime le contenu des dossiers temporaires Windows et utilisateur. Les fichiers en cours d\'utilisation sont ignorés automatiquement.',
      btn: 'Nettoyer'
    },
    {
      key: 'flushDns', icon: 'wifi', name: 'Vider le cache DNS',
      desc: 'Réinitialise la résolution de noms réseau. Utile si certains sites ne répondent plus ou après un changement de réseau.',
      btn: 'Vider'
    },
    {
      key: 'emptyRecycleBin', icon: 'trash', name: 'Vider la corbeille',
      desc: 'Supprime définitivement les fichiers présents dans la corbeille Windows. Action irréversible — une confirmation est demandée.',
      btn: 'Vider la corbeille', confirm: true
    }
  ];

  function renderOptimizations() {
    $('#opt-grid').innerHTML = OPTIMIZATIONS.map(o => `
      <div class="opt-card reveal">
        <span class="opt-icon">${icon(o.icon)}</span>
        <span class="opt-name">${esc(o.name)}</span>
        <span class="opt-desc">${esc(o.desc)}</span>
        <button class="opt-btn" data-action="${o.key}">${esc(o.btn)}</button>
      </div>`).join('');

    $$('.opt-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const opt = OPTIMIZATIONS.find(o => o.key === btn.dataset.action);
        if (opt.confirm && !confirm(`${opt.name} : cette action est irréversible. Continuer ?`)) return;
        btn.disabled = true;
        const original = btn.textContent;
        btn.textContent = 'En cours…';
        try {
          const res = await window.userdiag.runOptimization(opt.key);
          toast(res.message, res.ok);
        } catch (err) {
          toast('Erreur : ' + err.message, false);
        } finally {
          btn.disabled = false;
          btn.textContent = original;
          refreshOptStates();
        }
      });
    });
  }

  async function refreshOptStates() {
    try {
      const s = await window.userdiag.getOptimizationStates();
      $('#opt-state').innerHTML = [
        s.ramAvailableGb != null ? `<span class="opt-chip">${icon('ram')} RAM dispo : <b>${s.ramAvailableGb} Go</b> (${s.ramUsedPct}% utilisée)</span>` : '',
        `<span class="opt-chip">${icon('zap')} Plan actif : <b>${esc(s.powerPlan)}</b></span>`,
        s.gameMode != null ? `<span class="opt-chip">${icon('gamepad')} Mode Jeu : <b>${s.gameMode ? 'Activé' : 'Désactivé'}</b></span>` : '',
        s.gpuScheduling != null ? `<span class="opt-chip">${icon('gpu')} Planif. GPU matérielle : <b>${s.gpuScheduling ? 'Active' : 'Inactive'}</b></span>` : ''
      ].join('');
    } catch { /* états non bloquants */ }
  }

  /* ---------------- Init ---------------- */

  renderOptimizations();
  renderStatus();
  renderFaq();
  renderDocs();
  renderLegal();
  loadHome();
  startTerminal();
  observeReveals();
})();
