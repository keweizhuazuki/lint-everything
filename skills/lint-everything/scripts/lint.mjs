#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { clean, rules, version } from './catalog.mjs';
import { exampleConfig } from './config.mjs';
import { run } from './run.mjs';
import { format } from './formats.mjs';

const help = `Lint Everything v${version} — check the handoff before you ship it

Usage
  lint-everything [options] [file ... | directory ... | -]
  lint-everything --demo [--fixed]
  lint-everything --staged
  lint-everything --from data.csv --sum signups --match "Total {value}" report.md

Options
  -f, --format TYPE   text, json, github, sarif or prompt
      --strict        Fail on warnings too
      --evidence      Show selectors, numeric results and the first claim location in text or JSON
      --root DIR      Resolve inputs and rules from this directory
      --config FILE   Read JSON under the root, or - for stdin
      --no-config     Skip project config
      --from SOURCE   Check one claim in each named document, without saving a rule
      --sum COLUMN    Sum a CSV or TSV column
      --pointer PATH  Read a JSON Pointer
      --cell ADDRESS  Read a saved Excel value such as Summary!B4
      --match TEXT    Exact wording with {value} in place of the claim
      --stdin-name P  Interpret - as P (default stdin.md)
      --staged        Check the full Git index, including staged sources
      --since REF     Gate only new findings vs a complete local Git commit
      --demo          Run the built-in example with three real failures
      --fixed         Use the corrected demo
      --example       Print an example .lint-everything.json
      --rules         List built-in checks
      --explain ID    Show one rule and how to fix it
  -v, --version       Print the version
  -h, --help          Print this help

No paths scans the current directory. Exit 0 passes, 1 fails checks, 2 means
invalid input, configuration, or an incomplete scan. No file is modified.`;

const flag = { type: 'boolean' }, arg = { type: 'string' };
const options = {
  help: { ...flag, short: 'h' }, version: { ...flag, short: 'v' }, format: { ...arg, short: 'f' },
  demo: flag, fixed: flag, example: flag, strict: flag, explain: arg, rules: flag,
  from: arg, sum: arg, pointer: arg, cell: arg, match: arg, evidence: flag,
  root: arg, config: arg, 'no-config': flag, 'stdin-name': arg, staged: flag, since: arg,
};

let output;
async function main() {
  const { values: v, positionals: paths, tokens } = parseArgs({ options, allowPositionals: true, tokens: true });
  output = v.format ?? 'text';
  if (v.help) return console.log(help);
  if (v.version) return console.log(version);
  if (v.example) return console.log(JSON.stringify(exampleConfig, null, 2));
  if (v.rules) return console.log(Object.values(rules).map(r =>
    r.id.padEnd(22) + r.severity.padEnd(7) + r.message).join('\n'));
  if (v.explain !== undefined) {
    if (!Object.hasOwn(rules, v.explain)) throw new Error('Unknown rule. Use --rules to see available checks.');
    const r = rules[v.explain];
    return console.log(r.id + ' (' + r.severity + ')\n' + r.message + '\n' + r.fix);
  }
  if (!['text', 'json', 'github', 'sarif', 'prompt'].includes(output)) throw new Error('Unknown output format.');
  if (v.fixed && !v.demo) throw new Error('--fixed requires --demo.');
  if (v.demo && (paths.length || v.config || v.staged || v.since !== undefined || v.root || v['stdin-name']))
    throw new Error('--demo is self-contained. Remove file options.');
  if (v.config !== undefined && v['no-config']) throw new Error('Choose --config or --no-config.');
  if (v['stdin-name'] !== undefined && !paths.includes('-')) throw new Error('--stdin-name requires -.');
  const selectors = ['sum', 'cell', 'pointer'].filter(k => v[k] !== undefined);
  let compare;
  if (v.from !== undefined || v.match !== undefined || selectors.length) {
    const fields = tokens.filter(t => t.kind === 'option' && ['from', 'sum', 'cell', 'pointer', 'match'].includes(t.name));
    if (!v.from || v.from === '-' || !v.match || selectors.length !== 1 || fields.length !== 3)
      throw new Error('Use --from FILE, --match TEXT and exactly one of --sum, --pointer or --cell.');
    if (v.demo || v.staged || v.since !== undefined || !paths.length)
      throw new Error('--from needs one or more explicit target files or stdin. Omit --demo, --staged and --since.');
    compare = { from: v.from, match: v.match, [selectors[0]]: v[selectors[0]] };
  }
  const report = await run({
    compare, evidence: v.evidence || !!compare,
    paths, config: v.config, noConfig: v['no-config'], root: v.root, demo: v.demo, fixed: v.fixed,
    staged: v.staged, stdinName: v['stdin-name'], since: v.since, strict: v.strict,
  });
  console.log(format(report, output));
  process.exitCode = report.exitCode;
}

try { await main(); }
catch (e) {
  const error = e.code && !e.code.startsWith('ERR_PARSE_ARGS') ? 'Input error (' + e.code + '). Check paths and encoding.' : clean(e.message);
  if (output === 'json') console.log(JSON.stringify({ version, exitCode: 2, error }));
  else console.error('lint-everything — ' + error);
  process.exitCode = 2;
}
