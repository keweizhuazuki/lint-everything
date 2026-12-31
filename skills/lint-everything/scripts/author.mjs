// Suggestions only. A user must choose the authoritative source and exact claim.
import { readTable, readJson, jsonc, decimal } from './data.mjs';
import { isProse, rules } from './catalog.mjs';

export function selectorKind(path) {
  if (/\.(?:csv|tsv)$/i.test(path)) return 'sum';
  if (/\.jsonc?$/i.test(path)) return 'pointer';
  if (/\.xlsx$/i.test(path)) return 'cell';
}

// A manifest and its README already have script checks. Do not nag about
// numbers just because an unrelated package or editor config is present.
export function preferredSource(p) {
  return Boolean(selectorKind(p) &&
    !/(?:^|\/)(?:package(?:-lock)?|(?:ts|js)config(?:\.[\w-]+)*|settings|launch|tasks)\.jsonc?$/i.test(p));
}

export function comparisonSuggested(paths) {
  return paths.some(preferredSource) && paths.some(p => isProse(p) || /\.(?:docx|pptx)$/i.test(p));
}

export function selectors({ path, content }) {
  if (typeof content !== 'string') return [];
  const type = selectorKind(path);
  if (type === 'sum') {
    const slice = content.slice(0, 32768).replace(/\r\n?/g, '\n');
    const sample = slice.split('\n', 50).join('\n');
    const { rows } = readTable(sample, /\.tsv$/i.test(path) ? '\t' : ',', () => {});
    if (!rows.length) return [];
    const headers = rows[0].values.map(item => item.trim()).slice(0, 100);
    const values = rows.slice(1);
    return headers.filter((x, i) => x && headers.indexOf(x) === i &&
      values.length && values.every(row => decimal(row.values[i])));
  }
  if (type === 'pointer' && content.length < 65536) {
    const parsed = readJson(/\.jsonc$/i.test(path) ? jsonc(content) : content, () => {});
    if (!parsed.valid) return [];
    const keys = [];
    function visit(o, prefix, depth) {
      if (depth > 8 || keys.length >= 60) return;
      if (o && typeof o === 'object') {
        for (const [k, value] of Object.entries(o)) {
          const segment = k.replaceAll('~', '~0').replaceAll('/', '~1');
          visit(value, prefix + '/' + segment, depth + 1);
        }
      } else if (prefix && (typeof o === 'number' || typeof o === 'string')) keys.push(prefix);
    }
    visit(parsed.value, '', 0);
    return keys;
  }
  return [];
}

export function templates(content) {
  if (typeof content !== 'string') return [];
  const labels = new Set();
  for (const row of content.slice(0, 32768).split(/\r?\n/)) {
    const text = row.trim();
    if (!text || text.length > 180 || /(?:\]\(|https?:|[{<>\u0000-\u001f])/.test(text)) continue;
    const nums = [...text.matchAll(/[+\u2212-]?\d+(?:,\d{3})*(?:\.\d+)?/g)];
    if (nums.length !== 1 || !/\p{L}/u.test(text)) continue;
    const n = nums[0];
    labels.add(text.slice(0, n.index) + '{value}' + text.slice(n.index + n[0].length));
    if (labels.size >= 25) break;
  }
  return [...labels];
}

// Only for the in-tab editor. Keep these local hints separate from reports.
export function officeHints(file) {
  if (file.cells) {
    const choices = [];
    for (const [address, value] of file.cells) {
      if (typeof value === 'number' && Number.isFinite(value))
        choices.push({ address, label: String(value) });
      if (choices.length >= 80) break;
    }
    return { choices };
  }
  const lines = [];
  let size = 0;
  for (const { text } of file.rows) {
    if (text.length <= 180) {
      lines.push(text);
      size += text.length + 1;
    }
    if (size > 32768) break;
  }
  return { templates: templates(lines.join('\n')) };
}

export function uniqueId(config, kind) {
  const ids = new Set([...Object.keys(rules), ...[...(config.facts ?? []), ...(config.checks ?? [])].map(c => c.id)]);
  let i = 1;
  while (ids.has(kind + '-' + i)) i++;
  return kind + '-' + i;
}
