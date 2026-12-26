/* Exports the current view as a figure on white at journal widths: single column (89 mm),
   double column (183 mm) or full page (183 × 247 mm). SVG and PDF are vector; PNG is 300 dpi.
   Inside a claude.ai artifact the file is offered through the page's downloads capability;
   on a normal web server a plain browser download is used. */
(function () {
  const PT_PER_MM = 72 / 25.4;
  const SIZES = {
    single: {label: 'Single column, 89 mm', ar: 'عمود واحد، 89 مم', w: 89},
    double: {label: 'Double column, 183 mm', ar: 'عمودان، 183 مم', w: 183},
    page: {label: 'Full page, 183 × 247 mm', ar: 'صفحة كاملة، 183 × 247 مم', w: 183, h: 247}
  };
  let dl = null;
  if (window.claude && typeof window.claude.use === 'function') {
    window.claude.use('downloads').then(n => { dl = n; }).catch(() => {});
  }
  const hosted = () => !!(window.claude && typeof window.claude.use === 'function');
  const I = window.StratI18n || {ar: false};
  // Arabic figures carry their font: embedded in SVG and PNG, registered with the PDF maker for PDF
  const AR_FAMILY = 'IBM Plex Sans Arabic';
  const notLoaded = () => Object.assign(new Error(I.ar ? 'تعذر تحميل أداة التصدير. تحقق من الاتصال وحاول مرة أخرى.' : 'The export tool could not be loaded. Check your connection and try again.'), {told: true});
  const loadArFont = () => StratLoad.arFont().catch(() => { throw notLoaded(); });
  // the PDF tool and the Arabic font
  const needPdf = () => Promise.all([loadArFont(), StratLoad.pdf().catch(() => { throw notLoaded(); })]).then(([ttf]) => ttf);
  const fontFace = t => `<style>@font-face{font-family:'${AR_FAMILY}';font-weight:400;src:url(data:font/ttf;base64,${t.regular}) format('truetype')}` +
    `@font-face{font-family:'${AR_FAMILY}';font-weight:700;src:url(data:font/ttf;base64,${t.bold}) format('truetype')}</style>`;

  async function save(filename, blob) {
    if (hosted()) {
      if (!dl) dl = await window.claude.use('downloads').catch(() => null);
      if (!dl) throw new Error(I.ar ? 'حفظ الملفات غير متاح في هذا العرض.' : 'Saving files is not available in this view.');
      try { return await dl.save({filename, data: blob}); } catch (e) {
        if (e && e.code === 'declined') return {status: 'declined'};
        throw new Error(e && e.message ? e.message : (I.ar ? 'تعذر حفظ الملف.' : 'The file could not be saved.'));
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return {status: 'saved'};
  }

  /* Build the figure (units: pt) for one of the sizes. opts: {lith, mfsOn} so the file matches the screen. */
  function compose(d, view, size, opts) {
    const o = Object.assign({idp: 'e', mm: true}, opts || {});
    const s = SIZES[size], spec = StratChart.withCols(StratChart.SPEC.print, o.cols);
    const W = s.w * PT_PER_MM;
    // the rest of the figure (title, headers, legend, source) does not depend on the plot height
    const probe = StratChart.figure(d, view, spec, W, 300, o);
    const room = 247 * PT_PER_MM - (probe.height - 300);
    const plotH = s.h ? Math.max(120, room) : Math.max(120, Math.min(room, Math.min(560, Math.max(220, W * 1.1))));
    return StratChart.figure(d, view, spec, W, plotH, Object.assign({}, o, {minH: s.h ? s.h * PT_PER_MM : 0}));
  }

  /* Draw an SVG (sized in pt) onto a canvas at the given dpi. */
  function toCanvas(svg, wPt, hPt, dpi) {
    return new Promise((res, rej) => {
      let scale = (dpi || 300) / 72;
      scale = Math.min(scale, Math.sqrt(40e6 / (wPt * hPt)));
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = Math.round(wPt * scale); c.height = Math.round(hPt * scale);
        const g = c.getContext('2d');
        g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        res(c);
      };
      img.onerror = () => rej(new Error(I.ar ? 'تعذر رسم المخطط صورةً.' : 'The chart could not be drawn as an image.'));
      // the image is drawn at its viewBox size, so give it plain width and height in user units
      const flat = svg.replace(/width="[\d.]+mm" height="[\d.]+mm"/, `width="${wPt}" height="${hPt}"`);
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(flat);
    });
  }
  const canvasBlob = c => new Promise(r => c.toBlob(r, 'image/png'));

  /* 300 dpi PNG, with the resolution written into a pHYs chunk so it opens at the right size */
  async function png(svg, w, h) {
    const c = await toCanvas(svg, w, h, 300);
    const blob = await canvasBlob(c);
    try {
      const buf = new Uint8Array(await blob.arrayBuffer());
      const ppm = Math.round(c.width / (w / 72) / 0.0254);
      const chunk = new Uint8Array(21);
      const dv = new DataView(chunk.buffer);
      dv.setUint32(0, 9); chunk.set([112, 72, 89, 115], 4); dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1;
      dv.setUint32(17, crc(chunk.subarray(4, 17)));
      const out = new Uint8Array(buf.length + 21);
      out.set(buf.subarray(0, 33)); out.set(chunk, 33); out.set(buf.subarray(33), 54);
      return new Blob([out], {type: 'image/png'});
    } catch (e) { return blob; }
  }
  let CRC = null;
  function crc(b) {
    if (!CRC) {
      CRC = new Uint32Array(256);
      for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; }
    }
    let c = 0xFFFFFFFF;
    for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  // a PDF whose first page is w x h pt, with the Arabic font and its number in the properties
  function newPdf(w, h, ttf, meta) {
    const {jsPDF} = window.jspdf;
    const doc = new jsPDF({orientation: w > h ? 'landscape' : 'portrait', unit: 'pt', format: [w, h], compress: true});
    if (ttf) {
      doc.addFileToVFS('IBMPlexSansArabic-Regular.ttf', ttf.regular); doc.addFont('IBMPlexSansArabic-Regular.ttf', AR_FAMILY, 'normal');
      doc.addFileToVFS('IBMPlexSansArabic-Bold.ttf', ttf.bold); doc.addFont('IBMPlexSansArabic-Bold.ttf', AR_FAMILY, 'bold');
      // text holding Arabic is laid out right to left, with brackets turned the right way; the direction marks used
      // for the screen are dropped here
      const text0 = doc.text, AR_RE = /[\u0600-\u06FF]/, RTL = {isInputVisual: false, isInputRtl: true, isOutputVisual: true, isSymmetricSwapping: true};
      doc.text = function (t, x, y, o, ...rest) {
        const clean = v => typeof v === 'string' ? v.replace(/[\u202A-\u202E\u2066-\u2069]/g, '') : v;
        t = Array.isArray(t) ? t.map(clean) : clean(t);
        const ar = [].concat(t).some(v => AR_RE.test(String(v)));
        // a citation's year in brackets after Latin text, as in Sharland et al. (2001), stays with its name
        const lrm = v => typeof v === 'string' ? v.replace(/([A-Za-z.])(\s*)\(([^()]*)\)/g, '$1$2\u200E($3)\u200E') : v;
        if (ar) t = Array.isArray(t) ? t.map(lrm) : lrm(t);
        return text0.call(this, t, x, y, ar ? Object.assign({}, o, RTL) : o, ...rest);
      };
    }
    const {title, id} = Object.assign({title: I.ar ? 'طباقية الصفيحة العربية' : 'Arabian Plate stratigraphy'}, meta);
    doc.setProperties(Object.assign({title: title + (id ? ', ' + id : ''), creator: I.ar ? 'علوم الأرض العربية' : 'Geoscience Arabia'}, id ? {subject: id, keywords: id} : {}));
    return doc;
  }

  /* Draw a figure on the current page at x, y, as vectors. False when that fails: the caller adds it as an image */
  async function drawFigure(doc, svg, w, h, x, y) {
    const fn = window.svg2pdf && (window.svg2pdf.svg2pdf || window.svg2pdf);
    if (typeof fn === 'function') {
      const holder = document.createElement('div');
      holder.style.cssText = 'position:fixed;left:-99999px;top:0;width:1px;height:1px;overflow:hidden';
      holder.innerHTML = svg.replace(/width="[\d.]+mm" height="[\d.]+mm"/, `width="${w}" height="${h}"`);
      document.body.appendChild(holder);
      try {
        await fn(holder.firstElementChild, doc, {x, y, width: w, height: h});
        holder.remove();
        return true;
      } catch (e) {
        holder.remove();
        console.warn('Vector PDF failed, using an image instead', e);
      }
    }
    return false;
  }

  async function pdf(svg, w, h, ttf, id) {
    let doc = newPdf(w, h, ttf, {id});
    if (!await drawFigure(doc, svg, w, h, 0, 0)) {   // nothing half drawn stays under the image
      doc = newPdf(w, h, ttf, {id});
      doc.addImage((await toCanvas(svg, w, h, 300)).toDataURL('image/png'), 'PNG', 0, 0, w, h);
    }
    return doc.output('blob');
  }

  /* Under review: the two lines printed large and diagonal across the whole figure, over everything else */
  function underReview(svg, w, h, op) {
    const f = v => Math.round(v * 100) / 100;
    const ang = -Math.atan2(h, w) * 180 / Math.PI;
    const diag = Math.hypot(w, h);
    const fs = Math.min(diag * 0.085, h * 0.2);
    const mark = `<g transform="translate(${f(w / 2)} ${f(h / 2)}) rotate(${f(ang)})" fill="#C0392B" fill-opacity="${op || 0.3}" text-anchor="middle" font-weight="bold">` +
      `<text x="0" y="${f(-fs * 0.12)}" font-size="${f(fs)}" font-family="${I.FONT_EN || 'Arial, Helvetica, sans-serif'}" letter-spacing="${f(fs * 0.04)}">UNDER REVIEW</text>` +
      `<text x="0" y="${f(fs * 1.02)}" font-size="${f(fs * 0.95)}" font-family="'${AR_FAMILY}'" direction="rtl">قيد المراجعة</text></g>`;
    const i = svg.lastIndexOf('</svg>');
    return svg.slice(0, i) + mark + svg.slice(i);
  }

  // the name of the saved file comes back with the result; opts.id: the number of a PDF, which starts its file name
  async function exportFigure(kind, d, view, size, base, opts) {
    opts = opts || {};
    if (kind !== 'pdf') opts = Object.assign({}, opts, {id: null});
    // the Arabic font is needed in both languages, for the under review mark
    const ttf = await (kind === 'pdf' ? needPdf() : loadArFont());
    const fig = compose(d, view, size, Object.assign({}, opts, kind !== 'pdf' ? {head: fontFace(ttf)} : {}));
    fig.svg = underReview(fig.svg, fig.width, fig.height);
    const name = (opts.id ? opts.id + '_' : '') + base + '_' + size + (I.ar ? '_ar' : '') + '.' + kind;
    const file = async blob => Object.assign({}, await save(name, blob), {name});
    if (kind === 'svg') return file(new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + fig.svg], {type: 'image/svg+xml'}));
    if (kind === 'png') return file(await png(fig.svg, fig.width, fig.height));
    if (kind === 'pdf') return file(await pdf(fig.svg, fig.width, fig.height, ttf, opts.id));
  }

  window.StratExport = {SIZES, compose, exportFigure, save, toCanvas, png, pdf, newPdf, drawFigure, loadArFont, needPdf, notLoaded, fontFace, underReview};
})();
