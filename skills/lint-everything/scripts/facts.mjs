import { decimal, display, pointer, sum } from './data.mjs';
import { targetFiles } from './config.mjs';
import { clean } from './catalog.mjs';

function resolveSource(fact, file) {
  if (!file) return;
  if (fact.sum) {
    const value = sum(file.table, fact.sum);
    return value === undefined ? undefined : { value, numeric: true };
  }
  const value = fact.cell ? file.cells?.get(fact.cell) :
    file.json?.valid ? pointer(file.json.value, fact.pointer) : undefined;
  if (typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER) {
    const parsed = decimal(value);
    if (parsed) return { value: display(parsed), numeric: true };
  }
  if (typeof value === 'string' && value.trim() && value.length <= 256 && !/[\r\n]/.test(value)) {
    return { value, numeric: false };
  }
}

// A claim has exact, case-sensitive context. Never accept a partial version or
// silently interpret a unit suffix (e.g. "1.2M") as the bare number "1.2".
const afterValue = /^(?:[\p{L}\p{N}_%-]|[.,]\d)/u;
const beforeValue = /(?:[\p{L}\p{N}_.,+-])$/u;
function* claims(text, left, right, numeric, expected) {
  if (left) {
    let next = 0;
    while ((next = text.indexOf(left, next)) !== -1) {
      const at = next + left.length;
      next = at;
      const rest = text.slice(at, at + 1300);
      const token = numeric ? /^[+\u2212-]?\d+(?:,\d+)*(?:\.\d+)?/.exec(rest)?.[0] :
        rest.startsWith(expected) ? expected : undefined;
      if (right) {
        if (token && rest.startsWith(right, token.length)) {
          yield { actual: token, at };
        } else {
          const end = rest.indexOf(right);
          // A differently worded metric isn't part of this template.
          if (end < 0 || end > 256 || rest.slice(0, end).includes(left)) continue;
          yield { actual: rest.slice(0, end), at };
        }
      } else {
        const partial = !token || afterValue.test(rest.slice(token.length));
        yield { actual: partial ? null : token, at };
      }
    }
    return;
  }
  let end = 0;
  while ((end = text.indexOf(right, end)) !== -1) {
    const before = text.slice(Math.max(0, end - 258), end);
    const token = numeric ? /[+\u2212-]?\d+(?:,\d+)*(?:\.\d+)?$/.exec(before)?.[0] :
      before.endsWith(expected) ? expected : /\S{1,256}$/.exec(before)?.[0];
    if (token) {
      const partial = beforeValue.test(before.slice(0, -token.length));
      yield { actual: partial ? null : token, at: end - token.length };
    }
    end += right.length;
  }
}

// Opt-in details for auditing a comparison. Never include prose or string values.
function proof(fact, source, file) {
  const kind = fact.sum ? 'sum' : fact.cell ? 'cell' : 'pointer';
  return {
    kind, selector: clean(fact[kind]),
    ...(source?.numeric && { value: source.value }),
    ...(fact.sum && file?.table?.valid && { rows: file.table.rows.length - 1 }),
  };
}

export function compareFacts(facts, files, report, includeEvidence = false) {
  const results = [];
  for (const fact of facts) {
    const file = files.get(fact.from);
    const source = resolveSource(fact, file);
    const info = { fact: fact.id, source: fact.from };
    if (includeEvidence) info.evidence = proof(fact, source, file);
    if (!source) {
      report(fact.from, 'fact-source', {}, 'Cannot read the source for ' + fact.id + '.', info);
      for (const target of targetFiles(fact)) results.push({ ...info, target, count: 0, status: 'unavailable' });
      continue;
    }
    const [left, right] = fact.match.split('{value}');
    for (const path of targetFiles(fact)) {
      const target = files.get(path);
      let count = 0, mismatch = 0, first;
      for (const row of target?.rows ?? []) {
        if (row.example) continue;
        for (const { actual, at } of claims(row.text, left, right, source.numeric, source.value)) {
          const num = source.numeric && actual != null && decimal(actual.replace(/^\u2212/, '-'));
          count++;
          if (includeEvidence && !first) first = row.location ? { location: clean(row.location) } :
            { line: row.line, column: at + 1 };
          if (source.numeric ? num && display(num) === source.value : actual === source.value) continue;
          mismatch++;
          // Only expose numeric evidence. A pointer could reference a private string.
          const evidence = num ? { expected: source.value, actual: display(num) } : {};
          const detail = num ? 'Expected ' + source.value + ' from ' + fact.from + ', found ' + display(num) + '.' :
            source.numeric ? 'Expected a plain decimal from ' + fact.from + '. Check the value and units.' :
            'Value differs from ' + fact.from + '. String values hidden.';
          report(path, 'fact-mismatch', { ...row, column: at + 1 }, fact.id + ' — ' + detail, { ...info, ...evidence });
        }
      }
      if (!count) {
        report(path, 'fact-missing', {}, fact.id + (target ? ' — no matching claim.' : ' — target file missing.'), info);
      }
      results.push({ ...info, target: path, count, ...(first && { first }), status: !count ? 'missing' : mismatch ? 'mismatch' : 'match' });
    }
  }
  return results;
}
