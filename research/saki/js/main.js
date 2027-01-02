/* SAKI supplementary demo. Plain script (no modules) so the page also works from file://. */
(function () {
  'use strict';
  const D = window.SAKI;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const h = (tag, attrs = {}, html) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else e.setAttribute(k, v);
    }
    if (html !== undefined) e.innerHTML = html;
    return e;
  };
  const DS = { fivek: 'FiveK', hdrplus: 'HDR+', ppr10k: 'PPR10K' };
  const TASK = { isp: 'ISP rendering', retouching: 'Photo retouching' };
  const TASK_RT = { retouching: TASK.retouching, isp: TASK.isp };  // 03 / 04: the default task (retouching) is the first button
  const M = Object.fromEntries(D.methods.map(m => [m.key, m]));
  const LEARNED = new Set(['csrnet', 'harmonizer', 'qin2022', 'pqdynamicisp', 'unpaired_gan', 'whitebox_rl', 'kosugi', 'ours_pred']);
  const COMPACT = { isp: ['input', 'whitebox_rl', 'csrnet', 'ours_gd', 'ours_pred', 'gt'],
                    retouching: ['input', 'qin2022', 'csrnet', 'ours_gd', 'ours_pred', 'gt'] };
  const METRICS = [
    { k: 'psnr_raw_db', n: 'PSNR', up: true, d: 2 },
    { k: 'ssim', n: 'SSIM', up: true, d: 3 }, { k: 'delta_e2000', n: 'ΔE₀₀', up: false, d: 2 }, { k: 'lpips', n: 'LPIPS', up: false, d: 3 },
  ];
  const fmt = (v, d) => (v === null || v === undefined) ? '—' : Number(v).toFixed(d);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const thumb = (src, [width, height], i) => `<button type="button" data-i="${i}" aria-label="Sample ${i + 1}"><img src="${src}" alt="" width="${width}" height="${height}" loading="lazy"></button>`;

  /* ================================================================ chrome */
  const prog = $('#progress');
  const onScroll = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    prog.style.width = (100 * window.scrollY / Math.max(1, max)) + '%';
  };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  const revealObs = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('in'); revealObs.unobserve(e.target); e.target.dispatchEvent(new Event('revealed')); }
  }), { threshold: 0.12 });
  const watchReveal = () => $$('.reveal:not(.in)').forEach(el => revealObs.observe(el));
  watchReveal();

  $$('[data-count]').forEach(b => {
    const to = +b.dataset.count, dec = +(b.dataset.dec || 0), pre = b.dataset.prefix || '', suf = b.dataset.suffix || '';
    const t0 = performance.now() + 400, dur = 1400;
    const step = now => {
      const p = clamp((now - t0) / dur, 0, 1), e = 1 - Math.pow(1 - p, 3);
      b.textContent = pre + (to * e).toFixed(dec) + suf;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

  $$('.pillar').forEach(p => p.addEventListener('pointermove', e => {
    const r = p.getBoundingClientRect();
    p.style.setProperty('--mx', (e.clientX - r.left) + 'px'); p.style.setProperty('--my', (e.clientY - r.top) + 'px');
  }));

  $$('.zoomable img').forEach(img => {
    img.tabIndex=0;img.setAttribute('role','button');
    img.onclick=()=>window.openResearchFigure(img.src,img.alt);
    img.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();img.click()}};
  });

  // one record per (task, test, sid) for things that do not depend on the train set
  const uniq = [];
  { const seen = new Set();
    D.samples.forEach(s => { const k = s.task + '/' + s.test + '/' + s.sid; if (!seen.has(k)) { seen.add(k); uniq.push(s); } }); }

  /* Start both desktop clips from the same viewport event. */
  const teaserMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const teaserDesktop = matchMedia('(min-width: 901px)');
  $$('.saki-teaser').forEach(group => {
    const clips = $$('video', group);
    const active = () => teaserDesktop.matches === group.classList.contains('saki-teaser-pair');
    const manuallyPaused = new Set();
    let inView = false;
    const sync = () => {
      clips.forEach(video => {
        if (!active() || !inView || document.hidden) return video.pause();
        if (!video.hasAttribute('src')) video.src = video.dataset.src;
        if (!teaserMotion.matches && !manuallyPaused.has(video)) video.play().catch(() => {});
      });
    };
    const updatePosters = () => {
      if (active()) clips.forEach(video => { video.poster = video.dataset.poster; });
      sync();
    };
    clips.forEach(video => {
      video.addEventListener('play', () => manuallyPaused.delete(video));
      video.addEventListener('pause', () => {
        if (active() && inView && !document.hidden && !teaserMotion.matches) manuallyPaused.add(video);
      });
    });
    new IntersectionObserver(entries => {
      inView = entries[entries.length - 1].isIntersecting;
      sync();
    }).observe(group);
    updatePosters();
    teaserDesktop.addEventListener('change', updatePosters);
    document.addEventListener('visibilitychange', sync);
    teaserMotion.addEventListener('change', () => {
      if (teaserMotion.matches) clips.forEach(video => video.pause());
      else sync();
    });
  });

  /* ================================================================ hero wall */
  (function heroWall() {
    const wall = $('#wall'), ncol = innerWidth < 900 ? 4 : 6, per = 9;
    // interleave the test sets so neighbouring tiles come from different tasks / datasets
    const groups = {};
    D.hero.forEach(x => (groups[x.task + '/' + x.test] = groups[x.task + '/' + x.test] || []).push(x));
    const G0 = Object.values(groups), pool = [];
    for (let i = 0; pool.length < D.hero.length; i++) G0.forEach(g => { if (g[i]) pool.push(g[i]); });
    // Load both faces before a moving tile enters the visible part of the wall.
    const nearby = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        if (!isIntersecting) continue;
        nearby.unobserve(target);
        target.querySelectorAll('img').forEach(img => { img.src = img.dataset.src; });
      }
    }, {root:$('#hero-wall'), rootMargin:'80px'});
    const tile = (x, c, r) => {
      const [w, hh] = x.size, t = h('div', { class: 'tile' + (x.gal ? ' go' : ''), style: `--ar:${w} / ${hh}` });
      t.innerHTML = `<div class="f"><img data-src="${x.thumb[0]}" alt=""><span class="t">before SAKI</span></div>` +
                    `<div class="b"><img data-src="${x.thumb[1]}" alt=""><span class="t">after SAKI</span></div>`;
      nearby.observe(t);
      t._c = c; t._r = r;
      if (x.gal) t.addEventListener('click', () => galOpen(uniq.find(s => s.task === x.task && s.test === x.test && s.sid === x.sid)));
      return t;
    };
    for (let c = 0; c < ncol; c++) {
      const col = h('div', { class: 'wcol' + (c % 2 ? ' down' : ''), style: `animation-duration:${95 + 17 * c}s` });
      const picks = [...Array(per).keys()].map(k => pool[(c * 7 + k * 5) % pool.length]);
      [...picks, ...picks].forEach((s, r) => col.appendChild(tile(s, c, r % per)));
      wall.appendChild(col);
    }
    let on = false;
    const wave = () => {
      on = !on;
      $$('.tile', wall).forEach(t => { t.style.transitionDelay = (t._c * 0.22 + t._r * 0.05) + 's'; t.classList.toggle('on', on); });
    };
    setTimeout(wave, 1200);
    setInterval(wave, 5200);
  })();

  /* ================================================================ IQA failure */
  (function iqa() {
    const P = [
      { k: 'fg_iaa', n: 'FGAesQ', e: 5.556, b: 6.321, up: true },
      { k: 'laion', n: 'LAION', e: 7.157, b: 8.013, up: true },
      { k: 'niqe', n: 'NIQE', e: 2.842, b: 2.495, up: false },
      { k: 'clipiqa', n: 'CLIP-IQA', e: 0.766, b: 0.922, up: true },
    ];
    const seg = $('#iqa-seg');
    seg.innerHTML = P.map((p, i) => `<button type="button" data-i="${i}">${p.n}</button>`).join('');
    const render = i => {
      const p = P[i];
      $$('button', seg).forEach(b => {
        const active = +b.dataset.i === i;
        b.classList.toggle('on', active);
        b.setAttribute('aria-pressed', String(active));
      });
      $('#iqa-pair').innerHTML =
        `<figure><img loading="lazy" src="assets/fig/iqa/${p.k}_plausible.webp" alt="expert retouch" style="height:280px;object-fit:contain;background:var(--bg2)"><figcaption>Expert retouch</figcaption></figure>` +
        `<figure><img loading="lazy" src="assets/fig/iqa/${p.k}_broken.webp" alt="broken render" style="height:280px;object-fit:contain;background:var(--bg2)"><figcaption>Infinite-ISP render</figcaption></figure>`;
      const lo = Math.min(p.e, p.b), hi = Math.max(p.e, p.b), base = lo - (hi - lo) * 1.6;
      const row = (lab, v, win, col) => `<div class="iqa-row"><span>${lab}</span><div class="track"><span style="width:0;background:${col}" data-w="${100 * (v - base) / (hi - base)}"></span></div><span class="v">${v.toFixed(3)}${win ? ' ✓' : ''}</span></div>`;
      const bWins = p.up ? p.b > p.e : p.b < p.e;
      $('#iqa-scores').innerHTML = row('Expert', p.e, !bWins, '#9aa4b2') + row('Broken', p.b, bWins, 'var(--rose)');
      requestAnimationFrame(() => $$('#iqa-scores .track span').forEach(s => (s.style.width = s.dataset.w + '%')));
      $('#iqa-note').textContent = `${p.n}, ${p.up ? 'higher' : 'lower'} is better. ✓ marks the image it prefers.`;
    };
    seg.addEventListener('click', e => { const b = e.target.closest('button'); if (b) render(+b.dataset.i); });
    render(0);
  })();

  /* ================================================================ gallery (04) */
  // USER 2026-11-20: no left / right picking; pick a sample from the thumbnails, shown as
  // Input (first column, same size, centred) | top row: the three best SOTA by PSNR | bottom row: GT, SAKI per-image, SAKI predictor
  const G04 = { retouching: 'hdrp_bee7_20150829_163826_504', isp: 'a0855-_I2E6010' };   // default pair = the pair of this sample
  const S04 = { isp: ['whitebox_rl', 'csrnet', 'harmonizer'], retouching: ['qin2022', 'csrnet', 'harmonizer'] };
  const G = { task: 'retouching', pair: null, idx: 0, z: { s: 1, x: 0, y: 0 } };
  const pairsOf = task => {
    const out = [];
    D.samples.filter(s => s.task === task).forEach(s => {
      const k = s.train + '>' + s.test;
      if (!out.find(o => o.k === k)) out.push({ k, train: s.train, test: s.test });
    });
    const order = ['fivek', 'hdrplus', 'ppr10k'];
    const d = D.samples.find(s => s.sid === G04[task] && s.task === task), first = p => (d && p.train === d.train && p.test === d.test ? 0 : 1);
    return out.sort((a, b) => first(a) - first(b) || order.indexOf(a.train) * 3 + order.indexOf(a.test) - (order.indexOf(b.train) * 3 + order.indexOf(b.test)));
  };
  const galSamplesFor = p => D.samples.filter(s => s.task === G.task && s.train === p.train && s.test === p.test);
  const KIND = k => M[k].kind;
  // PSNR rank among the shown competitors (three SOTA + two SAKI modes)
  const ranksFor = s => {
    const ks = [...S04[s.task], 'ours_gd', 'ours_pred'].sort((a, b) => s.panels[b].m.psnr_raw_db - s.panels[a].m.psnr_raw_db), out = {};
    ks.slice(0, 3).forEach((k, i) => (out[k] = 'r' + (i + 1)));
    return out;
  };
  const panel4 = (s, k, rk, cls = '') => {
    const pm = s.panels[k].m, sub = LEARNED.has(k) ? `<small>trained on ${DS[s.train]}</small>` : '';
    return `<button type="button" class="g4-p ${cls}${KIND(k) === 'ours' ? ' ours' : ''}" data-full="${s.panels[k].img}">` +
      `<img src="${s.panels[k].img}" alt="" loading="lazy" draggable="false">` +
      `<span class="lab"><i class="dot k-${KIND(k)}"></i><span>${M[k].name}${sub}</span></span>` +
      (pm ? `<span class="psnr ${rk[k] || ''}">${fmt(pm.psnr_raw_db, 2)} dB</span>` : '') + '</button>';
  };

  function galInit() {
    $('#gal-task').innerHTML = Object.entries(TASK_RT).map(([k, n]) => `<button data-k="${k}" class="${k === G.task ? 'on' : ''}">${n}</button>`).join('');
    $('#gal-task').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || b.dataset.k === G.task) return;
      G.task = b.dataset.k; G.pair = null; G.idx = 0;
      $$('#gal-task button').forEach(x => x.classList.toggle('on', x === b)); galPairs();
    });
    $('#gal-pair').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      G.pair = pairsOf(G.task).find(p => p.k === b.dataset.k); G.idx = 0; galPairs();
    });
    $('#legend').innerHTML = [['ref', 'input / ground truth'], ['paired', 'paired'], ['unpaired', 'unpaired'], ['ours', 'SAKI (ours)']]
      .map(([k, n]) => `<span><i class="dot k-${k}"></i>${n}</span>`).join('');
    $('#gal-thumbs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { G.idx = +b.dataset.i; galSample(); } });
    addEventListener('keydown', e => {
      if (document.querySelector('dialog[open]') || !['ArrowLeft', 'ArrowRight'].includes(e.key) || e.target.closest('input,select')) return;
      const r = $('#gal').getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
      const n = galSamplesFor(G.pair).length; G.idx = (G.idx + (e.key === 'ArrowRight' ? 1 : n - 1)) % n; galSample(); e.preventDefault();
    });
    $('#gal-list').addEventListener('click', e => {
      const p = e.target.closest('.g4-p'); if(p)window.openResearchFigure(p.dataset.full,p.innerText);
    });
    galPairs();
  }

  function galOpen(s) {
    G.task = s.task;
    $$('#gal-task button').forEach(x => x.classList.toggle('on', x.dataset.k === s.task));
    G.pair = pairsOf(s.task).find(p => p.train === s.train && p.test === s.test);
    G.idx = Math.max(0, galSamplesFor(G.pair).findIndex(x => x.sid === s.sid));
    galPairs();
    $('#gallery').scrollIntoView({ behavior: 'smooth' });
  }

  function galPairs() {
    const ps = pairsOf(G.task);
    if (!G.pair) G.pair = ps[0];
    const pairList = $('#gal-pair');
    if (pairList.dataset.task !== G.task) {
      pairList.innerHTML = ps.map(p => `<button type="button" data-k="${p.k}">${DS[p.train]} → ${DS[p.test]}</button>`).join('');
      pairList.dataset.task = G.task;
    }
    $$('button', pairList).forEach(b => {
      const active = b.dataset.k === G.pair.k;
      b.classList.toggle('on', active);
      b.setAttribute('aria-pressed', String(active));
    });
    $('#gal-thumbs').innerHTML = galSamplesFor(G.pair).map((s, i) => thumb(s.panels.ours_gd.img, s.size, i)).join('');
    galSample();
  }
  let galleryVersion=0;
  function galSample() {
    const version=++galleryVersion;
    const s = galSamplesFor(G.pair)[G.idx], rk = ranksFor(s), [w, hh] = s.size;
    $$('#gal-thumbs button').forEach(b => b.classList.toggle('on', +b.dataset.i === G.idx));
    const list=$('#gal-list');
    const markup = `<div class="g4"><div class="g4-grid" style="--ar:${w} / ${hh}">` +
      panel4(s, 'input', rk, 'in') + panel4(s, 'gt', rk, 'gt') +
      ['ours_gd', 'ours_pred'].map(k => panel4(s, k, rk)).join('') +
      S04[s.task].map(k => panel4(s, k, rk, 'baseline')).join('') + '</div></div>';
    if(!list.firstElementChild){list.innerHTML=markup;return}
    const holder=document.createElement('div');
    holder.innerHTML=markup;
    const images=[...holder.querySelectorAll('img')];
    Promise.allSettled(images.map(img=>{img.loading='eager';return img.decode()})).then(()=>{
      if(version!==galleryVersion)return;
      list.replaceChildren(holder.firstElementChild);
      if(!matchMedia('(prefers-reduced-motion:reduce)').matches)list.animate([{opacity:.7},{opacity:1}],{duration:140});
    });
  }

  /* ================================================================ training-set sensitivity (05) */
  // USER 2026-11-20: one baseline trained on two datasets vs SAKI predictor trained on the same two (photo retouching,
  // test image from the third dataset); numbers = PSNR to GT per image and PSNR between the two versions
  function sensInit() {
    // less text (USER 2026-11-20 「05每張圖下面太多字了」): the training set is a chip on the image, no caption below
    const img = (r, key, chip) => `<figure class="sx-img" data-full="${r.panels[key].img}"><img src="${r.panels[key].img}" alt="" loading="lazy" draggable="false"><span class="sx-chip">${chip}</span></figure>`;
    const card = (r, key, name, ours) => {
      const [A, B] = r.trains, v = r.pair_psnr[key];
      return `<div class="sx-card ${ours ? 'same' : 'diff'}">` +
        `<div class="sx-ch"><b>${name}<small>trained on ${DS[A]} / ${DS[B]}</small></b><span class="sx-verdict">${ours ? 'same result' : 'different results'}</span></div>` +
        `<div class="sx-pair">${img(r, `${key}_${A}`, DS[A])}<i class="sx-op">${ours ? '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M4 9.5c2.7-2.4 5.3 2.4 8 0s5.3-2.4 8 0M4 15.5c2.7-2.4 5.3 2.4 8 0s5.3-2.4 8 0"/></svg>' : '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M5 9h14M5 15h14M16 4 8 20"/></svg>'}</i>${img(r, `${key}_${B}`, DS[B])}</div>` +
        `<div class="sx-foot"><span class="sx-num">${fmt(v, 1)}<small>dB</small></span><span>PSNR between the two</span></div></div>`;
    };
    $('#sens').innerHTML = D.sens.map(r => `<div class="sx-row" style="--ar:${r.size[0]} / ${r.size[1]}">` +
      `<div class="sx-in">${img(r, 'input', `Input · ${DS[r.test]}`)}</div>` +
      card(r, r.method, M[r.method].name, false) + card(r, 'ours_pred', 'SAKI predictor', true) + '</div>').join('');
    $('#sens').addEventListener('click', e => {
      const p = e.target.closest('.sx-img'); if(p)window.openResearchFigure(p.dataset.full,p.innerText);
    });
  }

  // shared zoom state, applied to every panel and to the comparison view
  function applyZoom() {
    const { s, x, y } = G.z, tf = `translate(${-s * x * 100}%, ${-s * y * 100}%) scale(${s})`;
    $$('#cmp img').forEach(i => { i.style.transformOrigin = '0 0'; i.style.transform = tf; });
  }
  function zoomAt(u, v, ns) {
    const z = G.z; ns = clamp(ns, 1, 8);
    const px = z.x + u / z.s, py = z.y + v / z.s;
    G.z = { s: ns, x: clamp(px - u / ns, 0, 1 - 1 / ns), y: clamp(py - v / ns, 0, 1 - 1 / ns) };
    applyZoom();
  }
  function bindZoom(el, onClick) {
    const vp = $('.vp', el) || el;
    vp.addEventListener('wheel', e => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const r = vp.getBoundingClientRect();
      zoomAt((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, G.z.s * Math.exp(-e.deltaY * 0.0025));
    }, { passive: false });
    el.addEventListener('dblclick', e => {
      const r = vp.getBoundingClientRect();
      zoomAt((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, G.z.s > 1.01 ? 1 : 3);
    });
    if (!onClick) return;
    let down = null;
    el.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, z: { ...G.z }, moved: false }; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', e => {
      if (!down) return;
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) down.moved = true;
      if (down.moved && G.z.s > 1) {
        const r = vp.getBoundingClientRect();
        G.z.x = clamp(down.z.x - dx / r.width / G.z.s, 0, 1 - 1 / G.z.s);
        G.z.y = clamp(down.z.y - dy / r.height / G.z.s, 0, 1 - 1 / G.z.s);
        applyZoom();
      }
    });
    el.addEventListener('pointerup', e => { if (down && !down.moved) onClick(e); down = null; });
  }

  // drag-to-compare slider; set(frac) moves the line, used by gallery and trajectory
  // jump = the divider jumps to a pressed point; without it the divider follows only a drag (> 4 px), so a click stays free
  function initSlider(box, clipSel = '.b-clip', enabled = () => true, zoom = true, jump = true) {
    const clip = $(clipSel, box), line = $('.cmp-line', box);
    const set = f => { f = clamp(f, 0, 1); clip.style.clipPath = box._refLeft ? `inset(0 ${(1 - f) * 100}% 0 0)` : `inset(0 0 0 ${f * 100}%)`; line.style.left = (f * 100) + '%'; box._f = f; };
    let drag = null;
    const pos = e => { const r = box.getBoundingClientRect(); return (e.clientX - r.left) / r.width; };
    box.addEventListener('pointerdown', e => {
      if (!enabled() || e.target.closest('select')) return;
      drag = { x: e.clientX, moving: jump }; box.setPointerCapture(e.pointerId); if (jump) set(pos(e));
    });
    box.addEventListener('pointermove', e => {
      if (!drag) return;
      if (!drag.moving && Math.abs(e.clientX - drag.x) > 4) drag.moving = true;
      if (drag.moving) set(pos(e));
    });
    box.addEventListener('pointerup', () => (drag = null));
    if (zoom) bindZoom(box, null);
    set(0.5);
    return set;
  }

  /* ================================================================ trajectory */
  const T = { task: 'retouching', idx: 0, t: 0, playing: false, intent: 'auto', inView: false, mode: 'input', view: 'sbs', raf: 0, hold: 0 };
  const trMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const trObserver = new IntersectionObserver(entries => {
    T.inView = entries[entries.length - 1].isIntersecting;
    trSync();
  });
  const PNAMES = {
    isp: ['exposure gain', 'WB red gain', 'WB blue gain'],
    retouching: ['exposure (EV)', 'contrast', 'gamma', 'tone S-curve', 'saturation', 'WB red', 'WB green', 'WB blue'],
  };
  // trajectory: hand-picked samples, shown in the picked order (USER 2026-11-20; order set in data.js)
  const trPool = D.traj_samples;
  const trList = () => trPool.filter(s => s.task === T.task);
  let trSet = null;

  function trInit() {
    $('#tr-task').innerHTML = Object.entries(TASK_RT).map(([k, n]) => `<button data-k="${k}" class="${k === T.task ? 'on' : ''}">${n}</button>`).join('');
    $('#tr-task').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      T.task = b.dataset.k; T.idx = 0; $$('#tr-task button').forEach(x => x.classList.toggle('on', x === b)); trThumbs();
    });
    $('#tr-thumbs').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      T.idx = +b.dataset.i; trSample();
    });
    $('#tr-cmp').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      T.mode = b.dataset.m; $$('#tr-cmp button').forEach(x => x.classList.toggle('on', x === b)); trCmp();
    });
    $('#tr-view-mode').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      T.view = b.dataset.k; $$('#tr-view-mode button').forEach(x => x.classList.toggle('on', x === b));
      // side by side needs something on the right: default to the ground truth
      if (T.view === 'sbs' && T.mode === 'off') { T.mode = 'gt'; $$('#tr-cmp button').forEach(x => x.classList.toggle('on', x.dataset.m === 'gt')); }
      trCmp();
    });
    const pause = () => { T.intent = 'pause'; trSync(); };
    $('#tr-range').addEventListener('pointerdown', pause);
    $('#tr-range').addEventListener('input', e => { pause(); T.t = +e.target.value; trDraw(); });
    $('#tr-play').addEventListener('click', trToggle);
    // a plain click on the image toggles play / pause (no icon on the image); a drag is left to the GT slider
    let trDown = null;
    $('#tr-view').addEventListener('pointerdown', e => (trDown = [e.clientX, e.clientY]));
    $('#tr-view').addEventListener('pointerup', e => {
      if (trDown && Math.hypot(e.clientX - trDown[0], e.clientY - trDown[1]) < 5) trToggle();
      trDown = null;
    });
    trSet = initSlider($('#tr-view'), '.gt-clip', () => T.mode !== 'off' && T.view !== 'sbs', true, false);
    addEventListener('resize', () => trFit());
    trThumbs();
    // The curves and matrix remain visible after the image scrolls out.
    trObserver.observe($('#trajectory .card'));
    document.addEventListener('visibilitychange', trSync);
    trMotion.addEventListener('change', trSync);
  }
  function trThumbs() {
    $('#tr-thumbs').innerHTML = trList().map((s, i) => thumb(s.traj[s.traj.length - 1].img, s.size, i)).join('');
    trSample();
  }
  function trSample() {
    const s = trList()[T.idx], K = D.K[s.task];
    $$('#tr-thumbs button').forEach(b => b.classList.toggle('on', +b.dataset.i === T.idx));
    // one decoded layer per saved render; scrubbing only changes opacity, never src
    $('#tr-stack').innerHTML = s.traj.map((f, k) => `<img loading="lazy" src="${f.img}" alt="" decoding="async" style="opacity:${k ? 0 : 1}">`).join('');
    const [w, hh] = s.size, v = $('#tr-view');
    v.style.aspectRatio = `${w} / ${hh}`; v.style.maxWidth = `calc(70vh * ${w / hh})`; v.style.margin = '0 auto';
    const rf = $('#tr-ref'); rf.style.aspectRatio = `${w} / ${hh}`; rf.style.maxWidth = v.style.maxWidth;
    const r = $('#tr-range'); r.max = K; T.t = 0; r.value = 0;
    $('#tr-ticks').innerHTML = s.traj.map(f => `<i style="left:${100 * f.t / K}%"></i><b style="left:${100 * f.t / K}%">${f.t}</b>`).join('');
    $('#tr-jname').innerHTML = s.task === 'isp' ? 'J<sub>ISP</sub> = Q − priors' : 'J<sub>ret</sub> = Q (RALI)';
    trStop(); trCmp(); trStatic(); trDraw(); trFit();
    trSync();
  }
  function trCmp() {
    const s = trList()[T.idx], v = $('#tr-view');
    const sbs = T.view === 'sbs' && T.mode !== 'off', ref = T.mode === 'gt' ? s.panels.gt.img : s.traj[0].img;
    // input: input left, SAKI right; ground truth: SAKI left, ground truth right (both views)
    $('#tr-pair').classList.toggle('sbs', sbs); $('#tr-pair').classList.toggle('ref-left', T.mode === 'input'); v._refLeft = T.mode === 'input';
    v.classList.toggle('cmp-on', T.mode !== 'off' && !sbs);
    for (const image of [$('#tr-gt'), $('#tr-ref img')]) {
      image.loading = 'lazy';
      image.src = ref;
    }
    const saki = `<span class="nm"><span>SAKI</span><i class="spin" aria-hidden="true"></i></span><span class="sub" id="tr-stepb"></span><span class="st"><span id="tr-st"></span> <small>PSNR</small></span>`;
    const rf = T.mode === 'gt' ? `<span class="nm">Ground truth</span><span class="sub">Expert reference</span><span class="st">— <small>PSNR</small></span>`
      : `<span class="nm">Input</span><span class="sub">Step 0</span><span class="st">${s.traj[0].m.psnr_raw_db.toFixed(2)} dB <small>PSNR</small></span>`;
    const [L, R] = T.mode === 'off' ? [saki, ''] : T.mode === 'input' ? [rf, saki] : [saki, rf];
    $('#tr-tag-l').innerHTML = L; $('#tr-tag-r').innerHTML = R;
    $('#tr-tag-l').className = 'cmp-tag l ' + (L === saki ? 'saki' : 'ref'); $('#tr-tag-r').className = 'cmp-tag r ' + (R === saki ? 'saki' : 'ref');
    const lb = $('#tr-labels'); lb.style.maxWidth = sbs ? 'none' : `max(${v.style.maxWidth}, 480px)`;  // portrait frames are narrow: keep the labels readable lb.style.margin = sbs ? '0 0 10px' : '0 auto 10px';
    trState();
    trSet(T.mode === 'off' || sbs ? (v._refLeft ? 0 : 1) : 0.5);
    trFit();
  }
  // USER 2026-11-20: portrait = original layout (parameters at the end of the right column). Other images keep that place
  // when it still ends beside the image; otherwise the parameters span the card under both columns, scalar curves on the
  // left half, colour curves / CCM on the right half (「Per-channel color curves會被擠到太下面，就把它改放到右半邊」)
  function trFit() {
    const s = trList()[T.idx]; if (!s) return;
    const box = $('#tr-params').closest('.chart-box'), right = $('.charts'), left = $('.traj > div:first-child');
    const setH = h => { if (Math.abs(h - CH.h) > 1) { CH.h = h; ['#ch-j', '#ch-p'].forEach(q => $(q).setAttribute('viewBox', `0 0 ${CH.w} ${h.toFixed(1)}`)); trStatic(); trDraw(); } };
    box.classList.remove('wide'); right.appendChild(box); setH(120);
    if (innerWidth <= 1000) return;
    if (s.size[1] <= s.size[0] && right.offsetHeight > left.offsetHeight + 40) { box.classList.add('wide'); $('.traj').after(box); }
    // no blank under either column: the objective and PSNR charts grow or shrink (80 to 300 units high) to end with the image column
    const gap = left.offsetHeight - right.offsetHeight, svgW = $('#ch-j').getBoundingClientRect().width;
    if (Math.abs(gap) > 20 && svgW) setH(Math.max(80, Math.min(300, 120 + gap / 2 * CH.w / svgW)));
  }




  function trSync() {
    const shouldPlay = T.inView && !document.hidden && (T.intent === 'play' || (T.intent === 'auto' && !trMotion.matches));
    if (shouldPlay && !T.playing) trPlay();
    else if (!shouldPlay && T.playing) trStop();
  }
  function trToggle() {
    T.intent = T.playing ? 'pause' : 'play';
    if (T.intent === 'play' && T.t >= D.K[T.task]) T.t = 0;
    trSync();
  }
  function trPlay() {
    const s = trList()[T.idx], K = D.K[s.task];
    const button = $('#tr-play');
    T.playing = true;
    button.setAttribute('aria-label', 'Pause');
    button.innerHTML = '<svg viewBox="0 0 16 16" fill="currentColor"><rect x="3" y="2" width="3.5" height="12" rx="1"/><rect x="9.5" y="2" width="3.5" height="12" rx="1"/></svg>';
    let last = performance.now();
    const dur = s.task === 'isp' ? 7000 : 4500;
    const hold = () => {
      T.hold = setTimeout(() => {
        T.t = 0; trDraw(); last = performance.now();
        T.raf = requestAnimationFrame(loop);
      }, 1000);
    };
    const loop = now => {
      T.t = Math.min(K, T.t + Math.max(0, now - last) / dur * K);
      last = now;
      trDraw();
      if (T.t >= K) hold();
      else T.raf = requestAnimationFrame(loop);
    };
    if (T.t >= K) hold();
    else T.raf = requestAnimationFrame(loop);
  }
  // SAKI label state + glow: tuning while playing, done at the last step, paused otherwise
  function trState() {
    const s = trList()[T.idx], K = D.K[s.task], ti = Math.round(T.t), st = $('#tr-st'), tag = st && st.closest('.cmp-tag');
    const tuning = T.playing && T.t < K;
    $('#tr-view').classList.toggle('tuning', tuning);
    if (!st) return;
    tag.classList.toggle('tuning', tuning);
    // PSNR of the saved render on screen (same frame choice as trDraw).
    let i = 0; while (i < s.traj.length - 2 && s.traj[i + 1].t <= T.t) i++;
    const f0 = s.traj[i], f1 = s.traj[Math.min(i + 1, s.traj.length - 1)];
    const near = f1.t === f0.t || (T.t - f0.t) / (f1.t - f0.t) < 0.5 ? f0 : f1;
    st.textContent = `${(s.psnr?.[Math.min(ti, K)] ?? near.m.psnr_raw_db).toFixed(2)} dB`;   // clamp: a play loop of the previous task can overshoot K
    $('#tr-stepb').textContent = `Step ${Math.min(ti, K)}/${K}`;
  }
  function trStop() {
    T.playing = false; cancelAnimationFrame(T.raf); clearTimeout(T.hold); trState();
    const button = $('#tr-play');
    button.setAttribute('aria-label', 'Play');
    button.innerHTML = '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M4 2.5v11l9-5.5z"/></svg>';
  }

  // scales for the static parts of the charts
  const CH = { w: 400, h: 120, l: 34, r: 8, t: 8, b: 20 };
  const sx = (t, K) => CH.l + (CH.w - CH.l - CH.r) * t / K;
  const yScale = (lo, hi) => v => CH.t + (CH.h - CH.t - CH.b) * (1 - (v - lo) / (hi - lo || 1));
  const niceRange = vals => { let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo) * 0.12 || 0.1; return [lo - pad, hi + pad]; };
  const axes = (K, lo, hi, y, d) => {
    let g = '';
    [lo + (hi - lo) * 0.1, (lo + hi) / 2, hi - (hi - lo) * 0.1].forEach(v => {
      g += `<line x1="${CH.l}" x2="${CH.w - CH.r}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(15,23,42,.07)"/><text x="${CH.l - 5}" y="${y(v) + 3}" text-anchor="end">${v.toFixed(d)}</text>`;
    });
    const ticks = K === 100 ? [0, 25, 50, 75, 100] : [0, 5, 10, 15, 20, 25];
    ticks.forEach(t => (g += `<text x="${sx(t, K)}" y="${CH.h - 5}" text-anchor="middle">${t}</text>`));
    return g;
  };
  function trStatic() {
    const s = trList()[T.idx], K = D.K[s.task];
    // objective
    const js = s.trace.map(r => r.score), [jl, jh] = niceRange(js), yj = yScale(jl, jh);
    const pj = s.trace.map(r => `${sx(r.t, K).toFixed(1)},${yj(r.score).toFixed(1)}`).join(' ');
    $('#ch-j').innerHTML = axes(K, jl, jh, yj, 2) +
      `<polyline points="${pj}" fill="none" stroke="var(--accent)" stroke-width="1.8" stroke-linejoin="round"/>` +
      `<polyline id="ch-j-done" points="" fill="none" stroke="var(--accent-2)" stroke-width="2.6" stroke-linejoin="round"/>` +
      `<line id="ch-j-cur" y1="${CH.t}" y2="${CH.h - CH.b}" stroke="var(--text)" stroke-width="1" stroke-dasharray="3 3"/><circle id="ch-j-dot" r="4" fill="var(--accent-2)" stroke="#fff" stroke-width="1.5"/>`;
    T.yj = yj;
    // PSNR at saved renders
    const pr = s.traj.map(f => f.m.psnr_raw_db);
    const pv = s.panels.ours_pred ? s.panels.ours_pred.m.psnr_raw_db : null;
    const pall = s.psnr || pr, [pl, ph] = niceRange(pv === null ? pall : pall.concat([pv])), yp = yScale(pl, ph);
    T.yp = yp;
    const line = (vals, dash, col) => `<polyline points="${s.traj.map((f, i) => `${sx(f.t, K).toFixed(1)},${yp(vals[i]).toFixed(1)}`).join(' ')}" fill="none" stroke="${col}" stroke-width="1.8" ${dash ? 'stroke-dasharray="4 3"' : ''}/>` +
      s.traj.map((f, i) => `<circle cx="${sx(f.t, K)}" cy="${yp(vals[i])}" r="2.6" fill="${col}"/>`).join('');
    const dense = s.psnr ? `<polyline points="${s.psnr.map((v, t) => `${sx(t, K).toFixed(1)},${yp(v).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="1.8" stroke-linejoin="round"/>` +
      `<circle id="ch-p-dot" r="4" fill="var(--accent-2)" stroke="#fff" stroke-width="1.5"/>` : line(pr, false, 'var(--accent)');
    $('#ch-p').innerHTML = axes(K, pl, ph, yp, 1) + dense +
      (pv === null ? '' : `<line x1="${CH.l}" x2="${CH.w - CH.r}" y1="${yp(pv)}" y2="${yp(pv)}" stroke="var(--amber)" stroke-width="1.6" stroke-dasharray="4 3"/>`) +
      `<line id="ch-p-cur" y1="${CH.t}" y2="${CH.h - CH.b}" stroke="var(--text)" stroke-width="1" stroke-dasharray="3 3"/>`;
    $('#ch-p-leg').innerHTML = `<span><i style="background:var(--accent)"></i>SAKI per-image</span>` + (pv === null ? '' : `<span><i class="dash"></i>SAKI predictor (trained on ${DS[s.train]}) ${pv.toFixed(2)} dB</span>`);
    // parameters
    const names = PNAMES[s.task], box = $('#tr-params');
    // scalar sparklines left, CCM / colour curves right, so the box stays short under the image (USER 2026-11-20)
    let html = `<div class="pwrap"><div class="params ${s.task}">`;
    names.forEach((n, i) => (html += `<div class="prm"><div class="nm">${n}<b id="pv-${i}"></b></div><svg viewBox="0 0 120 30" preserveAspectRatio="none" id="ps-${i}"></svg></div>`));
    html += '</div><div class="pside">';
    if (s.task === 'isp') html += '<div class="chart-title">Color correction matrix<span>3 × 3</span></div><div class="ccm" id="ccm">' + '<div></div>'.repeat(9) + '</div>';
    else html += '<div class="chart-title">Per-channel color curves<span>8 control points</span></div><svg id="cc" viewBox="0 0 400 110"></svg>';
    box.innerHTML = html + '</div></div>';
    T.spark = names.map((n, i) => {
      const vals = s.trace.map(r => r.p[i]), [lo, hi] = niceRange(vals);
      const y = v => 27 - 24 * (v - lo) / (hi - lo || 1), x = t => 120 * t / K;
      $('#ps-' + i).innerHTML = `<polyline points="${s.trace.map(r => `${x(r.t).toFixed(1)},${y(r.p[i]).toFixed(1)}`).join(' ')}" fill="none" stroke="#b7c1ce" stroke-width="1.4" vector-effect="non-scaling-stroke"/>` +
        `<polyline class="done" fill="none" stroke="var(--accent)" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
      return { x, y, i };
    });
  }
  function trDraw() {
    const s = trList()[T.idx], K = D.K[s.task], t = T.t, ti = Math.round(t);
    // image: blend saved renders around t
    let i = 0; while (i < s.traj.length - 2 && s.traj[i + 1].t <= t) i++;
    const f0 = s.traj[i], f1 = s.traj[Math.min(i + 1, s.traj.length - 1)];
    const a = f1.t === f0.t ? 0 : clamp((t - f0.t) / (f1.t - f0.t), 0, 1);
    $$('#tr-stack img').forEach((im, k) => (im.style.opacity = k === i ? 1 : k === i + 1 ? a : 0));
    const near = a < 0.5 ? f0 : f1, tr = s.trace[ti];
    $('#tr-range').value = t;
    $('#tr-step-out').textContent = `step ${ti} / ${K}`; trState();
    $('#tr-jval').textContent = `${tr.score.toFixed(3)} (step 0: ${s.trace[0].score.toFixed(3)})`;
    $('#tr-pval').textContent = s.psnr ? `${s.psnr[ti].toFixed(2)} @ step ${ti}` : `${near.m.psnr_raw_db.toFixed(2)} @ step ${near.t}`;
    const x = sx(t, K);
    $('#ch-j-cur').setAttribute('x1', x); $('#ch-j-cur').setAttribute('x2', x);
    $('#ch-j-dot').setAttribute('cx', x); $('#ch-j-dot').setAttribute('cy', T.yj(tr.score));
    $('#ch-j-done').setAttribute('points', s.trace.slice(0, ti + 1).map(r => `${sx(r.t, K).toFixed(1)},${T.yj(r.score).toFixed(1)}`).join(' '));
    $('#ch-p-cur').setAttribute('x1', x); $('#ch-p-cur').setAttribute('x2', x);
    if (s.psnr) { $('#ch-p-dot').setAttribute('cx', x); $('#ch-p-dot').setAttribute('cy', T.yp(s.psnr[ti])); }
    T.spark.forEach(sp => {
      $('#pv-' + sp.i).textContent = tr.p[sp.i].toFixed(3);
      $('#ps-' + sp.i + ' .done').setAttribute('points', s.trace.slice(0, ti + 1).map(r => `${sp.x(r.t).toFixed(1)},${sp.y(r.p[sp.i]).toFixed(1)}`).join(' '));
    });
    if (s.task === 'isp') {
      $$('#ccm div').forEach((c, j) => {
        const v = tr.p[3 + j], diag = j % 4 === 0, dv = v - (diag ? 1 : 0);
        const col = dv >= 0 ? `rgba(22,131,168,${clamp(Math.abs(dv) / 1.2, 0.06, 0.85)})` : `rgba(207,74,99,${clamp(Math.abs(dv) / 1.2, 0.06, 0.85)})`;
        c.style.background = col; c.style.color = Math.abs(dv) > 0.6 ? '#fff' : 'var(--text)'; c.textContent = v.toFixed(3);
      });
    } else {
      const cc = tr.p.slice(PNAMES.retouching.length), c0 = s.trace[0].p.slice(PNAMES.retouching.length), cols = ['#d4485f', '#2f9d62', '#3f6fd8'];
      const all = s.trace.flatMap(r => r.p.slice(PNAMES.retouching.length)), lo = Math.min(...all, 0.9), hi = Math.max(...all, 1.1);
      const y = v => 100 - 90 * (v - lo) / (hi - lo), xx = k => 30 + 360 * k / 7;
      let g = `<line x1="30" x2="390" y1="${y(1)}" y2="${y(1)}" stroke="rgba(15,23,42,.15)" stroke-dasharray="3 3"/><text x="24" y="${y(1) + 3}" text-anchor="end" font-size="10" fill="var(--muted)">1.0</text>`;
      [0, 1, 2].forEach(ch => {
        const pts = k => `${xx(k).toFixed(1)},${y(cc[ch * 8 + k]).toFixed(1)}`;
        g += `<polyline points="${[...Array(8).keys()].map(k => `${xx(k)},${y(c0[ch * 8 + k])}`).join(' ')}" fill="none" stroke="${cols[ch]}" stroke-opacity=".18" stroke-width="1.2"/>`;
        g += `<polyline points="${[...Array(8).keys()].map(pts).join(' ')}" fill="none" stroke="${cols[ch]}" stroke-width="2"/>`;
        g += [...Array(8).keys()].map(k => `<circle cx="${xx(k)}" cy="${y(cc[ch * 8 + k])}" r="2.4" fill="${cols[ch]}"/>`).join('');
      });
      g += '<text x="30" y="110" font-size="10" fill="var(--muted)">shadows</text><text x="390" y="110" text-anchor="end" font-size="10" fill="var(--muted)">highlights</text>';
      $('#cc').innerHTML = g;
    }
  }

  /* ================================================================ benchmark tables */
  const COLS = {
    isp: [['Train FiveK', 'Test HDR+'], ['Train HDR+', 'Test FiveK'], ['Avg.', '']],
    retouching: [['Train FiveK', 'Test HDR+'], ['Train FiveK', 'Test PPR10K'], ['Train HDR+', 'Test FiveK'], ['Train HDR+', 'Test PPR10K'],
                 ['Train PPR10K', 'Test FiveK'], ['Train PPR10K', 'Test HDR+'], ['Avg.', '']],
  };
  // MANIQA / MUSIQ exist only as cross-domain averages (CrossDomainNR table); nr = column offset inside a task's block
  const MET = [{ k: 'psnr', n: 'PSNR', u: 'dB', up: true }, { k: 'ssim', n: 'SSIM', u: '', up: true },
               { k: 'de', n: 'ΔE₀₀', u: '', up: false }, { k: 'lpips', n: 'LPIPS', u: '', up: false },
               { k: 'maniqa', n: 'MANIQA', u: '', up: true, nr: true }, { k: 'musiq', n: 'MUSIQ', u: '', up: true, nr: true }];
  const GROUPS = ['', 'Paired supervision', 'Unpaired supervision', 'Language guided', 'Zero reference (ours)'];
  const R = { task: 'isp', met: 'psnr', nr: 'isp', bt: 'isp', bm: 'psnr' };
  const cellHtml = (c, extra = '') => c.v !== undefined
    ? `<td class="${c.r ? 'r' + ' ABC'.indexOf(c.r) : ''} ${extra}">${c.v}${c.sd ? `<span class="sd">±${c.sd}</span>` : ''}</td>`
    : `<td class="${extra}">${c.t}</td>`;
  const isOurs = row => /^Ours/.test(row[0].t) || /\(ours\)|\(Ours\)/.test(row[0].t);
  const rowName = t => t.replace(/^Ours \(per-image\)$/, 'SAKI per-image (ours)').replace(/^Ours \(predictor\)$/, 'SAKI predictor (ours)');

  function resInit() {
    $('#res-task').innerHTML = Object.entries(TASK).map(([k, n]) => `<button data-k="${k}" class="${k === R.task ? 'on' : ''}">${n}</button>`).join('');
    $('#res-metric').innerHTML = MET.map(m => `<button data-k="${m.k}" class="${m.k === R.met ? 'on' : ''}">${m.n} ${m.up ? '↑' : '↓'}</button>`).join('');
    $('#res-task').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { R.task = b.dataset.k; $$('#res-task button').forEach(x => x.classList.toggle('on', x === b)); resDraw(); } });
    $('#res-metric').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { R.met = b.dataset.k; $$('#res-metric button').forEach(x => x.classList.toggle('on', x === b)); resDraw(); } });
    $('#bars-task').innerHTML = Object.entries(TASK).map(([k, n]) => `<button data-k="${k}" class="${k === R.bt ? 'on' : ''}">${n}</button>`).join('');
    $('#bars-met').innerHTML = MET.map(m => `<button data-k="${m.k}" class="${m.k === R.bm ? 'on' : ''}">${m.n} ${m.up ? '↑' : '↓'}</button>`).join('');
    $('#bars-task').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { R.bt = b.dataset.k; $$('#bars-task button').forEach(x => x.classList.toggle('on', x === b)); barsDraw(); } });
    $('#bars-met').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { R.bm = b.dataset.k; $$('#bars-met button').forEach(x => x.classList.toggle('on', x === b)); barsDraw(); } });
    $('#nr-task').innerHTML = Object.entries(TASK).map(([k, n]) => `<button data-k="${k}" class="${k === R.nr ? 'on' : ''}">${n}</button>`).join('');
    $('#nr-task').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { R.nr = b.dataset.k; $$('#nr-task button').forEach(x => x.classList.toggle('on', x === b)); nrDraw(); } });
    resDraw(); barsDraw(); nrDraw();
  }
  function resDraw() {
    const mt = MET.find(m => m.k === R.met);
    const groups = D.tables[(R.task === 'isp' ? 'isp_' : 'ret_') + R.met], cols = COLS[R.task];
    $('#res-title').innerHTML = `${TASK[R.task]} · cross-domain ${mt.n}${mt.u ? ' (' + mt.u + ')' : ''} ${mt.up ? '↑' : '↓'}`;
    let html = '<thead><tr><th>Type</th><th class="mn">Method</th>' + cols.map((c, i) => `<th class="${i === cols.length - 1 ? 'avg' : ''}">${c[0]}<small>${c[1]}</small></th>`).join('') + '</tr></thead><tbody>';
    groups.forEach((g, gi) => {
      g.forEach((row, ri) => {
        const cls = (ri === 0 && gi > 0 ? 'gsep ' : '') + (isOurs(row) ? 'ours' : '');
        const type = ri === 0 ? `<td class="type ${gi === GROUPS.length - 1 ? 'ours' : ''}" rowspan="${g.length}">${GROUPS[gi] || ''}</td>` : '';
        html += `<tr class="${cls}">${type}<td class="mn">${rowName(row[0].t)}</td>` + row.slice(1).map((c, ci) => cellHtml(c, ci === row.length - 2 ? 'avg' : '')).join('') + '</tr>';
      });
    });
    $('#res-tbl').innerHTML = html + '</tbody>';
    $('#res-foot').textContent = mt.nr ? 'No-reference metric that reads only the output image. SAKI never optimizes it.'
      : R.task === 'isp' ? 'FiveK and HDR+ only; ISP rows are mean ± std over five runs / seeds for ours.'
      : 'Default is the unmodified sRGB input; training-free methods repeat their test-set value in both columns of that test set.';
  }
  function barsDraw() {  // own task / metric selection, independent of the table above
    const mt = MET.find(m => m.k === R.bm), groups = D.tables[(R.bt === 'isp' ? 'isp_' : 'ret_') + R.bm];
    $('#bars-metric').textContent = `· ${TASK[R.bt]} · ${mt.n} ${mt.up ? '↑' : '↓'} · sorted`;
    const rows = groups.flat().map(r => {
      const c = r[r.length - 1]; return { n: rowName(r[0].t), v: +c.v, sd: c.sd, ours: isOurs(r), def: r[0].t === 'Default' };
    });
    rows.sort((a, b) => mt.up ? b.v - a.v : a.v - b.v);
    const vs = rows.map(r => r.v), lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo;
    const w = v => mt.up ? 100 * (v - (lo - 0.25 * span)) / (1.25 * span) : 100 * ((hi + 0.25 * span) - v) / (1.25 * span);
    $('#bars').innerHTML = rows.map(r => `<div class="brow ${r.ours ? 'ours' : ''} ${r.def ? 'def' : ''}"><span>${r.n}</span><div class="track"><span style="width:0" data-w="${w(r.v)}"></span></div><span class="v">${r.v.toFixed(3)}${r.sd ? ' ±' + r.sd : ''}</span></div>`).join('');
    requestAnimationFrame(() => requestAnimationFrame(() => $$('#bars .track span').forEach(s => (s.style.width = s.dataset.w + '%'))));
  }
  function nrDraw() {
    const off = R.nr === 'isp' ? 1 : 6, heads = ['SSIM ↑', 'ΔE₀₀ ↓', 'LPIPS ↓', 'MANIQA ↑', 'MUSIQ ↑'];
    let html = '<thead><tr><th>Method</th>' + heads.map(x => `<th>${x}</th>`).join('') + '</tr></thead><tbody>';
    D.tables.nr.forEach((g, gi) => g.forEach((row, ri) => {
      html += `<tr class="${(ri === 0 && gi > 0 ? 'gsep ' : '') + (isOurs(row) ? 'ours' : '')}"><td>${rowName(row[0].t)}</td>` + row.slice(off, off + 5).map(c => cellHtml(c)).join('') + '</tr>';
    }));
    $('#nr-tbl').innerHTML = html + '</tbody>';
  }

  /* ================================================================ analysis */
  function ablInit() {
    const CFG = {
      opt: { t: 'abl_opt', keep: [0, 2], h: ['Optimizer', 'ISP FiveK', 'ISP HDR+', 'Retouch FiveK', 'Retouch HDR+', 'Retouch PPR10K'], g: [''], rerank: true,
             cap: 'Per-image mode with RALI as the evaluator and a different optimizer.' },
      eval: { t: 'abl_opt', keep: [1, 2], h: ['Evaluator', 'ISP FiveK', 'ISP HDR+', 'Retouch FiveK', 'Retouch HDR+', 'Retouch PPR10K'], g: [''], rerank: true,
              cap: 'Per-image mode with Adam as the optimizer and a different no-reference evaluator.' },
      loss: { t: 'abl_loss', h: ['<i class="lt">L</i><sub>neutral</sub>', '<i class="lt">L</i><sub>clip</sub>', 'FiveK', 'HDR+', 'Avg.'], g: [''],
              cap: 'ISP per-image mode with and without each prior.' },
      arch: { t: 'abl_arch', h: ['Backbone', 'ISP rendering', 'Photo retouching'], g: [''],
              cap: 'Predictor with six backbones, cross-domain average.' },
    };
    const draw = k => {
      const c = CFG[k];
      let groups = D.tables[c.t];
      if (c.keep) groups = c.keep.map(i => groups[i]);
      if (c.rerank) {  // shading = top three among the rows shown in this tab (PSNR, higher is better)
        groups = groups.map(g => g.map(r => r.map(x => (x.v !== undefined ? { ...x, r: null } : x))));
        const rows = groups.flat();
        for (let ci = 1; ci < rows[0].length; ci++) {
          const vals = [...new Set(rows.map(r => +r[ci].v))].sort((a, b) => b - a).slice(0, 3);
          rows.forEach(r => { const i = vals.indexOf(+r[ci].v); if (i >= 0) r[ci].r = 'ABC'[i]; });
        }
      }
      $('#abl-cap').textContent = c.cap;
      let html = '<thead><tr>' + c.h.map(x => `<th>${x}</th>`).join('') + '</tr></thead><tbody>';
      groups.forEach((g, gi) => g.forEach((row, ri) => {
        const last = gi === groups.length - 1 && ri === g.length - 1;
        const ours = /Ours|ours/.test(row[0].t) || (k === 'loss' && last);
        const grp = ri === 0 && c.g[gi] ? ` <span class="grp">${c.g[gi]}</span>` : '';
        html += `<tr class="${(ri === 0 && gi > 0 ? 'gsep ' : '') + (ours ? 'ours' : '')}">` +
          row.map((cell, ci) => ci === 0 && cell.t !== undefined ? `<td>${cell.t}${grp}</td>` : cellHtml(cell)).join('') + '</tr>';
      }));
      $('#abl-tbl').innerHTML = html + '</tbody>';
      $('#abl-tbl').classList.toggle('loss', k === 'loss');
      if (k === 'loss') $$('#abl-tbl td').forEach((td, i) => { if (td.textContent === '' || td.textContent === '✓') td.style.textAlign = 'center'; });
    };
    $('#abl-seg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $$('#abl-seg button').forEach(x => x.classList.toggle('on', x === b)); draw(b.dataset.k); });
    draw('opt');
  }

  const TROPHY = '<svg class="trophy" viewBox="0 0 24 24" aria-label="most preferred"><path fill="currentColor" d="M7 3h10v2h3v3a4 4 0 0 1-4 4h-.3A5 5 0 0 1 13 14.9V17h3v2H8v-2h3v-2.1A5 5 0 0 1 8.3 12H8a4 4 0 0 1-4-4V5h3V3zm0 4H6v1a2 2 0 0 0 1.1 1.8C7 9.2 7 8.6 7 8V7zm10 0v1c0 .6 0 1.2-.1 1.8A2 2 0 0 0 18 8V7h-1zM7 20h10v1H7z"/></svg>';
  function usInit() {
    // paper table: one group per task (Task | Test set | SAKI | baseline 1 | baseline 2), last row = Overall
    const U = D.tables.user, TN = ['ISP rendering', 'Photo retouching'];
    const names = [['SAKI', 'Exposure', 'CSRNet'], ['SAKI', 'Qin et al.', 'CSRNet']], cols = ['var(--accent)', 'var(--amber)', 'var(--slate)'];
    const box = $('#us'), foot = $('#us-foot');
    // vertical bars on a 0-80 % axis (gridlines every 20 %); the crown marks the most preferred method of each group
    const bars = (r, i) => {
      const v = r.slice(2).map(c => parseFloat(c.t)), mx = Math.max(...v);
      return v.map((x, j) => `<div class="us-col ${j ? '' : 'ours'}" style="background:${cols[j]}" data-h="${x / 80 * 100}" title="${names[i][j]} ${x.toFixed(1)}%">` +
        `${x === mx ? TROPHY : ''}<b>${x.toFixed(1)}%</b></div>`).join('');
    };
    const avg = () => '<div class="us-chart">' + U.map((g, i) => `<div class="us-grp"><h4>${TN[i]}</h4><div class="us-cols">` +
      bars(g.find(r => r[1].t === 'Overall'), i) + '</div><div class="us-names">' +
      names[i].map((n, j) => `<span class="${j ? '' : 'ours'}">${n}</span>`).join('') + '</div></div>').join('') + '</div>';
    const per = () => '<div class="us-chart per">' + U.map((g, i) => `<div class="us-grp"><h4>${TN[i]}</h4><div class="us-sets">` +
      g.filter(r => r[1].t !== 'Overall').map(r => `<div class="us-set"><div class="us-cols">${bars(r, i)}</div><div class="us-set-n">${r[1].t}</div></div>`).join('') +
      '</div><div class="us-legend">' + names[i].map((n, j) => `<span class="${j ? '' : 'ours'}"><i style="background:${cols[j]}"></i>${n}</span>`).join('') +
      '</div></div>').join('') + '</div>';
    let seen = false;
    const go = () => $$('#us .us-col').forEach(d => (d.style.height = d.dataset.h + '%'));
    const draw = k => {
      box.innerHTML = k === 'per' ? per() : avg();
      foot.style.display = k === 'per' ? 'none' : '';
      if (seen) requestAnimationFrame(() => requestAnimationFrame(go));
    };
    $('#us-seg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $$('#us-seg button').forEach(x => x.classList.toggle('on', x === b)); draw(b.dataset.k); });
    draw('avg');
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { seen = true; setTimeout(go, 150); io.disconnect(); } }), { threshold: 0.3 });
    io.observe(box);
  }

  galInit(); sensInit(); trInit(); resInit(); ablInit(); usInit();
  watchReveal();
})();
