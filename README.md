# Stylelint & PostCSS Auditor for VS Code

Inspect `.stylelintrc.json`, `.stylelintrc.yml`, `stylelint.config.js`, `postcss.config.js` and `.postcssrc.json` files in VS Code with zero network calls. CSS linting and PostCSS build pipelines often hide disabled safety rules, removed Stylelint v15/v16 formatting rules, broad `ignoreFiles` wildcards, unsafe `javascript:` URL schemes and misordered PostCSS plugins. This extension parses Stylelint and PostCSS configs statically in plain JavaScript without executing user code or cloud services.

![Stylelint & PostCSS Auditor showing rules, plugins, overrides and hygiene findings](https://github.com/theluckystrike/zovo-stylelint-postcss-auditor/raw/HEAD/images/screenshot.png)

## What it opens

- Stylelint JSON and YAML configs (`.stylelintrc`, `.stylelintrc.json`, `.stylelintrc.yml`, `.stylelintrc.yaml`).
- Stylelint JavaScript configs (`stylelint.config.js`, `stylelint.config.mjs`, `stylelint.config.cjs`).
- PostCSS pipeline configs (`postcss.config.js`, `postcss.config.mjs`, `postcss.config.cjs`, `.postcssrc.json`).

## The free part

- Summary bar: shows config format, extends count, rule count, plugin count, override/ignore count and hygiene findings.
- Config table: lists every parsed rule, plugin, preset, override and ignore glob with scope, value and risk status.
- Rules & Plugins view: lists Stylelint rule severities and PostCSS plugin pipeline stages in execution order.
- Overrides & Paths view: lists `overrides` file globs, `extends` presets and `ignoreFiles` patterns.
- Hygiene & Findings view: flags disabled critical rules, deprecated Stylelint v15/v16 formatting rules, broad `ignoreFiles` globs, unsafe URL schemes and PostCSS plugin ordering issues (`autoprefixer` before `tailwindcss`, `postcss-import` not first).

## The Pro tools, with 1 free try

Pro adds the audit, diff and export steps: generate a Markdown rule and pipeline audit for one config or a folder, compare two Stylelint or PostCSS configs in Markdown, or export Markdown and CSV config inventories locally. Your first try of each Pro tool is free. Zovo Pro is USD 19 once, and the team licence is USD 59.

## Why not plain text

Monorepo frontend builds spread CSS rules, file-level overrides and PostCSS plugin chains across multiple config formats. A local auditor puts disabled safety checks, deprecated rules and plugin ordering on one screen without running Node build scripts.

## More tools by Zovo

See full docs and install options at [vscode.zovo.one/extensions/zovo-stylelint-postcss-auditor/](https://vscode.zovo.one/extensions/zovo-stylelint-postcss-auditor/), browse Open VSX builds at [vscode.zovo.one/open-vsx/](https://vscode.zovo.one/open-vsx/), view all Zovo extensions at [vscode.zovo.one](https://vscode.zovo.one/), or check [Zovo Pro](https://vscode.zovo.one/pro/).

Related offline Zovo tools: [Tailwind CSS Config Viewer](https://open-vsx.org/extension/zovo/zovo-tailwind-config-viewer), [Biome & Prettier Config View](https://open-vsx.org/extension/zovo/zovo-biome-prettier-config-viewer), [ESLint & TSConfig Viewer](https://open-vsx.org/extension/zovo/zovo-eslint-tsconfig-viewer).
