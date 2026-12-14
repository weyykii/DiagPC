(() => {
  const tests = [
    ['cpu', 'Processeur', 'Calcul SHA-256 sur un seul thread, par blocs de 4 Mio.'],
    ['gpu', 'Carte graphique', 'Débit de rendu WebGL 2 en 1 920 × 1 080 sur le GPU actif.'],
    ['ram', 'Mémoire vive', 'Copie séquentielle entre deux blocs de 128 Mio en mémoire.'],
    ['disk', 'SSD et disque', 'Écriture séquentielle de 128 Mio sur le volume temporaire Windows. Le fichier est supprimé à la fermeture.']
  ];

  async function measureGpu() {
    const canvas = document.createElement('canvas');
    canvas.width = 1920;
    canvas.height = 1080;
    const gl = canvas.getContext('webgl2', { antialias: false, failIfMajorPerformanceCaveat: true });
    if (!gl) throw new Error('WebGL 2 indisponible');
    try {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext && /swiftshader|llvmpipe|basic render/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))) {
        throw new Error('Accélération GPU indisponible');
      }
      const program = gl.createProgram();
      function attach(type, source) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, '#version 300 es\n' + source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      attach(gl.VERTEX_SHADER, `
        void main() {
          vec2 pos = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
          gl_Position = vec4(pos, 0.0, 1.0);
        }`);
      attach(gl.FRAGMENT_SHADER, `
        precision highp float;
        uniform float phase;
        out vec4 color;
        void main() {
          vec2 p = gl_FragCoord.xy / 1080.0;
          for (int i = 0; i < 24; ++i) p = sin(p.yx * 1.73 + phase) + p * 0.5;
          color = vec4(p * 0.25 + 0.5, 0.7, 1.0);
        }`);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Rendu incompatible');
      gl.useProgram(program);
      const phase = gl.getUniformLocation(program, 'phase');
      const pixel = new Uint8Array(4);
      function render(frame) {
        gl.uniform1f(phase, frame / 100);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        // Wait for this draw before counting it.
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw new Error('Rendu interrompu');
      }
      render(0);
      const start = performance.now();
      let count = 0;
      do {
        const batch = performance.now();
        do { render(++count); } while (performance.now() - batch < 35);
        await new Promise(resolve => setTimeout(resolve, 0));
      } while (performance.now() - start < 3000);
      return { value: Math.round(count * 1000 / (performance.now() - start)), unit: 'images/s · WebGL 2' };
    } finally {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  }

  const root = document.querySelector('#benchmarks');
  for (const [key, title, description] of tests) {
    const card = document.createElement('article');
    card.className = 'opt-card';
    card.innerHTML = `<h2 class="opt-name">${title}</h2><p class="opt-desc">${description}</p>
      <output></output><button class="opt-btn">Tester · ${key.toUpperCase()}</button>`;
    root.append(card);
    const output = card.querySelector('output');
    card.querySelector('button').onclick = async () => {
      if (key === 'disk' && !confirm(description + ' Continuer ?')) return;
      const controls = document.querySelectorAll('#benchmarks button, .topbar');
      controls.forEach(el => { el.inert = true; });
      output.textContent = 'Mesure en cours…';
      try {
        const result = key === 'gpu' ? await measureGpu() : await window.userdiag.benchmark(key);
        output.textContent = result.value.toLocaleString('fr-FR') + ' ' + result.unit;
      } catch {
        output.textContent = 'Mesure indisponible';
      } finally {
        controls.forEach(el => { el.inert = false; });
      }
    };
  }
})();
