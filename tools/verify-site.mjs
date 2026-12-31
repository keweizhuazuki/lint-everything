// Exercise the built worker via structured messages. No browser shims for the scanner.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { MessageChannel } from 'node:worker_threads';
import { version } from '../_site/engine/catalog.mjs';
import { demo } from '../_site/engine/demo.mjs';
import { labels } from '../_site/i18n.mjs';
import { scenarioURL } from '../_site/scenarios.mjs';

const html = await readFile(new URL('../_site/index.html', import.meta.url), 'utf8');
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
assert.equal(version, pkg.version);
assert.match(html, /connect-src 'none'/);
assert.doesNotMatch(html, /<(?:script|img|iframe|link)[^>]*\bsrc="https?:/);
assert.deepEqual(Object.keys(labels.en).sort(), Object.keys(labels.zh).sort());
for (const [, key] of html.matchAll(/data-t="([^"]+)"/g))
  for (const lang of ['en', 'zh']) assert.ok(labels[lang][key], 'Missing translation ' + lang + ' / ' + key);

const pages = new Set(), previews = new Set();
const base = new URL('app.mjs?extra=untrusted#fragment', pkg.homepage);
for (const lang of ['en', 'zh']) {
  for (const sample of ['report', 'scripts', 'copy']) {
    const route = scenarioURL(base, lang, sample);
    assert.equal(route.search + route.hash, '');
    assert.equal(scenarioURL(base, lang, sample, true).href, route.href + '?fixed=1');
    const local = new URL('../_site/' + route.href.slice(pkg.homepage.length) + 'index.html', import.meta.url);
    const page = await readFile(local, 'utf8');
    assert.ok(page.includes('data-example="' + sample + '"'));
    assert.ok(page.includes('property="og:url" content="' + route.href + '"'));
    const icon = page.match(/property="og:image" content="([^"]+)"/)[1];
    previews.add(icon);
    assert.ok(page.includes('lang="' + (lang === 'zh' ? 'zh-CN' : 'en') + '"'));
    assert.ok(page.includes(labels[lang][sample + 'Head'][0]));
    for (const [, file] of page.matchAll(/(?:href|src)="([^"]+\.(?:mjs|css|svg))"/g)) {
      assert.equal(new URL(file, route).href, pkg.homepage + file.split('/').pop());
    }
    pages.add(route.href);
  }
}
assert.equal(pages.size, 6);
assert.equal(previews.size, 6);
assert.throws(() => scenarioURL(base, 'zh', 'local'));
assert.throws(() => scenarioURL(base, 'en', '__proto__'));
assert.throws(() => scenarioURL(base, 'xx', 'report'));

const { port1, port2 } = new MessageChannel();
globalThis.self = port1;
let id = 0;
async function request({ files, config }, configText = JSON.stringify(config)) {
  const next = once(port2, 'message', { signal: AbortSignal.timeout(5000) });
  port2.postMessage({ id: ++id, files, configText });
  const [result] = await next;
  assert.equal(result.id, id);
  return result;
}
try {
  await import('../_site/worker.mjs');
  for (const lang of ['en', 'zh']) {
    const { report } = await request(demo(false, lang));
    assert.equal(report.exitCode, 1);
    assert.deepEqual(report.findings.map(f => f.rule), ['fact-mismatch', 'missing-link', 'ai-citation']);
    assert.equal(report.facts[0].evidence.value, '118');
    const input = demo(true, lang);
    const { report: clean } = await request(input);
    assert.equal(clean.exitCode, 0);
    assert.equal(clean.facts[0].status, 'match');
    input.files[1].content = input.files[1].content.replace('72', '62');
    const { report: changed } = await request(input);
    assert.equal(changed.findings.length, 1);
    assert.equal(changed.findings[0].expected, '108');
    assert.equal(changed.findings[0].actual, '118');
  }
  assert.match((await request(demo(true), '{"facts":[],"facts":[]}')).error, /json-duplicate/);
  assert.match((await request({ files: [{ path: 'x.bin', content: new Uint8Array() }], config: {} })).error,
    /No supported files/);
} finally {
  port1.close();
  port2.close();
  delete globalThis.self;
}
console.log('Checked six share links, translations, source changes, errors and corrected examples through the built worker.');
