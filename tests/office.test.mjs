import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { scan } from '../skills/lint-everything/scripts/engine.mjs';
import { crc32 } from '../skills/lint-everything/scripts/archive.mjs';

// Synthetic, deterministic OOXML parts keep fixtures free of author metadata.
function zip(files, compress = true) {
  const local = [], central = [];
  let offset = 0;
  for (const [name, xml] of Object.entries({ '[Content_Types].xml': '<Types/>', ...files })) {
    const bytes = Buffer.from(xml), path = Buffer.from(name);
    const payload = compress ? deflateRawSync(bytes) : bytes;
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(compress ? 8 : 0, 8);
    head.writeUInt32LE(crc32(bytes), 14);
    head.writeUInt32LE(payload.length, 18);
    head.writeUInt32LE(bytes.length, 22);
    head.writeUInt16LE(path.length, 26);
    local.push(head, path, payload);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50);
    head.copy(dir, 6, 4);
    dir.writeUInt32LE(offset, 42);
    central.push(dir, path);
    offset += head.length + path.length + payload.length;
  }
  const footer = Buffer.alloc(22), directory = Buffer.concat(central);
  footer.writeUInt32LE(0x06054b50);
  footer.writeUInt16LE(central.length / 2, 8);
  footer.writeUInt16LE(central.length / 2, 10);
  footer.writeUInt32LE(directory.length, 12);
  footer.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, footer]);
}

function book(cells) {
  return zip({
    'xl/workbook.xml': '<workbook><sheets><sheet name="Ops &amp; QA" r:id="r1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="r1" Target="/xl/worksheets/sheet2.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><r><t>待</t></r><r><t>补充</t></r></si></sst>',
    'xl/worksheets/sheet2.xml': '<worksheet><sheetData><row r="2">' + cells + '</row></sheetData></worksheet>',
  });
}

function slides() {
  return zip({
    'ppt/presentation.xml': '<p:presentation><p:sldIdLst><p:sldId r:id="s2"/><p:sldId r:id="s1"/></p:sldIdLst></p:presentation>',
    'ppt/_rels/presentation.xml.rels': '<Relationships><Relationship Id="s1" Target="slides/slide1.xml"/><Relationship Id="s2" Target="slides/slide2.xml"/></Relationships>',
    'ppt/slides/slide1.xml': '<p:sld><a:p><a:r><a:t>Other slide</a:t></a:r></a:p></p:sld>',
    'ppt/slides/slide2.xml': '<p:sld><a:p><a:r><a:t>Signups: </a:t></a:r><a:r><a:t>128</a:t></a:r></a:p></p:sld>',
  });
}

const inflate = (b, n) => inflateRawSync(b, { maxOutputLength: Math.max(n, 1) });
const office = (files, config) => scan(Object.entries(files).map(([path, content]) => ({ path, content })), { config, inflate });
const ids = report => report.findings.map(f => f.rule);
test('CRC32 agrees with the ZIP check vector', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
});

test('DOCX joins styled runs, skips deleted text and identifies comments and headers', async () => {
  const content = zip({
    'word/document.xml': '<?xml version="1.0"?><w:document><w:body><w:p><w:del><w:t>TODO</w:t></w:del><w:r><w:t>turn</w:t></w:r><w:r><w:t>3search2</w:t></w:r></w:p></w:body></w:document>',
    'word/header1.xml': '<w:hdr><w:p><w:t>待确认</w:t></w:p></w:hdr>',
    'word/comments.xml': '<w:comments><w:comment/></w:comments>',
  }, false);
  const r = await office({ 'report.docx': content });
  assert.deepEqual(ids(r), ['review-markup', 'ai-citation', 'placeholder']);
  assert.equal(r.findings[1].location, 'body ¶1');
  assert.equal(r.findings[2].location, 'header 1 ¶1');
});

test('PPTX checks presentation order against an XLSX source with XML entities', async () => {
  const input = { 's.xlsx': book('<c r="B2"><f>72+46</f><v>118</v></c>'), 'slides.pptx': slides() };
  const config = { facts: [{ id: 'kpi', from: 's.xlsx', cell: 'Ops & QA!B2', in: 'slides.pptx', match: 'Signups: {value}' }] };
  const r = await office(input, config);
  assert.deepEqual(ids(r), ['fact-mismatch']);
  assert.equal(r.findings[0].location, 'slide 1 ¶1');
  assert.equal(r.findings[0].expected, '118');
  input['s.xlsx'] = book('<c r="B2"><v>128</v></c>');
  assert.equal((await office(input, config)).exitCode, 0);
  input['s.xlsx'] = book('<c r="B2"><f>72+46</f><v/></c>');
  assert.deepEqual(ids(await office(input, config)), ['empty-file', 'fact-source']);
});

test('Office hints stay out of reports, while opt-in evidence records the first slide', async () => {
  const officeHints = new Map();
  const files = [
    { path: 'slides.pptx', content: slides() },
    { path: 's.xlsx', content: book('<c r="B2"><v>118</v></c>') },
  ];
  const config = { facts: [{ id: 'kpi', from: 's.xlsx', cell: 'Ops & QA!B2', in: 'slides.pptx', match: 'Signups: {value}' }] };
  const r = await scan(files, { config, inflate, evidence: true, officeHints });
  assert.deepEqual(officeHints.get('s.xlsx').choices, [{ address: 'Ops & QA!B2', label: '118' }]);
  assert.ok(officeHints.get('slides.pptx').templates.includes('Signups: {value}'));
  assert.deepEqual(r.facts[0].evidence, { kind: 'cell', selector: 'Ops & QA!B2', value: '118' });
  assert.deepEqual(r.facts[0].first, { location: 'slide 1 ¶1' });
  assert.doesNotMatch(JSON.stringify(r), /templates|choices|Signups:/);
});

test('Excel shared strings, error cells and broken formula references have cell locations', async () => {
  const r = await office({ 's.xlsx': book('<c t="s" r="A2"><v>0</v></c><c r="B2" t="e"><v>#REF!</v></c><c r="C2"><f>#REF!+1</f><v>1</v></c>') });
  assert.deepEqual(ids(r), ['placeholder', 'spreadsheet-error', 'spreadsheet-error']);
  assert.equal(r.findings[2].location, 'Ops & QA!C2');
});

test('invalid ZIPs, mismatched checksums, malformed XML and unsupported documents fail', async () => {
  const damaged = zip({ 'word/document.xml': '<document><p><t>Hello</t></p></document>' }, false);
  damaged[damaged.indexOf('Hello')] ^= 1;
  for (const bad of [
    Buffer.from('not an archive'), damaged, zip({ 'word/document.xml': '<document><body></document>' }),
    zip({ 'word/document.xml': '<!DOCTYPE test><document/>' }),
    zip({ 'other.xml': '<root/>' }), zip({ 'word/document.xml': '<root/>' }),
  ]) assert.deepEqual(ids(await office({ 'bad.docx': bad })), ['office-read']);
});

test('office input does not require a global document or filesystem access', async () => {
  const content = zip({ 'word/document.xml': '<document><p><t>OK</t></p></document>' }, false);
  const r = await scan([{ path: 'sample.docx', content }]);
  assert.equal(r.exitCode, 0);
});
