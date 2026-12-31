// Node adapter. The engine only sees virtual paths and bytes, just like the browser.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { clean, configFile, isMarkdown, limits, stubs, supported } from './catalog.mjs';
import { parents } from './engine.mjs';
import { uniqueId } from './author.mjs';
import { glob, targetFiles, validate } from './config.mjs';
import { readJson } from './data.mjs';

const slash = p => p.split(path.sep).join('/');
const skipped = p => p.split('/').slice(0, -1).some(part => stubs.has(part));
const cap = limits.total + 1024 * 1024;
function git(cwd, args, options = {}) {
  try {
    return execFileSync('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', ...args], {
      cwd, windowsHide: true, env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' },
      stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: cap, ...options,
    });
  } catch { throw new Error('Git could not read the repository snapshot. Check the working directory and index.'); }
}

function splitNames(buffer) {
  return new TextDecoder('utf-8', { fatal: true }).decode(buffer).split('\0').filter(Boolean);
}

function relative(root, file) {
  const p = path.relative(root, path.resolve(root, file));
  if (p === '..' || p.startsWith('..' + path.sep) || path.isAbsolute(p))
    throw new Error('Use paths inside one project or set --root to their common parent.');
  return slash(p);
}

function disk(root) {
  const memo = new Map();
  function stat(file) {
    if (memo.has(file)) return memo.get(file);
    let result;
    if (!file || (!file.includes('\\') && !file.includes(':') && !file.split('/').some(s => s === '..' || !s))) {
      const parent = file.slice(0, Math.max(0, file.lastIndexOf('/')));
      if (!parent || stat(parent)?.isDirectory()) {
        const info = fs.lstatSync(path.join(root, file), { throwIfNoEntry: false });
        if (info && !info.isSymbolicLink() && (info.isDirectory() || info.isFile())) result = info;
      }
    }
    memo.set(file, result);
    return result;
  }
  function read(file, limit) {
    const info = stat(file);
    if (!info?.isFile()) throw new Error('Cannot read regular file ' + clean(file));
    if (info.size > limit) throw new Error('File exceeds size limit — ' + clean(file));
    return fs.readFileSync(path.join(root, file));
  }
  function* walk(folder) {
    for (const entry of fs.readdirSync(path.join(root, folder), { withFileTypes: true })) {
      const file = folder ? folder + '/' + entry.name : entry.name;
      if (entry.isDirectory() && !stubs.has(entry.name) && !entry.isSymbolicLink()) yield* walk(file);
      else if (entry.isFile()) yield file;
    }
  }
  function list() {
    let inGit = false;
    try { inGit = git(root, ['rev-parse', '--is-inside-work-tree']).toString().trim() === 'true'; }
    catch { /* Git is optional for ordinary directory scans. */ }
    return inGit ? splitNames(git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--'])) : walk('');
  }
  function batch(files) {
    let total = 0;
    return files.map(p => {
      const content = read(p, Math.min(limits.bytes, limits.total - total));
      total += content.length;
      return content;
    });
  }
  return { stat, read, list, batch, exists: p => !!stat(p) };
}

// A complete Git snapshot, including unchanged sources and link targets. No checkout or filters.
function snapshot(root, ref) {
  if (git(root, ['rev-parse', '--show-prefix']).toString().trim())
    throw new Error('Use --staged or --since at the Git root.');
  let commit;
  if (ref !== undefined) {
    if (!ref || ref.startsWith('-') || ref.length > 512 || /[\0\r\n]/.test(ref)) throw new Error('Invalid --since reference.');
    try {
      commit = git(root, ['rev-parse', '--verify', '--end-of-options', ref + '^{commit}']).toString().trim();
    } catch { throw new Error('Cannot resolve --since locally. Check the ref and checkout depth.'); }
    if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(commit)) throw new Error('Invalid commit ID.');
  }
  const blobs = new Map(), dirs = new Set();
  const args = commit ? ['ls-tree', '-rz', '--full-tree', commit] : ['ls-files', '-z', '--stage'];
  for (const line of splitNames(git(root, args))) {
    const fields = line.slice(0, line.indexOf('\t')).split(' ');
    const mode = fields[0], oid = fields[commit ? 2 : 1];
    if (!commit && fields[2] !== '0') throw new Error('Resolve unmerged entries before scanning the index.');
    if (!['100644', '100755'].includes(mode)) continue;
    const file = line.slice(line.indexOf('\t') + 1);
    blobs.set(file, oid);
    for (let i = file.lastIndexOf('/'); i > 0; i = file.lastIndexOf('/', i - 1)) dirs.add(file.slice(0, i));
  }
  function batch(files, limit = limits.bytes) {
    if (!files.length) return [];
    const input = files.map(p => blobs.get(p)).join('\n') + '\n';
    const sizes = git(root, ['cat-file', '--batch-check=%(objectsize)'], { input })
      .toString().trim().split('\n').map(Number);
    if (sizes.length !== files.length || sizes.some(n => !Number.isSafeInteger(n) || n < 0 || n > limit) ||
        sizes.reduce((a, b) => a + b, 0) > limits.total) throw new Error('Git snapshot exceeds scan limits.');
    const bytes = git(root, ['cat-file', '--batch'], { input });
    let from = 0;
    return files.map((p, i) => {
      const start = bytes.indexOf(10, from) + 1;
      if (!start || bytes.toString('ascii', from, start - 1) !== blobs.get(p) + ' blob ' + sizes[i])
        throw new Error('Cannot read the staged snapshot.');
      from = start + sizes[i] + 1;
      return bytes.subarray(start, from - 1);
    });
  }
  return {
    commit, list: () => blobs.keys(), batch, read: (p, limit) => batch([p], limit)[0],
    exists: p => blobs.has(p) || dirs.has(p),
    stat: p => blobs.has(p) ? { isFile: () => true } : undefined,
  };
}

export function parseConfig(bytes) {
  if (bytes.length > limits.config) throw new Error('Config is larger than 256 KiB.');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const parsed = readJson(text, (id, where) => {
    throw new Error('Invalid ' + configFile + ' — ' + id + ' at line ' + where.line + '.');
  });
  return validate(parsed.value);
}

function readInput(limit) {
  const chunks = [], buf = Buffer.alloc(65536);
  let size = 0, n;
  while ((n = fs.readSync(0, buf)) > 0) {
    if ((size += n) > limit) throw new Error('Standard input exceeds the size limit.');
    chunks.push(Buffer.from(buf.subarray(0, n)));
  }
  return Buffer.concat(chunks);
}

export function workspace(args) {
  let root = path.resolve(args.root ?? '.');
  const requested = args.paths ?? [], stdin = requested.includes('-');
  if (stdin && requested.length !== 1) throw new Error('Use - on its own to read stdin.');
  if (args.staged && requested.length) throw new Error('--staged reads the whole index and takes no paths.');
  if (!args.root && requested.length === 1 && !stdin && !args.config) {
    const item = path.resolve(requested[0]);
    const isDir = fs.lstatSync(item, { throwIfNoEntry: false })?.isDirectory();
    const outside = path.relative(root, item).split(path.sep)[0] === '..' || path.isAbsolute(path.relative(root, item));
    if (outside || (isDir && fs.existsSync(path.join(item, configFile))))
      root = isDir ? item : path.dirname(item);
  }
  if (!fs.statSync(root, { throwIfNoEntry: false })?.isDirectory()) throw new Error('Invalid project root.');
  const view = args.staged || args.revision !== undefined ? snapshot(root, args.revision) : disk(root);
  const configFromStdin = args.config === '-';
  if (stdin && configFromStdin) throw new Error('Cannot use stdin for both a document and a config.');
  const cfgPath = relative(root, configFromStdin ? configFile : args.config ?? configFile);
  let config = validate();
  if (configFromStdin) config = parseConfig(readInput(limits.config));
  else if (!args.noConfig && (args.config || view.exists(cfgPath))) config = parseConfig(view.read(cfgPath, limits.config));
  const chosen = new Set(), support = new Set(), folders = [], ignored = [];
  const exclude = p => p === cfgPath || p === configFile || p.endsWith('/' + configFile) || config.ignore.some(g => glob(p, g));
  const virtual = stdin ? relative(root, args.stdinName ?? 'stdin.md') : null;
  if (stdin) {
    if (!supported(virtual) || exclude(virtual)) throw new Error('Expected a supported --stdin-name.');
    chosen.add(virtual);
  } else if (args.staged || !requested.length) folders.push('');
  else for (const input of requested) {
    const file = relative(root, args.root ? input : path.resolve(input));
    const info = view.stat(file);
    if (!info) throw new Error('Missing or non-regular path — ' + clean(input));
    if (info.isDirectory()) folders.push(file);
    else {
      if (!supported(file)) throw new Error('Unsupported input — ' + clean(file));
      if (exclude(file)) throw new Error('Input excluded by config — ' + clean(file));
      chosen.add(file);
    }
  }
  if (args.compare) {
    if (folders.length || !chosen.size)
      throw new Error('--from requires explicit target files, not directories.');
    const from = relative(root, args.root ? args.compare.from : path.resolve(args.compare.from));
    if (chosen.has(from)) throw new Error('Choose a source separate from the target files.');
    if (exclude(from)) throw new Error('Source excluded by config — ' + clean(from));
    if (['fact-source', 'fact-missing', 'fact-mismatch'].some(id => config.rules[id] === 'off'))
      throw new Error('The project disables a comparison rule. Review it or use --no-config for a separate comparison.');
    const targets = [...chosen].filter(p => !config.facts.some(f =>
      f.from === from && f.match === args.compare.match && f.sum === args.compare.sum &&
      f.cell === args.compare.cell && f.pointer === args.compare.pointer && targetFiles(f).includes(p)));
    if (targets.length) {
      const fact = { id: uniqueId(config, 'fact'), ...args.compare, from, in: targets };
      config = validate({ ...config, facts: [...config.facts, fact] });
    }
  }
  if (folders.length) {
    for (const p of view.list()) {
      if (!folders.some(folder => !folder || p.startsWith(folder + '/'))) continue;
      if (skipped(p) || exclude(p)) continue;
      if (!supported(p)) { ignored.push(p); continue; }
      if (view.stat(p)?.isFile()) chosen.add(p);
    }
  }
  const full = folders.includes('');
  config.facts = config.facts.filter(f => {
    const participants = [f.from, ...targetFiles(f)];
    if (!full && !participants.some(p => chosen.has(p) || folders.some(dir => p.startsWith(dir + '/')))) return false;
    for (const p of participants) {
      if (!chosen.has(p) && !exclude(p) && view.stat(p)?.isFile()) support.add(p);
    }
    return true;
  });
  for (const p of chosen) {
    if (!isMarkdown(p)) continue;
    const manifest = parents(p).find(m => view.stat(m)?.isFile());
    if (manifest && !chosen.has(manifest) && !exclude(manifest)) support.add(manifest);
  }
  const names = [...chosen, ...support].filter(p => p !== virtual).sort();
  if (names.length > limits.files) throw new Error('More than ' + limits.files + ' files. Narrow the scan.');
  if (!chosen.size && !config.facts.length && args.revision === undefined) throw new Error('No supported files to scan.');
  const data = view.batch(names);
  const files = names.map((path, i) => ({ path, content: data[i], support: support.has(path) }));
  if (stdin) {
    files.push({ path: virtual, content: readInput(limits.bytes) });
  }
  return { files, config, exists: view.exists, ignored, commit: view.commit };
}
