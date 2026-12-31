import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';

const cli = fileURLToPath(new URL('../skills/lint-everything/scripts/lint.mjs', import.meta.url));
function workspace(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'lint-everything-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (args, input) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', input });
  const json = (...args) => {
    const result = run(['--format', 'json', ...args]);
    assert.equal(result.stderr, '');
    const report = JSON.parse(result.stdout);
    assert.equal(report.exitCode, result.status);
    return report;
  };
  const write = (file, content) => {
    mkdirSync(dirname(join(cwd, file)), { recursive: true });
    writeFileSync(join(cwd, file), content);
  };
  const git = (...args) => execFileSync('git', args, { cwd, stdio: 'pipe' });
  const commit = () => {
    git('add', '.');
    git('-c', 'user.email=tests@example.org', '-c', 'user.name=Tests', '-c', 'commit.gpgsign=false',
      'commit', '--quiet', '-m', 'Initial fixture');
  };
  return { cwd, write, run, json, git, commit };
}

test('CLI demo runs anywhere and returns useful process codes', t => {
  const { run, json } = workspace(t);
  assert.equal(json('--demo').exitCode, 1);
  assert.equal(json('--demo', '--fixed').exitCode, 0);
  assert.equal(run(['--fixed']).status, 2);
  assert.equal(run(['--bad-flag']).status, 2);
  assert.equal(run(['--explain', 'ai-link']).status, 0);
  assert.equal(run(['--explain', 'nope']).status, 2);
  assert.match(run(['--help']).stdout, /--staged/);
});

test('stdin respects virtual names and formats, with no install or local files', t => {
  const { run } = workspace(t);
  const bad = run(['--stdin-name', 'x.json', '-f', 'json', '-'], '{wrong}');
  assert.equal(bad.status, 1);
  assert.equal(JSON.parse(bad.stdout).findings[0].rule, 'json-syntax');
  assert.equal(run(['--strict', '-'], 'TBD').status, 1);
  assert.equal(run(['-'], 'TBD').status, 0);
  assert.match(run(['-f', 'github', '-'], 'TBD').stdout, /::warning/);
  assert.equal(run(['--stdin-name', 'x.md']).status, 2);
});

test('no supported inputs, missing paths and malformed config never pass', t => {
  const { write, json } = workspace(t);
  assert.equal(json().exitCode, 2);
  assert.equal(json('missing.md').exitCode, 2);
  write('draft.pdf', 'fake');
  assert.equal(json('draft.pdf').exitCode, 2);
  write('readme.md', 'Hello');
  for (const config of ['{bad}', '{"rules":{},"rules":{}}', '{"checks":"foo"}']) {
    write('.lint-everything.json', config);
    assert.equal(json().exitCode, 2);
    assert.equal(json('--no-config').exitCode, 0);
  }
});

test('a selected document discovers supporting data without scanning unrelated files', t => {
  const { write, json } = workspace(t);
  write('docs/note.md', 'Total 5\n[image](../img.png)');
  write('records.csv', 'items\n5');
  write('unrelated.json', '{bad}');
  write('img.png', 'binary');
  write('.lint-everything.json', JSON.stringify({ facts: [
    { id: 'n', from: 'records.csv', sum: 'items', in: 'docs/note.md', match: 'Total {value}' },
  ] }));
  const r = json('docs/note.md');
  assert.deepEqual(r.scanned, ['docs/note.md']);
  assert.deepEqual(r.support, ['records.csv']);
  assert.equal(r.exitCode, 0);
  assert.equal(json().exitCode, 1);
  write('records.csv', 'items\n6');
  assert.equal(json('records.csv').findings[0].rule, 'fact-mismatch');
});

test('one-off fact checks can read config from stdin without creating a project file', t => {
  const { write, run, json } = workspace(t);
  write('source.csv', 'count\n17');
  write('report.md', 'Total 18');
  const config = JSON.stringify({ facts: [
    { id: 'n', from: 'source.csv', sum: 'count', in: 'report.md', match: 'Total {value}' },
  ] });
  const result = run(['-f', 'json', '--config', '-', 'report.md'], config);
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).findings[0].expected, '17');
  assert.equal(json().exitCode, 0);
  assert.equal(run(['--config', '-', '-'], '{}').status, 2);
});

test('Git index check reads only staged bytes, including config, sources and links', t => {
  const { write, json, git } = workspace(t);
  git('init', '-q');
  write('报告 1.md', 'Total 18\n[details](short.csv)');
  write('short.csv', 'signups\n17');
  write('.lint-everything.json', JSON.stringify({ facts: [
    { id: 'n', from: 'short.csv', sum: 'signups', in: '报告 1.md', match: 'Total {value}' },
  ] }));
  git('add', '.');
  write('short.csv', 'signups\n18');
  assert.equal(json().exitCode, 0);
  assert.deepEqual(json('--staged').findings.map(f => f.rule), ['fact-mismatch']);
  git('add', '.');
  write('.lint-everything.json', '{bad}');
  write('untracked.json', '{bad}');
  assert.equal(json('--staged').exitCode, 0);
  assert.equal(json().exitCode, 2);
});

test('incremental mode handles moved lines, duplicate issues and resolved defects', t => {
  const { write, json, git, commit } = workspace(t);
  git('init', '-q');
  write('notes.md', 'Intro\nTODO assign owner\n[bad](missing.txt)');
  commit();
  write('notes.md', 'New line\nIntro\nTODO assign owner\nTODO assign owner\n[bad](missing.txt)');
  write('missing.txt', 'This time the link exists');
  const r = json('--since', 'HEAD', '--strict');
  assert.equal(r.exitCode, 1);
  assert.equal(r.findings.length, 1);
  assert.equal(r.findings[0].line, 4);
  assert.equal(r.comparison.existing, 1);
  assert.equal(r.comparison.resolved, 1);
  assert.equal(r.comparison.added, 1);
  assert.equal(json('--since', 'HEAD').exitCode, 0);
  assert.equal(json('--since', 'HEAD', '--staged', '--strict').exitCode, 0);
  assert.equal(json('--since', 'missing-ref').exitCode, 2);
  assert.equal(json('--since', 'HEAD', 'notes.md').exitCode, 2);
});

test('a source-only change can break a claim in an unchanged file', t => {
  const { write, json, git, commit } = workspace(t);
  git('init', '-q');
  write('brief.md', 'Signups: 3');
  write('raw.csv', 'value\n1\n2');
  write('.lint-everything.json', JSON.stringify({ facts: [
    { id: 'count', from: 'raw.csv', sum: 'value', in: 'brief.md', match: 'Signups: {value}' },
  ] }));
  commit();
  write('raw.csv', 'value\n1\n9');
  git('add', 'raw.csv');
  write('raw.csv', 'value\n1\n2');
  const staged = json('--staged', '--since', 'HEAD');
  assert.equal(staged.exitCode, 1);
  assert.equal(staged.findings[0].path, 'brief.md');
  assert.equal(staged.findings[0].expected, '10');
  assert.equal(json('--since', 'HEAD').exitCode, 0);
});

test('incremental mode redacts old and new line content', t => {
  const { write, json, git, commit } = workspace(t);
  git('init', '-q');
  const oldSecret = 'ghp_' + 'a'.repeat(36), newSecret = 'ghp_' + 'b'.repeat(36);
  write('key.txt', oldSecret);
  commit();
  write('key.txt', newSecret);
  const r = json('--since', 'HEAD');
  assert.equal(r.findings[0].rule, 'credential');
  assert.ok(!JSON.stringify(r).includes(newSecret) && !JSON.stringify(r).includes(oldSecret));
});

test('new broken links in unchanged Markdown count as regressions', t => {
  const { write, json, git, commit } = workspace(t);
  git('init', '-q');
  write('docs/page.md', '[example](../asset.png)');
  write('asset.png', 'dummy');
  commit();
  git('rm', '--quiet', 'asset.png');
  const r = json('--since', 'HEAD');
  assert.equal(r.findings[0].rule, 'missing-link');
  assert.equal(r.comparison.added, 1);
});

test('directory discovery respects Git ignores and runtime output directories', t => {
  const { write, json, git } = workspace(t);
  git('init', '-q');
  write('.gitignore', 'ignored/\n');
  write('ignored/a.json', '{bad}');
  write('node_modules/b.json', '{bad}');
  write('draft.md', 'Looks good');
  assert.deepEqual(json().scanned, ['draft.md']);
  assert.equal(json('ignored/a.json').exitCode, 1);
});

test('ignores directory symlinks and refuses explicit file links', { skip: process.platform === 'win32' }, t => {
  const { write, json, cwd } = workspace(t);
  write('data/file.md', 'Hello');
  symlinkSync('data/file.md', join(cwd, 'alias.md'));
  symlinkSync('data', join(cwd, 'folder'));
  assert.equal(json('alias.md').exitCode, 2);
  assert.equal(json('folder/file.md').exitCode, 2);
  assert.deepEqual(json().scanned, ['data/file.md']);
});

test('nested projects, explicit roots and spaces work together', t => {
  const { write, json, cwd } = workspace(t);
  write('a b/notes.md', 'Do not ship');
  write('a b/.lint-everything.json', JSON.stringify({ checks: [
    { id: 'draft', files: '*.md', forbid: 'Do not ship', message: 'Finish the copy' },
  ] }));
  assert.equal(json('a b').findings[0].rule, 'draft');
  assert.equal(json('--root', join(cwd, 'a b'), 'notes.md').findings[0].rule, 'draft');
});
