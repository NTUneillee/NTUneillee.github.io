(() => {
  const nav = document.querySelector('.project-nav');
  if (!nav) return;
  // Scope experiment choices to this history entry, not future independent visits.
  const controls = [
    ...['dataset-mode','process-scene','method','results-tab','benchmark','expl-scene','scene-filter']
      .map(key => 'button[data-' + key + ']'),
    ...['iqa-seg','tr-task','tr-thumbs','tr-view-mode','tr-cmp','gal-task','gal-pair','gal-thumbs',
        'res-task','res-metric','bars-task','bars-met','nr-task','abl-seg','us-seg']
      .map(id => '#' + id + ' button')
  ];
  const active = button => button.matches('.on,.is-active,[aria-pressed="true"],[aria-selected="true"]');
  // Run after the project-specific document listeners have wired the controls.
  window.addEventListener('DOMContentLoaded', () => {
    const saved = history.state?.experiments || {};
    // Re-query after each task selection because dependent sample lists are rebuilt.
    for (const selector of controls) {
      const index = saved[selector];
      if (!Number.isInteger(index)) continue;
      const button = document.querySelectorAll(selector)[index];
      if (button && !active(button)) button.click();
    }
    document.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || !controls.some(selector => button.matches(selector))) return;
      const experiments = {};
      for (const selector of controls) {
        const index = [...document.querySelectorAll(selector)].findIndex(active);
        if (index >= 0) experiments[selector] = index;
      }
      history.replaceState({...history.state, experiments}, '');
    });
  }, {once:true});
  const entries = [...nav.querySelectorAll('.project-nav__links a[href^="#"]')]
    .map(link => ({link, section: document.getElementById(link.hash.slice(1))}))
    .filter(entry => entry.section);
  const strip = nav.querySelector('.project-nav__links');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  if (!entries.length) return;
  const lens = document.createElement('span');
  lens.className = 'project-nav__lens';
  lens.setAttribute('aria-hidden','true');
  strip.prepend(lens);
  let queued = false, previous, trip = 0, frame = 0, last;
  const left = {v:0}, width = {v:0};
  function draw(now) {
    const dt = Math.min(40,now-last)/1000;
    last = now;
    let moving = false;
    for (const axis of [left,width]) {
      const delta = axis.x-axis.to;
      const impulse = axis.v + 24*delta;
      const decay = Math.exp(-24*dt);
      axis.x = axis.to + (delta+impulse*dt)*decay;
      axis.v = (axis.v-24*impulse*dt)*decay;
      if (motion.matches || (Math.abs(axis.x-axis.to)<.1 && Math.abs(axis.v)<2)) {
        axis.x = axis.to;
        axis.v = 0;
      } else moving = true;
    }
    lens.style.transform = 'translate('+left.x+'px,-50%)';
    lens.style.width = width.x+'px';
    frame = moving ? requestAnimationFrame(draw) : 0;
  }
  function select(current) {
    const link = current.link;
    const x = link.offsetLeft-8, w = link.offsetWidth+16;
    if (current === previous && x === left.to && w === width.to) return;
    previous?.link.removeAttribute('aria-current');
    previous = current;
    link.setAttribute('aria-current','location');
    left.to = x;
    width.to = w;
    if (!frame) {
      left.x ??= x;
      width.x ??= w;
      last = performance.now();
      draw(last);
    }
    if (strip.scrollWidth > strip.clientWidth) {
      strip.scrollTo({left:x-(strip.clientWidth-w)/2,behavior:motion.matches?'instant':'smooth'});
    }
  }
  function update() {
    queued = false;
    if (trip) return;
    const edge = Math.max(nav.getBoundingClientRect().bottom + 24, window.innerHeight * 0.3);
    let current = entries[0];
    entries.forEach(entry => {
      if (entry.section.getBoundingClientRect().top <= edge) current = entry;
    });
    if (window.scrollY > 0 && Math.ceil(window.scrollY + innerHeight) >= document.documentElement.scrollHeight) current = entries[entries.length - 1];
    select(current);
  }
  function schedule() {
    if (!trip && !queued) { queued = true; requestAnimationFrame(update); }
  }
  function cancel() {
    if (!trip) return;
    cancelAnimationFrame(trip);
    trip = 0;
    schedule();
  }
  nav.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const home = link.hash === '#top';
    const item = home ? entries[0] : entries.find(e => e.link === link);
    if (!item) return;
    event.preventDefault();
    cancel();
    select(item);
    if (location.hash !== link.hash) history.pushState(history.state,'',link.hash);
    const from = scrollY;
    const destination = () => home ? 0 : Math.max(0,Math.min(document.documentElement.scrollHeight-innerHeight,
      scrollY+item.section.getBoundingClientRect().top-nav.offsetHeight-10));
    const duration = Math.min(680,240+6*Math.sqrt(Math.abs(destination()-from)));
    const start = performance.now();
    // Re-read the target as lazy figures above it acquire their final size.
    function tick(now) {
      const t = motion.matches ? 1 : Math.max(0,Math.min(1,(now-start)/duration));
      window.scrollTo({top:from+(destination()-from)*t*t*(3-2*t),behavior:'instant'});
      trip = t < 1 ? requestAnimationFrame(tick) : 0;
      if (!trip) {
        schedule();
        if (event.detail === 0) {
          const heading = home ? document.querySelector('h1') : item.section;
          if (heading) {
            heading.tabIndex = -1;
            heading.focus({preventScroll:true});
          }
        }
      }
    }
    trip = requestAnimationFrame(tick);
  });
  for (const type of ['wheel','touchstart','pointerdown','popstate'])
    window.addEventListener(type,cancel,{passive:true});
  window.addEventListener('keydown',e => {
    if (['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(e.key)) cancel();
  });
  window.addEventListener('scroll', schedule, {passive: true});
  window.addEventListener('resize', schedule);
  window.addEventListener('hashchange', schedule);
  window.addEventListener('load', schedule);
  if (document.fonts) document.fonts.ready.then(schedule);
  update();
  // A pseudo-element survives SAKI rebuilding its button children.
  const groups = document.querySelectorAll('.seg,.segmented-control,.method-tabs,.results-tabs,.pg-segmented,.pg-filter-row,.pg-expl-controls');
  for (const group of groups) {
    let last, row;
    function position() {
      const active = group.querySelector('button:is(.on,.is-active,[aria-pressed=true],[aria-selected=true])');
      if (!active || !active.offsetWidth) {
        group.classList.remove('liquid-group');
        last = null;
        return;
      }
      group.classList.add('liquid-group');
      const top = active.offsetTop;
      group.classList.toggle('travel',!!last && row === top);
      group.classList.toggle('swap',!!last && row !== top);
      const values = {lx:active.offsetLeft+'px',ly:top+'px',lw:active.offsetWidth+'px',
        lh:active.offsetHeight+'px',lr:getComputedStyle(active).borderRadius};
      for (const [key,value] of Object.entries(values)) group.style.setProperty('--'+key,value);
      last = active;
      row = top;
    }
    new MutationObserver(records => {
      if (records.some(r => r.type === 'childList' || r.target !== group)) position();
    }).observe(group,{subtree:true,childList:true,attributes:true,attributeFilter:['class','aria-selected','aria-pressed']});
    if ('ResizeObserver' in window) new ResizeObserver(position).observe(group);
    document.fonts?.ready.then(position);
    position();
  }
})();
