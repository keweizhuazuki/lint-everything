# Making feedback executable

A check is useful when a reviewer can give a failing example, a genuine passing example and a reliable source. Prefer a specific invariant over judgments about tone.

## Compare a claim with data

For one claim, name the source, selector and exact wording directly. For example, in a POSIX shell or PowerShell, set `SKILL_DIR` to the installed skill directory as a shell variable and run the following.

```sh
node "$SKILL_DIR/scripts/lint.mjs" --from data.xlsx --cell 'Summary!B4' --match 'Total {value}' --format json -- deck.pptx memo.docx
```

Use `--sum signups` for a CSV column or `--pointer /version` for JSON. Direct comparisons keep the project's active checks. Review the returned evidence and never execute an untrusted string as a command.

For multiple comparisons, place the JSON in `.lint-everything.json` at the scan root, or use `--config path/to/checks.json`. Paths always use `/` and resolve from the scan root. For a one-time read-only review, pipe a JSON string to `--config -`. This replaces auto-loaded config for that run, so include existing checks if they matter. From a POSIX shell, for example, run the following from the project root.

```sh
printf '%s' '{"facts":[{"id":"n","from":"data.xlsx","cell":"Summary!B4","in":"deck.pptx","match":"Total {value}"}]}' |
  node "$SKILL_DIR/scripts/lint.mjs" --config - --format json deck.pptx
```

On PowerShell, pipe the JSON string directly with UTF-8 output encoding. Preserve all delivery files. Choose only the relevant entries from this longer example.

```json
{
  "facts": [
    {
      "id": "weekly-signups",
      "from": "channels.csv",
      "sum": "signups",
      "in": ["brief.docx", "slides.pptx"],
      "match": "Signups: {value}"
    },
    {
      "id": "version",
      "from": "package.json",
      "pointer": "/version",
      "in": "README.md",
      "match": "Release v{value}"
    },
    {
      "id": "total",
      "from": "results.xlsx",
      "cell": "汇总!B3",
      "in": "报告.md",
      "match": "注册总数为 {value} 人"
    }
  ]
}
```

Each fact uses one selector. A `sum` needs a nonempty column of decimal values in CSV or TSV. A `pointer` addresses a JSON string or number using JSON Pointer escapes. A `cell` addresses an uppercase A1 coordinate and a sheet name. Use the stored, unformatted value. Percentages, dates and displayed rounding may differ. No currency conversion or formula recalculation occurs.

Match a value in one paragraph or line. Keep literal context on at least one side of `{value}`. Spaces and case matter. Use a stable label, include units and check every reported occurrence. Missing targets, missing claims and unavailable data each fail. Verify the scope independently when several metrics have similar labels.

## Record a recurring correction

```json
{
  "checks": [
    {
      "id": "no-test-host",
      "files": "docs/**/*.md",
      "forbid": "staging.internal",
      "message": "Use the public documentation host."
    },
    {
      "id": "support-channel",
      "files": "releases/*.md",
      "require": "Support",
      "severity": "warn",
      "message": "Include contact instructions in the release note."
    }
  ]
}
```

Use one exact, case-sensitive, single-line literal per check. `*` and `?` work within one path segment. A `**` segment matches zero or more folders. Checks include code examples. Test both a failing and a passing input. If no files match a glob, it makes no assertion. For structural or semantic checks, use a parser or the project's own tests.
