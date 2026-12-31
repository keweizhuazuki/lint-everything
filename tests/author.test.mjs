import assert from 'node:assert/strict';
import test from 'node:test';
import { comparisonSuggested, officeHints, selectors, selectorKind, templates, uniqueId } from '../skills/lint-everything/scripts/author.mjs';
import { scan } from '../skills/lint-everything/scripts/engine.mjs';

test('a no-config CSV and memo produce an editable, working fact', async () => {
  const input = [
    { path: '明细.csv', content: '渠道,新增\n官网,72\n应用,46\n' },
    { path: '简报.md', content: '# 周报\n\n注册总数为 128 人\n\n[渠道](明细.csv)' },
  ];
  assert.deepEqual(selectors(input[0]), ['新增']);
  assert.deepEqual(templates(input[1].content), ['注册总数为 {value} 人']);
  const config = { facts: [{
    id: uniqueId({}, 'fact'), from: input[0].path,
    [selectorKind(input[0].path)]: selectors(input[0])[0],
    in: input[1].path, match: templates(input[1].content)[0],
  }] };
  const result = await scan(input, { config });
  assert.equal(result.findings[0].expected, '118');
  assert.equal(result.findings[0].actual, '128');
  assert.equal(uniqueId(config, 'fact'), 'fact-2');
});

test('selector suggestions never contain the stored JSON values', () => {
  assert.deepEqual(selectors({ path: 'v.json', content: '{"~a/b":{"n":["private",1]}}' }), ['/~0a~1b/n/0', '/~0a~1b/n/1']);
  assert.deepEqual(selectors({ path: 'v.json', content: '{"x":"str","x":"str2"}' }), []);
});

test('offer comparisons for reports and data without interrupting a code check', () => {
  assert.equal(comparisonSuggested(['data.CSV', 'report.md']), true);
  assert.equal(comparisonSuggested(['summary.xlsx', 'slides.pptx']), true);
  assert.equal(comparisonSuggested(['stats.jsonc', 'notes.txt']), true);
  assert.equal(comparisonSuggested(['package.json', 'README.md', 'tsconfig.base.json']), false);
  assert.equal(comparisonSuggested(['data.csv', 'main.py']), false);
  assert.deepEqual(selectors({ path: 'data.jsonc', content: '{ /* amount */ "sum": 42, }' }), ['/sum']);
});

test('limit local Office suggestions to numeric addresses or single-claim templates', () => {
  const cells = new Map([['汇总!A1', 'private'], ['汇总!B1', 72], ['汇总!C1', 118]]);
  assert.deepEqual(officeHints({ cells }).choices, [
    { address: '汇总!B1', label: '72' }, { address: '汇总!C1', label: '118' },
  ]);
  const rows = ['Overview', 'Signups: 128', 'Signups: 119', 'Two figures 1 and 2'].map(text => ({ text }));
  assert.deepEqual(officeHints({ rows }).templates, ['Signups: {value}']);
  const many = new Map(Array.from({ length: 200 }, (_, i) => ['Sheet1!B' + (i + 1), i]));
  assert.equal(officeHints({ cells: many }).choices.length, 80);
});

test('do not guess multi-value, URL or Office templates', () => {
  assert.deepEqual(templates('12 to 24\nhttps://site.invalid/v1\n[site](v2)\n18'), []);
  assert.deepEqual(templates(new Uint8Array(12)), []);
  assert.deepEqual(templates('Net income: -1,234.56 USD'), ['Net income: {value} USD']);
  assert.equal(selectorKind('data.XLSX'), 'cell');
});
