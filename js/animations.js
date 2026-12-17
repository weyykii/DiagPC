// Anime.js est embarqué localement pour les diagnostics hors connexion.
(() => {
  const animate = window.anime;
  if (!animate) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const actions = 'button.cta, .btn, .opt-btn, .h-btn, .nav-btn, .switch button';

  // La délégation couvre aussi les actions ajoutées après un diagnostic.
  function action(event) {
    if (reduced.matches) return;
    const target = event.target.closest(actions);
    if (target && !target.matches(':disabled, [aria-disabled="true"]')) return target;
  }

  function animateIcon(event) {
    const button = action(event);
    if (!button || button.contains(event.relatedTarget)) return;
    const icon = button.querySelector('svg');
    if (!icon) return;
    animate.remove(icon);
    icon.style.removeProperty('transform');
    const motion = button.matches('.js-download') ? { translateY: [5, -2, 0] }
      : button.id === 'btn-rescan' ? { rotate: [0, 360] }
      : { translateX: [5, 0] };
    animate({ targets: icon, ...motion, duration: 540, easing: 'easeOutCubic',
      complete: () => icon.style.removeProperty('transform') });
  }
  document.addEventListener('pointerover', animateIcon);
  document.addEventListener('focusin', animateIcon);

  // L'onde part du point de contact ou du centre lors d'une action clavier.
  document.addEventListener('click', event => {
    const button = action(event);
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const wave = document.createElement('span');
    wave.className = 'action-wave';
    wave.setAttribute('aria-hidden', 'true');
    const size = 2 * Math.hypot(rect.width, rect.height);
    Object.assign(wave.style, {
      left: (event.detail ? event.clientX - rect.left : rect.width / 2) + 'px',
      top: (event.detail ? event.clientY - rect.top : rect.height / 2) + 'px',
      width: size + 'px', height: size + 'px'
    });
    button.append(wave);
    animate({ targets: wave, translateX: '-50%', translateY: '-50%',
      scale: [0, 1], opacity: [.26, 0], duration: 520, easing: 'easeOutQuad',
      complete: () => wave.remove() });
  }, true);
})();

// Le halo suit le pointeur sans déplacer la cible du clic.
for (const link of document.querySelectorAll('a.btn')) {
  const pointer = matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)');
  link.addEventListener('pointermove', event => {
    if (!pointer.matches) return;
    const rect = link.getBoundingClientRect();
    link.style.setProperty('--light-x', (event.clientX - rect.left) + 'px');
    link.style.setProperty('--light-y', (event.clientY - rect.top) + 'px');
  });
}
