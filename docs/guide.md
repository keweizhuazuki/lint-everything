# Lint Everything guide

[English](../README.md) · [中文](../README.zh-CN.md) · [Examples](../examples/launch) · [Contract recipes](../skills/lint-everything/references/contracts.md)

## Browser playground

[Open the playground](https://keweizhuazuki.github.io/lint-everything/) in a modern browser. The examples and selected files run in a Web Worker on this device. **Copy demo link** shares only a built-in example, its corrected state and language. It disappears for local files and edited samples. The [report](https://keweizhuazuki.github.io/lint-everything/), [README](https://keweizhuazuki.github.io/lint-everything/readme/) and [draft](https://keweizhuazuki.github.io/lint-everything/draft/) examples each have a direct link in both languages.

1. Choose **Check my files**. Select files from one folder together, including any local files your document links to. The browser sees file names, not their parent directories. For nested paths use the CLI.
2. Choose **Compare numbers** or **Edit rules**. Pick the authoritative file, then a CSV/TSV column to sum, a JSON Pointer or a saved Excel cell such as `Summary!B4`. Edit the template to match a single line, with `{value}` replacing the value. For Word and PowerPoint, confirm the suggested wording or type it from the document. The editor can suggest up to 80 numeric Excel addresses and 25 short templates. You can enter a different address or template.
3. Check suggestions before choosing **Apply & check**. They use a limited sample and can't determine whether a column is additive, or even whether it describes the same metric. You can also require or forbid a phrase. Use **Edit JSON** to work with multi-target rules.
4. **View details** shows the chosen selector, the computed number when applicable and the first claim in each document. Click a file to inspect it. **Save rules** downloads the config. Put it in the project root as `.lint-everything.json` or include it with the same files on the next visit. Check the name after downloading, since browsers can rename dotfiles. **JSON** in the results panel downloads the report instead.

The playground accepts up to 128 files, 8 MiB per file and 64 MiB in total. Text must be UTF-8. Edits affect only an in-memory copy. Check downloaded files for sensitive paths, labels or numbers before sharing. Use the offline CLI for material that must stay on an isolated machine.

## Local use

Clone a reviewed version to run without installing dependencies.

```sh
git clone https://github.com/keweizhuazuki/lint-everything.git
cd lint-everything
node skills/lint-everything/scripts/lint.mjs examples/launch
node skills/lint-everything/scripts/lint.mjs --rules
node skills/lint-everything/scripts/lint.mjs --explain fact-mismatch
```

After installing as a dev dependency, use `npx lint-everything`. A project-local binary also works from package scripts. Node.js 22+ is required. Git is required for the index and history comparisons. No configuration is written automatically.

| Command arguments | Effect |
| --- | --- |
| No paths or `.` | Scan supported files under the current directory |
| `docs/ brief.docx` | Limit the scan to named paths |
| `--root reports .` | Resolve paths and config inside `reports` |
| `--staged` | Scan the full Git index from the repository root, including unchanged tracked files |
| `--since REF` | Compare complete snapshots and gate only new findings |
| `--stdin-name memo.md -` | Read a document on stdin with a virtual path |
| `--config checks.json` | Replace config discovery with a project-relative file |
| `--from FILE` | Add one comparison for each explicit target file. Use a selector plus `--match` |
| `--evidence` | Include source details and first-claim locations in text and JSON |
| `--config -` | Supply config through stdin for a read-only, one-off review |
| `--no-config` | Disable project config |
| `--example` | Print a sample JSON config |
| `--strict` | Make warnings fail too |
| `--format text¦json¦github¦sarif¦prompt` | Choose a single output type |

**Exit 0** means the selected threshold passed. **Exit 1** means findings reached that threshold. **Exit 2** means a bad invocation, invalid config, no supported files, a resource limit or another incomplete scan. A damaged Office document itself produces an `office-read` error finding. Check the coverage lists before treating a result as complete.

Standard input examples for POSIX shells follow.

```sh
printf '%s\n' 'Draft [^1]' | npx lint-everything --stdin-name note.md -
printf '%s' '{"checks":[{"id":"internal","files":"*.md","forbid":"draft.local","message":"Use a public link."}]}' |
  npx lint-everything --config - README.md
```

## One-off comparisons

From a clone of this repository, run the following example. It needs Node.js 22+ only.

```sh
node skills/lint-everything/scripts/lint.mjs --from examples/launch/signups.csv --sum signups --match "Signups: {value}" examples/launch/launch.md
```

```text
SOURCE examples/launch/signups.csv · Σ signups · 2 rows = 118
       → examples/launch/launch.md:3:10  ·  match  ·  1 claim
```

Replace the example with your own files. The source is a separate file. Choose one selector and give one or more target paths, or use `-` for a single document on stdin. Each target must contain at least one claim.

| Source | Selector | Template |
| --- | --- | --- |
| CSV or TSV | `--sum signups` | `--match "Signups: {value}"` |
| JSON or JSONC | `--pointer /release/version` | `--match "Version {value}"` |
| Excel | `--cell 'Summary!B4'` | `--match "Total {value} units"` |

Use single quotes for a literal exclamation mark in Bash or PowerShell. Windows Command Prompt uses double quotes. Paths resolve from the working directory or explicit `--root`. Direct comparisons keep active project rules and skip duplicate checks for the same target, source, selector and wording. If the project disables a comparison rule, review it first. An isolated check can use `--no-config`. For directories or Git snapshots use saved facts.

`--from` enables `--evidence` automatically. In text and JSON it reveals selectors and numeric source values, including matches. Raw string values stay hidden. Only the first matching location is shown in the comparison summary. Mismatches are still listed individually in findings. A missing source produces a single diagnostic and marks every affected target unavailable.

## Project config

Use `.lint-everything.json` at the scan root. A single directory argument with its own config becomes the root. An explicit `--root` takes priority. Config paths always use forward slashes within the root. Unknown fields, malformed JSON and duplicate config keys are rejected.

```json
{
  "ignore": ["generated/**", "**/*.min.js"],
  "rules": {
    "placeholder": "error",
    "open-fence": "warn"
  },
  "checks": [
    {
      "id": "required-owner",
      "files": "release/*.md",
      "require": "Owner",
      "message": "Name a release owner."
    }
  ]
}
```

- `rules` maps a built-in ID to `error`, `warn` or `off`. Inspect all IDs with `--rules`.
- `ignore` uses globs. `*` matches within a path segment, `?` matches one character, a complete `**` segment matches any number of folders. Use `**/*.md` for nested Markdown as well as root files.
- `checks` evaluate a case-sensitive literal per matching file. Use one of `require` or `forbid`. They include code examples. Only give trusted repair instructions in `message`.
- `facts` compare declared claims to local source values. Use [these recipes](../skills/lint-everything/references/contracts.md) for CSV sums, Excel cells and JSON pointers. Avoid labels that match several different metrics.

A partial scan activates facts that touch any requested file or folder. Other participants and the nearest package manifest can be read as supporting inputs. Those files are used for parsing and comparisons. General pattern checks run on selected files. A full-root scan also detects absent targets.

## Incremental adoption

```sh
npx lint-everything --since HEAD
npx lint-everything --staged --since HEAD --strict
```

Run at a Git root. The first compares the working tree to a local commit, including untracked, unignored files. The second compares the staged snapshot to that commit. Both sides are scanned completely, so a new broken link or stale number can surface in an unchanged document. There is no saved baseline file. Ordinary scans still show everything.

Comparisons match the path, rule, severity, diagnosis, repair, Office location where available and line content when present. Moving the same line is usually quiet. Editing that line or adding a duplicate can create a new finding. Config is read independently from each snapshot. Review policy changes and check `comparison.existing`, `resolved` and `added` in JSON. The `findings` array and warning/error counts cover additions only. `facts` still describes all current comparisons.

For a pull request checkout, use `fetch-depth: 0` or fetch the specific base commit first. Set the action input `since` to the base SHA. Unknown or unavailable commits fail with exit 2. This mode uses the whole repository. It cannot be combined with a path filter or stdin.

## Automation

For a GitHub Actions job, run the action after checkout with read-only contents permission. The action resolves `path` and `config` from the checkout root. It accepts one path, `strict: 'true'` or `'false'` and an optional config path. Outputs are `files`, `errors` and `warnings`. Protect policy files through code review.

For [pre-commit](https://pre-commit.com/), add this repo entry under `repos`.

```yaml
- repo: https://github.com/keweizhuazuki/lint-everything
  rev: v0.3.0
  hooks:
    - id: lint-everything
```

Use `--format github` for annotations or `--format sarif` to write a SARIF 2.1.0 document to stdout. Capture the exit code before uploading a report. Office findings describe the part or cell in their messages. No fictional source line is attached to a ZIP file.

## JavaScript API

```js
import { scan } from 'lint-everything'

const result = await scan([
  { path: 'brief.md', content: 'Signups: 128' },
  { path: 'counts.csv', content: 'signups\n72\n46\n' }
], {
  config: { facts: [{
    id: 'total', from: 'counts.csv', sum: 'signups',
    in: 'brief.md', match: 'Signups: {value}'
  }] }
})
console.log(result.findings[0].expected) // 118
```

The API accepts unique relative paths and either UTF-8 strings or `Uint8Array` bytes. Provide `inventory` with additional existing paths for relative links. In Node versions without raw DEFLATE streams, pass `inflate: (data, size) => inflateRawSync(data, { maxOutputLength: Math.max(1, size) })` from `node:zlib` for compressed Office files. The CLI already does so.

## Coverage and limits

- **Discovery** uses Git's tracked and unignored file list inside worktrees. A plain folder is traversed directly. Standard output and dependency directories such as `node_modules`, `dist`, `build`, `vendor` and `.venv` are skipped. Directory walks omit symbolic links. Explicit unsupported paths fail. Unsupported files in a directory appear in the JSON `skipped` list. Ignored paths and excluded directories do not.
- **Text** must be UTF-8. Built-ins inspect common source, prose, configuration and data extensions. Most source languages get pattern checks only. These checks complement language-specific tools. Read the [extension list and limits](../skills/lint-everything/scripts/catalog.mjs).
- **Markdown** supports common inline and definition-style relative links. Absolute paths, paths outside the scan root, remote URLs and anchor validity are out of scope. Fenced examples are excluded from citation, placeholder, link and fact checks. npm script checks include examples and use the nearest available manifest. Skill checks cover common YAML frontmatter patterns only.
- **Data** uses strict JSON and line-oriented JSON, JSONC for `*.jsonc`, TypeScript and JavaScript configs, [VS Code settings](https://code.visualstudio.com/Docs/languages/json) and [Dev Containers](https://containers.dev/overview.html), comma-delimited CSV or tab-delimited TSV with a header. CSV sums use exact signed decimal arithmetic and accept grouped thousands. Decimal points use `.`. A blank, nonnumeric or ambiguous input cannot establish a sum. JSON numbers and XLSX numeric cells use JavaScript number precision. Match the unformatted value. Do not infer dates, units or percentages.
- **Office** reads standard UTF-8 XML parts from unencrypted DOCX, PPTX and XLSX packages. Word paragraphs, headers, footers, slide paragraphs, shared strings, common cell errors and cached values are covered. ZIP64, legacy binary Office, encrypted packages, charts, speaker notes, screenshots, OCR, rendering and recalculation are outside scope. A formula cache may be stale.
- **Limits** include 5,000 inputs, 8 MiB per file, 64 MiB total input, 256 KiB config, 250,000 text lines per file, 500,000 CSV fields, 1,000 findings, 4,096 ZIP entries, 16 MiB per XML part and 48 MiB of inspected XML per package. Split larger jobs. Prefer a narrow review in an isolated directory for untrusted files.
- **Privacy** covers local processing. Paths, numeric comparisons, sheet names and configured hints are included in output. Read [SECURITY.md](../SECURITY.md) before sharing reports.
