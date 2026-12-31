export function markExamples(rows, report) {
  let fence;
  for (const row of rows) {
    const m = /^[ \t]*(?:> ?)*(`{3,}|~{3,})(.*)$/.exec(row.text);
    if (fence) {
      row.example = true;
      if (m && m[1][0] === fence.char && m[1].length >= fence.size && !m[2].trim()) fence = null;
    } else if (m && !(m[1][0] === '`' && m[2].includes('`'))) {
      row.example = true;
      fence = { char: m[1][0], size: m[1].length, line: row.line };
    }
  }
  if (fence) report('open-fence', fence);
}

// Blank inline code without shifting the columns of later matches.
export function visible(line) {
  if (!line.includes('`')) return line;
  let n = 0, run = '', from = 0, result = '';
  for (const m of line.matchAll(/`+/g)) {
    if (!run) { n = m.index; run = m[0]; }
    else if (m[0] === run) {
      const end = m.index + run.length;
      result += line.slice(from, n) + ' '.repeat(end - n);
      from = end;
      run = '';
    }
  }
  return result + line.slice(from);
}

export function relativeLink(file, url) {
  let dest = url.trim().split(/[?#]/, 1)[0];
  if (!dest || /^(?:[a-z][a-z0-9+.-]*:|[/\\]|[{<$])/i.test(dest)) return;
  try { dest = decodeURIComponent(dest); } catch { return; }
  if (dest.includes('\0') || /^(?:[/\\]|[a-z]+:)/i.test(dest)) return;
  const parts = file.split('/').slice(0, -1);
  for (const bit of dest.replaceAll('\\', '/').split('/')) {
    if (bit === '..') {
      if (!parts.length) return;
      parts.pop();
    } else if (bit && bit !== '.') parts.push(bit);
  }
  return parts.join('/');
}

export function links(text, row, path, exists, report) {
  function check(raw, at) {
    if (raw === '' || raw === '#') report('empty-link', { ...row, column: at + 1 });
    else {
      const target = relativeLink(path, raw);
      if (target && !exists(target)) report('missing-link', { ...row, column: at + 1 });
    }
  }
  const def = /^ {0,3}\[(?!\^)[^\]\n]{1,256}\]:\s*(?:<([^>]+)>|(\S+))/.exec(text);
  if (def) check(def[1] ?? def[2], def[0].lastIndexOf(def[1] ?? def[2]));
  for (const m of text.matchAll(/(?<!\\)\]\(\s*(?:<([^>\n]{0,2048})>|((?:[^\s()<>\\]|\\.|[(][^()\s]{0,512}[)]){0,2048}))(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g)) {
    const value = m[1] ?? m[2];
    check(value.replace(/\\([()])/g, '$1'), m.index + 2);
  }
}

export function skill(path, rows, report) {
  if (!/(?:^|\/)SKILL\.md$/.test(path)) return;
  const end = rows.findIndex((r, i) => i > 0 && /^---\s*$/.test(r.text));
  if (rows[0]?.text.trim() !== '---' || end < 0) {
    report('skill-metadata', { line: 1 }, 'Missing YAML frontmatter in SKILL.md.');
    return;
  }
  const header = rows.slice(1, end);
  const nameLine = header.find(r => /^name:/.test(r.text));
  const name = nameLine?.text.slice(5).replace(/\s+#.*$/, '').trim().replace(/^(['"])(.*)\1$/, '$2');
  const folder = path.split('/').at(-2);
  if (!name || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64 || (folder && folder !== name))
    report('skill-metadata', { line: nameLine?.line ?? 1 }, 'Skill name is absent, invalid or differs from its folder.');
  const line = header.find(r => /^description:/.test(r.text));
  const desc = line?.text.slice(12).trim();
  if (!desc || /^(?:""|' '|''|null|~|#.*)$/.test(desc) ||
       (/^[|>][+-]?$/.test(desc) && !/^\s+\S/.test(rows[line.line]?.text ?? '')))
    report('skill-metadata', { line: line?.line ?? 1 }, 'Missing skill description.');
}
