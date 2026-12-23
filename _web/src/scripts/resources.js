import { $, $$, EASE } from './dom.js';
import { bindTabs } from './tabs.js';

const grid = $('.res-grid');
bindTabs({
  tabs: $$('.res-bar .tab'), key: 'rcat', roots: [grid],
  items: () => $$('[data-rcat]', grid),
  apply: (k) => {
    $$('[data-rcat]', grid).forEach((c) => c.classList.toggle('is-hidden', !(k === 'all' || c.dataset.rcat === k)));
    grid.classList.toggle('is-limited', k === 'all' && !$('.resources').classList.contains('is-all'));
  },
});
$('[data-res-all]').addEventListener('click', () => {
  $('.resources').classList.add('is-all');
  grid.classList.remove('is-limited');
  $$('.card.is-extra-m', grid).forEach((c, i) => c.animate?.([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 350, delay: i * 30, easing: EASE, fill: 'backwards' }));
});
