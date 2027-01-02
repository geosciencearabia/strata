/* Page logic: routing, the zoomable Columns view with its toolbar and panels, tooltips, the map, the Data table and exports. */
{
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const C = StratChart, esc = C.esc;
  const I = StratI18n, _ = I._;
  // names in the language in use
  const cn = iso => I.tr('country', D.country[iso].name);
  const lname = code => I.tr('lithology', D.lith[code].name);
  const uname = u => I.tr('unit', u.name);
  // Arabic counts: 1 دولة واحدة, 2 دولتان, 3 to 10 دول, 11 and more دولة
  const arN = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : n % 100 >= 3 && n % 100 <= 10 ? n + ' ' + few : n + ' ' + many;
  const nCountries = n => _(`${n} ${n === 1 ? 'country' : 'countries'}`, arN(n, 'دولة واحدة', 'دولتان', 'دول', 'دولة'));
  const VIEWS = ['columns', 'data', 'sources'];
  const PAD = 14;   // space above and below the time axis, px
  // the contact editor (pencil) is kept in the code but switched off since 2026-12-20; set true to bring it back
  const EDIT_TOOL = false;
  const store = {
    get: k => { try { return JSON.parse(localStorage.getItem('ga-strat-' + k)); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem('ga-strat-' + k, JSON.stringify(v)); } catch (e) { /* not available */ } }
  };
  let D = null, G = null, lastSeen = null, panel = null;
  // settings, kept in this browser: lithology as flat colour (default) or pattern, MFS lines (all hidden until
  // switched on), the time-scale and AP/MFS columns shown, text size and rock type
  const COLS = ['era', 'per', 'epo', 'stg', 'apm', 'mfs'];
  const DEF = () => ({lith: 'flat', members: false, mfs: [], cols: {era: true, per: true, epo: true, stg: true, apm: true, mfs: true}, size: 'm', tbg: false, rock: 'sedimentary', setting: ''});
  const disp = DEF(), d0 = store.get('display') || {};
  Object.assign(disp, d0, {cols: Object.assign(DEF().cols, d0.cols || {})});
  const mfsOn = new Set(disp.mfs);
  const SIZE = {s: 0.88, m: 1, l: 1.15};
  let selSub = null, hl = null;
  const applySize = () => document.documentElement.style.setProperty('--fz', SIZE[disp.size] || 1);
  applySize();
  const saveDisp = () => { disp.mfs = [...mfsOn]; store.set('display', disp); syncHash(); };
  const opts = () => ({lith: disp.lith, mfsOn, selSub, sel: ed.on ? ed.sel : null, rock: disp.rock, members: !!disp.members, setting: disp.setting || '', tbg: !!disp.tbg});
  // the countries a first visit opens on; the others are added in Countries and areas, or all with Show all
  const FIRST = ['OMN', 'YEM', 'SAU'];
  const isFirst = L => L.length === FIRST.length && L.every((x, i) => x === FIRST[i]);
  // view5: the view kept in this browser; isos is left out while the countries are those of a first visit
  const saved = store.get('view5') || morningView() || oldView();
  // young, old: the age range; isos, subs: the countries and areas picked; at: the age at the top; x: the middle of the view.
  // k: the vertical zoom, px per Myr (none: all the ages fit); w: the horizontal zoom, the width of the columns, 1 when all of
  // them fit the screen. Neither changes the other. wf: a width to work out at the next drawing (see draw)
  const state = {young: 0, old: null, isos: null, k: null, at: null, subs: {}, w: 1, x: null};
  Object.assign(state, saved);
  if (!state.subs || typeof state.subs !== 'object') state.subs = {};
  // a view kept on 26 December 2026, when one zoom changed both: it opens as it was left
  function morningView() {
    const v = store.get('view4');
    if (!v) return null;
    if (v.focus || v.by) v.wf = v.focus || v.by;
    if (v.focus) v.x = null;
    if (!(v.w >= 1)) v.w = 1;
    ['focus', 'by', 'p'].forEach(k => delete v[k]);
    return v;
  }
  // a view kept before 26 December 2026 holds every country unless the reader picked some: only a pick is carried over
  function oldView() {
    const v = store.get('view3') || {};
    if (Array.isArray(v.isos) && v.isos.length > 12) delete v.isos;
    return v;
  }
  const allIsos = () => D.countries.map(c => c.iso3);
  const inOrder = L => allIsos().filter(i => L.includes(i));
  // known countries, each once, in the order given: countries added beside those in view can stand out of the usual order (see beside)
  const known = L => { const all = allIsos(); return L.filter((x, i) => all.includes(x) && L.indexOf(x) === i); };
  // what a change made in place keeps until a new view is started (see inPlace): k and w outside their usual
  // limits, the height of the headings, and tail, the px of room after the last column
  let hold = {}, tail = 0;
  // back to all the picked countries side by side, before a change of countries, ages or settings
  const overview = () => { state.w = 1; state.x = null; delete state.wf; hold = {}; tail = 0; };
  const setIsos = L => { state.isos = inOrder(L); overview(); };
  // the part read after the chart: works, pages and notes
  let moreJob = null;
  function needMore() {
    if (D.full) return Promise.resolve();
    if (!moreJob) moreJob = StratSource.more(D).catch(e => { moreJob = null; throw e; });
    return moreJob;
  }
  const WAIT = () => `<p class="ld" role="status">${_('Loading…', 'جارٍ التحميل…')}</p>`;
  // a file that did not arrive: a line with a button to try again (or to reload, when the site was updated meanwhile)
  const failed = e => `<p class="ld" role="status">` + (e && e.code === 'changed'
    ? `${_('The site has been updated.', 'حُدّثت المنصة.')} <button type="button" class="btn" data-reload>${_('Reload', 'أعد التحميل')}</button>`
    : `${_('This could not be loaded. Check your connection and try again.', 'تعذر التحميل. تحقق من الاتصال وحاول مرة أخرى.')} <button type="button" class="btn" data-again>${_('Try again', 'حاول مرة أخرى')}</button>`) + '</p>';

  const fmt = n => n == null ? '' : (+n).toFixed(n < 10 ? 2 : 1).replace(/\.?0+$/, '');
  const stageAt = ma => {
    const s = D.stages.find(t => ma <= t.base_ma && ma >= t.top_ma) || D.epochs.find(t => ma <= t.base_ma && ma >= t.top_ma);
    return s ? I.tr('ts', s.name) : '';
  };
  const QUAL0 = {bracketed: 'Bracketed by two or more MFS', 'one-mfs': 'Tied to one MFS', estimated: 'Estimated from stages', uncertain: 'Uncertain', published: 'From the cited works'};
  const QUAL = new Proxy(QUAL0, {get: (o, k) => I.tr('term', o[k])});
  // the age basis of a unit. An approximate unit was placed between its neighbours; its source gives a wider age, another one, or none
  const drawnSrc = u => (D.srcOf[u.id] || []).find(s => s.drawn);
  const ageBasis = u => {
    if (u.age_quality !== 'approximate') return QUAL[u.age_quality];
    const s = drawnSrc(u);
    if (!s || s.base_ma == null) return _('Approximate: its source gives no age; see the note', 'تقريبي: لا يذكر مصدرها عمرًا؛ انظر الملاحظة');
    if (u.base_ma > s.base_ma + 0.11 || u.top_ma < s.top_ma - 0.11) return _('Approximate: placed to fit the units around it, partly outside the age its source gives; see the note', 'تقريبي: وُضعت بما يلائم الوحدات من حولها، وجزء منها خارج العمر الذي يذكره مصدرها؛ انظر الملاحظة');
    return _('Approximate: placed to fit the units around it, within the wider age its source gives', 'تقريبي: وُضعت بما يلائم الوحدات من حولها، ضمن العمر الأوسع الذي يذكره مصدرها');
  };
  // draft member ages: confidence, first- or second-hand, and the Draft mark shown with every one
  const CONF = {high: ['High', 'عالية'], medium: ['Medium', 'متوسطة'], low: ['Low', 'منخفضة']};
  const confName = c => CONF[c] ? _(CONF[c][0], CONF[c][1]) : '';
  const handName = h => h === 'second' ? _('Second-hand', 'منقول عن عمل آخر') : h === 'first' ? _('First-hand', 'مباشر من العمل') : '';
  const DRAFT = () => _('Draft', 'مسودة');
  const memAge = m => m.base_ma == null ? _('Age not known', 'عمر غير معروف') : `${fmt(m.base_ma)}–${fmt(m.top_ma)} ${_('Ma', 'م.س')}`;
  const PRES0 = {1: 'Plate-wide', 2: 'Sub-regional', 3: 'Local'};
  const PRES = new Proxy(PRES0, {get: (o, k) => I.tr('term', o[k])});
  const phone = () => matchMedia('(max-width: 760px)').matches;
  const tablet = () => !!window.isTablet && window.isTablet();   // the test is in index.html
  // on a phone and a tablet the age strip shows Ma, AP and MFS; the > button at its top opens Era, Period, Epoch and Stage
  const folds = () => phone() || tablet();
  const AGE_FOLD = ['era', 'per', 'epo', 'stg'];
  let ageOpen = store.get('ageOpen') === true;
  const viewCols = () => folds() && !ageOpen ? Object.assign({}, disp.cols, Object.fromEntries(AGE_FOLD.map(k => [k, false]))) : disp.cols;
  // the > button: centred over the Ma column at the top of its heading (the strip is mirrored in Arabic)
  const agexAt = sp => { const w = 24, x = G.xs.ma + (sp.col.ma - w) / 2; return `left:${Math.round(I.ar ? G.axisW - x - w : x)}px`; };
  // there the headings leave room for the > button above the Ma label; across: a tablet's area names read across (js/chart.js)
  const spec = () => { const sp = C.scaled(C.withCols(phone() ? C.SPEC.compact : C.SPEC.screen, viewCols()), SIZE[disp.size] || 1);
    return folds() ? Object.assign({}, sp, {across: tablet(), headMin: Math.ceil(4 + 24 + 5 + C.tw(_('Ma', 'م.س'), sp.fs.s, true) + 3)}) : sp; };

  // icons
  const ICON = {countries: 'globe', range: 'hourglass', compare: 'columns-3', all: 'maximize-2', zoom: 'move-vertical', zoomx: 'move-horizontal', map: 'map', export: 'download',
    mfs: 'waves', members: 'list-tree', setting: 'filter', edit: 'pencil', search: 'search', share: 'link', legend: 'layout-list', display: 'sliders-horizontal', more: 'settings'};
  $$('#toolbar .tool').forEach(b => { b.insertAdjacentHTML('afterbegin', icon(ICON[b.dataset.tool || b.dataset.act], 20)); });
  $$('[data-icon]').forEach(e => { e.innerHTML = icon(e.dataset.icon, 16); });
  if (EDIT_TOOL) $$('[data-tool="edit"]').forEach(b => { b.hidden = false; });
  $('#pclose').innerHTML = icon('x', 18);
  $('#mclose').innerHTML = icon('x', 18);

  /* ---------- routing ---------- */
  function route() {
    const h = location.hash.slice(1).split('?')[0];
    const v = VIEWS.includes(h) ? h : 'columns';
    VIEWS.forEach(n => { $('#v-' + n).hidden = n !== v; });
    document.body.classList.toggle('cols', v === 'columns');
    $$('.tabs a').forEach(a => { if (a.getAttribute('href') === '#' + v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    hideTip(); closeMap();
    if (!D) return;
    if (v === 'columns') draw(true);
    if (v === 'data') openData();
    if (v === 'sources') openBib();
  }
  // a link pasted into a tab where the site is open: its view, then its item
  window.addEventListener('hashchange', () => { if (D && location.hash.includes('?')) { readQuery(); G = null; } route(); openPending(); });

  /* ---------- the zoomable chart ---------- */
  const vp = $('#vp');
  // a country found by name gets columns up to this wide on a wide screen
  const WIDEST = 360;
  // room for the ages under the headings of columns that all fit: the scale the ages fit at stays the same at every width
  let head0 = {key: '', h: 60};
  function headH0() {
    const key = [vp.clientWidth, state.isos.join('.'), JSON.stringify(state.subs), disp.size, JSON.stringify(viewCols()), I.lang, tablet()].join('|');
    if (head0.key !== key) head0 = {key, h: geomAt({k: 1, w: 1}, true).headH};
    return head0.h;
  }
  // one px is left over: a chart that is a part of a px too high brings up scroll bars, which shrink the chart, so they go again,
  // without end, in browsers whose scroll bars take room
  const avail = () => Math.max(160, vp.clientHeight - (state.isos && state.isos.length ? headH0() : 60) - 2 * PAD - 1);
  const kFit = () => avail() / Math.max(0.2, state.old - state.young);
  const kMax = () => Math.max(kFit() * 4, Math.min(400, 60000 / Math.max(0.2, state.old - state.young)));
  const clampK = k => Math.min(Math.max(kMax(), hold.k || 0), Math.max(Math.min(kFit(), hold.k || Infinity), k));
  const maAt = py => state.young + (vp.scrollTop + py - G.headH - PAD) / state.k;  // py: px from the top of the viewport

  function svgWrap(w, h, inner, defs) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" font-family="${I.font}"${I.ar ? ' direction="ltr"' : ''}>${defs || ''}${inner}</svg>`;
  }

  /* Column widths. All the picked countries fit the screen at w = 1, and one area fills it at the widest (wMax). Every column
     has the same width. fill: the width at which the areas of one country fill the screen, on a wide screen up to a width
     that stays easy to read. */
  const nAreas = L => Math.max(1, L.reduce((n, iso) => n + C.shownSubs(D, iso, state.subs).length, 0));
  function widths(sp) {
    const c = sp.col, axisW = c.era + c.per + c.epo + c.stg + c.ma + c.apm + c.mfs, room = Math.max(40, vp.clientWidth - 1 - axisW);
    return {axisW, room, fit: room / nAreas(state.isos)};
  }
  const wMax = () => nAreas(state.isos);
  const clampW = w => Math.min(Math.max(wMax(), hold.w || 0), Math.max(Math.min(1, hold.w || 1), w || 1));
  const fill = (sp, W, iso) => Math.max(1, Math.min(phone() ? Infinity : WIDEST * (SIZE[disp.size] || 1), W.room / nAreas([iso])) / W.fit);
  // the headings are at least as high as before a change made in place, while the columns keep that width
  const headKey = w => [w, disp.size, I.lang, vp.clientWidth].join('|');
  function geomAt(s, free) {
    const sp = Object.assign({}, spec()), W = widths(sp);
    if (!free && hold.head && hold.head.key === headKey(clampW(s.w))) sp.headMin = Math.max(sp.headMin || 0, hold.head.h);
    return C.geom(D, {young: state.young, old: state.old, isos: state.isos, subs: state.subs, menus: true, k: s.k, width: vp.clientWidth - 1, subW: W.fit * clampW(s.w)}, sp);
  }
  // keep the same columns in the middle of the screen when the column width changes
  function keepX(fn) {
    const off = I.ar ? gridOff() : 0;   // right to left: room left of the columns while a side panel is open
    const w0 = G ? G.bodyW : 0, mid = vp.scrollLeft - off + (vp.clientWidth - (G ? G.axisW : 0)) / 2;
    fn();
    if (w0 && G && G.bodyW !== w0) vp.scrollLeft = Math.max(0, mid * G.bodyW / w0 - (vp.clientWidth - G.axisW) / 2 + off);
  }
  // where the chart grid starts inside the scroll box (right to left, a side panel adds room on its left)
  const gridOff = () => $('#grid').getBoundingClientRect().left - vp.getBoundingClientRect().left + vp.scrollLeft;
  // right to left: that room, or more where the columns are narrower than the screen, so the time scale stays at the right edge
  const PANEL = 340;
  const panRoom = () => !phone() && $('.stage').classList.contains('pan') ? PANEL : 0;
  const farRoom = g => { const gap = vp.clientWidth - g.axisW - Math.ceil(g.bodyW); return Math.max(panRoom(), gap > 2 ? gap : 0); };
  const offFor = g => !I.ar ? 0 : farRoom(g) + tail;
  const padGrid = () => { const e = $('#grid').style; e.marginLeft = I.ar && G ? offFor(G) + 'px' : ''; e.marginRight = !I.ar && G && tail ? farRoom(G) + tail + 'px' : ''; };
  // right to left: open at the right-hand end, where the first columns sit beside the time scale
  const toStart = () => { if (I.ar) vp.scrollLeft = vp.scrollWidth; };
  // the middle of the view as a part of all the columns, counted from the first country in both languages
  function midX() {
    const v = (vp.scrollLeft - (I.ar ? gridOff() : 0) + (vp.clientWidth - G.axisW) / 2) / G.bodyW;
    return Math.max(0, Math.min(1, I.ar ? 1 - v : v));
  }
  function toMid(x) { vp.scrollLeft = (I.ar ? gridOff() + (1 - x) * G.bodyW : x * G.bodyW) - (vp.clientWidth - G.axisW) / 2; }

  // how much of the columns and of the ages is in view: names longer apart than this repeat
  const inView = () => ({vw: Math.max(80, vp.clientWidth - G.axisW), vh: Math.max(80, vp.clientHeight - G.headH)});
  // g: a layout worked out already (after a zoom); otherwise the state's own
  function render(g) {
    const sp = spec();
    if (!g) {
      state.w = clampW(state.w);
      g = geomAt(state);
    }
    G = g;
    padGrid();
    const H = G.plotH + 2 * PAD;
    // right to left: the columns come first and the time scale sits on the right; each part is drawn mirrored
    $('#grid').style.gridTemplateColumns = I.ar ? `${Math.ceil(G.bodyW)}px ${G.axisW}px` : `${G.axisW}px ${Math.ceil(G.bodyW)}px`;
    $('#grid').style.gridTemplateRows = `${G.headH}px ${Math.ceil(H)}px`;
    $('#corner').innerHTML = svgWrap(G.axisW, G.headH, C.mir(C.axisHead(sp, G), G.axisW)) +
      (folds() && AGE_FOLD.some(k => disp.cols[k]) ? `<button type="button" class="agex" style="${agexAt(sp)}" aria-expanded="${ageOpen}" aria-label="${ageOpen ? _('Hide era, period, epoch and stage', 'إخفاء الحقب والعصر والفترة والطابق') : _('Show era, period, epoch and stage', 'إظهار الحقب والعصر والفترة والطابق')}">${icon(ageOpen !== I.ar ? 'chevron-left' : 'chevron-right', 16)}</button>` : '');
    $('#heads').innerHTML = svgWrap(Math.ceil(G.bodyW), G.headH, C.mir(C.colHead(D, sp, G, true, Object.assign(opts(), inView())), G.bodyW));
    renderAxis();
    const b = C.body(D, sp, G, 'c', Object.assign(opts(), inView()));
    lastSeen = b.seen;
    $('#body').innerHTML = bodySvg(b.svg, G, 'c', sp);
    drawHandles(); markHl(); fitBar();
  }
  const bodySvg = (svg, g, idp, sp) => svgWrap(Math.ceil(g.bodyW), Math.ceil(g.plotH + 2 * PAD), C.mir(`<g transform="translate(0 ${PAD})">${svg}</g>${idp === 'c' ? `<g id="edl" transform="translate(0 ${PAD})"></g>` : ''}`, g.bodyW),
    disp.lith === 'pattern' ? StratPatterns.defs(idp, D.lithologies, sp.pat) : '');
  // the unit found by search keeps an orange outline until another is picked
  function markHl() {
    $$('#body .hl').forEach(e => e.classList.remove('hl'));
    if (hl != null) $$(`#body [data-o="${hl}"]`).forEach(e => e.classList.add('hl'));
  }
  // redraw in place after a display change, keeping the scroll position
  function redraw() {
    if (!G) return;
    const top = vp.scrollTop, left = vp.scrollLeft;
    render(); vp.scrollTop = top; vp.scrollLeft = left; renderAxis(); syncTools();
    if (panel === 'display' || panel === 'legend' || panel === 'edit' || panel === 'countries') refreshPanel();
  }

  // the time scale is redrawn while scrolling so long eras, periods and megasequences keep their names on screen
  function renderAxis() {
    if (!G) return;
    const H = Math.ceil(G.plotH + 2 * PAD);
    axisTop = vp.scrollTop;
    const win = {y0: vp.scrollTop - PAD, y1: vp.scrollTop + vp.clientHeight - G.headH - PAD};
    $('#axis').innerHTML = svgWrap(G.axisW, H, C.mir(`<rect width="${G.axisW}" height="${H}" fill="#FFFFFF"/><g transform="translate(0 ${PAD})">${C.axisBody(D, spec(), G, win, opts())}</g>`, G.axisW));
  }
  let araf = 0, axisTop = -1;
  // sideways scrolling leaves the time scale as it is
  const axisSoon = () => { if (!araf && vp.scrollTop !== axisTop) araf = requestAnimationFrame(() => { araf = 0; renderAxis(); }); };

  /* ---------- zooming ----------
     Two zooms, each on its own: the ages (k, up and down) and the width of the columns (w, left and right). What is under the
     fingers or the pointer stays there on both sides; the scale that is not asked for stays exactly as it was. Nothing is
     hidden or snapped: the chart is as wide and as long as its columns and ages, and scrolls.
     zoomFrom() keeps the view a zoom starts from; target() works out the view at two scales; showView() draws it. */
  const zoomFrom = () => ({k: state.k, w: state.w, G, sl: exact(1), st: exact(0), off: offFor(G)});
  // where the last zoom put the view. The browser rounds a scroll place to whole px; many small steps would add that up
  let put = null;
  const exact = i => { const now = i ? vp.scrollLeft : vp.scrollTop; return put && put.G === G && Math.abs(put.now[i] - now) < 0.01 ? put.want[i] : now; };
  // where the first column edge on the left is on the screen, px from the left of the chart box
  const edge = (g, off, sl) => (I.ar ? off : g.axisW) - sl;
  // the middle of the columns in view, beside an open side panel
  function midView() {
    const pw = !phone() && panel ? $('#panel').offsetWidth : 0, w = vp.clientWidth - G.axisW - pw;
    return {x: (I.ar ? pw : G.axisW) + Math.max(0, w) / 2, y: vp.clientHeight / 2};
  }
  // s: from zoomFrom; k, w: the scales asked for; o: {x0, y0} where the zoom began, {x, y} where it is now
  function target(s, k, w, o) {
    k = clampK(k); w = clampW(w);
    const g = geomAt({k, w}), far = farRoom(g), off = I.ar ? far : 0;
    // the age under the fingers
    const ym = s.G.headH + PAD, y0 = Math.max(ym, o.y0), ma = (s.st + y0 - ym) / s.k;
    const st = Math.max(0, Math.min(g.headH + Math.ceil(g.plotH + 2 * PAD) - vp.clientHeight, ma * k + g.headH + PAD - (y0 + o.y - o.y0)));
    // the place under them across the columns
    const max = Math.max(0, far + g.axisW + Math.ceil(g.bodyW) - vp.clientWidth);
    const part = Math.max(0, Math.min(1, (o.x0 - edge(s.G, s.off, s.sl)) / s.G.bodyW));
    const sl = (I.ar ? off : g.axisW) - (o.x - part * g.bodyW) - (part <= 0 || part >= 1 ? edge(s.G, s.off, s.sl) + part * s.G.bodyW - o.x0 : 0);
    // room after the last column left by a change made in place: as much of it as the view still needs
    const more = Math.max(0, Math.min(tail, I.ar ? -sl : sl - max));
    return {k, w, G: g, off: I.ar ? off + more : 0, tail: more, st, sl: I.ar ? Math.max(0, Math.min(max, sl) + more) : Math.max(0, Math.min(max + more, sl))};
  }
  function showView(t) {
    state.k = t.k; state.w = t.w; tail = t.tail;
    render(t.G);
    vp.scrollTop = t.st; vp.scrollLeft = t.sl;
    put = {G, want: [t.st, t.sl], now: [vp.scrollTop, vp.scrollLeft]};
    renderAxis(); syncZoom(); readout(); save();
  }
  // x, y: px from the top left of the chart box; the middle of the view when left out
  function zoomTo(k, w, x, y) {
    if (!G || !state.isos.length) return;
    const m = midView(), s = zoomFrom();
    x = x == null ? m.x : x; y = y == null ? m.y : y;
    const t = target(s, k, w, {x0: x, y0: y, x, y});
    if (Math.abs(t.k / s.k - 1) < 1e-6 && Math.abs(t.w / s.w - 1) < 1e-6) return;
    showView(t);
  }
  /* ---------- countries and areas added or taken out in place ----------
     The columns in view stay where they are on the screen, at the same width and at the same ages; the rest is reached by
     scrolling. Places are counted along the reading direction from the time scale, in px: a column at x in the layout stands
     at x - S, where S is how far the columns are scrolled. */
  // the columns of a layout: their key, country and place
  const colsOf = g => g.isos.flatMap(iso => g.subs(iso).map(s => ({key: iso + '|' + s.sub_order, iso, x: g.X(iso, s.sub_order, 0)})));
  // the countries in L with add beside those in seen, never between them: on the side nearer to their usual place
  function beside(L, add, seen) {
    const all = allIsos(), at = i => all.indexOf(i), S = L.filter(i => seen.includes(i));
    const put = (list, i) => { const n = list.findIndex(x => at(x) > at(i)); list.splice(n < 0 ? list.length : n, 0, i); };
    const cut = S.length ? L.indexOf(S[0]) : 0, end = S.length ? L.indexOf(S[S.length - 1]) + 1 : 0;
    const a = L.slice(0, cut), b = L.slice(end);
    inOrder(add).filter(i => !L.includes(i)).forEach(i => put(S.filter(x => at(x) < at(i)).length < S.length / 2 ? a : b, i));
    return a.concat(L.slice(cut, end), b);
  }
  // change: changes state.isos or state.subs, given the countries in view; iso: the country whose areas change, held first
  function inPlace(change, iso) {
    if (!G || !state.isos.length) { change([]); draw(true); return; }
    if (vp.clientWidth !== drawnAt[0] || vp.clientHeight !== drawnAt[1]) draw(true);   // the window has just changed size
    const g0 = G, k = state.k, px = g0.subW, st0 = exact(0), sl0 = exact(1), cw = vp.clientWidth;
    const S0 = I.ar ? offFor(g0) + g0.bodyW + g0.axisW - cw - sl0 : sl0;
    const V = Math.max(1, cw - g0.axisW - (!phone() && panel ? $('#panel').offsetWidth : 0));
    const old = colsOf(g0).map(c => Object.assign(c, {u: c.x - S0, part: Math.min(c.x - S0 + px, V) - Math.max(c.x - S0, 0)})), seen = old.filter(c => c.part > 1);
    change([...new Set(seen.map(c => c.iso))]);
    hideTip();
    // drawn again when scroll bars came or went with the new size, so that the resize that follows finds nothing to do
    for (let n = 0; n < 3; n++) {
      const size = [vp.clientWidth, vp.clientHeight];
      hold = {k};
      hold.w = state.w = px / widths(spec()).fit;
      hold.head = {key: headKey(clampW(state.w)), h: g0.headH};
      const g = geomAt(state), now = colsOf(g), xOf = Object.fromEntries(now.map(c => [c.key, c.x]));
      // columns that keep their places beside each other share one S: the S that holds the most of what was in view
      const L = [];
      const tally = cs => cs.forEach(c => { const S = xOf[c.key] - c.u, e = L.find(e => Math.abs(e.S - S) < 0.5); if (e) e.part += c.part; else L.push({S, part: c.part}); });
      const kept = seen.filter(c => c.key in xOf), half = Math.min(px, V) / 2 - 0.5, own = kept.filter(c => c.iso === iso && c.part >= half);
      tally(own.length ? own : kept);
      const best = L.reduce((a, e) => !a || e.part > a.part + 0.5 ? e : a, null), end = Math.max(0, farRoom(g) + g.axisW + Math.ceil(g.bodyW) - size[0]);
      let S;
      if (best && best.part >= half) S = Math.max(0, best.S);
      else {
        // none of the columns in view is left: the next one takes the place, or the last one when there is none after it
        const i = seen.length ? old.indexOf(seen[0]) : 0, next = old.slice(i).find(c => c.key in xOf);
        S = next ? Math.max(0, Math.min(end, xOf[next.key] - Math.max(0, old[i].u))) : end;
      }
      const more = Math.max(0, S - end), far = farRoom(g) + more;
      fitAt = kFit(); drawnAt = size;
      showView({k, w: clampW(state.w), G: g, tail: more, st: Math.max(0, st0 + g.headH - g0.headH), sl: Math.max(0, I.ar ? far + g.bodyW + g.axisW - size[0] - S : S)});
      if (vp.clientWidth === size[0] && vp.clientHeight === size[1]) break;
    }
    syncTools(); refreshPanel();
  }
  let raf = 0, pend = null;
  function zoomSoon(k, w, x, y) {
    pend = [k, w, x, y];
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; zoomTo(...pend); });
  }
  // the scales asked for last, also when they are not drawn yet
  const asked = () => pend && raf ? pend : [state.k, state.w];
  // fit an interval into the view and scroll to it; the columns keep their width. iso: widen them until this country fills
  // the screen, unless they are wider already (Find and the links to a unit)
  function fitInterval(top, base, smooth, iso) {
    const span = Math.max(0.05, base - top);
    if (iso) { const sp = spec(); state.w = clampW(Math.max(state.w, fill(sp, widths(sp), iso))); }
    state.k = clampK(Math.max(160, vp.clientHeight - geomAt({k: 1, w: state.w}).headH - 2 * PAD - 1) / span);
    keepX(() => render());
    const y = (top - state.young) * state.k;
    vp.scrollTo({top: Math.max(0, y), behavior: smooth ? 'smooth' : 'auto'});
    syncZoom(); readout(); save();
  }

  let drawnAt = [0, 0], fitAt = 0, midAt = null;
  function draw(keepScroll) {
    if (!D || $('#v-columns').hidden) return;
    const turned = drawnAt[0] && vp.clientWidth !== drawnAt[0];
    const wasFit = keepScroll && G && fitAt && state.k <= fitAt * 1.0001;   // all the ages were in view: they stay so in the new size
    if (vp.clientHeight !== drawnAt[1] || turned || !G) delete hold.k;
    if (turned || !G) { tail = 0; delete hold.head; }
    drawnAt = [vp.clientWidth, vp.clientHeight];
    hideTip();
    $('#empty').hidden = state.isos.length > 0;
    $('#grid').hidden = !state.isos.length;
    syncTools();
    if (!state.isos.length) { G = null; lastSeen = null; readout(); refreshPanel(); return; }
    const at = keepScroll && G ? maAt(G.headH + PAD) : state.at, fresh = !G;
    if (fresh) head0.key = '';
    if (state.zf) { state.k = kFit() * state.zf; state.zf = null; }
    fitAt = kFit();
    state.k = clampK(wasFit ? fitAt : state.k || fitAt);
    let x = state.x, mid = null;
    if (state.wf) {
      // links and views from before the two zooms: a country that filled the screen, or columns that had widened with the ages
      const sp = spec(), W = widths(sp);
      if (state.isos.includes(state.wf)) { state.w = fill(sp, W, state.wf); mid = state.wf; } else state.w = Math.max(1, Math.min(sp.subMin / W.fit, state.k / fitAt));
      delete state.wf;
    }
    if (fresh) { render(); toStart(); if (x != null) toMid(x); else if (mid) toMid((G.colX[mid] + G.colW[mid] / 2) / G.bodyW); }
    else if (turned && midAt != null) { const m = midAt; render(); toMid(m); }   // another width of the window: the same columns stay in the middle
    else keepX(() => render());
    $('#loading').hidden = true;
    if (at != null) vp.scrollTop = (at - state.young) * state.k;
    renderAxis(); syncZoom(); readout(); save(); refreshPanel();
  }
  function save() {
    if (G && state.isos.length) { state.at = maAt(G.headH + PAD); state.x = midX(); if (vp.clientWidth === drawnAt[0]) midAt = state.x; }
    store.set('view5', {young: state.young, old: state.old, isos: isFirst(state.isos) ? null : state.isos, subs: state.subs, k: state.k <= fitAt * 1.0001 ? null : state.k, at: state.at,
      w: state.w, x: state.x});
    syncHash();
  }
  /* ---------- share links: the address after #columns? holds the view and the settings ---------- */
  const num = n => +(+n).toFixed(2);
  // the countries are always named, in the order shown: c=OMN.YEM.SAU, or c=all for all in the usual order (links made before 26 December 2026 leave them out when all are shown).
  // bare: for the address bar, which stays plain while the view is that of a first visit
  function viewQuery(bare) {
    if (!D || !state.isos) return '';
    const q = ['c=' + (state.isos.join() === allIsos().join() ? 'all' : state.isos.join('.'))];
    const a = Object.entries(state.subs || {}).filter(([iso, L]) => state.isos.includes(iso) && L && L.length).map(([iso, L]) => iso + '-' + L.join('-'));
    if (a.length) q.push('a=' + a.join('.'));
    if (state.young !== 0 || state.old !== D.oldest) q.push('y=' + num(state.young), 'o=' + num(state.old));
    // z: the vertical zoom; cw: the horizontal one, the width of the columns (named beside z too, so the link is not read as an older one)
    const z = G && state.k ? state.k / kFit() : 1, wide = G && state.w > 1.005;
    if (z > 1.01) q.push('z=' + num(z));
    if (z > 1.01 || wide) q.push('cw=' + +state.w.toFixed(3));
    if (wide && state.x != null) q.push('x=' + (+state.x).toFixed(4));
    if (state.at != null && state.at > state.young + 0.01) q.push('t=' + num(state.at));
    const hid = COLS.filter(k => !disp.cols[k]);
    if (hid.length) q.push('h=' + hid.join('.'));
    if (mfsOn.size) q.push('m=' + (mfsOn.size === D.mfs.length ? 'all' : [...mfsOn].join('.')));
    if (disp.lith === 'pattern') q.push('l=p');
    if (disp.members) q.push('mem=1');
    if (disp.setting) q.push('f=' + disp.setting);
    if (disp.size !== 'm') q.push('s=' + disp.size);
    if (disp.tbg) q.push('b=1');
    if (bare && q.length === 1 && isFirst(state.isos)) q.pop();
    if (I.ar) q.push('lang=ar');
    return q.join('&');
  }
  function shareUrl() {
    const q = viewQuery();
    return location.href.split('#')[0] + '#columns' + (q ? '?' + q : '');
  }
  function syncHash() {
    if (!D || $('#v-columns').hidden) return;
    const q = viewQuery(true), h = '#columns' + (q ? '?' + q : '');
    if (location.hash !== h) { try { history.replaceState(null, '', h); } catch (e) { /* not allowed here */ } }
  }
  // read a shared address; values not in it keep this browser's settings
  function readQuery() {
    const i = location.hash.indexOf('?');
    if (i < 0) return;
    const p = new URLSearchParams(location.hash.slice(i + 1)), all = allIsos();
    const n = k => { const v = parseFloat(p.get(k)); return isFinite(v) ? v : null; };
    // a link that names no countries was made with all of them, unless it only gives the language
    const own = p.has('c') ? (p.get('c') === 'all' ? all : known(p.get('c').split('.'))) : [...p.keys()].every(k => k === 'lang') ? state.isos : all;
    if (own.length) state.isos = own;
    overview();
    // links made before the two zooms give fo (the country that filled the screen), w, or z alone, when the columns widened with the ages
    if (n('cw') >= 1) state.w = Math.min(40, n('cw'));
    else if (state.isos.length > 1 && state.isos.includes(p.get('fo'))) state.wf = p.get('fo');
    else if (n('w') >= 1) state.w = Math.min(40, n('w'));
    else if (n('z') > 1) state.wf = 'ages';
    if (n('x') != null) state.x = Math.max(0, Math.min(1, n('x')));
    state.subs = {};
    if (p.has('a')) p.get('a').split('.').forEach(x => { const [iso, ...L] = x.split('-'); if (all.includes(iso)) state.subs[iso] = L.map(Number).filter(v => v > 0); });
    const y = n('y'), o = n('o');
    if (y != null && o != null && o > y) { state.young = Math.max(0, y); state.old = Math.min(D.oldest, o); } else { state.young = 0; state.old = D.oldest; }
    state.k = null; state.zf = n('z'); state.at = n('t') != null ? n('t') : state.young;
    const hid = (p.get('h') || '').split('.');
    COLS.forEach(k => { disp.cols[k] = !hid.includes(k); });
    mfsOn.clear();
    if (p.get('m') === 'all') D.mfs.forEach(m => mfsOn.add(m.code));
    else if (p.has('m')) p.get('m').split('.').forEach(c => { if (D.mfsByCode[c]) mfsOn.add(c); });
    disp.lith = p.get('l') === 'p' ? 'pattern' : 'flat';
    if (p.has('mem')) disp.members = p.get('mem') === '1';   // a link without mem keeps this browser's choice
    disp.setting = ['O', 'S'].includes(p.get('f')) ? p.get('f') : '';
    disp.size = SIZE[p.get('s')] ? p.get('s') : 'm';
    disp.tbg = p.get('b') === '1';
    applySize();
    disp.mfs = [...mfsOn]; store.set('display', disp);
    // an item to open from a page link: a formation (u=id), a flooding surface (mfs=code) or a megasequence (ap=code)
    const u = parseInt(p.get('u'), 10);
    openItem = isFinite(u) ? {u} : p.get('mfs') ? {mfs: p.get('mfs')} : p.get('ap') ? {ap: p.get('ap')} : null;
  }
  let openItem = null;
  // opened once the under review notice is closed, or straight away when it already is
  function afterNotice(f) {
    const n = $('#notice');
    if (!n || n.hidden) return setTimeout(f, 80);
    document.addEventListener('notice-closed', () => setTimeout(f, 80), {once: true});
  }
  function openPending() {
    const it = openItem;
    openItem = null;
    if (!it || !D || $('#v-columns').hidden) return;
    afterNotice(() => {
      if ($('#v-columns').hidden) return;
      if (it.u != null && D.unit[it.u]) return goUnit(it.u);
      if (it.mfs && D.mfsByCode[it.mfs]) return goMfs(it.mfs);
      if (it.ap && D.tms.find(x => x.code === it.ap)) return goAp(it.ap);
    });
  }
  // pin a popup on an element of the chart, kept inside the part of the chart that is in view
  function pinOn(sel, key) {
    requestAnimationFrame(() => {
      const el = $(sel);
      if (!el) return;
      const r = el.getBoundingClientRect(), v = vp.getBoundingClientRect();
      const x = Math.max(v.left + 8, Math.min(v.right - 8, key[0] === 'a' ? r.left + r.width / 2 : (v.left + v.right) / 2));
      const y = Math.max(v.top + G.headH + 4, Math.min(v.bottom - 4, r.top + Math.min(r.height / 2, 40)));
      backKey = [key, null];
      show(key, x, y, true);
    });
  }
  function inRange(top, base) { if (top < state.young || base > state.old) { state.young = 0; state.old = D.oldest; G = null; } }
  function goMfs(code) {
    const m = D.mfsByCode[code];
    if (!mfsOn.has(code)) { mfsOn.add(code); saveDisp(); }
    inRange(m.age_ma, m.age_ma);
    hl = null;
    if (phone()) openPanel(null);
    draw(true);
    fitInterval(Math.max(state.young, m.age_ma - 8), Math.min(state.old, m.age_ma + 8), false);
    pinOn(`#body [data-k="m${code}"]`, 'm' + code);
  }
  function goAp(code) {
    const a = D.tms.find(x => x.code === code);
    inRange(a.top_ma, a.base_ma);
    hl = null;
    if (phone()) openPanel(null);
    draw(true);
    fitInterval(Math.max(state.young, a.top_ma), Math.min(state.old, a.base_ma), false);
    pinOn(`#grid [data-k="a${code}"]`, 'a' + code);
  }
  function visible() {
    if (!G) return null;
    const top = Math.max(state.young, maAt(G.headH + PAD)), base = Math.min(state.old, maAt(vp.clientHeight));
    return {young: +top.toFixed(1), old: +Math.max(top + 0.1, base).toFixed(1)};
  }
  function readout() {
    const v = visible(), box = $('#readout'), long = box.textContent.length;
    box.textContent = v ? _(`${fmt(v.young)}–${fmt(v.old)} Ma in view · `, `${fmt(v.young)}–${fmt(v.old)} م.س معروضة · `) + nCountries(state.isos.length) : '';
    if (tablet() && box.textContent.length !== long) fitBar();   // it shows only where the one bar has room for all of it
  }
  // the two sliders, each on a log scale: the ages from all in view to the closest zoom, the columns from all of them side by
  // side (or narrower, after a country or area was taken out) to one area as wide as the screen. The same two are in the Settings menu while the toolbar has no room for them
  const SL = {zoom: () => [Math.log(clampK(0)), Math.log(clampK(Infinity)), Math.log(state.k)], zoomx: () => [Math.log(clampW(1e-9)), Math.log(wMax()), Math.log(state.w)]};
  function syncZoom() {
    Object.keys(SL).forEach(id => {
      const [a, b, v] = SL[id](), none = b - a < 1e-6;
      $$(`#${id}, #more [data-z="${id}"]`).forEach(e => { e.value = none ? 0 : Math.round((v - a) / (b - a) * 1000); e.disabled = none; });
    });
  }
  function slide(id, v) {
    const [a, b] = SL[id](), to = Math.exp(a + (b - a) * v / 1000), [k, w] = asked();
    zoomSoon(id === 'zoom' ? to : k, id === 'zoom' ? w : to);
  }
  Object.keys(SL).forEach(id => $('#' + id).addEventListener('input', e => slide(id, +e.target.value)));

  let st = 0;
  vp.addEventListener('scroll', () => {
    if (!pinned) hideTip();
    if (G && vp.clientWidth === drawnAt[0]) midAt = midX();
    axisSoon();
    clearTimeout(st); st = setTimeout(() => { readout(); save(); if (panel === 'export' || panel === 'share') refreshPanel(); if (panel === 'legend') legendList(); }, 120);
  }, {passive: true});
  // Ctrl or Cmd and the wheel, and trackpad pinch, zoom the ages; with Shift as well, the columns; the plain wheel scrolls
  vp.addEventListener('wheel', e => {
    if (!(e.ctrlKey || e.metaKey) || !G) return;
    e.preventDefault();
    const r = vp.getBoundingClientRect(), cols = e.shiftKey, [k, w] = asked();
    // with Shift many browsers turn the wheel into a sideways one
    const d = cols && Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY, dy = Math.max(-50, Math.min(50, e.deltaMode ? d * 16 : d)), f = Math.exp(-dy * 0.01);
    zoomSoon(cols ? k : clampK(k * f), cols ? clampW(w * f) : w, e.clientX - r.left, e.clientY - r.top);
  }, {passive: false});
  /* Two-finger pinch on touch screens. The line between the fingers picks the zoom, once for each pinch, when they have moved
     apart or together by START px: within 30 degrees of upright the ages, within 30 degrees of level the columns, between
     these both. So a slightly crooked pinch leaves the other zoom alone, and turning the fingers later changes nothing. While
     the fingers move, the drawn chart is only stretched to where the redrawn one will be (cheap, so no move is lost on a slow
     phone); it is drawn again when the fingers lift, in the same place. The second finger takes the gesture away from the
     browser's own scrolling, so Android Chrome passes every move here. */
  const START = 8;
  let pinch = null;
  const span = t => [Math.abs(t[0].clientX - t[1].clientX), Math.abs(t[0].clientY - t[1].clientY)];
  const centre = t => { const r = vp.getBoundingClientRect(); return {x: (t[0].clientX + t[1].clientX) / 2 - r.left, y: (t[0].clientY + t[1].clientY) / 2 - r.top}; };
  const parts = () => [$('#body'), $('#axis'), $('#heads')];
  vp.addEventListener('touchstart', e => {
    if (e.touches.length !== 2 || !G || pinch) return;
    e.preventDefault();
    const s = zoomFrom(), c = centre(e.touches);
    pinch = {s, v0: span(e.touches), d: 0, ages: false, cols: false, o: {x0: c.x, y0: c.y, x: c.x, y: c.y}, k: s.k, w: s.w, raf: 0, t: null};
    // kept as a picture while it is stretched, not drawn anew at every step
    parts().forEach(el => { el.style.willChange = 'transform'; });
    hideTip();
  }, {passive: false});
  vp.addEventListener('touchmove', e => {
    if (!pinch || e.touches.length !== 2) return;
    if (e.cancelable) e.preventDefault();
    const c = centre(e.touches), v = span(e.touches), d = Math.hypot(...v), d0 = Math.hypot(...pinch.v0);
    if (!pinch.d && Math.abs(d - d0) >= START) {
      const [x, y] = d > d0 ? v : pinch.v0, a = Math.atan2(y, x) * 180 / Math.PI;   // the longer line tells the direction better
      pinch.d = Math.max(10, d); pinch.ages = a > 30; pinch.cols = a < 60;
    }
    const f = pinch.d ? d / pinch.d : 1;
    if (pinch.ages) pinch.k = pinch.s.k * f;
    if (pinch.cols) pinch.w = pinch.s.w * f;
    pinch.o.x = c.x; pinch.o.y = c.y;
    if (!pinch.raf) pinch.raf = requestAnimationFrame(() => { if (pinch) { pinch.raf = 0; stretch(pinch); } });
  }, {passive: false});
  // move and scale what is drawn onto the view the fingers ask for
  function stretch(pz) {
    const t = pz.t = target(pz.s, pz.k, pz.w, pz.o), s = pz.s, g = s.G;
    const sx = t.G.bodyW / g.bodyW, sy = t.k / s.k, ty = t.G.headH - t.st + PAD * (1 - sy) - g.headH + s.st;
    const tx = edge(t.G, t.off, t.sl) - edge(g, s.off, s.sl);
    const [body, axis, heads] = parts();
    parts().forEach(el => { el.style.transformOrigin = '0 0'; });
    body.style.transform = `translate(${tx}px, ${ty}px) scale(${sx}, ${sy})`;
    axis.style.transform = `translateY(${ty}px) scaleY(${sy})`;
    heads.style.transform = `translateX(${tx}px) scaleX(${sx})`;
  }
  const endPinch = e => {
    if (!pinch || (e.type === 'touchend' && e.touches.length >= 2)) return;
    const pz = pinch;
    pinch = null;
    cancelAnimationFrame(pz.raf);
    parts().forEach(el => { el.style.transform = el.style.transformOrigin = el.style.willChange = ''; });
    if (pz.t || pz.d) showView(target(pz.s, pz.k, pz.w, pz.o));
  };
  vp.addEventListener('touchend', endPinch);
  vp.addEventListener('touchcancel', endPinch);
  // Safari trackpad gestures, which have no direction: the ages, with Shift the columns; on an iPhone they come along with the
  // touches, which are handled above
  let g0 = null;
  vp.addEventListener('gesturestart', e => { e.preventDefault(); g0 = pinch ? null : {k: state.k, w: state.w, cols: e.shiftKey}; });
  vp.addEventListener('gesturechange', e => { e.preventDefault(); if (!g0 || pinch) return; const r = vp.getBoundingClientRect(); zoomSoon(g0.cols ? g0.k : g0.k * e.scale, g0.cols ? g0.w * e.scale : g0.w, e.clientX - r.left, e.clientY - r.top); });
  // + and - zoom the ages; with Shift, the columns (on many keyboards + is typed with Shift on the = key, so = stands for + here)
  vp.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const f = '+='.includes(e.key) ? 1.4 : '-_'.includes(e.key) ? 1 / 1.4 : 0;
    if (!f) return;
    e.preventDefault();
    const [k, w] = asked();
    zoomTo(e.shiftKey ? k : k * f, e.shiftKey ? w * f : w);
  });
  let rt = 0;
  // redraw only when the chart's box really changed size since the last drawing, so an open popup stays
  // (scroll bars that appear after a zoom, or a phone keyboard, change that size: a popup opened by the reader is put back)
  new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => {
    if (vp.clientWidth === drawnAt[0] && vp.clientHeight === drawnAt[1]) return;
    const keep = !tip.hidden && pinned ? {key: tipKey, cls: tip.className} : null;
    draw(true);
    if (keep) { tip.hidden = false; pinned = true; tipKey = keep.key; tip.className = keep.cls; keepIn(); }
  }, 120); }).observe(vp);

  /* ---------- toolbar and panels ---------- */
  function syncTools() {
    $$('#toolbar [data-tool]:not([data-tool="map"])').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === panel)));
    const m = $('#toolbar [data-act="mfs"]');
    if (m) { m.setAttribute('aria-pressed', String(mfsOn.size > 0)); m.dataset.tip = mfsOn.size ? _('Hide all MFS lines', 'إخفاء كل خطوط أسطح الغمر') : _('Show all MFS lines', 'إظهار كل خطوط أسطح الغمر'); }
    const mb = $('#toolbar [data-act="members"]');
    if (mb) mb.setAttribute('aria-pressed', String(!!disp.members));
    const fb = $('#toolbar [data-act="setting"]');
    if (fb) { fb.setAttribute('aria-pressed', String(!!disp.setting)); fb.dataset.tip = _('Outcrop or subsurface', 'منكشف أو تحت السطح') + (disp.setting ? _(': ', ': ') + setName(disp.setting) : ''); }
  }
  // the outcrop and subsurface filter: units not known in the chosen setting fade; a unit known in both stays under either
  const SET0 = {'': ['All', 'الكل'], O: ['Outcrop', 'منكشف'], S: ['Subsurface', 'تحت السطح'], OS: ['Outcrop and subsurface', 'منكشف وتحت السطح']};
  const setName = s => _(SET0[s][0], SET0[s][1]);
  function setSetting(s) { disp.setting = s; saveDisp(); redraw(); }
  // Show members: draws the members with a draft age as slices inside their formations (off until switched on)
  function toggleMembers() { disp.members = !disp.members; saveDisp(); redraw(); if (disp.members) memHint(); }
  // with members on but no member name fitting in the view, a short note says to zoom in
  let mhT = 0;
  document.addEventListener('notice-closed', () => setTimeout(memHint, 400));
  function memHint() {
    const h = $('#mhint');
    if (!h || !disp.members || $('#v-columns').hidden || $('#body text.ml')) return;
    if (!$('#body [data-k^="e"]')) return;
    h.textContent = phone() ? _('Members shown. Pinch up and down to read their names.', 'الأعضاء معروضة. باعد بين إصبعيك رأسيًا لقراءة أسمائها.')
      : _('Members shown. Zoom the ages to read their names.', 'الأعضاء معروضة. كبّر الأعمار لقراءة أسمائها.');
    h.hidden = false;
    clearTimeout(mhT); mhT = setTimeout(() => { h.hidden = true; }, 4000);
  }
  function toggleAllMfs() {
    if (mfsOn.size) mfsOn.clear(); else D.mfs.forEach(m => mfsOn.add(m.code));
    saveDisp(); redraw();
  }
  function setLith(mode) { disp.lith = mode; saveDisp(); redraw(); }
  $('#corner').addEventListener('click', e => {
    if (!e.target.closest('.agex')) return;
    ageOpen = !ageOpen; store.set('ageOpen', ageOpen);
    keepX(() => redraw());
  });
  // the toolbar keeps the everyday tools and the rest sit in the menu behind the Settings gear, with their names: on a phone
  // five icons stay beside it; on a tablet held upright the two zooms are in it; on a narrow desktop window Show all and then the two zooms also move into that menu (fitBar)
  const MORE_PHONE = ['members', 'range', 'compare', 'map', 'all', 'share', 'export', 'display'];
  const MORE_DESK = ['members', 'range', 'compare', 'map', 'share', 'export', 'display'];
  let barOver = [];
  const moreList = () => phone() ? MORE_PHONE : barOver.concat(MORE_DESK);
  // on a tablet the tools stand in the top bar, between the logo and the pages: one bar in place of two
  function placeBar() {
    const bar = $('#toolbar'), up = tablet();
    if (up === (bar.parentElement === $('.top'))) return;
    if (up) $('.top .tabs').before(bar); else $('#v-columns').prepend(bar);
  }
  function fitBar() {
    placeBar();
    const bar = $('#toolbar'), top = $('.top');
    $$('#toolbar .over').forEach(e => e.classList.remove('over'));
    top.classList.remove('noread', 'noname', 'slim');
    barOver = [];
    if (phone() || !bar.offsetWidth) return;
    const full = () => bar.scrollWidth > bar.clientWidth + 1;
    if (tablet()) {
      // held upright, the two zooms are in the menu. For want of room these go first: the ages in view, the name beside the
      // logo, some of the length of the sliders
      if (matchMedia('(orientation: portrait)').matches) { $$('#toolbar .zs').forEach(e => e.classList.add('over')); barOver.push('zoom', 'zoomx'); }
      top.classList.add('fitting');
      for (const c of ['noread', 'noname', 'slim']) if (full()) top.classList.add(c);
      top.classList.remove('fitting');
      if (barOver.length) { if (full()) { $('#toolbar [data-act="all"]').classList.add('over'); barOver.unshift('all'); } return; }
    }
    if (full()) { $('#toolbar [data-act="all"]').classList.add('over'); barOver.push('all'); }
    if (full()) { $$('#toolbar .zs').forEach(e => e.classList.add('over')); barOver.push('zoom', 'zoomx'); }
  }
  const moreMenu = $('#more');
  function closeMore() { if (!moreMenu.hidden) { moreMenu.hidden = true; $$('#toolbar [aria-haspopup="menu"]').forEach(b => b.setAttribute('aria-expanded', 'false')); } }
  function openMore(btn) {
    moreMenu.innerHTML = '<ul>' + moreList().map(k => {
      if (SL[k]) return `<li><label class="zrow">${icon(ICON[k], 18)}<span>${k === 'zoom' ? _('Vertical zoom', 'تكبير رأسي') : _('Horizontal zoom', 'تكبير أفقي')}</span><input type="range" min="0" max="1000" data-z="${k}" aria-label="${esc($('#' + k).getAttribute('aria-label'))}"></label></li>`;
      const b = $(`#toolbar [data-tool="${k}"], #toolbar [data-act="${k}"]`);
      const sw = k === 'members', on = sw && !!disp.members;
      return `<li><button type="button" ${b.dataset.tool ? 'data-tool' : 'data-act'}="${k}"${sw ? ` role="menuitemcheckbox" aria-checked="${on}"` : ' role="menuitem"'}>${icon(ICON[k], 18)}<span>${esc(b.getAttribute('aria-label'))}</span>${on ? `<span class="on">${icon('check', 16)}</span>` : ''}</button></li>`; }).join('') + '</ul>';
    moreMenu.dataset.of = 'more';
    moreMenu.setAttribute('aria-label', _('Settings', 'الإعدادات'));
    if (G) syncZoom();
    placeMenu(btn);
  }
  // the filter's three choices open from its own icon, in the same small menu
  function openSetting(btn) {
    moreMenu.innerHTML = '<ul>' + ['', 'O', 'S'].map(s => `<li><button type="button" role="menuitemradio" aria-checked="${s === (disp.setting || '')}" data-set="${s}"><span>${esc(setName(s))}</span>${s === (disp.setting || '') ? `<span class="on">${icon('check', 16)}</span>` : ''}</button></li>`).join('') + '</ul>';
    moreMenu.dataset.of = 'setting';
    moreMenu.setAttribute('aria-label', _('Outcrop or subsurface', 'منكشف أو تحت السطح'));
    placeMenu(btn);
  }
  function placeMenu(btn) {
    moreMenu.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    const r = btn.getBoundingClientRect(), m = moreMenu.getBoundingClientRect();
    moreMenu.style.left = Math.max(8, Math.min(innerWidth - m.width - 8, I.ar ? r.left : r.right - m.width)) + 'px';
    // the phone toolbar is at the bottom, so the menu opens above it; on a desktop it opens below the toolbar
    moreMenu.style.top = (phone() ? Math.max(8, r.top - m.height - 6) : Math.min(innerHeight - m.height - 8, r.bottom + 6)) + 'px';
    moreMenu.querySelector('button').focus();
  }
  moreMenu.addEventListener('input', e => { if (e.target.dataset.z) slide(e.target.dataset.z, +e.target.value); });
  moreMenu.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; closeMore(); if (b.dataset.set != null) setSetting(b.dataset.set); else toolAct(b); });
  document.addEventListener('pointerdown', e => { if (!moreMenu.hidden && !e.target.closest('#more') && !e.target.closest('#toolbar [aria-haspopup="menu"]')) closeMore(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !moreMenu.hidden) { e.stopImmediatePropagation(); closeMore(); } }, true);
  window.addEventListener('resize', () => { closeMore(); fitBar(); });
  fitBar();
  $('#toolbar').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const mine = !moreMenu.hidden && moreMenu.dataset.of === b.dataset.act;
    if (b.dataset.act === 'more' || b.dataset.act === 'setting') { closeMore(); if (!mine) (b.dataset.act === 'more' ? openMore : openSetting)(b); return; }
    toolAct(b);
  });
  function toolAct(b) {
    if (b.dataset.tool === 'edit' && !EDIT_TOOL) return;
    if (b.dataset.tool === 'map') return openMap({});
    if (b.dataset.tool) return openPanel(panel === b.dataset.tool ? null : b.dataset.tool);
    if (b.dataset.act === 'all') inPlace(seen => { state.isos = beside(state.isos, allIsos(), seen); state.subs = {}; });
    if (b.dataset.act === 'mfs') toggleAllMfs();
    if (b.dataset.act === 'members') toggleMembers();
  }
  $('#pclose').addEventListener('click', () => openPanel(null));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!rmenu.hidden) closeAreas(); else if (pinned) hideTip(); else if (panel) openPanel(null); } });

  const TITLES0 = {countries: ['Countries and areas', 'الدول والمناطق'], range: ['Age range', 'المدى العمري'], compare: ['Compare countries', 'مقارنة الدول'],
    export: ['Export', 'تصدير'], edit: ['Edit contacts', 'تحرير التماسات'], search: ['Find a formation', 'البحث عن تكوين'], share: ['Share this view', 'مشاركة هذا العرض'], legend: ['Legend', 'المفتاح'], display: ['Display', 'العرض']};
  const TITLES = new Proxy(TITLES0, {get: (o, k) => o[k] && _(o[k][0], o[k][1])});
  function openPanel(name) {
    const wasEdit = ed.on;
    panel = name;
    ed.on = name === 'edit';
    if (!ed.on) ed.sel = null;
    if (wasEdit !== ed.on && G) redraw();
    $('#panel').hidden = !name;
    const off0 = I.ar ? gridOff() : 0;
    $('.stage').classList.toggle('pan', !!name);   // room to scroll the last columns out from under the side panel
    padGrid();
    if (I.ar) vp.scrollLeft += gridOff() - off0;   // right to left that room is on the left: keep the same columns in view
    syncTools();
    if (name) { $('#ptitle').textContent = TITLES[name]; refreshPanel(); }
    if (name === 'search') { const i = $('#sq'); if (i) i.focus(); }
  }
  function refreshPanel() {
    if (!panel) return;
    if (panel === 'search' && $('#sq')) return;   // keep what is typed
    const P = {countries: pCountries, range: pRange, compare: pCompare, legend: pLegend, display: pDisplay, export: pExport, edit: pEdit, search: pSearch, share: pShare}[panel];
    $('#pbody').innerHTML = P();
    if (panel === 'legend') legendList();
  }
  // the area a country stands for; left out where its columns cover more of the country than the name says
  const area = iso => { const l = D.colLoc[iso]; return l && l.area_name && l.area_shown !== false ? I.tr('area', l.area_name) : ''; };

  function pCountries() {
    const multi = inOrder(state.isos).filter(iso => C.subsOf(D, iso).length > 1);
    const areas = multi.length ? '<div class="grp" style="margin-top:16px"><h3>' + _('Areas shown', 'المناطق المعروضة') + '</h3><p class="note" style="margin-top:0">' + _('Also from the country name in the chart.', 'أو من اسم الدولة في المخطط.') + '</p>' +
      multi.map(iso => {
        const on = C.shownSubs(D, iso, state.subs).map(s => s.sub_order);
        return `<div class="area"><b>${esc(cn(iso))}</b><div class="pills">` + C.subsOf(D, iso).map(s =>
          `<button type="button" class="pill" data-area="${iso}|${s.sub_order}" aria-pressed="${on.includes(s.sub_order)}">${esc(I.tr('area', s.name))}</button>`).join('') +
          `<button type="button" class="pill" data-areaall="${iso}">${_('All', 'الكل')}</button></div></div>`;
      }).join('') + '</div>' : '';
    const one = state.isos.length === 1;   // at least one country stays on
    return '<p class="note">' + _('Tick the countries to show. Pick a name to show that country alone.', 'حدد الدول المراد عرضها. اختر اسم دولة لعرضها وحدها.') + '</p><ul class="list cty">' + D.countries.map(c =>
      `<li><input type="checkbox" data-tick="${c.iso3}" aria-label="${esc(cn(c.iso3))}"${state.isos.includes(c.iso3) ? ' checked' + (one ? ' disabled' : '') : ''}><button type="button" data-one="${c.iso3}"${state.isos.length === 1 && state.isos[0] === c.iso3 ? ' class="on"' : ''}><b>${esc(cn(c.iso3))}</b>${area(c.iso3) ? `<small>${esc(area(c.iso3))}</small>` : ''}</button></li>`).join('') + '</ul>' + areas;
  }
  /* areas of a country to show: none listed means all; at least one stays on */
  function setAreas(iso, list) {
    const all = C.subsOf(D, iso).map(s => s.sub_order);
    list = all.filter(o => list.includes(o));
    if (!list.length) return false;
    inPlace(() => { if (list.length === all.length) delete state.subs[iso]; else state.subs[iso] = list; }, iso);
    return true;
  }
  function toggleArea(iso, order) {
    const on = C.shownSubs(D, iso, state.subs).map(s => s.sub_order);
    return setAreas(iso, on.includes(order) ? on.filter(o => o !== order) : on.concat(order));
  }
  // the menu beside a country name in the chart heading
  const rmenu = $('#rmenu');
  let rIso = null;
  /* the menu on a country heading: Show on map, then the areas to show (ticks apply on OK; All ticks them all;
     a tap outside closes it with no change) */
  function openAreas(iso, el) {
    rIso = iso;
    const on = C.shownSubs(D, iso, state.subs).map(s => s.sub_order), subs = C.subsOf(D, iso), many = subs.length > 1;
    rmenu.innerHTML = `<div class="z"><div class="rh"><b>${esc(cn(iso))}</b>${many ? `<small>${_('Areas to show', 'المناطق المعروضة')}</small>` : ''}</div>` +
      `<button type="button" class="rmap" data-rmap="1">${icon('map', 16)}<span>${_('Show on map', 'اعرض على الخريطة')}</span></button>` +
      (many ? '<ul>' + subs.map(s => `<li><label><input type="checkbox" data-ra="${s.sub_order}"${on.includes(s.sub_order) ? ' checked' : ''}>${esc(I.tr('area', s.name))}</label></li>`).join('') + '</ul>' +
        `<div class="rf"><button type="button" class="btn" data-raall="1">${_('All', 'الجميع')}</button><button type="button" class="btn ok" data-raok="1">${_('OK', 'موافق')}</button></div>` : '') + '</div>';
    rmenu.hidden = false;
    const r = el.getBoundingClientRect(), m = rmenu.getBoundingClientRect();
    rmenu.style.left = Math.max(8, Math.min(innerWidth - m.width - 8, I.ar ? r.left : r.right - m.width)) + 'px';
    rmenu.style.top = Math.min(innerHeight - m.height - 8, r.bottom + 4) + 'px';
  }
  function closeAreas() { rmenu.hidden = true; rIso = null; }
  // OK is off while no area is ticked, since a country shows at least one area
  rmenu.addEventListener('change', e => {
    if (!e.target.closest('[data-ra]')) return;
    const ok = $('#rmenu [data-raok]');
    if (ok) ok.disabled = !$$('#rmenu [data-ra]').some(x => x.checked);
  });
  rmenu.addEventListener('click', e => {
    if (!rIso) return;
    const iso = rIso;
    if (e.target.closest('[data-rmap]')) { closeAreas(); openMap({iso}); return; }
    if (e.target.closest('[data-raall]')) { $$('#rmenu [data-ra]').forEach(x => { x.checked = true; }); const ok = $('#rmenu [data-raok]'); if (ok) ok.disabled = false; return; }
    if (e.target.closest('[data-raok]')) {
      const list = $$('#rmenu [data-ra]').filter(x => x.checked).map(x => +x.dataset.ra);
      if (list.length) setAreas(iso, list);
      closeAreas();
    }
  });
  document.addEventListener('pointerdown', e => { if (!rmenu.hidden && !e.target.closest('#rmenu') && !e.target.closest('[data-k^="r"]') && !e.target.closest('[data-k^="c"]')) closeAreas(); });
  function presets() {
    const o = [[_('Whole record', 'السجل كاملًا'), 0, D.oldest]];
    D.eras.filter(e => e.top_ma < D.oldest).forEach(e => o.push([I.tr('ts', e.name), e.top_ma, Math.min(e.base_ma, D.oldest)]));
    const per = D.periods.filter(p => p.top_ma < D.oldest).map(p => [I.tr('ts', p.name), p.top_ma, Math.min(p.base_ma, D.oldest)]);
    const ms = D.tms.map(t => [t.code, t.top_ma, t.base_ma, I.tr('setting', t.plate_setting)]);
    return {o, per, ms};
  }
  function pRange() {
    const {o, per, ms} = presets();
    const pill = p => `<button type="button" class="pill" data-rng="${p[1]},${p[2]}" aria-pressed="${Math.abs(p[1] - state.young) < 1e-6 && Math.abs(p[2] - state.old) < 1e-6}"${p[3] ? ` title="${esc(p[3])}"` : ''}>${esc(p[0])}</button>`;
    return `<div class="grp"><h3>${_('Eras', 'الأحقاب')}</h3><div class="pills">${o.map(pill).join('')}</div></div>` +
      `<div class="grp"><h3>${_('Periods', 'العصور')}</h3><div class="pills">${per.map(pill).join('')}</div></div>` +
      `<div class="grp"><h3>${_('Megasequences', 'التتابعات الكبرى')}</h3><div class="pills">${ms.map(pill).join('')}</div></div>` +
      `<div class="grp"><h3>${_('Your own ages (Ma)', 'أعمار تختارها (م.س)')}</h3><div class="fields"><label>${_('Youngest', 'الأحدث')}<input id="ry" type="number" min="0" max="1000" step="0.1" inputmode="decimal" value="${fmt(state.young)}"></label>` +
      `<label>${_('Oldest', 'الأقدم')}<input id="ro" type="number" min="0" max="1000" step="0.1" inputmode="decimal" value="${fmt(state.old)}"></label></div>` +
      `<div class="row" style="margin-top:10px"><button type="button" class="btn primary" id="rapply">${_('Apply', 'تطبيق')}</button></div></div>`;
  }
  function pCompare() {
    return '<p class="note">' + _('Tick two or more countries to compare them side by side.', 'حدد دولتين أو أكثر لمقارنتهما جنبًا إلى جنب.') + '</p><ul class="list">' + D.countries.map(c =>
      `<li><label><input type="checkbox" value="${c.iso3}"${state.isos.includes(c.iso3) ? ' checked' : ''}><b>${esc(cn(c.iso3))}</b>${area(c.iso3) ? `<small>${esc(area(c.iso3))}</small>` : ''}</label></li>`).join('') +
      `</ul><div class="row"><button type="button" class="btn primary" id="capply">${_('Compare', 'قارن')}</button><button type="button" class="btn" id="cnone">${_('Clear', 'مسح')}</button></div><p class="msg" id="cmsg"></p>`;
  }
  /* ---------- the map ----------
     A pop-up over the page with the whole map in view. A tap on a country with one column goes to that column; a country with
     several areas is zoomed to first, and a tap on an area goes to its column. js/map.js draws the map and moves it. */
  const mapDlg = $('#mapdlg'), mapPane = $('#mpane');
  // at: {iso, sub, pin}: the country and area marked and the type locality pinned, each or none
  let mapAt = null, mapCtl = null, mapBack = null;
  function openMap(at) {
    hideTip(); closeAreas(); closeMore();
    if (phone() && panel) openPanel(null);
    if (!mapAt) mapBack = document.activeElement;
    if (mapCtl) { mapCtl.off(); mapCtl = null; }
    mapAt = Object.assign({iso: null, sub: null, pin: null}, at);
    mapDlg.hidden = false;
    $('#mwhole').hidden = true;
    drawMap();
    $('#mclose').focus({preventScroll: true});
  }
  function closeMap() {
    if (!mapAt) return;
    mapAt = null;
    if (mapCtl) { mapCtl.off(); mapCtl = null; }
    mapDlg.hidden = true;
    const b = mapBack && mapBack.isConnected && mapBack.offsetParent ? mapBack : vp;
    mapBack = null;
    b.focus({preventScroll: true});
  }
  function drawMap() {
    if (!mapAt) return;
    mapSide();
    if (!(D.full && window.STRAT_GEO && window.StratMap)) {
      // the map and its outlines are read when the map is first opened
      mapPane.innerHTML = WAIT();
      Promise.all([StratLoad.map(), needMore()]).then(() => { if (mapAt && !mapCtl) drawMap(); }, e => { if (mapAt && !mapCtl) mapPane.innerHTML = failed(e); });
      return;
    }
    if (mapCtl) mapCtl.off();
    mapPane.innerHTML = '';
    mapCtl = StratMap.mount(mapPane, mapAt, {countries: D.country, pick: mapPick, moved: whole => { $('#mwhole').hidden = whole; },
      pinLink: gmaps, pinLabel: p => _('Open in Google Maps: ', 'افتح في خرائط Google: ') + p.place});
  }
  const mapSubs = iso => iso ? D.subs[iso] || [] : [];
  // order: the area tapped, or 0 for a country
  function mapPick(iso, order) {
    const subs = mapSubs(iso);
    if (!subs.length) return;
    if (order || subs.length === 1) return goColumn(iso, order || subs[0].sub_order);
    if (mapAt.iso !== iso) { mapAt.iso = iso; mapAt.sub = null; mapCtl.set(mapAt); mapSide(); }
    mapCtl.to(iso);
  }
  // a point in Google Maps, on a phone in its app where there is one
  const gmaps = p => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.lat + ',' + p.lon);
  // what stands beside the map, or under it on a phone
  function mapSide() {
    const {iso, sub, pin} = mapAt, subs = mapSubs(iso), pick = subs.length > 1 ? subs.find(x => x.sub_order === sub) : null, loc = iso ? D.colLoc[iso] : null;
    $('#mtitle').textContent = iso ? cn(iso) : _('Map', 'الخريطة');
    let h = '';
    if (pin) {
      const b = pin.bibliography_id && D.bib ? D.bib[pin.bibliography_id] : null;
      const ref = b ? ref1(b, pin.pages ? b.short_citation.replace(/\)$/, `, ${/^\d/.test(pin.pages) ? 'p. ' : ''}${pin.pages})`) : b.short_citation) : '';
      // a position taken from a gazetteer, or put right, is approximate
      const own = /^(source$|Position of )/.test(pin.located_from || '');
      h += `<div class="tlcap">${icon('map-pin', 16)}<div><b>${_('Type locality of ', 'الموقع النموذجي ل')}${esc(pin.unit)}</b>` +
        `<a class="gm" href="${esc(gmaps(pin))}" target="_blank" rel="noopener"><bdi${I.ar ? ' dir="ltr"' : ''}>${esc(pin.place)}</bdi><span>${_('Open in Google Maps', 'افتح في خرائط Google')}</span></a>` +
        `<small>${own ? _('Position as the source gives it.', 'الموضع كما يذكره المصدر.') : _('Approximate position.', 'موضع تقريبي.')} ${_('Draft location, under review.', 'موقع مبدئي قيد المراجعة.')}${ref ? ' ' + _('Source: ', 'المصدر: ') + ref : ''}</small></div></div>`;
    }
    const badge = `<span class="badge">${_('approximate area', 'منطقة تقريبية')}</span>`, basis = b => b ? ' ' + esc(I.tr('basis', b)) + '.' : '';
    if (D.full && pick) h += `<p class="mapcap"><b>${esc(I.tr('area', pick.name))}</b>${badge}<br>${basis(pick.basis).trim()}</p>`;
    else if (D.full && subs.length === 1 && !C.whole(D, iso) && loc) h += `<p class="mapcap"><b>${esc(I.tr('area', loc.area_name))}</b>${badge}<br>${basis(loc.basis).trim()}</p>`;
    if (subs.length > 1) h += `<p class="mask">${_('Pick an area to go to its column.', 'اختر منطقة للانتقال إلى عمودها.')}</p><div class="pills">` + subs.map(x =>
      `<button type="button" class="pill" data-msub="${x.sub_order}"${pick === x ? ' aria-current="true"' : ''}>${esc(I.tr('area', x.name))}</button>`).join('') + '</div>';
    else h += `<p class="mask">${_('Pick a country to go to its column. If it has several areas, the map zooms to them first.', 'اختر دولة للانتقال إلى عمودها. وإن كانت لها عدة مناطق، تُكبَّر الخريطة عليها أولًا.')}</p>`;
    $('#mside').innerHTML = h + `<p class="note">${_('Outlines from Natural Earth (public domain).', 'الحدود من <bdi>Natural Earth</bdi> (ملكية عامة).')}</p>`;
    $('#mside').scrollTop = 0;
  }
  mapDlg.addEventListener('click', e => {
    if (e.target === mapDlg || e.target.closest('#mclose')) return closeMap();
    if (e.target.closest('#mwhole')) { mapCtl.whole(); $('#mclose').focus({preventScroll: true}); return; }
    if (e.target.closest('[data-again]')) return drawMap();
    const m = e.target.closest('[data-msub]');
    if (m) goColumn(mapAt.iso, +m.dataset.msub);
  });
  // the keyboard stays in the pop-up while it is open; Escape closes it
  document.addEventListener('keydown', e => {
    if (!mapAt || !$('#notice').hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeMap(); return; }
    if (e.key !== 'Tab') return;
    const L = $$('#mapdlg button, #mapdlg a[href], #mapdlg [tabindex="0"]').filter(x => x.getClientRects().length), a = document.activeElement;
    if (!L.length) return;
    const i = L.indexOf(a);
    if (i < 0 || (e.shiftKey ? i === 0 : i === L.length - 1)) { e.preventDefault(); L[e.shiftKey ? L.length - 1 : 0].focus(); }
  }, true);
  /* From the map to a column: a country or area that is off is switched on beside the others, and the chart scrolls sideways
     until the column is in the middle. The width of the columns, the ages in view and their zoom stay as they are. */
  function goColumn(iso, order) {
    closeMap();
    const some = state.subs[iso], all = C.subsOf(D, iso).map(s => s.sub_order), off = some && !some.includes(order);
    selSub = iso + '|' + order;
    if (off || !state.isos.includes(iso)) {
      inPlace(() => {
        state.isos = beside(state.isos, [iso], []);
        if (off) { state.subs[iso] = all.filter(o => some.includes(o) || o === order); if (state.subs[iso].length === all.length) delete state.subs[iso]; }
      });
      if (G && tail) { tail = 0; padGrid(); }
    } else redraw();
    const pw = !phone() && panel ? $('#panel').offsetWidth : 0, half = (vp.clientWidth - G.axisW - pw) / 2;
    // right to left: the panel is on the left and the columns are drawn mirrored
    vp.scrollLeft = Math.max(0, I.ar ? gridOff() + G.bodyW - G.X(iso, order, 0.5) - pw - half : G.X(iso, order, 0.5) - half);
    midAt = midX(); readout(); save();
  }
  /* display: fixed choices, kept in this browser */
  const SCALE0 = [['era', 'Era', 'الحقب'], ['per', 'Period', 'العصر'], ['epo', 'Epoch', 'العهد'], ['stg', 'Age', 'العمر']];
  const SCALE = SCALE0.map(x => x.slice(0, 2));
  const scaleL = () => SCALE0.map(([k, e, a]) => [k, _(e, a)]);
  const seg = (key, list, cur, label) => `<div class="seg sm" role="radiogroup" aria-label="${label}">` + list.map(([k, l, off]) =>
    `<button type="button" role="radio" data-${key}="${k}" aria-checked="${cur === k}"${off ? ` disabled title="${_('Coming later', 'قريبًا')}"` : ''}>${l}</button>`).join('') + '</div>';
  function pDisplay() {
    const pill = ([k, l]) => `<button type="button" class="pill" data-col="${k}" aria-pressed="${!!disp.cols[k]}">${l}</button>`;
    const allScale = SCALE.every(([k]) => disp.cols[k]);
    return `<div class="grp"><h3>${_('Rock type', 'نوع الصخور')}</h3>${seg('rock', [['sedimentary', _('Sedimentary', 'رسوبية')], ['hard', _('Hard rocks', 'صخور صلبة'), 1]], disp.rock, _('Rock type', 'نوع الصخور'))}<p class="note">${_('Hard rocks are coming later.', 'الصخور الصلبة قادمة لاحقًا.')}</p></div>` +
      `<div class="grp"><h3>${_('Time scale', 'المقياس الزمني')}</h3><div class="pills">${scaleL().map(pill).join('')}<button type="button" class="pill" data-colall="1" aria-pressed="${allScale}">${_('All', 'الكل')}</button></div></div>` +
      `<div class="grp"><h3>${_('Columns', 'الأعمدة')}</h3><div class="pills">${pill(['apm', _('AP megasequences', 'التتابعات الكبرى AP')])}${pill(['mfs', 'MFS'])}<button type="button" class="pill" data-mem="1" aria-pressed="${!!disp.members}">${_('Members (draft ages)', 'الأعضاء (أعمار مبدئية)')}</button></div></div>` +
      `<div class="grp"><h3>${_('Text size', 'حجم النص')}</h3>${seg('fz', [['s', _('Small', 'صغير')], ['m', _('Medium', 'متوسط')], ['l', _('Large', 'كبير')]], disp.size, _('Text size', 'حجم النص'))}</div>` +
      `<div class="grp"><h3>${_('Text background', 'خلفية النص')}</h3>${seg('tbg', [['0', _('Off', 'إيقاف')], ['1', _('On', 'تشغيل')]], disp.tbg ? '1' : '0', _('Text background', 'خلفية النص'))}</div>` +
      '<div class="row"><button type="button" class="btn" data-reset="1">' + icon('rotate-ccw', 16) + _('Reset', 'إعادة الضبط') + '</button></div>' +
      '<p class="note">' + (EDIT_TOOL ? _('Reset returns to the first view and settings. Edits to contacts are kept.', 'تعيد إعادة الضبط العرض الأول والإعدادات الأولى. تبقى تعديلات التماسات محفوظة.') : _('Reset returns to the first view and settings.', 'تعيد إعادة الضبط العرض الأول والإعدادات الأولى.')) + '</p>';
  }
  /* legend: flat colour or pattern, and what the current view holds */
  function pLegend() {
    return seg('lith', [['flat', _('Flat colour', 'لون مسطح')], ['pattern', _('Pattern', 'نقش')]], disp.lith, _('Lithology display', 'عرض الصخارية')) + '<div id="slegend"></div>';
  }
  function legendList() {
    const box = $('#slegend');
    if (!box) return;
    if (!lastSeen) { box.innerHTML = '<p class="note">' + _('Nothing in view.', 'لا شيء معروض.') + '</p>'; return; }
    const sp = C.SPEC.screen, w = 26, h = 14;
    const mx = lastSeen.mix && [...lastSeen.mix][0], [ma, mb] = mx ? mx.split('-') : [];
    $('#legdefs').innerHTML = (disp.lith === 'pattern' ? StratPatterns.defs('L', D.lithologies, 1) : '') +
      (mx ? '<defs>' + StratPatterns.mix(`Lx-${mx}`, D.lith[ma], D.lith[mb], disp.lith === 'pattern', disp.lith === 'pattern' ? 0.5 : 0.8) + '</defs>' : '');
    const items = C.legendItems(D, lastSeen, sp, 'L', w, h, opts());
    box.innerHTML = '<ul class="legend">' + items.map(it => `<li><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${C.mir(it.sw, w)}</svg>${esc(it.t)}</li>`).join('') + '</ul>' +
      '<p class="note">' + _('What the countries and ages in view hold. Exports use the same choices.', 'ما تضمه الدول والأعمار المعروضة. تستخدم الملفات المصدّرة الاختيارات نفسها.') + '</p>';
  }
  function setCols(k, on) {
    if (k === 'all') SCALE.forEach(([c]) => { disp.cols[c] = true; }); else disp.cols[k] = on;
    // on a phone and a tablet, switching on a folded column in Display opens the age strip so that it shows
    if (folds() && !ageOpen && (k === 'all' || (on && AGE_FOLD.includes(k)))) { ageOpen = true; store.set('ageOpen', true); }
    saveDisp(); keepX(() => redraw());
  }
  function resetAll() {
    Object.assign(disp, DEF()); mfsOn.clear(); applySize();
    state.young = 0; state.old = D.oldest; setIsos(FIRST); state.subs = {}; state.k = null; state.at = 0;
    hl = null; G = null; saveDisp(); draw(false);
  }
  /* search: formations and their members by name */
  // an apostrophe in a name counts for nothing, whichever sign is used or none: Shu’aiba, Shu'aiba, Shuaiba
  const noApos = t => String(t == null ? '' : t).replace(/['’‘ʼʾʿ`´]/g, '');
  const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ');
  // Arabic names are searched too (with their English names) when Arabic is on
  const normA = t => I.fold(t).replace(/[^\u0621-\u064Aa-z0-9 ]/gi, ' ');
  function pSearch() {
    const ph = _('Formation or member name', 'اسم التكوين أو العضو');
    return '<label class="search"><span class="si">' + icon('search', 16) + `</span><input id="sq" type="search" placeholder="${ph}" aria-label="${ph}" autocomplete="off"></label>` +
      '<ul class="list res" id="sres"></ul><p class="note" id="snote">' + _('Type at least two letters.', 'اكتب حرفين على الأقل.') + '</p>';
  }
  function searchList(q) {
    const ar = I.ar, raw = q;
    q = norm(noApos(q)).trim();
    const qa = ar ? normA(raw).trim() : '';
    const res = $('#sres'), note = $('#snote');
    if (!res) return;
    if ((ar ? Math.max(q.length, qa.length) : q.length) < 2) { res.innerHTML = ''; note.textContent = _('Type at least two letters.', 'اكتب حرفين على الأقل.'); return; }
    const drawn = new Set(D.unit_occurrences.map(o => o.formation_id)), hits = [];
    // a name matches by its English form, and when Arabic is on by its Arabic form as well
    const has = (en, f) => q.length >= 2 && (norm(noApos(en))[f](q) || norm(en)[f](q));
    const hit = (en, grp) => has(en, 'includes') || (ar && qa.length >= 2 && normA(I.tr(grp, en)).includes(qa));
    const first = (en, grp) => has(en, 'startsWith') || (ar && qa.length >= 2 && normA(I.tr(grp, en).replace(/^(تكوين|مجموعة|سلسلة) /, '')).startsWith(qa));
    D.formations.forEach(u => {
      const m = hit(u.name, 'unit') ? null : (u.members || []).find(x => hit(x, 'member'));
      if (hit(u.name, 'unit') || m) hits.push({u, m, s: first(u.name, 'unit') ? 0 : m ? 2 : 1});
    });
    hits.sort((a, b) => a.s - b.s || (ar ? uname(a.u).localeCompare(uname(b.u), 'ar') : a.u.name.localeCompare(b.u.name)));
    res.innerHTML = hits.slice(0, 60).map(({u, m}) => `<li><button type="button" data-find="${u.id}"${drawn.has(u.id) ? '' : ' disabled'}><b>${esc(uname(u))}${m ? `<small class="mem">${esc(I.tr('member', m))}</small>` : ''}</b>` +
      `<small>${esc(cn(u.country_iso3))} · ${ages(u.base_ma, u.top_ma)}</small></button></li>`).join('');
    note.textContent = hits.length ? (hits.length > 60 ? _(`First 60 of ${hits.length} matches.`, `أول 60 من ${hits.length} نتيجة.`) : _(`${hits.length} match${hits.length === 1 ? '' : 'es'}.`, arN(hits.length, 'نتيجة واحدة.', 'نتيجتان.', 'نتائج.', 'نتيجة.')))
      : _('No formation or member has that name.', 'لا يوجد تكوين أو عضو بهذا الاسم.');
  }
  function goUnit(fid) {
    const u = D.unit[fid], occs = D.unit_occurrences.filter(o => o.formation_id === fid);
    if (!u || !occs.length) return;
    const o = occs[0], iso = o.country_iso3;
    if (!state.isos.includes(iso)) state.isos = beside(state.isos, [iso], []);
    const want = state.subs[iso];
    if (want && !want.includes(o.sub_order)) state.subs[iso] = want.concat(o.sub_order);
    const top = Math.min(...occs.map(x => Math.min(x.top_left_ma, x.top_right_ma))), base = Math.max(...occs.map(x => Math.max(x.base_left_ma, x.base_right_ma)));
    if (top < state.young || base > state.old) { state.young = 0; state.old = D.oldest; G = null; }
    hl = o.id;
    if (phone()) openPanel(null);
    draw(true);
    const pad = Math.max((base - top) * 0.8, 0.5), w0 = state.w;
    const pw = !phone() && panel ? $('#panel').offsetWidth : 0;
    // placed again when scroll bars came with the new size, so that the resize that follows finds nothing to do
    for (let n = 0; n < 3; n++) {
      const size = [vp.clientWidth, vp.clientHeight];
      state.w = w0;
      fitInterval(Math.max(state.young, top - pad), Math.min(state.old, base + pad), false, iso);
      // centre it in the part of the chart that the side panel leaves open
      if (I.ar) {
        // right to left: the panel is on the left and the columns are drawn mirrored
        const xs = gridOff() + G.bodyW - G.X(iso, o.sub_order, 0.5);
        vp.scrollLeft = Math.max(0, xs - pw - (vp.clientWidth - G.axisW - pw) / 2);
      } else vp.scrollLeft = Math.max(0, G.X(iso, o.sub_order, 0.5) - (vp.clientWidth - G.axisW - pw) / 2);
      if (vp.clientWidth === size[0] && vp.clientHeight === size[1]) break;
    }
    drawnAt = [vp.clientWidth, vp.clientHeight]; fitAt = kFit(); save();
    requestAnimationFrame(() => {
      const el = $(`#body [data-o="${o.id}"]`);
      if (!el) return;
      const r = el.getBoundingClientRect(), v = vp.getBoundingClientRect();
      const x = I.ar ? Math.max(v.left + pw + 4, Math.min(v.right - G.axisW - 4, r.left + r.width / 2))
        : Math.max(v.left + G.axisW + 4, Math.min(v.right - pw - 4, r.left + r.width / 2)), y = Math.max(v.top + G.headH + 4, Math.min(v.bottom - 4, r.top + Math.min(r.height / 2, 40)));
      backKey = ['u' + fid, o.id];
      show('u' + fid, x, y, true, o.id);
    });
  }
  $('#pbody').addEventListener('input', e => { if (e.target.id === 'sq') searchList(e.target.value); });
  /* share */
  function pShare() {
    return '<p class="note" style="margin-top:0">' + _('This link opens the chart with the same countries, areas, ages, zoom and settings.', 'يفتح هذا الرابط المخطط بالدول والمناطق والأعمار والتكبير والإعدادات نفسها، وباللغة العربية.') + '</p>' +
      `<div class="share"><input id="surl" type="text"${I.ar ? ' dir="ltr"' : ''} readonly value="${esc(shareUrl())}" aria-label="${_('Link to this view', 'رابط هذا العرض')}"><button type="button" class="btn primary" id="scopy">${icon('copy', 16)}${_('Copy', 'نسخ')}</button></div>` +
      '<p class="msg" id="smsg" role="status"></p>';
  }
  async function copyLink() {
    const i = $('#surl'), m = $('#smsg');
    i.value = shareUrl();
    const ok = _('Link copied.', 'نُسخ الرابط.'), sel = _('Select the link and copy it.', 'حدد الرابط وانسخه.');
    try { await navigator.clipboard.writeText(i.value); m.textContent = ok; }
    catch (e) { i.select(); try { m.textContent = document.execCommand('copy') ? ok : sel; } catch (e2) { m.textContent = sel; } }
  }
  // what: the figure in view, or a review report; job: a report being made {text, part}; end: how the last one ended
  const ex = {what: 'fig', kind: 'pdf', size: 'double', job: null, end: ''};
  function pExport() {
    const v = visible();
    const what = `<div class="seg" role="radiogroup" aria-label="${_('What to export', 'ما يُصدَّر')}">` + [['fig', _('Figure', 'الشكل')], ['rep', _('Review report', 'تقرير المراجعة')]].map(([k, l]) =>
      `<button type="button" role="radio" data-what="${k}" aria-checked="${ex.what === k}">${esc(l)}</button>`).join('') + '</div>';
    if (ex.what === 'rep') return what + pReport();
    const pills = (key, opts) => opts.map(([k, l]) => `<button type="button" class="pill" data-${key}="${k}" aria-pressed="${ex[key] === k}">${esc(l)}</button>`).join('');
    const note = I.ar
      ? `يعرض الشكل ما هو معروض الآن: ${v ? fmt(v.young) + '–' + fmt(v.old) + ' م.س' : 'لا شيء'}، ${nCountries(state.isos.length)}، على خلفية بيضاء مع المفتاح وسطر المصدر. تتبع المناطق والأعمدة والصخارية (${disp.lith === 'pattern' ? 'النقوش' : 'اللون المسطح'}) و${mfsOn.size ? arN(mfsOn.size, 'خط سطح غمر واحد', 'خطا سطح غمر', 'خطوط أسطح غمر', 'خط سطح غمر') : 'بلا خطوط أسطح غمر'} ما على الشاشة، والنص بالعربية. يحافظ النص على مقاسات الطباعة.`
      : `The figure shows what is in view now: ${v ? fmt(v.young) + '–' + fmt(v.old) + ' Ma' : 'nothing'}, ${state.isos.length} ${state.isos.length === 1 ? 'country' : 'countries'}, on white with the legend and source line. Areas, columns, lithology (${disp.lith === 'pattern' ? 'patterns' : 'flat colour'}) and ${mfsOn.size ? mfsOn.size + ' MFS line' + (mfsOn.size === 1 ? '' : 's') : 'no MFS lines'} follow the screen. Text keeps print sizes.`;
    return what + `<p class="note">${note}</p>` +
      `<div class="grp"><h3>${_('Format', 'الصيغة')}</h3><div class="pills">${pills('kind', [['svg', 'SVG'], ['png', _('PNG, 300 dpi', 'PNG، 300 نقطة في البوصة')], ['pdf', 'PDF']])}</div></div>` +
      `<div class="grp"><h3>${_('Size', 'المقاس')}</h3><div class="pills">${pills('size', Object.entries(StratExport.SIZES).map(([k, s]) => [k, _(s.label, s.ar)]))}</div></div>` +
      `<div class="row"><button type="button" class="btn primary" id="xgo"${v ? '' : ' disabled'}>${icon('download', 16)}${_('Export', 'تصدير')}</button></div><p class="msg" id="xmsg" role="status"></p>`;
  }

  /* the review report: a PDF of the picked countries for others to check, made by js/report.js */
  const nForms = n => _(`${n} ${n === 1 ? 'formation' : 'formations'}`, arN(n, 'تكوين واحد', 'تكوينان', 'تكوينات', 'تكوينًا'));
  // what a reviewer should look at first in a unit: an approximate or uncertain age, values not known, sources that differ
  const openPoints = u => {
    const ms = D.memOf[u.id] || [], age = ['approximate', 'uncertain'].includes(u.age_quality), rock = !u.lith_primary, setting = !u.setting,
      memAges = ms.filter(m => m.base_ma == null), memRocks = ms.filter(m => !m.lith_primary), differs = (D.srcOf[u.id] || []).some(s => s.differs && D.bib[s.bibliography_id]);
    return {age, rock, setting, memAges, memRocks, differs, any: age || rock || setting || differs || !!memAges.length || !!memRocks.length, unknown: rock || setting || !!memAges.length || !!memRocks.length};
  };
  /* what the report holds, picked in its panel without touching the chart. It starts from the countries and areas on the chart and does so
     again when those change (from). subs: {iso: [areas]}, a country without an entry has all; ages: names of periods, none for all ages */
  const rf = {from: null, isos: [], subs: {}, ages: [], setting: '', only: false, areas: false};
  function repStart() {
    const from = JSON.stringify([state.isos, state.subs]);
    if (rf.from === from) return;
    rf.from = from; rf.isos = inOrder(state.isos); rf.subs = clone(state.subs) || {};
  }
  const repPeriods = () => D.periods.filter(t => t.top_ma < D.oldest);
  // [{young, old, name}], neighbouring periods joined; empty for all ages
  function repAges() {
    const L = [];
    repPeriods().filter(t => rf.ages.includes(t.name)).sort((a, b) => a.top_ma - b.top_ma).forEach(t => {
      const l = L[L.length - 1], old = Math.min(t.base_ma, D.oldest);
      if (l && Math.abs(l.old - t.top_ma) < 0.01) { l.old = old; l.names.push(t.name); } else L.push({young: t.top_ma, old, names: [t.name]});
    });
    return L;
  }
  // the units chosen: {iso: Set of ids}, how many, and how many were left out because no work read gives their setting
  function repPick() {
    const ages = repAges(), by = {}, works = new Set(), up = (n, d) => Math.ceil(n / d), len = v => String(v || '').length;
    let n = 0, left = 0, pages = 1;
    // pages: an estimate from the length of what each unit says, laid out as js/report.js does (pt, on a page of about 500)
    const tall = u => {
      const src = srcFacts(u), also = alsoWorks(u), ms = D.memOf[u.id] || [];
      src.forEach(s => works.add(s.b.id)); also.forEach(b => works.add(b.id));
      const a = src.reduce((h, s) => h + 2 + 8.6 * up(len(s.b.short_citation) * 1.1 + len(s.pages) + len(s.drawn) + len(s.name) + len(s.setting) + len(s.age || 'age not given') + 8, 66), 0) + (also.length ? 4 + 8.6 * up(12 + also.reduce((k, b) => k + len(b.short_citation) + 2, 0), 66) : 0);
      return 8 + Math.max(46, a, 38 + (u.age_quality === 'approximate' ? 46 : 0) + 8.6 * up(len(u.note), 32)) +
        (ms.length ? 5 : 0) + ms.reduce((h, m) => { memWorks(m).forEach(w => works.add(w.b.id)); return h + 2 + 8.6 * up(len(m.name) + len(m.age_text) + len(m.age_note) + len(m.lith_note) + memWorks(m).reduce((k, w) => k + len(w.label) + 14, 0) + 60, 165); }, 0);
    };
    rf.isos.forEach(iso => {
      const L = C.shownSubs(D, iso, rf.subs).map(s => s.sub_order), occ = (D.occ[iso] || []).filter(o => L.includes(o.sub_order)), out = by[iso] = new Set();
      let rows = 60, check = 60;
      new Set(occ.map(o => o.formation_id)).forEach(id => {
        const u = D.unit[id], p = u && openPoints(u);
        if (!u || (ages.length && !ages.some(a => u.base_ma > a.young + 1e-6 && u.top_ma < a.old - 1e-6)) || (rf.only && !p.any)) return;
        if (rf.setting && !(u.setting || '').includes(rf.setting)) { if (!u.setting) left++; return; }
        out.add(id); n++;
        rows += tall(u);
        check += (p.age ? 27 : 0) + (p.unknown ? 20 : 0) + (p.differs ? 8 + 10 * (D.srcOf[id] || []).filter(s => s.differs).length : 0);
      });
      if (!out.size) return;
      rows += 14 * (new Set(occ.filter(o => out.has(o.formation_id)).map(o => o.formation_id + '|' + o.sub_order)).size - out.size) + 18 * L.length;
      const deep = Math.max(...occ.map(o => o.base_left_ma));
      pages += up(check, 470) + up(rows * 1.09, 480) + (ages.length ? ages.reduce((k, a) => k + (Math.min(a.old, deep) - a.young > 250 && Math.min(a.old, deep) > 300 ? 2 : 1), 0) : deep > 300 ? 2 : 1);
    });
    return {by, n, left, ages, pages: Math.max(4, Math.round(pages + works.size / 45 + 0.4))};
  }
  function pReport() {
    if (!D.full) { needMore().then(() => { if (panel === 'export' && ex.what === 'rep') refreshPanel(); }, e => { const b = $('#prep'); if (b) b.innerHTML = failed(e); }); return `<div id="prep">${WAIT()}</div>`; }
    repStart();
    const pill = (attr, v, l, on) => `<button type="button" class="pill" data-${attr}="${esc(v)}" aria-pressed="${on}">${esc(l)}</button>`;
    const grp = (h, inner) => `<div class="grp"><h3>${esc(h)}</h3>${inner}</div>`, pills = L => `<div class="pills">${L.join('')}</div>`, dis = ex.job ? ' disabled' : '';
    const all = _('All', 'الكل'), multi = rf.isos.filter(iso => C.subsOf(D, iso).length > 1), some = multi.some(iso => (rf.subs[iso] || []).length);
    const areas = !multi.length ? '' : `<details class="fold rar"${rf.areas ? ' open' : ''}><summary><h3>${esc(_('Areas', 'المناطق'))}: ${esc(some ? _('some', 'بعضها') : _('all', 'كلها'))}</h3></summary>` + multi.map(iso => {
      const on = rf.subs[iso] || [];
      return `<div class="area"><b>${esc(cn(iso))}</b>${pills([pill('rsub', iso + '|', all, !on.length)].concat(C.subsOf(D, iso).map(s => pill('rsub', iso + '|' + s.sub_order, I.tr('area', s.name), on.includes(s.sub_order)))))}</div>`;
    }).join('') + '</details>';
    const seg = (key, L, cur, label) => `<div class="seg sm" role="radiogroup" aria-label="${esc(label)}">` + L.map(([k, l]) => `<button type="button" role="radio" data-${key}="${k}" aria-checked="${cur === k}">${esc(l)}</button>`).join('') + '</div>';
    const p = repPick(), j = ex.job;
    return `<p class="note">${_('A PDF for others to review, with boxes to tick and room for comments. Choose what goes in it; the chart does not change.', 'ملف PDF ليراجعه آخرون، فيه مربعات للتأشير ومكان للتعليقات. اختر محتواه؛ ولا يتغير المخطط.')}</p><fieldset class="rf"${dis}>` +
      grp(_('Countries', 'الدول'), pills([pill('riso', '', all, rf.isos.length === D.countries.length)].concat(D.countries.map(c => pill('riso', c.iso3, cn(c.iso3), rf.isos.includes(c.iso3))))) + areas) +
      grp(_('Age', 'العمر'), pills([pill('rage', '', all, !rf.ages.length)].concat(repPeriods().map(t => pill('rage', t.name, I.tr('ts', t.name), rf.ages.includes(t.name)))))) +
      grp(_('Setting', 'الموضع'), seg('rset', [['', all], ['O', setName('O')], ['S', setName('S')]], rf.setting, _('Setting', 'الموضع'))) +
      grp(_('Formations', 'التكوينات'), seg('ronly', [['0', all], ['1', _('Only those to check', 'ما يحتاج مراجعة فقط')]], rf.only ? '1' : '0', _('Formations', 'التكوينات'))) + '</fieldset>' +
      `<p class="rsum" role="status"><b>${esc(p.n ? nForms(p.n) : _('No formation fits these choices', 'لا تكوين يطابق هذه الاختيارات'))}</b>${p.n ? esc(_(`, about ${p.pages} pages`, `، نحو ${arN(p.pages, 'صفحة', 'صفحتين', 'صفحات', 'صفحة')}`)) : ''}` +
      `${p.left ? `<small>${esc(leftOut(p.left))}</small>` : ''}</p>` +
      `<div class="row"><button type="button" class="btn primary" id="xrep"${p.n && !j ? '' : ' disabled'}>${icon('download', 16)}${_('Export', 'تصدير')}</button></div>` +
      `<progress class="pg" id="xbar" max="1" value="${j ? j.part : 0}"${j ? '' : ' hidden'} aria-label="${_('Progress', 'التقدم')}"></progress><p class="msg" id="xmsg" role="status">${esc(j ? j.text : ex.end)}</p>`;
  }
  const leftOut = n => _(`${n} more ${n === 1 ? 'formation is' : 'formations are'} left out, as the setting is not known.`, `استُبعد أيضًا ${arN(n, 'تكوين واحد', 'تكوينان', 'تكوينات', 'تكوينًا')} لأن الموضع غير معروف.`);
  // a choice in the report's panel; the panel stays where it was scrolled
  function repClick(t) {
    const b = t.closest('[data-riso],[data-rsub],[data-rage],[data-rset],[data-ronly]');
    if (!b) return false;
    const d = b.dataset, flip = (L, v) => L.includes(v) ? L.filter(x => x !== v) : L.concat(v);
    if (d.riso != null) rf.isos = d.riso ? inOrder(flip(rf.isos, d.riso)) : rf.isos.length === D.countries.length ? [] : allIsos();
    else if (d.rsub != null) {
      const [iso, o] = d.rsub.split('|'), L = o ? flip(rf.subs[iso] || [], +o) : [];
      if (L.length && L.length < C.subsOf(D, iso).length) rf.subs[iso] = L; else delete rf.subs[iso];
    } else if (d.rage != null) { const L = d.rage ? flip(rf.ages, d.rage) : []; rf.ages = L.length < repPeriods().length ? L : []; }
    else if (d.rset != null) rf.setting = d.rset;
    else rf.only = d.ronly === '1';
    ex.end = '';
    const box = $('#pbody'), y = box.scrollTop, key = Object.keys(d).find(k => k[0] === 'r'), v = d[key];
    rf.areas = !!$('#pbody .rar[open]');
    refreshPanel();
    box.scrollTop = y;
    const again = [...box.querySelectorAll(`[data-${key}]`)].find(e => e.dataset[key] === v);
    if (again) again.focus({preventScroll: true});
    return true;
  }
  // the names and facts of a unit as the popups give them
  const FACTS = () => ({fmt, cn, uname, stageAt, ageBasis, drawnSrc, srcFacts, alsoWorks, memWorks, memAge, withPg, contactText, slopeLine, settingName, lname, lc, norock: NOROCK, doiUrl, nForms, openPoints});
  async function doReport() {
    if (ex.job) return;
    const job = ex.job = {part: 0, text: _('Starting…', 'بدء…')}, say = (part, text) => {
      job.part = part; if (text != null) job.text = text;
      const b = $('#xbar'), m = $('#xmsg');
      if (b) b.value = part;
      if (m && text != null && ex.what === 'rep') m.textContent = text;
    };
    const pick = repPick(), isos = rf.isos.slice(), subs = clone(rf.subs), lang = I.lang;
    const had = isos.filter(iso => pick.by[iso].size), ageName = a => (a.names.length > 1 ? _(`${I.tr('ts', a.names[a.names.length - 1])} to ${I.tr('ts', a.names[0])}`, `من ${I.tr('ts', a.names[a.names.length - 1])} إلى ${I.tr('ts', a.names[0])}`) : I.tr('ts', a.names[0]));
    // the choices as the cover lists them
    const chosen = {n: pick.n, left: pick.left ? leftOut(pick.left) : '', ages: pick.ages.map(a => ({name: ageName(a), young: a.young, old: a.old})),
      setting: rf.setting, settingName: rf.setting ? setName(rf.setting) : _('All: outcrop, subsurface and not known', 'الكل: المنكشف وتحت السطح وغير المعروف'), only: rf.only};
    ex.end = '';
    refreshPanel();
    try {
      const wait = StratExport.needPdf().then(ttf => Promise.all([ttf, needMore(), StratLoad.report()]).catch(() => { throw StratExport.notLoaded(); }));
      const [[ttf], id] = await Promise.all([wait, pdfId('report', had)]);
      const date = I.ar ? new Intl.DateTimeFormat('ar-EG-u-nu-latn', {timeZone: 'Asia/Riyadh', day: 'numeric', month: 'long', year: 'numeric'}).format(new Date())
        : new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Riyadh', day: 'numeric', month: 'long', year: 'numeric'}).format(new Date());
      const r = await StratReport.make({D, F: FACTS(), isos, subs, by: pick.by, chosen, id, date, ttf, progress: say, view: {lith: disp.lith, cols: disp.cols, mfsOn: new Set(mfsOn), rock: disp.rock, tbg: !!disp.tbg}});
      const name = `${id}_review-report_${had.length === D.countries.length ? 'all' : had.join('-')}${lang === 'ar' ? '_ar' : ''}.pdf`;
      const s = await StratExport.save(name, r.blob);
      ex.end = s && s.status === 'declined' ? _('Saving was cancelled.', 'أُلغي الحفظ.') : _('Saved ', 'حُفظ ') + name;
    } catch (e) {
      console.error('The review report could not be made:', e);
      ex.end = e && e.told ? e.message : _('The report could not be made. Try again, or pick fewer countries.', 'تعذر إنشاء التقرير. حاول مرة أخرى، أو اختر دولًا أقل.');
    }
    ex.job = null;
    if (panel === 'export' && ex.what === 'rep') refreshPanel();
  }

  $('#pbody').addEventListener('click', async e => {
    const t = e.target;
    const wh = t.closest('[data-what]');
    if (wh) { ex.what = wh.dataset.what; ex.end = ''; refreshPanel(); return; }
    if (t.closest('#xrep')) { doReport(); return; }
    if (repClick(t)) return;
    if (t.closest('[data-again]')) { refreshPanel(); return; }
    const one = t.closest('[data-one]');
    if (one) { setIsos([one.dataset.one]); draw(true); return; }
    const rng = t.closest('[data-rng]');
    if (rng) { const [a, b] = rng.dataset.rng.split(',').map(Number); setRange(a, b); return; }
    if (t.closest('#rapply')) {
      const a = parseFloat($('#ry').value), b = parseFloat($('#ro').value);
      if (isFinite(a) && isFinite(b) && a !== b) setRange(Math.max(0, Math.min(a, b)), Math.max(a, b));
      return;
    }
    if (t.closest('#capply')) {
      const pick = $$('#pbody input[type=checkbox]:checked').map(i => i.value);
      if (pick.length < 2) { $('#cmsg').textContent = _('Tick at least two countries.', 'حدد دولتين على الأقل.'); return; }
      setIsos(pick); draw(true); return;
    }
    if (t.closest('#cnone')) { $$('#pbody input[type=checkbox]').forEach(i => { i.checked = false; }); return; }
    const ar = t.closest('[data-area]');
    if (ar) { const [iso, o] = ar.dataset.area.split('|'); toggleArea(iso, +o); return; }
    const aa = t.closest('[data-areaall]');
    if (aa) { setAreas(aa.dataset.areaall, C.subsOf(D, aa.dataset.areaall).map(s => s.sub_order)); return; }
    const fd = t.closest('[data-find]');
    if (fd) { goUnit(+fd.dataset.find); return; }
    if (t.closest('#scopy')) { copyLink(); return; }
    if (t.closest('#surl')) { t.select(); return; }
    const cl = t.closest('[data-col]');
    if (cl) { setCols(cl.dataset.col, !disp.cols[cl.dataset.col]); return; }
    if (t.closest('[data-colall]')) { setCols('all'); return; }
    if (t.closest('[data-mem]')) { toggleMembers(); return; }
    const fz = t.closest('[data-fz]');
    if (fz) { disp.size = fz.dataset.fz; applySize(); saveDisp(); keepX(() => redraw()); return; }
    const tb = t.closest('[data-tbg]');
    if (tb) { disp.tbg = tb.dataset.tbg === '1'; saveDisp(); redraw(); return; }
    if (t.closest('[data-reset]')) { resetAll(); return; }
    const k = t.closest('[data-kind]'), s = t.closest('[data-size]');
    if (k) { ex.kind = k.dataset.kind; refreshPanel(); return; }
    if (s) { ex.size = s.dataset.size; refreshPanel(); return; }
    if (t.closest('#xgo')) doExport(t.closest('#xgo'));
    const lb = t.closest('[data-lith]');
    if (lb) { setLith(lb.dataset.lith); return; }
    editClick(t);
  });
  $('#pbody').addEventListener('change', e => {
    const c = e.target.closest('[data-tick]');
    if (!c) return editChange(e.target);
    const iso = c.dataset.tick;
    inPlace(seen => { state.isos = c.checked ? beside(state.isos, [iso], seen) : state.isos.filter(i => i !== iso); });
    const b = $(`#pbody [data-tick="${iso}"]`);   // the list is written again: the tick keeps the keyboard's place
    if (b) b.focus({preventScroll: true});
  });
  function setRange(a, b) {
    state.young = a; state.old = b; state.k = null; state.at = a; G = null; draw(false);
  }
  async function doExport(btn) {
    const v = visible();
    if (!v) return;
    const base = 'arabian-plate-columns_' + fmt(v.young) + '-' + fmt(v.old) + 'Ma_' + (state.isos.length === D.countries.length ? 'all' : state.isos.join('-'));
    btn.disabled = true;
    $('#xmsg').textContent = _('Preparing the ' + ex.kind.toUpperCase() + ' file…', 'جارٍ تجهيز ملف ' + ex.kind.toUpperCase() + '…');
    try {
      const id = ex.kind === 'pdf' ? await pdfId('figure', state.isos) : null;
      const r = await StratExport.exportFigure(ex.kind, D, Object.assign({isos: state.isos, subs: state.subs}, v), ex.size, base, {id, lith: disp.lith, mfsOn, cols: disp.cols, rock: disp.rock, members: !!disp.members, setting: disp.setting || '', tbg: !!disp.tbg});
      $('#xmsg').textContent = r && r.status === 'declined' ? _('Saving was cancelled.', 'أُلغي الحفظ.') : _('Saved ', 'حُفظ ') + r.name;
    } catch (err) {
      $('#xmsg').textContent = err.message || _('The file could not be made.', 'تعذر إنشاء الملف.');
    }
    btn.disabled = false;
  }

  /* ---------- editing corners and contacts ---------- */
  // Edits stay in this browser as change records shaped like the change_history table (one row per changed
  // column, with editor, time and reason). They are applied over the source data on every load, can be
  // undone one step at a time, and export as JSON or CSV for loading into PostgreSQL.
  const ed = {on: false, sel: null, editor: store.get('editor') || '', reason: '', clear: false};
  let edits = store.get('edits') || [], BASE = null, drag = null;
  const clone = x => x == null ? x : JSON.parse(JSON.stringify(x));
  const ROWS = {unit_occurrences: () => D.unit_occurrences, contacts: () => D.contacts};
  const CORNER = {TL: ['x_tl', 'top_left_ma', ['top', 'left']], TR: ['x_tr', 'top_right_ma', ['top', 'right']],
    BR: ['x_br', 'base_right_ma', ['right', 'base']], BL: ['x_bl', 'base_left_ma', ['base', 'left']]};
  const OCC_F = ['x_tl', 'x_tr', 'x_bl', 'x_br', 'top_left_ma', 'top_right_ma', 'base_left_ma', 'base_right_ma'];
  function applyOne(r) {
    const L = ROWS[r.table_name] && ROWS[r.table_name]();
    if (!L) return;
    const i = L.findIndex(x => x.id === r.row_id);
    if (r.column_name === '*') {
      if (r.new_value == null) { if (i >= 0) L.splice(i, 1); } else if (i < 0) L.push(clone(r.new_value)); else L[i] = clone(r.new_value);
    } else if (i >= 0) L[i][r.column_name] = clone(r.new_value);
  }
  function rebuild() {
    D.unit_occurrences = clone(BASE.o); D.contacts = clone(BASE.c);
    edits.forEach(applyOne);
    StratSource.reindexOcc(D);
  }
  function record(list) {
    const at = new Date().toISOString();
    const recs = list.filter(x => JSON.stringify(x.old_value) !== JSON.stringify(x.new_value)).map(x => Object.assign({changed_at: at, editor: ed.editor.trim() || 'anonymous'}, x,
      {reason: ed.reason.trim() || _('Edited in the browser', 'عُدّل في المتصفح'), source: 'Browser edit, approximate'}));
    if (!recs.length) { drawHandles(); return; }
    recs.forEach(applyOne);
    edits = edits.concat(recs); store.set('edits', edits);
    StratSource.reindexOcc(D); redraw();
  }
  // move one corner; a contact that ends at that corner moves with it
  function moveCorner(o, cons, h, x, age) {
    const [xk, ak, sides] = CORNER[h], ox = o[xk], oa = o[ak];
    sides.forEach(sd => {
      const c = cons[sd];
      if (!c || !c.points) return;
      c.points = c.points.map(p => Math.abs(p[0] - ox) < 1e-3 && Math.abs(p[1] - oa) < 1e-3 ? [x, age] : p);
    });
    o[xk] = x; o[ak] = age;
  }
  function commit(o0, o1, c0, c1) {
    const list = OCC_F.map(f => ({table_name: 'unit_occurrences', row_id: o0.id, column_name: f, old_value: o0[f], new_value: o1[f]}));
    Object.keys(c1).forEach(sd => { if (c0[sd]) list.push({table_name: 'contacts', row_id: c0[sd].id, column_name: 'points', old_value: c0[sd].points, new_value: c1[sd].points}); });
    record(list);
  }
  function drawHandles() {
    const g = $('#edl');
    if (!g) return;
    const base = ed.on && ed.sel != null ? D.occById[ed.sel] : null;
    if (!base || !G || !state.isos.includes(base.country_iso3)) { g.innerHTML = ''; return; }
    const o = drag ? drag.tmp : base, cons = drag ? drag.cons : (D.contactOf[o.id] || {});
    const ol = C.outline(G, o, cons), r = phone() ? 9 : 6.5;
    let h = `<path d="${ol.path}" fill="none" stroke="#F1A93B" stroke-width="2.6" stroke-linejoin="round" pointer-events="none"/>`;
    const dot = (k, p, tip) => `<circle data-h="${k}" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${r}" fill="${tip ? '#F1A93B' : '#FFFFFF'}" stroke="#1B1F3C" stroke-width="1.6" style="cursor:move;touch-action:none"><title>${_('Drag to move', 'اسحب للتحريك')}</title></circle>`;
    ['TL', 'TR', 'BR', 'BL'].forEach(k => { h += dot(k, ol.k[k]); });
    Object.values(cons).filter(c => c.type === 'pinch-out' && c.points && c.points.length === 3).forEach(c =>
      { h += dot('P' + c.side, [ol.k.X(c.points[1][0]), G.yu(c.points[1][1])], true); });
    g.innerHTML = h;
  }
  $('#body').addEventListener('pointerdown', e => {
    const hnd = e.target.closest('[data-h]');
    if (!hnd || !ed.on || ed.sel == null) return;
    e.preventDefault(); e.stopPropagation();
    hideTip();
    const o = D.occById[ed.sel];
    drag = {h: hnd.dataset.h, o, tmp: clone(o), c0: clone(D.contactOf[o.id] || {}), cons: clone(D.contactOf[o.id] || {}), moved: false};
  });
  window.addEventListener('pointermove', e => {
    if (!drag) return;
    e.preventDefault();
    const r = $('#body svg').getBoundingClientRect(), o = drag.tmp;
    const px = I.ar ? G.bodyW - (e.clientX - r.left) : e.clientX - r.left;   // right to left: the columns are drawn mirrored
    const x = +Math.max(0, Math.min(1, (px - G.X(o.country_iso3, o.sub_order, 0)) / G.subW)).toFixed(3);
    const age = +Math.max(0, Math.min(D.oldest, state.young + (e.clientY - r.top - PAD) / state.k)).toFixed(2);
    if (drag.h[0] === 'P') drag.cons[drag.h.slice(1)].points[1] = [x, age];
    else moveCorner(o, drag.cons, drag.h, x, age);
    drag.moved = true;
    drawHandles();
  }, {passive: false});
  window.addEventListener('pointerup', () => {
    if (!drag) return;
    const d0 = drag; drag = null;
    if (d0.moved) commit(d0.o, d0.tmp, d0.c0, d0.cons); else drawHandles();
  });

  const TYPES0 = [['straight', 'Straight', 'مستقيم'], ['zigzag', 'Interfingering', 'متداخل'], ['curved', 'Gradational', 'متدرج'], ['pinch-out', 'Pinch-out', 'تلاشٍ'], ['unconformity', 'Unconformity', 'عدم توافق']];
  const TYPES = TYPES0.map(x => x.slice(0, 2));
  const typesL = () => TYPES0.map(([k, e, a]) => [k, _(e, a)]);
  // right to left the chart is drawn mirrored, so the data's left side shows on the right
  const SIDE0 = {top: ['Top', 'القمة'], right: ['Right', 'اليسار'], base: ['Base', 'القاعدة'], left: ['Left', 'اليمين']};
  const SIDE_LABEL = new Proxy(SIDE0, {get: (o, k) => o[k] && _(o[k][0], o[k][1])});
  function pEdit() {
    const who = `<div class="fields"><label>${_('Your name', 'اسمك')}<input id="ename" type="text" value="${esc(ed.editor)}" autocomplete="name"></label>` +
      `<label>${_('Reason', 'السبب')}<input id="ereason" type="text" value="${esc(ed.reason)}" placeholder="${_('Why this change', 'سبب هذا التعديل')}"></label></div>`;
    const n = edits.length;
    const kept = n ? _(n + ' change' + (n === 1 ? '' : 's') + ' kept here. They are applied each time the page opens.', arN(n, 'تعديل واحد', 'تعديلان', 'تعديلات', 'تعديلًا') + ' محفوظة هنا، وتُطبَّق كلما فُتحت الصفحة.') : _('No changes yet.', 'لا تعديلات بعد.');
    const tools = `<div class="grp" style="margin-top:16px"><h3>${_('Change history in this browser', 'سجل التعديلات في هذا المتصفح')}</h3><p class="note" style="margin-top:0">${kept}</p>` +
      `<div class="row" style="margin-top:6px"><button type="button" class="btn" data-ed="undo"${n ? '' : ' disabled'}>${icon('undo-2', 16)}${_('Undo last', 'تراجع عن الأخير')}</button>` +
      `<button type="button" class="btn" data-ed="json"${n ? '' : ' disabled'}>JSON</button><button type="button" class="btn" data-ed="csv"${n ? '' : ' disabled'}>CSV</button>` +
      `<button type="button" class="btn" data-ed="clear"${n ? '' : ' disabled'}>${icon('trash-2', 16)}${ed.clear ? _('Click again to clear', 'انقر مرة أخرى للمسح') : _('Clear', 'مسح')}</button></div><p class="msg" id="emsg" role="status"></p></div>`;
    const o = ed.sel != null ? D.occById[ed.sel] : null;
    if (!o) return '<p class="note">' + _('Click a unit in the chart to select it. Drag its round handles to move a corner: sideways to change how far it reaches across its column area, up or down to change the age.',
      'انقر وحدة في المخطط لتحديدها. اسحب مقابضها المستديرة لتحريك ركن: جانبيًا لتغيير امتدادها عبر منطقة العمود، وإلى الأعلى أو الأسفل لتغيير العمر.') + '</p>' + who + tools;
    const u = D.unit[o.formation_id], sb = (D.subs[o.country_iso3] || []).find(x => x.sub_order === o.sub_order);
    const cons = D.contactOf[o.id] || {};
    const age = (f, l) => `<label>${l}<input type="number" step="0.1" min="0" inputmode="decimal" data-ef="${f}" value="${fmt(o[f])}"></label>`;
    let sides = '';
    ['top', 'right', 'base', 'left'].forEach(sd => {
      const c = cons[sd], t = c ? c.type : 'straight';
      sides += `<div class="erow"><span>${SIDE_LABEL[sd]}</span><select data-es="${sd}" aria-label="${_(SIDE_LABEL[sd] + ' contact', 'تماس ' + SIDE_LABEL[sd])}">${typesL().map(([k, l]) => `<option value="${k}"${k === t ? ' selected' : ''}>${l}</option>`).join('')}</select>` +
        (t === 'zigzag' ? `<label>${_('Teeth', 'الأسنان')}<input type="number" min="1" max="40" step="1" data-et="${sd}" value="${c.teeth || ''}" placeholder="${_('auto', 'تلقائي')}"></label>` : '<span></span>') +
        (t === 'zigzag' || t === 'curved' || t === 'unconformity' ? `<label>${_('Size', 'الحجم')}<input type="number" min="0.01" max="0.3" step="0.01" data-ea="${sd}" value="${c.amplitude != null ? c.amplitude : ''}"></label>` : '<span></span>') + '</div>';
    });
    const cm = _(', ', '، ');
    // right to left the data's left corners show on the right, so the right-hand fields come first
    const ages4 = I.ar ? age('top_right_ma', 'القمة، اليسار') + age('top_left_ma', 'القمة، اليمين') + age('base_right_ma', 'القاعدة، اليسار') + age('base_left_ma', 'القاعدة، اليمين')
      : age('top_left_ma', 'Top, left') + age('top_right_ma', 'Top, right') + age('base_left_ma', 'Base, left') + age('base_right_ma', 'Base, right');
    return `<p class="sel"><b>${esc(u ? uname(u) : _('Unit', 'وحدة'))}</b><br><small>${esc(cn(o.country_iso3) + (sb && (D.subs[o.country_iso3] || []).length > 1 ? cm + I.tr('area', sb.name) : ''))}${o.piece > 1 ? cm + _('part ', 'الجزء ') + o.piece : ''}</small></p>` +
      `<div class="grp"><h3>${_('Ages here (Ma)', 'الأعمار هنا (م.س)')}</h3><div class="fields f2">${ages4}</div></div>` +
      `<div class="grp"><h3>${_('Contacts', 'التماسات')}</h3>${sides}</div>` + who +
      `<div class="row" style="margin-top:10px"><button type="button" class="btn" data-ed="done">${_('Done with this unit', 'انتهيت من هذه الوحدة')}</button></div>` + tools;
  }
  function editChange(t) {
    if (!ed.on) return;
    if (t.id === 'ename') { ed.editor = t.value; store.set('editor', ed.editor); return; }
    if (t.id === 'ereason') { ed.reason = t.value; return; }
    const o = ed.sel != null ? D.occById[ed.sel] : null;
    if (!o) return;
    if (t.dataset.ef) {
      const v = parseFloat(t.value);
      if (!isFinite(v)) return;
      const f = t.dataset.ef, h = Object.keys(CORNER).find(k => CORNER[k][1] === f);
      const o1 = clone(o), c0 = clone(D.contactOf[o.id] || {}), c1 = clone(c0);
      moveCorner(o1, c1, h, o1[CORNER[h][0]], +v.toFixed(2));
      return commit(o, o1, c0, c1);
    }
    if (t.dataset.es) return setType(o, t.dataset.es, t.value);
    const sd = t.dataset.et || t.dataset.ea, c = (D.contactOf[o.id] || {})[sd];
    if (!c) return;
    const col = t.dataset.et ? 'teeth' : 'amplitude', v = t.value === '' ? null : parseFloat(t.value);
    record([{table_name: 'contacts', row_id: c.id, column_name: col, old_value: c[col] == null ? null : c[col], new_value: v == null || !isFinite(v) ? null : (col === 'teeth' ? Math.round(v) : v)}]);
  }
  // default points for a contact on one side, from the unit's corners (x across the column area, age)
  function sidePoints(o, sd, type) {
    const P = {top: [[o.x_tl, o.top_left_ma], [o.x_tr, o.top_right_ma]], right: [[o.x_tr, o.top_right_ma], [o.x_br, o.base_right_ma]],
      base: [[o.x_br, o.base_right_ma], [o.x_bl, o.base_left_ma]], left: [[o.x_bl, o.base_left_ma], [o.x_tl, o.top_left_ma]]}[sd];
    if (type !== 'pinch-out') return P;
    const mx = (P[0][0] + P[1][0]) / 2, ma = (P[0][1] + P[1][1]) / 2, th = Math.abs(o.base_left_ma - o.top_left_ma);
    const tip = sd === 'right' ? [Math.min(1, mx + 0.2), ma] : sd === 'left' ? [Math.max(0, mx - 0.2), ma] : [mx, sd === 'top' ? ma - th * 0.2 : ma + th * 0.2];
    return [P[0], tip.map(v => +v.toFixed(3)), P[1]];
  }
  function setType(o, sd, type) {
    const c = (D.contactOf[o.id] || {})[sd];
    const amp = {zigzag: 0.12, curved: 0.1, unconformity: 0.05}[type];
    if (!c) {
      if (type === 'straight') return;
      const id = Math.max(0, ...D.contacts.map(x => +x.id || 0), ...BASE.c.map(x => +x.id || 0)) + 1;
      const row = {id, occurrence_id: o.id, side: sd, type, points: sidePoints(o, sd, type), teeth: type === 'zigzag' ? 5 : null, amplitude: amp == null ? null : amp,
        neighbour_occurrence_id: null, approximate: true, basis: 'Drawn in the browser', source: 'Browser edit', source_pages: ''};
      return record([{table_name: 'contacts', row_id: id, column_name: '*', old_value: null, new_value: row}]);
    }
    const list = [{table_name: 'contacts', row_id: c.id, column_name: 'type', old_value: c.type, new_value: type}];
    const wasPinch = c.type === 'pinch-out', isPinch = type === 'pinch-out';
    if (wasPinch !== isPinch) list.push({table_name: 'contacts', row_id: c.id, column_name: 'points', old_value: c.points, new_value: sidePoints(o, sd, type)});
    if (amp != null && c.amplitude == null) list.push({table_name: 'contacts', row_id: c.id, column_name: 'amplitude', old_value: null, new_value: amp});
    record(list);
  }
  async function editClick(t) {
    const b = t.closest('[data-ed]');
    if (!b || !ed.on) return;
    const a = b.dataset.ed, msg = m => { const e = $('#emsg'); if (e) e.textContent = m; };
    if (a === 'done') { ed.sel = null; redraw(); return; }
    if (a === 'undo') {
      if (!edits.length) return;
      const last = edits[edits.length - 1].changed_at;
      edits = edits.filter(r => r.changed_at !== last); store.set('edits', edits);
      rebuild(); redraw(); return;
    }
    if (a === 'clear') {
      if (!ed.clear) { ed.clear = true; refreshPanel(); setTimeout(() => { ed.clear = false; if (panel === 'edit') refreshPanel(); }, 4000); return; }
      ed.clear = false; edits = []; store.set('edits', edits); rebuild(); redraw(); return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    try {
      let r;
      if (a === 'json') {
        r = await StratExport.save('geoscience-arabia_edits_' + stamp + '.json', new Blob([JSON.stringify({table: 'change_history', records: edits}, null, 1)], {type: 'application/json'}));
      } else {
        const cols = ['changed_at', 'editor', 'table_name', 'row_id', 'column_name', 'old_value', 'new_value', 'reason', 'source'];
        const cell = v => { const s0 = v == null ? '' : typeof v === 'string' ? v : JSON.stringify(v); return /[",\n]/.test(s0) ? '"' + s0.replace(/"/g, '""') + '"' : s0; };
        const csv = [cols.join(',')].concat(edits.map(e => cols.map(c => cell(c === 'old_value' || c === 'new_value' ? (e[c] == null ? null : JSON.stringify(e[c])) : e[c])).join(','))).join('\n');
        r = await StratExport.save('geoscience-arabia_edits_' + stamp + '.csv', new Blob([csv], {type: 'text/csv'}));
      }
      msg(r && r.status === 'declined' ? _('Saving was cancelled.', 'أُلغي الحفظ.') : _('Saved ' + edits.length + ' changes.', 'حُفظت التعديلات (' + edits.length + ').'));
    } catch (err) { msg(err.message || _('The file could not be saved.', 'تعذر حفظ الملف.')); }
  }

  /* ---------- tooltips ---------- */
  const tip = $('#tip');
  let pinned = false;
  let tipKey = null;
  function hideTip() { tip.hidden = true; pinned = false; tipKey = null; tip.classList.remove('pinned', 'haspin'); }
  const TIP_ACT = () => `<button class="add fbk" type="button" title="${_('Send feedback', 'أرسل ملاحظة')}" aria-label="${_('Send feedback', 'أرسل ملاحظة')}">${icon('message-square-text', 16)}</button>` +
    `<button class="add" type="button" title="${_('Submit new information', 'أضف معلومة جديدة')}" aria-label="${_('Submit new information', 'أضف معلومة جديدة')}">${icon('plus', 16)}</button>` +
    `<span class="shw"><button class="rb shr" type="button" title="${_('Share', 'مشاركة')}" aria-label="${_('Share', 'مشاركة')}" aria-haspopup="menu" aria-expanded="false">${icon('share-2', 16)}</button>` +
    `<span class="shm" role="menu" hidden><button type="button" role="menuitem" data-sh="link">${icon('link', 15)}<span>${_('Copy link', 'نسخ الرابط')}</span></button>` +
    `<button type="button" role="menuitem" data-sh="card">${icon('image-down', 15)}<span>${_('Save as card', 'حفظ كبطاقة')}</span></button></span></span>`;
  // the round buttons at the top of a pinned popup: the type locality pin (where one is known) and the red close button
  const closeBtn = () => `<button class="rb x" type="button" title="${_('Close', 'إغلاق')}" aria-label="${_('Close', 'إغلاق')}">${icon('x', 16)}</button>`;
  const pinBtn = n => `<button class="rb pin" type="button" title="${_('Type locality', 'الموقع النموذجي')}" aria-label="${_('Type locality', 'الموقع النموذجي')}"${n > 1 ? ' aria-haspopup="menu" aria-expanded="false"' : ''}>${icon('map-pin', 16)}</button>`;
  function row(k, v) { return v ? `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>` : ''; }
  function rowH(k, html) { return html ? `<dt>${esc(k)}</dt><dd>${html}</dd>` : ''; }
  // English text kept as it is; right to left it is held as a left-to-right piece
  const enT = v => !v ? '' : I.ar ? `<bdi dir="ltr" lang="en">${esc(v)}</bdi>` : esc(v);
  // a note: beside its label when short, across the popup under its label when long
  const LONG = 90;
  const noteRow = v => { if (!v) return ''; const w = v.length > LONG ? ' class="w"' : '', h = I.has(v) ? esc(v) : enT(v); return `<dt${w}>${esc(_('Note', 'ملاحظة'))}</dt><dd${w}>${h}</dd>`; };
  // the parts of a popup: a heading with its labelled rows, always open; and a long part (members, sources) that opens on a tap
  // anywhere on its heading, closed until then
  const part = (h, rows) => rows ? `<section class="ps"><h4>${esc(h)}</h4><dl>${rows}</dl></section>` : '';
  const fold = (h, html) => html ? `<details class="ps"><summary><h4>${esc(h)}</h4><span class="cv">${icon('chevron-down', 16)}</span></summary>${html}</details>` : '';
  const pills = a => a.length ? `<span class="pills">${a.map(x => `<span class="pill">${esc(x)}</span>`).join('')}</span>` : '';
  const sw = c => `<span class="sw" style="background:${esc(c)}"></span>`;
  // one popup layout: header (chip, title, subtitle), optional age band, labelled rows, optional footer to send feedback or submit new information
  let addCtx = null;
  // en: the English name, shown under an Arabic title (kept for the GitHub issue as well)
  function card({title, sub, chip, age, ageNote, rows, add, en, enSub, draft, slope}) {
    if (add) addCtx = {title, sub: sub || '', en: en || title, enSub: enSub != null ? enSub : (sub || ''), ...add};
    const enLine = I.ar && en && en !== title ? `<small class="en" dir="ltr" lang="en">${esc(en)}</small>` : '';
    return `<div class="th">${chip ? `<span class="chip" style="background:${esc(chip)}"></span>` : ''}<div><b>${esc(title)}</b>${enLine}${sub ? `<small>${esc(sub)}</small>` : ''}</div></div>` +
      (age ? `<div class="age"><strong>${esc(age)}</strong>${draft ? `<span class="draft">${esc(DRAFT())}</span>` : ''}${ageNote ? `<span>${esc(ageNote)}</span>` : ''}${slope ? `<small class="sl">${esc(slope)}</small>` : ''}</div>` : '') +
      (!rows ? '' : rows.startsWith('<dt') ? `<dl>${rows}</dl>` : rows) +
      (add ? `<div class="tf">${TIP_ACT()}</div>` : '');
  }
  // references as Author (year) or Author et al. (year), each linked to its DOI where one is known;
  // the book comes first, with its pages, as Sharland et al. (2001, p. 103, 295)
  const doiUrl = d => 'https://doi.org/' + encodeURI(d);
  // references stay in English; right to left each one is kept as a left-to-right piece
  const ref1 = (b, label) => { label = label || b.short_citation;
    const h = b.doi ? `<a href="${esc(doiUrl(b.doi))}" target="_blank" rel="noopener">${esc(label)}</a>` : esc(label);
    return I.ar ? `<bdi dir="ltr">${h}</bdi>` : h; };
  const srcRef = pg => {
    const b = D.bibliography.find(x => x.list === 'source');
    if (!b) return '';
    const p = String(pg || '').split(';').map(x => x.trim()).filter(Boolean).join(', ');
    return ref1(b, p ? b.short_citation.replace(/\)$/, `, p. ${p})`) : b.short_citation);
  };
  // a unit from another work (the Red Sea areas) lists its own references only
  const cites = (r, pg, own) => {
    const rest = r || [], head = own ? '' : srcRef(pg);
    const shown = rest.slice(0, 8).map(b => ref1(b));
    return [head].concat(shown).filter(Boolean).join(_('; ', '؛ ')) + (rest.length > 8 ? _(`; and ${rest.length - 8} more`, `؛ و${rest.length - 8} أخرى`) : '');
  };
  const ages = (b, t) => `${fmt(b)}–${fmt(t)} ${_('Ma', 'م.س')}`;
  // the members of a unit with their ages, in the order the source lists them (oldest first), shown with the oldest at the bottom
  // the work that dates a member, then the work that lists it when the member was added after the book, then the one that gives its rock type
  const withPg = (b, pg) => pg ? b.short_citation.replace(/\)$/, `, ${/^\d/.test(pg) ? 'p. ' : ''}${pg})`) : b.short_citation;
  const refPg = (b, pg) => ref1(b, withPg(b, pg));
  // [{b, label, what}]: one work can give the name, the age and the rock type; it is written once, with all that it gives
  const memWorks = m => {
    const got = [];
    [[m.bibliography_id, m.age_pages, _('Age', 'العمر')], [m.list_bibliography_id, m.list_pages, _('Name', 'الاسم')], [m.lith_bibliography_id, m.lith_pages, _('Rock type', 'نوع الصخر')]].forEach(([id, pg, w]) => {
      const b = id ? D.bib[id] : null;
      if (!b) return;
      const label = withPg(b, pg), g = got.find(x => x.b === b && x.label === label);
      if (g) g.w.push(w); else got.push({b, label, w: [w]});
    });
    return got.map(g => ({b: g.b, label: g.label, what: g.w.map((w, i) => i && !I.ar ? w.toLowerCase() : w).join(_(', ', '، '))}));
  };
  const memRefs = m => memWorks(m).map(g => `<span class="wh">${esc(g.what)}:</span> ${ref1(g.b, g.label)}`).join('<br>');
  const memList = u => {
    const L = (D.memOf[u.id] || []).slice().reverse();
    return L.length ? `<table class="pt mt"><tbody>${L.map(m => `<tr><td>${esc(I.tr('member', m.name))}</td><td${m.base_ma == null ? ' class="nk"' : ''}>${esc(memAge(m))}</td></tr>`).join('')}</tbody></table>` : '';
  };
  // the occurrence a popup describes when none was clicked: the first one in a country on screen
  const firstOcc = fid => { const L = D.piecesOf[fid] || []; return L.find(p => state.isos.includes(p.country_iso3)) || L[0] || null; };
  /* upper and lower contacts: what lies directly above or below a unit in its area, read from the order of the units there
     (StratSource.neighbours). Where an edge meets several units side by side, all are named, from left to right (mirrored in
     Arabic). The popup, the card, the members and the review report all take their words from contactText. */
  const REL0 = {unconformity: ['unconformable', 'غير متوافق'], zigzag: ['interfingering', 'متداخل'], curved: ['gradational', 'متدرج'], conformable: ['conformable', 'متوافق']};
  const relName = t => REL0[t] ? _(REL0[t][0], REL0[t][1]) : '';
  const contactText = (o, side) => !o ? '' : [...new Set(StratSource.neighbours(D, o, side).map(n => {
    if (!n.q) return _('Younger record not compiled yet', 'لم يُجمع السجل الأحدث بعد');
    const u = D.unit[n.q.formation_id], y = fmt(Math.round(n.gap * 100) / 100), w = [uname(u)];
    if (n.gap && n.h && n.h.kind === 'unconformity') w.push(_(`unconformable (hiatus ${y} Myr)`, `غير متوافق (فجوة ترسيبية ${y} مليون سنة)`));
    else {
      if (relName(n.rel)) w.push(relName(n.rel));
      if (n.gap) w.push(_(`gap in the compiled record (${y} Myr)`, `فجوة في السجل المجموع (${y} مليون سنة)`));
    }
    return w.join(_(', ', '، '));
  }))].join(_('; ', '؛ '));
  // a sloping unit: its top and base ages from the left of the column area to the right (mirrored in Arabic)
  function slopeLine(o) {
    if (!o || (o.top_left_ma === o.top_right_ma && o.base_left_ma === o.base_right_ma)) return '';
    const e = (a, b) => a === b ? fmt(a) : _(`${fmt(a)} to ${fmt(b)}`, `${fmt(a)} إلى ${fmt(b)}`);
    return _(`Top ${e(o.top_left_ma, o.top_right_ma)}, base ${e(o.base_left_ma, o.base_right_ma)} Ma, left to right`,
      `القمة ${e(o.top_left_ma, o.top_right_ma)}، القاعدة ${e(o.base_left_ma, o.base_right_ma)} م.س، من اليمين إلى اليسار`);
  }
  const CT0 = {zigzag: ['interfingering', 'متداخل'], curved: ['gradational', 'متدرج'], 'pinch-out': ['pinch-out', 'تلاشٍ'], unconformity: ['unconformity', 'عدم توافق']};
  const CT = new Proxy(CT0, {get: (o, k) => o[k] && _(o[k][0], o[k][1])});
  const SIDE_AR = {top: 'القمة', base: 'القاعدة', left: 'الجانب الأيمن', right: 'الجانب الأيسر'};   // shown mirrored
  // rock colour and name; a unit whose rock type the works read do not give has a plain pale fill
  const NOROCK = () => _('Rock type not given in the works read', 'نوع الصخر غير مذكور في الأعمال المقروءة');
  const lc = code => code ? D.lith[code].flat_colour || D.lith[code].colour : '#EDEEF2';
  // the main rock and, where the source describes a mix, the second one, each with its colour
  const rockOf = x => {
    const one = code => sw(lc(code)) + esc(lname(code));
    return !x.lith_primary ? `<div>${sw(lc(null))}${esc(NOROCK())}</div>`
      : `<div>${one(x.lith_primary)}</div>` + (x.lith_secondary ? `<div>${one(x.lith_secondary)} <span style="color:var(--muted)">${_('(secondary)', '(ثانوي)')}</span></div>` : '');
  };
  const settingName = u => u.setting ? setName(u.setting) : _('Not known', 'غير معروف');
  const DIFF0 = {age: ['age', 'العمر'], name: ['name', 'الاسم'], rank: ['rank', 'الرتبة']};
  const difName = v => I.list(String(v || '').split(';').filter(Boolean).map(k => _(DIFF0[k][0], DIFF0[k][1])));
  // what each work says of a unit: the work with its pages, its name for the unit where it is another one, its age, and
  // where it saw the unit. The work the chart follows comes first; what differs from the chart is orange.
  // what the works say of an interval with no unit
  const GAP0 = {gap: ['Confirmed gap', 'فجوة مؤكدة'], 'no break': ['No break in the work cited: the units are in contact', 'لا انقطاع في العمل المذكور: الوحدتان متلامستان'],
    unnamed: ['Rocks with no formation name', 'صخور بلا اسم تكوين'], 'not known': ['Not known', 'غير معروف']};
  const gapState = h => h.status && GAP0[h.status] ? _(GAP0[h.status][0], GAP0[h.status][1]) : '';
  // the age a source gives, in its own words and in Ma on the chart's scale
  const srcAge = s => !s || s.base_ma == null ? esc(_('Not given', 'غير مذكور'))
    : (s.age_text ? (I.ar ? `<bdi dir="ltr" lang="en">${esc(s.age_text)}</bdi>` : esc(s.age_text)) + '<br>' : '') + esc(ages(s.base_ma, s.top_ma));
  // {b, drawn, name, rank, setting, pages, age, dif: {age, name, rank}}: name only where the source has another one, rank only
  // where it differs and the source's name does not hold it
  const srcFacts = u => (D.srcOf[u.id] || []).filter(s => D.bib[s.bibliography_id]).sort((a, b) => (b.drawn - a.drawn) || (!!b.differs - !!a.differs)).map(s => {
    const dif = k => new RegExp(k).test(s.differs || '');
    // a rank that differs shows in the source's name for the unit (Ara Group), or on its own line where the name does not hold it
    const name = s.name_in_source && s.name_in_source !== u.name ? s.name_in_source : '', rk = dif('rank'), inName = rk && (!s.rank_in_source || name.toLowerCase().includes(s.rank_in_source.toLowerCase()));
    return {b: D.bib[s.bibliography_id], drawn: !s.drawn ? '' : u.age_quality === 'approximate' ? _('Used for the approximate position', 'استُخدم للموضع التقريبي') : _('Drawn on the chart', 'المرسوم على المخطط'),
      name, rank: rk && s.rank_in_source && !inName ? I.tr('rank', s.rank_in_source) : '', setting: s.setting ? setName(s.setting) : '',
      pages: String(s.pages || '').split(/[;,] ?/).filter(Boolean).join(', '), age: s.age_text || (s.base_ma != null ? ages(s.base_ma, s.top_ma) : ''), ageText: !!s.age_text,
      dif: {age: dif('age'), name: dif('name') || inName, rank: rk}, any: !!s.differs};
  });
  function sourceRows(u) {
    const L = srcFacts(u);
    if (!L.length) return '';
    const o = (on, h) => on ? `<span class="df">${h}</span>` : h;
    const one = s => {
      const bits = [];
      if (s.drawn) bits.push(esc(s.drawn));
      if (s.name) bits.push(o(s.dif.name, enT(s.name)));
      if (s.rank) bits.push(`${esc(_('Rank', 'الرتبة'))}: ${o(true, esc(s.rank))}`);
      if (s.setting) bits.push(esc(s.setting));
      return `<tr><td>${ref1(s.b)}${bits.map(b => `<small>${b}</small>`).join('')}</td><td>${enT(s.pages)}</td>` +
        `<td${s.age ? '' : ' class="nk"'}>${s.age ? o(s.dif.age, s.ageText ? enT(s.age) : esc(s.age)) : esc(_('Not given', 'غير مذكور'))}</td></tr>`;
    };
    return `<table class="pt st"><thead><tr><th>${esc(_('Source', 'المصدر'))}</th><th>${esc(_('Page', 'الصفحة'))}</th><th>${esc(_('Age', 'العمر'))}</th></tr></thead><tbody>${L.map(one).join('')}</tbody></table>` +
      (L.some(s => s.any) ? `<p class="ky"><span class="df">${esc(_('Orange', 'البرتقالي'))}</span>${esc(_(': differs from the chart', ': يختلف عن المخطط'))}</p>` : '');
  }
  // works the book cites for the unit that were not read for this table
  const alsoWorks = u => { const has = new Set((D.srcOf[u.id] || []).map(s => s.bibliography_id)); return (u.refs || []).filter(b => !has.has(b.id)); };
  const alsoCited = u => cites(alsoWorks(u), '', true);
  const contactRows = (up, low) => row(_('Upper', 'العلوي'), up) + row(_('Lower', 'السفلي'), low);
  const srcPart = html => html ? `<section class="ps"><h4>${esc(_('Source', 'المصدر'))}</h4><p>${html}</p></section>` : '';
  function describe(key, occId) {
    const t = key[0], id = key.slice(1);
    const dot = ' · ', cm = _(', ', '، '), apx = _(' (approximate)', ' (تقريبي)');
    if (t === 'u') {
      const u = D.unit[id];
      if (!u) return '';
      const o = occId != null ? D.occById[occId] : firstOcc(u.id);
      const subs = D.subs[u.country_iso3] || [], many = subs.length > 1;
      const sb = o && many ? subs.find(x => x.sub_order === o.sub_order) : null;
      // the country, and the area only where the country has several
      const sub = [cn(u.country_iso3), sb ? I.tr('area', sb.name) : ''].filter(Boolean).join(dot);
      const enSub = [D.country[u.country_iso3].name, sb ? sb.name : ''].filter(Boolean).join(dot);
      const lith = rockOf(u);
      const s0 = stageAt(u.base_ma - 0.001), s1 = stageAt(u.top_ma + 0.001), also = alsoCited(u);
      const seq = (u.tms ? `<span class="pill ap">${esc(u.tms)}</span>` : '') + (u.mfs || []).slice().sort((a, b) => ((D.mfsByCode[b] || {}).age_ma || 0) - ((D.mfsByCode[a] || {}).age_ma || 0)).map(c => `<span class="pill">${esc(c)}</span>`).join('');
      return card({title: uname(u), en: u.name, sub, enSub, chip: lc(u.lith_primary),
        age: ages(u.base_ma, u.top_ma), ageNote: s0 === s1 ? s1 : _(`${s0} to ${s1}`, `من ${s0} إلى ${s1}`), slope: slopeLine(o),
        rows: part(_('Description', 'الوصف'), rowH(_('Lithology', 'الصخارية'), lith) + row(_('Setting', 'الموضع'), settingName(u)) + noteRow(u.note)) +
          part(_('Contacts', 'التماسات'), contactRows(contactText(o, 'top'), contactText(o, 'base'))) +
          part(_('Sequence and age', 'التتابع والعمر'), rowH(_('Sequence', 'التتابع'), seq ? `<span class="pills">${seq}</span>` : '') + row(_('Age basis', 'أساس العمر'), ageBasis(u)) +
            rowH(_('Source age', 'عمر المصدر'), u.age_quality === 'approximate' ? srcAge(drawnSrc(u)) : '')) +
          fold(_('Members', 'الأعضاء'), memList(u)) +
          fold(_('Sources', 'المصادر'), sourceRows(u) + (also ? `<p class="ac"><b>${esc(_('Also cited', 'مراجع أخرى'))}</b>${also}</p>` : '')),
        add: {kind: 'Formation', id: u.id}});
    }
    if (t === 'e') {
      const m = D.memById[id];
      const u = m && D.unit[m.formation_id];
      if (!u) return '';
      const s0 = m.base_ma != null ? stageAt(m.base_ma - 0.001) : '', s1 = m.base_ma != null ? stageAt(m.top_ma + 0.001) : '';
      // the member above and below in the order the source lists them; the top and bottom members take the formation's contacts
      const o = occId != null ? D.occById[occId] : firstOcc(u.id);
      const L = D.memOf[u.id] || [], i = L.indexOf(m), mn = x => I.tr('member', x.name);
      const above = i >= 0 && L[i + 1] ? mn(L[i + 1]) : contactText(o, 'top');
      const below = i > 0 ? mn(L[i - 1]) : contactText(o, 'base');
      return card({title: mn(m), en: m.name, sub: uname(u), enSub: u.name,
        chip: lc(m.lith_primary), age: memAge(m),
        ageNote: m.base_ma == null ? '' : s0 === s1 ? s1 : _(`${s0} to ${s1}`, `من ${s0} إلى ${s1}`),
        rows: part(_('Description', 'الوصف'), rowH(_('Lithology', 'الصخارية'), rockOf(m)) + noteRow(I.tr('note', m.lith_note))) +
          part(_('Contacts', 'التماسات'), contactRows(above, below)) +
          part(_('Age', 'العمر'), rowH(_('Age basis', 'أساس العمر'), enT(m.age_text)) + noteRow(I.tr('note', m.age_note))) +
          srcPart(memRefs(m)),
        add: {kind: 'Member', id: m.id, fid: m.formation_id}});
    }
    if (t === 'h') {
      const h = D.hiatuses.find(x => String(x.id) === id);
      if (!h) return '';
      const hb = h.bibliography_id ? D.bib[h.bibliography_id] : null;
      return card({title: h.kind === 'not-compiled' ? _('Not compiled', 'لم يُجمع') : I.tr('hiatus', h.name), sub: cn(h.country_iso3),
        age: ages(h.base_ma, h.top_ma), ageNote: _('missing interval', 'فترة مفقودة'),
        rows: part(_('Description', 'الوصف'), row(_('Type', 'النوع'), h.kind === 'unconformity' ? _('Unconformity with hiatus', 'عدم توافق مع فجوة ترسيبية') : h.kind === 'gap' ? _('No unit compiled for this interval', 'لم تُجمع وحدة لهذه الفترة') : _('Younger record not compiled yet', 'لم يُجمع السجل الأحدث بعد')) +
            row(_('Status', 'الحالة'), gapState(h)) + rowH(_('Sequence', 'التتابع'), h.tms ? pills([h.tms]) : '') + noteRow(I.tr('note', h.note))) +
          srcPart(hb ? refPg(hb, h.pages) : '')});
    }
    if (t === 'm' || t === 'o' || t === 'M') {
      const [code, iso] = id.split('|');
      const m = D.mfsByCode[code];
      if (!m) return '';
      const occ = D.mfs_occurrences.filter(o => o.mfs_code === code && o.status !== 'absent');
      let extra;
      if (iso) {
        const here = occ.filter(o => o.country_iso3 === iso);
        extra = row(_('Found in', 'موجود في'), here.map(o => (o.formation_id && D.unit[o.formation_id] ? uname(D.unit[o.formation_id]) : I.tr('mfsarea', o.area_label) || _('unnamed unit', 'وحدة غير مسماة')) +
          (o.position ? ' (' + I.tr('mfspos', o.position) + ')' : '') + (o.status === 'uncertain' ? _(', uncertain', '، غير مؤكد') : '')).join(_('; ', '؛ ')));
      } else {
        extra = row(_('Found in', 'موجود في'), I.list([...new Set(occ.map(o => o.country_iso3))].map(cn)));
      }
      if (t === 'M') extra += row(_('Line', 'الخط'), mfsOn.has(code) ? _('Shown. Click the code to hide it', 'ظاهر. انقر الرمز لإخفائه') : _('Hidden. Click the code to show it', 'مخفي. انقر الرمز لإظهاره'));
      return card({title: 'MFS ' + m.code, sub: iso ? cn(iso) : PRES[m.preservation], enSub: iso ? D.country[iso].name : PRES0[m.preservation], chip: StratChart.MFS_STYLE[m.preservation].colour,
        age: fmt(m.age_ma) + _(' Ma', ' م.س'), ageNote: I.tr('mfsage', m.age_text),
        rows: part(_('Description', 'الوصف'), rowH(_('Sequence', 'التتابع'), m.tms ? pills([m.tms]) : '') + (iso ? row(_('Preserved', 'الحفظ'), PRES[m.preservation]) : '') + extra) +
          srcPart(srcRef(m.source_page)),
        add: {kind: 'MFS', id: m.code}});
    }
    if (t === 'a') {
      const a = D.tms.find(x => x.code === id);
      if (!a) return '';
      return card({title: _('Megasequence ', 'التتابع الكبير ') + a.code, en: 'Megasequence ' + a.code, sub: I.tr('setting', a.plate_setting), enSub: a.plate_setting, age: ages(a.base_ma, a.top_ma), ageNote: I.tr('start', a.start_age_text),
        rows: part(_('Description', 'الوصف'), row(_('Started by', 'بدأ بـ'), I.tr('event', a.initiating_event))) + srcPart(srcRef(a.source_page)),
        add: {kind: 'Megasequence', id: a.code}});
    }
    if (t === 'c' || t === 'n') {
      const c = D.country[id];
      if (!c) return '';
      return card({title: cn(id), sub: c.covered_by_source === 'no' ? _('Not covered by the source', 'لا يغطيه المصدر') : area(id) ? area(id) + apx : '',
        rows: row(_('Click', 'انقر'), C.subsOf(D, id).length > 1 ? _('For the map and the areas to show', 'لعرض الخريطة والمناطق المعروضة') : _('For the map', 'لعرض الخريطة'))});
    }
    if (t === 'r') {
      const c = D.country[id];
      if (!c) return '';
      const n = C.subsOf(D, id).length, on = C.shownSubs(D, id, state.subs).length;
      return card({title: cn(id), sub: on < n ? _(`${on} of ${n} areas shown`, `المعروض ${on} من ${n}`) : _(`All ${n} areas shown`, `كل المناطق معروضة (${n})`),
        rows: row(_('Click', 'انقر'), _('For the map and the areas to show', 'لعرض الخريطة والمناطق المعروضة'))});
    }
    if (t === 's') {
      const [iso, ord] = id.split('|');
      const sb = (D.subs[iso] || []).find(x => x.sub_order === +ord);
      if (!sb) return '';
      const many = (D.subs[iso] || []).length > 1;
      return card({title: cn(iso) + (many ? ': ' + I.tr('area', sb.name) : ''),
        sub: D.country[iso].covered_by_source === 'no' ? _('Not covered by the source', 'لا يغطيه المصدر') : C.whole(D, iso) ? '' : (many ? I.tr('basis', sb.basis) : I.tr('area', (D.colLoc[iso] || {}).area_name)) + apx,
        rows: row(_('Map', 'الخريطة'), _('Click to see it on the map', 'انقر لرؤيتها على الخريطة'))});
    }
    if (t === 't') {
      const s = D.time_scale.find(x => String(x.id) === id);
      if (!s) return '';
      const RANK = {era: 'حقب', period: 'عصر', epoch: 'عهد', stage: 'طابق'};
      return card({title: I.tr('ts', s.name), en: s.name, sub: _(s.rank.charAt(0).toUpperCase() + s.rank.slice(1), RANK[s.rank] || s.rank), chip: s.colour, age: ages(s.base_ma, s.top_ma),
        rows: row(_('Zoom', 'التكبير'), _('Click to fit it in view', 'انقر لملاءمتها مع العرض'))});
    }
    return '';
  }
  // above the pointer, centred on it; below only where there is no room above
  function place(x, y) {
    const r = tip.getBoundingClientRect();
    const left = Math.max(8, Math.min(innerWidth - r.width - 8, x - r.width / 2));
    let top = y - r.height - 14;
    if (top < 8) top = Math.min(innerHeight - r.height - 8, y + 18);
    tip.style.left = left + 'px'; tip.style.top = Math.max(8, top) + 'px';
  }
  let again = null;
  function waitCard(key) {
    const t = key[0], id = key.slice(1).split('|')[0], u = t === 'u' ? D.unit[id] : null, m = t === 'e' ? D.memById[id] : null, h = t === 'h' ? D.hiatuses.find(x => String(x.id) === id) : null;
    const head = u ? {title: uname(u), sub: cn(u.country_iso3), chip: lc(u.lith_primary), age: ages(u.base_ma, u.top_ma)}
      : m ? {title: I.tr('member', m.name), sub: D.unit[m.formation_id] ? uname(D.unit[m.formation_id]) : '', chip: lc(m.lith_primary), age: memAge(m)}
      : h ? {title: cn(h.country_iso3), age: ages(h.base_ma, h.top_ma)} : t === 'a' ? {title: _('Megasequence ', 'التتابع الكبير ') + id} : {title: 'MFS ' + id};
    return card(head) + WAIT();
  }
  function show(key, x, y, pin, occId) {
    addCtx = null;
    // the works, pages and notes are read just after the chart; a popup opened before that fills in as soon as they arrive
    const wait = !D.full && 'uehmoMa'.includes(key[0]);
    const html = wait ? waitCard(key) : describe(key, occId);
    if (!html) return hideTip();
    tipKey = key;
    if (wait) {
      const mine = () => !tip.hidden && tipKey === key && pinned === !!pin && tip.querySelector('.ld');
      needMore().then(() => { if (mine()) show(key, x, y, pin, occId); }, e => { if (mine()) { tip.querySelector('.ld').outerHTML = failed(e); again = () => show(key, x, y, pin, occId); keepIn(); } });
    }
    const tl = pin ? tlOf(key) : [];
    tip.innerHTML = (pin ? `<div class="hb">${tl.length ? pinBtn(tl.length) : ''}${closeBtn()}</div>` : '') + `<div class="z">${html}</div>`;
    if (tl.length > 1) {
      // several type localities: the pin opens a short list to pick from
      const th = tip.querySelector('.th');
      if (th) th.insertAdjacentHTML('afterend', `<div class="tlm" role="menu" hidden>${tl.map((l, i) =>
        `<button type="button" role="menuitem" data-tl="${i}">${icon('map-pin', 14)}<span>${esc(tlName(l))}</span></button>`).join('')}</div>`);
    }
    tip.hidden = false;
    pinned = !!pin;
    tip.classList.toggle('pinned', pinned);
    tip.classList.toggle('haspin', !!tl.length);
    tip.classList.toggle('full', !!tip.querySelector('details.ps'));
    place(x, y);
  }
  /* "+" and feedback in a popup: a short form that sends to the Geoscience Arabia sheet through its web app;
     the visitor gets a confirmation email with the submission ID */
  const FORM_URL = 'https://script.google.com/macros/s/AKfycbzoNpqDX1Rf6zEY6lAfzvDcGMYoIwXlBIwy6QdGR5zV1xBRCNhbx5OOa8DmX_p98zg4SA/exec';
  const FORM_MAIL = 'info@geosciencearabia.com';
  // view count in the footer, from the same web app: one view per visit (this tab's session), then read only; hidden if it can't be reached
  let views = null;
  const showViews = () => {
    const el = $('#views');
    if (!el || views == null) return;
    el.lastElementChild.textContent = I.ar ? views.toLocaleString('ar-EG') + ' مشاهدة' : views.toLocaleString('en') + (views === 1 ? ' view' : ' views');
    el.hidden = false;
  };
  (async () => {
    let first = true;
    try { first = !sessionStorage.getItem('ga-strat-viewed'); } catch (e) { /* not available */ }
    try {
      const r = await fetch(FORM_URL + '?a=' + (first ? 'view' : 'count'), {redirect: 'follow'});
      const j = await r.json();
      const n = j && j.ok ? Number(j.total) : NaN;
      if (!Number.isFinite(n) || n < 0) return;
      if (first) try { sessionStorage.setItem('ga-strat-viewed', '1'); } catch (e) { /* not available */ }
      views = n;
      showViews();
    } catch (e) { /* the counter stays hidden */ }
  })();
  I.on(showViews);
  /* The number of a PDF: GA-20261226-0042, the day in Riyadh and a running number shared by all visitors. The web app gives it and
     keeps a row for it (kind, countries, language and time; nothing about the visitor). Where it can't be reached within a few seconds
     the time takes the number's place: GA-20261226-085937. */
  async function pdfId(kind, isos) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'})
      .formatToParts(new Date()).map(x => [x.type, x.value]));
    const own = `GA-${p.year}${p.month}${p.day}-${p.hour}${p.minute}${p.second}`, stop = new AbortController(), t = setTimeout(() => stop.abort(), 5000);
    try {
      const q = new URLSearchParams({a: 'pdf', kind, c: isos.join('.'), lang: I.ar ? 'AR' : 'EN', own});
      const j = await (await fetch(FORM_URL + '?' + q, {redirect: 'follow', signal: stop.signal})).json();
      return j && j.ok && /^GA-\d{8}-\d{4,}$/.test(j.id) ? j.id : own;
    } catch (e) { return own; } finally { clearTimeout(t); }
  }
  const ADD_TYPES = ['Age', 'Lithology', 'Reference', 'Correction'];
  let formOpened = 0;
  function addForm(fb) {
    const c = addCtx;
    if (!c) return;
    const AT = {Age: 'العمر', Lithology: 'الصخارية', Reference: 'مرجع', Correction: 'تصحيح'};
    formOpened = Date.now();
    tip.classList.remove('haspin');
    tip.innerHTML = `<div class="hb">${closeBtn()}</div>` +
      `<div class="z"><form class="addf" novalidate><div class="th"><div><b>${fb ? _('Send feedback', 'أرسل ملاحظة') : _('Submit new information', 'أضف معلومة جديدة')}</b><small>${esc(c.title)}${c.sub ? ' · ' + esc(c.sub) : ''}</small></div></div>` +
      (fb ? '<input type="hidden" name="type" value="Feedback">' : `<label>${_('Type', 'النوع')}<select name="type">${ADD_TYPES.map(t => I.ar ? `<option value="${t}">${AT[t]}</option>` : `<option>${t}</option>`).join('')}</select></label>`) +
      `<label>${fb ? _('Feedback', 'الملاحظة') : _('Note', 'ملاحظة')}<textarea name="note" rows="4" required maxlength="5000" placeholder="${fb ? _('What works, what is unclear or wrong', 'ما الذي يعمل، وما غير الواضح أو الخاطئ') : _('What should change or be added', 'ما الذي يجب تغييره أو إضافته')}"></textarea></label>` +
      (fb ? '<input type="hidden" name="ref" value="">' : `<label>${_('DOI or citation', 'DOI أو مرجع')}<input name="ref" type="text" maxlength="500"${I.ar ? ' dir="ltr"' : ''} placeholder="${_('10.xxxx/... or Author (year)', '10.xxxx/... أو Author (year)')}"></label>`) +
      `<label>${_('Name', 'الاسم')}<input name="name" type="text" required maxlength="100" autocomplete="name"></label>` +
      `<label>${_('Email', 'البريد الإلكتروني')}<input name="email" type="email" required maxlength="200" autocomplete="email" dir="ltr"></label>` +
      // left empty by people; filled in by bots that fill every box
      `<div class="hp" aria-hidden="true"><label>Website<input name="website" type="text" tabindex="-1" autocomplete="off"></label></div>` +
      `<p>${_('We use your name and email only to reply about this submission, and we send you a confirmation with its ID.', 'نستخدم اسمك وبريدك الإلكتروني للرد على هذه المشاركة فقط، ونرسل إليك تأكيدًا برقمها.')}</p>` +
      `<p class="err" role="alert" hidden></p>` +
      `<div class="fb"><button type="button" class="btn back">${_('Back', 'رجوع')}</button><button type="submit" class="btn primary">${fb ? _('Send', 'إرسال') : _('Submit', 'إرسال')}</button></div></form></div>`;
    tip.querySelector('textarea').focus();
  }
  // the page link opens the site on the same view, and on the item itself
  function pageLink(c) {
    const u = shareUrl();
    // a member's link opens its formation
    const q = {Formation: 'u', Member: 'u', MFS: 'mfs', Megasequence: 'ap'}[c.kind], id = c.kind === 'Member' ? c.fid : c.id;
    return q ? u + (u.includes('?') ? '&' : '?') + q + '=' + encodeURIComponent(id) : u;
  }
  /* type localities: draft locations, researched for review. The pin in a popup header opens the Map with the place
     pinned and named; a unit with several places offers a short list first. */
  const tlOf = key => !key || !D.tlOf ? [] : (key[0] === 'u' ? D.tlOf['formation|' + key.slice(1)] : key[0] === 'e' ? D.tlOf['member|' + key.slice(1)] : null) || [];
  const tlName = l => l.place;
  function openTL(loc, key) {
    if (!loc) return;
    const m = key && key[0] === 'e' ? D.memById[key.slice(1)] : null;
    const u = m ? D.unit[m.formation_id] : key && key[0] === 'u' ? D.unit[key.slice(1)] : null;
    openMap({iso: D.country[loc.country_iso3] ? loc.country_iso3 : u ? u.country_iso3 : null, pin: Object.assign({}, loc, {unit: m ? I.tr('member', m.name) : u ? uname(u) : ''})});
  }
  /* share from a popup: copy the page link that opens this unit with its popup, or save the popup as a card (PNG) */
  async function copyTipLink(btn) {
    const c = addCtx;
    if (!c) return;
    const url = pageLink(c);
    let ok = false;
    try { await navigator.clipboard.writeText(url); ok = true; } catch (e) {
      const t = document.createElement('textarea');
      t.value = url; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(t); t.select();
      try { ok = document.execCommand('copy'); } catch (x) { ok = false; }
      t.remove();
    }
    flash(btn, ok ? _('Link copied', 'نُسخ الرابط') : _('Could not copy the link', 'تعذر نسخ الرابط'));
  }
  function flash(btn, msg) {
    const sp = btn.querySelector('span');
    if (!sp.dataset.label) sp.dataset.label = sp.textContent;
    sp.textContent = msg;
    clearTimeout(btn._t);
    btn._t = setTimeout(() => { sp.textContent = sp.dataset.label; }, 2400);
  }
  async function saveCard(btn) {
    const z = tip.querySelector('.z'), c = addCtx;
    if (!z || !c || btn.disabled) return;
    btn.disabled = true;
    flash(btn, _('Preparing the card…', 'جارٍ تجهيز البطاقة…'));
    try {
      const card = cardSvg(z, StratExport.fontFace(await StratExport.loadArFont()));
      const cv = await StratExport.toCanvas(card.svg, card.w, card.h, 144);
      const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
      const name = 'geoscience-arabia_' + (String(c.en || c.title).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'unit') + (I.ar ? '_ar' : '') + '.png';
      const r = await StratExport.save(name, blob);
      flash(btn, r && r.status === 'declined' ? _('Saving was cancelled', 'أُلغي الحفظ') : _('Card saved', 'حُفظت البطاقة'));
    } catch (e) {
      console.error('The card could not be made:', e);
      flash(btn, _('The card could not be made', 'تعذر إنشاء البطاقة'));
    }
    btn.disabled = false;
  }
  /* The card: the popup's content on a clean white card, with the Geoscience Arabia logo at the top, the site address
     at the bottom and the under review mark, in the language in use. Built as SVG from what the popup shows. */
  const SITE = 'geosciencearabia.com/strata';
  function cardSvg(z, head) {
    const W = 1080, m = 64, ar = I.ar, NAVY = C.NAVY, MUTED = '#5A5F74', INK = '#22263A', LINE = '#E2E0D9';
    const F = ar ? "'IBM Plex Sans Arabic', Arial, Helvetica, sans-serif" : 'Arial, Helvetica, sans-serif';
    const f = n => Math.round(n * 10) / 10;
    const xs = ar ? W - m : m;                      // where lines start
    const wrapT = (t, size, maxW, bold) => {
      const words = String(t || '').trim().split(/\s+/).filter(Boolean), out = [];
      let cur = '';
      words.forEach(w => { const n = cur ? cur + ' ' + w : w; if (!cur || C.tw(n, size, bold) <= maxW * 0.96) cur = n; else { out.push(cur); cur = w; } });
      if (cur) out.push(cur);
      return out;
    };
    // right to left, each run of Latin letters and numbers is kept as one left-to-right piece (an age range, a code, a reference)
    // a line with no Arabic in it is one such piece
    const iso = t => !ar ? t : !I.has(t) ? '\u2066' + t + '\u2069' : String(t).replace(/[\p{Script=Latin}0-9][\p{Script=Latin}0-9 .,:;()'’&\/–-]*[\p{Script=Latin}0-9).]|[\p{Script=Latin}0-9]/gu, m => '\u2066' + m + '\u2069');
    const T = (x, y, size, t, a) => `<text x="${f(x)}" y="${f(y)}" font-size="${size}"${ar ? ' direction="rtl" text-anchor="start"' : ''}${a || ''}>${esc(iso(t))}</text>`;
    let y = m, b = '';
    // brand
    const lh = 76, ls = lh / 547, lw = 604 * ls;
    b += `<g transform="translate(${f(ar ? W - m - lw : m)} ${f(y)}) scale(${ls.toFixed(5)})">${C.LOGO}</g>`;
    const bx = ar ? W - m - lw - 22 : m + lw + 22;
    b += T(bx, y + 34, 32, _('Geoscience Arabia', 'علوم الأرض العربية'), ` font-weight="bold" fill="${NAVY}"`);
    b += T(bx, y + 66, 21, _('Arabian Plate stratigraphic columns', 'الأعمدة الطبقية للصفيحة العربية'), ` fill="${MUTED}"`);
    y += lh + 30;
    b += `<rect x="${m}" y="${f(y)}" width="${W - 2 * m}" height="3" fill="#F1A93B"/>`;
    y += 44;
    // header: colour square, name, English name under an Arabic one, country and area or formation
    const th = z.querySelector('.th');
    const chip = th && th.querySelector('.chip');
    const tx0 = chip ? (ar ? xs - 50 : xs + 50) : xs, tw0 = W - 2 * m - (chip ? 50 : 0);
    if (chip) b += `<rect x="${f(ar ? xs - 34 : xs)}" y="${f(y - 30)}" width="34" height="34" rx="5" fill="${esc(chip.style.background)}" stroke="rgba(0,0,0,.2)"/>`;
    const title = th ? th.querySelector('b').textContent : c0(z);
    wrapT(title, 42, tw0, true).forEach((l, i) => { b += T(tx0, y + i * 50, 42, l, ` font-weight="bold" fill="${NAVY}"`); y += i ? 50 : 0; });
    (th ? [...th.querySelectorAll('small')] : []).forEach(sm => {
      wrapT(sm.textContent, 24, tw0).forEach(l => { y += 36; b += sm.classList.contains('en') ? `<text x="${f(tx0)}" y="${f(y)}" font-size="24" fill="${MUTED}"${ar ? ' text-anchor="end"' : ''}>${esc(l)}</text>` : T(tx0, y, 24, l, ` fill="${MUTED}"`); });
    });
    y += 30;
    // age band
    const ag = z.querySelector('.age');
    if (ag) {
      const st = ag.querySelector('strong').textContent, note = ag.querySelector(':scope > span:not(.draft)'), sl = ag.querySelector('.sl');
      const lines = [[st, 32, true, NAVY]];
      if (note) wrapT(note.textContent, 24, W - 2 * m - 48).forEach(l => lines.push([l, 24, false, MUTED]));
      if (sl) wrapT(sl.textContent, 22, W - 2 * m - 48).forEach(l => lines.push([l, 22, false, MUTED]));
      const hh = 30 + lines.reduce((a, l) => a + l[1] * 1.45, 0);
      b += `<rect x="${m}" y="${f(y)}" width="${W - 2 * m}" height="${f(hh)}" rx="10" fill="#F4F3EF"/>`;
      let yy = y + 14;
      lines.forEach(([t, sz, bold, col]) => { yy += sz * 1.45; b += T(ar ? xs - 24 : xs + 24, yy - sz * 0.35, sz, t, ` fill="${col}"${bold ? ' font-weight="bold"' : ''}`); });
      y += hh + 18;
    }
    // the parts of the popup under their headings, open or closed there: labelled rows, the members table, the sources table
    const FZ = 24, LH = 33, OR = '#A34700', off = d => ar ? xs - d : xs + d;
    // the text of an element as lines, broken where the popup breaks them; [text, size, colour, bold]
    const linesOf = (el, w, size, col, bold) => {
      const c = el.cloneNode(true);
      c.querySelectorAll('br').forEach(x => x.replaceWith('\n'));
      return c.textContent.split('\n').flatMap(t => wrapT(t, size, w, bold)).map(t => [t, size, col, bold]);
    };
    // a table cell: its text, then its small lines, with what differs from the chart in orange
    const cell = (td, w) => {
      const c = td.cloneNode(true), sm = [...c.querySelectorAll('small')];
      sm.forEach(x => x.remove());
      const L = linesOf(c, w, FZ, c.querySelector('.df') ? OR : td.classList.contains('nk') ? MUTED : INK, false);
      sm.forEach(x => L.push(...linesOf(x, w, 20, x.querySelector('.df') ? OR : MUTED, false)));
      return L;
    };
    const put = (d, L, y0) => { let yy = y0; L.forEach(([t, sz, col, bold]) => { yy += sz === FZ ? LH : 27; b += T(off(d), yy, sz, t, ` fill="${col}"${bold ? ' font-weight="bold"' : ''}`); }); return yy; };
    const LAB = 150, full = W - 2 * m;
    const dlRows = dl => [...dl.querySelectorAll(':scope > dt')].forEach(dt => {
      const dd = dt.nextElementSibling;
      if (!dd) return;
      const wide = dt.classList.contains('w'), d = wide ? 0 : LAB, w = full - d, y0 = y;
      let yl = put(0, wrapT(dt.textContent, FZ, wide ? full : LAB - 10).map(t => [t, FZ, MUTED]), y0), yv = wide ? yl : y0;
      const pl = dd.querySelectorAll('.pill');
      if (pl.length) {
        let px = 0, rowY = yv + 7;
        [...pl].forEach(q => {
          const t = q.textContent, pw = C.tw(t, 22, false) + 28;
          if (px + pw > w) { px = 0; rowY += 44; }
          const x0 = ar ? off(d) - px - pw : off(d) + px, ap = q.classList.contains('ap');
          b += `<rect x="${f(x0)}" y="${f(rowY)}" width="${f(pw)}" height="36" rx="18" fill="${ap ? '#FFFFFF' : '#EEF0F5'}" stroke="${ap ? NAVY : 'none'}" stroke-width="1.5"/>` +
            `<text x="${f(x0 + pw / 2)}" y="${f(rowY + 25)}" font-size="22" text-anchor="middle" fill="${NAVY}" direction="ltr">${esc(t)}</text>`;
          px += pw + 10;
        });
        yv = rowY + 36;
      } else {
        const bs = [...dd.querySelectorAll(':scope > div')];
        (bs.length ? bs : [dd]).forEach(bl => {
          const swc = bl.querySelector('.sw'), ind = swc ? 34 : 0;
          if (swc) b += `<rect x="${f(ar ? off(d) - 22 : off(d))}" y="${f(yv + LH - 20)}" width="22" height="22" rx="4" fill="${esc(swc.style.background)}" stroke="rgba(0,0,0,.2)"/>`;
          yv = put(d + ind, linesOf(bl, w - ind, FZ, INK), yv);
        });
      }
      y = Math.max(yl, yv) + 8;
    });
    const table = tb => {
      const cs = tb.classList.contains('st') ? [0, full * 0.44, full * 0.64] : [0, full * 0.5];
      tb.querySelectorAll('tr').forEach((tr, i) => {
        const y0 = y;
        if (i) b += `<rect x="${m}" y="${f(y + 4)}" width="${full}" height="1.5" fill="${LINE}"/>`;
        [...tr.children].forEach((td, k) => {
          const w = (cs[k + 1] || full) - cs[k] - 18;
          y = Math.max(y, put(cs[k], td.tagName === 'TH' ? wrapT(td.textContent, 20, w).map(t => [t, 20, MUTED]) : cell(td, w), y0 + 4));
        });
        y += 8;
      });
    };
    z.querySelectorAll(':scope > dl').forEach(dlRows);
    z.querySelectorAll(':scope > .ps').forEach(ps => {
      b += `<rect x="${m}" y="${f(y + 6)}" width="${full}" height="1.5" fill="${LINE}"/>`;
      y += 46;
      b += `<rect x="${f(ar ? xs - 6 : xs)}" y="${f(y - 21)}" width="6" height="25" rx="3" fill="#F1A93B"/>` + T(off(18), y, 26, ps.querySelector('h4').textContent, ` font-weight="bold" fill="${NAVY}"`);
      y += 6;
      ps.querySelectorAll(':scope > dl, :scope > table, :scope > p').forEach(e => {
        if (e.tagName === 'DL') return dlRows(e);
        if (e.tagName === 'TABLE') return table(e);
        const c = e.cloneNode(true), h = c.querySelector('b');
        if (h) { y = put(0, [[h.textContent, 20, MUTED]], y + 4); h.remove(); }
        y = put(0, linesOf(c, full, e.classList.contains('ky') ? 20 : FZ, e.classList.contains('ky') ? OR : INK), y) + 8;
      });
      y += 8;
    });
    // site address at the bottom
    y += 46;
    b += `<rect x="${m}" y="${f(y)}" width="${W - 2 * m}" height="2" fill="${LINE}"/>`;
    y += 48;
    b += `<text x="${f(xs)}" y="${f(y)}" font-size="24" font-weight="bold" fill="${NAVY}" direction="ltr"${ar ? ' text-anchor="end"' : ''}>${SITE}</text>`;
    const H = Math.ceil(y + m * 0.8);
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${F}">${head || ''}` +
      `<rect width="${W}" height="${H}" fill="#FFFFFF"/>${b}</svg>`;
    svg = StratExport.underReview(svg, W, H);
    return {svg, w: W, h: H};
  }
  const c0 = z => (z.textContent || '').trim().slice(0, 80);
  // at most one send every 30 seconds and five an hour from one browser
  function sendsLeft() {
    const now = Date.now(), L = (store.get('sends') || []).filter(t => now - t < 3600e3);
    return !(L.length >= 5 || (L.length && now - L[L.length - 1] < 30e3));
  }
  function noteSend() { const now = Date.now(); store.set('sends', (store.get('sends') || []).filter(t => now - t < 3600e3).concat(now)); }
  let backKey = null;
  tip.addEventListener('click', e => {
    if (e.target.closest('.x')) return hideTip();
    if (e.target.closest('[data-again]')) { if (again) again(); return; }
    const pb = e.target.closest('.pin');
    if (pb) {
      const tl = tlOf(tipKey);
      if (tl.length === 1) return openTL(tl[0], tipKey);
      const m = tip.querySelector('.tlm');
      if (m) { m.hidden = !m.hidden; pb.setAttribute('aria-expanded', String(!m.hidden)); }
      return;
    }
    const tb = e.target.closest('[data-tl]');
    if (tb) return openTL(tlOf(tipKey)[+tb.dataset.tl], tipKey);
    const sh = e.target.closest('.shr');
    if (sh) {
      const m = tip.querySelector('.shm');
      if (m) { m.hidden = !m.hidden; sh.setAttribute('aria-expanded', String(!m.hidden)); }
      return;
    }
    const sa = e.target.closest('[data-sh]');
    if (sa) return sa.dataset.sh === 'link' ? copyTipLink(sa) : saveCard(sa);
    if (e.target.closest('.fbk')) return addForm(true);
    if (e.target.closest('.add')) return addForm(false);
    if (e.target.closest('.back') && backKey) { const r = tip.getBoundingClientRect(); show(backKey[0], r.left - 14, r.top - 14, true, backKey[1]); }
  });
  // a part that opens makes the popup taller: move it up so that all of it stays on screen; a longer one scrolls inside
  function keepIn() {
    const r = tip.getBoundingClientRect();
    tip.style.top = Math.max(8, Math.min(r.top, innerHeight - r.height - 8)) + 'px';
    tip.style.left = Math.max(8, Math.min(r.left, innerWidth - r.width - 8)) + 'px';
  }
  tip.addEventListener('toggle', () => { if (!tip.hidden && pinned) keepIn(); }, true);
  tip.addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, c = addCtx;
    if (!c || f.dataset.busy) return;
    const v = k => (f.elements[k] ? f.elements[k].value : '').trim();
    const err = f.querySelector('.err');
    const fail = (m, el) => { err.textContent = m; err.hidden = false; if (el) el.focus(); };
    err.hidden = true;
    if (!v('note')) return fail(_('Please write your note.', 'يُرجى كتابة ملاحظتك.'), f.elements.note);
    if (!v('name')) return fail(_('Please enter your name.', 'يُرجى إدخال اسمك.'), f.elements.name);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v('email'))) return fail(_('Please enter a valid email address.', 'يُرجى إدخال بريد إلكتروني صحيح.'), f.elements.email);
    if (!sendsLeft()) return fail(_('You have sent several messages just now. Please wait a few minutes and try again.', 'أرسلت عدة رسائل للتو. يُرجى الانتظار بضع دقائق ثم المحاولة مرة أخرى.'));
    const data = {
      type: v('type') || 'Feedback', kind: c.kind, id: String(c.id), item: c.en || c.title,
      area: String(c.enSub != null ? c.enSub : c.sub || '').replace(/ · /g, ', '),
      note: v('note'), ref: v('ref'), lang: I.ar ? 'AR' : 'EN', link: pageLink(c),
      shown: c.title, shownArea: c.sub || '',
      name: v('name'), email: v('email'), website: v('website'), elapsed: Date.now() - formOpened
    };
    const btn = f.querySelector('[type="submit"]');
    f.dataset.busy = '1'; btn.disabled = true; btn.textContent = _('Sending…', 'جارٍ الإرسال…');
    try {
      // sent as plain text so the browser makes one simple request to the web app
      let r, out;
      // network: the request was refused before an answer came back (Google asking for a sign-in shows up this way);
      // response: an answer came back that was not the web app's; any other code is the web app's own
      try { r = await fetch(FORM_URL, {method: 'POST', body: JSON.stringify(data), redirect: 'follow'}); } catch (x) { throw Object.assign(new Error('network'), {why: x}); }
      try { out = await r.json(); } catch (x) { throw Object.assign(new Error('response'), {why: 'HTTP ' + r.status + ' ' + r.url}); }
      if (!out || !out.ok) throw Object.assign(new Error(out && out.error || 'failed'), {why: out && out.detail});
      noteSend();
      const z = tip.querySelector('.z');
      z.innerHTML = `<div class="addf sent"><div class="th"><div><b>${_('Thank you, ', 'شكرًا لك، ') + esc(data.name)}</b><small>${esc(c.title)}${c.sub ? ' · ' + esc(c.sub) : ''}</small></div></div>` +
        `<p>${_('We received your submission, and our team will review it.', 'استلمنا مشاركتك، وسيراجعها فريقنا.')}</p>` +
        `<p class="sid">${_('Submission ID', 'رقم المشاركة')} <b dir="ltr">${esc(out.id)}</b></p>` +
        `<p>${_('A confirmation is on its way to ', 'أرسلنا تأكيدًا إلى ')}<bdi dir="ltr">${esc(data.email)}</bdi>${_('.', '.')}</p>` +
        `<div class="fb"><button type="button" class="btn primary x2">${_('Close', 'إغلاق')}</button></div></div>`;
      z.querySelector('.x2').addEventListener('click', hideTip);
      z.querySelector('.x2').focus();
    } catch (ex) {
      delete f.dataset.busy; btn.disabled = false; btn.textContent = c && v('type') === 'Feedback' ? _('Send', 'إرسال') : _('Submit', 'إرسال');
      if (ex && ex.message === 'rate') return fail(_('You have sent several messages just now. Please wait a few minutes and try again.', 'أرسلت عدة رسائل للتو. يُرجى الانتظار بضع دقائق ثم المحاولة مرة أخرى.'));
      if (ex && ex.message === 'email') return fail(_('Please enter a valid email address.', 'يُرجى إدخال بريد إلكتروني صحيح.'), f.elements.email);
      const code = ex && ex.message || 'failed';
      console.error('Feedback could not be sent:', code, ex && ex.why || '');
      fail(_(`Sorry, your message could not be sent. Please check your connection and try again, or email ${FORM_MAIL}. (Code: ${code})`, `عذرًا، تعذر إرسال رسالتك. يُرجى التحقق من الاتصال والمحاولة مرة أخرى، أو مراسلتنا على ${FORM_MAIL}. (الرمز: ${code})`));
    }
  });
  const grid = $('#grid');
  // units, members, gaps and flooding surfaces open their popup on click only; the mouse over them draws an outline.
  // The time scale, megasequence and header popups still open on the mouse, since a click there zooms or opens a menu.
  const CLICK_ONLY = 'uhnmoe';
  let hov = null;
  function setHov(g) { if (hov === g) return; if (hov) hov.classList.remove('hov'); hov = g; if (g) g.classList.add('hov'); }
  grid.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const g = e.target.closest('[data-k]'), k = g ? g.dataset.k : '';
    const click = !!g && CLICK_ONLY.includes(k[0]);
    setHov(click && !drag ? g : null);
    if (pinned) return;
    if (!g || click) return hideTip();
    if (drag) return;
    show(k, e.clientX, e.clientY, false, g.dataset.o);
  });
  grid.addEventListener('pointerleave', () => { setHov(null); if (!pinned) hideTip(); });
  grid.addEventListener('click', e => {
    const g = e.target.closest('[data-k]');
    if (!g) return hideTip();
    const k = g.dataset.k;
    if (k[0] === 't') {
      const t = D.time_scale.find(x => String(x.id) === k.slice(1));
      if (t) { hideTip(); fitInterval(Math.max(t.top_ma, state.young), Math.min(t.base_ma, state.old), true); }
      return;
    }
    if (k[0] === 'a') {
      const t = D.tms.find(x => x.code === k.slice(1));
      if (t) { hideTip(); fitInterval(Math.max(t.top_ma, state.young), Math.min(t.base_ma, state.old), true); }
      return;
    }
    // a tap anywhere on the country heading opens its menu: Show on map and the areas to show
    if (k[0] === 'r' || k[0] === 'c') { const iso = k.slice(1); hideTip(); if (rIso === iso) closeAreas(); else openAreas(iso, $(`#heads [data-k="r${iso}"]`) || g); return; }
    if (k[0] === 's') { const [iso, ord] = k.slice(1).split('|'); openMap({iso, sub: +ord}); return; }
    if (k[0] === 'M') { const code = k.slice(1); if (mfsOn.has(code)) mfsOn.delete(code); else mfsOn.add(code); saveDisp(); hideTip(); redraw(); return; }
    if (ed.on && k[0] === 'u' && g.dataset.o) { hideTip(); ed.sel = +g.dataset.o; redraw(); return; }
    backKey = [k, g.dataset.o];
    show(k, e.clientX, e.clientY, true, g.dataset.o);
  });

  /* ---------- data table ---------- */
  const yesno = v => v ? _('yes', 'نعم') : _('no', 'لا');
  const occName = id => D.unit[id] ? uname(D.unit[id]) : '';
  const mkTabs = () => ({
    formations: {label: _('Formations', 'التكوينات'), file: 'formations.csv', group: 'units', icon: 'layers',
      cols: [[_('Country', 'الدولة'), u => cn(u.country_iso3)], [_('Name', 'الاسم'), u => uname(u)], [_('Rank', 'الرتبة'), u => I.tr('rank', u.rank)], [_('Base Ma', 'القاعدة م.س'), u => u.base_ma, 1, u => ageColour(u.base_ma - 0.001)], [_('Top Ma', 'القمة م.س'), u => u.top_ma, 1, u => ageColour(u.top_ma + 0.001)],
        [_('Lithology', 'الصخارية'), u => !u.lith_primary ? NOROCK() : lname(u.lith_primary) + (u.lith_secondary ? _(', ', '، ') + lname(u.lith_secondary) : ''), 0, u => lc(u.lith_primary)],
        [_('Setting', 'الموضع'), u => settingName(u)], [_('Sources differ in', 'تختلف المصادر في'), u => difName(u.differs.join(';'))],
        ['MFS', u => u.mfs.join(', ')], [_('Members', 'الأعضاء'), u => I.list(u.members.map(x => I.tr('member', x)))], [_('Age basis', 'أساس العمر'), ageBasis], [_('Region', 'المنطقة'), u => I.tr('region', u.region)],
        [_('Source', 'المصدر'), u => srcShort(u.source)], [_('Pages', 'الصفحات'), u => String(u.source_pages || '').split(';').join(', ')]].concat(I.ar ? [['الاسم بالإنجليزية', u => u.name]] : []),
      rows: () => D.formations, go: u => u.id},
    unit_sources: {label: _('What each source says', 'ما يذكره كل مصدر'), file: 'unit_sources.csv', group: 'units', icon: 'book-open',
      cols: [[_('Country', 'الدولة'), s => cn(D.unit[s.formation_id].country_iso3)], [_('Unit', 'الوحدة'), s => uname(D.unit[s.formation_id])], [_('Source', 'المصدر'), s => (D.bib[s.bibliography_id] || {}).short_citation || ''], [_('Pages', 'الصفحات'), s => s.pages || ''],
        [_('Name in the source', 'الاسم في المصدر'), s => s.name_in_source || ''], [_('Rank', 'الرتبة'), s => s.rank_in_source ? I.tr('rank', s.rank_in_source) : ''], [_('Age in the source', 'العمر في المصدر'), s => s.age_text || ''],
        [_('Base Ma', 'القاعدة م.س'), s => s.base_ma, 1, s => s.base_ma == null ? null : ageColour(s.base_ma - 0.001)], [_('Top Ma', 'القمة م.س'), s => s.top_ma, 1, s => s.top_ma == null ? null : ageColour(s.top_ma + 0.001)],
        [_('Setting', 'الموضع'), s => s.setting ? setName(s.setting) : ''], [_('Drawn', 'مرسوم'), s => yesno(s.drawn)], [_('Differs in', 'يختلف في'), s => difName(s.differs)]],
      rows: () => (D.unit_sources || []).filter(s => D.unit[s.formation_id]), country: (s, iso) => D.unit[s.formation_id].country_iso3 === iso, go: s => s.formation_id},
    members: {label: _('Members', 'الأعضاء'), file: 'members.csv', group: 'units', icon: 'list-tree',
      cols: [[_('Country', 'الدولة'), m => cn(D.unit[m.formation_id].country_iso3)], [_('Member', 'العضو'), m => I.tr('member', m.name)], [_('Formation', 'التكوين'), m => uname(D.unit[m.formation_id])],
        [_('Lithology', 'الصخارية'), m => !m.lith_primary ? NOROCK() : lname(m.lith_primary) + (m.lith_secondary ? _(', ', '، ') + lname(m.lith_secondary) : ''), 0, m => lc(m.lith_primary)],
        [_('Base Ma', 'القاعدة م.س'), m => m.base_ma, 1, m => m.base_ma == null ? null : ageColour(m.base_ma - 0.001)], [_('Top Ma', 'القمة م.س'), m => m.top_ma, 1, m => m.top_ma == null ? null : ageColour(m.top_ma + 0.001)],
        [_('Status', 'الحالة'), m => m.base_ma == null ? _('Age not known', 'عمر غير معروف') : m.age_status === 'draft' ? DRAFT() : _('Checked', 'مُراجَع'), 0, null, m => m.age_status === 'draft' ? 'draft' : m.base_ma == null ? 'nk' : ''],
        [_('Age in the source', 'العمر في المصدر'), m => m.age_text || ''], [_('Confidence', 'درجة الثقة'), m => confName(m.age_confidence)], [_('First- or second-hand', 'مباشر أم منقول'), m => handName(m.age_hand)],
        [_('Source', 'المصدر'), m => { const b = D.bib[m.bibliography_id || m.list_bibliography_id]; return b ? b.short_citation : ''; }], [_('Pages', 'الصفحات'), m => m.bibliography_id ? m.age_pages || '' : m.list_pages || ''],
        [_('Taken from', 'منقول عن'), m => m.age_via || ''], [_('Note', 'ملاحظة'), m => m.age_note ? I.tr('note', m.age_note) : ''],
        [_('Rock in the source', 'الصخر في المصدر'), m => m.lith_text || ''], [_('Source of the rock type', 'مصدر نوع الصخر'), m => m.lith_bibliography_id && D.bib[m.lith_bibliography_id] ? D.bib[m.lith_bibliography_id].short_citation : ''],
        [_('Pages', 'الصفحات'), m => m.lith_pages || ''], [_('Note', 'ملاحظة'), m => m.lith_note ? I.tr('note', m.lith_note) : '']].concat(I.ar ? [['الاسم بالإنجليزية', m => m.name]] : []),
      rows: () => D.members.filter(m => D.unit[m.formation_id]), country: (m, iso) => D.unit[m.formation_id].country_iso3 === iso, go: m => m.formation_id},
    mfs: {label: _('Flooding surfaces', 'أسطح الغمر'), file: 'mfs.csv', group: 'units', icon: 'waves',
      cols: [[_('Code', 'الرمز'), m => m.code], [_('Age Ma', 'العمر م.س'), m => m.age_ma, 1, m => ageColour(m.age_ma)], [_('Age', 'العمر'), m => I.tr('mfsage', m.age_text)], [_('Megasequence', 'التتابع الكبير'), m => m.tms], [_('Preservation', 'الحفظ'), m => PRES[m.preservation]],
        [_('Countries', 'الدول'), m => [...new Set(D.mfs_occurrences.filter(o => o.mfs_code === m.code && o.status !== 'absent').map(o => o.country_iso3))].join(', ')], [_('Page', 'الصفحة'), m => m.source_page]],
      rows: () => D.mfs, country: (m, iso) => D.mfs_occurrences.some(o => o.mfs_code === m.code && o.country_iso3 === iso && o.status !== 'absent')},
    hiatuses: {label: _('Gaps and unconformities', 'الفجوات وعدم التوافق'), file: 'hiatuses.csv', group: 'units', icon: 'align-vertical-space-between',
      cols: [[_('Country', 'الدولة'), h => cn(h.country_iso3)], [_('Name', 'الاسم'), h => h.kind === 'not-compiled' ? _('Not compiled', 'لم يُجمع') : I.tr('hiatus', h.name)], [_('Type', 'النوع'), h => I.tr('kind', h.kind)],
        [_('Base Ma', 'القاعدة م.س'), h => h.base_ma, 1, h => ageColour(h.base_ma - 0.001)], [_('Top Ma', 'القمة م.س'), h => h.top_ma, 1, h => ageColour(h.top_ma + 0.001)], [_('Megasequence', 'التتابع الكبير'), h => h.tms],
        [_('Status', 'الحالة'), h => gapState(h)], [_('Source', 'المصدر'), h => h.bibliography_id && D.bib[h.bibliography_id] ? D.bib[h.bibliography_id].short_citation : ''], [_('Pages', 'الصفحات'), h => h.pages || ''], [_('Note', 'ملاحظة'), h => I.tr('note', h.note)]],
      rows: () => D.hiatuses},
    megasequences: {label: _('Megasequences', 'التتابعات الكبرى'), file: 'megasequences.csv', group: 'units', icon: 'rows-3',
      cols: [[_('Code', 'الرمز'), t => t.code], [_('Setting', 'الوضع التكتوني'), t => I.tr('setting', t.plate_setting)], [_('Base Ma', 'القاعدة م.س'), t => t.base_ma, 1, t => ageColour(t.base_ma - 0.001)], [_('Top Ma', 'القمة م.س'), t => t.top_ma, 1, t => ageColour(t.top_ma + 0.001)],
        [_('Starts', 'البداية'), t => I.tr('start', t.start_age_text)], [_('Initiated by', 'بدأ بـ'), t => I.tr('event', t.initiating_event)], [_('Page', 'الصفحة'), t => t.source_page]],
      rows: () => D.tms, country: () => true},
    columns: {label: _('Column areas', 'مناطق الأعمدة'), file: 'column_locations.csv', group: 'places', icon: 'map-pin',
      cols: [[_('Order', 'الترتيب'), c => c.column_order, 1], [_('Country', 'الدولة'), c => cn(c.iso3)], [_('Area', 'المنطقة'), c => area(c.iso3)], [_('Basis', 'الأساس'), c => c.area_shown === false ? '' : I.tr('basis', c.basis)],
        [_('Approximate', 'تقريبي'), c => yesno(String(c.approximate) === 'true')], [_('Covered by source', 'يغطيه المصدر'), c => yesno(D.country[c.iso3].covered_by_source !== 'no')]],
      rows: () => D.column_locations.slice().sort((a, b) => a.column_order - b.column_order), country: (c, iso) => c.iso3 === iso},
    subcols: {label: _('Sub-columns', 'الأعمدة الفرعية'), file: 'sub_columns.csv', group: 'places', icon: 'columns-3',
      cols: [[_('Country', 'الدولة'), c => cn(c.iso3)], [_('Order', 'الترتيب'), c => c.sub_order, 1], [_('Code', 'الرمز'), c => c.code], [_('Area', 'المنطقة'), c => C.whole(D, c.iso3) ? '' : I.tr('area', c.name)], [_('Basis', 'الأساس'), c => I.tr('basis', c.basis)],
        [_('Approximate', 'تقريبي'), c => yesno(c.approximate !== false)]],
      rows: () => D.sub_columns, country: (c, iso) => c.iso3 === iso},
    occurrences: {label: _('Unit placements', 'مواضع الوحدات'), file: 'unit_occurrences.csv', group: 'drawing', icon: 'grid-2x2',
      cols: [[_('Country', 'الدولة'), o => cn(o.country_iso3)], [_('Area', 'المنطقة'), o => subName(o)], [_('Unit', 'الوحدة'), o => occName(o.formation_id)], [_('Part', 'الجزء'), o => o.piece, 1],
        [_('x left', 'x يسار'), o => o.x_tl, 1], [_('x right', 'x يمين'), o => o.x_tr, 1], [_('Top left Ma', 'القمة يسار م.س'), o => o.top_left_ma, 1], [_('Top right Ma', 'القمة يمين م.س'), o => o.top_right_ma, 1],
        [_('Base left Ma', 'القاعدة يسار م.س'), o => o.base_left_ma, 1], [_('Base right Ma', 'القاعدة يمين م.س'), o => o.base_right_ma, 1],
        [_('Approximate', 'تقريبي'), o => yesno(o.approximate !== false)], [_('Basis', 'الأساس'), o => I.tr('occ', o.basis)]],
      rows: () => D.unit_occurrences},
    contacts: {label: _('Contacts', 'التماسات'), file: 'contacts.csv', group: 'drawing', icon: 'spline',
      cols: [[_('Country', 'الدولة'), c => occCountry(c)], [_('Unit', 'الوحدة'), c => occUnit(c)], [_('Side', 'الجانب'), c => I.ar ? ({top: 'القمة', base: 'القاعدة', left: 'يسار', right: 'يمين'}[c.side] || c.side) : c.side],
        [_('Type', 'النوع'), c => I.tr('ctype', c.type)], [_('Teeth', 'الأسنان'), c => c.teeth, 1], [_('Size', 'الحجم'), c => c.amplitude, 1],
        [_('Next to', 'بجوار'), c => c.neighbour_occurrence_id && D.occById[c.neighbour_occurrence_id] ? occName(D.occById[c.neighbour_occurrence_id].formation_id) : ''], [_('Basis', 'الأساس'), c => I.tr('note', c.basis)], [_('Pages', 'الصفحات'), c => c.source_pages]],
      rows: () => D.contacts, country: (c, iso) => D.occById[c.occurrence_id] && D.occById[c.occurrence_id].country_iso3 === iso},
    links: {label: _('Lateral links', 'العلاقات الجانبية'), file: 'lateral_links.csv', group: 'drawing', icon: 'arrow-left-right',
      cols: [[_('Country', 'الدولة'), l => cn(l.country_iso3)], [_('From', 'من'), l => occName(l.from_formation_id)], [_('Relation', 'العلاقة'), l => I.ar ? I.tr('relation', l.relation) : l.relation.replace(/-/g, ' ')], [_('To', 'إلى'), l => occName(l.to_formation_id)],
        [_('Contact', 'التماس'), l => I.tr('ctype', l.contact_type)], [_('Note', 'ملاحظة'), l => I.tr('note', l.note)], [_('Pages', 'الصفحات'), l => l.source_pages]],
      rows: () => D.lateral_links},
    history: {label: _('Change history', 'سجل التعديلات'), file: 'change_history.csv', group: 'drawing', icon: 'undo-2',
      cols: [[_('When', 'متى'), r => String(r.changed_at || '').replace('T', ' ').slice(0, 16)], [_('Editor', 'المحرر'), r => r.editor], [_('Table', 'الجدول'), r => r.table_name], [_('Row', 'الصف'), r => r.row_id, 1], [_('Column', 'العمود'), r => r.column_name === '*' ? _('whole row', 'الصف كاملًا') : r.column_name],
        [_('Old', 'القديم'), r => r.old_value == null ? '' : JSON.stringify(r.old_value)], [_('New', 'الجديد'), r => r.new_value == null ? '' : JSON.stringify(r.new_value)], [_('Reason', 'السبب'), r => r.reason], [_('Kept', 'محفوظ في'), r => r.source && /Browser/.test(r.source) ? _('this browser', 'هذا المتصفح') : _('database', 'قاعدة البيانات')]],
      rows: () => (D.change_history || []).concat(edits), country: () => true, off: !EDIT_TOOL},
    lithologies: {label: _('Lithology key', 'مفتاح الصخارية'), file: 'lithologies.csv', group: 'drawing', icon: 'palette',
      cols: [[_('Code', 'الرمز'), l => l.code], [_('Name', 'الاسم'), l => lname(l.code), 0, l => l.flat_colour || l.colour], [_('Flat colour', 'اللون المسطح'), l => l.flat_colour], [_('Pattern colour', 'لون النقش'), l => l.colour], [_('Pattern', 'النقش'), l => I.tr('pattern', l.pattern_description)]],
      rows: () => D.lithologies, country: () => true}
  });
  // the colour of the age on the time scale: its stage, or its epoch or period where no stage is named
  const ageColour = a => { if (a == null || !isFinite(a)) return null;
    for (const r of ['stage', 'epoch', 'period', 'era']) { const t = D.time_scale.find(x => x.rank === r && x.top_ma <= a && a < x.base_ma); if (t && t.colour) return t.colour; }
    return null; };
  const TAB_GROUPS = () => [['units', _('Units', 'الوحدات')], ['places', _('Places', 'الأماكن')], ['drawing', _('Drawing', 'الرسم')]];
  // small icons in the column headings: country, age and source
  const HEAD_ICON = {};
  [['globe', ['Country', 'الدولة', 'Countries', 'الدول']],
   ['hourglass', ['Base Ma', 'القاعدة م.س', 'Top Ma', 'القمة م.س', 'Age Ma', 'العمر م.س', 'Age', 'العمر', 'Starts', 'البداية', 'Top left Ma', 'القمة يسار م.س', 'Top right Ma', 'القمة يمين م.س', 'Base left Ma', 'القاعدة يسار م.س', 'Base right Ma', 'القاعدة يمين م.س']],
   ['book-open', ['Source', 'المصدر', 'Pages', 'الصفحات', 'Page', 'الصفحة']]].forEach(([ic, L]) => L.forEach(l => { HEAD_ICON[l] = ic; }));
  // tabs switched off with their tool (the change history goes with the contact editor)
  const liveTabs = () => Object.fromEntries(Object.entries(mkTabs()).filter(([, t]) => !t.off));
  let TABS = liveTabs();
  const srcShort = code => {
    const s = D.sources.find(x => x.code === code);
    const b = s && D.bibliography.find(x => code === D.meta.source ? x.list === 'source' : x.reference === s.citation);
    return b ? b.short_citation : code || '';
  };
  const subName = o => { const sb = (D.subs[o.country_iso3] || []).find(x => x.sub_order === o.sub_order); return sb && !C.whole(D, o.country_iso3) ? I.tr('area', sb.name) : ''; };
  const occCountry = c => { const o = D.occById[c.occurrence_id]; return o ? cn(o.country_iso3) : ''; };
  const occUnit = c => { const o = D.occById[c.occurrence_id]; return o && D.unit[o.formation_id] ? uname(D.unit[o.formation_id]) + (subName(o) && (D.subs[o.country_iso3] || []).length > 1 ? ' (' + subName(o) + ')' : '') : ''; };
  const ds = Object.assign({tab: 'formations', q: '', iso: '', sort: null, dir: 1}, store.get('data') || {});
  if (!TABS[ds.tab]) ds.tab = 'formations';
  // tab names and the country list, again after a change of language
  function dataLabels() {
    $('#tabs').innerHTML = TAB_GROUPS().map(([g, gl]) => {
      const ks = Object.keys(TABS).filter(k => TABS[k].group === g);
      return ks.length ? `<div class="tg" role="group" aria-label="${esc(gl)}"><span class="tgl">${esc(gl)}</span><div class="tgb">` +
        ks.map(k => `<button role="tab" type="button" data-t="${k}">${icon(TABS[k].icon, 16)}<span>${esc(TABS[k].label)}</span><b>${TABS[k].rows().length.toLocaleString('en')}</b></button>`).join('') + '</div></div>' : '';
    }).join('');
    $('#dcountry').innerHTML = `<option value="">${_('All countries', 'كل الدول')}</option>` + D.countries.map(c => `<option value="${c.iso3}">${esc(cn(c.iso3))}</option>`).join('');
  }
  // the Data page needs every table: it fills in when they have been read
  let dataUp = false;
  function openData() {
    if (D.full) { if (!dataUp) { dataUp = true; setupData(); } $('#v-data').classList.remove('waits'); renderTable(); return; }
    $('#v-data').classList.add('waits');
    $('#dcount').innerHTML = WAIT();
    needMore().then(() => { if (!$('#v-data').hidden) openData(); }, e => { $('#dcount').innerHTML = failed(e); });
  }
  $('#dcount').addEventListener('click', e => { if (e.target.closest('[data-again]')) openData(); });
  function setupData() {
    dataLabels();
    $('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { ds.tab = b.dataset.t; ds.sort = null; renderTable(); } });
    $('#q').addEventListener('input', e => { ds.q = e.target.value; renderTable(); });
    $('#dcountry').addEventListener('change', e => { ds.iso = e.target.value; renderTable(); });
    $('#dtable').addEventListener('click', e => {
      const tr = e.target.closest('tr[data-u]');
      if (tr && !e.target.closest('a')) { openItem = {u: +tr.dataset.u}; location.hash = '#columns'; return; }
      const th = e.target.closest('th');
      if (!th) return;
      const i = +th.dataset.i;
      ds.dir = ds.sort === i ? -ds.dir : 1; ds.sort = i;
      renderTable();
    });
  }
  function currentRows() {
    const t = TABS[ds.tab];
    const q = ds.q.trim().toLowerCase(), q0 = noApos(q);
    let rows = t.rows().filter(r => !ds.iso || (t.country ? t.country(r, ds.iso) : r.country_iso3 === ds.iso));
    if (q) rows = rows.filter(r => t.cols.some(c => { const v = String(c[1](r) == null ? '' : c[1](r)).toLowerCase(); return v.includes(q) || (q0 && noApos(v).includes(q0)); }));
    if (ds.sort != null && t.cols[ds.sort]) {
      const f = t.cols[ds.sort][1], num = t.cols[ds.sort][2];
      rows = rows.slice().sort((a, b) => num ? (f(a) - f(b)) * ds.dir : String(f(a)).localeCompare(String(f(b)), I.ar ? 'ar' : undefined) * ds.dir);
    }
    return rows;
  }
  function renderTable() {
    store.set('data', {tab: ds.tab, iso: ds.iso});
    const t = TABS[ds.tab];
    $$('#tabs [data-t]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.t === ds.tab)));
    $('#q').value = ds.q; $('#dcountry').value = ds.iso;
    const rows = currentRows();
    $('#dcount').textContent = _(rows.length + ' of ' + t.rows().length + ' rows', rows.length + ' من ' + t.rows().length + ' صفًا');
    const go = t.go;
    $('#dtable').innerHTML = '<thead><tr>' + t.cols.map((c, i) => `<th data-i="${i}" scope="col">${HEAD_ICON[c[0]] ? `<span class="hi">${icon(HEAD_ICON[c[0]], 13)}</span>` : ''}${esc(c[0])}${ds.sort === i ? (ds.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('') + '</tr></thead><tbody>' +
      rows.map(r => (go ? `<tr class="go" data-u="${go(r)}" title="${esc(_('Open on the columns', 'افتحه في الأعمدة'))}">` : '<tr>') + t.cols.map(c => {
        const v = c[1](r);
        const sc = c[3] && c[3](r), sw = sc ? `<span class="sw" style="background:${esc(sc)}"></span>` : '';
        // right to left, a cell without Arabic (pages, codes, English names) keeps its own left-to-right order
        const ltr = I.ar && v != null && v !== '' && !I.has(v) ? ' dir="ltr"' : '';
        const txt = esc(c[2] ? fmt(v) : v);
        return `<td${c[2] ? ' class="n"' : ''}${ltr}>${sw}${c[4] && c[4](r) ? `<span class="${c[4](r)}">${txt}</span>` : txt}</td>`;
      }).join('') + '</tr>').join('') + '</tbody>';
  }

  /* ---------- bibliography ---------- */
  let bibLang = null;
  function openBib() {
    if (D.full) { if (bibLang !== I.lang) { bibLang = I.lang; renderBib(); } return; }
    $('#bibnote').innerHTML = WAIT();
    needMore().then(() => { if (!$('#v-sources').hidden) openBib(); }, e => { $('#bibnote').innerHTML = failed(e); });
  }
  $('#bibnote').addEventListener('click', e => { if (e.target.closest('[data-again]')) openBib(); });
  function renderBib() {
    const B = D.bibliography.slice().sort((a, b) => a.reference.localeCompare(b.reference, 'en', {sensitivity: 'base'}));
    // a paper that the book lists twice: each of its two rows names the other
    const twin = b => B.find(x => x !== b && (x.id === b.same_work_as || x.same_work_as === b.id));
    const same = b => { const t = twin(b); return t ? ` <a href="#ref${t.id}" data-twin="ref${t.id}">${esc(_('Same work as', 'العمل نفسه:') + ' ' + t.short_citation)}</a>` : ''; };
    const li = b => `<li id="ref${b.id}">${esc(b.reference)}${b.doi ? ` <a href="${esc(doiUrl(b.doi))}" target="_blank" rel="noopener">doi:${esc(b.doi)}</a>` : ''}${same(b)}</li>`;
    $('#bib-cited').innerHTML = B.filter(b => b.list === 'cited' || b.list === 'source').map(li).join('');
    $('#bib-added').innerHTML = B.filter(b => b.list === 'added').map(li).join('');
    $('#bib-other').innerHTML = B.filter(b => b.list === 'other relevant').map(li).join('');
    const nAdd = B.filter(b => b.list === 'added').length;
    $('#bibnote').textContent = I.ar ? `${B.length.toLocaleString("en")} عملًا: ${(B.length - nAdd).toLocaleString("en")} كما وردت في Sharland et al. (2001)، و${nAdd} أضيفت لوحدات لا ترد فيه وللمقارنة بين المصادر ولأعمار الأعضاء المبدئية. تربط ${D.formation_citations.length.toLocaleString("en")} صلة ${new Set(D.formation_citations.map(c => c.formation_id)).size} وحدة بالأعمال المذكورة لها. ${B.filter(b => b.doi).length} عملًا مرتبطة بمعرّف DOI الخاص بها.` :
      `${B.length.toLocaleString("en")} works: ${(B.length - nAdd).toLocaleString("en")} as listed in Sharland et al. (2001) and ${nAdd} added for units it does not give, to compare sources and for the draft member ages. ${D.formation_citations.length.toLocaleString("en")} links tie ${new Set(D.formation_citations.map(c => c.formation_id)).size} units to the works cited for them. ${B.filter(b => b.doi).length} works are linked to their DOI.`;
  }
  $('#bibliography').addEventListener('click', e => { const a = e.target.closest('[data-twin]'); if (!a) return; e.preventDefault(); const el = $('#' + a.dataset.twin); el.closest('details').open = true; el.scrollIntoView({block: 'center'}); });
  // the Bibliography link opens the folded section, then moves to it
  $$('.tobib').forEach(a => a.addEventListener('click', e => { e.preventDefault(); const b = $('#bibliography'); b.open = true; requestAnimationFrame(() => b.scrollIntoView({behavior: 'smooth'})); }));

  /* ---------- language ---------- */
  // the Arabic font must be in place before text is measured for the chart
  const fontsReady = () => !I.ar || !document.fonts ? Promise.resolve() :
    Promise.all(['400', '700'].map(w => document.fonts.load(`${w} 12px "IBM Plex Sans Arabic"`, 'عربي'))).catch(() => {}).then(() => {});
  $$('[data-lang-set]').forEach(b => b.addEventListener('click', () => { 
    const l = b.dataset.langSet;
    if (l === I.lang) return;
    if (l !== 'ar') return I.set(l);
    // the Arabic names come first, so that the page never shows half of each language
    StratLoad.ar().then(() => I.set(l), () => {
      const h = $('#mhint');
      h.textContent = 'Arabic could not be loaded. Check your connection and try again.';
      h.hidden = false;
      clearTimeout(mhT); mhT = setTimeout(() => { h.hidden = true; }, 6000);
    });
  }));
  I.on(() => {
    if (!D) return;
    hideTip(); closeAreas();
    TABS = liveTabs();
    if (dataUp) dataLabels();
    if (!$('#v-sources').hidden) openBib();
    fontsReady().then(() => {
      G = null;   // new text widths and, right to left, a mirrored layout
      if (!$('#v-columns').hidden) { draw(true); if (!I.ar) vp.scrollLeft = 0; } else syncHash();
      if (!$('#v-data').hidden) openData();
      if (panel) { $('#ptitle').textContent = TITLES[panel]; refreshPanel(); }
      if (mapAt) { if (mapCtl) { mapCtl.off(); mapCtl = null; } drawMap(); }
      syncTools();
    });
  });

  /* ---------- start ---------- */
  function start() {
    Promise.all([StratSource.load(), I.ready()]).then(([d]) => {
      D = d;
      $('#cite').textContent = $('#cite-ar').textContent = d.meta && d.meta.cite || '';
      state.isos = known(Array.isArray(state.isos) ? state.isos : FIRST);
      if (state.old == null || state.old <= state.young) { state.young = 0; state.old = d.oldest; state.k = null; state.at = 0; }
      readQuery();
      // edits kept in this browser from the editor apply only while the editor is on; they stay stored for when it comes back
      if (EDIT_TOOL) { BASE = {o: clone(d.unit_occurrences), c: clone(d.contacts)}; if (edits.length) rebuild(); }
      return fontsReady().then(() => {
        route(); openPending();
        // then the works, pages and notes behind the popups; if they fail here, the first popup asks again
        setTimeout(() => needMore().catch(() => {}), 60);
      });
    }).catch(e => {
      const box = $('#loading');
      console.error(e);
      box.hidden = false;
      box.className = 'empty';
      box.innerHTML = failed(e);
    });
  }
  $('#loading').addEventListener('click', e => { if (e.target.closest('[data-again]')) { $('#loading').textContent = _('Loading…', 'جارٍ التحميل…'); start(); } });
  start();
}
