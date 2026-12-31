import { comparisonSuggested, preferredSource, selectors, selectorKind, templates, uniqueId } from './engine/author.mjs';
import { readJson } from './engine/data.mjs';
import { validate } from './engine/config.mjs';
import { limits, supported } from './engine/catalog.mjs';

const $ = id => document.getElementById(id);
const dialog = $('builder'), form = $('rule-form');
const field = key => $('rule-' + key);
const value = key => field(key).value;
let options, config, selected;

function fill(element, choices) {
  element.replaceChildren(...choices.map(item => new Option(item, item)));
}
function fieldset(id, show) {
  $(id).disabled = !show;
  $(id).hidden = !show;
}
function error(message = '') {
  field('error').textContent = message;
  field('error').hidden = !message;
}
function findFile(path) {
  return options.files.find(file => file.path === path);
}
function changeSelector() {
  const source = findFile(value('source'));
  if (!source) return;
  const kind = selectorKind(source.path);
  $('selector-label').textContent = options.t[kind];
  const choices = options.hints.get(source.path)?.choices;
  const picks = choices ? choices.map(item => item.address) : selectors(source);
  if (choices) $('selectors').replaceChildren(...choices.map(item => new Option(item.label, item.address)));
  else fill($('selectors'), picks);
  field('selector').value = picks.length === 1 ? picks[0] : '';
  field('selector').placeholder = { sum: 'signups', pointer: '/version', cell: 'Summary!B4' }[kind];
}
function changeTemplate() {
  const target = findFile(value('target'));
  const picks = options.hints.get(target?.path)?.templates ?? templates(target?.content);
  fill($('claim-options'), picks);
  field('match').value = picks.length === 1 ? picks[0] : '';
  field('match').placeholder = options.lang === 'zh' ? '注册总数为 {value} 人' : 'Signups: {value}';
}
function fields(existing) {
  const { files, t, active } = options;
  const kind = value('type'), fact = kind === 'fact';
  const eligible = files.filter(f => supported(f.path)).map(f => f.path);
  const sources = eligible.filter(selectorKind).sort((a, b) =>
    Number(preferredSource(b)) - Number(preferredSource(a)));
  const targets = eligible.filter(p => !/\.(?:csv|tsv|xlsx|jsonc?)$/i.test(p));
  const current = files[active]?.path;
  const initial = existing?.in;
  const target = Array.isArray(initial) ? initial[0] : initial;
  const invalid = fact && existing && ((Array.isArray(initial) && initial.length !== 1) ||
    !sources.includes(existing.from) || !targets.includes(target));
  const empty = fact && (!sources.length || !targets.length);
  fieldset('fact-fields', fact && !invalid && !empty);
  fieldset('literal-fields', !fact);
  $('apply-rule').disabled = !!(invalid || empty);
  error(invalid ? t.advanced : empty ? t.pickFiles : '');
  if (invalid || empty) return;
  if (fact) {
    fill(field('source'), sources);
    fill(field('target'), targets);
    field('source').value = existing?.from ?? sources[0];
    field('target').value = target ?? (targets.includes(current) ? current : targets[0]);
    changeSelector();
    changeTemplate();
    if (existing) {
      field('selector').value = existing[selectorKind(existing.from)];
      field('match').value = existing.match;
    }
  } else {
    fill($('paths'), eligible);
    field('glob').value = existing?.files ?? (eligible.includes(current) ? current : eligible[0] ?? '**/*.md');
    field('literal').value = existing?.[kind] ?? '';
    field('advice').value = existing?.message ?? '';
  }
}
function choose() {
  selected = [...(config.facts ?? []), ...(config.checks ?? [])].find(entry => entry.id === value('id'));
  $('remove-rule').hidden = !selected;
  const possible = comparisonSuggested(options.files.map(f => f.path));
  field('type').value = selected ? selected.from ? 'fact' : selected.forbid ? 'forbid' : 'require' :
    possible ? 'fact' : 'forbid';
  fields(selected);
}

export function openBuilder(state) {
  options = state;
  const { configText, t } = options;
  try {
    if (new TextEncoder().encode(configText).length > limits.config) throw new Error();
    const parsed = readJson(configText, () => {});
    if (!parsed.valid) throw new Error();
    config = parsed.value;
    validate(config);
  } catch {
    options.json();
    options.toast(t.badConfig);
    return;
  }
  const entries = [...(config.facts ?? []), ...(config.checks ?? [])];
  field('id').replaceChildren(new Option(t.create, ''), ...entries.map(entry => new Option(entry.id, entry.id)));
  field('id').value = state.create ? '' : entries[0]?.id ?? '';
  choose();
  dialog.showModal();
}
function commit(remove) {
  const type = value('type'), next = structuredClone(config);
  if (selected) {
    const key = selected.from ? 'facts' : 'checks';
    next[key] = next[key].filter(entry => entry.id !== selected.id);
    if (!next[key].length) delete next[key];
  }
  if (!remove) {
    const id = selected?.id ?? uniqueId(next, type);
    if (type === 'fact') {
      const from = value('source'), match = value('match');
      if (match.split('{value}').length !== 2 || !match.replace('{value}', '').trim()) return error(options.t.badMatch);
      (next.facts ??= []).push({ id, from, [selectorKind(from)]: value('selector'), in: value('target'), match });
    } else {
      (next.checks ??= []).push({ id, files: value('glob'), [type]: value('literal'),
        message: value('advice'), ...(selected?.severity && { severity: selected.severity }) });
    }
  }
  try { validate(next); }
  catch (err) { return error(err.message); }
  options.apply(JSON.stringify(next, null, 2));
  dialog.close();
}
field('id').addEventListener('change', choose);
field('type').addEventListener('change', () => fields());
field('source').addEventListener('change', changeSelector);
field('target').addEventListener('change', changeTemplate);
$('close-builder').addEventListener('click', () => dialog.close());
$('raw-json').addEventListener('click', () => { options.json(); dialog.close(); });
$('remove-rule').addEventListener('click', () => commit(true));
form.addEventListener('submit', event => { event.preventDefault(); commit(false); });
dialog.addEventListener('close', () => {
  for (const input of form.querySelectorAll('input')) input.value = '';
  for (const el of form.querySelectorAll('select:not(#rule-type),datalist')) el.replaceChildren();
  error();
  options = config = selected = undefined;
});
