/* API Electron simulée pour l'aperçu navigateur (dev uniquement) */
(function () {
  const SECTIONS = [
    { key: 'system', label: 'Système & batterie', icon: 'laptop' },
    { key: 'bios', label: 'BIOS & sécurité firmware', icon: 'chip' },
    { key: 'cpu', label: 'Processeur', icon: 'cpu' },
    { key: 'graphics', label: 'Cartes graphiques', icon: 'gpu' },
    { key: 'memory', label: 'Mémoire RAM', icon: 'ram' },
    { key: 'storage', label: 'Stockage', icon: 'disk' },
    { key: 'displays', label: 'Écrans', icon: 'monitor' },
    { key: 'windows', label: 'Windows & événements', icon: 'windows' }
  ];
  let canceled;
  let progressCb = null;
  window.userdiag = {
    getSections: async () => SECTIONS,
    onScanProgress: (cb) => { progressCb = cb; return () => { progressCb = null; }; },
    startScan: async () => {
      canceled = false;
      for (let i = 0; i < SECTIONS.length; i++) {
        const s = SECTIONS[i];
        progressCb && progressCb({ ...s, index: i, total: SECTIONS.length, status: 'running' });
        await new Promise(r => setTimeout(r, 300));
        if (canceled) return { canceled: true };
        progressCb && progressCb({ ...s, index: i, total: SECTIONS.length, status: 'done' });
      }
      return {
        meta: { id: 'wz0Lt3PIb7', date: new Date().toISOString(), durationSec: 26, appVersion: '1.0.0', type: 'Config' },
        data: { ...window.__MOCK_DATA__, maintenance: await window.userdiag.getOptimizationStates() }
      };
    },
    cancelScan: () => { canceled = true; },
    benchmark: async () => { throw new Error('Windows requis'); },
    publishReport: async () => ({ canceled: true }),
    deleteScan: async () => {},
    getHistory: async () => [
      { id: 'ab12cd34', date: new Date(Date.now() - 86400000 * 3).toISOString(), durationSec: 31, appVersion: '1.0.0', summary: { model: 'Latitude 3540', cpu: 'Intel Core i5-1335U', ramGb: 31.7 } }
    ],
    getOptimizationStates: async () => ({ gameMode: true, powerPlan: 'Utilisation normale', powerPlanIsHigh: false, powerPlanIsBalanced: true, ramAvailableGb: 15.4, ramUsedPct: 51, gpuScheduling: false }),
    runOptimization: async (name) => ({ ok: true, message: '(Aperçu) Action « ' + name + ' » simulée' }),
    exportReport: async () => ({ ok: false, canceled: true }),
    openReport: async () => ({ ok: true }),
    openExternal: async (url) => { window.open(url, '_blank'); return { ok: true }; },
    getVersion: async () => 'aperçu · données fictives',
    copyShareLink: async (id) => ({ ok: true, url: 'https://diagpc.app/r/' + id, simulated: true }),
    copyText: async (text) => { try { await navigator.clipboard.writeText(text); } catch {} return { ok: true }; },
    // QR de démonstration (image inerte) : la vraie génération se fait côté Electron
    getQrCode: async ({ id }) => ({
      ok: true, simulated: true, url: 'https://diagpc.app/r/' + (id || 'demo'),
      dataUrl: 'data:image/svg+xml;base64,' + btoa(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
        '<rect width="100" height="100" fill="#fff"/>' +
        '<rect x="8" y="8" width="24" height="24" fill="none" stroke="#1d1d1f" stroke-width="6"/>' +
        '<rect x="68" y="8" width="24" height="24" fill="none" stroke="#1d1d1f" stroke-width="6"/>' +
        '<rect x="8" y="68" width="24" height="24" fill="none" stroke="#1d1d1f" stroke-width="6"/>' +
        '<rect x="44" y="44" width="10" height="10" fill="#1d1d1f"/>' +
        '<rect x="60" y="56" width="10" height="10" fill="#1d1d1f"/>' +
        '<rect x="44" y="72" width="10" height="10" fill="#1d1d1f"/>' +
        '<rect x="76" y="76" width="10" height="10" fill="#1d1d1f"/>' +
        '<text x="50" y="38" text-anchor="middle" font-size="7" fill="#6e6e73">APERCU DEV</text></svg>')
    }),
    analyzeStorage: async () => ({
      ok: true,
      data: {
        drive: 'C:', totalMb: 243712, usedMb: 203776, freeMb: 39936, usePct: 84,
        folders: [
          { name: 'Users', mb: 92160 }, { name: 'Windows', mb: 46080 },
          { name: 'Program Files', mb: 28672 }, { name: 'Program Files (x86)', mb: 15360 },
          { name: 'ProgramData', mb: 11264 }, { name: 'Autres fichiers', mb: 10240 }
        ],
        userFolders: [
          { name: 'AppData', mb: 41984 }, { name: 'Downloads', mb: 24576 },
          { name: 'Documents', mb: 12288 }, { name: 'Pictures', mb: 8192 },
          { name: 'Videos', mb: 4096 }, { name: 'Desktop', mb: 1536 }
        ],
        apps: [
          { name: 'Adobe Creative Cloud', publisher: 'Adobe', mb: 14336 },
          { name: 'Visual Studio Code', publisher: 'Microsoft', mb: 1024 },
          { name: 'Microsoft 365 Apps', publisher: 'Microsoft', mb: 6144 },
          { name: 'Discord', publisher: 'Discord Inc.', mb: 768 },
          { name: 'Spotify', publisher: 'Spotify AB', mb: 512 }
        ]
      }
    })
  };
})();
