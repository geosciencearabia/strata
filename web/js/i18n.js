/* Language: English (default) or Arabic. The choice is kept in this browser (ga-strat-lang) and in share links
   (lang=ar after #columns?). Data names and terms in Arabic come from data/ar.js (built by scripts/build_ar.py);
   page text is given in pairs where it is used: _(english, arabic). */
(function () {
  const KEY = 'ga-strat-lang';
  // a view link (#columns?...) carries its language: lang=ar, or English when it has none
  const fromHash = () => { const m = location.hash.match(/[?&]lang=(ar|en)(?:&|$)/); return m ? m[1] : /^#columns\?./.test(location.hash) ? 'en' : null; };
  let stored = null;
  try { stored = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* not available */ }
  let lang = fromHash() || (stored === 'ar' ? 'ar' : 'en');
  const AR_RE = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
  const subs = [];
  const FONT_EN = 'Arial, Helvetica, sans-serif';
  const FONT_AR = "'IBM Plex Sans Arabic', Arial, Helvetica, sans-serif";

  // put the English and Arabic text of the static page in place: data-ar (text), data-ar-tip, data-ar-label (aria-label),
  // data-ar-ph (placeholder), data-ar-title; the English is kept in data-en-* the first time
  function applyStatic() {
    const ar = lang === 'ar';
    document.documentElement.lang = ar ? 'ar' : 'en';
    document.documentElement.dir = ar ? 'rtl' : 'ltr';
    const map = [['ar', null], ['arTip', 'data-tip'], ['arLabel', 'aria-label'], ['arPh', 'placeholder'], ['arTitle', 'title']];
    map.forEach(([k, attr]) => {
      const sel = '[data-' + k.replace(/[A-Z]/g, c => '-' + c.toLowerCase()) + ']';
      document.querySelectorAll(sel).forEach(e => {
        const ek = 'en' + k.slice(2);
        if (e.dataset[ek] == null) e.dataset[ek] = attr ? (e.getAttribute(attr) || '') : e.textContent;
        const v = ar ? e.dataset[k] : e.dataset[ek];
        if (attr) e.setAttribute(attr, v); else e.textContent = v;
      });
    });
    const t = document.querySelector('title');
    if (t) { if (!t.dataset.en) t.dataset.en = t.textContent; t.textContent = ar ? t.dataset.ar : t.dataset.en; }
    document.querySelectorAll('[data-lang-set]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.langSet === lang)));
  }

  const I = {
    get lang() { return lang; },
    get ar() { return lang === 'ar'; },
    get font() { return lang === 'ar' ? FONT_AR : FONT_EN; },
    FONT_EN, FONT_AR,
    // pick the text for the language in use
    _: (en, ar) => (lang === 'ar' && ar != null ? ar : en),
    // a name or term from the data in the language in use (English when no Arabic is given)
    tr(group, en) {
      if (lang !== 'ar' || en == null || en === '') return en;
      const g = (window.STRAT_AR || {})[group];
      return g && g[en] != null ? g[en] : en;
    },
    has: s => AR_RE.test(String(s || '')),
    // SVG text keeps a left-to-right base so that its anchors behave the same in both languages;
    // a string holding Arabic is set as one right-to-left run
    svg: s => (lang === 'ar' && AR_RE.test(String(s)) ? '\u202B' + s + '\u202C' : s),
    // Arabic search: no vowel marks, one form of alef, ya and ta marbuta
    fold: s => String(s || '').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه'),
    list: a => a.join(lang === 'ar' ? '، ' : ', '),
    set(l) {
      if (l !== 'ar' && l !== 'en') return;
      lang = l;
      try { localStorage.setItem(KEY, JSON.stringify(l)); } catch (e) { /* not available */ }
      applyStatic();
      subs.forEach(f => f(l));
    },
    on: f => subs.push(f),
    applyStatic
  };
  // the Arabic names are read only when Arabic is in use
  I.ready = () => (lang === 'ar' ? StratLoad.ar() : Promise.resolve());
  if (lang === 'ar') I.ready().catch(() => {});
  window.StratI18n = I;
  applyStatic();
})();
