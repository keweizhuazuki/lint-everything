import { byName, clean, isOffice, isMarkdown, limits, rules, supported, version } from './catalog.mjs';
import { validate, glob } from './config.mjs';
import { jsonc, readJson, readTable } from './data.mjs';
import { readOffice } from './office.mjs';
import { officeHints } from './author.mjs';
import { compareFacts } from './facts.mjs';
import { checkFile } from './checks.mjs';
import { markExamples } from './markdown.mjs';

export { rules, supported, version, limits };
export { validate } from './config.mjs';

function prepareText(content, path, report) {
  let text;
  try {
    text = typeof content === 'string' ? content.replace(/^\ufeff/, '') :
      new TextDecoder('utf-8', { fatal: true }).decode(content);
  } catch { throw new Error('Cannot decode UTF-8 in ' + clean(path)); }
  if (text.includes('\0')) throw new Error('Binary content in ' + clean(path));
  text = text.replace(/\r\n?/g, '\n');
  const lines = text.split('\n', 250001);
  if (lines.length > 250000) throw new Error('More than 250,000 lines in ' + clean(path));
  const rows = lines.map((text, i) => ({ text, line: i + 1 }));
  const file = { path, rows };
  if (/\.(?:csv|tsv)$/i.test(path)) file.table = readTable(text, /\.csv$/i.test(path) ? ',' : '\t', report);
  if (/(?:\.(?:jsonc|code-workspace)|(?:^|\/)(?:(?:ts|js)config(?:\.[^/]+)?|\.?devcontainer|\.vscode\/[^/]+)\.json)$/i.test(path))
    file.json = readJson(jsonc(text), report);
  else if (/\.(?:json|ipynb)$/i.test(path)) file.json = readJson(text, report);
  if (/\.(?:jsonl|ndjson)$/i.test(path)) {
    for (const r of rows) if (r.text.trim()) readJson(r.text, report, r.line - 1);
  }
  return file;
}

export function parents(file) {
  const parts = file.split('/').slice(0, -1), result = [];
  do { result.push([...parts, 'package.json'].join('/')); } while (parts.pop());
  return result;
}

function addPath(paths, path) {
  paths.add(path);
  for (let at = path.lastIndexOf('/'); at > 0; at = path.lastIndexOf('/', at - 1)) paths.add(path.slice(0, at));
}

export async function scan(inputs, options = {}) {
  const config = validate(options.config);
  const catalog = new Map(Object.entries(rules));
  for (const check of config.checks) catalog.set(check.id, {
    message: check.forbid ? 'A forbidden literal was found.' : 'A required literal is missing.',
    fix: check.message, severity: check.severity ?? 'error',
  });
  const findings = [], files = new Map(), paths = new Set(), scanned = [], support = [], skipped = [];
  let bytes = 0, totalRows = 0;
  function report(path, rule, position = {}, message, extra = {}) {
    const meta = catalog.get(rule);
    const severity = Object.hasOwn(config.rules, rule) ? config.rules[rule] : meta.severity;
    if (severity === 'off') return;
    if (findings.length >= limits.findings) throw new Error('More than ' + limits.findings + ' findings. Narrow the scan.');
    const { line, column, location } = position;
    const finding = {
      rule, severity, path, ...(line && { line }), ...(column && { column }),
      ...(location && { location: clean(location) }),
      message: clean(message ?? meta.message), fix: clean(meta.fix), ...extra,
    };
    findings.push(finding);
    if (options.contexts && position.text !== undefined) options.contexts.set(finding, position.text);
  }
  for (const path of options.inventory ?? []) addPath(paths, path);
  const seen = new Set();
  for (const input of inputs) {
    const { path, content } = input;
    if (!path || typeof path !== 'string' || /[\\\0]/.test(path) ||
        path.split('/').some(part => !part || part === '.' || part === '..') || seen.has(path))
      throw new Error('Expected unique, relative paths with / separators.');
    seen.add(path);
    addPath(paths, path);
    if (config.ignore.some(p => glob(path, p)) || !supported(path)) {
      skipped.push(path);
      continue;
    }
    if (!(content instanceof Uint8Array) && typeof content !== 'string') throw new Error('Expected UTF-8 text or bytes.');
    const size = typeof content === 'string' ? new TextEncoder().encode(content).length : content.length;
    bytes += size;
    if (files.size >= limits.files || size > limits.bytes || bytes > limits.total)
      throw new Error('Scan exceeds a size limit at ' + clean(path) + '. Narrow the scan.');
    const emit = (...args) => report(path, ...args);
    let file;
    if (isOffice(path)) {
      try {
        file = { path, ...await readOffice(path, content, emit, options.inflate) };
      } catch (error) {
        if (findings.length >= limits.findings) throw error;
        emit('office-read');
        file = { path, rows: [], unreadable: true };
      }
      if (options.officeHints && !file.unreadable) options.officeHints.set(path, officeHints(file));
    } else file = prepareText(content, path, emit);
    totalRows += file.rows.length;
    if (totalRows > 1000000) throw new Error('More than 1,000,000 rows. Narrow the scan.');
    files.set(path, file);
    (input.support ? support : scanned).push(path);
  }
  const helpers = {
    exists: path => paths.has(path) || !!options.exists?.(path),
    packageFor(path) {
      for (const p of parents(path)) {
        const manifest = files.get(p);
        if (manifest) return manifest.json?.valid ? manifest.json.value : null;
      }
    },
  };
  for (const path of scanned) {
    const file = files.get(path);
    if (!file.unreadable) checkFile(file, config, helpers, (...args) => report(path, ...args));
  }
  for (const path of support) {
    if (isMarkdown(path)) markExamples(files.get(path).rows, () => {});
  }
  const facts = compareFacts(config.facts, files, report, options.evidence);
  findings.sort((a, b) => byName(a.path, b.path) || (a.line ?? 0) - (b.line ?? 0) ||
    byName(a.location ?? '', b.location ?? '') || (a.column ?? 0) - (b.column ?? 0) || byName(a.rule, b.rule));
  if (options.contexts) {
    for (const finding of findings) {
      if (finding.line && !options.contexts.has(finding)) {
        const row = files.get(finding.path)?.rows[finding.line - 1];
        if (row) options.contexts.set(finding, row.text);
      }
    }
  }
  const errors = findings.filter(f => f.severity === 'error').length;
  const warnings = findings.length - errors;
  const summary = { files: scanned.length, errors, warnings, skipped: skipped.length, support: support.length };
  return {
    version, summary, scanned: scanned.sort(), support: support.sort(), skipped: skipped.sort(), facts, findings,
    exitCode: errors || (options.strict && warnings) ? 1 : 0,
  };
}
