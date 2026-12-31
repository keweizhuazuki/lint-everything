# Contributing

Start with a mistake a person could actually ship. A tiny anonymized failing input and a nearby passing example are more useful than a long feature request.

## Run the project

Use Node.js 22+ and Git. There is no dependency installation step.

```sh
node --test
npm run lint
npm run site
node skills/lint-everything/scripts/lint.mjs --demo --fixed
```

The engine lives in `skills/lint-everything/scripts` so a standalone skill install contains the same code as the CLI. Keep Node filesystem access in the adapter. The core accepts relative paths and UTF-8 text or Office bytes. It also runs in browsers.

The playground build produces a static site in `_site/`. Serve it over HTTP to test the module worker. The build checks all six English and Chinese entry pages, their share URLs and the worker's response to an edited source. For visual changes, review a narrow phone layout and a desktop layout.

Social previews are checked-in PNGs. To rebuild only those images, run `node tools/render-previews.cjs` with `@resvg/resvg-js` 2.6.2 available to Node and the fonts listed in the script. The renderer is optional and never loaded by the published CLI or website.

## Propose a check

1. Search existing [issues](https://github.com/keweizhuazuki/lint-everything/issues). For one project's policy, try a [literal rule](skills/lint-everything/references/contracts.md) first.
2. Add the smallest failing test and at least one plausible counterexample. Avoid real credentials, proprietary files or personal data. Use synthetic Office parts.
3. Add a stable rule ID and a specific repair in `catalog.mjs`. Avoid raw content in diagnostics. Make ambiguous checks warnings.
4. Explain what is and is not covered. Test the CLI on the repository itself and preserve offline operation.

For a parser bug, include the command, expected exit code and observed output with private information removed. See [SECURITY.md](SECURITY.md) for sensitive reports.
