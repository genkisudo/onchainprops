import { $$ } from './dom.js';
import { bindTabs } from './tabs.js';

const parts = $$('[data-part]');
const items = () => $$('[data-rcat]:not(.tab)');
bindTabs({
  tabs: $$('.res-bar .tab'), key: 'rcat', roots: parts, items,
  apply: (k) => {
    items().forEach((c) => c.classList.toggle('is-hidden', !(k === 'all' || c.dataset.rcat === k)));
    parts.forEach((p) => p.classList.toggle('is-hidden', !p.querySelector('[data-rcat]:not(.is-hidden)')));
  },
});
