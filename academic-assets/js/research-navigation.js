(() => {
  const nav = document.querySelector('.project-nav');
  if (!nav) return;
  const entries = [...nav.querySelectorAll('.project-nav__links a[href^="#"]')]
    .map(link => ({link, section: document.getElementById(link.hash.slice(1))}))
    .filter(entry => entry.section);
  const strip = nav.querySelector('.project-nav__links');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let queued = false, previous;
  function update() {
    queued = false;
    const edge = Math.max(nav.getBoundingClientRect().bottom + 24, window.innerHeight * 0.3);
    let current = null;
    entries.forEach(entry => {
      if (entry.section.getBoundingClientRect().top <= edge) current = entry;
    });
    if (window.scrollY > 0 && Math.ceil(window.scrollY + innerHeight) >= document.documentElement.scrollHeight) current = entries[entries.length - 1];
    if (current === previous) return;
    previous?.link.removeAttribute('aria-current');
    previous = current;
    if (!current) return;
    current.link.setAttribute('aria-current', 'location');
    if (strip.scrollWidth <= strip.clientWidth) return;
    const tab = current.link.getBoundingClientRect(), view = strip.getBoundingClientRect();
    const shift = current === entries[entries.length - 1] ? tab.right - view.right
      : tab.left < view.left ? tab.left - view.left : Math.max(0, tab.right - view.right);
    if (Math.abs(shift) > 0.5) {
      strip.scrollBy({left: shift,
        behavior: motion.matches ? 'instant' : 'smooth'});
    }
  }
  function schedule() {
    if (!queued) { queued = true; requestAnimationFrame(update); }
  }
  window.addEventListener('scroll', schedule, {passive: true});
  window.addEventListener('resize', schedule);
  window.addEventListener('hashchange', schedule);
  window.addEventListener('load', schedule);
  if (document.fonts) document.fonts.ready.then(schedule);
  update();
})();
