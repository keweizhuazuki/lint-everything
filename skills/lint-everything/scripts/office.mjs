import { archive, browserInflate } from './archive.mjs';
import { sheetError } from './data.mjs';

function check(ok) { if (!ok) throw new Error('Invalid or unsupported Office XML.'); }

function decode(text) {
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  return text.replace(/&(amp|lt|gt|quot|apos|#x[\da-fA-F]+|#\d+);/g, (_, name) =>
    name[0] === '#' ? String.fromCodePoint(name[1] === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1))) :
      entities[name]);
}

// Bounded UTF-8 Open XML subset. Attribute names preserve prefixes for relationship IDs.
// Never expand external entities, follow external relationships, evaluate formulas or run macros.
function* tokens(xml, root) {
  const stack = [];
  let seen = false, i = 0;
  while (i < xml.length) {
    if (xml[i] !== '<') {
      let end = xml.indexOf('<', i);
      if (end === -1) end = xml.length;
      const text = xml.slice(i, end);
      if (stack.length) yield { text: decode(text) };
      else check(!text.trim());
      i = end;
      continue;
    }
    if (xml.startsWith('<!--', i) || xml.startsWith('<?', i) || xml.startsWith('<![CDATA[', i)) {
      const endMark = xml.startsWith('<!--', i) ? '-->' : xml[i + 1] === '?' ? '?>' : ']]>';
      const end = xml.indexOf(endMark, i + 2);
      check(end !== -1);
      if (endMark === ']]>') yield { text: xml.slice(i + 9, end) };
      i = end + endMark.length;
      continue;
    }
    const tag = /<(\/?)([A-Za-z_][\w:.-]*)/y;
    tag.lastIndex = i;
    const found = tag.exec(xml);
    check(found);
    i = tag.lastIndex;
    const full = found[2], name = full.split(':').at(-1);
    const attr = Object.create(null);
    const attribute = /\s+([\w:.-]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y;
    let count = 0;
    while (true) {
      attribute.lastIndex = i;
      const pair = attribute.exec(xml);
      if (!pair) break;
      check(++count <= 256 && !Object.hasOwn(attr, pair[1]));
      attr[pair[1]] = decode(pair[2] ?? pair[3]);
      i = attribute.lastIndex;
    }
    while (i < xml.length && /\s/.test(xml[i])) i++;
    const empty = xml[i] === '/';
    if (empty) i++;
    check(xml[i++] === '>');
    if (!found[1]) {
      if (!stack.length) { check(!seen && name === root); seen = true; }
      check(stack.length < 256);
      stack.push(full);
      yield { open: name, attr };
    }
    if (empty || found[1]) {
      check(!(empty && found[1]) && stack.pop() === full);
      yield { close: name };
    }
  }
  check(seen && stack.length === 0);
}

async function relationships(zip, base, file) {
  const rels = new Map();
  for (const { open, attr } of tokens(await zip.read(base + '/_rels/' + file + '.rels'), 'Relationships')) {
    if (open !== 'Relationship' || attr.TargetMode === 'External') continue;
    const path = attr.Target.startsWith('/') ? attr.Target.slice(1) : base + '/' + attr.Target;
    check(!rels.has(attr.Id) && !path.split('/').includes('..'));
    rels.set(attr.Id, path);
  }
  return rels;
}

function paragraphs(xml, root, label, add, review) {
  let text = '', reading = false, deleted = 0, index = 0;
  for (const token of tokens(xml, root)) {
    const { open, close } = token;
    if (open === 'del') deleted++;
    if (close === 'del') deleted--;
    if (open === 'del' || open === 'ins' || open === 'commentRangeStart') review(label);
    if (deleted) continue;
    if (open === 't') reading = true;
    if (reading && token.text) text += token.text;
    if (close === 't') reading = false;
    if (open === 'br' || open === 'tab') text += ' ';
    if (close === 'p') {
      index++;
      if (text.trim()) add(text, label + ' ¶' + index);
      text = '';
    }
  }
}

async function workbook(zip, add, report) {
  const rels = await relationships(zip, 'xl', 'workbook.xml');
  const shared = [], cells = new Map();
  if (zip.has('xl/sharedStrings.xml')) {
    let item = '', inside = false;
    for (const t of tokens(await zip.read('xl/sharedStrings.xml'), 'sst')) {
      if (t.open === 't') inside = true;
      if (inside && t.text) item += t.text;
      if (t.close === 't') inside = false;
      if (t.close === 'si') { shared.push(item); item = ''; check(shared.length <= 250000); }
    }
  }
  let sheets = 0;
  for (const { open, attr } of tokens(await zip.read('xl/workbook.xml'), 'workbook')) {
    if (open !== 'sheet') continue;
    const path = rels.get(attr['r:id']);
    check(attr.name && path && path.startsWith('xl/worksheets/'));
    sheets++;
    let cell, value = '', formula = '', reading;
    for (const t of tokens(await zip.read(path), 'worksheet')) {
      if (t.open === 'c') { cell = t.attr; value = ''; formula = ''; }
      if (!cell) continue;
      if (['v', 't', 'f'].includes(t.open)) reading = t.open;
      if (t.text && reading) {
        if (reading === 'f') formula += t.text;
        else value += t.text;
      }
      if (t.close === reading) reading = undefined;
      if (t.close !== 'c') continue;
      const location = attr.name + '!' + cell.r;
      check(/^[A-Z]{1,3}[1-9]\d{0,6}$/.test(cell.r) && !cells.has(location));
      let result = value;
      if (cell.t === 's') {
        check(/^\d+$/.test(value) && shared[Number(value)] !== undefined);
        result = shared[Number(value)];
      } else if ((!cell.t || cell.t === 'n') && value.trim()) {
        result = Number(value);
        check(Number.isFinite(result));
      }
      if (cell.t === 'e' || sheetError.test(String(result)) || formula.includes('#REF!')) {
        report('spreadsheet-error', { location });
      } else if (result !== '') {
        cells.set(location, result);
      }
      if (result !== '' || formula) add(String(result), location);
      cell = null;
    }
  }
  check(sheets > 0);
  return cells;
}

export async function readOffice(path, bytes, report, inflate = browserInflate) {
  const zip = archive(bytes, inflate);
  const rows = [];
  let total = 0, reviewed = false, cells;
  function add(text, location) {
    total += text.length + location.length;
    check(rows.length < 250000 && total <= 16 * 1024 * 1024);
    rows.push({ text, location });
  }
  function review(location) {
    if (!reviewed) report('review-markup', { location });
    reviewed = true;
  }
  if (/\.docx$/i.test(path)) {
    paragraphs(await zip.read('word/document.xml'), 'document', 'body', add, review);
    for (const name of zip.names.sort()) {
      const part = /^word\/(header|footer)(\d+)\.xml$/.exec(name);
      if (part) paragraphs(await zip.read(name), part[1] === 'header' ? 'hdr' : 'ftr', part[1] + ' ' + part[2], add, review);
    }
    if (zip.has('word/comments.xml') && /<(?:\w+:)?comment\b/.test(await zip.read('word/comments.xml'))) review('comments');
  } else if (/\.pptx$/i.test(path)) {
    const rels = await relationships(zip, 'ppt', 'presentation.xml');
    let index = 0;
    for (const { open, attr } of tokens(await zip.read('ppt/presentation.xml'), 'presentation')) {
      if (open !== 'sldId') continue;
      const slide = rels.get(attr['r:id']);
      check(slide && slide.startsWith('ppt/slides/'));
      paragraphs(await zip.read(slide), 'sld', 'slide ' + (++index), add, review);
    }
    check(index > 0);
    if (zip.names.some(n => /^ppt\/comments\/comment\d+\.xml$/.test(n))) review('comments');
  } else {
    cells = await workbook(zip, add, report);
  }
  return { rows, cells };
}
