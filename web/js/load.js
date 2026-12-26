/* Files that the first chart does not need are read later, each once: the works and notes behind the popups and the
   Data and Sources pages (data/strat-more.js), the Arabic names, the map, the PDF tool and the review report. A file that fails can be
   asked for again. window.STRAT_FILES (written by scripts/stamp_version.py) holds the version of each file, so a
   changed file is never taken from an older visit. In a one-file copy everything is already in the page. */
(function () {
  const jobs = {};
  function file(path, ready) {
    if (ready()) return Promise.resolve();
    if (!jobs[path]) {
      jobs[path] = new Promise((res, rej) => {
        const s = document.createElement('script'), v = (window.STRAT_FILES || {})[path];
        const fail = () => { delete jobs[path]; s.remove(); rej(new Error(path + ' did not load')); };
        s.src = path + (v ? '?v=' + v : '');
        s.dataset.later = '1';
        s.onload = () => (ready() ? res() : fail());
        s.onerror = fail;
        document.head.appendChild(s);
      });
    }
    return jobs[path];
  }
  window.StratLoad = {
    chart: () => file('data/strat.js', () => !!window.STRAT_DATA),
    more: () => file('data/strat-more.js', () => !!window.STRAT_MORE),
    ar: () => file('data/ar.js', () => !!window.STRAT_AR),
    map: () => Promise.all([file('data/geo.js', () => !!window.STRAT_GEO), file('js/map.js', () => !!window.StratMap)]),
    // the second needs the first
    pdf: () => file('vendor/jspdf.umd.min.js', () => !!window.jspdf).then(() => file('vendor/svg2pdf.umd.min.js', () => !!window.svg2pdf)),
    report: () => file('js/report.js', () => !!window.StratReport),
    arFont: () => file('vendor/fonts/plex-arabic-ttf.js', () => !!window.PLEX_AR_TTF).then(() => window.PLEX_AR_TTF)
  };
  // a script of the page itself that does not arrive: say so in place of the chart
  window.addEventListener('error', e => {
    const t = e.target, box = document.getElementById('loading');
    if (!t || t.tagName !== 'SCRIPT' || t.dataset.later || /data\//.test(t.src) || !box) return;
    const ar = /[?&]lang=ar/.test(location.hash) || document.documentElement.lang === 'ar';
    box.hidden = false;
    box.className = 'empty';
    box.innerHTML = (ar ? 'تعذر التحميل. تحقق من الاتصال وحاول مرة أخرى.' : 'This could not be loaded. Check your connection and try again.') +
      ' <button type="button" class="btn" data-reload>' + (ar ? 'حاول مرة أخرى' : 'Try again') + '</button>';
  }, true);
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-reload]')) location.reload(); });
})();
