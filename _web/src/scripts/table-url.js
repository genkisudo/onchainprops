// The homepage table view in the address (/?type=onchain&filter=tracked,instant&sort=price&q=propr),
// so that a filtered table can be shared and is still there after a visit to a review.
// old links keep working: ?filter=verified was the name of ?filter=tracked
const RENAMED = { verified: 'tracked' };
export const CLEAN = { cat: 'all', flags: [], sort: 'order', q: '' };

/** Reads a view from location.search. Values that the page does not offer are ignored. */
export function readView(search, { cats, flags, sorts }) {
  const p = new URLSearchParams(search), pick = (v, list, no) => (list.includes(v) ? v : no);
  return {
    cat: pick(p.get('type'), cats, CLEAN.cat),
    flags: [...new Set((p.get('filter') ?? '').split(',').map((f) => RENAMED[f] ?? f))].filter((f) => flags.includes(f)),
    sort: pick(p.get('sort'), sorts, CLEAN.sort),
    q: (p.get('q') ?? '').trim().toLowerCase().slice(0, 60),
  };
}

/** Returns the query string for a view. Other parameters (utm_source, ref) stay. */
export function writeView(search, { cat, flags, sort, q }) {
  const p = new URLSearchParams(search);
  const put = (k, v, no) => (v && v !== no ? p.set(k, v) : p.delete(k));
  put('type', cat, CLEAN.cat);
  put('filter', [...flags].join(','));
  put('sort', sort, CLEAN.sort);
  put('q', q);
  const s = p.toString().replace(/%2C/g, ',');
  return s && `?${s}`;
}
