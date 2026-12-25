/* Lithology patterns in the spirit of the FGDC geologic map symbol standard.
   Each pattern sits on the lithology colour, and the line work alone still reads in black and white. */
(function () {
  const INK = '#3B4055';
  // K draws every symbol K times larger with K times the spacing; strokes are divided by K so lines keep their weight
  const K = 2;
  const L = (x1, y1, x2, y2, w) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${INK}" stroke-opacity="0.55" stroke-width="${(w || 0.4) / K}"/>`;
  const C = (cx, cy, r, fill) => `<circle cx="${cx}" cy="${cy}" r="${r}" ${fill ? `fill="${INK}" fill-opacity="0.5"` : `fill="none" stroke="${INK}" stroke-opacity="0.55" stroke-width="${0.4 / K}"`}/>`;
  const P = (d, fill) => `<path d="${d}" ${fill ? `fill="${INK}" fill-opacity="0.5"` : `fill="none" stroke="${INK}" stroke-opacity="0.55" stroke-width="${0.4 / K}"`}/>`;

  // name: [tileW, tileH, inner svg]
  const TILES = {
    brick: [16, 10, L(0, 0.35, 16, 0.35) + L(0, 5, 16, 5) + L(0.35, 0, 0.35, 5) + L(8, 5, 8, 10)],
    rhomb: [16, 10, L(0, 0.35, 16, 0.35) + L(0, 5, 16, 5) + L(3, 0, 1, 5) + L(11, 5, 9, 10)],
    dots: [8, 8, C(2, 2, 0.6, 1) + C(6, 6, 0.6, 1)],
    dotdash: [12, 8, L(1, 2, 5, 2) + C(9, 2, 0.6, 1) + C(3, 6, 0.6, 1) + L(7, 6, 11, 6)],
    dash: [12, 6, L(1, 1.5, 7, 1.5) + L(7, 4.5, 12, 4.5) + L(0, 4.5, 1, 4.5)],
    marl: [16, 12, L(0, 0.35, 16, 0.35) + L(0, 6, 16, 6) + L(0.35, 0, 0.35, 6) + L(8, 6, 8, 12) + L(3, 3, 6, 3) + L(10, 3, 13, 3) + L(2, 9, 5, 9) + L(11, 9, 14, 9)],
    chalk: [20, 12, L(0, 0.35, 20, 0.35, 0.5) + L(0, 6, 20, 6, 0.5) + L(0.35, 0, 0.35, 6, 0.5) + L(10, 6, 10, 12, 0.5)],
    hatch: [8, 8, L(0, 8, 8, 0, 0.6) + L(0, 0, 8, 8, 0.6)],
    cross: [10, 10, L(2, 3, 6, 3) + L(4, 1, 4, 5) + L(7, 8, 11, 8) + L(9, 6, 9, 10) + L(-1, 8, 1, 8)],
    circles: [10, 10, C(3, 3, 1.8) + C(8, 8, 1.4)],
    triangles: [12, 10, P('M2 4 L4.5 0.5 L7 4 Z') + P('M8 9.5 L10.5 6 L13 9.5 Z') + P('M-4 9.5 L-1.5 6 L1 9.5 Z')],
    diamict: [14, 12, C(3, 3, 1.6) + L(8, 3, 12, 3) + C(10, 9, 1.1) + L(1, 9, 5, 9)],
    pellets: [8, 8, '<ellipse cx="2" cy="2" rx="1.2" ry="0.8" fill="' + INK + '" fill-opacity="0.5"/><ellipse cx="6" cy="6" rx="1.2" ry="0.8" fill="' + INK + '" fill-opacity="0.5"/>'],
    vee: [12, 10, P('M1 1 L3 4 L5 1') + P('M7 6 L9 9 L11 6')],
    wavy: [12, 6, P('M0 3 Q3 0 6 3 T12 3')]
  };

  /* Returns a <defs> string with one pattern per lithology code, plus the hiatus fills.
     prefix keeps ids unique when several charts share a page. */
  function defs(prefix, lithos, scale) {
    const tr = scale && scale !== 1 ? ` patternTransform="scale(${scale})"` : '';
    const out = lithos.map(l => {
      const t = TILES[l.pattern] || TILES.dots;
      const w = t[0] * K, h = t[1] * K;
      return `<pattern id="${prefix}p-${l.code}" patternUnits="userSpaceOnUse"${tr} width="${w}" height="${h}">` +
        `<rect width="${w}" height="${h}" fill="${l.colour}"/><g transform="scale(${K})">${t[2]}</g></pattern>`;
    });
    out.push(`<pattern id="${prefix}p-unc" patternUnits="userSpaceOnUse"${tr} width="7" height="7">` +
      `<rect width="7" height="7" fill="#F1F1F1"/>${L(0, 7, 7, 0, 0.5 * K).replace(INK, '#6B6F7E')}</pattern>`);
    out.push(`<pattern id="${prefix}p-gap" patternUnits="userSpaceOnUse"${tr} width="12" height="12">` +
      `<rect width="12" height="12" fill="#F7F7F7"/>${L(0, 12, 12, 0, 0.4 * K).replace(INK, '#A3A6B0')}</pattern>`);
    return '<defs>' + out.join('') + '</defs>';
  }

  /* Mixed rock types: diagonal stripes of the second rock across the main one, as one tile that repeats in both directions.
     The stripe covers u from 0 to SHARE, where u = x / W + y / H (mod 1). Flat: two colours. Pattern: each part keeps the
     colour and symbols of its own rock, with lines cut at the stripe's edge. */
  const SHARE = 0.36;
  function stripes(W, H, fill) {
    const s = SHARE, pg = (...p) => `<path d="M${p.map(q => q.map(v => +v.toFixed(3)).join(' ')).join('L')}Z" fill="${fill}"/>`;
    // u in [0, s] at the top-left corner, [1, 1 + s] across the middle; the rest repeats through the tile edges
    return pg([0, 0], [W * s, 0], [0, H * s]) + pg([W, 0], [W, H * s], [W * s, H], [0, H]);
  }
  // the part of a line that lies in (or out of) the stripe
  function cutLine(a, W, H, inside) {
    const [x1, y1, x2, y2] = a, u1 = x1 / W + y1 / H, u2 = x2 / W + y2 / H, ts = [0, 1];
    if (Math.abs(u2 - u1) > 1e-9) [0, SHARE, 1, 1 + SHARE, 2].forEach(b => { const q = (b - u1) / (u2 - u1); if (q > 1e-6 && q < 1 - 1e-6) ts.push(q); });
    ts.sort((p, q) => p - q);
    const out = [];
    for (let i = 0; i + 1 < ts.length; i++) {
      const m = u1 + (u2 - u1) * (ts[i] + ts[i + 1]) / 2;
      if (((m % 1 + 1) % 1 <= SHARE) === inside) out.push([x1 + (x2 - x1) * ts[i], y1 + (y2 - y1) * ts[i], x1 + (x2 - x1) * ts[i + 1], y1 + (y2 - y1) * ts[i + 1]]);
    }
    return out;
  }
  function art(l, W, H, inside) {
    // the rock's own tile, stretched slightly so a whole number of them fills W x H and the symbols repeat without a seam
    const t0 = TILES[l.pattern] || TILES.dots, nx = Math.max(1, Math.round(W / (t0[0] * K))), ny = Math.max(1, Math.round(H / (t0[1] * K)));
    const kx = W / (nx * t0[0]), ky = H / (ny * t0[1]);
    const t = TILES[l.pattern] || TILES.dots, els = t[2].match(/<[^>]+\/>/g) || [], out = [], n = v => +v.toFixed(2);
    const inBand = (x, y) => { const u = ((x / W + y / H) % 1 + 1) % 1; return inside ? u > 0.03 && u < SHARE - 0.03 : u > SHARE + 0.03 && u < 0.97; };
    for (let ox = 0; ox < W - 1e-6; ox += t[0] * kx) for (let oy = 0; oy < H - 1e-6; oy += t[1] * ky) els.forEach(e => {
      const at = k => parseFloat((e.match(new RegExp(` ${k}="([-\\d.]+)"`)) || [])[1]);
      const st = e.replace(/^<\w+/, '').replace(/ (x1|y1|x2|y2|cx|cy|rx|ry|r|d)="[^"]*"/g, '').replace(/\/>$/, '').replace(/stroke-width="([\d.]+)"/, (m, v) => `stroke-width="${v * K}"`);
      if (e.startsWith('<line')) cutLine([ox + at('x1') * kx, oy + at('y1') * ky, ox + at('x2') * kx, oy + at('y2') * ky], W, H, inside).forEach(q =>
        out.push(`<line x1="${n(q[0])}" y1="${n(q[1])}" x2="${n(q[2])}" y2="${n(q[3])}"${st}/>`));
      else if (e.startsWith('<circle') || e.startsWith('<ellipse')) {
        const x = ox + at('cx') * kx, y = oy + at('cy') * ky;
        if (inBand(x, y)) out.push(e.startsWith('<circle') ? `<circle cx="${n(x)}" cy="${n(y)}" r="${n(at('r') * K)}"${st}/>` : `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(at('rx') * K)}" ry="${n(at('ry') * K)}"${st}/>`);
      } else {
        const v = (e.match(/ d="([^"]+)"/) || [])[1].match(/-?[\d.]+/g).map(Number), xs = v.filter((q, i) => i % 2 === 0), ys = v.filter((q, i) => i % 2 === 1);
        const mx = ox + (Math.min(...xs) + Math.max(...xs)) / 2 * kx, my = oy + (Math.min(...ys) + Math.max(...ys)) / 2 * ky;
        if (!/T/.test(e) && inBand(mx, my)) {
          let i = 0;
          out.push(`<path d="${e.match(/ d="([^"]+)"/)[1].replace(/-?[\d.]+/g, q => (i++ % 2 ? n(oy + q * ky) : n(ox + q * kx)))}"${st}/>`);
        }
      }
    });
    return out.join('');
  }
  /* The tile for main rock a with stripes of rock b. pat: with symbols */
  function mix(id, a, b, pat, scale) {
    const tr = scale && scale !== 1 ? ` patternTransform="scale(${scale})"` : '';
    if (!pat) {
      const W = 13;
      return `<pattern id="${id}" patternUnits="userSpaceOnUse"${tr} width="${W}" height="${W}"><rect width="${W}" height="${W}" fill="${a.flat_colour || a.colour}"/>${stripes(W, W, b.flat_colour || b.colour)}</pattern>`;
    }
    const ta = TILES[a.pattern] || TILES.dots, w0 = ta[0] * K, h0 = ta[1] * K;
    const W = w0 * Math.max(1, Math.round(46 / w0)), H = h0 * Math.max(1, Math.round(46 / h0));
    return `<pattern id="${id}" patternUnits="userSpaceOnUse"${tr} width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${a.colour}"/>${stripes(W, H, b.colour)}${art(a, W, H, false)}${art(b, W, H, true)}</pattern>`;
  }

  window.StratPatterns = {defs, mix, ink: INK};
})();
