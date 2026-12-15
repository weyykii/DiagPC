// Shared by the website and the portable Electron app.
(() => {
  const projects = [
    ['Remotion Skills', 'remotion-dev/skills'],
    ['Motion Canvas', 'motion-canvas/motion-canvas'],
    ['Motion', 'motiondivision/motion'],
    ['Ola', 'franciscop/ola'],
    ['Anime.js', 'juliangarnier/anime'],
    ['Manim', 'ManimCommunity/manim'],
    ['Shifty', 'jeremyckahn/shifty'],
    ['Two.js', 'jonobr1/two.js'],
    ['Lottie Web', 'airbnb/lottie-web'],
    ['TweenJS', 'CreateJS/TweenJS'],
    ['LUME', 'lume/lume'],
    ['gifenc', 'mattdesl/gifenc'],
    ['Konva', 'konvajs/konva']
  ];

  const dialog = document.createElement('dialog');
  dialog.id = 'animation-projects';
  dialog.setAttribute('aria-labelledby', 'animation-title');
  dialog.innerHTML = `
    <form method="dialog"><button aria-label="Fermer">×</button></form>
    <h2 id="animation-title">Animations</h2>
    <p>Découvrir les projets sur GitHub</p>
    <div class="project-links"></div>`;
  const links = dialog.querySelector('.project-links');
  for (const [label, repo] of projects) {
    const url = 'https://github.com/' + repo;
    const external = window.userdiag?.openExternal;
    const item = document.createElement(external ? 'button' : 'a');
    item.textContent = label;
    item.title = url;
    if (external) {
      item.type = 'button';
      item.addEventListener('click', () => window.userdiag.openExternal(url));
    } else {
      item.href = url;
      item.target = '_blank';
      item.rel = 'noopener noreferrer';
    }
    links.append(item);
  }
  document.body.append(dialog);
  document.getElementById('animation-open').onclick = () => dialog.showModal();
})();
