// Public rule IDs double as stable keys for CI, config and editor integrations.
const entries = [
  ['ai-citation', 'error', 'An internal citation token survived export.',
    'Replace the token with a source the reader can open. Check the claim against that source.'],
  ['ai-link', 'error', 'A link points to a temporary AI workspace.',
    'Include the file with the deliverable and use a relative link or a published URL.'],
  ['placeholder', 'warn', 'A draft placeholder is still visible.',
    'Fill in the missing detail or remove the unfinished passage.'],
  ['merge-conflict', 'error', 'A Git conflict marker remains.',
    'Resolve the conflict and check both sides before publishing.'],
  ['credential', 'error', 'A token-shaped value or private key header was found. Value hidden.',
    'Inspect locally, remove sensitive values and rotate any exposed credentials.'],
  ['omitted-code', 'error', 'A comment stands in for omitted implementation.',
    'Restore the implementation or remove the placeholder after checking the surrounding code.'],
  ['focused-test', 'error', 'A test appears to select only part of the suite.',
    'Remove the focus marker and run the full test suite.'],
  ['missing-link', 'error', 'A relative file link has no target.',
    'Ship the linked file or correct its relative path, including letter case.'],
  ['empty-link', 'warn', 'A link leads nowhere.',
    'Supply the destination or use plain text.'],
  ['missing-note', 'error', 'A Markdown footnote has no definition.',
    'Add a matching definition with a verified source or remove the reference.'],
  ['open-fence', 'warn', 'A Markdown code fence is still open.',
    'Close the fence so the remaining document renders correctly.'],
  ['missing-script', 'error', 'A documented npm script is missing from the nearest package.json.',
    'Check the command against the intended package and document a working script.'],
  ['skill-metadata', 'error', 'An Agent Skill has missing or inconsistent metadata.',
    'Check SKILL.md frontmatter, name, description and parent folder.'],
  ['json-syntax', 'error', 'Invalid JSON.',
    'Check the syntax near this position. Strict JSON excludes comments and trailing commas.'],
  ['json-duplicate', 'error', 'A JSON object repeats a key.',
    'Keep one unambiguous value per key. Many parsers silently discard earlier entries.'],
  ['csv-syntax', 'error', 'A delimited record has invalid quoting.',
    'Quote fields containing delimiters or newlines and double internal quotes.'],
  ['csv-width', 'error', 'The record width differs from the header.',
    'Check the number of fields and quote embedded delimiters.'],
  ['csv-header', 'warn', 'A header is blank or repeated.',
    'Give each column a distinct name before relying on it.'],
  ['spreadsheet-error', 'error', 'A spreadsheet error value remains.',
    'Inspect references and inputs in the source workbook, recalculate and export again.'],
  ['review-markup', 'warn', 'The document still contains review markup.',
    'Review comments and tracked edits before distributing this copy.'],
  ['office-read', 'error', 'The Office package could not be inspected.',
    'Use an unencrypted DOCX, PPTX or XLSX and check the documented size limits.'],
  ['empty-file', 'warn', 'No readable content was found.',
    'Confirm this file is intentional. Check images and layout in a viewer.'],
  ['fact-source', 'error', 'A declared source value could not be computed.',
    'Check the source path, selector, data types and cached values.'],
  ['fact-missing', 'error', 'A required claim or target is missing.',
    'Restore the claim or update its template after verifying the intended wording.'],
  ['fact-mismatch', 'error', 'A claim disagrees with the source.',
    'Verify the source, then update every affected deliverable and rerun the check.'],
];

export const rules = Object.freeze(Object.fromEntries(entries.map(([id, severity, message, fix]) =>
  [id, Object.freeze({ id, severity, message, fix })])));
export const version = '0.2.0';
export const configFile = '.lint-everything.json';

export const limits = Object.freeze({
  files: 5000,
  bytes: 8 * 1024 * 1024,
  total: 64 * 1024 * 1024,
  config: 256 * 1024,
  archiveEntries: 4096,
  xmlBytes: 16 * 1024 * 1024,
  archiveBytes: 48 * 1024 * 1024,
  findings: 1000,
});

export const isOffice = path => /\.(?:docx|xlsx|pptx)$/i.test(path);
export const isMarkdown = path => /\.(?:md|mdx|markdown)$/i.test(path);
export const isProse = path => /\.(?:md|mdx|markdown|txt|rst|adoc|html?|tex|asciidoc|org)$/i.test(path);
export const isSource = path => /\.(?:[cm]?[jt]sx?|pyi?|go|rs|java|kt|kts|rb|swift|vue|svelte|php|cs|scala|c|cpp|cc|h|hpp|dart|lua|r|sh|bash|zsh|ps1|sql)$/i.test(path);
export function supported(path) {
  return isProse(path) || isSource(path) || isOffice(path) ||
    /\.(?:csv|tsv|jsonc?|code-workspace|jsonl|ndjson|yaml|yml|toml|ini|cfg|xml|css|scss|svg|graphql|proto|ipynb|srt|vtt|log)$/i.test(path) ||
    /(?:^|\/)(?:Dockerfile|Makefile|LICENSE|CHANGELOG|README|\.env\.example)$/i.test(path);
}

export const stubs = new Set(['.git', '.hg', '.svn', '.cache', '.venv', 'venv', 'node_modules',
  'vendor', '__pycache__', '.next', '.nuxt', '.turbo', 'coverage', 'target', 'build', 'dist', '_site']);
export const byName = (a, b) => a < b ? -1 : a > b ? 1 : 0;
export function clean(value) {
  return String(value).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g,
    c => '⟨U+' + c.charCodeAt(0).toString(16).padStart(4, '0') + '⟩');
}
