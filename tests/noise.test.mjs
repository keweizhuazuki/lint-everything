import test from 'node:test';
import assert from 'node:assert/strict';
import { scan } from '../skills/lint-everything/scripts/engine.mjs';
import { jsonc } from '../skills/lint-everything/scripts/data.mjs';

const lint = async (path, content) => (await scan([{ path, content }])).findings;

test('JSONC accepts comments and trailing commas only in opted-in formats', async () => {
  const text = '{\n // rationale\n "url": "https://host/a/*/b", /* comment */\n"list":["a", "b", /*last*/ ],\n}';
  for (const path of ['tsconfig.json', 'packages/x/jsconfig.build.json', '.devcontainer/devcontainer.json',
    '.vscode/launch.json', 'local.jsonc', 'my.code-workspace']) assert.deepEqual(await lint(path, text), []);
  for (const path of ['package.json', 'foo.json', 'export.jsonl']) assert.equal((await lint(path, text))[0].rule, 'json-syntax');
  assert.deepEqual(JSON.parse(jsonc(text)), { url: 'https://host/a/*/b', list: ['a', 'b'] });
});

test('JSONC preserves positions and still rejects broken records and comments', async () => {
  const text = '{/*\n  rationale\n */"x":1, /* ok */"x":2,}';
  const [f] = await lint('tsconfig.json', text);
  assert.equal(f.rule, 'json-duplicate');
  assert.equal(f.line, 3);
  assert.equal(f.column, text.split('\n')[2].lastIndexOf('"x"') + 1);
  for (const content of ['{,}', '[,]', '[2,,]', '{"x":}', '{"x":1}/*unfinished', '{"url":"unterminated', '{"x":1,,}'])
    assert.equal((await lint('data.jsonc', content))[0].rule, 'json-syntax');
});

test('real link labels beginning with action verbs are not draft fields', async () => {
  for (const line of [
    '[Add support for Spanish](https://example.org/1)',
    '[Your changes][changes]',
    '[Add documentation]: https://example.org/2',
  ]) assert.deepEqual(await lint('CHANGELOG.md', line), []);
  for (const line of ['[Your name]', '[Insert chart here]', 'Please [add date] before sending'])
    assert.deepEqual((await lint('brief.md', line)).map(f => f.rule), ['placeholder']);
});
