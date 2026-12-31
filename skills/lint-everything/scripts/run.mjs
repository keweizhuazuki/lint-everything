import { inflateRawSync } from 'node:zlib';
import { scan } from './engine.mjs';
import { workspace } from './workspace.mjs';
import { demo } from './demo.mjs';

async function inspect(input, strict, contexts) {
  const report = await scan(input.files, {
    config: input.config, strict, exists: input.exists, contexts,
    inflate: (bytes, size) => inflateRawSync(bytes, { maxOutputLength: Math.max(1, size) }),
  });
  if (input.ignored?.length) {
    report.skipped = [...new Set([...report.skipped, ...input.ignored])].sort();
    report.summary.skipped = report.skipped.length;
  }
  return report;
}

// Compare multisets rather than line numbers. An insertion above an existing issue
// shouldn't block a PR. A second copy of the same issue still needs review.
// Context stays in memory and is never serialized into reports or baseline files.
function difference(before, after, contexts, base, strict) {
  const lines = new Map(), remaining = new Map();
  function key(finding) {
    const { line, column, ...stable } = finding;
    const context = contexts.get(finding);
    if (!lines.has(context)) lines.set(context, lines.size);
    return JSON.stringify([stable, lines.get(context)]);
  }
  for (const f of before.findings) {
    const k = key(f);
    remaining.set(k, (remaining.get(k) ?? 0) + 1);
  }
  const findings = after.findings.filter(f => {
    const k = key(f), count = remaining.get(k) ?? 0;
    if (!count) return true;
    remaining.set(k, count - 1);
    return false;
  });
  const existing = after.findings.length - findings.length;
  const errors = findings.filter(f => f.severity === 'error').length, warnings = findings.length - errors;
  return {
    ...after, summary: { ...after.summary, errors, warnings }, findings,
    comparison: { base, existing, resolved: before.findings.length - existing, added: findings.length },
    exitCode: errors || (strict && warnings) ? 1 : 0,
  };
}

export async function run(args) {
  if (args.demo) return inspect(demo(args.fixed), args.strict);
  if (args.since === undefined) return inspect(workspace(args), args.strict);
  if (args.paths?.some(p => p !== '.' && p !== './') || args.config === '-')
    throw new Error('--since compares whole projects. Omit paths and stdin or use --root.');
  const options = { ...args, paths: [] };
  const contexts = new WeakMap();
  const base = workspace({ ...options, revision: args.since });
  const before = await inspect(base, args.strict, contexts);
  const after = await inspect(workspace(options), args.strict, contexts);
  return difference(before, after, contexts, base.commit, args.strict);
}
