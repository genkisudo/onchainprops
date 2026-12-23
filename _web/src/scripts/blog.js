import { $, $$ } from './dom.js';
import { bindTabs } from './tabs.js';
import { layout, CYCLE } from './blog-layout.js';

const a = $('[data-posts="a"]'), b = $('[data-posts="b"]'), empty = $('.blog-empty');
const all = $$('.post');
bindTabs({
  tabs: $$('.blog-bar .tab'), key: 'bcat', roots: [a, b],
  items: () => [...all, empty],
  apply: (k) => {
    const on = all.filter((c) => k === 'all' || c.dataset.cat === k);
    const l = layout(on.map((c) => 'art' in c.dataset));
    all.forEach((c) => { if (!on.includes(c)) c.hidden = true; });
    on.forEach((c, i) => {
      c.hidden = false;
      c.classList.toggle('is-wide', l[i].wide);
      c.classList.toggle('is-span2', l[i].span2);
      c.classList.toggle('is-full', l[i].full);
      c.classList.toggle('is-full-t', l[i].fullT);
      (i < CYCLE ? a : b).append(c);
    });
    empty.hidden = on.length > 0;
    b.closest('section').classList.toggle('is-empty', on.length <= CYCLE);
  },
});
