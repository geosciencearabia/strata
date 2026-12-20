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
  const close = () => { box.hidden = true; document.body.classList.remove('noticed'); document.removeEventListener('keydown', key, true); };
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
