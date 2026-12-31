const routes = { report: '', scripts: 'readme/', copy: 'draft/' };

export function scenarioURL(base, lang, sample, fixed = false) {
  if (!['en', 'zh'].includes(lang) || !Object.hasOwn(routes, sample))
    throw new Error('Only built-in scenarios have a share link.');
  const url = new URL('./' + (lang === 'zh' ? 'zh/' : '') + routes[sample], base);
  if (fixed) url.searchParams.set('fixed', '1');
  return url;
}
