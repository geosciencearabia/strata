/* Data source for the Geoscience Arabia stratigraphy prototype.
   Today the data come from two bundled files: data/strat.js (window.STRAT_DATA), what the chart needs, and
   data/strat-more.js (window.STRAT_MORE), the other tables and columns, read once the chart is drawn.
   load() gives the chart's data; more(d) adds the rest to the same object and sets d.full.
   Later set window.STRAT_CONFIG = {source: 'api', baseUrl: 'https://.../api'} before this
   script, and the same tables are read from a PostgreSQL-backed API that returns one JSON
   array per table at  GET {baseUrl}/{table}  (sources, countries, time_scale, lithologies,
   megasequences, mfs, formations, members, mfs_occurrences, hiatuses, column_locations, sub_columns,
   unit_occurrences, contacts, lateral_links, change_history, bibliography, formation_citations,
   type_localities, unit_sources).
   Country and column-area outlines for the map come from data/geo.js (window.STRAT_GEO). */
(function () {
  const TABLES = ['sources', 'countries', 'time_scale', 'lithologies', 'megasequences', 'mfs',
    'formations', 'members', 'mfs_occurrences', 'hiatuses', 'column_locations',
    'sub_columns', 'unit_occurrences', 'contacts', 'lateral_links', 'change_history', 'bibliography', 'formation_citations', 'type_localities', 'unit_sources'];

  const local = {
    name: 'bundled data file',
    load: () => StratLoad.chart().then(() => {
      const f = window.STRAT_DATA, raw = {meta: f.meta, id: f.id};
      Object.entries(f.tables).forEach(([t, cols]) => { raw[t] = rows(cols); });
      return raw;
    }),
    // the columns left out of a chart table join its rows, which are in the same order; the other tables come whole.
    // A file of another version (the site was updated while the page was open) is refused.
    more: raw => StratLoad.more().then(() => {
      const f = window.STRAT_MORE;
      if (f.id !== raw.id) throw Object.assign(new Error('the site has been updated'), {code: 'changed'});
      Object.entries(f.tables).forEach(([t, cols]) => { if (raw[t]) rows(cols, raw[t]); else raw[t] = rows(cols); });
      return raw;
    })
  };
  // one list per column, back to one object per row
  function rows(cols, into) {
    const keys = Object.keys(cols), n = keys.length ? cols[keys[0]].length : 0, out = into || Array.from({length: n}, () => ({}));
    keys.forEach(k => { const c = cols[k]; for (let i = 0; i < c.length; i++) out[i][k] = c[i]; });
    return out;
  }

  const api = (baseUrl) => ({
    name: 'API at ' + baseUrl,
    load: async () => {
      const out = {};
      await Promise.all(TABLES.map(async t => {
        const r = await fetch(baseUrl.replace(/\/$/, '') + '/' + t);
        if (!r.ok) throw new Error(t + ': HTTP ' + r.status);
        out[t] = await r.json();
      }));
      return out;
    },
    more: raw => Promise.resolve(raw)
  });

  /* Turn raw tables into indexed, linked objects the pages use: first what the chart needs. */
  function index(raw) {
    const d = Object.assign({}, raw, {raw, full: false, bib: {}, srcOf: {}, tlOf: {}});
    d.countries = raw.countries.slice().sort((a, b) => a.display_order - b.display_order);
    d.country = Object.fromEntries(d.countries.map(c => [c.iso3, c]));
    d.colLoc = Object.fromEntries((raw.column_locations || []).map(c => [c.iso3, c]));
    d.lith = Object.fromEntries(raw.lithologies.map(l => [l.code, l]));
    d.mfsByCode = Object.fromEntries(raw.mfs.map(m => [m.code, m]));
    d.mfs = raw.mfs.slice().sort((a, b) => a.age_ma - b.age_ma);
    d.tms = raw.megasequences.slice().sort((a, b) => a.base_ma - b.base_ma);
    d.unit = {};
    d.formations = raw.formations.map(f => {
      const u = Object.assign({members: [], mfs: []}, f);
      d.unit[u.id] = u;
      return u;
    });
    raw.members.forEach(m => d.unit[m.formation_id] && d.unit[m.formation_id].members.push(m.name));
    // members as rows, with their draft ages where one was found
    d.memById = Object.fromEntries(raw.members.map(m => [m.id, m]));
    d.memOf = {};
    raw.members.forEach(m => (d.memOf[m.formation_id] = d.memOf[m.formation_id] || []).push(m));
    raw.mfs_occurrences.forEach(o => {
      if (o.formation_id && d.unit[o.formation_id] && o.status !== 'absent')
        d.unit[o.formation_id].mfs.push(o.mfs_code + (o.status === 'uncertain' ? '?' : ''));
    });
    d.eras = raw.time_scale.filter(t => t.rank === 'era');
    d.periods = raw.time_scale.filter(t => t.rank === 'period');
    d.epochs = raw.time_scale.filter(t => t.rank === 'epoch');
    d.stages = raw.time_scale.filter(t => t.rank === 'stage');
    d.oldest = Math.max(...d.formations.map(f => f.base_ma));
    // sub-columns, occurrences (pieces of units in sub-columns) and their decorated edges
    d.subs = {};
    (raw.sub_columns || []).slice().sort((a, b) => a.sub_order - b.sub_order).forEach(s => (d.subs[s.iso3] = d.subs[s.iso3] || []).push(s));
    d.countries.forEach(c => { if (!d.subs[c.iso3]) d.subs[c.iso3] = [{iso3: c.iso3, sub_order: 1, code: c.iso3, name: c.name}]; });
    reindexOcc(d);
    return d;
  }

  /* Then the works, pages and notes, added to the same objects. */
  function complete(d, raw) {
    Object.keys(raw).forEach(t => { if (!(t in d)) d[t] = raw[t]; });
    raw.formations.forEach(f => Object.assign(d.unit[f.id], f));
    // type localities with a known place on the map, by unit (formation|id or member|id)
    (raw.type_localities || []).filter(t => t.lat != null && t.lon != null).forEach(t => (d.tlOf[t.unit_kind + '|' + t.unit_id] = d.tlOf[t.unit_kind + '|' + t.unit_id] || []).push(t));
    // works cited for each unit, oldest first
    d.bib = Object.fromEntries((raw.bibliography || []).map(b => [b.id, b]));
    d.bibliography = (raw.bibliography || []).slice();
    (raw.formation_citations || []).forEach(c => { const u = d.unit[c.formation_id], b = d.bib[c.bibliography_id]; if (u && b) (u.refs = u.refs || []).push(b); });
    // what each work says of a unit, the drawn one first; differs lists what any of them gives differently from the chart
    (raw.unit_sources || []).forEach(s => (d.srcOf[s.formation_id] = d.srcOf[s.formation_id] || []).push(s));
    d.formations.forEach(u => { const seen = new Set((d.srcOf[u.id] || []).flatMap(s => (s.differs || '').split(';').filter(Boolean))); u.differs = ['age', 'name', 'rank'].filter(k => seen.has(k)); });
    const yr = b => parseInt(b.pub_year, 10) || 9999;
    d.formations.forEach(u => { u.refs = (u.refs || []).sort((a, b) => yr(a) - yr(b) || a.short_citation.localeCompare(b.short_citation)); });
    d.full = true;
    return d;
  }

  /* (Re)build the occurrence and contact lookups; called again after edits are applied. */
  function reindexOcc(d) {
    d.occ = {}; d.occById = {}; d.contactOf = {}; d.piecesOf = {};
    (d.unit_occurrences || []).filter(o => o.is_preferred !== false).forEach(o => {
      (d.occ[o.country_iso3] = d.occ[o.country_iso3] || []).push(o);
      d.occById[o.id] = o;
      (d.piecesOf[o.formation_id] = d.piecesOf[o.formation_id] || []).push(o);
    });
    Object.values(d.occ).forEach(L => L.sort((a, b) => (a.draw_order - b.draw_order) || (b.base_left_ma - a.base_left_ma)));
    (d.contacts || []).forEach(c => { (d.contactOf[c.occurrence_id] = d.contactOf[c.occurrence_id] || {})[c.side] = c; });
    d.stackOf = {};
  }

  /* What truly lies above and below a unit in one area. The area is cut into vertical strips at every side of a unit; in
     each strip the units are put in order, youngest first, as the chart shows them:
     - where two ages overlap a little, the younger unit lies on the older one, so they stay neighbours;
     - a unit drawn as a lens cuts through the longer unit around it, which then lies above and below it;
     - a unit covered whole by such a lens lies under it.
     The same order is read from both sides, so when A gives B above it, B gives A below it. */
  const NEAR = 0.3;     // Myr: two edges closer than this meet
  const LITTLE = 0.2;   // units that share less than this part of the shorter one lie on each other; more, and they are of the same age
  function stacks(d, iso, sub) {
    const key = iso + sub;
    if (d.stackOf[key]) return d.stackOf[key];
    const L = (d.occ[iso] || []).filter(o => o.sub_order === sub), r6 = x => Math.round(x * 1e6) / 1e6;
    const xs = [...new Set(L.flatMap(o => [r6(o.x_tl), r6(o.x_tr)]))].sort((a, b) => a - b);
    const strips = [];
    for (let i = 1; i < xs.length; i++) {
      if (xs[i] - xs[i - 1] < 1e-3) continue;
      const x = (xs[i] + xs[i - 1]) / 2, at = (o, a, b) => a + (b - a) * (x - o.x_tl) / (o.x_tr - o.x_tl);
      strips.push({all: L.filter(o => o.x_tl < x && o.x_tr > x).map(o => ({o, f: o.formation_id, t: at(o, o.top_left_ma, o.top_right_ma), b: at(o, o.base_left_ma, o.base_right_ma)})), list: []});
    }
    // the older first, each younger one over it, the lenses last
    const lay = (s, z0, thin) => {
      const out = [], z = Object.assign({}, z0);
      s.list.forEach(g => {
        if (g.b <= z.t || g.t >= z.b) { out.push(g); return; }
        if (g.t < z.t) out.push(Object.assign({}, g, {b: z.t}));
        if (g.b > z.b && g.b - z.b > thin * (g.b - g.t)) out.push(Object.assign({}, g, {t: z.b})); else z.b = Math.max(z.b, g.b);
      });
      out.push(z);
      s.list = out;
    };
    strips.forEach(s => s.all.slice().sort((p, q) => (p.o.draw_order - q.o.draw_order) || ((q.t + q.b) - (p.t + p.b))).forEach(z => lay(s, z, 0)));
    const seen = new Set(strips.flatMap(s => s.list.map(g => g.f)));
    strips.forEach(s => s.all.filter(z => !seen.has(z.f)).forEach(z => lay(s, z, LITTLE)));
    // the parts of one unit that follow each other are one; first and last keep the drawn piece at its top and base
    return d.stackOf[key] = strips.map(s => {
      const m = [];
      s.list.filter(g => g.b - g.t > 1e-6).sort((p, q) => p.t - q.t).forEach(g => {
        const p = m[m.length - 1];
        if (p && p.f === g.f && g.t - p.b < 1e-6) { p.b = g.b; p.last = g.o; } else m.push({f: g.f, first: g.o, last: g.o, t: g.t, b: g.b});
      });
      return m;
    });
  }
  /* How two units that follow each other meet: the contact drawn between them; else interfingering or gradational where that
     is drawn at their sides. Nothing is said of the others: that two units meet in age does not show how they meet.
     a is the younger piece, b the older one. */
  function meeting(d, a, b, gap) {
    const F = [a.formation_id, b.formation_id], u = d.unit[F[0]], v = d.unit[F[1]];
    const over = Math.min(u.base_ma, v.base_ma) - Math.max(u.top_ma, v.top_ma);
    const same = over > NEAR && over >= LITTLE * Math.min(u.base_ma - u.top_ma, v.base_ma - v.top_ma);
    const own = [(d.contactOf[a.id] || {}).base, (d.contactOf[b.id] || {}).top].find(c => {
      const n = c && c.neighbour_occurrence_id != null ? d.occById[c.neighbour_occurrence_id] : null;
      return c && (n ? F.includes(n.formation_id) : !same);
    });
    if (own && (!gap || own.type === 'unconformity')) return own.type;
    if (gap) return null;
    for (const [f, g] of [F, F.slice().reverse()]) for (const p of d.piecesOf[f] || []) {
      if (p.country_iso3 !== a.country_iso3 || p.sub_order !== a.sub_order) continue;
      for (const sd of ['left', 'right']) {
        const c = (d.contactOf[p.id] || {})[sd], n = c && c.neighbour_occurrence_id != null ? d.occById[c.neighbour_occurrence_id] : null;
        if (n && n.formation_id === g && n.sub_order === p.sub_order && (c.type === 'zigzag' || c.type === 'curved')) return c.type;
      }
    }
    return null;
  }
  /* The upper (side 'top') or lower ('base') neighbours of a unit in the area of its piece o, from the left of the area to
     the right: [{q, rel, gap, h}] with the neighbour's piece, how they meet, the gap between them in Myr (0 where they
     meet) and the interval of the gaps table that is this same gap; [{h}] where the younger record is not compiled yet. */
  function neighbours(d, o, side) {
    const up = side === 'top', out = [], C = d.hiatuses.filter(h => h.country_iso3 === o.country_iso3);
    stacks(d, o.country_iso3, o.sub_order).forEach(m => {
      const at = m.map((g, i) => g.f === o.formation_id ? i : -1).filter(i => i >= 0);
      if (!at.length) return;
      const i = up ? at[0] : at[at.length - 1], me = m[i], n = m[up ? i - 1 : i + 1];
      if (!n) {
        const h = up && C.find(z => z.kind === 'not-compiled' && Math.abs(z.base_ma - me.t) <= NEAR);
        if (h && !out.some(e => e.h === h && !e.q)) out.push({h});
        return;
      }
      const y = up ? n : me, z = up ? me : n;
      let gap = z.t - y.b > NEAR ? z.t - y.b : 0, h = null;
      if (gap) h = C.find(k => Math.abs(k.top_ma - y.b) <= NEAR && Math.abs(k.base_ma - z.t) <= NEAR) || null;
      // no break between them in the work read; conformable only where that work says so
      const told = h && h.status === 'no break' && /\bconformabl/.test(h.note || '') ? 'conformable' : null;
      if (h && h.status === 'no break') { gap = 0; h = null; }
      let rel = meeting(d, y.last, z.first, gap) || told;
      // a named unconformity that falls inside the gap
      if (gap && !rel && C.some(k => k.kind === 'unconformity' && k.top_ma >= y.b - NEAR && k.base_ma <= z.t + NEAR)) rel = 'unconformity';
      if (!out.some(e => e.q && e.q.formation_id === n.f && e.rel === rel && Math.abs(e.gap - gap) < 0.05)) out.push({q: up ? n.last : n.first, rel, gap, h});
    });
    // no word on the part of an edge with nothing beyond it when a unit lies on the rest
    return out.some(e => e.q) ? out.filter(e => e.q) : out;
  }

  const cfg = window.STRAT_CONFIG || {source: 'local'};
  const src = cfg.source === 'api' ? api(cfg.baseUrl) : local;
  window.StratSource = {name: src.name, load: () => src.load().then(index), more: d => d.full ? Promise.resolve(d) : src.more(d.raw).then(raw => complete(d, raw)), reindexOcc, neighbours};
})();
