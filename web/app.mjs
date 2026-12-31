import { comparisonSuggested } from './engine/author.mjs';
import { configFile, isOffice, limits, supported, version } from './engine/catalog.mjs';
import { demo } from './engine/demo.mjs';
import { format, sourceDescription, where } from './engine/formats.mjs';
import { openBuilder } from './builder.mjs';
import { describe, labels } from './i18n.mjs';
import { scenarioURL } from './scenarios.mjs';

const $ = id => document.getElementById(id);
const all = selector => [...document.querySelectorAll(selector)];
const editor = $('editor');
const initialLang = new URLSearchParams(location.search).get('lang') || document.documentElement.dataset.language || navigator.language;
let lang = /^zh/i.test(initialLang) ? 'zh' : 'en';
let t = labels[lang], sample = 'report', mode = 'cli', fixed = false, edited = false;
let hints = new Map();
let active = 0, files = [], configText = '{}', report, timer, timeout, worker, generation = 0, toastTimer;

function el(tag, text, cls) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  if (cls) item.className = cls;
  return item;
}
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  use.setAttribute('href', '#i-' + name);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}
function toast(text) {
  clearTimeout(toastTimer);
  $('toast').textContent = text;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 2700);
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast(t.copied); }
  catch { toast(t.failure); }
}
function save(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = el('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function copyMode(name) {
  mode = name;
  const code = {
    cli: 'npx -y github:keweizhuazuki/lint-everything --demo',
    skill: 'npx skills add keweizhuazuki/lint-everything --skill lint-everything',
    action: '- uses: keweizhuazuki/lint-everything@v' + version + '\n  with:\n    strict: "true"',
  };
  $('snippet').textContent = code[mode];
  $('hint').textContent = t[mode];
  for (const b of all('[data-mode]')) b.setAttribute('aria-pressed', b.dataset.mode === mode);
}
function language() {
  t = labels[lang];
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  $('lang').textContent = lang === 'zh' ? 'English' : '中文';
  document.querySelector('.brand').href = scenarioURL(import.meta.url, lang, 'report').href;
  for (const item of all('dialog .close')) item.setAttribute('aria-label', lang === 'zh' ? '关闭' : 'Close');
  $('copycmd').setAttribute('aria-label', lang === 'zh' ? '复制命令' : 'Copy command');
  $('version').textContent = 'v' + version;
  for (const node of all('[data-t]')) node.textContent = t[node.dataset.t];
  copyMode(mode);
}
function heading() {
  const key = sample === 'local' ? 'local' : edited ? 'edited' : fixed ? 'correct' : sample;
  const h = t[key + 'Head'], full = lang === 'zh' ? '。' : '.';
  if (h.length === 2) $('headline').replaceChildren(h[0], el('br'), h[1]);
  else $('headline').replaceChildren(h[0], el('em', h[1]), full, el('br'), h[2], el('strong', h[3]), full);
  for (const b of all('[data-sample]')) b.setAttribute('aria-pressed', b.dataset.sample === sample);
  $('reset').lastElementChild.textContent = sample === 'local' ? t.clear : t.reset;
  $('fixed').lastElementChild.textContent = sample === 'local' ? t.export : fixed && !edited ? t.already : t.fixed;
  $('fixed').disabled = fixed && !edited;
  $('share').hidden = sample === 'local' || edited;
  $('notice').hidden = sample !== 'local';
  $('notice').textContent = sample === 'local' ? t.loadHint : '';
}
function example(name, corrected) {
  const zh = lang === 'zh';
  if (name === 'scripts') return {
    files: [
      { path: 'README.md', content: [
        zh ? '# 部署指南' : '# Deploy the app', '',
        '```sh', 'npm run ' + (corrected ? 'build' : 'ship'), '```',
      ].join('\n') },
      { path: 'package.json', content: JSON.stringify({ scripts: { build: 'tsc', test: 'node --test' } }, null, 2) },
      { path: 'app.test.js', content: ['import test from "node:test"', '',
        'test' + (corrected ? '' : '.only') + '("checkout", () => {',
        '  // ' + (zh ? '示例断言' : 'Sample assertion'), '})'].join('\n') },
    ], config: {},
  };
  if (name === 'copy') return { files: [{ path: 'draft.md', content: [
    zh ? '# 试用计划' : '# Pilot notes', '',
    corrected ? (zh ? '报名已开放。' : 'Registration is open.') : (zh ? '报名日期 待补充' : 'Registration date TBD'),
    '', corrected ? (zh ? '联系项目组获取附件。' : 'Contact the project team for a copy.') :
      (zh ? '[附件]' : '[Download]') + '(sandbox:' + '/mnt/' + 'data/notes.pdf)',
    '', ...(corrected ? [] : [(zh ? '来源' : 'Source') + ' · turn' + '1search2']),
  ].join('\n') }], config: {} };
  return demo(corrected, lang);
}
function loadSample(name, corrected = false, initial = false) {
  sample = name;
  fixed = corrected;
  edited = false;
  if (!initial) {
    const dest = scenarioURL(import.meta.url, lang, sample, fixed);
    history.replaceState(null, '', dest.href);
    const head = t[name + 'Head'];
    const dot = lang === 'zh' ? '。' : '. ';
    document.title = head[0] + head[1] + dot + head[2] + head[3] + ' · Lint Everything';
  }
  const input = example(name, corrected);
  files = input.files;
  configText = JSON.stringify(input.config, null, 2);
  heading();
  showFile(0);
  schedule(0);
}

function lines() {
  const count = editor.value.split('\n', 10001).length;
  $('gutter').textContent = Array.from({ length: Math.min(count, 10000) }, (_, n) => n + 1).join('\n');
  $('gutter').scrollTop = editor.scrollTop;
}
function showFile(index, line, col, numeric = false) {
  active = index;
  $('files').replaceChildren();
  const tabs = files.map((file, i) => {
    const button = el('button');
    button.append(icon('file'), document.createTextNode(file.path));
    button.setAttribute('aria-pressed', index === i);
    button.addEventListener('click', () => showFile(i));
    $('files').append(button);
    return button;
  });
  if (active === -1) {
    const tab = el('button', configFile);
    tab.setAttribute('aria-pressed', true);
    tab.addEventListener('click', () => showFile(-1));
    $('files').append(tab);
    tabs.push(tab);
  }
  const tab = tabs[active === -1 ? tabs.length - 1 : active];
  if (tab) $('files').scrollLeft = Math.max(0, tab.offsetLeft - tabs[0].offsetLeft - 12);
  const file = active === -1 ? { path: configFile, content: configText } : files[index];
  const binary = typeof file.content !== 'string';
  $('binary').hidden = !binary;
  $('binary').textContent = binary ? (isOffice(file.path) ? t.binary : t.other) : '';
  editor.hidden = binary;
  $('gutter').hidden = binary;
  $('editrules').lastElementChild.textContent = index === -1 ? t.edit : t.rules;
  editor.setAttribute('aria-label', file.path);
  editor.value = binary ? '' : file.content;
  editor.scrollTop = editor.scrollLeft = 0;
  lines();
  if (line && !binary) {
    const rows = editor.value.split('\n');
    const from = rows.slice(0, line - 1).reduce((a, r) => a + r.length + 1, 0);
    editor.focus({ preventScroll: true });
    const start = from + (col ?? 1) - 1;
    const matched = numeric ? /^[+\u2212-]?\d+(?:,\d+)*(?:\.\d+)?/.exec(editor.value.slice(start, start + 128)) : null;
    editor.setSelectionRange(start, matched ? start + matched[0].length : from + (rows[line - 1]?.length ?? 0));
    editor.scrollTop = Math.max(0, line - 4) * parseFloat(getComputedStyle(editor).lineHeight);
    if (matchMedia('(max-width: 780px)').matches) $('code').scrollIntoView({ block: 'center' });
  }
}

function status(text, level = 'ok') {
  $('status').textContent = text;
  $('status').dataset.level = level;
}
function message(title, subtitle, error = false) {
  const box = el('div', undefined, error ? 'error-box' : 'good');
  box.append(icon(error ? 'warn' : 'check'), el('b', title), el('p', subtitle));
  if (!error && (fixed || edited)) {
    const action = el('a', t.starLink, 'link');
    action.href = 'https://github.com/keweizhuazuki/lint-everything';
    action.rel = 'noreferrer';
    action.target = '_blank';
    box.append(action);
  }
  $('issues').replaceChildren(box);
}
function failed(error) {
  report = undefined;
  status(t.blocked, 'error');
  message(t.invalid, error, true);
  $('detail').textContent = '';
  $('copyfix').disabled = $('save').disabled = true;
}
function openEvidence() {
  if (!report) return;
  const list = $('comparisons');
  list.replaceChildren();
  function inspect(path, text, first) {
    const index = files.findIndex(f => f.path === path);
    const button = el('button', text);
    button.type = 'button';
    button.disabled = index < 0;
    button.addEventListener('click', () => {
      $('evidence').close();
      showFile(index, first?.line, first?.column, true);
    });
    return button;
  }
  for (const f of report.facts.slice(0, 80)) {
    const item = el('article');
    const top = el('div');
    const count = lang === 'zh' ? f.count + ' 处' : f.count + (f.count === 1 ? ' claim' : ' claims');
    top.append(el('b', f.fact), el('span', t[f.status] + ' · ' + count, f.status === 'match' ? 'ok' : 'diff'));
    item.append(top, inspect(f.source, sourceDescription(f, lang)),
      inspect(f.target, '→ ' + where({ path: f.target, ...f.first }), f.first));
    list.append(item);
  }
  if (report.facts.length > 80) list.append(el('p', t.many));
  $('evidence').showModal();
}
$('proof').addEventListener('click', openEvidence);
$('evidence').addEventListener('close', () => $('comparisons').replaceChildren());

function render(r) {
  report = r;
  const { errors, warnings, files: n, skipped } = report.summary;
  const zh = lang === 'zh';
  const counts = [];
  if (errors) counts.push(zh ? errors + ' 个错误' : errors + (errors === 1 ? ' error' : ' errors'));
  if (warnings) counts.push(zh ? warnings + ' 个警告' : warnings + (warnings === 1 ? ' warning' : ' warnings'));
  status(counts.join(' · ') || t.empty, errors ? 'error' : warnings ? 'warn' : 'ok');
  const detail = [zh ? '已检查 ' + n + ' 个文件' : n + (n === 1 ? ' file checked' : ' files checked')];
  if (skipped) detail.push(zh ? '跳过 ' + skipped + ' 个' : skipped + ' skipped');
  if (r.facts.length) {
    const ok = r.facts.filter(f => f.status === 'match').length;
    $('proof').textContent = ok + '/' + r.facts.length + (zh ? ' 一致 · ' : ' matched · ') + t.details + ' →';
    $('proof').hidden = false;
  }
  $('detail').textContent = detail.join(' · ');
  $('save').disabled = false;
  $('copyfix').disabled = !r.findings.length;
  $('issues').replaceChildren();
  const needsFact = sample === 'local' && !r.facts.length &&
    comparisonSuggested(r.scanned);
  if (needsFact) {
    if (!r.findings.length) status(t.pendingFact, 'warn');
    const request = el('div', undefined, r.findings.length ? 'invite compact' : 'invite');
    request.append(el('b', t.pendingFact), el('p', t.verify));
    const open = el('button', t.compareNow, 'button dark');
    open.addEventListener('click', () => {
      if (active === -1) showFile(0);
      editRules(true);
    });
    request.append(open);
    $('issues').append(request);
  } else if (!r.findings.length) {
    const confirmed = r.facts.length && r.facts.every(f => f.status === 'match');
    if (r.facts.length && !confirmed) {
      status(t.blocked, 'warn');
      message(t.incomplete, t.muted, true);
    } else message(t.clean, confirmed ? t.pass : sample === 'local' && !r.facts.length ? t.unchecked : t.valid);
  }
  for (const f of r.findings.slice(0, 80)) {
    const row = el('button', undefined, 'issue ' + f.severity);
    const box = el('span'), line = el('span', undefined, 'line');
    line.append(el('b', f.rule), el('span', where(f), 'loc'));
    box.append(line, el('span', describe(f, lang), 'msg'));
    row.append(icon(f.severity === 'warn' ? 'warn' : 'error'), box);
    row.title = f.fix;
    row.addEventListener('click', () => {
      const i = files.findIndex(file => file.path === f.path);
      showFile(i, f.line, f.column, f.actual !== undefined);
    });
    $('issues').append(row);
  }
  if (r.findings.length > 80) $('issues').append(el('p', t.many, 'binary'));
  $('issues').scrollTop = 0;
}
function schedule(delay = 160) {
  clearTimeout(timer);
  clearTimeout(timeout);
  worker?.terminate();
  const id = ++generation;
  report = undefined;
  hints = new Map();
  $('proof').hidden = true;
  status(t.pending);
  $('copyfix').disabled = $('save').disabled = true;
  $('issues').replaceChildren();
  $('detail').textContent = '';
  timer = setTimeout(() => {
    try {
      worker = new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' });
      worker.onmessage = event => {
        if (event.data.id !== generation) return;
        clearTimeout(timeout);
        worker.terminate();
        if (event.data.error) failed(event.data.error);
        else {
          hints = event.data.hints;
          render(event.data.report);
        }
      };
      worker.onerror = () => { if (id === generation) { clearTimeout(timeout); failed(t.worker); } };
      timeout = setTimeout(() => { worker.terminate(); failed(t.timed); }, 12000);
      worker.postMessage({ files, configText, id });
    } catch { failed(t.worker); }
  }, delay);
}

async function openLocal(selected) {
  if (!selected.length) return;
  try {
    if (selected.length > 128 || selected.some(f => f.size > limits.bytes) ||
        selected.reduce((a, f) => a + f.size, 0) > limits.total) throw new Error();
    const input = [], decoder = new TextDecoder('utf-8', { fatal: true });
    let config = '{}';
    const seen = new Set();
    for (const f of selected) {
      if (seen.has(f.name)) throw new Error();
      seen.add(f.name);
      if (f.name === configFile) { config = decoder.decode(await f.arrayBuffer()); continue; }
      const raw = isOffice(f.name) || !supported(f.name);
      const bytes = supported(f.name) ? new Uint8Array(await f.arrayBuffer()) : new Uint8Array();
      input.push({ path: f.name, content: raw ? bytes : decoder.decode(bytes).replace(/\r\n?/g, '\n') });
    }
    if (!input.length) throw new Error();
    files = input;
    configText = config;
    sample = 'local';
    fixed = edited = false;
    heading();
    showFile(0);
    schedule(0);
  } catch { toast(t.loadError); }
}
$('lang').addEventListener('click', () => {
  lang = lang === 'zh' ? 'en' : 'zh';
  language();
  if (sample !== 'local' && !edited) loadSample(sample, fixed);
  else { heading(); showFile(active); schedule(0); }
});
for (const b of all('[data-sample]')) b.addEventListener('click', () => loadSample(b.dataset.sample));
for (const b of all('[data-mode]')) b.addEventListener('click', () => copyMode(b.dataset.mode));
$('load').addEventListener('click', () => $('upload').click());
$('upload').addEventListener('change', event => {
  const selected = Array.from(event.target.files);
  event.target.value = '';
  openLocal(selected);
});
$('reset').addEventListener('click', () => loadSample(sample === 'local' ? 'report' : sample));
function editRules(create = false) {
  if (active === -1) { showFile(0); return; }
  openBuilder({
    t, lang, files, active, configText, toast, create, hints, json: () => showFile(-1),
    apply: text => {
      configText = text;
      if (!edited) { edited = true; heading(); }
      schedule(0);
    },
  });
}
$('editrules').addEventListener('click', () => editRules());
$('fixed').addEventListener('click', () => {
  if (sample === 'local') save(configFile, configText);
  else loadSample(sample, true);
});
$('share').addEventListener('click', () => {
  // Whitelist only the sample and language. User input, file names and configs stay local.
  copyText(scenarioURL(import.meta.url, lang, sample, fixed).href);
});
$('copycmd').addEventListener('click', () => copyText($('snippet').textContent));
$('copyfix').addEventListener('click', () => { if (report) copyText(format(report, 'prompt')); });
$('save').addEventListener('click', () => { if (report) save('lint-report.json', format(report, 'json')); });
editor.addEventListener('input', () => {
  if (active === -1) configText = editor.value;
  else files[active].content = editor.value;
  if (!edited) { edited = true; heading(); }
  lines();
  schedule();
});
editor.addEventListener('scroll', () => { $('gutter').scrollTop = editor.scrollTop; });
language();
const params = new URLSearchParams(location.search);
const exampleParam = params.get('example') || document.documentElement.dataset.example;
loadSample(['report', 'scripts', 'copy'].includes(exampleParam) ? exampleParam : 'report', params.get('fixed') === '1', true);
