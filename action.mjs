import { appendFileSync } from 'node:fs';
import { run } from './skills/lint-everything/scripts/run.mjs';
import { format, summary } from './skills/lint-everything/scripts/formats.mjs';

try {
  const { INPUT_PATH: path = '.', INPUT_CONFIG: config, INPUT_SINCE: since, INPUT_STRICT: strict = 'false' } = process.env;
  if (config === '-' || path === '-' || !['true', 'false'].includes(strict)) throw new Error('Invalid action inputs.');
  const report = await run({
    root: process.cwd(), paths: [path], config: config || undefined,
    since: since || undefined, strict: strict === 'true',
  });
  console.log(format(report, 'github'));
  if (process.env.GITHUB_OUTPUT) {
    for (const key of ['errors', 'warnings', 'files'])
      appendFileSync(process.env.GITHUB_OUTPUT, key + '=' + report.summary[key] + '\n');
  }
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, '## Lint Everything\n\n' + summary(report) + '\n');
  process.exitCode = report.exitCode;
} catch (error) {
  const message = error.code ? 'Cannot read inputs. Check paths and encoding.' : error.message;
  console.error('::error::' + message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A'));
  process.exitCode = 2;
}
