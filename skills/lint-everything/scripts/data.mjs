// Each CSV record carries its physical starting line, even across quoted newlines.
export function readTable(text, delim, report) {
  const rows = [];
  let row = [], value = '', line = 1, start = 1, quoted = false, closed = false, dirty = false;
  let valid = true, cells = 0;
  function invalid() {
    if (valid) report('csv-syntax', { line });
    valid = false;
  }
  function field() {
    if (++cells > 500000) throw new Error('Table exceeds 500,000 fields. Split the export.');
    row.push(value);
    value = '';
    closed = false;
  }
  function record() {
    if (!dirty) return;
    field();
    if (rows.length && row.length !== rows[0].values.length) {
      report('csv-width', { line: start }, 'Expected ' + rows[0].values.length + ' fields, found ' + row.length + '.');
      valid = false;
    }
    if (!rows.length) {
      const headers = row.map(x => x.trim());
      if (headers.includes('') || new Set(headers).size !== headers.length) {
        report('csv-header', { line: start });
        valid = false;
      }
    }
    for (const [i, item] of row.entries()) {
      if (sheetError.test(item.trim())) report('spreadsheet-error', { line: start, location: 'field ' + (i + 1) });
    }
    rows.push({ values: row, line: start });
    row = [];
    dirty = false;
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { value += '"'; i++; }
        else { quoted = false; closed = true; }
      } else {
        value += c;
        if (c === '\n') line++;
      }
    } else if (c === '\n') {
      record();
      start = ++line;
    } else {
      dirty = true;
      if (c === delim) field();
      else if (c === '"' && !value && !closed) quoted = true;
      else {
        if (c === '"' || closed) invalid();
        value += c;
      }
    }
  }
  if (quoted) invalid();
  record();
  return { rows, valid };
}

export const sheetError = /^#(?:REF!|DIV\/0!|VALUE!|NAME\?|N\/A|NUM!|NULL!|SPILL!|CALC!|FIELD!|BLOCKED!|CONNECT!|GETTING_DATA)$/i;

function position(text, index, offset) {
  const before = text.slice(0, index);
  return { line: offset + before.split('\n').length, column: index - before.lastIndexOf('\n') };
}

// Replace comments and trailing commas with spaces rather than deleting them.
// Diagnostics must refer to the original UTF-16 columns and physical lines.
export function jsonc(text) {
  let out = '', start = 0, inside = false, last = -1, before = -1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inside) {
      if (c === '\\') i++;
      else if (c === '"') { inside = false; last = i; }
      continue;
    }
    if (c === '"') { inside = true; continue; }
    if (c === '/' && (text[i + 1] === '/' || text[i + 1] === '*')) {
      const block = text[i + 1] === '*';
      let end = text.indexOf(block ? '*/' : '\n', i + 2);
      if (block && end === -1) return text; // Leave a syntax error visible.
      if (end === -1) end = text.length;
      else if (block) end += 2;
      out += text.slice(start, i) + text.slice(i, end).replace(/[^\n]/g, ' ');
      start = end;
      i = end - 1;
      continue;
    }
    if (/\s/.test(c)) continue;
    if ((c === ']' || c === '}') && text[last] === ',' && before >= 0 && !'[,{:'.includes(text[before])) {
      if (last >= start) {
        out += text.slice(start, last) + ' ';
        start = last + 1;
      } else out = out.slice(0, last) + ' ' + out.slice(last + 1);
    }
    before = last;
    last = i;
  }
  return out + text.slice(start);
}

// JSON.parse validates syntax. A token walk also detects overwritten keys, including escaped names.
export function readJson(text, report, offset = 0) {
  let value;
  try { value = JSON.parse(text); }
  catch (e) {
    const at = e.message.match(/\bposition (\d+)/);
    report('json-syntax', position(text, at ? Number(at[1]) : (/end of/i.test(e.message) ? text.length : 0), offset));
    return { valid: false };
  }
  let valid = true, line = offset + 1, last = -1, next = text.indexOf('\n');
  const stack = [];
  for (const m of text.matchAll(/"(?:\\.|[^"\\])*"\s*:?|[{}]/g)) {
    if (m[0] === '{') stack.push(new Set());
    else if (m[0] === '}') stack.pop();
    else if (m[0].endsWith(':')) {
      const key = JSON.parse(m[0].slice(0, -1));
      if (stack.at(-1).has(key)) {
        while (next >= 0 && next < m.index) {
          line++;
          last = next;
          next = text.indexOf('\n', last + 1);
        }
        report('json-duplicate', { line, column: m.index - last });
        valid = false;
      }
      stack.at(-1).add(key);
    }
  }
  return { valid, value };
}

export function pointer(value, path) {
  for (const token of path.slice(1).split('/')) {
    const key = token.replaceAll('~1', '/').replaceAll('~0', '~');
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, key) ||
        (Array.isArray(value) && !/^(?:0|[1-9]\d*)$/.test(key))) return undefined;
    value = value[key];
  }
  return value;
}

// Keep decimal totals exact, even for e.g. 0.1 + 0.2. Never infer units or locale.
const number = /^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/;
export function decimal(input) {
  const value = String(input).trim();
  if (value.length > 100 || !number.test(value)) return null;
  const [integer, part = ''] = value.replaceAll(',', '').split('.');
  return { units: BigInt(integer + part), scale: part.length };
}
export function display({ units, scale }) {
  const digits = String(units < 0n ? -units : units).padStart(scale + 1, '0');
  if (!scale) return String(units);
  return (units < 0n ? '-' : '') + digits.slice(0, -scale) +
    ('.' + digits.slice(-scale)).replace(/0+$/, '').replace(/\.$/, '');
}

export function sum(table, header) {
  if (!table?.valid || table.rows.length < 2) return;
  const column = table.rows[0].values.findIndex(x => x.trim() === header);
  if (column < 0) return;
  let scale = 0, units = 0n;
  for (let i = 1; i < table.rows.length; i++) {
    const n = decimal(table.rows[i].values[column]);
    if (!n) return;
    if (n.scale > scale) {
      units *= 10n ** BigInt(n.scale - scale);
      scale = n.scale;
    }
    units += n.units * 10n ** BigInt(scale - n.scale);
  }
  return display({ units, scale });
}
