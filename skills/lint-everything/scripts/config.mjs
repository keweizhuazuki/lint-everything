import { rules, configFile } from './catalog.mjs';

const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const nonempty = x => typeof x === 'string' && !!x.trim() && x.length <= 1024;
const relative = x => nonempty(x) && !/[\\:\0\r\n]/.test(x) && !x.split('/').some(p => !p || p === '.' || p === '..');
const exact = x => relative(x) && !/[*?]/.test(x);
const validGlob = x => relative(x) && x.length <= 256 && x.split('/').every(p => p === '**' || !p.includes('**'));
const severity = x => x === 'warn' || x === 'error';
function requireValid(ok, what) {
  if (!ok) throw new Error('Invalid ' + configFile + ' — ' + what);
}
function keys(value, allowed, label) {
  requireValid(record(value), label + ' must be an object.');
  for (const key of Object.keys(value)) {
    requireValid(allowed.includes(key), label + ' has an unknown option. Expected ' + allowed.join(', ') + '.');
  }
}

export function validate(config = {}) {
  keys(config, ['$schema', 'ignore', 'rules', 'checks', 'facts'], 'config');
  const { ignore = [], rules: overrides = {}, checks = [], facts = [] } = config;
  requireValid(Array.isArray(ignore) && ignore.length <= 256 && ignore.every(validGlob),
    'ignore must be an array of relative globs. Use / separators.');
  keys(overrides, Object.keys(rules), 'rules');
  for (const [key, value] of Object.entries(overrides)) {
    requireValid(value === 'off' || severity(value), 'rules.' + key + ' needs error, warn or off.');
  }
  const ids = new Set(Object.keys(rules));
  function checkId(id, label) {
    requireValid(typeof id === 'string' && /^[a-z][a-z0-9-]{0,62}$/.test(id) && !ids.has(id),
      label + '.id must be a unique lowercase rule name.');
    ids.add(id);
  }
  requireValid(Array.isArray(checks) && checks.length <= 128, 'checks must be an array of up to 128 entries.');
  checks.forEach((check, index) => {
    const label = 'checks[' + index + ']';
    keys(check, ['id', 'files', 'forbid', 'require', 'message', 'severity'], label);
    checkId(check.id, label);
    requireValid(validGlob(check.files), label + '.files needs one relative glob.');
    const fields = ['forbid', 'require'].filter(k => Object.hasOwn(check, k));
    requireValid(fields.length === 1 && nonempty(check[fields[0]]) && !/[\r\n]/.test(check[fields[0]]),
      label + ' needs exactly one single-line literal, forbid or require.');
    requireValid(nonempty(check.message), label + ' needs a message with a repair hint.');
    requireValid(check.severity === undefined || severity(check.severity), label + '.severity needs warn or error.');
  });
  requireValid(Array.isArray(facts) && facts.length <= 128, 'facts must be an array of up to 128 entries.');
  facts.forEach((fact, index) => {
    const label = 'facts[' + index + ']';
    keys(fact, ['id', 'from', 'sum', 'pointer', 'cell', 'in', 'match'], label);
    checkId(fact.id, label);
    requireValid(exact(fact.from), label + '.from needs an exact relative file path.');
    const targets = Array.isArray(fact.in) ? fact.in : [fact.in];
    requireValid(targets.length > 0 && targets.length <= 128 && targets.every(exact) &&
      new Set(targets).size === targets.length, label + '.in needs one or more distinct target paths.');
    const fields = ['sum', 'pointer', 'cell'].filter(k => Object.hasOwn(fact, k));
    requireValid(fields.length === 1 && (
      (nonempty(fact.sum) && /\.(?:csv|tsv)$/i.test(fact.from)) ||
      (nonempty(fact.pointer) && /^\/(?:[^~]|~[01])*$/.test(fact.pointer) && /\.jsonc?$/i.test(fact.from)) ||
      (nonempty(fact.cell) && /^.+![A-Z]{1,3}[1-9]\d{0,6}$/.test(fact.cell) && /\.xlsx$/i.test(fact.from))),
    label + ' needs a CSV/TSV sum, JSON pointer or XLSX cell like Summary!B2.');
    requireValid(nonempty(fact.match) && !/[\r\n]/.test(fact.match) && fact.match.split('{value}').length === 2 &&
      fact.match.replace('{value}', '').trim().length > 0, label + '.match needs one {value} and literal context.');
  });
  return { ignore, rules: overrides, checks, facts };
}

// Wildcards work within a segment. A whole ** segment matches zero or more directories.
// No untrusted regular expressions or code execution, even from a checked-out config.
function segment(value, pattern) {
  let i = 0, j = 0, star = -1, start = 0;
  while (i < value.length) {
    if (pattern[j] === '*') { star = j++; start = i; }
    else if (pattern[j] === '?' || value[i] === pattern[j]) { i++; j++; }
    else if (star !== -1) { i = ++start; j = star + 1; }
    else return false;
  }
  return /^\**$/.test(pattern.slice(j));
}

export function glob(path, pattern) {
  const a = path.split('/'), b = pattern.split('/');
  let i = 0, j = 0, star = -1, start = 0;
  while (i < a.length) {
    if (b[j] === '**') { star = j++; start = i; }
    else if (j < b.length && segment(a[i], b[j])) { i++; j++; }
    else if (star !== -1) { i = ++start; j = star + 1; }
    else return false;
  }
  return b.slice(j).every(s => s === '**');
}

export function targetFiles(fact) {
  return Array.isArray(fact.in) ? fact.in : [fact.in];
}

export const exampleConfig = {
  checks: [{
    id: 'no-preview-host', files: 'docs/**/*.md', forbid: 'preview.internal',
    message: 'Replace the preview host with the public documentation URL.',
  }],
  facts: [{
    id: 'signup-total', from: 'signups.csv', sum: 'signups',
    in: 'launch.md', match: 'Signups: {value}',
  }],
};
