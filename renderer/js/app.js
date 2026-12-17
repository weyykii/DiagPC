(function () {
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => [...document.querySelectorAll(sel)];
  const V = window.Vendors;
  const L = window.BrandLogos;
  const Art = window.MachineArt;

  let lastScan = null;        // { meta, data }
  let storageReport = null;   // résultat de l'analyse d'occupation disque
  let publishedShare = null;  // { id, url, expiresInDays } si déjà publié

  function esc(s) {
    return String(s ?? 'N/A').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  const icon = (name, cls = 'ic') => `<svg class="${cls}"><use href="#i-${name}"/></svg>`;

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

  let scanning = false;

  function showPage(name) {
    if (scanning && name !== 'scan') return;
    const page = $('#page-' + name);
    if (!page) return;
    $$('.page').forEach(p => p.classList.toggle('active', p === page));
    $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.page === name));
    window.scrollTo(0, 0);
    if (name === 'optimize') refreshOptStates();
    if (name === 'history') loadHome();
    observeReveals(page);
  }

  $$('[data-page]').forEach(button => button.onclick = () => showPage(button.dataset.page));
  $('#brand-home').onclick = () => showPage('home');

  function setMode(mode) {
    const expert = mode === 'expert';
    document.body.classList.toggle('expert', expert);
    $$('[data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === mode));
    localStorage.setItem('mode', mode);
    $('#mode-note').textContent = expert
      ? 'Vue experte · Relevés détaillés, capteurs et volumes.'
      : 'Vue simple · Les composants essentiels et les conseils.';
    if (lastScan) renderResults(lastScan);
  }
  $$('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));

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
    $('#footer-version').textContent = 'diagPC Portable · v' + version + ' · Windows x64';
    const list = $('#history-list');
    list.innerHTML = history.map(historyItemHtml).join('') || '<p>Aucun diagnostic enregistré.</p>';
    bindHistoryActions(list);
    list.querySelectorAll('[data-read]').forEach(button => button.onclick = async () => {
      try {
        const id = button.dataset.read;
        const entry = history.find(h => h.id === id);
        const record = await window.userdiag.readScan(id);
        displayScan(record, entry.url && entry.expiresAt > Date.now() ? entry : null);
      } catch { toast('Impossible de rouvrir ce diagnostic.', false); }
    });
    list.querySelectorAll('[data-delete]').forEach(button => button.onclick = async () => {
      if (!confirm('Supprimer ce diagnostic de l’historique local ?')) return;
      await window.userdiag.deleteScan(button.dataset.delete);
      await loadHome();
    });
  }

  /* Une ligne d'historique : résumé + lien public direct (si publié) */
  function historyItemHtml(h) {
    const d = new Date(h.date);
    const when = `${d.toLocaleDateString('fr-FR')} ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
    const link = h.url && (!h.expiresAt || h.expiresAt > Date.now())
      ? `<span class="h-actions">
           <button class="h-btn" data-open="${esc(h.url)}" title="${publishedShare ? "Ouvrir en ligne" : "Publier sur le fil public"}">${icon('external')}Ouvrir</button>
           <button class="h-btn" data-copy="${esc(h.url)}" title="Copier le lien">${icon('link')}Copier</button>
           <button class="h-btn" data-qr="${esc(h.url)}" title="QR code du lien">${icon('qr')}QR</button>
         </span>`
      : `<span class="h-actions"><span class="h-nolink">${h.url ? 'Lien expiré' : 'Local'}</span></span>`;
    return `
      <div class="history-item">
        <span class="h-id">${esc(h.id.slice(0, 8))}</span>
        <span class="h-date">${when} — ${h.durationSec}s</span>
        <span class="h-sum">${esc(h.summary?.model || '')} · ${esc(h.summary?.cpu || '')} · ${esc(h.summary?.ramGb || '?')} Go RAM</span>
        ${h.local ? `<button class="h-btn" data-read="${esc(h.id)}">Consulter</button>` : ''}
        ${link}
        <button class="h-btn" title="Supprimer de l’historique" data-delete="${esc(h.id)}">${icon('trash')}</button>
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

  function displayScan(result, share = null) {
    lastScan = result;
    publishedShare = share;
    storageReport = null;
    renderResults(result);
    $('#nav-results').disabled = false;
    showPage('results');
    loadHome();
    if (result.historyError) toast('Historique indisponible. Exportez votre rapport avant de quitter.', false);
  }

  function logLine(text, state = '') {
    const line = document.createElement('div');
    line.className = state;
    line.textContent = text;
    const output = $('#output');
    output.append(line);
    output.scrollTop = output.scrollHeight;
  }

  async function startScan() {
    if (scanning) return;
    scanning = true;
    showPage('scan');
    $('.topbar').inert = true;
    $('#output').replaceChildren();
    $('#progress').value = 0;
    $('#percent').textContent = '0 %';
    $('#elapsed').textContent = '0 s';
    let elapsed = 0;
    let task;
    const timer = setInterval(() => {
      $('#elapsed').textContent = ++elapsed + ' s';
      if (task && elapsed % 3 === 0) logLine('wait ' + task + ' …');
    }, 1000);
    const unsubscribe = window.userdiag.onScanProgress(event => {
      const { key, label, index, total, status } = event;
      task = key.toUpperCase();
      if (status === 'running') {
        if (key === 'bios' && $('#admin').checked) logLine('Windows · contrôle du TPM et du démarrage sécurisé');
        logLine('search ' + task + '   /   ' + label);
        logLine('read ' + key + '.properties');
      } else {
        const percent = Math.round((index + 1) / total * 100);
        $('#progress').value = percent;
        $('#percent').textContent = percent + ' %';
        logLine(status === 'done' ? 'found ' + task : 'partial ' + task + ' · données incomplètes', status);
        task = null;
      }
    });
    let result;
    try {
      result = await window.userdiag.startScan({
        admin: $('#admin').checked,
        sensors: document.body.classList.contains('expert') && $('#sensors').checked
      });
    } catch (error) {
      toast('Diagnostic interrompu — ' + error.message, false);
    } finally {
      clearInterval(timer);
      unsubscribe();
      $('.topbar').inert = false;
      scanning = false;
    }
    if (!result || result.canceled) showPage('home');
    else {
      displayScan(result);
      await openReportOnline();
    }
  }

  $('#cancel').onclick = () => window.userdiag.cancelScan();
  $('#btn-start-scan').onclick = startScan;
  $('#btn-rescan').onclick = startScan;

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

  function renderTopBanner(data) {
    const sys = data.system || {};
    const brand = V.brandOf(sys.manufacturer, sys.model);
    const support = V.systemSupport(sys.manufacturer, sys.serial) || V.searchLink(sys.model);
    const art = Art.render(data, brand?.color || '#2456e0');
    const cpu = data.cpu || {};
    const mem = data.memory || {};

    $('#results-top').innerHTML = `
      <div class="machine-card reveal from-left">
        <div class="machine-art">${art.svg}</div>
        <div class="machine-info">
          <div class="machine-kind">${icon('laptop')} ${esc(art.label)}</div>
          <div class="machine-name">${esc(sys.model || 'Ordinateur')}</div>
          <div class="machine-sub">${esc(cpu.brand || '')}<br>${esc(mem.total || '')} de RAM</div>
          <div class="machine-brandrow">
            ${brandLogo(brand, true)}
            ${copyBtn(sys.model, 'Copier le modèle')}
          </div>
        </div>
      </div>

      <div class="config-card reveal from-right">
        <div class="config-title">Rapport local</div>
        <div class="config-actions">
          <button class="config-action" id="cfg-open">${icon('external')}${publishedShare ? "Ouvrir en ligne" : "Publier sur le fil public"}</button>
          <button class="config-action" id="cfg-copylink">${icon('link')}Copier le lien du rapport</button>
          <button class="config-action" id="cfg-qr">${icon('qr')}QR code du lien</button>
          ${support ? `<button class="config-action" data-url="${esc(support.url)}">${icon('external')}Accéder au site du constructeur</button>` : ''}
        </div>
      </div>`;

    $('#cfg-open').addEventListener('click', () => openReportOnline());
    $('#cfg-copylink').addEventListener('click', () => shareAction('link'));
    $('#cfg-qr').addEventListener('click', () => shareAction('qr'));

  }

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


  async function ensurePublished() {
    if (publishedShare && publishedShare.expiresAt > Date.now()) return publishedShare;
    if (!lastScan) return null;
    const id = lastScan.meta.id;
    const res = await window.userdiag.publishReport(id).catch(error => ({ message: error.message }));
    if (lastScan?.meta.id !== id) return null;
    if (res.canceled) return null;
    if (!res.ok) {
      toast('Publication impossible : ' + (res.message || 'service injoignable.'), false, 6000);
      return null;
    }
    publishedShare = res;
    $('#cfg-open').innerHTML = icon('external') + 'Ouvrir en ligne';
    loadHome();  // l'historique récupère le lien fraîchement obtenu
    return res;
  }

  async function openReportOnline() {
    const share = await ensurePublished();
    if (share) {
      await window.userdiag.openExternal(share.url);
      await showShareResult(share, 'link');
    }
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
        installés en ont été retirés. ${share.expiresAt ? 'Expiration le ' + new Date(share.expiresAt).toLocaleDateString('fr-FR') + '.' : ''}</div>`);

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
        ${t.specs.slice(0, document.body.classList.contains('expert') ? undefined : 2).map(([k, v, cls]) =>
          `<div class="tile-spec"><span class="k">${esc(k)}</span><span class="v ${cls || ''}">${esc(v)}</span></div>`).join('')}
      </div>
      ${t.meterPct != null ? `<div class="tile-meter"><div style="width:${t.meterPct}%"></div></div>` : ''}
      <div class="tile-footer">
        <span>${esc(t.brand?.name || "")}</span>
        <span class="tile-cta">Détails ${icon('chevron')}</span>
      </div>
    </div>`;
  }

  function renderResults({ meta, data }) {
    const d = data;
    const date = new Date(meta.date);
    $('#results-meta').textContent =
      `${meta.type} · ${date.toLocaleDateString('fr-FR')} ${date.toLocaleTimeString('fr-FR')} · ${meta.durationSec} s`;

    const sys = d.system || {};
    const bat = sys.battery;
    const bios = d.bios || {};
    const win = d.windows || {};
    const ev = win.events || {};
    const eventStatus = ev.bsod > 0 || ev.whea > 0 ? 'bad'
      : ev.bsod === 0 && ev.whea === 0 ? 'ok' : '';
    const cpu = d.cpu || {};
    const gfx = d.graphics || { gpus: [] };
    const mem = d.memory || { slots: [] };
    const sto = d.storage || { disks: [], volumes: [] };
    const dis = d.displays || { screens: [] };

    const alerts = [...(meta.notes || []), ...(meta.issues || [])];
    const state = data.maintenance;
    const game = state?.gameMode == null ? 'non vérifié' : state.gameMode ? 'activé' : 'désactivé';
    $('#insights').innerHTML = (alerts.length
      ? `<div class="advice warn">${icon('alert')}<span>${alerts.map(n => esc(n)).join('<br>')}</span></div>` : '') +
      `<button class="scan-settings">Lors du diagnostic · Mode Jeu ${game} · Plan ${esc(state?.powerPlan || 'non vérifié')} <strong>Maintenance →</strong></button>`;
    $('.scan-settings').onclick = () => showPage('optimize');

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
    const biosLevel = bios.updateLevel || 'warn';
    const biosDriverUrl = V.systemSupport(sys.manufacturer, sys.serial)?.url
      || V.vendorFor(bios.vendor)?.url;
    addTile({
      key: 'bios', icon: 'chip', cat: 'BIOS & sécurité',
      name: `BIOS ${bios.version || ''}`.trim(), brand: V.brandOf(bios.vendor), link: V.vendorFor(bios.vendor),
      specs: [
        ['Version', bios.version],
        ['Ancienneté', bios.ageLabel || bios.releaseDate, biosLevel === 'ok' ? 'ok' : biosLevel === 'bad' ? 'bad' : ''],
        ['TPM', bios.tpm, /présent/i.test(bios.tpm) ? 'ok' : ''],
        ['Secure Boot', bios.secureBoot, bios.secureBoot === 'Actif' ? 'ok' : bios.secureBoot === 'Inactif' ? 'bad' : '']
      ]
    },
      `<div class="advice ${biosLevel === 'ok' ? '' : biosLevel}">
        ${icon(biosLevel === 'ok' ? 'check' : 'alert')}
        <span><b>${biosLevel === 'ok' ? 'Firmware récent' : biosLevel === 'warn' ? 'Mise à jour à vérifier' : 'Mise à jour recommandée'}</b>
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
        ['Version', `${win.displayVersion ?? 'N/A'} (${win.build ?? 'N/A'})`],
        ['Antivirus', win.antivirus],
        ['Événements 30 j', `${ev.bsod ?? 'N/A'} BSOD · ${ev.errors ?? 'N/A'} erreurs`, eventStatus],
        ['Uptime', win.uptime]
      ]
    },
      grid([
        kv('Édition', win.edition),
        kv('Version', `${win.displayVersion ?? 'N/A'} (${win.build ?? 'N/A'})`),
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
        kv('Événements (30 j)', `BSOD: ${ev.bsod ?? 'N/A'} | WHEA: ${ev.whea ?? 'N/A'} | Critiques: ${ev.critical ?? 'N/A'} | Erreurs: ${ev.errors ?? 'N/A'}`,
          eventStatus)
      ].join('')) +
      (win.audit?.files?.length ? subcard('Signatures des fichiers Windows',
        grid(win.audit.files.map(f => kv(f.name,
          f.status === 'Valid' ? 'Signature valide' : f.status === 'HashMismatch' ? 'Empreinte incorrecte' : 'Non vérifiée',
          f.status === 'Valid' ? 'ok' : f.status === 'HashMismatch' ? 'bad' : '')).join(''))) : '') +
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
        ...(sys.liquidCooling ? [['Watercooling USB', sys.liquidCooling]] : []),
        ['Charge actuelle', cpu.load],
        ['Température', cpu.temperature]
      ],
      meterPct: parseInt(cpu.load) || null,
    },
      grid([
        kv('Nom', cpu.brand),
        kv('Cœurs / threads', cpu.cores),
        kv('Fréquence de base', cpu.baseSpeed),
        kv('Fréquence actuelle', cpu.currentSpeed),
        kv('Fréquence max', cpu.maxSpeed),
        kv('Charge globale', cpu.load),
        kv('CPU Package · LibreHardwareMonitor', cpu.temperature),
        kv('Zone thermique ACPI', cpu.thermalZone),
        kv('Plan d\'alimentation', cpu.powerPlan),
        kv('Virtualisation', cpu.virtualization),
        kv('Cœurs performance / efficience', `${cpu.performanceCores ?? 'N/A'} / ${cpu.efficiencyCores ?? 'N/A'}`),
        kv('Cache L2 / L3', `${cpu.cacheL2 ?? 'N/A'} / ${cpu.cacheL3 ?? 'N/A'}`),
        kv('Socket', cpu.socket),
        sys.liquidCooling ? kv('Watercooling USB', sys.liquidCooling) : '',
        kv('Famille / stepping', `${cpu.family ?? 'N/A'} / ${cpu.stepping ?? 'N/A'}`),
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
      name: `${mem.total || 'N/A'} ${slot0.type || ''} ${slot0.clockSpeed || ''}`.trim(),
      brand: V.brandOf(slot0.manufacturer), link: V.bestLink(slot0.manufacturer, slot0.partNum),
      specs: [
        ['Configuration', mem.slots.map(slot => slot.size).join(' + ') || 'N/A'],
        ['Utilisation', mem.usage],
        ['Fichier d\'échange', mem.pagefile]
      ],
      meterPct: usagePct,
    },
      grid([
        kv('Mémoire utilisable', mem.total),
        kv('Mémoire installée', mem.installed),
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
          kv('État SMART', disk.smartStatus, /^(ok|healthy)$/i.test(disk.smartStatus) ? 'ok' : ''),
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

    const priority = { cpu: 1, ram: 2, monitor: 3 };
    function rank(tile) {
      if (tile.icon !== 'gpu') return priority[tile.icon] ?? 5;
      if (/virtual|parsec|displaylink|basic display/i.test(tile.name)) return 7;
      if (/RTX|GTX|Radeon RX|Arc [AB]/i.test(tile.name)) return -1;
      return 0;
    }
    tiles.sort((a, b) => rank(a) - rank(b));
    $('#results-container').innerHTML = tiles.map(tileHtml).join('');
    renderTopBanner(d);
    renderStoragePanel(sto);
    window.renderTower(d, openModal);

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
      const healthy = /^(ok|healthy)$/i.test(disk.smartStatus);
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
        <td class="num"><button class="tile-cta">Détails ${icon('chevron')}</button></td>
      </tr>`;
    }).join('');

    $('#storage-panel').innerHTML = `
      <section class="storage-panel reveal">
        <div class="sp-head">
          <span class="sp-icon">${icon('disk')}</span>
          <div class="sp-title">${disks.length} disque${disks.length > 1 ? 's' : ''} · ${volumes.length} volume${volumes.length > 1 ? 's' : ''}</div>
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
            <tbody>${diskRows || '<tr><td colspan="7">Aucun disque physique identifié</td></tr>'}</tbody>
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

    const id = lastScan.meta.id;
    const res = await window.userdiag.analyzeStorage().catch(error => ({ message: error.message }));
    if (lastScan?.meta.id !== id) return;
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
    const res = await window.userdiag.exportReport(lastScan.meta.id).catch(() => ({ ok: false }));
    if (res.ok) {
      const t = toast('Rapport exporté — cliquer ici pour l\'ouvrir', true, 9000);
      t.style.cursor = 'pointer';
      t.addEventListener('click', () => window.userdiag.openReport(res.filePath));
    } else if (!res.canceled) {
      toast('Échec de l\'export', false);
    }
  });

  /* ---------------- Optimisations ---------------- */

  const OPTIMIZATIONS = [
    {
      key: 'repair', icon: 'shield', name: 'Réparer Windows',
      desc: 'DISM vérifie et répare le magasin de composants avec les sources locales. Droits administrateur requis.',
      btn: 'Examiner et réparer'
    },
    {
      key: 'enableGameMode', state: 'gameMode', icon: 'gamepad', name: 'Mode Jeu Windows',
      desc: 'Active le Mode Jeu de Windows : priorité aux jeux, notifications limitées, meilleures performances en session de jeu.',
      btn: 'Activer'
    },
    {
      key: 'powerPlanHigh', state: 'powerPlanIsHigh', icon: 'zap', name: 'Performances élevées',
      desc: 'Bascule le plan d\'alimentation Windows sur « Performances élevées ». Consomme plus de batterie.',
      btn: 'Activer'
    },
    {
      key: 'powerPlanBalanced', state: 'powerPlanIsBalanced', icon: 'gauge', name: 'Utilisation normale',
      desc: 'Revient au plan d\'alimentation équilibré recommandé par Windows : bon compromis performances / consommation.',
      btn: 'Activer'
    },
    {
      key: 'cleanTemp', icon: 'folder-x', name: 'Nettoyer les fichiers temporaires',
      desc: 'Examinez puis supprimez les fichiers temporaires de votre profil datant de plus de sept jours.',
      btn: 'Examiner'
    },
    {
      key: 'flushDns', icon: 'wifi', name: 'Vider le cache DNS',
      desc: 'Réinitialise la résolution de noms réseau. Utile si certains sites ne répondent plus ou après un changement de réseau.',
      btn: 'Vider'
    },
    {
      key: 'emptyRecycleBin', icon: 'trash', name: 'Vider la corbeille',
      desc: 'Supprime définitivement les fichiers présents dans la corbeille Windows. Action irréversible — une confirmation est demandée.',
      btn: 'Vider la corbeille'
    }
  ];

  let busy = false;
  let revision = 0;
  function updateButtons(states, pending) {
    for (const opt of OPTIMIZATIONS) {
      const btn = document.querySelector(`#opt-grid [data-action="${opt.key}"]`);
      const active = states?.[opt.state];
      btn.disabled = busy || (!!opt.state && active !== false);
      btn.textContent = !opt.state || active === false ? opt.btn
        : pending ? 'Vérification…' : active ? 'Déjà activé' : 'Non vérifié';
    }
  }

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
        if (busy) return;
        busy = true;
        revision++;
        const opt = OPTIMIZATIONS.find(o => o.key === btn.dataset.action);
        $$('#opt-grid button').forEach(button => { button.disabled = true; });
        btn.textContent = 'En cours…';
        try {
          const res = await window.userdiag.runOptimization(opt.key);
          toast(res.message, res.ok);
        } catch (err) {
          toast('Erreur : ' + err.message, false);
        } finally {
          busy = false;
          refreshOptStates();
        }
      });
    });
  }

  async function refreshOptStates() {
    if (busy) return;
    const request = ++revision;
    updateButtons(null, true);
    $('#opt-state').textContent = 'Vérification des réglages Windows…';
    try {
      const s = await window.userdiag.getOptimizationStates();
      if (request !== revision) return;
      updateButtons(s, false);
      $('#opt-state').innerHTML = [
        s.ramAvailableGb != null ? `<span class="opt-chip">${icon('ram')} RAM dispo : <b>${s.ramAvailableGb} Go</b> (${s.ramUsedPct}% utilisée)</span>` : '',
        `<span class="opt-chip">${icon('zap')} Plan actif : <b>${esc(s.powerPlan)}</b></span>`,
        s.gameMode != null ? `<span class="opt-chip">${icon('gamepad')} Mode Jeu : <b>${s.gameMode ? 'Activé' : 'Désactivé'}</b></span>` : '',
        s.gpuScheduling != null ? `<span class="opt-chip">${icon('gpu')} Planif. GPU matérielle : <b>${s.gpuScheduling ? 'Active' : 'Inactive'}</b></span>` : ''
      ].join('');
    } catch {
      if (request !== revision) return;
      updateButtons(null, false);
      $('#opt-state').textContent = 'État indisponible. Rouvrez Maintenance pour réessayer.';
    }
  }

  /* ---------------- Init ---------------- */

  renderOptimizations();
  setMode(localStorage.getItem('mode') || 'simple');
  loadHome();
})();
