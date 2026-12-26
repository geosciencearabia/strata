/* The review report: one PDF of the picked countries for others to check. Cover; then, country by country, the points to
   check, the chart and a table of every formation with a reviewer's column (tick boxes and a comment, as form fields that
   also work on paper); the full references and the reviewer's name and date at the end. English or Arabic, as the page.
   Read by js/load.js when a report is first asked for. What it says of a unit comes from js/app.js (the facts F), so the
   report and the popups always agree.
   The pages are laid out here and written as PDF text through jsPDF, which holds the fonts and the pages; the charts are the
   site's own figures. window.StratReport.make({...}) gives {blob, pages}. */
(function () {
  const I = StratI18n, C = StratChart, _ = I._;
  const NAVY = '#1B1F3C', INK = '#22263A', MUTED = '#5A5F74', ORANGE = '#F1A93B', DIFF = '#A85400', RED = '#C0392B', LINE = '#C9CBD6', SOFT = '#EEF0F5';
  const A4 = [595.28, 841.89], M = 34, TOP = 54, BOTTOM = 32;   // pt; the text area lies between TOP and BOTTOM

  /* ---------- text ---------- */
  const AR = /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/, STRONG_R = /[\u0600-\u06FF]/, STRONG_L = /[\p{L}\p{Nd}]/u;
  const MIRROR = {'(': ')', ')': '(', '[': ']', ']': '[', '<': '>', '>': '<', '«': '»', '»': '«'};
  // Arabic letters joined: each letter's forms (alone, end, start, middle) follow one another from U+FE80
  const FORMS = {}, LAM_ALEF = {0x622: 0xFEF5, 0x623: 0xFEF7, 0x625: 0xFEF9, 0x627: 0xFEFB};
  (() => {
    let c = 0xFE80;
    const NF = {0x621: 1, 0x622: 2, 0x623: 2, 0x624: 2, 0x625: 2, 0x626: 4, 0x627: 2, 0x628: 4, 0x629: 2, 0x62A: 4, 0x62B: 4, 0x62C: 4, 0x62D: 4, 0x62E: 4, 0x62F: 2, 0x630: 2, 0x631: 2, 0x632: 2,
      0x633: 4, 0x634: 4, 0x635: 4, 0x636: 4, 0x637: 4, 0x638: 4, 0x639: 4, 0x63A: 4, 0x641: 4, 0x642: 4, 0x643: 4, 0x644: 4, 0x645: 4, 0x646: 4, 0x647: 4, 0x648: 2, 0x649: 2, 0x64A: 4};
    Object.keys(NF).map(Number).sort((a, b) => a - b).forEach(k => { FORMS[k] = [c, NF[k]]; c += NF[k]; });
  })();
  // letters in, [{c: the form drawn, u: the letter it stands for, i: its place]} out; vowel marks are left out
  function shape(chars) {
    const L = chars.filter(x => !/[\u064B-\u065F\u0670\u0640]/.test(x.ch)), out = [];
    const joins = x => x && FORMS[x.ch.charCodeAt(0)];
    for (let i = 0; i < L.length; i++) {
      const x = L[i], f = joins(x);
      if (!f) { out.push({c: x.ch, u: x.ch, st: x.st}); continue; }
      const before = i > 0 && joins(L[i - 1]) && joins(L[i - 1])[1] === 4 && f[1] > 1;
      const la = x.ch === '\u0644' && L[i + 1] && LAM_ALEF[L[i + 1].ch.charCodeAt(0)];
      if (la) { const g = String.fromCharCode(la + (before ? 1 : 0)); out.push({c: g, u: g, st: x.st}); i++; continue; }
      const after = f[1] === 4 && joins(L[i + 1]) && joins(L[i + 1])[1] > 1;
      out.push({c: String.fromCharCode(f[0] + (before ? (after ? 3 : 1) : after ? 2 : 0)), u: x.ch, st: x.st});
    }
    return out;
  }
  // letters the Arabic font lacks, built from a letter and an accent: [letter, accent, how far it is raised (in 1/1000)]
  const BUILT = {'İ': ['I', '˙', 150], 'ş': ['s', '¸', 0], 'Ş': ['S', '¸', 0], 'ğ': ['g', '˘', 0]};

  /* Widths, line breaking and PDF text for the two families: Helvetica (as the site's Arial) for English, the site's Arabic
     font for Arabic pages and for letters Helvetica does not have. A text is a list of spans {t, b: bold, c: colour, ltr: kept left
     to right as one piece, url}. */
  function typesetter(doc) {
    const get = (f, s) => doc.internal.getFont(f, s);
    const F = {h: get('helvetica', 'normal'), hb: get('helvetica', 'bold'), a: get('IBM Plex Sans Arabic', 'normal'), ab: get('IBM Plex Sans Arabic', 'bold')};
    const win = new Map();
    const dec = new TextDecoder('windows-1252');
    for (let b = 32; b < 256; b++) if (b < 127 || b > 159 || ![129, 141, 143, 144, 157].includes(b)) win.set(dec.decode(Uint8Array.of(b)), b);
    const glyphs = {a: new Map(), ab: new Map()}, wide = {h: new Map(), hb: new Map()};
    // [glyph number, width] in the Arabic font, written into the lists jsPDF embeds the font from
    const glyph = (k, ch, u) => {
      let g = glyphs[k].get(ch);
      if (g) return g;
      const m = F[k].metadata, id = m.characterToGlyph(ch.charCodeAt(0)) || 0;
      m.glyIdsUsed.push(id);
      const w = parseInt(m.widthOfGlyph(id), 10);
      if (m.Unicode.widths.indexOf(id) < 0) { m.Unicode.widths.push(id); m.Unicode.widths.push([w]); }
      g = [id, w, (u || ch).charCodeAt(0)];
      glyphs[k].set(ch, g);
      return g;
    };
    const helv = (k, ch) => {
      let w = wide[k].get(ch);
      if (w == null) { w = Math.round(doc.getStringUnitWidth(ch, {font: F[k], fontSize: 1, charSpace: 0}) * 1000); wide[k].set(ch, w); }
      return w;
    };
    const fam = (ch, b) => I.ar || !win.has(ch) ? (b ? 'ab' : 'a') : (b ? 'hb' : 'h');
    const cw = (x, b) => {
      const k = fam(x.c, b);
      if (k[0] === 'h') return helv(k, x.c);
      return glyph(k, BUILT[x.c] ? BUILT[x.c][0] : x.c, x.u)[1];
    };
    const words = new Map();
    function width(t, b) {
      const key = (b ? 'b' : 'r') + t;
      let w = words.get(key);
      if (w == null) {
        w = (AR.test(t) ? shape([...t].map(ch => ({ch}))) : [...t].map(c => ({c, u: c}))).reduce((n, x) => n + cw(x, b), 0);
        words.set(key, w);
      }
      return w;
    }

    /* spans → lines no wider than w: [{h, w, segs: [{x, k, s, c, url, w}]}]. o: {size, lead, rtl: base direction, indent: of the lines after the first} */
    function para(spans, w, o) {
      const size = o.size, rtl = o.rtl != null ? o.rtl : I.ar, lines = [];
      // words: pieces that no space separates stay together. (U+0002 stands for a hyphen in some references of the data)
      const W = [];
      let open = false;
      spans.forEach((s, si) => {
        if (s.t == null || s.t === '') return;
        String(s.t).replace(/\u0002/g, '-').split(/([ \n]+)/).forEach(p => {
          if (!p) return;
          if (/^[ \n]+$/.test(p)) { open = false; if (W.length) W[W.length - 1].sp = si; return; }
          const pw = width(p, s.b) * size / 1000;
          if (open) { const l = W[W.length - 1]; l.p.push([p, si]); l.w += pw; } else W.push({p: [[p, si]], w: pw, sp: null});
          open = true;
        });
      });
      let cur = [], cx = 0;
      const room = () => w - (lines.length ? o.indent || 0 : 0) - (o.first && !lines.length ? o.first : 0);
      const push = () => { if (cur.length) lines.push(setLine(cur, cx)); cur = []; cx = 0; };
      const spw = x => x.sp == null ? 0 : width(' ', spans[x.sp].b) * size / 1000;
      W.forEach(x => {
        const gap = cur.length ? spw(cur[cur.length - 1]) : 0;
        if (cur.length && cx + gap + x.w > room() + 0.01) push();
        // a word wider than the column is cut, after a hyphen or slash where it has one
        while (x.w > room() + 0.01 && !cur.length) {
          const [t, si] = x.p[0], max = room() * 1000 / size, ch = [...t];
          let n = 0, sum = 0, cut = 0;
          while (n < ch.length && sum + width(ch[n], spans[si].b) <= max) { sum += width(ch[n], spans[si].b); n++; if (/[-\/–_.]/.test(ch[n - 1])) cut = n; }
          if (n >= ch.length && x.p.length > 1) break;
          n = Math.max(1, cut || n);
          if (n >= ch.length) break;
          const a = ch.slice(0, n).join(''), b = ch.slice(n).join('');
          cur.push({p: [[a, si]], w: width(a, spans[si].b) * size / 1000, sp: null}); cx = cur[0].w; push();
          x.p[0] = [b, si]; x.w = x.p.reduce((s, q) => s + width(q[0], spans[q[1]].b) * size / 1000, 0);
        }
        const g2 = cur.length ? spw(cur[cur.length - 1]) : 0;
        cur.push(x); cx += g2 + x.w;
      });
      push();
      return lines;

      function setLine(ws, lw) {
        // letters in reading order, each with its span; then the direction of each
        const ch = [];
        ws.forEach((x, i) => {
          x.p.forEach(([t, si]) => { for (const c of t) ch.push({ch: c, st: si}); });
          if (i < ws.length - 1 && x.sp != null) ch.push({ch: ' ', st: x.sp});
        });
        const base = rtl ? 'R' : 'L';
        // a piece kept left to right counts as closed: what stands beside it follows the page, not the piece
        ch.forEach(x => { x.own = !!spans[x.st].ltr; x.d = x.own ? 'L' : STRONG_R.test(x.ch) ? 'R' : STRONG_L.test(x.ch) ? 'L' : ''; });
        for (let i = 0; i < ch.length; i++) if (!ch[i].d) {
          let j = i; while (j < ch.length && !ch[j].d) j++;
          const p = i && !ch[i - 1].own ? ch[i - 1].d : base, n = j < ch.length && !ch[j].own ? ch[j].d : base, d = p === n ? p : base;
          for (; i < j; i++) ch[i].d = d;
          i--;
        }
        let runs = [];
        ch.forEach(x => { const r = runs[runs.length - 1]; if (r && r.d === x.d) r.c.push(x); else runs.push({d: x.d, c: [x]}); });
        if (rtl) runs.reverse();
        const seq = [];
        runs.forEach(r => {
          if (r.d === 'L') r.c.forEach(x => seq.push({c: x.ch, u: x.ch, st: x.st}));
          else shape(r.c).reverse().forEach(x => seq.push({c: MIRROR[x.c] || x.c, u: MIRROR[x.c] || x.u, st: x.st}));
        });
        const segs = [];
        let x = 0;
        seq.forEach(g => {
          const sp = spans[g.st], k = fam(g.c, sp.b), w1 = cw(g, sp.b) * size / 1000;
          let s = segs[segs.length - 1];
          if (!s || s.k !== k || s.c !== (sp.c || INK) || s.url !== sp.url) { s = {x, k, c: sp.c || INK, url: sp.url, g: [], w: 0}; segs.push(s); }
          s.g.push(g); s.w += w1; x += w1;
        });
        segs.forEach(s => { s.s = encode(s.k, s.g, size); delete s.g; });
        const l = {h: o.lead || size * 1.25, w: x, size, segs, rtl};
        if (o.chip && !lines.length) l.chip = o.chip;
        l.dx = lines.length ? o.indent || 0 : o.first || 0;
        return l;
      }
    }
    function encode(k, g, size) {
      if (k[0] === 'h') return '(' + g.map(x => { const b = win.get(x.c); return b === 40 || b === 41 || b === 92 ? '\\' + String.fromCharCode(b) : b < 127 ? String.fromCharCode(b) : '\\' + b.toString(8); }).join('') + ') Tj';
      const hex = n => ('000' + n.toString(16)).slice(-4);
      let out = '', run = '';
      const flush = () => { if (run) out += '<' + run + '> Tj '; run = ''; };
      g.forEach(x => {
        const B = BUILT[x.c];
        if (!B) { run += hex(glyph(k, x.c, x.u)[0]); return; }
        const [id, w] = glyph(k, B[0]), [ai, aw] = glyph(k, B[1]);
        flush();
        out += `/Span << /ActualText <FEFF${hex(x.c.charCodeAt(0))}> >> BDC <${hex(id)}> Tj ${(B[2] * size / 1000).toFixed(2)} Ts [${Math.round(w / 2 + aw / 2)} <${hex(ai)}> ${Math.round(aw / 2 - w / 2)}] TJ 0 Ts EMC `;
      });
      flush();
      return out.trim();
    }
    // before the file is written: the letters each glyph stands for, so that the text can be found and copied
    const finish = () => ['a', 'ab'].forEach(k => { const m = F[k].metadata; glyphs[k].forEach(([id, , u]) => { if (id) m.toUnicode[id] = u; }); });
    return {para, width, finish, id: k => F[k].id};
  }

  /* ---------- pages ---------- */
  const n2 = v => (Math.round(v * 100) / 100).toString();
  const rgb = h => [1, 3, 5].map(i => n2(parseInt(h.slice(i, i + 2), 16) / 255)).join(' ');
  class Page {
    constructor(w, h, name) { this.w = w; this.h = h; this.name = name || ''; this.ops = []; this.fields = []; this.links = []; }
    rect(x, y, w, h, fill, stroke, lw) {
      this.ops.push((fill ? rgb(fill) + ' rg ' : '') + (stroke ? rgb(stroke) + ' RG ' + (lw || 0.5) + ' w ' : '') + `${n2(x)} ${n2(this.h - y - h)} ${n2(w)} ${n2(h)} re ${fill && stroke ? 'B' : fill ? 'f' : 'S'}`);
    }
    line(x1, y1, x2, y2, c, lw) { this.ops.push(`${rgb(c || LINE)} RG ${lw || 0.5} w ${n2(x1)} ${n2(this.h - y1)} m ${n2(x2)} ${n2(this.h - y2)} l S`); }
    // a line of text from js para(), its top at y, in the box x..x+w; al: 's' start (default), 'c', 'e'
    text(T, l, x, y, w, al) {
      const free = w - l.w, st = al === 'c' ? free / 2 : al === 'e' ? free - l.dx : l.dx;
      const x0 = x + (l.rtl ? free - st : st), by = y + l.h / 2 + l.size * 0.35;
      if (l.chip) this.rect(l.rtl ? x + w - 7 : x, by - 6.2, 7, 7, l.chip, '#9A9DAA', 0.4);
      l.segs.forEach(s => {
        this.ops.push(`BT /${T.id(s.k)} ${n2(l.size)} Tf ${rgb(s.c)} rg 1 0 0 1 ${n2(x0 + s.x)} ${n2(this.h - by)} Tm ${s.s} ET`);
        if (s.url) this.links.push([x0 + s.x, y, s.w, l.h, {url: s.url}]);
      });
    }
  }
  // the site's logo (assets/logo.svg, the same drawing the figures use) as PDF lines, w pt wide, its top left at x, y
  function drawLogo(p, x, y, w) {
    const k = w / 604, X = v => n2(x + v * k), Y = v => n2(p.h - y - v * k), out = [];
    out.push(`${rgb(NAVY)} RG ${n2(27 * k)} w 1 J`);
    (C.LOGO.match(/ d="[^"]+"/g) || []).forEach(d => {
      const t = d.match(/[MCQ]|-?[\d.]+/g);
      let c = [0, 0], i = 0;
      while (i < t.length) {
        const op = t[i++], q = n => t.slice(i, i += n).map(Number);
        if (op === 'M') { c = q(2); out.push(`${X(c[0])} ${Y(c[1])} m`); }
        else if (op === 'C') { const [a, b, d1, e, f, g] = q(6); out.push(`${X(a)} ${Y(b)} ${X(d1)} ${Y(e)} ${X(f)} ${Y(g)} c`); c = [f, g]; }
        else if (op === 'Q') { const [a, b, f, g] = q(4), z = (u, v) => u + (v - u) * 2 / 3; out.push(`${X(z(c[0], a))} ${Y(z(c[1], b))} ${X(z(f, a))} ${Y(z(g, b))} ${X(f)} ${Y(g)} c`); c = [f, g]; }
      }
      out.push('S');
    });
    (C.LOGO.match(/<circle[^>]+>/g) || []).forEach(s => {
      const [cx, cy, r] = ['cx', 'cy', 'r'].map(a => +s.match(new RegExp(' ' + a + '="([\\d.]+)"'))[1]), b = r * 0.5523;
      out.push(`${rgb(s.match(/fill="(#\w+)"/)[1])} rg ${X(cx + r)} ${Y(cy)} m ${X(cx + r)} ${Y(cy + b)} ${X(cx + b)} ${Y(cy + r)} ${X(cx)} ${Y(cy + r)} c ${X(cx - b)} ${Y(cy + r)} ${X(cx - r)} ${Y(cy + b)} ${X(cx - r)} ${Y(cy)} c ` +
        `${X(cx - r)} ${Y(cy - b)} ${X(cx - b)} ${Y(cy - r)} ${X(cx)} ${Y(cy - r)} c ${X(cx + b)} ${Y(cy - r)} ${X(cx + r)} ${Y(cy - b)} ${X(cx + r)} ${Y(cy)} c f`);
    });
    p.ops.push('q ' + out.join(' ') + ' Q');
  }

  /* ---------- form fields ---------- */
  /* Tick boxes and text boxes: {type: 'tick' | 'text', name, label, rect: [x, y, w, h]} on their pages. All ticks share one drawing.
     Typed text uses the reader's own fonts, so it can be Arabic or English. */
  function addFields(doc, pages) {
    const all = pages.flatMap((p, i) => p.fields.map(f => Object.assign({page: i + 1, ph: p.h}, f)));
    if (!all.length) return;
    const X = doc.internal, ids = {}, u16 = s => '<FEFF' + [...String(s)].map(c => c.length > 1 ? '' : ('000' + c.charCodeAt(0).toString(16)).slice(-4)).join('') + '>';
    all.forEach(f => { f.ref = {objId: 0}; X.getPageInfo(f.page).pageContext.annotations.push({type: 'reference', object: f.ref}); });
    X.events.subscribe('buildDocument', () => {
      ['form', 'helv', 'on', 'off'].forEach(k => { ids[k] = X.newObjectDeferred(); });
      all.forEach(f => { f.ref.objId = X.newObjectDeferred(); });
    });
    X.events.subscribe('putCatalog', () => { X.write('/AcroForm ' + ids.form + ' 0 R'); });
    X.events.subscribe('postPutPages', () => {
      const obj = (id, s) => { X.newObjectDeferredBegin(id, true); X.out(s); X.out('endobj'); };
      const stream = (id, box, s) => obj(id, `<< /Type /XObject /Subtype /Form /BBox [0 0 ${box}] /Resources << >> /Length ${s.length} >>\nstream\n${s}\nendstream`);
      obj(ids.form, `<< /Fields [${all.map(f => f.ref.objId + ' 0 R').join(' ')}] /DA (/Helv 8 Tf 0 g) /DR << /Font << /Helv ${ids.helv} 0 R >> >> >>`);
      obj(ids.helv, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
      stream(ids.on, '9 9', 'q 1 g 0.6 0.6 7.8 7.8 re f 0.11 0.12 0.24 RG 1.5 w 1 J 1 j 2 4.6 m 3.9 2.5 l 7.2 7 l S Q');
      stream(ids.off, '9 9', 'q Q');
      all.forEach(f => {
        const [x, y, w, h] = f.rect, r = [x, f.ph - y - h, x + w, f.ph - y].map(n2).join(' ');
        const head = `<< /Type /Annot /Subtype /Widget /F 4 /Rect [${r}] /T (${f.name}) /TU ${u16(f.label)} `;
        obj(f.ref.objId, head + (f.type === 'tick'
          ? `/FT /Btn /V /Off /AS /Off /DA (0 g) /AP << /N << /Yes ${ids.on} 0 R /Off ${ids.off} 0 R >> >> >>`
          : `/FT /Tx /Ff ${f.multi ? 4096 : 0} /DA (/Helv ${f.size || 8} Tf 0.13 0.15 0.23 rg)${I.ar ? ' /Q 2' : ''} /MK << >> >>`));
      });
    });
  }

  // where a reviewed report is sent
  const SEND_TO = 'info@geosciencearabia.com', SEND_CC = 'abdullah.alqubalee@kfupm.edu.sa';

  /* ---------- the report ---------- */
  // between pieces of work the page can redraw; a message is used because timers slow down in a page left in the background
  const tick = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });

  /* D: the data (complete); F: the facts and names of js/app.js; isos, subs: the picked countries and areas; by: {iso: the units chosen};
     chosen: the choices for the cover {n, left, ages: [{name, young, old}], setting, settingName, only}; id: the report's number;
     date: as text; view: {lith, cols, mfsOn, rock} as on screen; progress(part 0..1, text) */
  async function make({D, F, isos, subs, by, chosen, id, date, view, ttf, progress}) {
    const lang = I.lang, ar = I.ar, cm = _(', ', '، '), semi = _('; ', '؛ '), dot = ' · ', dash = '–';
    const doc = StratExport.newPdf(A4[0], A4[1], ttf, {id, title: _('Review report, Arabian Plate stratigraphic columns', 'تقرير المراجعة، الأعمدة الطبقية للصفيحة العربية')});
    doc.setLanguage(ar ? 'ar' : 'en');
    const T = typesetter(doc), pages = [];
    const plan = isos.map(iso => unitsOf(iso)), live = plan.filter(c => c.units.length), total = plan.reduce((n, c) => n + c.units.length, 0);
    // progress: a formation counts 1, a chart 6, writing the file 8
    const all = total + live.length * 6 + 8;
    let done = 0, last = performance.now();
    const step = async (n, text) => {
      done += n;
      if (text || performance.now() - last > 45) { progress(Math.min(0.99, done / all), text); await tick(); last = performance.now(); }
      if (I.lang !== lang) throw Object.assign(new Error(I._('The language was changed. Export the report again.', 'تغيرت اللغة. صدّر التقرير مرة أخرى.')), {told: true});
    };
    const used = new Set(), cite = b => { used.add(b); return b; };

    /* the units of a country in the areas shown, numbered young to old, area by area. A unit in several areas is written in full in
       the first one and named again in its place in the others */
    function unitsOf(iso) {
      const areas = C.shownSubs(D, iso, subs), seen = new Map(), groups = [], one = C.whole(D, iso);
      areas.forEach(a => {
        const at = new Map();
        (D.occ[iso] || []).filter(o => o.sub_order === a.sub_order && by[iso].has(o.formation_id)).forEach(o => {
          const t = Math.min(o.top_left_ma, o.top_right_ma), b = Math.max(o.base_left_ma, o.base_right_ma), k = at.get(o.formation_id);
          if (k) { k.t = Math.min(k.t, t); k.b = Math.max(k.b, b); k.x = Math.min(k.x, o.x_tl); k.occ.push(o); } else at.set(o.formation_id, {t, b, x: o.x_tl, occ: [o]});
        });
        const list = [...at.entries()].sort(([, p], [, q]) => (p.t - q.t) || (p.b - q.b) || (p.x - q.x)).map(([fid, k]) => {
          const u = D.unit[fid];
          let r = seen.get(fid);
          const first = !r;
          if (!r) { r = {u, n: seen.size + 1, areas: []}; seen.set(fid, r); }
          r.areas.push({a, occ: k.occ});
          return {r, first};
        });
        if (list.length) groups.push({a, name: one ? '' : C.subLabel(D, iso, a), list});
      });
      const units = [...seen.values()];
      return {iso, name: F.cn(iso), groups, units, areas, one};
    }

    /* pages and tables */
    let page = null, y = 0;
    const newPage = (land, name) => { page = land ? new Page(A4[1], A4[0], name) : new Page(A4[0], A4[1], name); pages.push(page); y = TOP; return page; };
    const CW = () => page.w - 2 * M, room = () => page.h - BOTTOM - y;
    const P = (spans, o) => ({spans: Array.isArray(spans) ? spans : [{t: spans}], o: o || {}});
    const put = (spans, o) => {   // a paragraph across the page
      o = Object.assign({size: 9}, o);
      T.para(Array.isArray(spans) ? spans : [{t: spans}], o.w || CW(), o).forEach(l => { page.text(T, l, M, y, CW(), o.al); y += l.h; });
      y += o.after || 0;
    };
    const FS = 6.9, PAD = 4;
    // cells: lists of paragraphs {spans, o: {size, gap: above, chip, first}}; gives {lines, h}
    const fit = (paras, w) => {
      const lines = [];
      paras.filter(Boolean).forEach((p, i) => {
        const o = Object.assign({size: FS}, p.o, p.o.chip ? {first: 11, indent: 11} : {});
        T.para(p.spans, w, o).forEach((l, j) => { l.gap = !j && lines.length ? o.gap || 0 : 0; lines.push(l); });
      });
      return {lines, h: lines.reduce((n, l) => n + l.h + l.gap, 0)};
    };
    /* A table: cols [{t, w}], in reading order (mirrored in Arabic). row(cells, {min, over, thin}) draws a row; its head is repeated on each
       new page. band(text): a line across the table, repeated with "continued" after a page break. */
    function table(cols, name) {
      const full = cols.reduce((n, c) => n + c.w, 0);
      let x = 0;
      const X = cols.map(c => { const v = x; x += c.w; return v; }), at = i => M + (ar ? full - X[i] - cols[i].w : X[i]);
      let bandText = '';
      const head = () => {
        const L = cols.map(c => fit([P([{t: c.t, b: true, c: '#FFFFFF'}], {size: 7.2})], c.w - 2 * PAD)), h = Math.max(...L.map(l => l.h)) + 7;
        page.rect(M, y, full, h, NAVY);
        L.forEach((l, i) => lay(l.lines, at(i), y + 3.5, cols[i].w));
        y += h;
      };
      const lay = (lines, cx, cy, cw) => { lines.forEach(l => { cy += l.gap || 0; page.text(T, l, cx + PAD, cy, cw - 2 * PAD); cy += l.h; }); return cy; };
      const drawBand = more => {
        const l = fit([P([{t: bandText, b: true, c: NAVY}, more ? {t: ' ' + _('(continued)', '(تابع)'), c: MUTED} : null].filter(Boolean), {size: 8})], full - 2 * PAD);
        page.rect(M, y, full, l.h + 5, SOFT);
        lay(l.lines, M, y + 2.5, full);
        y += l.h + 5;
      };
      const next = () => { newPage(true, name); head(); if (bandText) drawBand(true); };
      return {
        start: need => { if (room() < (need || 90)) newPage(true, name); head(); },
        band: t => { bandText = t; if (room() < 90) { newPage(true, name); head(); } drawBand(false); },
        // one line for a unit written in full under another area: its number, its name and where it is
        thin(r, area) {
          const l = T.para([{t: r.n + '  ', c: MUTED}, {t: F.uname(r.u), b: true, c: NAVY}, {t: '   ' + _(`in full under ${area}`, `كاملًا تحت ${area}`), c: MUTED}], full - 2 * PAD, {size: FS, lead: 9})[0];
          if (l.h + 5 > room()) next();
          page.text(T, l, M + PAD, y + 2.5, full - 2 * PAD);
          y += l.h + 5;
          page.line(M, y, M + full, y);
        },
        // o.below: paragraphs set under the cells, from the second column to the one before the last; a row that is taller than the space left
        // moves to the next page, unless it is long and can go on there with what stands below
        row(cells, o) {
          o = o || {};
          const L = cells.map((c, i) => fit(c, cols[i].w - 2 * PAD).lines), H = ls => ls.reduce((n, l, i) => n + l.h + (i ? l.gap : 0), 0), main = Math.max(...L.map(H));
          const bw = full - cols[0].w - cols[cols.length - 1].w, bx = M + (ar ? cols[cols.length - 1].w : cols[0].w);
          let low = o.below && o.below.length ? fit(o.below, bw - 2 * PAD).lines : [];
          const sep = low.length ? 5 : 0, h0 = Math.max(o.min || 0, main + sep + H(low)) + 2 * PAD, need = main + sep + 2 * PAD + H(low.slice(0, 4));
          if (h0 > room() && !(low.length > 5 && h0 > (page.h - TOP - BOTTOM) * 0.4 && need <= room())) next();
          const take = left => { let n = 0, s = 0; while (n < low.length && s + low[n].h + (n ? low[n].gap : 0) <= left) { s += low[n].h + (n ? low[n].gap : 0); n++; }
            // a line or two are not left alone on either page
            if (n < low.length && low.length - n < 3) n = Math.max(1, low.length - 3);
            const a = low.slice(0, n); low = low.slice(n); if (low.length) low[0].gap = 0; return a; };
          const now = take(room() - main - sep - 2 * PAD), h = Math.max(low.length ? 0 : o.min || 0, main + sep + H(now)) + 2 * PAD;
          L.forEach((ls, i) => lay(ls, at(i), y + PAD, cols[i].w));
          if (now.length) lay(now, bx, y + PAD + main + sep, bw);
          if (o.over) o.over(i => [at(i), y, cols[i].w, h]);
          y += h;
          page.line(M, y, M + full, y);
          while (low.length) {
            next();
            const hd = fit([P([{t: o.again, b: true, c: NAVY}, {t: ' ' + _('(continued)', '(تابع)'), c: MUTED}])], full - 2 * PAD);
            lay(hd.lines, M, y + PAD, full);
            y += hd.h + PAD;
            const more = take(room() - 2 * PAD);
            lay(more, bx, y + 2, bw);
            y += H(more) + PAD + 2;
            page.line(M, y, M + full, y);
          }
        }
      };
    }
    // English kept as one left-to-right piece on Arabic pages
    const en = (t, o) => Object.assign({t, ltr: !I.has(t)}, o);
    const title = u => F.uname(u);
    const nameCell = (r, areas) => [P([{t: title(r.u), b: true, c: NAVY}], {size: 7.8}), ar && r.u.name !== title(r.u) ? P([en(r.u.name, {c: MUTED})]) : null,
      areas && areas.length ? P([{t: I.list(areas), c: MUTED}], {gap: 2}) : null];
    const ages = (b, t) => en(F.fmt(b) + dash + F.fmt(t)), Ma = _('Ma', 'م.س');
    const agePar = (b, t, o) => P([Object.assign(ages(b, t), o), Object.assign({t: ' ' + Ma}, o)]);
    // what a source says of the age, in its own words and in Ma
    const srcAge = u => { const s = F.drawnSrc(u); return !s || s.base_ma == null ? [P([{t: _('Not given', 'غير مذكور'), c: MUTED}])] : [s.age_text ? P([en(s.age_text)]) : null, agePar(s.base_ma, s.top_ma)]; };
    const lithMem = m => !m.lith_primary ? _('rock type not given', 'نوع الصخر غير مذكور') : F.lname(m.lith_primary) + (m.lith_secondary ? cm + F.lname(m.lith_secondary) : '');

    /* points to check: approximate ages, values not known, sources that differ */
    function checks(c) {
      const inAges = (b, t) => !chosen.ages.length || chosen.ages.some(a => b > a.young + 1e-6 && t < a.old - 1e-6), B = [];
      c.units.forEach(r => { r.o = F.openPoints(r.u); });
      const A = c.units.filter(r => r.o.age);
      c.units.filter(r => r.o.unknown).forEach(r => {
        const L = [], o = r.o, mn = m => I.tr('member', m.name);
        if (o.rock) L.push(_('Rock type', 'نوع الصخر'));
        if (o.setting) L.push(_('Outcrop or subsurface', 'منكشف أو تحت السطح'));
        if (o.memAges.length) L.push(_('Age of the members: ', 'عمر الأعضاء: ') + I.list(o.memAges.map(mn)));
        if (o.memRocks.length) L.push(_('Rock type of the members: ', 'نوع صخر الأعضاء: ') + I.list(o.memRocks.map(mn)));
        B.push({r, L});
      });
      const G = D.hiatuses.filter(h => h.country_iso3 === c.iso && h.status === 'not known' && inAges(h.base_ma, h.top_ma)).sort((a, b) => a.top_ma - b.top_ma);
      const S = c.units.map(r => ({r, s: F.srcFacts(r.u).filter(s => s.any)})).filter(x => x.s.length);
      return {A, B, G, S, n: c.units.filter(r => r.o.any).length};
    }

    function heading(c, first) {
      put([{t: c.name, b: true, c: NAVY}], {size: 17, lead: 22});
      const n = c.units.length, areas = c.one ? '' : I.list(c.groups.map(g => g.name));
      put([{t: F.nForms(n) + (areas ? dot : ''), c: MUTED}, areas ? {t: _('Areas: ', 'المناطق: ') + areas, c: MUTED} : null].filter(Boolean), {size: 9, after: 10});
    }
    const h2 = (t, note) => { put([{t, b: true, c: NAVY}], {size: 12, lead: 16, after: note ? 0 : 4}); if (note) put([{t: note, c: MUTED}], {size: 8, after: 5}); };
    const h3 = t => { if (room() < 110) newPage(true, page.name); put([{t, b: true, c: NAVY}], {size: 9.5, lead: 14, after: 3}); };
    const NO = {t: _('No.', 'الرقم'), w: 32}, no = r => [P([{t: String(r.n)}])];

    async function checkPages(c) {
      const {A, B, G, S} = c.ck;
      newPage(true, c.name);
      c.page = pages.length;
      heading(c);
      h2(_('Points to check', 'نقاط للمراجعة'), _('Numbers are those of the formation table below.', 'الأرقام هي أرقام جدول التكوينات أدناه.'));
      if (!A.length && !B.length && !G.length && !S.length) put(_('None.', 'لا شيء.'));
      if (A.length) {
        h3(_('Approximate or uncertain ages', 'أعمار تقريبية أو غير مؤكدة') + ` (${A.length})`);
        const t = table([NO, {t: _('Formation', 'التكوين'), w: 150}, {t: _('Drawn on the chart', 'المرسوم على المخطط'), w: 100}, {t: _('Source age', 'عمر المصدر'), w: 170}, {t: _('Age basis and note', 'أساس العمر والملاحظة'), w: 322}], c.name);
        t.start();
        for (const r of A) { t.row([no(r), nameCell(r), [agePar(r.u.base_ma, r.u.top_ma)], srcAge(r.u), [P(F.ageBasis(r.u)), r.u.note ? P([en(r.u.note, {c: MUTED})], {gap: 2}) : null]]); await step(0); }
        y += 14;
      }
      if (B.length || G.length) {
        h3(_('Values not known', 'قيم غير معروفة') + ` (${B.length + G.length})`);
        const t = table([NO, {t: _('Formation', 'التكوين'), w: 200}, {t: _('Not known', 'غير معروف'), w: 542}], c.name);
        t.start();
        for (const {r, L} of B) { t.row([no(r), nameCell(r), L.map(x => P(x))]); await step(0); }
        G.forEach(h => t.row([[P(dash)], [P([{t: _('Interval ', 'الفترة '), b: true, c: NAVY}, Object.assign(ages(h.base_ma, h.top_ma), {b: true, c: NAVY}), {t: ' ' + Ma, b: true, c: NAVY}], {size: 7.8})], [P(_('Whether rocks of this age are present', 'هل توجد صخور بهذا العمر')), h.note ? P([{t: I.tr('note', h.note), c: MUTED}], {gap: 2}) : null]]));
        y += 14;
      }
      if (S.length) {
        h3(_('Sources that differ from the chart', 'مصادر تختلف عن المخطط') + ` (${S.length})`);
        const t = table([NO, {t: _('Formation', 'التكوين'), w: 150}, {t: _('Drawn on the chart', 'المرسوم على المخطط'), w: 130}, {t: _('What the source says differently', 'ما يختلف فيه المصدر'), w: 462}], c.name);
        t.start();
        for (const {r, s} of S) {
          const u = r.u, has = k => s.some(x => x.dif[k]);
          t.row([no(r), nameCell(r), [has('age') ? agePar(u.base_ma, u.top_ma) : null, has('rank') ? P(_('Rank: ', 'الرتبة: ') + I.tr('rank', u.rank)) : null, has('name') && !has('age') && !has('rank') ? P([en(u.name)]) : null],
            s.map(x => P([en(F.withPg(x.b, x.pages)), {t: ': '}].concat(join([x.dif.name && x.name ? [en(x.name, {c: DIFF, b: true})] : null, x.dif.rank && x.rank ? [{t: _('rank: ', 'الرتبة: ') + x.rank, c: DIFF, b: true}] : null,
              x.dif.age && x.age ? [en(x.age, {c: DIFF, b: true})] : null], semi)), {gap: 1.5}))]);
          await step(0);
        }
      }
    }
    // lists of spans joined by a separator
    const join = (L, sep) => L.filter(Boolean).reduce((out, x, i) => out.concat(i ? [{t: sep, c: MUTED}] : [], x), []);

    /* charts: the figure as the site exports it. A long record is drawn in two parts so that its names can be read */
    async function charts(c) {
      const opts = {lith: view.lith, mfsOn: view.mfsOn, cols: view.cols, rock: view.rock, members: false, setting: chosen.setting, tbg: view.tbg};
      const spans = chosen.ages.length ? chosen.ages.map(a => [a.young, a.old]) : [[0, 1e4]], cut = D.eras.find(e => e.name === 'Mesozoic').base_ma;
      // only the parts of the ages that hold a chosen unit, and none older than the country's record
      const areas = c.areas.map(a => a.sub_order), deep = Math.max(...D.occ[c.iso].filter(o => areas.includes(o.sub_order)).map(o => Math.max(o.base_left_ma, o.base_right_ma)));
      const parts = spans.filter(([t, b]) => c.units.some(r => r.u.base_ma > t + 1e-6 && r.u.top_ma < b - 1e-6)).map(([t, b]) => [t, Math.min(b, deep)]).flatMap(([t, b]) => b > 300 && t < cut && b - t > 250 ? [[t, cut], [cut, b]] : [[t, b]]);
      for (const [young, old] of parts) {
        const fig = StratExport.compose(D, {isos: [c.iso], subs, young, old}, 'page', opts), svg = StratExport.underReview(fig.svg, fig.width, fig.height, 0.16);
        newPage(false, c.name);
        const k = Math.min(1, (page.h - TOP - BOTTOM + 8) / fig.height, (page.w - 2 * 30) / fig.width);
        page.chart = {svg, w: fig.width, h: fig.height, k, x: (page.w - fig.width * k) / 2, y: TOP - 6};
      }
    }

    /* the formation table with the reviewer's column */
    const COLS = [{t: _('Formation', 'التكوين'), w: 104}, {t: _('Age', 'العمر'), w: 122}, {t: _('Lithology and setting', 'الصخارية والموضع'), w: 92}, {t: _('Contacts', 'التماسات'), w: 116},
      {t: _('Sources', 'المصادر'), w: 236}, {t: _('Review', 'المراجعة'), w: 104}];
    // what differs between the areas of a unit is written once for the areas that share it
    const byArea = (r, many, f) => {
      const L = [];
      r.areas.forEach(x => { [...new Set(x.occ.map(f))].filter(Boolean).forEach(t => { const g = L.find(q => q.t === t); if (g) g.a.push(x.name); else L.push({t, a: [x.name]}); }); });
      return L.map(g => ({t: g.t, a: many && !(L.length === 1 && g.a.length === r.areas.length) ? I.list([...new Set(g.a)]) : ''}));
    };
    async function formationPages(c) {
      newPage(true, c.name);
      h2(_('Formations', 'التكوينات') + dot + c.name, _('Young to old, as on the chart. Orange: a source that differs from the chart.', 'من الأحدث إلى الأقدم، كما في المخطط. البرتقالي: مصدر يختلف عن المخطط.'));
      const t = table(COLS, c.name), many = c.groups.length > 1;
      t.start();
      c.units.forEach(r => r.areas.forEach(x => { x.name = c.one ? '' : C.subLabel(D, c.iso, x.a); }));
      for (const g of c.groups) {
        if (many) t.band(g.name);
        for (const {r, first} of g.list) {
          const u = r.u;
          if (!first) {
            t.thin(r, r.areas[0].name);
            continue;
          }
          const s0 = F.stageAt(u.base_ma - 0.001), s1 = F.stageAt(u.top_ma + 0.001);
          const mfs = (u.mfs || []).slice().sort((a, b) => ((D.mfsByCode[b] || {}).age_ma || 0) - ((D.mfsByCode[a] || {}).age_ma || 0));
          const age = [agePar(u.base_ma, u.top_ma, {b: true, c: NAVY}), P(s0 === s1 ? s1 : _(`${s0} to ${s1}`, `من ${s0} إلى ${s1}`)),
            ...byArea(r, many, o => F.slopeLine(o)).map(x => P([x.a ? {t: x.a + ': ', c: MUTED} : null, {t: x.t}].filter(Boolean), {gap: 2})),
            P([{t: F.ageBasis(u), c: ['approximate', 'uncertain'].includes(u.age_quality) ? DIFF : MUTED}], {gap: 2})];
          if (u.age_quality === 'approximate') { const d = F.drawnSrc(u), none = !d || d.base_ma == null;
            age.push(P([{t: _('Source age: ', 'عمر المصدر: '), c: MUTED}].concat(none ? [{t: _('not given', 'غير مذكور')}] : (d.age_text ? [en(d.age_text), {t: semi}] : []).concat([ages(d.base_ma, d.top_ma), {t: ' ' + Ma}])), {gap: 2})); }
          if (u.tms || mfs.length) age.push(P([{t: _('Sequence: ', 'التتابع: '), c: MUTED}, en([u.tms, ...mfs].filter(Boolean).join(', '))], {gap: 2}));
          if (u.note) age.push(P([{t: _('Note: ', 'ملاحظة: '), c: MUTED}, en(u.note)], {gap: 2}));
          const rock = !u.lith_primary ? [P([{t: F.norock(), c: DIFF}], {chip: F.lc(null)})] : [P(F.lname(u.lith_primary), {chip: F.lc(u.lith_primary)}),
            u.lith_secondary ? P([{t: F.lname(u.lith_secondary)}, {t: ' ' + _('(secondary)', '(ثانوي)'), c: MUTED}], {chip: F.lc(u.lith_secondary), gap: 1.5}) : null];
          rock.push(P([{t: _('Setting: ', 'الموضع: '), c: MUTED}, {t: F.settingName(u), c: u.setting ? INK : DIFF}], {gap: 4}));
          const side = (k, label) => { const L = byArea(r, many, o => F.contactText(o, k));
            return (L.length ? L : [{t: _('not given', 'غير مذكور'), a: ''}]).map((x, i) => P([i ? null : {t: label + ': ', c: MUTED}, x.a ? {t: x.a + ': ', c: MUTED} : null, {t: x.t}].filter(Boolean), {gap: !i && k === 'base' ? 3 : 0})); };
          const ms = (D.memOf[u.id] || []).slice().reverse(), mem = [];
          ms.forEach((m, i) => {
            const nm = I.tr('member', m.name), works = F.memWorks(m);
            works.forEach(w => cite(w.b));
            mem.push(P([i ? null : {t: _('Members: ', 'الأعضاء: '), c: MUTED}, {t: nm, b: true, c: NAVY}].filter(Boolean).concat(ar && nm !== m.name ? [{t: ' '}, en(m.name, {c: MUTED})] : [], [{t: ': '}],
              join([m.base_ma == null ? [{t: F.memAge(m), c: DIFF}] : [ages(m.base_ma, m.top_ma), {t: ' ' + Ma}], [{t: lithMem(m), c: m.lith_primary ? INK : DIFF}],
                m.age_text ? [{t: _('age basis: ', 'أساس العمر: '), c: MUTED}, en(m.age_text)] : null,
                ...[...new Set([m.age_note, m.lith_note].filter(Boolean))].map(n => [{t: _('note: ', 'ملاحظة: '), c: MUTED}, en(I.tr('note', n))]),
                ...works.map(w => [{t: _(`${w.what.toLowerCase()} from `, `مصدر ${w.what}: `), c: MUTED}, en(w.label)])], semi)), {gap: 2}));
          });
          const src = [];
          F.srcFacts(u).forEach((s, i) => {
            cite(s.b);
            src.push(P([en(F.withPg(s.b, s.pages), {b: true, c: NAVY}), {t: ': '}].concat(join([s.drawn ? [{t: s.drawn, c: MUTED}] : null, s.name ? [en(s.name, {c: s.dif.name ? DIFF : INK, b: s.dif.name})] : null, s.rank ? [{t: _('rank: ', 'الرتبة: ') + s.rank, c: DIFF, b: true}] : null,
                s.setting ? [{t: s.setting}] : null, [s.age ? en(s.age, {c: s.dif.age ? DIFF : INK, b: s.dif.age}) : {t: _('age not given', 'العمر غير مذكور'), c: MUTED}]], semi)), {gap: i ? 2 : 0}));
          });
          const also = F.alsoWorks(u);
          if (also.length) src.push(P([{t: _('Also cited: ', 'مراجع أخرى: '), c: MUTED}].concat(join(also.map(b => [en(cite(b).short_citation)]), semi)), {gap: 4}));
          const name = nameCell(r, many ? r.areas.map(x => x.name) : []);
          name[0] = P([{t: r.n + '  ', c: MUTED}, {t: title(u), b: true, c: NAVY}], {size: 7.8});
          if (!ms.length) name.push(P([{t: _('No members listed', 'لا أعضاء مذكورة'), c: MUTED}], {gap: 2}));
          t.row([name, age, rock, side('top', _('Upper', 'العلوي')).concat(side('base', _('Lower', 'السفلي'))), src, []], {min: 46, below: mem, again: title(u), over: box => review(box(5), c, r)});
          await step(1);
        }
      }
    }
    // the reviewer's column: Correct, Change and a comment box, drawn on the page for paper and laid over with form fields
    const small = (t, w) => T.para([{t, c: INK}], w, {size: 7.2, lead: 9})[0];
    function review([x, y0, w, h], c, r) {
      const X = (dx, dw) => ar ? x + w - dx - dw : x + dx, nm = `${c.iso}_${r.n}_`;
      page.line(ar ? x + w : x, y0, ar ? x + w : x, y0 + h, LINE);
      [['correct', _('Correct', 'صحيح'), 5], ['change', _('Change', 'يحتاج تعديلًا'), 48]].forEach(([k, label, dx]) => {
        page.rect(X(dx, 9), y0 + 6, 9, 9, '#FFFFFF', NAVY, 0.8);
        page.text(T, small(label, 60), X(dx + 12, 60), y0 + 6, 60);
        page.fields.push({type: 'tick', name: nm + k, label: label + ': ' + title(r.u), rect: [X(dx, 9), y0 + 6, 9, 9]});
      });
      page.rect(x + 5, y0 + 19, w - 10, h - 24, '#FFFFFF', '#9A9DAA', 0.5);
      page.fields.push({type: 'text', multi: true, size: 7.5, name: nm + 'comment', label: _('Comment', 'التعليق') + ': ' + title(r.u), rect: [x + 5.5, y0 + 19.5, w - 11, h - 25]});
    }

    function references() {
      const L = [...used].sort((a, b) => a.reference.localeCompare(b.reference, 'en', {sensitivity: 'base'}));
      newPage(true, _('References', 'قائمة المراجع'));
      h2(_('References', 'قائمة المراجع') + ` (${L.length})`);
      const gap = 22, w = (CW() - gap) / 2;
      let col = 0, top = y;
      L.forEach(b => {
        const lines = T.para([{t: b.reference}, b.doi ? {t: ' doi:' + b.doi, c: '#2B4C9B', url: F.doiUrl(b.doi)} : null].filter(Boolean), w, {size: 7, rtl: false, indent: 10});
        const h = lines.reduce((n, l) => n + l.h, 0);
        if (y + h > page.h - BOTTOM) { if (!col) { col = 1; y = top; } else { newPage(true, _('References', 'قائمة المراجع')); col = 0; top = y; } }
        lines.forEach(l => { page.text(T, l, M + col * (w + gap), y, w); y += l.h; });
        y += 3;
      });
      // the reviewer's name and date follow in the same column where they fit (references read left to right in both languages)
      const x = M + col * (w + gap);
      if (room() > 14 + 74 + after(w).h) { y += 14; signOff(x, w); } else if (!col) { y = top; signOff(M + w + gap, w); } else { newPage(true, _('Reviewer', 'المراجعة')); signOff(ar ? page.w - M - 580 : M, 580); }
    }
    // what to do with the report after the review: a box w wide, {h, draw(x, y)}. An address opens a message that has both addresses and the report's number
    function after(w) {
      const url = `mailto:${SEND_TO}?cc=${SEND_CC}&subject=${encodeURIComponent(id)}`, mail = t => ({t, ltr: true, url, c: '#2B4C9B'}), tx = t => ({t});
      const steps = [[tx(_('Write your name and the date.', 'اكتب اسمك والتاريخ.'))],
        [tx(_('Save the PDF, or scan or photograph the pages if you marked them on paper.', 'احفظ ملف PDF، أو امسح الصفحات ضوئيًا أو صوّرها إذا كتبت ملاحظاتك على الورق.'))],
        [tx(_('Email it to ', 'أرسله بالبريد الإلكتروني إلى ')), mail(SEND_TO), tx(_(', cc ', '، مع نسخة إلى ')), mail(SEND_CC), tx(_(', with the report ID as the subject: ', '، واكتب رقم التقرير في عنوان الرسالة: ')), {t: id, ltr: true, b: true}, tx('.')],
        [tx(_('The Geoscience Arabia team checks your comments and updates the site.', 'يراجع فريق علوم الأرض العربية ملاحظاتك ويحدّث الموقع.'))]];
      const pad = 12, nw = 14, iw = w - 2 * pad, o = {size: 9.5, lead: 13};
      const hd = T.para([{t: _('After your review', 'بعد المراجعة'), b: true, c: NAVY}], iw, {size: 11, lead: 16})[0];
      const L = steps.map((s, i) => ({n: T.para([{t: i + 1 + '.', b: true, c: NAVY}], nw, o)[0], t: T.para(s, iw - nw, o)})), h = 9 + hd.h + 2 + L.reduce((n, s) => n + s.t.length * 13 + 1, 0) + 8;
      return {h, draw(x, y0) {
        page.rect(x, y0, w, h, '#FFF8EC', ORANGE, 0.8);
        let v = y0 + 9;
        page.text(T, hd, x + pad, v, iw); v += hd.h + 2;
        L.forEach(s => {
          page.text(T, s.n, ar ? x + w - pad - nw : x + pad, v, nw);
          s.t.forEach(l => { page.text(T, l, ar ? x + pad : x + pad + nw, v, iw - nw); v += l.h; });
          v += 1;
        });
      }};
    }
    // the reviewer's name and date in a box x..x+w
    function signOff(x0, w0) {
      const X = (x, w) => ar ? x0 + w0 - x - w : x0 + x, wd = Math.round(w0 * 0.32), wn = w0 - wd - 16;
      page.text(T, T.para([{t: _('Reviewer', 'المراجعة'), b: true, c: NAVY}], w0, {size: 12, lead: 16})[0], x0, y, w0);
      y += 20;
      [['name', _('Name', 'اسم المراجع'), 0, wn], ['date', _('Date', 'التاريخ'), wn + 16, wd]].forEach(([k, label, x, w]) => {
        const l = T.para([{t: label, c: MUTED}], w, {size: 8, lead: 11})[0];
        page.text(T, l, X(x, w), y, w);
        page.rect(X(x, w), y + 13, w, 24, '#FFFFFF', '#9A9DAA', 0.6);
        page.fields.push({type: 'text', size: 11, name: 'reviewer_' + k, label: _('Reviewer', 'المراجعة') + ': ' + label, rect: [X(x, w) + 1, y + 14, w - 2, 22]});
      });
      y += 48;
      const a = after(w0);
      a.draw(x0, y); y += a.h;
    }

    /* the cover: filled in last, when the page of each country is known. It stays one page: with many countries it is set closer */
    function cover(p) {
      const n = pages.length;
      for (let t = 0; t < 3; t++) {
        page = p; p.ops = []; p.links = []; pages.length = n;
        coverAt(p, t);
        if (pages.length === n) return;
      }
      pages.splice(1, 0, ...pages.splice(n));
    }
    function coverAt(p, tight) {
      const g = (a, b) => tight ? b : a, f = v => tight > 1 ? v - 1 : v;
      y = g(70, 42);
      const lw = 58;
      drawLogo(p, ar ? p.w - M - lw : M, y, lw);
      const bx = lw + 14, bw = CW() - bx, bl = (s, dy, o) => T.para([s], bw, o).forEach(l => { p.text(T, l, ar ? M : M + bx, y + dy, bw); });
      bl({t: _('Geoscience Arabia', 'علوم الأرض العربية'), b: true, c: NAVY}, 6, {size: 17, lead: 22});
      bl({t: _('Arabian Plate stratigraphic columns', 'الأعمدة الطبقية للصفيحة العربية'), c: MUTED}, 29, {size: 11, lead: 15});
      y += g(66, 58);
      p.rect(M, y, CW(), 2, ORANGE);
      y += g(26, 12);
      put([{t: _('Review report', 'تقرير المراجعة'), b: true, c: NAVY}], {size: g(26, 22), lead: g(34, 28), after: g(10, 6)});
      const kv = [[_('Report ID', 'رقم التقرير'), id], [_('Date', 'التاريخ'), date]];
      kv.forEach(([k, v], i) => { const w = 220, l1 = T.para([{t: k, c: MUTED}], w, {size: 8.5, lead: 12})[0], l2 = T.para([{t: v, b: true, c: NAVY, ltr: !I.has(v)}], w, {size: 12, lead: 16})[0], x = ar ? p.w - M - i * w - w : M + i * w;
        p.text(T, l1, x, y, w); p.text(T, l2, x, y + 12, w); });
      y += g(42, 36);
      // the under review box, in both languages
      const note = T.para([{t: _("This platform and its data are not yet checked. Please don't use, cite or share them.", 'لم تُراجع هذه المنصة وبياناتها بعد. يُرجى عدم استخدامها أو الاستشهاد بها أو مشاركتها.'), c: INK}], CW() - 28, {size: 9.5, lead: 13});
      const bh = 34 + note.length * 13;
      p.rect(M, y, CW(), bh, '#FBEAE7', RED, 1);
      T.para([{t: 'UNDER REVIEW', b: true, c: RED}], 300, {size: 13, lead: 18, rtl: false}).forEach(l => p.text(T, l, M + 14, y + 9, 300));
      T.para([{t: 'قيد المراجعة', b: true, c: RED}], 200, {size: 13, lead: 18, rtl: true}).forEach(l => p.text(T, l, p.w - M - 214, y + 9, 200));
      note.forEach((l, i) => p.text(T, l, M + 14, y + 28 + i * 13, CW() - 28));
      y += bh + g(20, 12);
      put([{t: _('What this report covers', 'محتوى هذا التقرير'), b: true, c: NAVY}], {size: 12, lead: 17, after: 4});
      const of = (a) => en(F.fmt(a.old) + dash + F.fmt(a.young));
      [[_('Formations', 'التكوينات'), [{t: `${total}: ${chosen.only ? _('only those with points to check', 'ما فيه نقاط للمراجعة فقط') : _('all that fit the choices below', 'كل ما يطابق الاختيارات أدناه')}`}]],
        [_('Age', 'العمر'), !chosen.ages.length ? [{t: _('All ages', 'كل الأعمار')}] : join(chosen.ages.map(a => [{t: a.name + ' ('}, of(a), {t: ' ' + Ma + ')'}]), semi).concat(chosen.ages.length ? [{t: _('; formations partly of this age are included', '؛ وتشمل التكوينات التي يقع جزء منها في هذا العمر')}] : [])],
        [_('Setting', 'الموضع'), [{t: chosen.settingName + (chosen.left ? '. ' + chosen.left : '')}]]].forEach(([k, v]) => {
        const kw = 78, a = T.para([{t: k, c: MUTED}], kw, {size: 9.5, lead: 13.5})[0], L = T.para(v, CW() - kw, {size: 9.5, lead: 13.5});
        p.text(T, a, ar ? p.w - M - kw : M, y, kw);
        L.forEach(l => { p.text(T, l, ar ? M : M + kw, y, CW() - kw); y += l.h; });
        y += 2;
      });
      y += g(8, 4);
      put(_('In the last column of the table, tick Correct or Change and write what to change, on screen or on paper. Your name and the date go on the last page.',
        'في العمود الأخير من الجدول، ضع علامة على «صحيح» أو «يحتاج تعديلًا» واكتب ما يلزم تعديله، على الشاشة أو على الورق. ويُكتب اسمك والتاريخ في الصفحة الأخيرة.'), {size: 9.5, lead: g(14, 13), after: g(10, 6)});
      const a = after(CW());
      a.draw(M, y); y += a.h + g(12, 8);
      const t = table([{t: _('Country', 'الدولة'), w: 110}, {t: _('Areas', 'المناطق'), w: 227}, {t: _('Formations', 'التكوينات'), w: 66}, {t: _('With points to check', 'فيها نقاط للمراجعة'), w: 80}, {t: _('Page', 'الصفحة'), w: 44.28}], '');
      t.start();
      plan.forEach(c => { const y0 = y; t.row([[P([{t: c.name, b: true, c: NAVY}], {size: f(9)})], [P(c.one ? _('Whole country', 'الدولة كاملة') : I.list(c.areas.map(a => C.subLabel(D, c.iso, a))), {size: f(8.5)})], [P(String(c.units.length), {size: f(9)})], [P(c.ck ? String(c.ck.n) : dash, {size: f(9)})], [P(c.page ? String(c.page) : dash, {size: f(9)})]]);
        if (c.page) p.links.push([M, y0, CW(), y - y0, {pageNumber: c.page}]); });
    }

    // the under review mark behind the text of a page, light and diagonal. It is a picture, so that finding and copying text on the page
    // skips it; each of the two page shapes has one, used again on every page
    const marks = {};
    async function mark(p) {
      const key = p.w > p.h ? 'land' : 'port';
      if (!marks[key]) {
        const w = p.w, h = p.h, a = -Math.atan2(h, w) * 180 / Math.PI, fs = Math.hypot(w, h) * 0.075;
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${StratExport.fontFace(ttf)}<rect width="${w}" height="${h}" fill="#FFFFFF"/>` +
          `<g transform="translate(${w / 2} ${h / 2}) rotate(${a})" fill="#FAEBE9" text-anchor="middle" font-weight="bold"><text x="0" y="${-fs * 0.12}" font-size="${fs}" font-family="${I.FONT_EN}">UNDER REVIEW</text>` +
          `<text x="0" y="${fs}" font-size="${fs * 0.95}" font-family="'IBM Plex Sans Arabic'" direction="rtl">قيد المراجعة</text></g></svg>`;
        marks[key] = (await StratExport.toCanvas(svg, w, h, 110)).toDataURL('image/png');
      }
      doc.addImage(marks[key], 'PNG', 0, 0, p.w, p.h, 'mark-' + key, 'FAST');
    }

    // what every page carries: the report's name, the country and the mark at the top, the number, © and the page at the bottom
    function dress(p, i, n) {
      const one = (spans, y0, al, o) => T.para(spans, p.w - 2 * M, Object.assign({size: 7.5, lead: 10}, o)).slice(0, 1).forEach(l => p.text(T, l, M, y0, p.w - 2 * M, al));
      if (i) {
        const lw = 20;
        drawLogo(p, ar ? p.w - M - lw : M, 20, lw);
        T.para([{t: _('Review report', 'تقرير المراجعة'), c: MUTED}, {t: p.name ? dot : ''}, {t: p.name, b: true, c: NAVY}], p.w - 2 * M - 30, {size: 9, lead: 12}).slice(0, 1).forEach(l => p.text(T, l, ar ? M : M + 27, 24, p.w - 2 * M - 27));
        const mk = [{t: 'UNDER REVIEW', b: true, c: RED, ltr: true}, {t: dot, c: RED}, {t: 'قيد المراجعة', b: true, c: RED}];
        one(mk, 25, 'e', {size: 8.5});
        p.rect(M, 42, p.w - 2 * M, 1, ORANGE);
      }
      one([{t: id, c: MUTED, ltr: true}], p.h - 24, 's');
      one([{t: _('© Geoscience Arabia', '© علوم الأرض العربية'), c: MUTED}], p.h - 24, 'c');
      one([{t: _(`Page ${i + 1} of ${n}`, `صفحة ${i + 1} من ${n}`), c: MUTED}], p.h - 24, 'e');
    }

    progress(0, _('Starting…', 'بدء…'));
    await tick();
    const front = newPage(false, '');
    let i = 0;
    for (const c of live) {
      i++;
      const at = _(`${c.name}, ${i} of ${live.length}`, `${c.name}، ${i} من ${live.length}`);
      c.ck = checks(c);
      await step(0, at);
      await checkPages(c);
      await charts(c);
      await step(0);
      await formationPages(c);
    }
    references();
    cover(front);
    const n = pages.length;
    // write the pages into the PDF; the charts are drawn here, one at a time
    for (let k = 0; k < n; k++) {
      const p = pages[k];
      dress(p, k, n);
      if (k) doc.addPage([p.w, p.h], p.w > p.h ? 'landscape' : 'portrait');
      if (p.chart) {
        const g = p.chart;
        if (!await StratExport.drawFigure(doc, g.svg, g.w * g.k, g.h * g.k, g.x, g.y)) doc.addImage((await StratExport.toCanvas(g.svg, g.w, g.h, 200)).toDataURL('image/png'), 'PNG', g.x, g.y, g.w * g.k, g.h * g.k);
        p.chart = null;
        await step(0, _(`Charts: ${p.name}`, `المخططات: ${p.name}`));
      } else await mark(p);
      doc.internal.out('q\n' + p.ops.join('\n') + '\nQ');
      p.ops = null;
      p.links.forEach(([x, y1, w, h, o]) => doc.link(x, y1, w, h, o));
      await step(live.length * 6 / n);
    }
    addFields(doc, pages);
    T.finish();
    await step(0, _('Writing the file…', 'جارٍ كتابة الملف…'));
    await new Promise(r => setTimeout(r, 30));   // the message shows before the last, longest piece of work
    const blob = doc.output('blob');
    progress(1, '');
    return {blob, pages: n};
  }

  window.StratReport = {make};
})();
