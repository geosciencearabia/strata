/* The map in the map pop-up: Natural Earth country outlines (public domain, bundled in data/geo.js), the chosen country
   outlined with its areas, and a type locality pinned. Column areas are approximate.
   The whole map always fits its box. Two fingers or the wheel zoom it, a finger or the mouse moves it, and a tap picks what is
   under it. The outlines are drawn once and then only moved and scaled; the names, the pin and the scale bar stand in a layer
   of their own, so their size on the screen stays the same at every zoom. */
(function () {
  const W0 = 32, W1 = 62, S0 = 11, S1 = 41.5, KX = Math.cos(26 * Math.PI / 180);
  const SC = 20; // px per degree of latitude, before the zoom
  const VW = (W1 - W0) * KX * SC, VH = (S1 - S0) * SC;
  const X = lon => (lon - W0) * KX * SC, Y = lat => (S1 - lat) * SC;
  const ring = r => 'M' + r.map(p => X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('L') + 'Z';
  const path = polys => polys.map(poly => poly.map(ring).join('')).join('');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const I = window.StratI18n || {ar: false, font: 'Arial, Helvetica, sans-serif', _: e => e, tr: (g, e) => e, svg: x => x};
  const _ = I._, tx = t => esc(I.svg(t)), nm = c => I.tr('country', c.name);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  // the names of the small countries stand beside them, over the sea: [lon, lat, side the name runs to]
  const BESIDE = {BHR: [50.75, 26.75, 1], QAT: [51.85, 25.35, 1], KWT: [48.7, 29.3, 1], LBN: [35.25, 33.95, -1]};

  function centre(r) {
    let x = 0, y = 0;
    const n = r.length - 1;
    for (let i = 0; i < n; i++) { x += r[i][0]; y += r[i][1]; }
    return [x / n, y / n];
  }
  const subsOf = iso => { const L = ((window.STRAT_GEO || {}).subs || []).filter(s => s.iso3 === iso && s.ring); return L.length > 1 ? L : []; };
  // a point in or near a ring, all in map px
  function inside(r, x, y) {
    let on = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const xi = X(r[i][0]), yi = Y(r[i][1]), xj = X(r[j][0]), yj = Y(r[j][1]);
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) on = !on;
    }
    return on;
  }
  function away(r, x, y) {
    let d = Infinity;
    for (let i = 1; i < r.length; i++) {
      const ax = X(r[i - 1][0]), ay = Y(r[i - 1][1]), bx = X(r[i][0]) - ax, by = Y(r[i][1]) - ay, l = bx * bx + by * by;
      const t = l ? clamp(((x - ax) * bx + (y - ay) * by) / l, 0, 1) : 0;
      d = Math.min(d, Math.hypot(x - ax - t * bx, y - ay - t * by));
    }
    return d;
  }
  const inPolys = (ps, x, y) => ps.some(p => inside(p[0], x, y) && !p.slice(1).some(h => inside(h, x, y)));
  const nearPolys = (ps, x, y) => Math.min(...ps.map(p => away(p[0], x, y)));
  function box(rings) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    rings.forEach(r => r.forEach(p => { const x = clamp(X(p[0]), 0, VW), y = clamp(Y(p[1]), 0, VH); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }));
    return {x0, y0, x1, y1, w: x1 - x0, h: y1 - y0};
  }
  // a long area name on two lines, broken at the space nearest its middle
  function two(t) {
    if (t.length < 12 || !t.includes(' ')) return [t];
    let at = -1;
    for (let i = 0; i < t.length; i++) if (t[i] === ' ' && (at < 0 || Math.abs(i - t.length / 2) < Math.abs(at - t.length / 2))) at = i;
    return [t.slice(0, at), t.slice(at + 1)];
  }

  /* Draws the map in el and answers its controls. v: {iso, sub, pin}: the country and area to mark and the type locality to pin,
     each or none. o.pick(iso, order): a tap on a country or, once its areas are zoomed to, on an area; o.moved(whole): after
     every move; o.countries: their rows by code; o.pinLink(pin): the address the pin opens; o.pinLabel(pin): its name for screen readers. */
  function mount(el, v, o) {
    const G = window.STRAT_GEO, ours = G.countries.filter(c => c.ours), names = o.countries;
    let S, T, P, L = [], w = 0, h = 0, s = 1, tx0 = 0, ty0 = 0, at = 'whole', raf = 0, many = [];
    ours.forEach(c => { c.bb = c.bb || box(c.polys.map(p => p[0])); });

    const whole = () => Math.min(w / VW, h / VH);
    const most = () => whole() * 26;
    // where a country, or its areas, fill the box
    function fitOf(iso) {
      const sb = subsOf(iso), c = ours.find(q => q.iso3 === iso), b = sb.length ? box(sb.map(q => q.ring)) : c.bb;
      const m = Math.min(w, h) * 0.07, k = clamp(Math.min((w - 2 * m) / b.w, (h - 2 * m) / b.h), whole(), most());
      return {s: k, x: w / 2 - (b.x0 + b.w / 2) * k, y: h / 2 - (b.y0 + b.h / 2) * k};
    }
    // the areas can be picked once the map is zoomed to their country
    const open = () => many.length && s > whole() * 1.15 && s > fitOf(v.iso).s * 0.75;

    function place(k, x, y) {
      s = clamp(k, whole(), most());
      const mw = VW * s, mh = VH * s;
      tx0 = mw <= w + 0.5 ? (w - mw) / 2 : clamp(x, w - mw, 0);
      ty0 = mh <= h + 0.5 ? (h - mh) / 2 : clamp(y, h - mh, 0);
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); });
    }
    function paint() {
      if (!S) return;
      T.setAttribute('transform', `translate(${tx0.toFixed(2)} ${ty0.toFixed(2)}) scale(${s.toFixed(5)})`);
      const hp = S.querySelector('#maphatch');
      if (hp) hp.setAttribute('patternTransform', `rotate(45) scale(${(1 / s).toFixed(5)})`);
      const isOpen = open(), fx0 = Math.max(0, tx0), fx1 = Math.min(w, tx0 + VW * s), fy0 = Math.max(0, ty0), fy1 = Math.min(h, ty0 + VH * s);
      S.classList.toggle('open', !!isOpen);
      let pinned = null;   // where the name of the pin stands; other names make way for it
      if (P) {
        const px = tx0 + P.x * s, py = ty0 + P.y * s, end = px + P.w + 16 > fx1 - 2;
        P.g.setAttribute('display', px >= fx0 && px <= fx1 && py >= fy0 && py <= fy1 ? 'inline' : 'none');
        P.g.setAttribute('transform', `translate(${px.toFixed(1)} ${py.toFixed(1)})`);
        const over = end ? Math.min(0, px - 14 - P.w - fx0 - 2) : 0;   // no room on either side: as far in as it goes
        const l = end ? -14 - P.w - over : 14, t = over < 0 ? 16 : -13;
        P.t.setAttribute('x', l.toFixed(1)); P.t.setAttribute('y', t);
        pinned = [px + l, py + t - 11, px + l + P.w, py + t + 3];
      }
      L.forEach(b => {
        const px = tx0 + b.x * s, py = ty0 + b.y * s;
        b.on = b.when(isOpen) && px >= fx0 && px <= fx1 && py >= fy0 && py <= fy1;
        // a name near the edge of the map is moved in, so that it is read whole
        b.l = clamp(px + b.dx, fx0 + 3, Math.max(fx0 + 3, fx1 - b.w - 3)); b.t = clamp(py + b.dy, fy0 + 2, Math.max(fy0 + 2, fy1 - b.h - 2));
        if (pinned && b.l < pinned[2] && b.l + b.w > pinned[0] && b.t < pinned[3] && b.t + b.h > pinned[1]) b.on = false;
        b.g.setAttribute('display', b.on ? 'inline' : 'none');
        if (b.on) b.g.setAttribute('transform', `translate(${(b.l - b.bx).toFixed(1)} ${(b.t - b.by).toFixed(1)})`);
      });
      // the scale bar, the longest round length that takes up to a third of the map
      const km = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1].find(k => k / 111.32 * SC * s <= Math.max(60, (fx1 - fx0) / 3)) || 1, bar = km / 111.32 * SC * s;
      const sb = S.querySelector('.mscale');
      sb.setAttribute('transform', `translate(${(fx0 + 12).toFixed(1)} ${(fy1 - 14).toFixed(1)})`);
      sb.innerHTML = `<rect x="-5" y="-11" width="${(bar + 32 + String(km).length * 7).toFixed(0)}" height="20" rx="3" fill="#FFFFFF" fill-opacity="0.8"/><path d="M0 0H${bar.toFixed(1)}M0 -4V0M${bar.toFixed(1)} -4V0" stroke="#4A4F66" stroke-width="1" fill="none"/>` +
        `<text x="${(bar + 5).toFixed(1)}" y="3" font-size="11.5" fill="#4A4F66">${tx(km + _(' km', ' كم'))}</text>`;
      o.moved(s <= whole() * 1.001);
    }

    function draw() {
      const sel = ours.find(c => c.iso3 === v.iso), col = G.columns.find(c => c.iso3 === v.iso);
      many = subsOf(v.iso);
      const pick = many.find(b => b.order === v.sub) || null;
      const NS = ' vector-effect="non-scaling-stroke"', D = {countries: '', areas: ''};
      const btn = (iso, order, label) => ` data-iso="${iso}"${order ? ` data-sub="${order}"` : ''} role="button" tabindex="0" aria-label="${esc(label)}"`;
      G.countries.forEach(c => {
        const on = c === sel, n = nm(c);
        D.countries += `<path d="${path(c.polys)}" class="${c.ours ? 'mc' : 'mo'}${on ? ' on' : ''}"${NS} stroke-linejoin="round"${c.ours ? btn(c.iso3, 0, n) : ''}><title>${esc(n)}</title></path>`;
      });
      if (many.length) {
        // every area of the country, clipped to it
        D.areas += '<g clip-path="url(#mapcty)">' + many.map(b => {
          const on = b === pick;
          return `<path d="${ring(b.ring)}" class="ma${on ? ' on' : ''}"${NS} stroke-linejoin="round"${btn(v.iso, b.order, I.tr('area', b.name))}><title>${esc(I.tr('area', b.name))}</title></path>` +
            (on ? `<path d="${ring(b.ring)}" fill="url(#maphatch)" pointer-events="none"/>` : '');
        }).join('') + '</g>';
      } else if (sel && col) {
        // one column: it stands for the whole country or for the area shaded
        const d = col.area && col.ring ? ring(col.ring) : path(sel.polys);
        D.areas += `<g clip-path="url(#mapcty)" pointer-events="none"><path d="${d}" class="ma on"${NS}/><path d="${d}" fill="url(#maphatch)"/></g>`;
      }
      el.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" role="group" aria-label="${esc(sel ? _('Map of ', 'خريطة ') + nm(sel) : _('Map of the Arabian Plate area', 'خريطة منطقة الصفيحة العربية'))}" font-family="${I.font}"${I.ar ? ' direction="ltr"' : ''}>` +
        `<defs><clipPath id="mapclip"><rect width="${VW.toFixed(0)}" height="${VH.toFixed(0)}"/></clipPath>` + (sel ? `<clipPath id="mapcty"><path d="${path(sel.polys)}"/></clipPath>` : '') +
        '<pattern id="maphatch" patternUnits="userSpaceOnUse" width="5" height="5"><line x1="0" y1="0" x2="0" y2="5" stroke="#C77F12" stroke-width="1.2" stroke-opacity="0.55"/></pattern></defs>' +
        `<g class="mt"><g clip-path="url(#mapclip)"><rect width="${VW.toFixed(0)}" height="${VH.toFixed(0)}" fill="#E3ECF3"/>${D.countries}${D.areas}` +
        (sel ? `<path d="${path(sel.polys)}" fill="none" stroke="#1B1F3C" stroke-width="1.6"${NS} stroke-linejoin="round" pointer-events="none"/>` : '') +
        `</g><rect width="${VW.toFixed(0)}" height="${VH.toFixed(0)}" fill="none" stroke="#C9CCD6"${NS} pointer-events="none"/></g><g class="ml"></g><g class="mscale" pointer-events="none"></g></svg>`;
      S = el.firstChild; T = S.querySelector('.mt');
      const layer = S.querySelector('.ml');
      L = []; P = null;
      const add = (x, y, side, lines, size, col2, bold, when, iso, order) => {
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.innerHTML = lines.map((t, i) => `<text y="${(i * size * 1.15).toFixed(1)}" font-size="${size}" text-anchor="middle" fill="${col2}"${bold ? ' font-weight="bold"' : ''} paint-order="stroke" stroke="#FFFFFF" stroke-width="3" stroke-opacity="0.85" stroke-linejoin="round">${tx(t)}</text>`).join('');
        layer.appendChild(g);
        const b = g.getBBox();
        L.push({g, x, y, bx: b.x, by: b.y, w: b.width, h: b.height, dx: side > 0 ? 0 : side < 0 ? -b.width : -b.width / 2, dy: -b.height / 2, when, iso, order});
      };
      ours.forEach(c => {
        const cc = names[c.iso3], on = c === sel, be = BESIDE[c.iso3];
        if (!cc) return;
        // a name moves off a country whose areas are named
        add(X(be ? be[0] : cc.centroid_lon), Y(be ? be[1] : cc.centroid_lat), be ? be[2] : 0, [c.iso3 === 'ARE' ? _('UAE', 'الإمارات') : nm(c)], be ? 11.5 : 13, on ? '#1B1F3C' : '#585D70', on,
          isOpen => !(on && (isOpen || pick)), c.iso3, 0);
      });
      many.forEach(b => {
        const [lon, lat] = centre(b.ring);
        add(X(lon), Y(lat), 0, two(I.tr('area', b.name)), 12.5, b === pick ? '#8A5408' : '#3A3F56', b === pick, isOpen => isOpen || b === pick, v.iso, b.order);
      });
      if (v.pin && v.pin.lat != null && v.pin.lon != null) {
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'), name = String(v.pin.place || '');
        g.innerHTML = `<a class="mpin" href="${esc(o.pinLink(v.pin))}" target="_blank" rel="noopener" aria-label="${esc(o.pinLabel(v.pin))}"><title>${esc(o.pinLabel(v.pin))}</title><circle cy="-13" r="22" fill="#FFFFFF" fill-opacity="0"/>` +
          `<path d="M0 0C-2 -6 -9 -10 -9 -17A9 9 0 1 1 9 -17C9 -10 2 -6 0 0Z" fill="#C0392B" stroke="#FFFFFF" stroke-width="1.8"/><circle cy="-17" r="3.4" fill="#FFFFFF"/>` +
          `<text font-size="12.5" font-weight="bold" fill="#8E2A1F" paint-order="stroke" stroke="#FFFFFF" stroke-width="3.5" direction="ltr">${esc(name.length > 30 ? name.slice(0, 29).trim() + '…' : name)}</text></a>`;
        layer.appendChild(g);
        const t = g.querySelector('text');
        P = {g, t, x: X(v.pin.lon), y: Y(v.pin.lat), w: t.getBBox().width};
      }
    }

    // the view it is at when the box changes size: the whole map, a country, or the same place in the middle
    function size() {
      const r = el.getBoundingClientRect(), w1 = Math.round(el.clientWidth || r.width), h1 = Math.round(el.clientHeight || r.height);
      if (!w1 || !h1 || (w1 === w && h1 === h)) return;
      const cx = (w / 2 - tx0) / s, cy = (h / 2 - ty0) / s, rel = w ? s / whole() : 1;
      w = w1; h = h1;
      cancelAnimationFrame(anim);
      if (at === 'whole') place(whole(), 0, 0);
      else if (at) { const f = fitOf(at); place(f.s, f.x, f.y); }
      else { const k = whole() * rel; place(k, w / 2 - cx * k, h / 2 - cy * k); }
    }
    let anim = 0;
    function glide(f) {
      cancelAnimationFrame(anim);
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return place(f.s, f.x, f.y);
      // the middle of the box moves in a straight line while the scale changes evenly
      const s0 = s, a = [(w / 2 - tx0) / s, (h / 2 - ty0) / s], b = [(w / 2 - f.x) / f.s, (h / 2 - f.y) / f.s], t0 = performance.now(), q = f.s / s0;
      const step = now => {
        const t = Math.min(1, Math.max(0, now - t0) / 280), e = 1 - Math.pow(1 - t, 3), k = s0 * Math.pow(q, e);
        const m = Math.abs(q - 1) < 1e-3 ? e : (1 - 1 / Math.pow(q, e)) / (1 - 1 / q);
        place(k, w / 2 - (a[0] + (b[0] - a[0]) * m) * k, h / 2 - (a[1] + (b[1] - a[1]) * m) * k);
        if (t < 1) anim = requestAnimationFrame(step); else place(f.s, f.x, f.y);
      };
      anim = requestAnimationFrame(step);
    }
    function zoomAt(k, x, y, x1, y1) {
      cancelAnimationFrame(anim);
      k = clamp(k, whole(), most());
      const mx = (x - tx0) / s, my = (y - ty0) / s;
      at = k <= whole() * 1.001 ? 'whole' : null;
      place(k, x1 - mx * k, y1 - my * k);
    }

    // what a tap at x, y picks: a name first, then the area or country under it, then a small one close by
    function hit(x, y, slack) {
      const on = L.filter(b => b.on && x >= b.l - 5 && x <= b.l + b.w + 5 && y >= b.t - 5 && y <= b.t + b.h + 5)
        .sort((a, b) => Math.hypot(a.l + a.w / 2 - x, a.t + a.h / 2 - y) - Math.hypot(b.l + b.w / 2 - x, b.t + b.h / 2 - y))[0];
      if (on) return [on.iso, on.order];
      const mx = (x - tx0) / s, my = (y - ty0) / s, d = slack / s;
      if (mx < 0 || my < 0 || mx > VW || my > VH) return null;
      const under = ours.find(c => inPolys(c.polys, mx, my));
      if (open() && (!under || under.iso3 === v.iso)) {
        const a = under && many.slice().reverse().find(b => inside(b.ring, mx, my));
        if (a) return [v.iso, a.order];
        const n = many.map(b => [inside(b.ring, mx, my) ? 0 : away(b.ring, mx, my), b]).sort((p, q) => p[0] - q[0])[0];
        if (n[0] <= d) return [v.iso, n[1].order];
        if (under) return null;   // in the country but in none of its areas
      }
      // finger room around the countries that are tiny on the screen, less of it where the tap is inside a large one
      const tiny = c => Math.max(c.bb.w, c.bb.h) * s < 28;
      if (under && Math.max(under.bb.w, under.bb.h) * s < 100) return [under.iso3, 0];
      const small = ours.filter(tiny).map(c => [nearPolys(c.polys, mx, my), c]).sort((p, q) => p[0] - q[0])[0];
      if (small && small[0] <= (under ? d * 0.6 : d)) return [small[1].iso3, 0];
      if (under) return [under.iso3, 0];
      const near = ours.map(c => [nearPolys(c.polys, mx, my), c]).sort((p, q) => p[0] - q[0])[0];
      return near[0] <= d ? [near[1].iso3, 0] : null;
    }

    const pts = new Map();
    let moved = false, g0 = null, touch = false;
    const pos = e => { const r = el.getBoundingClientRect(); return {x: e.clientX - r.left, y: e.clientY - r.top}; };
    const begin = () => { const [a, b] = [...pts.values()]; g0 = b ? {d: Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, s} : {x: a.x, y: a.y, s}; };
    const down = e => {
      if (e.button || !S) return;
      if (!pts.size) moved = false;
      touch = e.pointerType !== 'mouse';
      if (pts.size >= 2) return;
      pts.set(e.pointerId, pos(e));
      if (pts.size === 2) moved = true;
      begin();
    };
    const move = e => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, pos(e));
      const [a, b] = [...pts.values()];
      if (b) {
        const c = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}, d = Math.hypot(a.x - b.x, a.y - b.y);
        zoomAt(s * d / g0.d, g0.x, g0.y, c.x, c.y);
        g0 = {d: Math.max(12, d), x: c.x, y: c.y};
      } else {
        if (!moved && Math.hypot(a.x - g0.x, a.y - g0.y) < (touch ? 9 : 4)) return;
        if (!moved) { moved = true; try { el.setPointerCapture(e.pointerId); } catch (x) { /* already lifted */ } }
        zoomAt(s, g0.x, g0.y, a.x, a.y);
        g0 = {x: a.x, y: a.y};
      }
    };
    const up = e => { if (pts.delete(e.pointerId) && pts.size) begin(); };
    const wheel = e => {
      e.preventDefault();
      const p = pos(e), dy = clamp(e.deltaMode ? e.deltaY * 16 : e.deltaY, -60, 60);
      zoomAt(s * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.004)), p.x, p.y, p.x, p.y);
    };
    const click = e => {
      if (moved) { e.preventDefault(); return; }   // the end of a drag, also one that began on the pin
      if (e.target.closest('a')) return;
      const p = pos(e), k = hit(p.x, p.y, touch ? 14 : 3);
      if (k) o.pick(k[0], k[1]);
    };
    const key = e => {
      const t = e.target.closest && e.target.closest('[data-iso]');
      if (!t || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      o.pick(t.dataset.iso, +t.dataset.sub || 0);
      // drawn anew with the areas of the country: the keyboard goes on from the first of them
      const n = S && S.querySelector('[data-sub]');
      if (n && !el.contains(document.activeElement)) n.focus({preventScroll: true});
    };
    const drag = e => e.preventDefault();
    // Safari on a Mac sends a trackpad pinch as a gesture of its own; on an iPhone it comes along with the fingers handled above
    let g1 = null;
    const gest = e => { e.preventDefault(); if (e.type === 'gesturestart') g1 = pts.size ? null : s; else if (g1 && !pts.size) { const p = pos(e); zoomAt(g1 * e.scale, p.x, p.y, p.x, p.y); } };
    const H = [['gesturestart', gest], ['gesturechange', gest], ['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['click', click], ['keydown', key], ['dragstart', drag]];
    H.forEach(([n, f]) => el.addEventListener(n, f));
    el.addEventListener('wheel', wheel, {passive: false});
    const ro = new ResizeObserver(size);

    draw(); size(); paint();
    ro.observe(el);
    return {
      // mark another country or area, or none, where the map is
      set(n) { v = Object.assign({}, v, n); draw(); paint(); },
      // zoom to a country's areas
      to(iso) { at = iso; glide(fitOf(iso)); },
      whole() { at = 'whole'; glide({s: whole(), x: (w - VW * whole()) / 2, y: (h - VH * whole()) / 2}); },
      off() { ro.disconnect(); cancelAnimationFrame(anim); cancelAnimationFrame(raf); H.forEach(([n, f]) => el.removeEventListener(n, f)); el.removeEventListener('wheel', wheel); S = null; el.innerHTML = ''; }
    };
  }

  window.StratMap = {mount, areas: iso => subsOf(iso).length};
})();
