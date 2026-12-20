/* Under review: the strip's height moves the top bar and the chart down, and the notice
   covers the site on every visit until it is closed. */
(function () {
  const strip = document.getElementById('review'), box = document.getElementById('notice'), ok = document.getElementById('notice-ok');
  const fit = () => document.documentElement.style.setProperty('--warnH', (strip ? strip.offsetHeight : 0) + 'px');
  fit();
  if (strip && window.ResizeObserver) new ResizeObserver(fit).observe(strip);
  window.addEventListener('resize', fit);
  if (!box) return;
  document.body.classList.add('noticed');
  const close = () => { box.hidden = true; document.body.classList.remove('noticed'); document.removeEventListener('keydown', key, true); document.dispatchEvent(new Event('notice-closed')); };
  const key = e => {
    if (box.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Tab') { e.preventDefault(); ok.focus(); }
    else if (e.target !== ok) e.stopPropagation();
  };
  document.addEventListener('keydown', key, true);
  ok.addEventListener('click', close);
  setTimeout(() => ok.focus(), 0);
})();

/* The browser's right-click menu gives way to a short copyright note in the language in use;
   form fields keep their own menu so typing and pasting still work. */
(function () {
  const note = document.getElementById('cnote');
  if (!note) return;
  const hide = () => { note.hidden = true; };
  document.addEventListener('contextmenu', e => {
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    e.preventDefault();
    note.hidden = false;
    const w = note.offsetWidth, h = note.offsetHeight;
    note.style.left = Math.max(8, Math.min(innerWidth - w - 8, e.clientX + 4)) + 'px';
    note.style.top = Math.max(8, Math.min(innerHeight - h - 8, e.clientY + 4)) + 'px';
  });
  document.addEventListener('pointerdown', e => { if (!note.hidden && e.target !== note) hide(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); }, true);
  window.addEventListener('scroll', hide, true);
  window.addEventListener('resize', hide);
  window.addEventListener('blur', hide);
})();
