(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pct = (s, n) => (n ? (100 * s / n) : 0);
  const fmt = v => (v >= 10 || v === 0 ? v.toFixed(0) : v.toFixed(1));
  const LANE_COLOR = { blocks: 'var(--blocks)', kitchen: 'var(--kitchen)', libero: 'var(--libero)', yam: 'var(--yam)' };
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ------------------------------------------------------------------ lazy, in-view video playback
  // Any <video data-src> gets its source when it nears the viewport and pauses when it leaves.
  const videoObserver = new IntersectionObserver(entries => {
    for (const e of entries) {
      const v = e.target;
      if (e.isIntersecting) {
        if (!v.src && v.dataset.src) v.src = v.dataset.src;
        if (!v.dataset.manual) v.play().catch(() => {});
      } else if (!v.paused) {
        v.pause();
      }
    }
  }, { rootMargin: '200px 0px' });
  const watchVideos = root => $$('video[data-src]', root).forEach(v => videoObserver.observe(v));

  // ------------------------------------------------------------------ reveal on scroll
  const revealObserver = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); revealObserver.unobserve(e.target); }
  }, { threshold: 0.12 });
  $$('.reveal').forEach(el => revealObserver.observe(el));

  // ------------------------------------------------------------------ nav
  // The top bar holds the site's pages. On the home page it sits clear over the hero, and the
  // side rail (this page's sections) appears once the hero has scrolled away.
  const nav = $('#nav');
  const hero = $('#top');
  const rail = $('#rail');
  if (hero) new IntersectionObserver(([e]) => {
    nav.classList.toggle('over-hero', e.isIntersecting);
    if (rail) rail.classList.toggle('show', !e.isIntersecting);
  }, { threshold: 0.08 }).observe(hero);
  const navLinks = $$('.rail a');
  const sectionObserver = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      navLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + e.target.id));
    }
  }, { rootMargin: '-45% 0px -50% 0px' });
  navLinks.forEach(a => { const s = $(a.getAttribute('href')); if (s) sectionObserver.observe(s); });

  // ------------------------------------------------------------------ count-up stats
  const countObserver = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      countObserver.unobserve(e.target);
      const el = e.target;
      const to = parseFloat(el.dataset.count);
      const dec = +(el.dataset.decimals || 0);
      const suffix = el.dataset.suffix || '';
      const show = v => el.textContent = (el.dataset.sep ? Math.round(v).toLocaleString('en-US') : v.toFixed(dec)) + suffix;
      if (reduceMotion) { show(to); continue; }
      const t0 = performance.now();
      const step = now => {
        const k = Math.min(1, (now - t0) / 1400);
        show(to * (1 - Math.pow(1 - k, 3)));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  }, { threshold: 0.6 });
  $$('[data-count]').forEach(el => countObserver.observe(el));

  // The home page's episode and policy counts follow the leaderboard data, so they stay current
  // when it is rebuilt. The numbers in the HTML are the fallback.
  if ($('#home-eps')) fetch('static/data/leaderboard.json', { cache: 'no-cache' }).then(r => r.json()).then(lb => {
    const el = $('#home-eps'), total = lb.episodes.total;
    $('#home-n').textContent = lb.rows.filter(r => r.status !== 'pending').length;
    if (+el.dataset.count !== total) { el.dataset.count = total; el.textContent = total.toLocaleString('en-US'); }
  }).catch(() => {});

  // ------------------------------------------------------------------ Contribute page: counts and open gaps
  if ($('#gaps')) Promise.all(['leaderboard', 'tasks'].map(f => fetch(`static/data/${f}.json`, { cache: 'no-cache' }).then(r => r.json()))).then(([lb, tk]) => {
    const FW = { kitchen: 'MolmoSpaces', blocks: 'RoboEval', libero: 'LIBERO' }, pct = v => v.toFixed(1) + '%';
    const tasks = tk.tasks.filter(t => !t.hidden);
    const rows = lb.rows.filter(r => r.status !== 'pending');
    $('#c-tasks').textContent = tasks.length; $('#c-entries').textContent = rows.length;
    // 2000-step reruns are not comparable with the other rows
    const cmp = rows.filter(r => !r.id.includes('_h2k'));
    const cells = fi => cmp.flatMap(r => Object.entries(r.scores).filter(([, s]) => s[fi]).map(([lane, s]) => ({ rate: s[fi].rate, lane, r })));
    const best = fi => cells(fi).reduce((a, b) => (b.rate > a.rate ? b : a));
    const nFam = lb.families.length - 1;                       // the last entry is Overall
    let fi = 0; for (let i = 1; i < nFam; i++) if (best(i).rate < best(fi).rate) fi = i;
    const fb = best(fi), fc = cells(fi), zero = fc.filter(c => c.rate === 0).length;
    const set = (id, small, big, text, href) => { const a = $(id); a.href = href; a.innerHTML = `<small>${esc(small)}</small><b>${esc(big)}</b><span>${esc(text)}</span>`; };
    set('#gap-family', lb.families[fi], '≤ ' + pct(fb.rate),
      `The weakest capability family. The best score on any framework is ${pct(fb.rate)} (${fb.r.name} on ${FW[fb.lane]}), and ${zero} of ${fc.length} framework results are 0%.`,
      `leaderboard.html#${fb.lane}/${fb.r.id.split('@')[0]}/${fi}`);
    const un = tasks.filter(t => !Object.values(t.rates || {}).some(v => v[0] > 0)), by = l => un.filter(t => t.lane === l).length;
    set('#gap-unsolved', 'Unsolved tasks', `${un.length} of ${tasks.length}`,
      `No policy has succeeded in any episode of these tasks: ${by('kitchen')} on MolmoSpaces, ${by('blocks')} on RoboEval and ${by('libero')} on LIBERO.`, 'tasks.html');
    const top = Object.keys(FW).map(lane => cmp.filter(r => r.scores[lane] && r.scores[lane][nFam]).map(r => ({ rate: r.scores[lane][nFam].rate, lane, r })).reduce((a, b) => (b.rate > a.rate ? b : a)));
    const hard = top.reduce((a, b) => (b.rate < a.rate ? b : a));
    set('#gap-lane', FW[hard.lane], pct(hard.rate),
      `The hardest framework. The best entry, ${hard.r.name}, solves ${pct(hard.rate)} of its episodes.`, `leaderboard.html#${hard.lane}/${hard.r.id.split('@')[0]}/${nFam}`);
  }).catch(() => {});

  // ------------------------------------------------------------------ BibTeX
  if ($('#copy-bib')) $('#copy-bib').addEventListener('click', async e => {
    try { await navigator.clipboard.writeText($('#bibtex').textContent); e.target.textContent = 'Copied'; }
    catch { e.target.textContent = 'Select & copy'; }
    setTimeout(() => (e.target.textContent = 'Copy'), 1600);
  });

  // ------------------------------------------------------------------ user study bars
  const STUDY = [
    { title: 'Usability (SUS)', hint: 'higher is better', rows: [['GenSim', 52.5, 9.3], ['Cursor', 68.8, 7.8], ['RoboCommons', 83.4, 6.9]] },
    { title: 'Workload (NASA-TLX)', hint: 'lower is better', rows: [['GenSim', 41.8, 9.0], ['Cursor', 36.7, 10.4], ['RoboCommons', 18.6, 7.7]] },
    { title: 'Preferred overall', hint: 'share of participants', rows: [['GenSim', 8], ['Cursor', 23], ['RoboCommons', 69]], unit: '%' },
  ];
  const bars = $('#study-bars');
  if (bars) bars.innerHTML = STUDY.map(g => `
    <div class="bar-group"><h4>${g.title}<span>${g.hint}</span></h4>
      ${g.rows.map(([name, v, ci]) => `
        <div class="brow ${name === 'RoboCommons' ? 'us' : ''}"><span>${name}</span>
          <div class="track">
            ${ci ? `<i class="ci" style="left:${v - ci}%;width:${2 * ci}%"></i>` : ''}
            <div class="fill" data-w="${v}">${v}${g.unit || ''}${ci ? ` <small style="opacity:.7;font-weight:400">&nbsp;±${ci}</small>` : ''}</div>
          </div></div>`).join('')}
    </div>`).join('');
  if (bars) new IntersectionObserver(([e], obs) => {
    if (!e.isIntersecting) return;
    $$('.fill', bars).forEach(f => (f.style.width = f.dataset.w + '%'));
    obs.disconnect();
  }, { threshold: 0.3 }).observe(bars);

  // ------------------------------------------------------------------ data-driven sections
  const getJSON = url => fetch(url, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(url); return r.json(); });
  // Each page carries a subset of these sections, so only fetch what the page will render.
  const has = id => !!document.getElementById(id);
  const wantTasks = ['task-grid', 'demo', 'fw-grid', 'ladder'].some(has);
  Promise.all([
    wantTasks ? getJSON('static/data/tasks.json') : null,
    has('mosaic') ? getJSON('static/data/hero.json') : null,
    has('exp-table') || has('lb-table') ? getJSON('static/data/explorer.json') : null,
    has('lb-table') ? getJSON('static/data/leaderboard.json') : null,
    has('tmap-svg') ? getJSON('static/data/taskmap.json').catch(() => null) : null,
    has('tmap-svg') ? getJSON('static/data/tasks_yam.json').catch(() => null) : null,
  ])
    .then(([data, heroClips, explorer, board, taskMap, yamTasks]) => {
      if (heroClips) buildMosaic(heroClips);
      if (data) {
        // Tasks marked hidden (website_release/hidden_tasks.json) are held back from every view.
        data.total = Object.fromEntries(Object.keys(data.lanes).map(l => [l, data.tasks.filter(t => t.lane === l).length]));
        data.tasks = data.tasks.filter(t => !t.hidden);
        // Tasks page only: the bimanual YAM tasks (website_release/build_tasks_yam.py) join the grid. They are not on the map.
        if (yamTasks) {
          for (const k of ['lanes', 'families', 'policies']) Object.assign(data[k], yamTasks[k]);
          data.tasks.push(...yamTasks.tasks);
        }
        const byId = Object.fromEntries(data.tasks.map(t => [t.id, t]));
        if (has('demo')) buildDemo(data, byId);
        if (has('fw-grid')) buildFrameworks(data, byId);
        if (taskMap) buildTaskMap(data, byId, taskMap); else if (has('map')) $('#map').hidden = true;
        if (has('task-grid')) buildRepository(data, byId);
        if (has('ladder')) buildLadder(byId);
      }
      if (explorer && has('exp-table')) buildExplorer(explorer);
      if (board) getJSON('static/data/leaderboard_yam.json').catch(() => null).then(yam => {
        // The bimanual YAM track has its own tasks, families and stations; the page totals above stay those of the 300 tasks.
        if (yam) board = { ...board, tracks: [...board.tracks, ...yam.tracks], more: yam.rows };
        buildLeaderboard(board, explorer);
      });
    })
    .catch(err => {
      console.error(err);
      if (has('task-grid')) $('#task-grid').innerHTML = '<p class="empty">Could not load task data. Serve this folder over HTTP (e.g. <code>python3 -m http.server</code>) rather than opening the file directly.</p>';
    });

  // ------------------------------------------------------------------ hero mosaic
  function buildMosaic(clips) {
    const m = $('#mosaic');
    if (!clips.length) return;
    const cols = innerWidth < 680 ? 4 : innerWidth < 980 ? 6 : 8;
    const rows = Math.ceil((innerHeight * 1.15) / ((innerWidth * 1.16) / cols)) + 1;
    const n = cols * rows;
    const order = [...clips].sort(() => Math.random() - 0.5);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < n; i++) {
      const tile = document.createElement('div');
      tile.className = 'tile';
      const v = document.createElement('video');
      Object.assign(v, { muted: true, loop: true, playsInline: true, autoplay: !reduceMotion, preload: 'auto' });
      v.setAttribute('muted', '');
      v.src = order[i % order.length];
      // Stagger start times so the repeats don't play in lockstep.
      v.addEventListener('loadedmetadata', () => { v.currentTime = Math.random() * (v.duration || 1); }, { once: true });
      tile.appendChild(v);
      frag.appendChild(tile);
    }
    m.appendChild(frag);
    requestAnimationFrame(() => m.classList.add('ready'));
    new IntersectionObserver(([e]) => $$('video', m).forEach(v => (e.isIntersecting && !reduceMotion ? v.play().catch(() => {}) : v.pause())))
      .observe(hero);
  }

  // ------------------------------------------------------------------ shared bits
  const famName = (data, f) => data.families[f];
  // A bare id names the DROID-setup policy; LIBERO tasks look up "<id>@libero" first.
  const polName = (data, p, lane) => data.policies[p + '@' + lane] || data.policies[p] || p;

  function clipFigure(data, t, kind, opts = {}) {
    const c = t.clips[kind];
    if (!c) return '';
    const ok = kind === 'success';
    return `<figure class="shot ${opts.cls || ''}">
      <video data-src="${c.src}" muted loop playsinline preload="none" poster="static/img/tasks/${t.id}/initial.jpg"></video>
      <figcaption>Rollout</figcaption>
      <div class="meta"><span><span class="${ok ? 'pill-ok' : 'pill-no'}">${ok ? 'Success' : 'Failure'}</span>&nbsp; ${esc(polName(data, c.policy, t.lane))}</span>
      ${c.speed > 1.05 ? `<span class="speed">${c.speed.toFixed(1)}×</span>` : ''}</div>
    </figure>`;
  }

  // ------------------------------------------------------------------ example generations
  const DEMO = ['K065', 'B032', 'L061', 'K057', 'B040', 'L057'];
  function buildDemo(data, byId) {
    const tabs = $('#demo-tabs');
    const body = $('#demo-body');
    const list = DEMO.map(id => byId[id]).filter(Boolean);
    tabs.innerHTML = list.map((t, i) => `<button class="demo-tab" role="tab" aria-selected="${i === 0}" data-id="${t.id}" style="--c:${LANE_COLOR[t.lane]}"><span class="lane-dot"></span>${esc(t.instruction)}</button>`).join('');
    let typing;
    const show = id => {
      const t = byId[id];
      $$('.demo-tab', tabs).forEach(b => b.setAttribute('aria-selected', b.dataset.id === id));
      const kind = t.clips.success ? 'success' : 'failure';
      body.innerHTML = `
        <div class="demo-text">
          <div><div class="field-l">Request <span class="lane-dot" style="--c:${LANE_COLOR[t.lane]}"></span>${esc(data.lanes[t.lane].label)}</div><p class="prompt" id="demo-prompt"></p></div>
          <div><div class="field-l">Policy instruction</div><span class="instr">${esc(t.instruction)}</span></div>
          <div><div class="field-l">Generated success predicate G</div><p class="crit">${esc(t.criterion)}</p></div>
          <div><div class="field-l">Validation</div><div class="checks">${['compiles', 'runs in sim', 'settles stably', 'collision-free', 'IK-reachable', 'G(initial) = 0', 'G(goal) = 1'].map(c => `<span class="check">${c}</span>`).join('')}</div></div>
        </div>
        <div class="demo-media">
          <div class="pair">
            <figure class="shot"><img src="static/img/tasks/${t.id}/initial.jpg" alt="Initial state of ${esc(t.id)}"><figcaption>Initial state</figcaption></figure>
            <figure class="shot"><img src="static/img/tasks/${t.id}/goal.jpg" alt="Verified goal state of ${esc(t.id)}"><figcaption>Verified goal</figcaption></figure>
          </div>
          ${clipFigure(data, t, kind, { cls: 'shot-wide' })}
        </div>`;
      watchVideos(body);
      const p = $('#demo-prompt');
      const text = t.prompt.charAt(0).toUpperCase() + t.prompt.slice(1);
      clearInterval(typing);
      if (reduceMotion) { p.textContent = `“${text}”`; return; }
      let i = 0;
      p.innerHTML = '“<span class="caret"></span>';
      typing = setInterval(() => {
        i = Math.min(text.length, i + 2);
        p.innerHTML = '“' + esc(text.slice(0, i)) + (i < text.length ? '<span class="caret"></span>' : '”');
        if (i >= text.length) clearInterval(typing);
      }, 18);
    };
    tabs.addEventListener('click', e => { const b = e.target.closest('.demo-tab'); if (b) show(b.dataset.id); });
    show(list[0].id);
  }

  // ------------------------------------------------------------------ frameworks
  const FW = [
    { lane: 'kitchen', name: 'MolmoSpaces', sub: 'Kitchen', hero: 'K004', strip: ['K065', 'K057', 'K091', 'K020'],
      text: 'Procedurally generated kitchens with articulated fixtures. RoboCommons uses the framework\'s own occupancy-map robot placement and inverse-kinematics reachability checks.' },
    { lane: 'libero', name: 'LIBERO', sub: 'Tabletop & kitchen scenes', hero: 'L061', strip: ['L009', 'L039', 'L057', 'L079'],
      text: 'Tasks compile to native BDDL scene definitions and run in the standard LIBERO and robosuite evaluation loop.' },
    { lane: 'blocks', name: 'RoboEval', sub: 'Blocks', hero: 'B061', strip: ['B032', 'B015', 'B097', 'B040'],
      text: 'A structured tabletop with colored and numbered cubes and goal patches, suited to precise spatial and semantic predicates.' },
  ];
  function buildFrameworks(data, byId) {
    const lanePolicies = l => [...new Set(data.tasks.filter(t => t.lane === l).flatMap(t => Object.keys(t.rates)))];
    $('#fw-grid').innerHTML = FW.map(f => {
      const t = byId[f.hero];
      const c = t.clips.success || t.clips.failure;
      const pols = lanePolicies(f.lane);
      const n = data.total[f.lane];
      return `<article class="fw reveal">
        <div class="fw-media"><video data-src="${c.src}" poster="static/img/tasks/${t.id}/initial.jpg" muted loop playsinline preload="none"></video>
          <span class="badge">“${esc(t.instruction)}”</span></div>
        <div class="fw-body">
          <h3><span class="lane-dot" style="--c:${LANE_COLOR[f.lane]}"></span>${f.name} <span class="muted" style="font-size:15px;font-weight:500">${f.sub}</span></h3>
          <p>${f.text}</p>
          <div class="fw-meta"><span>${n} tasks</span><span>${pols.length} policies</span>${pols.length <= 6 ? pols.map(p => `<span>${esc(polName(data, p, f.lane))}</span>`).join('') : ''}</div>
        </div>
        <div class="fw-strip">${f.strip.map(id => `<img src="static/img/tasks/${id}/goal.jpg" alt="Goal render of ${id}" loading="lazy">`).join('')}</div>
      </article>`;
    }).join('');
    $$('#fw-grid .reveal').forEach(el => revealObserver.observe(el));
    watchVideos($('#fw-grid'));
  }

  // ------------------------------------------------------------------ repository
  function buildRepository(data, byId) {
    // Without the toolbar this is the home page's preview: one screenful, linking to the Tasks page.
    const preview = !has('toolbar');
    const state = { lane: 'all', family: 'all', q: '', sort: 'featured', shown: preview ? 8 : 24 };
    const laneChips = $('#lane-chips');
    const famChips = $('#family-chips');
    const grid = $('#task-grid');
    const more = $('#more');

    const countBy = (key, val) => data.tasks.filter(t => t[key] === val).length;
    if (!preview) laneChips.innerHTML = `<button class="chip" data-lane="all" aria-pressed="true">All frameworks <small>${data.tasks.length}</small></button>` +
      Object.entries(data.lanes).map(([k, l]) => `<button class="chip" data-lane="${k}" aria-pressed="false"><span class="lane-dot" style="--c:${LANE_COLOR[k]}"></span>${esc(l.label)} <small>${countBy('lane', k)}</small></button>`).join('');
    if (!preview) famChips.innerHTML = `<button class="chip" data-family="all" aria-pressed="true">All families</button>` +
      Object.entries(data.families).map(([k, n]) => `<button class="chip" data-family="${k}" aria-pressed="false">${esc(n)}</button>`).join('');

    const filtered = () => {
      const q = state.q.trim().toLowerCase();
      let list = data.tasks.filter(t => (state.lane === 'all' || t.lane === state.lane) &&
        (state.family === 'all' || t.family === state.family) &&
        (!q || (t.instruction + ' ' + t.prompt + ' ' + t.id).toLowerCase().includes(q)));
      if (state.sort === 'featured') list = featured(list);
      if (state.sort === 'best') list = [...list].sort((a, b) => b.overall - a.overall);
      if (state.sort === 'worst') list = [...list].sort((a, b) => a.overall - b.overall);
      return list;
    };

    // Featured: tasks some policy solves first, then the rest; frameworks and families interleaved.
    const featured = list => {
      const rank = t => (t.clips.success ? 0 : 1);
      const buckets = {};
      for (const t of [...list].sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id))) {
        const k = rank(t) + t.lane;
        (buckets[k] = buckets[k] || []).push(t);
      }
      const out = [];
      for (const r of [0, 1]) {
        const lanes = ['kitchen', 'libero', 'blocks', 'yam'].map(l => buckets[r + l] || []);
        // spread families inside each lane so neighbors differ
        lanes.forEach((arr, i) => { lanes[i] = arr.sort((a, b) => (a.id.slice(1) % 7) - (b.id.slice(1) % 7) || a.id.localeCompare(b.id)); });
        while (lanes.some(a => a.length)) lanes.forEach(a => a.length && out.push(a.shift()));
      }
      return out;
    };

    const card = t => {
      const rates = Object.entries(t.rates);
      const clip = t.clips.success || t.clips.failure;
      return `<button class="task" type="button" data-id="${t.id}" aria-label="${esc(t.id)}: ${esc(t.instruction)}">
        <div class="task-media">
          <img src="static/img/tasks/${t.id}/goal.jpg" alt="" loading="lazy">
          ${clip ? `<video data-hover="${clip.src}" muted loop playsinline preload="none"></video>` : ''}
          <span class="task-id"><span class="lane-dot" style="--c:${LANE_COLOR[t.lane]}"></span>${t.id}</span>
          <span class="task-fam">${esc(famName(data, t.family))}</span>
          ${t.caveat ? '<span class="task-caveat" title="See note">!</span>' : ''}
        </div>
        <div class="task-body">
          <p class="task-instr">${esc(t.instruction)}</p>
          <div class="task-rates${rates.length > 16 ? ' many' : ''}" aria-hidden="true">${rates.map(([p, [s, n]]) => `<i class="${s ? 'hit' : ''}" style="height:${Math.max(8, pct(s, n))}%" title="${esc(polName(data, p, t.lane))}: ${s}/${n}"></i>`).join('')}</div>
          <div class="task-foot"><span>${rates.length} policies</span><span>overall <b>${fmt(100 * t.overall)}%</b></span></div>
        </div>
      </button>`;
    };

    const render = () => {
      const list = filtered();
      grid.innerHTML = list.length ? list.slice(0, state.shown).map(card).join('') : '<p class="empty">No tasks match these filters.</p>';
      if (mapFilter) mapFilter(new Set(list.map(t => t.id)), list.length === data.tasks.length);
      if (preview) return;
      $('#task-count').textContent = `${list.length} task${list.length === 1 ? '' : 's'}`;
      more.hidden = list.length <= state.shown;
      more.textContent = `Show more tasks (${list.length - state.shown} remaining)`;
    };

    const press = (box, attr, val) => $$('.chip', box).forEach(c => c.setAttribute('aria-pressed', c.dataset[attr] === val));
    if (!preview) {
    laneChips.addEventListener('click', e => { const c = e.target.closest('.chip'); if (!c) return; state.lane = c.dataset.lane; state.shown = 24; press(laneChips, 'lane', state.lane); render(); });
    famChips.addEventListener('click', e => { const c = e.target.closest('.chip'); if (!c) return; state.family = c.dataset.family; state.shown = 24; press(famChips, 'family', state.family); render(); });
    let qTimer;
    $('#search').addEventListener('input', e => { clearTimeout(qTimer); qTimer = setTimeout(() => { state.q = e.target.value; state.shown = 24; render(); }, 120); });
    $('#sort').addEventListener('change', e => { state.sort = e.target.value; render(); });
    more.addEventListener('click', () => { state.shown += 24; render(); });
    }

    // hover-to-play
    grid.addEventListener('pointerover', e => {
      const c = e.target.closest('.task');
      if (!c || c.classList.contains('playing')) return;
      const v = $('video', c);
      if (!v) return;
      if (!v.src) v.src = v.dataset.hover;
      v.play().then(() => c.classList.add('playing')).catch(() => {});
    });
    grid.addEventListener('pointerout', e => {
      const c = e.target.closest('.task');
      if (!c || c.contains(e.relatedTarget)) return;
      c.classList.remove('playing');
      const v = $('video', c);
      if (v) v.pause();
    });
    grid.addEventListener('click', e => { const c = e.target.closest('.task'); if (c) openTask(data, byId, c.dataset.id); });

    render();
    // On the Tasks page a task is addressable: tasks.html#K065 opens that task.
    if (!preview) {
      linkTasks = true;
      const fromHash = () => { const id = location.hash.slice(1).toUpperCase(); if (byId[id]) openTask(data, byId, id); };
      addEventListener('hashchange', fromHash);
      fromHash();
    }
  }

  // ------------------------------------------------------------------ task map (Tasks page)
  // Every task as a dot, laid out from a text embedding of its instruction and generator request
  // (website_release/build_taskmap.py). The layout is a picture; the neighbour lists are exact.
  let mapFilter = null;
  function buildTaskMap(data, byId, map) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = $('#tmap-svg'), stage = $('#tmap-stage'), side = $('#tmap-side'), legend = $('#tmap-legend');
    const LANE = { blocks: '#338ced', kitchen: '#e76624', libero: '#00a888' };
    const RATE = [[0, '#4a5d6c', '0% (no policy solves it)'], [10, '#2370cd', 'under 10%'], [25, '#6aabf1', '10–25%'], [101, '#cce3fd', '25%+']];
    const rateBin = t => { const v = 100 * t.overall; return v === 0 ? 0 : RATE.findIndex(b => v < b[0]); };
    const ids = Object.keys(map.tasks).filter(id => byId[id]);
    const P = map.tasks;
    const state = { color: 'lane', hover: null, pin: null, focus: null, live: null };
    const el = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };

    const gEdge = el('g', { class: 'tm-edges' }), gHot = el('g', { class: 'tm-hot' }), gDot = el('g', { class: 'tm-dots' }), gLab = el('g', { class: 'tm-labels' }), gTag = el('g', { class: 'tm-tag' });
    svg.append(gEdge, gLab, gHot, gDot, gTag);
    // background web: every task joined to its three nearest neighbours
    const seen = new Set(), edges = [];
    for (const id of ids) for (const [nb] of P[id].nn.slice(0, 3)) {
      const k = id < nb ? id + nb : nb + id;
      if (seen.has(k) || !P[nb] || !byId[nb]) continue;
      seen.add(k);
      const ln = el('line', {}); gEdge.append(ln); edges.push([id, nb, ln]);
    }
    const dots = {};
    for (const id of ids) { const c = el('circle', { r: 4.5 }); gDot.append(c); dots[id] = c; }
    const labels = (map.labels || []).map(l => { const t = el('text', {}); t.textContent = l.text; gLab.append(t); return [l, t]; });
    const tag = el('text', {}); gTag.append(tag);

    let W = 0, H = 0, pos = {};
    // View transform: zoom k about the stage, pan (tx, ty). Dots keep their size; only positions scale.
    const view = { k: 1, tx: 0, ty: 0 };
    const KMAX = 8;
    let pad = 26;
    const place = () => {
      const { k, tx, ty } = view;
      const X = u => (pad + u * (W - 2 * pad)) * k + tx, Y = v => (pad + v * (H - 2 * pad)) * k + ty;
      for (const id of ids) {
        pos[id] = [X(P[id].x), Y(P[id].y)];
        dots[id].setAttribute('cx', pos[id][0]); dots[id].setAttribute('cy', pos[id][1]);
      }
      for (const [a, b, ln] of edges) { ln.setAttribute('x1', pos[a][0]); ln.setAttribute('y1', pos[a][1]); ln.setAttribute('x2', pos[b][0]); ln.setAttribute('y2', pos[b][1]); }
      for (const [l, t] of labels) { t.setAttribute('x', X(l.x)); t.setAttribute('y', Y(l.y)); }
      stage.classList.toggle('zoomed', k > 1.001);
      const zo = $('#tmap-zoom [data-z="out"]'), zr = $('#tmap-zoom [data-z="reset"]'), zi = $('#tmap-zoom [data-z="in"]');
      if (zo) { zo.disabled = zr.disabled = k <= 1.001; zi.disabled = k >= KMAX - .001; }
      paintActive();
    };
    // Zoom to k keeping the stage point (cx, cy) fixed, then keep the map inside the stage.
    const zoomTo = (k, cx = W / 2, cy = H / 2) => {
      k = Math.max(1, Math.min(KMAX, k));
      view.tx = cx - (cx - view.tx) * (k / view.k); view.ty = cy - (cy - view.ty) * (k / view.k); view.k = k;
      clampView(); place();
    };
    const clampView = () => {
      view.tx = Math.min(0, Math.max(W - W * view.k, view.tx));
      view.ty = Math.min(0, Math.max(H - H * view.k, view.ty));
    };
    const layout = () => {
      const w = stage.clientWidth; if (!w) return;
      const h = Math.round(Math.max(380, Math.min(760, w / 1.42, innerHeight - 150)));
      if (W) { view.tx *= w / W; view.ty *= h / H; }
      W = w; H = h;
      pad = W < 520 ? 14 : 30;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.style.height = H + 'px';
      const r = W < 520 ? 3.2 : 4.5;
      for (const id of ids) dots[id].setAttribute('r', r);
      gLab.style.display = W < 520 ? 'none' : '';
      clampView(); place();
    };

    const paint = () => {
      for (const id of ids) dots[id].style.fill = state.color === 'lane' ? LANE[byId[id].lane] : RATE[rateBin(byId[id])][1];
      legend.innerHTML = state.color === 'lane'
        ? Object.entries(data.lanes).map(([k, l]) => `<span><i style="background:${LANE[k]}"></i>${esc(l.label)}</span>`).join('')
        : `<span class="tm-ramp-l">Mean success over policies</span>` + RATE.map(b => `<span><i style="background:${b[1]}"></i>${b[2]}</span>`).join('');
    };

    const active = () => state.hover || state.pin;
    let marked = [];
    const paintActive = () => {
      const id = active();
      for (const c of marked) c.classList.remove('on', 'nb', 'focus');
      marked = []; gHot.replaceChildren(); tag.textContent = '';
      svg.classList.toggle('has-active', !!id);
      svg.classList.toggle('has-hover', !!state.hover);
      if (!id || !pos[id]) return;
      dots[id].classList.add('on'); marked.push(dots[id]);
      for (const [nb] of P[id].nn) {
        if (!pos[nb]) continue;
        dots[nb].classList.add('nb'); marked.push(dots[nb]);
        if (nb === state.focus) dots[nb].classList.add('focus');
        gHot.append(el('line', { x1: pos[id][0], y1: pos[id][1], x2: pos[nb][0], y2: pos[nb][1], class: nb === state.focus ? 'focus' : '' }));
      }
      const [x, y] = pos[id];
      tag.textContent = id;
      tag.setAttribute('x', x); tag.setAttribute('y', y < 26 ? y + 22 : y - 12);
      tag.setAttribute('text-anchor', x < 30 ? 'start' : x > W - 30 ? 'end' : 'middle');
    };

    let clipTimer;
    const paintSide = () => {
      const id = active();
      if (id === state.live) return;
      state.live = id; clearTimeout(clipTimer);
      if (!id) { side.innerHTML = '<p class="tm-hint">Hover a dot to preview the task and its nearest neighbours.</p>'; return; }
      const t = byId[id], clip = t.clips.success || t.clips.failure;
      side.innerHTML = `
        <div class="tm-media"><img src="static/img/tasks/${id}/goal.jpg" alt="Goal state of ${id}">${clip ? '<video muted loop playsinline preload="none"></video>' : ''}
          <span class="task-id"><span class="lane-dot" style="--c:${LANE[t.lane]}"></span>${id}</span></div>
        <p class="tm-instr">${esc(t.instruction)}</p>
        <div class="tm-meta"><span>${esc(data.lanes[t.lane].short)}</span><span>${esc(famName(data, t.family))}</span><span>success <b>${fmt(100 * t.overall)}%</b></span>${state.pin === id ? '<span class="tm-pinned">pinned</span>' : ''}</div>
        <button class="tm-open" type="button" data-open="${id}">Open task <span aria-hidden="true">→</span></button>
        <div class="field-l">Most similar tasks</div>
        <div class="tm-nbs">${P[id].nn.filter(([nb]) => byId[nb]).map(([nb, s]) => `<button class="tm-nb" type="button" data-id="${nb}" title="${esc(byId[nb].instruction)}">
          <img src="static/img/tasks/${nb}/goal.jpg" alt="" loading="lazy">
          <span class="tm-nb-t"><b><span class="lane-dot" style="--c:${LANE[byId[nb].lane]}"></span>${nb}</b><span>${esc(byId[nb].instruction)}</span></span>
          <span class="tm-sim" title="Cosine similarity">${s.toFixed(2)}</span></button>`).join('')}</div>`;
      if (clip) clipTimer = setTimeout(() => {
        const v = $('video', side); if (!v) return;
        v.src = clip.src; v.play().then(() => v.classList.add('playing')).catch(() => {});
      }, 450);
    };
    const update = () => { paintActive(); paintSide(); };

    const nearest = e => {
      const b = svg.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
      let best = null, bd = 18 * 18;
      for (const id of ids) {
        if (dots[id].classList.contains('out')) continue;
        const dx = pos[id][0] - x, dy = pos[id][1] - y, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = id; }
      }
      return best;
    };
    // Drag pans once zoomed in; a drag never counts as a click.
    let drag = null, dragged = false;
    svg.addEventListener('pointerdown', e => {
      dragged = false;
      if (view.k <= 1.001 || e.button) return;
      drag = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty };
    });
    svg.addEventListener('pointermove', e => {
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!dragged && dx * dx + dy * dy < 16) return;
        if (!dragged) { dragged = true; svg.setPointerCapture(e.pointerId); stage.classList.add('dragging'); }
        view.tx = drag.tx + dx; view.ty = drag.ty + dy; clampView(); place();
        return;
      }
      if (e.pointerType === 'touch') return;
      const id = nearest(e);
      svg.style.cursor = id ? 'pointer' : '';
      if (id !== state.hover) { state.hover = id; state.focus = null; update(); }
    });
    const endDrag = () => { drag = null; stage.classList.remove('dragging'); };
    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', endDrag);
    svg.addEventListener('pointerleave', () => { if (state.hover && !drag) { state.hover = null; update(); } });
    svg.addEventListener('click', e => {
      if (dragged) { dragged = false; return; }
      const id = nearest(e);
      if (!id) return;
      state.pin = id; state.hover = null; state.live = null; update();
    });
    // Zoom: the buttons, double-click, pinch on a trackpad, or Ctrl/⌘ + wheel. A plain wheel still scrolls the page.
    const at = e => { const b = svg.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    let hintTimer;
    svg.addEventListener('wheel', e => {
      if (!e.ctrlKey && !e.metaKey) {
        stage.classList.add('hint'); clearTimeout(hintTimer); hintTimer = setTimeout(() => stage.classList.remove('hint'), 1400);
        return;
      }
      e.preventDefault();
      zoomTo(view.k * Math.exp(-e.deltaY * (e.deltaMode ? .05 : .01)), ...at(e));
    }, { passive: false });
    svg.addEventListener('dblclick', e => { e.preventDefault(); zoomTo(view.k * (e.shiftKey ? .5 : 2), ...at(e)); });
    $('#tmap-zoom').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.z === 'reset') { view.k = 1; view.tx = view.ty = 0; place(); }
      else zoomTo(view.k * (b.dataset.z === 'in' ? 1.6 : 1 / 1.6));
    });
    // Two-finger pinch on touch screens.
    const touches = new Map(); let pinch = null;
    svg.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch') return;
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), k: view.k }; drag = null; }
    });
    svg.addEventListener('pointermove', e => {
      if (!touches.has(e.pointerId)) return;
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (!pinch || touches.size < 2) return;
      const [a, b] = [...touches.values()], r = svg.getBoundingClientRect();
      dragged = true;
      zoomTo(pinch.k * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top);
    });
    const endTouch = e => { touches.delete(e.pointerId); if (touches.size < 2) pinch = null; };
    svg.addEventListener('pointerup', endTouch);
    svg.addEventListener('pointercancel', endTouch);
    side.addEventListener('click', e => {
      const o = e.target.closest('[data-open]');
      if (o) return openTask(data, byId, o.dataset.open);
      const b = e.target.closest('.tm-nb');
      if (b) { state.pin = b.dataset.id; state.hover = null; state.focus = null; update(); }
    });
    const focusNb = e => { const b = e.target.closest('.tm-nb'); const f = b ? b.dataset.id : null; if (f !== state.focus) { state.focus = f; paintActive(); } };
    side.addEventListener('pointerover', focusNb);
    side.addEventListener('focusin', focusNb);
    side.addEventListener('pointerleave', () => { if (state.focus) { state.focus = null; paintActive(); } });

    $('#tmap-color').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      state.color = b.dataset.c;
      $$('#tmap-color button').forEach(x => x.setAttribute('aria-selected', x === b));
      paint();
    });
    // The grid's filters dim the tasks they exclude.
    mapFilter = (keep, all) => {
      for (const id of ids) dots[id].classList.toggle('out', !all && !keep.has(id));
      for (const [a, b, ln] of edges) ln.classList.toggle('out', !all && !(keep.has(a) && keep.has(b)));
    };

    $('#tmap-cap').innerHTML = `Positions are a 2-D projection of text embeddings (${esc(map.model.split('/').pop())}) of each task's instruction and generator request, so distances on the map are approximate. The “most similar” lists use cosine similarity in the full embedding space. The bimanual YAM tasks are in the grid below but not on this map.`;
    state.pin = ['K065', 'L054', ids[0]].find(id => P[id]);
    paint(); layout(); paintSide();
    new ResizeObserver(layout).observe(stage);
  }

  // ------------------------------------------------------------------ task modal
  const modal = $('#modal');
  let linkTasks = false;
  if (modal) {
    $('#modal-x').addEventListener('click', () => modal.close());
    modal.addEventListener('click', e => { if (e.target === modal) modal.close(); });
    modal.addEventListener('close', () => {
      $$('video', modal).forEach(v => v.pause());
      if (linkTasks) history.replaceState(null, '', location.pathname + location.search);
    });
  }

  // Every rollout of every leaderboard policy lives in a public dataset, not in this repo. A task's
  // index (index/<ID>.json) lists, per policy, one video holding all its episodes back to back and
  // each episode's [start s, end s, success]. Fetched when a task is opened; the section stays
  // hidden if the dataset cannot be reached or has nothing for the task.
  const ROLLOUTS = 'https://huggingface.co/datasets/helen9975/robocommons-rollouts/resolve/main/';
  let rollPolicies = null;
  const rollCache = {};
  const yamNames = {};
  // YAM tasks (Y...) keep their index in this site; the videos are in the YAM dataset, one entry per policy and station.
  const rollIndex = id => (rollCache[id] = rollCache[id] || Promise.all(id[0] === 'Y' ? [
    fetch('static/data/yam_rollouts/' + id + '.json').then(r => (r.ok ? r.json() : null)),
    (yamNames.p = yamNames.p || fetch('static/data/yam_rollouts/policies.json').then(r => (r.ok ? r.json() : {})).catch(() => ({}))),
  ] : [
    fetch(ROLLOUTS + 'index/' + id + '.json').then(r => (r.ok ? r.json() : null)),
    (rollPolicies = rollPolicies || fetch(ROLLOUTS + 'index/policies.json').then(r => (r.ok ? r.json() : {})).catch(() => ({}))),
  ]).then(([ix, names]) => (ix ? { ix, names } : null)).catch(() => null));

  function mountRollouts(data, t, box) {
    rollIndex(t.id).then(res => {
      if (!res || !box.isConnected) return;
      const { ix, names } = res;
      const name = p => (names[p] && names[p].name) || polName(data, p, t.lane);
      const pols = Object.entries(ix.policies).filter(([, c]) => c.file && c.episodes.some(e => e[0] !== null))
        .sort((a, b) => b[1].succ / b[1].eps - a[1].succ / a[1].eps || name(a[0]).localeCompare(name(b[0])));
      if (!pols.length) return;
      // Policies that are on the leaderboard but not in the paper get a row in "Success by policy" too.
      const rows = $('.rate-rows', box.closest('.m-body'));
      if (rows) pols.filter(([p]) => !t.rates[p] && !t.rates[p.split('@')[0]]).forEach(([p, c]) => rows.insertAdjacentHTML('beforeend',
        `<div class="rate-row"><span title="${esc(name(p))}">${esc(name(p))}</span><span class="bar"><i style="width:${pct(c.succ, c.eps)}%"></i></span><span class="v">${c.succ}/${c.eps}</span></div>`));
      const st = { p: pols[0][0], e: 0 };
      box.hidden = false;
      box.innerHTML = `<div class="field-l">All rollouts <span class="roll-n">${t.lane === 'yam' ? pols.length / 2 + ' policies on two stations' : `${pols.length} ${pols.length === 1 ? 'policy' : 'policies'}`}</span></div>
        <label class="roll-pick"><span class="sr-only">Policy</span><select>${pols.map(([p, c]) => `<option value="${p}">${esc(name(p))} · ${c.succ}/${c.eps}</option>`).join('')}</select></label>
        <div class="roll-eps" role="group" aria-label="Episode"></div>
        <figure class="${t.lane === 'yam' ? 'roll-yam' : 'shot shot-wide roll-shot'}"><video muted playsinline controls preload="metadata"></video></figure>
        <div class="roll-cap"></div>`;
      const video = $('video', box), eps = $('.roll-eps', box), cap = $('.roll-cap', box);
      const cell = () => ix.policies[st.p];
      const seg = () => cell().episodes[st.e];
      const show = () => {
        const c = cell();
        if (seg()[0] === null) st.e = c.episodes.findIndex(e => e[0] !== null);
        eps.innerHTML = c.episodes.map((e, i) => `<button type="button" data-e="${i}" class="${e[2] ? 'ok' : 'no'}" aria-pressed="${i === st.e}" ${e[0] === null ? 'disabled' : ''} title="Episode ${i + 1}: ${e[2] ? 'success' : 'failure'}${e[0] === null ? ' (no video)' : ''}">${i + 1}</button>`).join('');
        const [t0, , ok] = seg();
        const url = (t.lane === 'yam' ? YAM_ROLLOUTS : ROLLOUTS) + c.file;
        const go = () => { video.currentTime = t0 + 0.01; video.play().catch(() => {}); };
        if (video.dataset.url !== url) { video.dataset.url = url; video.src = url; video.addEventListener('loadedmetadata', go, { once: true }); } else go();
        cap.innerHTML = `<span class="${ok ? 'pill-ok' : 'pill-no'}">${ok ? 'Success' : 'Failure'}</span> Episode ${st.e + 1} of ${c.episodes.length} · ${esc(c.view)} camera${t.lane === 'yam' ? 's' : ''} · ${esc(seg()[3] > 1.08 ? seg()[3].toFixed(1) + '× speed' : c.speed || 'real time')}`;
      };
      // Stay inside the chosen episode: at its end, loop back to its start.
      video.addEventListener('timeupdate', () => { const [t0, t1] = seg(); if (t0 !== null && (video.currentTime >= t1 - 0.05 || video.currentTime < t0 - 0.5)) video.currentTime = t0 + 0.01; });
      $('select', box).addEventListener('change', e => { st.p = e.target.value; st.e = 0; show(); });
      eps.addEventListener('click', e => { const b = e.target.closest('button[data-e]'); if (b) { st.e = +b.dataset.e; show(); } });
      show();
    });
  }

  // YAM track: one index per policy (index/<policy>.json: station -> task -> file and episodes), shown in the
  // policy's details on the leaderboard. `st` keeps the choice while the table is re-rendered.
  const YAM_ROLLOUTS = 'https://huggingface.co/datasets/RoboCommons/yam-rollouts/resolve/main/';
  const YAM_STATION = { abc: 'ABC station', molmoact2: 'MolmoAct2 station', raiden: 'Raiden-Sim' };
  const yamCache = {}, yamPick = {};
  function mountYamRollouts(p, box, st) {
    (yamCache[p] = yamCache[p] || fetch(YAM_ROLLOUTS + 'index/' + p + '.json').then(r => (r.ok ? r.json() : null)).catch(() => null)).then(ix => {
      const stations = ix ? Object.keys(YAM_STATION).filter(k => ix.stations[k]) : [];
      if (!stations.length || !box.isConnected) return;
      if (!stations.includes(st.s)) st.s = stations[0];
      box.hidden = false;
      // The table can be wider than the screen and scrolls sideways; keep the player inside the visible part.
      const wrap = box.closest('.lbt').parentElement, fit = () => { if (box.isConnected) box.style.width = Math.min(860, wrap.clientWidth - (box.getBoundingClientRect().left - wrap.getBoundingClientRect().left + wrap.scrollLeft) - 18) + 'px'; else removeEventListener('resize', fit); };
      fit(); addEventListener('resize', fit);
      box.innerHTML = `<div class="field-l">Rollouts</div>
        <div class="roll-picks"><label class="roll-pick"><span class="sr-only">Station</span><select data-k="s">${stations.map(k => `<option value="${k}">${YAM_STATION[k]}</option>`).join('')}</select></label>
        <label class="roll-pick"><span class="sr-only">Task</span><select data-k="t"></select></label></div>
        <div class="roll-eps" role="group" aria-label="Episode"></div>
        <figure class="roll-yam"><video muted playsinline controls preload="metadata"></video></figure>
        <div class="roll-cap"></div>`;
      const video = $('video', box), eps = $('.roll-eps', box), cap = $('.roll-cap', box), [ss, ts] = $$('select', box);
      const cell = () => ix.stations[st.s][st.t], seg = () => cell().episodes[st.e];
      const tasks = () => {
        const all = Object.entries(ix.stations[st.s]), groups = [...new Set(all.map(([, c]) => c.family))].sort((a, b) => /Sim$/.test(a) - /Sim$/.test(b));
        ts.innerHTML = groups.map(g => `<optgroup label="${esc(g)}">${all.filter(([, c]) => c.family === g).sort((a, b) => b[1].succ / b[1].eps - a[1].succ / a[1].eps).map(([t, c]) => `<option value="${t}">${esc(c.prompt)} · ${c.succ}/${c.eps}</option>`).join('')}</optgroup>`).join('');
        if (!ix.stations[st.s][st.t]) { st.t = ts.options[0].value; st.e = 0; }
        ss.value = st.s; ts.value = st.t;
      };
      const show = play => {
        const c = cell(), [t0, , ok, sp] = seg(), url = YAM_ROLLOUTS + c.file;
        eps.innerHTML = c.episodes.map((e, i) => `<button type="button" data-e="${i}" class="${e[2] ? 'ok' : 'no'}" aria-pressed="${i === st.e}" title="Episode ${i + 1}: ${e[2] ? 'success' : 'failure'}">${i + 1}</button>`).join('');
        const go = () => { video.currentTime = t0 + 0.01; if (play) video.play().catch(() => {}); };
        if (video.dataset.url !== url) { video.dataset.url = url; video.src = url; video.onloadedmetadata = () => { video.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`; go(); }; } else go();
        cap.innerHTML = `<span class="${ok ? 'pill-ok' : 'pill-no'}">${ok ? 'Success' : 'Failure'}</span> Episode ${st.e + 1} of ${c.episodes.length} · “${esc(c.prompt)}” · overhead and wrist cameras · ${Math.abs(sp - 1) < 0.08 ? 'real time' : sp.toFixed(1) + '× speed'}`;
      };
      video.addEventListener('timeupdate', () => { const [t0, t1] = seg(); if (video.currentTime >= t1 - 0.05 || video.currentTime < t0 - 0.5) video.currentTime = t0 + 0.01; });
      ss.addEventListener('change', () => { st.s = ss.value; tasks(); st.e = 0; show(true); });
      ts.addEventListener('change', () => { st.t = ts.value; st.e = 0; show(true); });
      eps.addEventListener('click', e => { const b = e.target.closest('button[data-e]'); if (b) { st.e = +b.dataset.e; show(true); } });
      tasks(); show(false);
    });
  }

  function openTask(data, byId, id) {
    const t = byId[id];
    const rates = Object.entries(t.rates).sort((a, b) => pct(b[1][0], b[1][1]) - pct(a[1][0], a[1][1]));
    const sibs = t.members.filter(m => byId[m]);
    $('#modal-body').innerHTML = `
      <div class="m-media">
        <figure class="shot"><img src="static/img/tasks/${t.id}/initial.jpg" alt="Initial state"><figcaption>Initial state</figcaption></figure>
        <figure class="shot"><img src="static/img/tasks/${t.id}/goal.jpg" alt="Verified goal"><figcaption>Verified goal</figcaption></figure>
      </div>
      <div class="m-body">
        <div>
          <div class="m-tags">
            <span class="m-tag"><span class="lane-dot" style="--c:${LANE_COLOR[t.lane]}"></span>${esc(data.lanes[t.lane].label)}</span>
            <span class="m-tag">${esc(famName(data, t.family))}</span>
            <span class="m-tag" style="font-family:var(--mono)">${t.id}</span>
          </div>
          <h3 id="m-title">${esc(t.instruction)}</h3>
          ${t.prompt ? `<div class="m-sec"><div class="field-l">Generator request</div><p class="m-prompt">“${esc(t.prompt)}”</p></div>` : ''}
          ${t.judge ? `<div class="m-sec"><div class="field-l">Success test</div><p class="crit">${esc(t.judge)}</p></div>`
            : t.criterion ? `<div class="m-sec"><div class="field-l">Success predicate</div><p class="crit">${esc(t.criterion)}</p></div>` : ''}
          ${t.repair && t.repair.length ? `<details class="m-sec m-repair"><summary class="field-l">How this task was repaired · ${t.repair.length} ${t.repair.length === 1 ? 'change' : 'changes'}</summary><ul>${t.repair.map(c => `<li>${esc(c)}</li>`).join('')}</ul></details>` : ''}
          ${t.assets ? `<div class="m-sec"><div class="field-l">Assets</div><p>${esc(t.assets)}</p></div>` : ''}
          ${t.caveat ? `<p class="m-caveat"><b>Note.</b> ${esc(t.caveat)}</p>` : ''}
        </div>
        <div>
          <div class="field-l">Success by policy</div>
          <div class="rate-rows">${rates.map(([p, [s, n]]) => `<div class="rate-row"><span title="${esc(polName(data, p, t.lane))}">${esc(polName(data, p, t.lane))}</span><span class="bar"><i style="width:0" data-w="${pct(s, n)}"></i></span><span class="v">${s}/${n}</span></div>`).join('')}</div>
          <div class="m-sec"><div class="field-l">Rollouts</div><div class="m-videos">${clipFigure(data, t, 'success', { cls: 'shot-wide' })}${clipFigure(data, t, 'failure', { cls: 'shot-wide' })}</div></div>
          <div class="m-sec roll" id="m-roll" hidden></div>
          ${sibs.length > 1 ? `<div class="m-sec"><div class="field-l">Linked variations · ${esc(t.probe)}</div><div class="siblings">${sibs.map(m => {
            const s = byId[m];
            return `<button class="sib ${m === t.id ? 'cur' : ''}" type="button" data-id="${m}"><img src="static/img/tasks/${m}/goal.jpg" alt="" loading="lazy"><span><b>${m}</b>${fmt(100 * s.overall)}%</span></button>`;
          }).join('')}</div></div>` : ''}
        </div>
      </div>`;
    $$('.sib', modal).forEach(b => b.addEventListener('click', () => openTask(data, byId, b.dataset.id)));
    if (linkTasks) history.replaceState(null, '', '#' + t.id);
    if (!modal.open) modal.showModal();
    $('.modal-card', modal).scrollTop = 0;
    $$('video[data-src]', modal).forEach(v => { v.src = v.dataset.src; v.play().catch(() => {}); });
    mountRollouts(data, t, $('#m-roll'));
    requestAnimationFrame(() => requestAnimationFrame(() => $$('.rate-row i', modal).forEach(i => (i.style.width = i.dataset.w + '%'))));
  }

  // ------------------------------------------------------------------ results table on the home page (Table II)
  // Compact: a cell opens the Leaderboard page on that framework, policy and family.
  function buildExplorer(ex) {
    const state = { domain: 'blocks' };
    const tabs = $('#exp-domains');
    const table = $('#exp-table');
    const cap = table.querySelector('caption').outerHTML;
    tabs.innerHTML = ex.domains.map(d => `<button role="tab" data-d="${d.id}" aria-selected="${d.id === state.domain}"><span class="lane-dot" style="--c:${LANE_COLOR[d.id]}"></span>${esc(d.label)}</button>`).join('');
    const renderTable = () => {
      const d = ex.domains.find(x => x.id === state.domain);
      const max = Math.max(...d.policies.flatMap(p => p.values.slice(0, 5).map(v => v.rate)), 1);
      table.innerHTML = cap + `<thead><tr><th></th>${ex.families.map(f => `<th>${esc(f)}</th>`).join('')}</tr></thead><tbody>` +
        d.policies.map(p => `<tr><th class="pol" scope="row">${esc(p.label)}</th>${p.values.map((v, fi) => {
          const w = Math.min(1, Math.sqrt(v.rate / max)) * 0.92;
          return `<td class="${fi === 5 ? 'overall' : ''}"><button type="button" data-p="${p.id}" data-f="${fi}" style="--v:${w.toFixed(3)}" class="${w > 0.55 ? 'dark-ink' : ''}" aria-label="${esc(p.label)}, ${esc(ex.families[fi])}: ${v.rate}% ± ${v.se}">${v.rate.toFixed(1)}<small>± ${v.se.toFixed(1)}</small></button></td>`;
        }).join('')}</tr>`).join('') + '</tbody>';
    };
    tabs.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      state.domain = b.dataset.d;
      $$('button', tabs).forEach(x => x.setAttribute('aria-selected', x === b));
      renderTable();
    });
    table.addEventListener('click', e => {
      const b = e.target.closest('button[data-p]');
      if (b) location.href = `leaderboard.html#${state.domain}/${b.dataset.p}/${b.dataset.f}`;
    });
    renderTable();
  }

  // ------------------------------------------------------------------ leaderboard page
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // Data: static/data/leaderboard.json, written by website_release/build_leaderboard.py (policy
  // names, types, affiliations, logos and every score live there). explorer.json supplies the
  // example rollouts, which exist only for the paper's policies.
  const TYPE_NAME = { VLA: 'Vision-language-action model', WAM: 'World action model', Agent: 'Agent: a language model driving the robot, alone or with planning tools' };
  const FW_COLOR = { kitchen: LANE_COLOR.kitchen, blocks: LANE_COLOR.blocks, libero: LANE_COLOR.libero, yam_molmoact2: 'var(--blocks)', yam_abc: 'var(--kitchen)' };

  function buildLeaderboard(lb, ex) {
    let FAM = lb.families;                         // the track's families, then Overall (set again by useTrack)
    let OVERALL = FAM.length - 1;
    const state = { track: 'droid', fw: 'all', type: 'all', q: '', sort: 'overall', policy: null, family: null, open: new Set(), cmp: [] };
    const CMP_MAX = 3;                              // the three series colours below are validated as a set
    const CMP_COLOR = ['#338ced', '#e76624', '#00a888'];
    const trackTabs = $('#lb-track'), fwTabs = $('#lb-fw'), typeTabs = $('#lb-type'), table = $('#lb-table'), detail = $('#lb-detail'), sub = $('#lb-sub');
    const trackOf = id => lb.tracks.find(t => t.id === id);
    if ($('#lb-n')) $('#lb-n').textContent = lb.rows.filter(r => r.status !== 'pending').length;
    if ($('#lb-eps') && lb.episodes) $('#lb-eps').textContent = lb.episodes.total.toLocaleString('en-US');
    if (lb.more) lb = { ...lb, rows: [...lb.rows, ...lb.more] };
    const exId = r => r.id.replace('@libero', '');
    const useTrack = () => { FAM = trackOf(state.track).families || lb.families; OVERALL = FAM.length - 1; };
    const nTasks = id => trackOf(state.track).ntasks || 100;

    // #libero, #kitchen, or #blocks/molmoact2/3 (a cell, from the home page table or a shared link).
    const [h0, hp, hf] = location.hash.slice(1).split('/');
    const hTrack = lb.tracks.find(t => t.id === h0 || t.frameworks.some(f => f.id === h0));
    if (hTrack) {
      state.track = hTrack.id; useTrack();
      if (hTrack.frameworks.some(f => f.id === h0) && hTrack.frameworks.length > 1) state.fw = h0;
      const row = lb.rows.find(r => r.track === hTrack.id && exId(r) === hp && r.paper);
      if (row && +hf >= 0 && +hf < FAM.length) { state.policy = row.id; state.family = +hf; if (state.fw === 'all' && hTrack.frameworks.length === 1) state.fw = 'all'; }
    }

    const seg = (box, items, cur, attr) => box.innerHTML = items.map(([v, label, dot]) =>
      `<button type="button" role="tab" data-${attr}="${v}" aria-selected="${v === cur}">${dot ? `<span class="lane-dot" style="--c:${dot}"></span>` : ''}${esc(label)}</button>`).join('');

    // The framework a score cell belongs to: the selected one, or the track's only one.
    const cellFw = () => { const t = trackOf(state.track); return state.fw !== 'all' ? state.fw : t.frameworks.length === 1 ? t.frameworks[0].id : null; };

    // Scores of a row in the current view: [five families..., overall]. Across two frameworks a
    // score is the mean of the two (each framework has 100 tasks), and only if both exist.
    const scores = r => {
      const fw = cellFw();
      if (fw) return r.scores[fw] || null;
      const fws = trackOf(state.track).frameworks.map(f => r.scores[f.id]);
      if (fws.some(v => !v)) return null;
      return FAM.map((_, i) => fws.every(v => v[i]) ? { rate: fws.reduce((a, v) => a + v[i].rate, 0) / fws.length } : null);
    };

    // Elo-style rating of a row in the current view. Across two frameworks it is the mean of the two.
    const rating = r => {
      const fw = cellFw(), R = r.rating || {};
      if (fw) return R[fw] || null;
      const v = trackOf(state.track).frameworks.map(f => R[f.id]);
      if (v.some(x => !x)) return null;
      return { r: Math.round(v.reduce((a, x) => a + x.r, 0) / v.length), se: Math.round(Math.hypot(...v.map(x => x.se)) / v.length) };
    };

    const render = () => {
      useTrack();
      const tr = trackOf(state.track);
      const both = tr.frameworks.length > 1 && state.fw === 'all';
      const fw = cellFw();
      const inTrack = lb.rows.filter(r => r.track === state.track && r.status !== 'pending');
      const types = ['VLA', 'WAM', 'Agent'].filter(t => inTrack.some(r => r.type === t));
      seg(trackTabs, lb.tracks.map(t => [t.id, t.label]), state.track, 'track');
      $('#lb-fw-ctl').hidden = tr.frameworks.length < 2;
      seg(fwTabs, [['all', 'Both'], ...tr.frameworks.map(f => [f.id, f.label, FW_COLOR[f.id]])], state.fw, 'fw');
      seg(typeTabs, [['all', 'All'], ...types.map(t => [t, t])], state.type, 'type');

      // Columns: Overall, then (two-framework view) each framework's overall, then the families.
      const cols = [{ k: 'overall', label: 'Overall', get: v => v[OVERALL] },
        ...(both ? tr.frameworks.map(f => ({ k: 'fw:' + f.id, label: f.label.split(' – ').pop(), dot: FW_COLOR[f.id], get: (v, r) => r.scores[f.id] && r.scores[f.id][OVERALL] })) : []),
        ...FAM.slice(0, OVERALL).map((f, i) => ({ k: 'f' + i, label: f, fam: i, get: v => v[i] }))];
      const byRating = state.sort === 'rating';
      // Sorting by release date reorders the rows (newest first) but keeps the ranks of the Overall column.
      const byRel = state.sort === 'released';
      if (!byRating && !byRel && !cols.some(c => c.k === state.sort)) state.sort = 'overall';
      const sortCol = byRating ? { k: 'rating', label: 'Rating' } : cols.find(c => c.k === (byRel ? 'overall' : state.sort));

      const full = r => r.status === 'complete' || (fw && r.tasks[fw] >= nTasks() - 1);
      const scored = inTrack.map(r => ({ r, v: scores(r) || (fw ? null : FAM.map(() => null)) })).filter(x => x.v);
      const val = x => { if (byRating) { const g = rating(x.r); return g ? g.r : -1e9; } const c = sortCol.get(x.v, x.r); return c ? c.rate : -1; };
      const ranked = scored.filter(x => full(x.r)).sort((a, b) => val(b) - val(a));
      ranked.forEach((x, i) => (x.rank = i + 1));
      const partial = scored.filter(x => !full(x.r)).sort((a, b) => val(b) - val(a));
      if (byRel) [ranked, partial].forEach(l => l.sort((a, b) => (b.r.released || '').localeCompare(a.r.released || '') || val(b) - val(a)));
      const q = state.q.trim().toLowerCase();
      const show = [...ranked, ...partial].filter(x => (state.type === 'all' || x.r.type === state.type) && (!q || (x.r.name + ' ' + x.r.org).toLowerCase().includes(q)));
      const maxOverall = Math.max(...ranked.map(x => (x.v[OVERALL] ? x.v[OVERALL].rate : 0)), 1);

      // Leader strip: the best ranked policy in each column (within the type filter). Selecting one ranks by that column.
      const pool = ranked.filter(x => state.type === 'all' || x.r.type === state.type);
      $('#lb-leaders').style.setProperty('--n', FAM.length);
      $('#lb-leaders').innerHTML = cols.filter(c => !c.k.startsWith('fw:')).map(c => {
        const best = pool.map(x => ({ x, c: c.get(x.v, x.r) })).filter(o => o.c).sort((a, b) => b.c.rate - a.c.rate)[0];
        if (!best) return '';
        const r = best.x.r;
        return `<button type="button" class="lb-leader" data-sort="${c.k}" aria-pressed="${c.k === state.sort}" title="Rank by ${esc(c.label)}">
          <small>${esc(c.label)}</small><b>${best.c.rate.toFixed(1)}<i>%</i></b>
          <span>${r.logo ? `<img class="lb-logo" src="static/img/orgs/${r.logo}.png" alt="" width="18" height="18">` : ''}${esc(r.name)}</span></button>`;
      }).join('');
      renderCompare(cols.filter(c => !c.k.startsWith('fw:')), scored);
      lastGap = [cols.filter(c => !c.k.startsWith('fw:')), pool];
      renderGap(...lastGap);
      renderTime();
      renderEnds(ranked.filter(x => (state.type === 'all' || x.r.type === state.type) && (!q || (x.r.name + ' ' + x.r.org).toLowerCase().includes(q))));
      const max = Math.max(...ranked.flatMap(x => x.v.map(c => (c ? c.rate : 0))), 1);

      const th = c => `<th class="num" aria-sort="${c.k === state.sort ? 'descending' : 'none'}"><button type="button" data-sort="${c.k}" aria-pressed="${c.k === state.sort}" title="Rank by ${esc(c.label)}">${c.dot ? `<span class="lane-dot" style="--c:${c.dot}"></span> ` : ''}${esc(c.label)}</button></th>`;
      const row = ({ r, v, rank }) => {
        const cells = cols.map(c => {
          const x = c.get(v, r);
          if (!x) return `<td class="num${c.k === 'overall' ? ' c-overall' : ''}"><span class="v v-none">—</span></td>`;
          const w = Math.min(1, Math.sqrt(x.rate / max)) * 0.8;
          const cls = `v${w > 0.5 ? ' dark-ink' : ''}`;
          const inner = `${x.rate.toFixed(1)}${x.se !== undefined ? `<small>± ${x.se.toFixed(1)}</small>` : ''}${c.k === 'overall' ? `<i class="lb-bar" style="--w:${(100 * x.rate / maxOverall).toFixed(1)}%"></i>` : ''}`;
          const fam = c.k === 'overall' ? OVERALL : c.fam;
          const clickable = fw && r.paper && fam !== undefined;
          const pressed = clickable && r.id === state.policy && fam === state.family;
          return `<td class="num${c.k === 'overall' ? ' c-overall' : ''}">${clickable
            ? `<button type="button" class="${cls}" style="--v:${w.toFixed(3)}" data-p="${r.id}" data-f="${fam}" aria-pressed="${pressed}" aria-label="${esc(r.name)}, ${esc(c.label)}: ${x.rate}%. Show rollouts">${inner}</button>`
            : `<span class="${cls}" style="--v:${w.toFixed(3)}">${inner}</span>`}</td>`;
        }).join('');
        const g = rating(r);
        const rel = r.released ? `${MONTHS[+r.released.slice(5) - 1]} ${r.released.slice(0, 4)}` : '';
        const relcell = `<td class="c-rel">${rel ? `<time datetime="${r.released}">${rel}</time>` : '<span class="v-none">—</span>'}</td>`;
        const rcell = `<td class="num c-rating">${g ? `<span class="v-rating" title="Rating ${g.r} ± ${g.se} (one standard error)">${g.r}<small>± ${g.se}</small></span>` : '<span class="v v-none">—</span>'}</td>`;
        const need = fw ? nTasks() : nTasks() * tr.frameworks.length;
        const have = fw ? (r.tasks[fw] || 0) : tr.frameworks.reduce((a, f) => a + (r.tasks[f.id] || 0), 0);
        const logo = r.logo ? `<img class="lb-logo" src="static/img/orgs/${r.logo}.png" alt="" loading="lazy" width="22" height="22">`
          : r.org ? `<span class="lb-logo lb-mono" aria-hidden="true">${esc(r.org.replace(/[^A-Za-z0-9 ]/g, '').split(' ').filter(w => /^[A-Z0-9]/.test(w)).map(w => w[0]).join('').slice(0, 2))}</span>` : '';
        const open = state.open.has(r.id), ci = state.cmp.indexOf(r.id);
        return `<tr class="lb-row${rank ? '' : ' is-partial'}${fw && r.id === state.policy ? ' sel' : ''}${open ? ' is-open' : ''}" data-id="${r.id}" aria-expanded="${open}">
          <td class="c-cmp"><input type="checkbox" class="lb-cmp" data-cmp="${r.id}" ${ci >= 0 ? `checked style="--c:${CMP_COLOR[ci]}"` : state.cmp.length >= CMP_MAX ? 'disabled' : ''} aria-label="Compare ${esc(r.name)}"></td>
          <td>${rank ? `<span class="lb-rank r${rank}">${rank}</span>` : '<span class="lb-rank" title="Unranked: evaluation still in progress">—</span>'}</td>
          <td class="c-model"><span class="lb-name"><button type="button" class="lb-chev" data-open="${r.id}" aria-label="${open ? 'Hide' : 'Show'} details for ${esc(r.name)}"></button>${r.url ? `<a href="${r.url}" target="_blank" rel="noopener">${esc(r.name)}</a>` : esc(r.name)}${r.note ? `<button type="button" class="lb-note" data-note="${esc(r.note)}" aria-label="Note: ${esc(r.note)}">i</button>` : ''}</span>${rank ? '' : `<small>in progress · ${have} of ${need} tasks</small>`}</td>
          <td>${r.type ? `<span class="lb-type t-${r.type.toLowerCase()}" title="${esc(TYPE_NAME[r.type] || r.type)}">${esc(r.type)}</span>` : ''}</td>
          <td class="c-aff">${r.org ? `<span class="lb-org">${logo}<span>${esc(r.org)}</span></span>` : '<span class="v-none">—</span>'}</td>${relcell}${cells.replace('</td>', '</td>' + rcell)}</tr>${open ? more(r, cols.length + 7) : ''}`;
      };

      // Expanded row: what the policy is, and its scores in every framework of the track.
      const more = (r, span) => {
        const cell = c => (c ? `<td>${c.rate.toFixed(1)}${c.se !== undefined ? `<small> ± ${c.se.toFixed(1)}</small>` : ''}</td>` : '<td>—</td>');
        const order = [OVERALL, ...FAM.keys()].filter((c, i) => i === 0 || c !== OVERALL);
        const lines = tr.frameworks.filter(f => r.scores[f.id]).map(f => {
          const v = r.scores[f.id], eps = v[OVERALL] && v[OVERALL].eps;
          return `<tr><th scope="row"><span class="lane-dot" style="--c:${FW_COLOR[f.id]}"></span>${esc(f.label.split(' – ').pop())}</th>${order.map(i => cell(v[i])).join('')}<td>${r.tasks[f.id] || 0} / ${nTasks()}</td><td>${eps ? eps.toLocaleString('en-US') : '—'}</td><td>${r.rating && r.rating[f.id] ? `${r.rating[f.id].r}<small> ± ${r.rating[f.id].se}</small>` : '—'}</td></tr>`;
        }).join('');
        return `<tr class="lb-more"><td colspan="${span}"><div class="lb-more-in">
          <dl class="lb-facts">
            <div><dt>Type</dt><dd>${esc(TYPE_NAME[r.type] || r.type || '—')}</dd></div>
            <div><dt>Affiliation</dt><dd>${esc(r.org || '—')}</dd></div>
            <div><dt>Status</dt><dd>${r.status === 'complete' ? 'Evaluated on every task' : 'Evaluation in progress'}${r.paper ? ' · in the paper (Table II)' : r.in_paper ? ' · in the paper (rerun on the repaired tasks)' : ''}</dd></div>
            ${r.note ? `<div><dt>Evaluation note</dt><dd>${esc(r.note)}</dd></div>` : ''}
            ${[...(r.extra || []), ...handling(r)].map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}
            ${r.url ? `<div><dt>Reference</dt><dd><a href="${r.url}" target="_blank" rel="noopener">${esc(r.url.replace(/^https?:\/\//, ''))}</a></dd></div>` : ''}
          </dl>
          <div class="lb-break"><table><thead><tr><th>Framework</th>${order.map(i => `<th>${esc(FAM[i])}</th>`).join('')}<th>Tasks</th><th>Episodes</th><th>Rating</th></tr></thead><tbody>${lines}</tbody></table>${r.track === 'yam' ? `<div class="roll lb-roll" data-roll="${r.id}" hidden></div>` : ''}</div>
        </div></td></tr>`;
      };
      table.innerHTML = `<thead><tr><th class="c-cmp" title="Tick up to ${CMP_MAX} policies to compare">Cmp</th><th>Rank</th><th class="c-model">Model</th><th>Type</th><th class="c-aff">Affiliation</th><th class="c-rel" aria-sort="${byRel ? 'descending' : 'none'}"><button type="button" data-sort="released" aria-pressed="${byRel}" title="Sort by release date, newest first">Released</button></th>${cols.map(th).join('').replace('</th>', '</th>' + th({ k: 'rating', label: 'Rating' }).replace('</button></th>', '</button> <button type="button" class="lb-note" data-note="Elo-style score. Each task gets a difficulty and each method an ability, fit from per-task results. 1000 is the average method; 400 points more means ten times the odds of solving a given task. Details below the table." aria-label="How the rating is calculated">i</button></th>'))}</tr></thead><tbody>` +
        (show.map(row).join('') || `<tr><td class="lb-empty" colspan="${cols.length + 7}">No matching policy here.</td></tr>`) + '</tbody>';

      $$('.lb-roll', table).forEach(b => mountYamRollouts(b.dataset.roll.split('@')[0], b, (yamPick[b.dataset.roll] = yamPick[b.dataset.roll] || { e: 0 })));
      const nR = show.filter(x => x.rank).length, nP = show.length - nR;
      sub.textContent = `${nR} ranked${nP ? ` · ${nP} in progress` : ''} · ${both ? tr.label : tr.frameworks.find(f => f.id === fw).label} · ranked by ${sortCol.label}${byRel ? ' · sorted by release date' : ''} · success rate (%) and rating, higher is better · updated ${tr.generated || lb.generated}`;
      $('#lb-cap').innerHTML = (tr.caption ? tr.caption + ' ' : state.track === 'droid'
        ? 'DROID-setup checkpoints on a Franka arm, evaluated on the 100 MolmoSpaces Kitchen tasks and the 100 RoboEval Blocks tasks. '
        : 'LIBERO checkpoints, evaluated on the 100 LIBERO tasks. These are different checkpoints from the DROID track, so the two tracks are not comparable. ')
        + (both ? `Overall and family scores are the mean of the two ${tr.caption ? 'stations. Pick a station' : 'frameworks. Pick a framework'} for standard errors.`
          : 'Episode-weighted success rate (%) ± binomial standard error' + (tr.caption ? '.' : lb.results === 'repaired' ? ', on the repaired task versions.' : '. Scores of the policies in the paper are those of its Table II; selecting one of them shows its rollouts.'))
        + ' Rating is an Elo-style score ± one standard error' + (both ? `, here the mean of the two ${tr.caption ? 'stations' : 'frameworks'}` : '') + '; see “How the rating is calculated” below.'
        + ' Released is the month the method or its checkpoint first became public.'
        + ' Rows marked “in progress” are still being evaluated and are not ranked. The <span class="lb-note">i</span> marker gives evaluation notes for a policy.';
      history.replaceState(null, '', '#' + (state.policy && fw ? `${fw}/${exId(lb.rows.find(r => r.id === state.policy))}/${state.family}` : fw && tr.frameworks.length > 1 ? fw : state.track));
      renderDetail(fw);
    };

    // YAM track: how every episode ended, and the effort next to Ora's on layouts both solved (static/data/metrics_yam.json,
    // written by website_release/build_metrics_yam.py from replays of the saved actions). Follows the station and type filters.
    const ENDS = [['Never touched anything', '#4a5b68', 1], ['Touched something, finished no step', '#5b8fc4', 0], ['Finished some steps', '#b3cfe8', 0], ['Finished a step, then undid it', '#e76624', 0], ['Solved', '#00a888', 0]];
    let ends = null, endsAll = false, endsList = [];
    const renderEnds = list => {
      const box = $('#lb-ends'), wrap = box && box.closest('.lb-endwrap');
      if (!box) return;
      endsList = list;
      const k = cellFw() || 'all', rows = ends && state.track === 'yam' ? list.filter(x => ends[x.r.id]).map(x => ({ r: x.r, m: ends[x.r.id][k] })).sort((a, b) => b.m.end[4] / b.m.n - a.m.end[4] / a.m.n) : [];
      wrap.hidden = !rows.length;
      if (wrap.hidden) return;
      const shown = endsAll ? rows : rows.slice(0, 10), x = v => v === undefined ? '<span class="v-none">—</span>' : v.toFixed(1) + '×';
      $('#lb-ends-key').innerHTML = ENDS.map(e => `<span><i style="background:${e[1]}"></i>${e[0]}</span>`).join('');
      box.innerHTML = `<table class="ends"><thead><tr><th>Method</th><th>How its episodes ended</th><th class="num">Steps<br>vs Ora</th><th class="num">Arm travel<br>vs Ora</th></tr></thead><tbody>${shown.map(({ r, m }) => `<tr><th scope="row">${esc(r.name)}</th>
        <td><div class="ends-bar">${m.end.map((n, i) => { const p = 100 * n / m.n; return n ? `<i style="flex:${n};background:${ENDS[i][1]};color:${ENDS[i][2] ? '#fff' : '#0a141c'}" title="${esc(ENDS[i][0])}: ${n} of ${m.n} episodes (${p.toFixed(1)}%)">${p >= 5 ? `<b>${Math.round(p)}<small>%</small></b>` : ''}</i>` : ''; }).join('')}</div>
        <span class="sr-only">${m.end.map((n, i) => `${ENDS[i][0]} ${(100 * n / m.n).toFixed(1)}%`).join(', ')}</span></td>
        <td class="num" title="${m.both} episodes solved by both">${x(m.steps)}</td><td class="num" title="${m.both} episodes solved by both">${x(m.path)}</td></tr>`).join('')}</tbody></table>${rows.length > 10 ? `<button type="button" class="ends-more">${endsAll ? 'Show the top 10' : `Show all ${rows.length}`}</button>` : ''}`;
    };
    if ($('#lb-ends')) {
      getJSON('static/data/metrics_yam.json').then(d => { ends = d; render(); }).catch(() => {});
      $('#lb-ends').addEventListener('click', e => { if (e.target.closest('.ends-more')) { endsAll = !endsAll; renderEnds(endsList); $('.ends-more').focus(); } });
    }
    // Extra facts of an opened YAM row: lost grips and arms touching.
    const handling = r => {
      const m = ends && ends[r.id] && ends[r.id][cellFw() || 'all'];
      return m ? [['Lost grips', m.grasps >= 20 ? `${Math.round(100 * m.slips / m.grasps)} per 100 grasps (${m.grasps.toLocaleString('en-US')} grasps)` : `too few grasps to say (${m.grasps})`], ['Arms touching each other', `${m.arm.toFixed(1)} times per minute of robot time`]] : [];
    };

    // Rating against first public release or against cost per episode (log scale), with a step line through the
    // methods that set a new best going left to right: the record over time, or the cost-performance frontier. Follows the track, framework and type filters. The 2,000-step LIBERO reruns are left out: they
    // are not comparable with the 520-step rows. The table below is the accessible view.
    let timeW = 0, axis = 'time';
    const usd = v => '$' + (v >= .995 ? v.toFixed(2) : v >= .0995 ? v.toFixed(2) : v >= .00995 ? v.toFixed(3) : v.toFixed(4));
    // Cost per episode in the current view; across two frameworks it is the mean of the two, like the scores.
    const cost = r => {
      const c = r.cost || {}, fw = cellFw(), v = fw ? [c[fw]] : trackOf(state.track).frameworks.map(f => c[f.id]);
      return v.every(x => x > 0) ? v.reduce((a, x) => a + x, 0) / v.length : null;
    };
    const renderTime = () => {
      if (axis === 'cost' && !lb.rows.some(r => r.track === state.track && r.cost)) axis = 'time';
      const box = $('#lb-time');
      if (!box) return;
      const wrap = box.closest('.lb-timewrap');
      const mon = s => +s.slice(0, 4) * 12 + (+s.slice(5) - 1);
      const pts = lb.rows.filter(r => r.track === state.track && r.status !== 'pending' && r.released && !r.id.includes('_h2k') && (state.type === 'all' || r.type === state.type))
        .map(r => ({ r, g: rating(r), m: mon(r.released), c: cost(r) })).filter(p => p.g && (axis === 'time' || p.c));
      const byCost = axis === 'cost';
      $('#lb-time-axis').hidden = !lb.rows.some(r => r.track === state.track && r.cost);   // no cost estimates on the YAM track
      seg($('#lb-time-axis'), [['time', 'Release date'], ['cost', 'Cost per episode']], axis, 'axis');
      $('#lb-time-title').textContent = byCost ? 'What does performance cost?' : 'Progress over time';
      $('#lb-time-sub').textContent = byCost ? 'Each dot is one method, placed by its rating and its estimated cost per episode. The line is the best rating available at each price.' : 'Each dot is one method, placed by its rating and the month it was first released. The line follows the best rating so far.';
      $('#lb-time-note').hidden = !byCost;
      wrap.hidden = pts.length < 2;
      if (wrap.hidden) return;
      const W = timeW = box.clientWidth, small = W < 620, H = small ? 320 : 400;
      const M = { l: 44, r: small ? 14 : 26, t: 26, b: 34 }, dotR = small ? 4.5 : 5.5, f1 = n => n.toFixed(1);
      const lg = Math.log10, m0 = byCost ? lg(Math.min(...pts.map(p => p.c))) - .15 : Math.min(...pts.map(p => p.m)), m1 = byCost ? lg(Math.max(...pts.map(p => p.c))) + .15 : Math.max(...pts.map(p => p.m)) + 1;
      const lo = Math.floor((Math.min(...pts.map(p => p.g.r - p.g.se)) - 30) / 200) * 200, hi = Math.ceil((Math.max(...pts.map(p => p.g.r + p.g.se)) + 30) / 200) * 200;
      const X = m => M.l + (m - m0) / (m1 - m0) * (W - M.l - M.r), Y = v => M.t + (hi - v) / (hi - lo) * (H - M.t - M.b);
      // Releases are known to the month only, so methods from one month are spread evenly across it, weakest first.
      const byM = {};
      if (byCost) pts.forEach(p => { p.x = X(lg(p.c)); p.y = Y(p.g.r); });
      else pts.forEach(p => (byM[p.m] = byM[p.m] || []).push(p));
      Object.values(byM).forEach(l => l.sort((a, b) => a.g.r - b.g.r).forEach((p, i) => { p.x = X(p.m + (i + 1) / (l.length + 1)); p.y = Y(p.g.r); }));
      const front = [];
      const add = p => { if (!front.length || p.g.r > front[front.length - 1].g.r) front.push(p); };
      if (byCost) [...pts].sort((a, b) => a.c - b.c || b.g.r - a.g.r).forEach(add);
      else Object.keys(byM).map(Number).sort((a, b) => a - b).forEach(m => { add(byM[m][byM[m].length - 1]); });
      const line = front.map((p, i) => `${i ? `H${f1(p.x)}V${f1(p.y)}` : `M${f1(p.x)} ${f1(p.y)}`}`).join('') + `H${f1(W - M.r)}`;
      const ticks = [], step = small ? 6 : 3;
      if (byCost) [.001, .01, .1, 1, 10].forEach(v => { if (lg(v) >= m0 && lg(v) <= m1) ticks.push(lg(v)); });
      else for (let m = Math.ceil(m0 / step) * step; m < m1; m += step) ticks.push(m);
      const tick = m => byCost ? '$' + +(10 ** m).toPrecision(1) : `${MONTHS[m % 12]}${small ? ' ’' + String(Math.floor(m / 12)).slice(2) : m % 12 === 0 || m === ticks[0] ? ' ' + Math.floor(m / 12) : ''}`;
      const rows = [];
      for (let v = lo; v <= hi; v += 200) rows.push(v);
      // Names go only on the record setters, placed in the first free spot (upper left is clear of the line).
      const boxes = pts.map(p => [p.x - dotR - 1, p.y - dotR - 1, p.x + dotR + 1, p.y + dotR + 1]);
      const labels = [];
      for (const p of [...front].reverse()) {
        const name = p.r.name.replace(' (as policy)', ''), w = name.length * 6.7;
        for (const [dx, dy, end] of [[-10, -9, 1], [-11, 4, 1], [10, 17, 0], [11, 4, 0], [-10, 19, 1], [-10, -24, 1]]) {
          const x0 = end ? p.x + dx - w : p.x + dx, b = [x0, p.y + dy - 11, x0 + w, p.y + dy + 4];
          if (b[0] < M.l + 2 || b[2] > W - 2 || b[1] < 0) continue;
          if (boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue;
          boxes.push(b); labels.push({ x: p.x + dx, y: p.y + dy, end, name }); break;
        }
      }
      const part = p => p.r.status !== 'complete' && !(cellFw() && p.r.tasks[cellFw()] >= 99);
      const when = p => `${MONTHS[p.m % 12]} ${Math.floor(p.m / 12)}`;
      box.innerHTML = `<svg class="tm" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="group" aria-label="Rating against ${byCost ? 'estimated cost per episode' : 'release date'} for ${pts.length} methods. The best rating is ${esc(front[front.length - 1].r.name)}, ${front[front.length - 1].g.r}. The table below holds the same values.">
        ${rows.map(v => `<line class="tm-grid" x1="${M.l}" x2="${W - M.r}" y1="${f1(Y(v))}" y2="${f1(Y(v))}"/><text class="tm-ax" x="${M.l - 9}" y="${f1(Y(v) + 4)}" text-anchor="end">${v}</text>`).join('')}
        <text class="tm-ax" x="0" y="11">Rating</text>
        ${ticks.map(m => `<text class="tm-ax" x="${f1(X(m))}" y="${H - 10}"${byCost ? ' text-anchor="middle"' : ''}>${tick(m)}</text><line class="tm-tick" x1="${f1(X(m))}" x2="${f1(X(m))}" y1="${H - M.b}" y2="${H - M.b + 5}"/>`).join('')}
        <path class="tm-front" d="${line}"/>
        ${pts.map((p, i) => `<g class="tm-dot${front.includes(p) ? ' is-front' : ''}${part(p) ? ' is-part' : ''}" data-i="${i}" tabindex="0" role="img" aria-label="${esc(p.r.name)}, rating ${p.g.r} plus or minus ${p.g.se}, released ${when(p)}${p.c ? `, about ${usd(p.c)} per episode` : ''}${part(p) ? ', evaluation in progress' : ''}" style="--c:${TYPE_COLOR[p.r.type] || '#9fb1bd'}"><line x1="${f1(p.x)}" x2="${f1(p.x)}" y1="${f1(Y(p.g.r + p.g.se))}" y2="${f1(Y(p.g.r - p.g.se))}"/><circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="${dotR}"/></g>`).join('')}
        ${labels.map(l => `<text class="tg-name" x="${f1(l.x)}" y="${f1(l.y)}" text-anchor="${l.end ? 'end' : 'start'}">${esc(l.name)}</text>`).join('')}
      </svg><div class="tm-tip" hidden></div>`;
      const types = Object.keys(TYPE_COLOR).filter(t => pts.some(p => p.r.type === t));
      $('#lb-time-key').innerHTML = types.map(t => `<span><i style="background:${TYPE_COLOR[t]}"></i>${esc(t)}</span>`).join('')
        + (pts.some(part) ? '<span><i class="k-part"></i>Evaluation in progress</span>' : '') + `<span><i class="k-line"></i>${byCost ? 'Best at each price' : 'Best so far'}</span>`;
      const svg = $('svg', box), tip = $('.tm-tip', box), dots = $$('.tm-dot', box);
      const show = i => {
        dots.forEach((d, j) => d.classList.toggle('is-lit', j === i));
        tip.hidden = i < 0;
        if (i < 0) return;
        const p = pts[i], el = (t, s) => { const e = document.createElement(t); e.textContent = s; return e; };
        tip.replaceChildren(el('b', `${p.g.r} ± ${p.g.se}`), el('span', p.r.name), el('small', `${p.r.org ? p.r.org + ' · ' : ''}${when(p)}${part(p) ? ' · in progress' : ''}`), ...(p.c ? [el('small', `≈ ${usd(p.c)} per episode`)] : []));
        const tw = tip.offsetWidth, th = tip.offsetHeight;
        tip.style.left = Math.max(0, Math.min(W - tw, p.x + (p.x + 14 + tw > W ? -14 - tw : 14))) + 'px';
        tip.style.top = Math.max(0, Math.min(H - th, p.y - th / 2)) + 'px';
      };
      const near = e => {
        const q = svg.getBoundingClientRect(), x = e.clientX - q.left, y = e.clientY - q.top;
        let bi = -1, bd = 26 * 26;
        pts.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; bi = i; } });
        show(bi);
      };
      svg.addEventListener('pointermove', near); svg.addEventListener('pointerdown', near);
      svg.addEventListener('pointerleave', () => show(-1));
      dots.forEach((d, i) => { d.addEventListener('focus', () => show(i)); d.addEventListener('blur', () => show(-1)); });
    };

    if ($('#lb-time-axis')) $('#lb-time-axis').addEventListener('click', e => { const b = e.target.closest('[data-axis]'); if (b) { axis = b.dataset.axis; renderTime(); $(`#lb-time-axis [data-axis="${axis}"]`).focus(); } });

    // The task tree. Every leaf is a task, on the limb of its capability family, at the height of its difficulty; every
    // robot is a method, at the height of its rating. Both are on the one rating scale, so a method solves a task at
    // its own height about half the time. The crown is left open on purpose: harder tasks keep being added.
    let tree = null;
    getJSON('static/data/tree.json').then(d => { tree = d; if (lastGap) renderGap(...lastGap); }).catch(() => { $('#lb-gap').closest('.lb-gapwrap').hidden = true; });
    let lastGap = null, gapKey = '';
    const TYPE_COLOR = { VLA: '#338ced', WAM: '#e76624', Agent: '#00a888' };
    const renderGap = (cols, pool) => {
      const box = $('#lb-gap');
      if (!tree) return;
      box.closest('.lb-gapwrap').hidden = !!trackOf(state.track).caption;   // the tree holds the 300 tasks only
      if (box.closest('.lb-gapwrap').hidden) return;
      const col = cols.find(c => c.k === state.sort) || cols.find(c => c.label === 'Overall') || cols[0];
      const pts = pool.map(o => ({ o, g: rating(o.r), c: col.get(o.v, o.r) })).filter(p => p.g && !p.o.r.id.includes('_h2k')).sort((a, b) => b.g.r - a.g.r);
      if (!pts.length) { box.innerHTML = ''; return; }
      const lanes = cellFw() ? [cellFw()] : trackOf(state.track).frameworks.map(f => f.id), ids = new Set(pts.map(p => p.o.r.id));
      const inFam = t => col.fam === undefined || t.fam === col.fam;
      const tasks = tree.filter(t => lanes.includes(t.lane)).map(t => ({ ...t, s: t.half.some(p => ids.has(p)) ? 'open' : t.any ? 'part' : 'bud' }));
      const types = Object.keys(TYPE_COLOR).filter(t => pts.some(p => p.o.r.type === t));

      const bw = box.clientWidth, stack = bw < 860, small = bw < 560;
      const W = Math.round(stack ? bw : Math.min(860, bw - 290)), H = small ? 640 : 720, cx = W / 2, f1 = n => n.toFixed(1);
      const LO = 330, HI = 2960, base = H - 44, Y = v => base - (v - LO) / (HI - LO) * (base - 8);
      const V = y => LO + (base - y) / (base - 8) * (HI - LO);
      const L = small ? 10.5 : 18, gapPx = small ? 8.4 : 14.5, clear = small ? 22 : 40;

      // Branches: a gently bent trunk that runs on up as the middle limb, two limbs to each side, and two boughs off every
      // limb. x is a function of height, so a leaf or robot can take its exact height from the data.
      const TOP = 2600, ends = [.1, .29, .5, .71, .9].map(f => f * W), k = W / 860, forks = [600, 760, LO, 820, 660];
      const stem = v => cx + Math.sin((v - LO) / 390) * 13 * k * Math.min(1, (v - LO) / 500);
      const limbX = (i, v) => { if (i === 2) return stem(v); const u = Math.max(0, Math.min(1, (v - forks[i]) / (TOP - forks[i])));
        return stem(forks[i]) + (ends[i] - stem(forks[i])) * (Math.pow(u, .72) + .1 * Math.sin(u * Math.PI)) + Math.sin(u * 8 + i * 1.7) * 9 * k * u; };
      const boughs = [];
      [0, 1, 2, 3, 4].forEach(i => {
        boughs.push({ i, v0: forks[i], v1: TOP, x: v => limbX(i, v), w: i === 2 ? (small ? 36 : 64) : small ? 13 : 25 });
        const wide = i === 2 ? 92 : 58;
        [[-1, i === 2 ? 1120 : 1240, 2430], [1, i === 2 ? 1010 : 1480, 2500], ...(i === 2 ? [] : [[-1, 1840, 2560]])].forEach(([side, v0, v1], n) => {
          const out = side * (n === 2 ? 30 : wide) * k; v0 += i * 37 % 90;
          boughs.push({ i, v0, v1, side: true, x: v => { const u = Math.max(0, Math.min(1, (v - v0) / (v1 - v0))); return limbX(i, v) + out * (Math.pow(u, .95) + .32 * Math.sin(u * Math.PI)) + Math.sin(u * 6 + i + n) * 5 * k * u; }, w: i === 2 ? (small ? 8 : 15) : small ? 5.5 : 10 });
        });
      });
      const grown = i => boughs.filter(b => b.i === i && (i !== 2 || b.side));
      const nearest = (i, x, v) => grown(i).filter(b => v >= b.v0 + 60).reduce((a, b) => (!a || Math.abs(b.x(v) - x) < Math.abs(a.x(v) - x) ? b : a), null) || boughs.find(b => b.i === i);
      const ribbon = (p, w0, w1, pow = 1) => { const n = p.length - 1, w = i => (w1 + (w0 - w1) * Math.pow(1 - i / n, pow)) / 2, l = [], r = [];
        p.forEach(([x, y], i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(n, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d; l.push(`${f1(x + nx * w(i))} ${f1(y + ny * w(i))}`); r.unshift(`${f1(x - nx * w(i))} ${f1(y - ny * w(i))}`); });
        return `M${l.join('L')}L${r.join('L')}Z`; };
      const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
      const limbs = [...boughs].sort((a, b) => (b.side ? 1 : 0) - (a.side ? 1 : 0)).map(b => ribbon(steps(b.v0, b.v1, 70).map(v => [b.x(v), Y(v)]), b.w, 1.2, b.i === 2 && !b.side ? 1.25 : 1.1));
      const grain = [-.32, -.14, .05, .22, .36].map((o, n) => 'M' + steps(LO + 60 + n * 45, 1150 + n * 130, 24).map(v => `${f1(stem(v) + o * (small ? 36 : 64) * Math.pow(1 - (v - LO) / (TOP - LO), 1.25))} ${f1(Y(v))}`).join('L')).join('');

      // robots on the trunk; ones of about the same rating stand side by side
      const bs = small ? 4.6 : 6.9, bots = [];
      pts.forEach(p => { const y = Y(p.g.r); const mid = stem(p.g.r); let x = mid;
        for (let k = 0; k < 40; k++) { x = mid + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * bs * .8; if (!bots.some(b => Math.abs(b.x - x) < bs * 2.35 && Math.abs(b.y - y) < bs * 2.1)) break; }
        bots.push({ p, x, y }); });
      const names = [];
      bots.slice(0, small ? 1 : 3).forEach((b, i) => { const side = i % 2 ? 1 : -1, t = b.p.o.r.name.replace(' (as policy)', ''), w = t.length * 7 + 14;
        names.push({ t, side, x: b.x + side * (bs + 7), y: b.y, x0: side < 0 ? b.x - w - bs : b.x, x1: side < 0 ? b.x : b.x + w + bs }); });

      // leaves: as near their limb as they can sit without touching
      const hash = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7), put = [];
      [...tasks].sort((a, b) => a.d - b.d || hash(a.id) - hash(b.id)).forEach(t => {
        const h = hash(t.id), up = t.s === 'bud' ? (h % 100) * 1.6 : 0; let best = null;
        for (const dy of t.s === 'bud' ? [0, -gapPx, -2 * gapPx, gapPx] : [0, -4, 4, -8, 8, -12, 12]) {
          const y = Math.max(L + 2, Y(t.d + up) + dy), lx = limbX(t.fam, V(y));
          const at = grown(t.fam).map(b => b.x(V(y)));
          for (let k = 0; k < 90; k++) {
            const x = at[k % at.length] + ((Math.floor(k / at.length) + h) % 2 ? 1 : -1) * (.45 + Math.floor(k / at.length) * .5) * gapPx, cost = Math.min(...at.map(a => Math.abs(x - a))) + Math.abs(dy) * 1.5;
            if (best && cost >= best.cost) continue;
            if (x < L || x > W - L || Math.abs(x - stem(V(y))) < clear || put.some(q => Math.hypot(q.x - x, q.y - y) < gapPx) || names.some(n => x > n.x0 - 6 && x < n.x1 + 6 && Math.abs(y - n.y) < 14)) continue;
            best = { x, y, cost };
          }
        }
        if (!best) return;
        // the twig leaves the nearest bough a little lower down; the leaf points the way its twig was growing
        const v = V(best.y), b = nearest(t.fam, best.x, v), w = Math.max(b.v0, Math.min(b.v1, v) - 40 - Math.abs(best.x - b.x(v)) * 2.2 / k), x0 = b.x(w), y0 = Y(w), dx = best.x - x0;
        const a = Math.max(-78, Math.min(78, Math.atan2(dx, Math.max(6, y0 - best.y)) * 57.3 * 1.15)) + (h % 31) - 15;
        put.push({ t, ...best, a, sh: h % 3, k: .88 + (h % 25) / 100, twig: `M${f1(x0)} ${f1(y0)}Q${f1(x0 + dx * .35)} ${f1(best.y + (y0 - best.y) * .3)} ${f1(best.x)} ${f1(best.y + L * .2)}` });
      });
      const leaf = `M0 ${f1(L * .5)}C${f1(-L * .5)} ${f1(L * .22)} ${f1(-L * .4)} ${f1(-L * .3)} 0 ${f1(-L * .56)}C${f1(L * .4)} ${f1(-L * .3)} ${f1(L * .5)} ${f1(L * .22)} 0 ${f1(L * .5)}Z`, vein = `M0 ${f1(L * .5)}V${f1(-L * .3)}`;
      const bud = `M0 ${f1(L * .42)}C${f1(-L * .36)} ${f1(L * .3)} ${f1(-L * .3)} ${f1(-L * .12)} 0 ${f1(-L * .5)}C${f1(L * .3)} ${f1(-L * .12)} ${f1(L * .36)} ${f1(L * .3)} 0 ${f1(L * .42)}Z`, sepal = `M${f1(-L * .26)} ${f1(L * .16)}Q0 ${f1(L * .66)} ${f1(L * .26)} ${f1(L * .16)}Q0 ${f1(L * .34)} ${f1(-L * .26)} ${f1(L * .16)}Z`;
      const shape = q => q.t.s === 'bud' ? `<circle class="tr-halo" r="${f1(L * .95)}" fill="url(#tr-budglow)"/><g transform="rotate(${f1(q.a * .6)})"><path class="tr-fill" d="${bud}"/><path class="tr-sepal" d="${sepal}"/></g>`
        : `<g transform="rotate(${f1(q.a)}) scale(${q.k})"><path class="tr-fill sh${q.sh}" d="${leaf}"/><path class="tr-vein" d="${vein}"/></g>`;
      const shoots = boughs.filter(b => !b.side || !small).map(b => { const x = b.x(b.v1), y = Y(b.v1), lean = (x - b.x(b.v1 - 120)) * .5, h = small ? .6 : 1; return (b.side ? [0] : [-1, 0, 1]).map(n => `<path d="M${f1(x)} ${f1(y - 4)}q${f1((lean + n * 3) * h)} ${-12 * h} ${f1((lean * 2 + n * 15) * h)} ${-(b.side ? 16 : n ? 24 : 32) * h}"/>`).join(''); }).join('');
      // scenery: decoration only, drawn from a fixed seed
      let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      const stars = Array.from({ length: small ? 36 : 80 }, () => `<circle cx="${f1(rnd() * W)}" cy="${f1(rnd() * base * .86)}" r="${f1(.4 + rnd() * .8)}" opacity="${(.15 + rnd() * .5).toFixed(2)}"/>`).join('');
      const mist = boughs.filter(b => b.i !== 2 || b.side).flatMap(b => [1550, 1850, 2150].map(v => `<ellipse cx="${f1(cx + (b.x(v) - cx) * .8)}" cy="${f1(Y(v))}" rx="${f1((100 + rnd() * 40) * k + 12)}" ry="${f1(78 + rnd() * 26)}" fill="url(#tr-mist${v > 2000 ? 1 : 0})"/>`)).join('');
      const hill = (x, lift, bend) => base + lift + bend * Math.pow((x - cx) / (W / 2), 2);
      const grass = Array.from({ length: small ? 110 : 300 }, () => { const x = rnd() * W, y = hill(x, 4, 16) + rnd() * 5, h = 3 + rnd() * 7; return `M${f1(x)} ${f1(y)}q${f1((rnd() - .5) * 3)} ${f1(-h * .6)} ${f1((rnd() - .5) * 8)} ${f1(-h)}`; }).join('');
      const flies = Array.from({ length: small ? 6 : 13 }, () => `<circle cx="${f1(W * (.08 + rnd() * .84))}" cy="${f1(base * (.5 + rnd() * .46))}" r="${f1(1.1 + rnd())}" style="--t:${f1(4 + rnd() * 5)}s;--w:-${f1(rnd() * 8)}s"/>`).join('');
      const tw = small ? 18 : 32, y0 = base - 46, foot = `<path d="M${f1(stem(V(y0 - 14)) - tw * .9)} ${y0 - 14}C${f1(cx - tw * 1.02)} ${base - 18} ${f1(cx - tw * 1.2)} ${base} ${f1(cx - tw * 1.75)} ${base + 9}Q${cx} ${base + 15} ${f1(cx + tw * 1.75)} ${base + 9}C${f1(cx + tw * 1.2)} ${base} ${f1(cx + tw * 1.02)} ${base - 18} ${f1(stem(V(y0 - 14)) + tw * .9)} ${y0 - 14}Z"/>`, roots = [[-1, 3.1, 11], [-1, 1.9, 17], [1, 2.8, 12], [1, 1.6, 18]].map(([d, l, dip]) => `<path d="M${f1(cx + d * tw * .1)} ${y0}C${f1(cx + d * tw * .95)} ${f1(base - 14)} ${f1(cx + d * tw * 1.3)} ${f1(base + 2)} ${f1(cx + d * tw * l)} ${f1(base + dip)}C${f1(cx + d * tw * 1.4)} ${f1(base + dip * .75)} ${f1(cx + d * tw * .5)} ${f1(base + 10)} ${f1(cx - d * tw * .5)} ${f1(base + 8)}Z"/>`).join('');

      const key = [state.track, state.fw, state.type, W].join('|'), anim = key !== gapKey && !reduceMotion;
      gapKey = key;
      const lead = pts[0], open = tasks.filter(t => inFam(t) && t.s === 'open').length, buds = tasks.filter(t => inFam(t) && t.s === 'bud').length, all = tasks.filter(inFam).length;
      const svg = `<svg class="tree${anim ? ' anim' : ''}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="group" aria-label="Task tree. ${all} tasks are leaves, higher when harder; ${pts.length} methods climb as high as their rating. The highest is ${esc(lead.o.r.name)} at ${lead.g.r}. ${buds} tasks have not been solved by any method.">
        <defs><linearGradient id="tr-bark" gradientUnits="userSpaceOnUse" x1="0" y1="${base}" x2="0" y2="${Y(TOP)}"><stop offset="0" stop-color="#7d6150"/><stop offset=".45" stop-color="#6a5650"/><stop offset="1" stop-color="#6d6592"/></linearGradient>
        <linearGradient id="tr-side" gradientUnits="userSpaceOnUse" x1="${cx - tw}" y1="0" x2="${cx + tw}" y2="0"><stop offset="0" stop-color="#ffe2c0" stop-opacity=".2"/><stop offset=".4" stop-color="#ffe2c0" stop-opacity="0"/><stop offset="1" stop-color="#0a0f18" stop-opacity=".45"/></linearGradient>
        <radialGradient id="tr-glow"><stop offset="0" stop-color="#5fd6c6" stop-opacity=".2"/><stop offset=".55" stop-color="#5a6fb8" stop-opacity=".08"/><stop offset="1" stop-color="#5a6fb8" stop-opacity="0"/></radialGradient>
        <radialGradient id="tr-budglow"><stop offset="0" stop-color="#c9bbff" stop-opacity=".42"/><stop offset="1" stop-color="#c9bbff" stop-opacity="0"/></radialGradient>
        <linearGradient id="tr-bud" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#8d7cdc"/><stop offset="1" stop-color="#eadfff"/></linearGradient>
        ${[['#2fa897', '#74e3d1'], ['#279a8c', '#5fd4c4'], ['#3bb29b', '#97eed4']].map(([a, b], n) => `<linearGradient id="tr-leaf${n}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join('')}
        <linearGradient id="tr-ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#235149"/><stop offset="1" stop-color="#0e1821" stop-opacity="0"/></linearGradient>
        <linearGradient id="tr-fade" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#000"/><stop offset=".22" stop-color="#fff"/><stop offset=".78" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>
        <linearGradient id="tr-lowg" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${base - 130}" y2="${base - 14}"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><mask id="tr-low" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="url(#tr-lowg)"/></mask>
        <mask id="tr-soft"><rect width="${W}" height="${H}" fill="url(#tr-fade)"/></mask>
        ${['#38b3a3', '#8f86d6'].map((c, n) => `<radialGradient id="tr-mist${n}"><stop offset="0" stop-color="${c}" stop-opacity=".6"/><stop offset=".5" stop-color="${c}" stop-opacity=".22"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('')}</defs>
        <g class="tr-scene" aria-hidden="true"><ellipse cx="${cx}" cy="${Y(1950)}" rx="${W * .5}" ry="${H * .46}" fill="url(#tr-glow)"/>
        <g fill="#dfe9ff">${stars}</g><g mask="url(#tr-soft)"><g opacity=".2">${mist}</g></g>
        <g mask="url(#tr-soft)"><path d="M0 ${H}V${hill(0, -8, 4)}Q${W * .28} ${base - 26} ${cx} ${base - 4}T${W} ${hill(W, -10, 4)}V${H}Z" fill="#17343a" opacity=".55"/><path d="M0 ${H}V${base + 20}Q${cx} ${base - 12} ${W} ${base + 20}V${H}Z" fill="url(#tr-ground)"/><path class="tr-grass" d="${grass}"/></g>
        <g class="tr-shoot">${shoots}</g></g>
        <g class="tr-twig">${put.map(q => `<path d="${q.twig}"/>`).join('')}</g>
        <g fill="url(#tr-bark)">${limbs.map(d => `<path d="${d}"/>`).join('')}${foot}${roots}</g><path d="${limbs[limbs.length - 3]}" fill="url(#tr-side)" mask="url(#tr-low)"/><path class="tr-grain" d="${grain}"/>
        <g>${put.map(q => `<a href="tasks.html#${q.t.id}" tabindex="-1" class="tr-leaf is-${q.t.s}${inFam(q.t) ? '' : ' is-off'}" data-leaf="${q.t.id}" transform="translate(${f1(q.x)} ${f1(q.y)})" style="--d:${f1((base - q.y) / base * 900)}ms"><circle class="tr-hit" r="${gapPx * .58}"/><g class="tr-sway" style="--w:-${q.sh * 1.7 + q.x % 3}s">${shape(q)}</g></a>`).join('')}</g>
        <g class="tr-fly" aria-hidden="true">${flies}</g>
        <line class="tr-reach" x1="8" x2="${W - 8}" y1="0" y2="0" hidden/>
        ${[...bots].reverse().map(b => { const r = b.p.o.r;
          return `<g class="g-dot tr-bot${b.p === lead ? ' is-lead' : ''}${state.cmp.includes(r.id) ? ' is-picked' : ''}" data-gid="${r.id}" data-y="${f1(b.y)}" tabindex="0" role="button" aria-label="${esc(r.name)}, rating ${b.p.g.r}" transform="translate(${f1(b.x)} ${f1(b.y)})" style="--c:${TYPE_COLOR[r.type] || '#9fb1bd'};--dy:${f1(base - b.y)}px"><g><circle class="tr-hit" r="${bs * 1.5}"/><path class="tr-ant" d="M0 ${-bs * .8}V${-bs * 1.35}"/><circle class="tr-tip" cy="${-bs * 1.45}" r="${bs * .24}"/><rect class="tr-ear" x="${-bs * 1.18}" y="${-bs * .3}" width="${bs * 2.36}" height="${bs * .62}" rx="${bs * .22}"/><rect class="tr-head" x="${-bs}" y="${-bs * .85}" width="${bs * 2}" height="${bs * 1.7}" rx="${bs * .55}"/><rect class="tr-face" x="${-bs * .72}" y="${-bs * .5}" width="${bs * 1.44}" height="${bs * .98}" rx="${bs * .38}"/><circle class="tr-eye" cx="${-bs * .32}" r="${bs * .19}"/><circle class="tr-eye" cx="${bs * .32}" r="${bs * .19}"/></g></g>`; }).join('')}
        ${names.map(n => `<text class="tr-name" x="${f1(n.x)}" y="${f1(n.y + 4)}" text-anchor="${n.side < 0 ? 'end' : 'start'}">${esc(n.t)}</text>`).join('')}
      </svg>`;

      const n1 = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, where = col.fam === undefined ? '' : ` in ${esc(col.label)}`;
      const home = `<small>Reached so far${where}</small><b>${open}<i>leaves</i></b><p>Tasks that at least one method solves in half its tries or more.</p>
        <p><b>${n1(buds, 'bud')}</b> no method has opened yet, and harder tasks are still being added.</p>`;
      const read = p => { const r = p.o.r, n = tasks.filter(t => inFam(t) && t.half.includes(r.id)).length;
        return `<small>Rating ${p.g.r} · ${p === lead ? 'highest climber' : `number ${pts.indexOf(p) + 1} of ${pts.length}`}</small><b>${n}<i>${n === 1 ? 'leaf' : 'leaves'}</i></b>
        <span class="tg-who">${r.logo ? `<img class="lb-logo" src="static/img/orgs/${r.logo}.png" alt="" width="18" height="18">` : ''}${esc(r.name)}<em style="--c:${TYPE_COLOR[r.type] || '#9fb1bd'}">${esc(r.type)}</em></span>
        <p>${p.c ? `Succeeds in <b>${f1(p.c.rate)}%</b> of its episodes${where}. ` : ''}The lit leaves are the tasks it solves in half its tries or more.</p>`; };
      const readLeaf = t => { const n = t.half.filter(p => ids.has(p)).length; return `<small>${esc(FAM[t.fam])} · ${t.id}</small><q>${esc(t.text)}</q>
        <p>${t.s === 'bud' ? '<b>No method has solved it yet.</b>' : t.s === 'part' ? 'Solved now and then, but <b>by no method in half its tries</b>.' : `<b>${n1(n, 'method')}</b> ${n === 1 ? 'solves' : 'solve'} it in half ${n === 1 ? 'its' : 'their'} tries or more.`}</p><p>Difficulty ${t.s === 'bud' ? 'at least ' : ''}${t.d}</p>`; };
      box.classList.toggle('stack', stack);
      box.innerHTML = `<div class="tr-plot">${svg}<span class="tr-up">New, harder tasks grow here</span>${small ? '' : ends.map((x, i) => `<button type="button" class="tr-limb" data-sort="f${i}" aria-pressed="${col.fam === i}" style="left:${f1(x)}px">${esc(FAM[i])}</button>`).join('')}</div><div class="tg-side">
        <div class="tg-pick"><small>Limb</small><div>${cols.map(c => `<button type="button" data-sort="${c.k}" aria-pressed="${c === col}">${c.k === 'overall' ? 'Whole tree' : esc(c.label)}</button>`).join('')}</div></div>
        <div class="tg-read" id="tg-read" aria-live="polite">${home}</div>
        <div class="tg-legend tr-key"><span><svg viewBox="-8 -8 16 16" class="is-open"><path d="M0 7C-7 3-6-4 0-7C6-4 7 3 0 7Z"/></svg>Reached</span><span><svg viewBox="-8 -8 16 16" class="is-part"><path d="M0 7C-7 3-6-4 0-7C6-4 7 3 0 7Z"/></svg>Solved now and then</span><span><svg viewBox="-8 -8 16 16" class="is-bud"><path d="M0 7C-5 3-4-4 0-7C4-4 5 3 0 7Z"/></svg>Not solved yet</span>
          <span class="tg-how"></span>${types.map(t => `<span><i style="background:${TYPE_COLOR[t]};border-radius:3px"></i>${esc(t)}</span>`).join('')}<span class="tg-how">${matchMedia("(hover: none)").matches ? "Tap" : "Hover over"} a robot to see its leaves, or a leaf to see its task.</span></div>
      </div>`;
      const byId = Object.fromEntries(tasks.map(t => [t.id, t])), leaves = $$('.tr-leaf', box), reach = $('.tr-reach', box);
      box._read = (id, leafId) => { const p = id && pts.find(q => q.o.r.id === id), t = leafId && byId[leafId];
        leaves.forEach(l => l.classList.toggle('is-hot', !!(p && byId[l.dataset.leaf].half.includes(id)) || l.dataset.leaf === leafId));
        reach.toggleAttribute('hidden', !p); if (p) reach.setAttribute('transform', `translate(0 ${f1(Y(p.g.r))})`);
        $('#tg-read').innerHTML = p ? read(p) : t ? readLeaf(t) : home; };
    };

    // Compare: up to three ticked policies, one small panel per column, all on one shared scale.
    // Every bar carries its policy name and value, so colour is never the only cue.
    const renderCompare = (cols, scored) => {
      const box = $('#lb-compare');
      const sel = state.cmp.map((id, i) => ({ x: scored.find(o => o.r.id === id), r: lb.rows.find(r => r.id === id), color: CMP_COLOR[i] })).filter(o => o.r);
      box.hidden = !sel.length;
      if (!sel.length) { box.innerHTML = ''; return; }
      const val = (o, c) => (o.x ? c.get(o.x.v, o.x.r) : null);
      const top = Math.max(...sel.flatMap(o => cols.map(c => { const v = val(o, c); return v ? v.rate : 0; })), 1);
      const chips = sel.map(o => `<span class="lb-chip"><i style="background:${o.color}"></i>${esc(o.r.name)}<button type="button" data-uncmp="${o.r.id}" aria-label="Remove ${esc(o.r.name)} from the comparison">×</button></span>`).join('');
      const panels = sel.length < 2 ? `<p class="lb-cmp-hint">Tick one or two more policies in the table to compare them.</p>`
        : `<div class="lb-cmp-grid">${cols.map(c => `<figure class="lb-cmp-panel"><figcaption>${esc(c.label)}</figcaption>${sel.map(o => {
            const v = val(o, c);
            return `<div class="lb-cmp-row" title="${esc(o.r.name)} · ${esc(c.label)}: ${v ? v.rate.toFixed(1) + '%' : 'not evaluated'}"><span>${esc(o.r.name)}</span><i><b style="width:${v ? Math.max(0.5, 100 * v.rate / top).toFixed(1) : 0}%;background:${o.color}"></b></i><em>${v ? v.rate.toFixed(1) : '—'}</em></div>`;
          }).join('')}</figure>`).join('')}</div>`;
      box.innerHTML = `<div class="lb-cmp-head"><b>Compare</b>${chips}<span class="lb-cmp-cap">success rate (%), all panels on one scale · up to ${CMP_MAX}</span><button type="button" class="lb-cmp-clear" data-uncmp="*">Clear</button></div>${panels}`;
    };

    const renderDetail = fw => {
      const d = fw && ex.domains.find(x => x.id === fw);
      const r = lb.rows.find(x => x.id === state.policy);
      const p = d && r && d.policies.find(x => x.id === exId(r));
      if (!p) { detail.innerHTML = ''; return; }
      const v = p.values[state.family];
      let tasks = ex.tasks.filter(t => !t.hidden && t.domain === d.id && (state.family === OVERALL || t.family === state.family));
      if (state.family === OVERALL) tasks = [0, 1, 2, 3, 4].map(f => tasks.find(t => t.family === f)).filter(Boolean).slice(0, 3);
      detail.innerHTML = `
        <div class="exp-head"><h3>${esc(p.label)} · ${esc(FAM[state.family])}: ${v.rate.toFixed(1)}%</h3>
        <p>Example tasks from this cell. ${esc(p.label)}'s rollouts are outlined; other policies on the same task are shown for comparison.</p></div>
        ${tasks.map(t => {
          const vids = [...t.videos].sort((a, b) => (b.policy === p.id) - (a.policy === p.id) || (b.outcome === 'Success') - (a.outcome === 'Success')).slice(0, 6);
          const sc = t.scores[p.id];
          return `<div class="exp-task">
            <div class="exp-task-h"><q>${esc(t.instruction)}</q><span>${t.id}${sc ? ` · ${esc(p.label)} ${sc.successes}/${sc.episodes}` : ''}</span></div>
            <div class="exp-clips" style="${d.id === 'blocks' ? 'grid-template-columns:repeat(auto-fill,minmax(300px,1fr))' : ''}">${vids.map(c => `
              <figure class="exp-clip ${c.policy === p.id ? 'focus' : ''}">
                <div class="shot" style="aspect-ratio:${ASPECT[d.id]}"><video data-src="${c.video}" poster="${c.poster}" muted loop playsinline preload="none"></video></div>
                <figcaption><span>${esc(c.policyLabel)}</span><span class="${c.outcome === 'Success' ? 'pill-ok' : 'pill-no'}">${esc(c.outcome)}</span></figcaption>
              </figure>`).join('')}</div>
          </div>`;
        }).join('') || '<p class="exp-head">No example rollouts for this cell.</p>'}`;
      watchVideos(detail);
    };

    const pick = (box, attr, fn) => box.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { fn(b.dataset[attr]); render(); } });
    pick(trackTabs, 'track', v => { state.track = v; state.fw = 'all'; state.type = 'all'; state.policy = state.family = null; state.cmp = []; state.open.clear(); });
    pick($('#lb-compare'), 'uncmp', v => { state.cmp = v === '*' ? [] : state.cmp.filter(id => id !== v); });
    pick(fwTabs, 'fw', v => { state.fw = v; state.policy = state.family = null; });
    pick(typeTabs, 'type', v => { state.type = v; });
    pick($('#lb-leaders'), 'sort', v => { state.sort = v; });
    $('#lb-q').addEventListener('input', e => { state.q = e.target.value; render(); });
    table.addEventListener('click', e => {
      const s = e.target.closest('button[data-sort]');
      if (s) { state.sort = s.dataset.sort; render(); return; }
      const b = e.target.closest('button[data-p]');
      if (b) {
        state.policy = b.dataset.p; state.family = +b.dataset.f;
        render();
        detail.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' });
        return;
      }
      // Anywhere else on a row (not a link, tick box or note) opens or closes its details.
      if (e.target.closest('a, input, .lb-note, .lb-more')) return;
      const row = e.target.closest('tr.lb-row'); if (!row) return;
      state.open.has(row.dataset.id) ? state.open.delete(row.dataset.id) : state.open.add(row.dataset.id);
      render();
    });
    table.addEventListener('change', e => {
      const c = e.target.closest('input[data-cmp]'); if (!c) return;
      const id = c.dataset.cmp;
      if (c.checked) { if (state.cmp.length < CMP_MAX) state.cmp.push(id); } else state.cmp = state.cmp.filter(x => x !== id);
      render();
    });
    // Note bubble for the "i" markers. One element on <body>, positioned by hand, because the
    // table scrolls sideways and would clip a tooltip drawn inside it. Opens on hover, focus or tap.
    const tip = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'lb-tip', hidden: true }));
    tip.setAttribute('role', 'tooltip');
    let tipFor = null;
    const showTip = el => {
      tipFor = el;
      tip.textContent = el.dataset.note;
      tip.hidden = false;
      const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
      const left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
      const above = r.top - h - 8;
      tip.style.left = left + 'px';
      tip.style.top = (above > 68 ? above : r.bottom + 8) + 'px';
    };
    const hideTip = () => { tipFor = null; tip.hidden = true; };
    const noteOf = e => e.target.closest && e.target.closest('.lb-note[data-note]');
    table.addEventListener('pointerover', e => { const n = noteOf(e); if (n) showTip(n); });
    table.addEventListener('pointerout', e => { if (noteOf(e)) hideTip(); });
    table.addEventListener('focusin', e => { const n = noteOf(e); if (n) showTip(n); });
    table.addEventListener('focusout', hideTip);
    table.addEventListener('click', e => { const n = noteOf(e); if (n) { e.stopPropagation(); tipFor === n && e.pointerType !== 'mouse' ? hideTip() : showTip(n); } });
    addEventListener('scroll', hideTip, { passive: true, capture: true });
    addEventListener('keydown', e => { if (e.key === 'Escape') hideTip(); });

    // Task tree: hover or focus reads a policy out in the side panel, click ticks it for comparison.
    const gap = $('#lb-gap');
    const lit = id => { $$('.g-dot', gap).forEach(d => d.classList.toggle('is-lit', id !== null && d.dataset.gid === id)); gap.classList.toggle('has-lit', id !== null); if (gap._read) gap._read(id); };
    const leafOf = e => e.target.closest && e.target.closest('.tr-leaf');
    gap.addEventListener('pointerover', e => { const l = leafOf(e); if (l) gap._read(null, l.dataset.leaf); });
    gap.addEventListener('pointerout', e => { if (leafOf(e)) gap._read(null); });
    const dotOf = e => e.target.closest && e.target.closest('.g-dot');
    gap.addEventListener('pointerover', e => { const d = dotOf(e); if (d) lit(d.dataset.gid); });
    gap.addEventListener('pointerout', e => { if (dotOf(e)) lit(null); });
    gap.addEventListener('focusin', e => { const d = dotOf(e); if (d) lit(d.dataset.gid); });
    gap.addEventListener('focusout', () => lit(null));
    const toggleCmp = id => { state.cmp.includes(id) ? (state.cmp = state.cmp.filter(v => v !== id)) : state.cmp.length < CMP_MAX && state.cmp.push(id); render(); };
    gap.addEventListener('click', e => { const d = dotOf(e); if (d) return toggleCmp(d.dataset.gid); const b = e.target.closest('button[data-sort]'); if (b) { state.sort = b.dataset.sort; render(); } });
    gap.addEventListener('keydown', e => { const d = dotOf(e); if (d && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleCmp(d.dataset.gid); } });
    let gapW = 0;
    new IntersectionObserver(es => gap.classList.toggle('is-away', !es[es.length - 1].isIntersecting)).observe(gap);
    if ($('#lb-time')) new ResizeObserver(() => { if (timeW && Math.abs($('#lb-time').clientWidth - timeW) > 8) renderTime(); }).observe($('#lb-time'));
    new ResizeObserver(() => { const w = gap.clientWidth; if (lastGap && Math.abs(w - gapW) > 8) { gapW = w; renderGap(...lastGap); } }).observe(gap);

    render();
    if (state.policy) $('#lb').scrollIntoView({ block: 'start' });
  }
  const ASPECT = { blocks: '32 / 9', kitchen: '640 / 368', libero: '1 / 1' };

  // ------------------------------------------------------------------ clutter ladder
  function buildLadder(byId) {
    const rungs = [['K065', 0], ['K066', 2], ['K067', 4]];
    const pol = 'molmobot';
    $('#ladder').innerHTML = rungs.map(([id, n]) => {
      const t = byId[id];
      const [s, eps] = t.rates[pol];
      const c = t.clips.success;
      return `<div class="rung">
        <figure class="shot"><video data-src="${c.src}" poster="static/img/tasks/${id}/initial.jpg" muted loop playsinline preload="none"></video><figcaption>${n} distractors</figcaption></figure>
        <div class="rung-b"><h4>“set the teacup on the tray” <span>${id}</span></h4>
          <div class="rung-v"><b>${Math.round(pct(s, eps))}%</b><span>MolmoBot, ${s} / ${eps} episodes</span></div>
          <div class="dots">${Array.from({ length: eps }, (_, i) => `<i class="${i < s ? 'on' : ''}"></i>`).join('')}</div>
        </div></div>`;
    }).join('') + '<p class="ladder-cap">In the MolmoSpaces clutter ladder, the teacup-on-tray goal is held fixed while distractors are added. Rollouts are from MolmoBot, the strongest kitchen policy.</p>';
    watchVideos($('#ladder'));
  }

  watchVideos(document);
})();
