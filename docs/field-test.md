# Six repositories, two versions

A small reproducible check on **report noise**. The inputs are six public Git snapshots. Counts include deliberate test fixtures and examples. A finding is a prompt to inspect the context. It is not an assertion that an upstream project is broken.

| Pinned repository | Files in v0.2.0 | v0.1.0 findings | v0.2.0 findings |
| --- | ---: | ---: | ---: |
| [actions/checkout](https://github.com/actions/checkout/tree/f548e57e544e1ff5a4c46bf1e1b8685f8e4a348a) | 92 | 13 | 1 |
| [expressjs/express](https://github.com/expressjs/express/tree/2b40687138943154feb41dbf378b3c795db54c72) | 186 | 1 | 1 |
| [markedjs/marked](https://github.com/markedjs/marked/tree/91c6660ed7171f2170a164c160dc848feb71411a) | 1,042 | 135 | 134 |
| [prettier/prettier-vscode](https://github.com/prettier/prettier-vscode/tree/b3d5ea136fadf5a4cac835df074dc12fcb398b0c) | 267 | 5 | 1 |
| [sindresorhus/ky](https://github.com/sindresorhus/ky/tree/1feef4d0774c3704a5bf1e36f3c9f4e10367b72a) | 110 | 0 | 0 |
| [vercel-labs/skills](https://github.com/vercel-labs/skills/tree/d39719a60cc463f507bec94c362b15b2bdd08a4e) | 377 | 1 | 0 |
| **Total** | **2,074** | **155** | **137** |

## What changed

A review of the 18 removed findings found two causes. Twelve were Markdown link labels beginning with an action verb in a changelog. Six were comments in config formats that support them. The newer scanner also recognizes two more files. It still enforces strict JSON for ordinary exports. The [new regression cases](../tests/noise.test.mjs) are synthetic.

Most remaining findings come from deliberately unusual Markdown parser fixtures. Running `--since HEAD` on the unchanged Marked checkout reports 134 existing findings and zero new ones. This is the intended use for incremental adoption. No project-specific exclusions were used to produce the table.

These numbers describe this sample only. There are no ground-truth labels for every possible error, so this is not a precision or recall estimate. The six projects are largely JavaScript or TypeScript repositories. Office support is tested separately with [synthetic ZIP parts](../tests/office.test.mjs).

## Reproduce

Obtain a clean checkout of a linked commit. Use an empty working directory outside the upstream project for both installs. With its root assigned to `TARGET`, run the following in a POSIX shell.

```sh
npx -y github:keweizhuazuki/lint-everything#v0.1.0 --no-config --staged --root "$TARGET" --format json
npx -y github:keweizhuazuki/lint-everything#v0.2.0 --no-config --staged --root "$TARGET" --format json
```

Count both errors and warnings. Both runs read the index and ignore project config. Code in the target repository is never installed or run by the checker. A process exit code of 1 is expected for rows with errors. A status of 2 means the run is incomplete and cannot be counted.
