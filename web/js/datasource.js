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
  }

  const cfg = window.STRAT_CONFIG || {source: 'local'};
  const src = cfg.source === 'api' ? api(cfg.baseUrl) : local;
  window.StratSource = {name: src.name, load: () => src.load().then(index), more: d => d.full ? Promise.resolve(d) : src.more(d.raw).then(raw => complete(d, raw)), reindexOcc};
})();
