import test from 'node:test';
import assert from 'node:assert/strict';
import { scan, rules } from '../skills/lint-everything/scripts/engine.mjs';
import { demo } from '../skills/lint-everything/scripts/demo.mjs';
import { glob, validate } from '../skills/lint-everything/scripts/config.mjs';
import { format } from '../skills/lint-everything/scripts/formats.mjs';

const check = (input, config, options) => scan(Object.entries(input).map(([path, content]) => ({ path, content })), { config, ...options });
const ids = report => report.findings.map(f => f.rule);
const fixture = { id: 'total', from: 'rows.csv', sum: 'count', in: 'memo.md', match: 'Count: {value}' };
const claim = (text, csv = 'count\n72\n46', fact = {}) =>
  check({ 'memo.md': text, 'rows.csv': csv }, { facts: [{ ...fixture, ...fact }] });

for (const language of ['en', 'zh']) {
  test('demo uses real inputs and clears all three findings in ' + language, async () => {
    const before = demo(false, language), after = demo(true, language);
    const a = await scan(before.files, before), b = await scan(after.files, after);
    assert.deepEqual(ids(a), ['fact-mismatch', 'missing-link', 'ai-citation']);
    assert.equal(a.findings[0].expected, '118');
    assert.equal(a.findings[0].actual, '128');
    assert.equal(a.findings[0].line, 3);
    assert.equal(a.exitCode, 1);
    assert.equal(b.exitCode, 0);
    assert.equal(b.facts[0].status, 'match');
  });
}

test('checks every occurrence of an exact label', async () => {
  const report = await claim('Count: 118\nCount: 128 and Count: 13');
  assert.deepEqual(ids(report), ['fact-mismatch', 'fact-mismatch']);
  assert.deepEqual(report.findings.map(f => f.column), [8, 23]);
  assert.equal(report.facts[0].count, 3);
});

test('CSV math keeps precision, signs, zeros, thousands and quoted newlines', async () => {
  const csv = '\ufefflabel,count\r\n"first\n""quoted""","1,000.10"\r\nsecond,-999.80\r\n';
  assert.equal((await claim('Count: +0.300', csv)).exitCode, 0);
  assert.equal((await claim('Count: 0.3', 'count\n0.1\n0.2')).exitCode, 0);
  assert.equal((await claim('Count: 0', 'count\n1\n-1')).exitCode, 0);
  assert.equal((await claim('Count: 9,007,199,254,740,993', 'count\n9007199254740992\n1')).exitCode, 0);
});

test('missing or ambiguous sources cannot silently verify a claim', async () => {
  for (const csv of ['count\n2\n?\n', 'x\n2', 'count\n', 'count,count\n1,1', 'count\n2,3']) {
    const report = await claim('Count: 2', csv);
    assert.ok(ids(report).includes('fact-source'));
    assert.equal(report.exitCode, 1);
  }
  const missing = await check({ 'memo.md': 'Count: 2' }, { facts: [fixture] });
  assert.deepEqual(ids(missing), ['fact-source']);
  const target = await check({ 'rows.csv': 'count\n2' }, { facts: [fixture] });
  assert.deepEqual(ids(target), ['fact-missing']);
  assert.deepEqual(ids(await claim('~~~\nCount: 118\n~~~')), ['fact-missing']);
});

test('prefixes and suffixes including Chinese units', async () => {
  assert.equal((await claim('合计 118 人', undefined, { match: '合计 {value} 人' })).exitCode, 0);
  const r = await claim('本月 119 位', undefined, { match: '{value} 位' });
  assert.equal(r.findings[0].actual, '119');
  assert.deepEqual(ids(await claim('Count: 118 people', undefined, { match: 'Count: {value} seats' })), ['fact-missing']);
});

test('numeric labels reject unit changes, incomplete repeats and partial values', async () => {
  for (const text of ['118k', '118%', '118e2', '118.2', '118万', 'N/A', '']) {
    const r = await claim('Count: 118\nCount: ' + text);
    assert.equal(r.exitCode, 1, text);
    assert.equal(r.facts[0].count, 2);
  }
  assert.equal((await claim('Count: 118%', undefined, { match: 'Count: {value}%' })).exitCode, 0);
  assert.equal((await claim('Count: −1', 'count\n-1')).exitCode, 0);
});

test('a version in a repeated claim cannot match a longer version by prefix', async () => {
  const facts = [{ id: 'v', from: 'version.json', pointer: '/v', in: 'guide.md', match: 'Version {value}' }];
  const r = await check({ 'version.json': '{"v":"1.2"}', 'guide.md': 'Version 1.2\nVersion 1.20' }, { facts });
  assert.deepEqual(ids(r), ['fact-mismatch']);
  assert.equal(r.findings[0].line, 2);
});

test('JSON pointers resolve escaped keys, distinguish wrong strings, and redact values', async () => {
  const source = { 'x.json': '{"a/b":{"~key":["private-string",42]}}' };
  const facts = [{ id: 'sku', from: 'x.json', pointer: '/a~1b/~0key/0', in: 'post.md', match: 'SKU {value}' }];
  assert.equal((await check({ ...source, 'post.md': 'SKU private-string' }, { facts })).exitCode, 0);
  const r = await check({ ...source, 'post.md': 'SKU another-secret' }, { facts });
  assert.deepEqual(ids(r), ['fact-mismatch']);
  assert.doesNotMatch(JSON.stringify(r), /private-string|another-secret/);
  facts[0].pointer = '/a~1b/~0key/1';
  assert.equal((await check({ ...source, 'post.md': 'SKU 42' }, { facts })).exitCode, 0);
  facts[0].pointer = '/constructor';
  assert.deepEqual(ids(await check(source, { facts })), ['fact-source']);
});

test('JSON duplicate detection respects object boundaries and escaped keys', async () => {
  const input = '{"a":{"a":0},"b":[{"a":3}, {"a":4}],\n "\\u0061": 1}';
  const report = await check({ 'data.json': input, 'data.jsonl': '{"a":1}\n{\n' });
  assert.deepEqual(ids(report), ['json-duplicate', 'json-syntax']);
  assert.deepEqual(report.findings.map(f => f.line), [2, 2]);
  assert.equal(report.findings[0].column, 2);
});

test('invalid JSON is never echoed', async () => {
  const report = await check({ 'a.json': '{secret-value}' });
  assert.deepEqual(ids(report), ['json-syntax']);
  assert.doesNotMatch(JSON.stringify(report), /secret-value/);
});

test('delimited rows report physical positions and spreadsheet values', async () => {
  const r = await check({ 'a.tsv': 'a\tb\n"multi\nline"\t"fine"\nbad\nlast\t#DIV/0!\n', 'b.csv': 'x\n"unfinished' });
  assert.deepEqual(ids(r), ['csv-width', 'spreadsheet-error', 'csv-syntax']);
  assert.deepEqual(r.findings.map(f => f.line), [4, 5, 2]);
});

test('Markdown ignores examples, resolves relative assets, leaves network links alone', async () => {
  const md = [
    '`[inline](absent)` and [doc](../docs/info.md?x=3#part)',
    '````js', '```', '[skip](gone)', '````',
    '![photo](img/a%20b.png "Sample") [link](https://example.org/x) [local](./a(b).txt)',
    '[file]: <dir/two words.txt>',
    '[ref][file] [data](#top) [mail](mailto:a@example.org)',
  ].join('\n');
  const r = await check({ 'docs/info.md': md }, {}, { inventory: ['docs/img/a b.png', 'docs/a(b).txt', 'docs/dir/two words.txt'] });
  assert.deepEqual(ids(r), []);
});

test('Markdown reports broken paths, citations, footnotes, upload links, empty links and fences', async () => {
  const md = ['[missing](z.pdf)', 'Ref [^one] [^two]', '[^one]: Included', '[todo](#)', '```'].join('\n');
  const r = await check({ 'a.md': md, 'b.txt': 'sandbox:' + '/mnt/' + 'data/a\nturn' + '3search4\n待补充' });
  assert.deepEqual(ids(r), ['missing-link', 'missing-note', 'placeholder', 'empty-link', 'open-fence', 'ai-link', 'ai-citation', 'placeholder']);
});

test('package-aware command checks stop at the nearest manifest', async () => {
  const r = await check({
    'package.json': '{"scripts":{"build":"x"}}',
    'ui/package.json': '{"scripts":{"dev":"x"}}',
    'ui/docs/start.md': '`npm run dev`\n`npm run build`\n`npm run unused --if-present`',
    'README.md': '```sh\nnpm run build\n```',
  });
  assert.deepEqual(ids(r), ['missing-script']);
  assert.equal(r.findings[0].line, 2);
  assert.equal(r.findings[0].path, 'ui/docs/start.md');
});

test('a skill needs a matching folder and description', async () => {
  const r = await check({
    'good/SKILL.md': '---\nname: good\ndescription: >-\n  check a folder\n---',
    'bad/SKILL.md': '---\nname: wrong\n---',
  });
  assert.deepEqual(ids(r), ['skill-metadata', 'skill-metadata']);
});

test('omissions, conflict markers and test focus produce actionable findings', async () => {
  const r = await check({ 'a.js': ['// ... existing code ...', '<<<<<<< branch', 'test' + '.only("x", fn)', '// describe' + '.only()'].join('\n') });
  assert.deepEqual(ids(r), ['omitted-code', 'merge-conflict', 'focused-test']);
  assert.ok(r.findings.every(f => f.message && f.fix && rules[f.rule]));
});

test('token values stay out of every report format', async () => {
  const secret = 'ghp_' + 'a'.repeat(36);
  const r = await check({ 'main.py': 'key = "' + secret + '"' });
  assert.deepEqual(ids(r), ['credential']);
  for (const f of ['text', 'json', 'prompt', 'github', 'sarif']) assert.ok(!format(r, f).includes(secret));
});

test('warning policy and custom literal rules can be scoped per project', async () => {
  const input = { 'notes.md': 'TBD', 'docs/a.md': 'preview.local', 'other.md': 'preview.local' };
  const config = { rules: { placeholder: 'off' }, checks: [
    { id: 'no-preview', files: 'docs/**/*.md', forbid: 'preview.local', message: 'Use public links.', severity: 'warn' },
    { id: 'need-support', files: 'docs/*.md', require: 'Support', message: 'Include contact details.', severity: 'warn' },
  ] };
  const normal = await check(input, config);
  assert.equal(normal.exitCode, 0);
  assert.deepEqual(ids(normal), ['need-support', 'no-preview']);
  assert.equal((await check(input, config, { strict: true })).exitCode, 1);
  assert.equal((await check(input, { ...config, ignore: ['docs/**'] })).summary.skipped, 1);
});

test('path globs support zero or multiple folders without interpreting regex syntax', () => {
  for (const name of ['a.md', 'docs/a.md', 'docs/zh/a.md']) assert.ok(glob(name, '**/?.md'));
  assert.ok(!glob('docs/sub/a.md', 'docs/*.md'));
  assert.ok(glob('a+b.txt', 'a+b.*'));
  assert.ok(!glob('b.txt', 'a+b.*'));
});

test('invalid config fails closed', () => {
  for (const config of [
    null, { ignore: ['../**'] }, { typo: true }, { rules: { madeup: 'error' } },
    { checks: [{ id: 'x', files: '**', forbid: '', message: 'x' }] },
    { facts: [{ ...fixture, match: '{value}' }] },
    { facts: [{ ...fixture, pointer: '/x' }] },
    { facts: [fixture, fixture] },
  ]) assert.throws(() => validate(config), /Invalid/);
});

test('SARIF paths and workflow command properties are escaped', async () => {
  const r = await check({ 'weird/a,b:100% hello.md': 'TODO' });
  const sarif = JSON.parse(format(r, 'sarif'));
  assert.equal(sarif.version, '2.1.0');
  assert.equal(sarif.runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri, 'weird/a%2Cb%3A100%25%20hello.md');
  assert.match(format(r, 'github'), /^::warning file=weird\/a%2Cb%3A100%25 /);
});

test('rejects duplicate virtual paths, unsafe inputs and binary text', async () => {
  await assert.rejects(scan([{ path: 'x.md', content: '' }, { path: 'x.md', content: '' }]));
  await assert.rejects(check({ '../out.md': 'x' }));
  await assert.rejects(check({ 'broken.md': new Uint8Array([255, 0]) }));
  await assert.rejects(check({ 'broken.md': 'x\0y' }));
});
