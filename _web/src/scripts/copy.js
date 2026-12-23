document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-copy]');
  if (!b) return;
  const lbl = b.querySelector('.promo-btn');
  try { await navigator.clipboard.writeText(b.dataset.copy); } catch {
    getSelection().selectAllChildren(b.querySelector('b'));
    return;
  }
  lbl.textContent = 'Copied';
  b.classList.add('is-ok');
  clearTimeout(b.t);
  b.t = setTimeout(() => { lbl.textContent = 'Copy'; b.classList.remove('is-ok'); }, 1600);
});
