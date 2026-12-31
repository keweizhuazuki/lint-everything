import { isMarkdown, isOffice, isProse, isSource } from './catalog.mjs';
import { glob } from './config.mjs';
import { links, markExamples, skill, visible } from './markdown.mjs';

const citation = /(?:\uE200(?:cite|filecite|entity|navlist|image_group)\uE202|(?:\bturn\d+(?:search|view|file|news|image|fetch|open)\d+\b)|:contentReference\[oaicite:|\[oaicite:\d+|【\d+†[^】\n]{1,200}】|【(?:引用|来源|citation)[:：]\s*\d+†)/i;
const temporary = /\b(?:sandbox:\/(?:mnt\/data|home\/oai)\/|attachment:\/\/|file:\/\/\/(?:mnt\/data|home\/oai)\/)|(?:^|[\s("'=])\/mnt\/data\//i;
const placeholder = /(?:\b(?:TODO|FIXME|TBD|TK[ -]HERE)\b|lorem ipsum|\[(?:insert|replace|add|your)[ \t]+[^\]\n]{1,100}\](?![([]|:)|\{\{[ \t]*(?:your[ _-]|insert[ _-]|placeholder|company[ _-]?name)[^}\n]{0,80}\}\}|(?:此处(?:填写|插入|补充)|待(?:补充|填写|确认|完善|定稿)|点击此处添加(?:标题|文本)))/i;
const token = /(?:-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|\b(?:gh[pousr]_[a-zA-Z0-9]{36,255}|github_pat_[\w]{70,255}|(?:sk|rk)_live_[a-zA-Z0-9]{20,255}|sk-(?:proj-|ant-)?[\w-]{32,255}|AKIA[A-Z0-9]{16})\b)/;
const conflict = /^(?:<{7,}(?: |$)|>{7,}(?: |$)|\|{7,} )/;
const omission = /^\s*(?:\/\/|#|\/\*|<!--|--)\s*(?:\.{3}|…)?\s*(?:(?:rest of (?:the )?|other |remaining |previous |existing )(?:code|implementation|logic|methods?)\b.*(?:unchanged|omitted|\.{3}|…)|(?:其余|其他|剩余|原有)(?:代码|逻辑|部分).{0,12}(?:不变|省略)|(?:existing|previous) code\s*(?:\*\/|-->)?\s*$)/i;
const focused = /(?:^|[;{}]\s*|\s)(?:(?:it|describe|test|context|suite)(?:\.concurrent)?\.only|fit|fdescribe)\s*\(/;
const js = /\.(?:[cm]?[jt]sx?|vue|svelte)$/i;

export function checkFile(file, config, helpers, report) {
  const { path, rows } = file;
  const md = isMarkdown(path), prose = isProse(path) || isOffice(path), code = isSource(path);
  const checks = config.checks.filter(c => glob(path, c.files));
  const required = new Set(checks.filter(c => c.require));
  const definitions = new Set(), notes = [];
  const manifest = md ? helpers.packageFor(path) : null;
  if (!rows.some(r => r.text.trim())) report('empty-file', {});
  if (md) {
    skill(path, rows, report);
    markExamples(rows, report);
  }
  for (const row of rows) {
    const raw = row.text;
    const text = row.example ? '' : md ? visible(raw) : raw;
    function find(id, pattern, line = text) {
      const m = pattern.exec(line);
      if (m) report(id, { ...row, column: m.index + 1 });
    }
    find('credential', token, raw);
    find('merge-conflict', conflict, raw);
    find('ai-citation', citation);
    find('ai-link', temporary);
    if (prose) find('placeholder', placeholder);
    if (code) {
      find('omitted-code', omission);
      if (js.test(path) && !/^\s*(?:\/\/|\/?\*)/.test(text)) find('focused-test', focused);
    }
    if (md && text) {
      links(text, row, path, helpers.exists, report);
      const def = /^ {0,3}\[\^([^\]\s]{1,128})\]:/.exec(text);
      if (def) definitions.add(def[1]);
      for (const ref of text.matchAll(/\[\^([^\]\s]{1,128})\](?!:)/g))
        notes.push({ key: ref[1], line: row.line, column: ref.index + 1 });
    }
    if (manifest) {
      for (const m of raw.matchAll(/(?:^|[\s`$>])npm\s+run(?:-script)?\s+([\w:@/-]+)(?=$|[\s`;&|)])/g)) {
        if (!m[1].startsWith('-') && !Object.hasOwn(manifest.scripts ?? {}, m[1]) &&
            !/\bcd\s+|--if-present/.test(raw) && !raw.includes(' --workspace'))
          report('missing-script', { ...row, column: m.index + m[0].indexOf('npm') + 1 });
      }
    }
    for (const check of checks) {
      if (check.require && raw.includes(check.require)) required.delete(check);
      if (check.forbid) {
        const at = raw.indexOf(check.forbid);
        if (at >= 0) report(check.id, { ...row, column: at + 1 });
      }
    }
  }
  for (const check of required) report(check.id, {});
  for (const note of notes) if (!definitions.has(note.key)) report('missing-note', note);
}
