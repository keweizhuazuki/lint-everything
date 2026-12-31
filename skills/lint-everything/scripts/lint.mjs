#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { inflateRawSync } from 'node:zlib';
import { clean, rules, version } from './catalog.mjs';
import { exampleConfig } from './config.mjs';
import { demo } from './demo.mjs';
import { scan } from './engine.mjs';
import { format } from './formats.mjs';
import { workspace } from './workspace.mjs';

const help = `Lint Everything v${version} — check the handoff before you ship it

Usage
  lint-everything [options] [file ... | directory ... | -]
  lint-everything --demo [--fixed]
  lint-everything --staged

Options
  -f, --format TYPE   text, json, github, sarif or prompt
      --strict        Fail on warnings too
      --root DIR      Resolve inputs and rules from this directory
      --config FILE   Read JSON under the root, or - for stdin
      --no-config     Skip project config
      --stdin-name P  Interpret - as P (default stdin.md)
      --staged        Check the full Git index, including staged sources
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
  root: arg, config: arg, 'no-config': flag, 'stdin-name': arg, staged: flag,
};

let output;
async function main() {
  const { values: v, positionals: paths } = parseArgs({ options, allowPositionals: true });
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
  if (v.demo && (paths.length || v.config || v.staged || v.root || v['stdin-name']))
    throw new Error('--demo is self-contained. Remove file options.');
  if (v.config !== undefined && v['no-config']) throw new Error('Choose --config or --no-config.');
  if (v['stdin-name'] !== undefined && !paths.includes('-')) throw new Error('--stdin-name requires -.');
  const input = v.demo ? demo(v.fixed) : workspace({
    paths, config: v.config, noConfig: v['no-config'], root: v.root,
    staged: v.staged, stdinName: v['stdin-name'],
  });
  const report = await scan(input.files, {
    config: input.config, strict: v.strict, exists: input.exists,
    inflate: (bytes, size) => inflateRawSync(bytes, { maxOutputLength: Math.max(1, size) }),
  });
  if (input.ignored?.length) {
    report.skipped = [...new Set([...report.skipped, ...input.ignored])].sort();
    report.summary.skipped = report.skipped.length;
  }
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
