# Lint Everything

[**Try the playground →**](https://keweizhuazuki.github.io/lint-everything/) · [中文说明](README.zh-CN.md) · [Agent Skill](skills/lint-everything/SKILL.md) · [Rule guide](docs/guide.md) · [Suggest a check](https://github.com/keweizhuazuki/lint-everything/issues/new?template=check.yml)

**The AI wrote “128 signups.” Your CSV says 118.** Lint Everything checks the numbers in your reports and slides against a source you choose. It also catches broken links, unfinished drafts and commands that don't exist. No model or API key required.

[![The report claims 128 signups. The CSV contains 72 web and 46 mobile signups. Lint Everything flags the mismatch on line 3.](docs/receipt.svg)](https://keweizhuazuki.github.io/lint-everything/)

## Try it in 30 seconds

Try a mistake in your browser. Click a finding to locate it, or **Show corrected** to see the same checks pass.

[Wrong report total](https://keweizhuazuki.github.io/lint-everything/?lang=en&example=report) · [Missing npm script](https://keweizhuazuki.github.io/lint-everything/?lang=en&example=scripts) · [Private links in a draft](https://keweizhuazuki.github.io/lint-everything/?lang=en&example=copy)

**Bring your own files.** Select a CSV and report together under **Check my files**. Choose **Compare numbers**, confirm the column and wording, then **Apply & check**. Save the rule for your next report. Files stay on your device. [How the editor works](docs/guide.md#browser-playground)

Prefer a terminal? Run these commands with Node.js 22+.

```sh
npx -y github:keweizhuazuki/lint-everything --demo
npx -y github:keweizhuazuki/lint-everything --demo --fixed
```

The first run **exits 1 on purpose**. It catches a wrong total, a missing file and an internal citation token. The second runs the same checks on corrected inputs and exits 0. Nothing is written to your project.

To check your own files, replace `--demo` with a path. The first download needs internet access. Once installed, the scanner works offline with no runtime dependencies.

```sh
npm install --save-dev github:keweizhuazuki/lint-everything
npx lint-everything .
npx lint-everything --staged
npx lint-everything --since HEAD
npx lint-everything docs/ --format prompt
```

**Already have lint debt?** Run `--since HEAD` to gate only new findings. It compares both snapshots, so deleting an image or editing a CSV can break an unchanged document. [How it works](docs/guide.md#incremental-adoption) · [Six-repository field test](docs/field-test.md)

### Check a number without writing a config

Have the CSV and report in the same folder? Tell the CLI what to add up and which words surround the claim. The source stays untouched.

```sh
npx lint-everything --from signups.csv --sum signups --match "Signups: {value}" report.md
```

You can also check a Word document and a slide deck against one saved Excel cell.

```sh
npx lint-everything --from results.xlsx --cell 'Summary!B4' --match "Signups: {value}" brief.docx deck.pptx
```

The result shows the source, calculation or cell, and the first matching location in each file. Use [the example project](examples/launch) to try it on files from this repository.

## What it catches

| Handoff | Example | Setup |
| --- | --- | --- |
| Report → reviewer | A private citation token, draft marker or sandbox link survived export | Built in |
| README → developer | A local file is missing or `npm run` names a nonexistent script | Built in |
| Data → dashboard | CSV rows shift, JSON keys repeat or a spreadsheet contains `#REF!` | Built in |
| Code → pull request | A focused test, omitted implementation or conflict marker remains | Built in |
| Agent Skill → user | The skill name disagrees with its folder or its description is absent | Built in |
| Data → report or slides | The CSV sums to 118, but the report says 128 | Declare the source once |
| Feedback → team rule | A release note still points to an internal preview host | Add a literal check |

## Make one correction stick

Use **Save rules** in the playground or create `.lint-everything.json` at the project root. Tell the checker which source you trust and how to find the claim.

```json
{
  "facts": [
    {
      "id": "signup-total",
      "from": "signups.csv",
      "sum": "signups",
      "in": ["report.md", "slides.pptx"],
      "match": "Signups: {value}"
    }
  ],
  "checks": [
    {
      "id": "no-preview-url",
      "files": "docs/**/*.md",
      "forbid": "staging.internal",
      "message": "Link to the public documentation."
    }
  ]
}
```

Each target must contain the claim. Every matching occurrence must agree. Missing labels and unreadable sources fail too. Point a fact at an [Excel cell or JSON field](skills/lint-everything/references/contracts.md) for a different source. Try the [working example](examples/launch) by changing the total in `launch.md`.

## Use with an agent

```sh
npx skills add keweizhuazuki/lint-everything --skill lint-everything
```

> Use $lint-everything to check this launch packet. Verify the total in the deck and memo against Summary!B4 in results.xlsx. Report findings first. Keep the source unchanged.

The skill includes the full checker. You can also [download the standalone Skill ZIP](https://github.com/keweizhuazuki/lint-everything/releases/download/v0.3.0/lint-everything-skill-0.3.0.zip) and extract it into your agent's skills folder. For a repair brief without source snippets, use `--format prompt`.

## Gate a pull request

```yaml
name: Handoff
on: [pull_request]
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
        with:
          persist-credentials: false
      - uses: keweizhuazuki/lint-everything@v0.3.0
        with:
          strict: 'true'
```

Pin third-party actions to reviewed commit SHAs for production. The action annotates files and exposes error, warning and file counts. For pre-commit, SARIF, stdin, library use and exact exit codes, see the [guide](docs/guide.md).

## Know the boundary

Built-in rules flag concrete patterns. Numeric checks need declared facts. The tool cannot establish authorship, independently verify sources, recalculate Excel formulas, inspect slide layout or check remote URLs. Keep your tests, specialist linters and human review. See [coverage and limits](docs/guide.md#coverage-and-limits).

## Contribute

Have a mistake the checker missed? [Send one failing example and one similar example that should pass](https://github.com/keweizhuazuki/lint-everything/issues/new?template=check.yml). If the tool caught something in your work, a star helps others find it.

[Contributing](CONTRIBUTING.md) · [Privacy](SECURITY.md) · [MIT license](LICENSE)
