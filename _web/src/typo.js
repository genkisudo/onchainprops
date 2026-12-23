// Typography for text that comes from markdown and JSON: curly quotes, non-breaking hyphens and spaces.
// Works on HTML: tags are left alone, quote pairs may span them.
export const typo = (html) => {
  let open = false;
  return html.split(/(<[^>]+>)/).map((s, i) => (i % 2 ? s : s
    .replace(/'|&#39;/g, '’')
    .replace(/"|&quot;/g, () => ((open = !open) ? '“' : '”'))
    .replace(/(?<![\w\u2011-])([A-Za-z0-9]{1,3})-(?=\w)/g, '$1\u2011')
    .replace(/(\d%?)–(?=[$\d])/g, '$1\u2060–\u2060')
    .replace(/(?<![\w’])(a|A|an) (?=\S)/g, '$1\u00a0'))).join('');
};
