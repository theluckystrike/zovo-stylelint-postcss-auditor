'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {
  parseStylelintPostcssConfig,
  buildAuditMarkdown,
  buildDiffMarkdown,
  buildInventoryMarkdown,
  buildInventoryCsv,
} = require('../src/stylelintpostcss');
const { StylelintPostcssViewModel } = require('../src/view');
const { editorHtml, csp } = require('../src/html');

const sampleStylelint = fs.readFileSync(path.join(__dirname, '..', 'samples', '.stylelintrc.json'), 'utf8');
const samplePostcss = fs.readFileSync(path.join(__dirname, '..', 'samples', 'postcss.config.js'), 'utf8');

describe('Stylelint & PostCSS Auditor parser and hygiene checks', () => {
  it('parses sample .stylelintrc.json with extends, plugins, rules, ignoreFiles and overrides', () => {
    const parsed = parseStylelintPostcssConfig(sampleStylelint, '.stylelintrc.json');
    assert.equal(parsed.meta.format, 'Stylelint JSON');
    assert.equal(parsed.meta.extendsCount, 2);
    assert.ok(parsed.stats.ruleCount >= 6);
    assert.ok(parsed.stats.overrideCount >= 3);
    assert.equal(parsed.stats.pathCount, 2);
    assert.ok(parsed.stats.findingErrors >= 2);
    assert.ok(parsed.stats.findingWarnings >= 2);
  });

  it('flags disabled critical rules, deprecated rules, unsafe url schemes and broad ignores', () => {
    const parsed = parseStylelintPostcssConfig(sampleStylelint, '.stylelintrc.json');
    const rules = new Set(parsed.findings.map((f) => f.rule));
    assert.ok(rules.has('css-disabled-critical-rule'));
    assert.ok(rules.has('css-deprecated-rule'));
    assert.ok(rules.has('css-unsafe-url-scheme'));
    assert.ok(rules.has('css-broad-ignore'));
  });

  it('parses sample postcss.config.js and flags misordered plugins and unguarded cssnano', () => {
    const parsed = parseStylelintPostcssConfig(samplePostcss, 'postcss.config.js');
    assert.equal(parsed.meta.format, 'PostCSS JS');
    assert.equal(parsed.stats.ruleCount, 4);
    const rules = new Set(parsed.findings.map((f) => f.rule));
    assert.ok(rules.has('postcss-plugin-order'));
    assert.ok(parsed.stats.findingErrors >= 1);
    assert.ok(parsed.stats.findingWarnings >= 2);
  });

  it('parses .stylelintrc.yml cleanly', () => {
    const yml = [
      'extends:',
      '  - stylelint-config-standard',
      'rules:',
      '  block-no-empty: null',
      '  max-line-length: 120',
      'ignoreFiles:',
      '  - "**/*.css"',
    ].join('\n');
    const parsed = parseStylelintPostcssConfig(yml, '.stylelintrc.yml');
    assert.equal(parsed.meta.format, 'Stylelint YAML');
    const rules = new Set(parsed.findings.map((f) => f.rule));
    assert.ok(rules.has('css-disabled-critical-rule'));
    assert.ok(rules.has('css-deprecated-rule'));
    assert.ok(rules.has('css-broad-ignore'));
  });

  it('reports zero findings on clean stylelint config', () => {
    const clean = JSON.stringify({
      extends: ['stylelint-config-standard'],
      rules: {
        'no-duplicate-selectors': true,
        'color-no-invalid-hex': true,
      },
      ignoreFiles: ['dist/**'],
    });
    const parsed = parseStylelintPostcssConfig(clean, '.stylelintrc.json');
    assert.equal(parsed.stats.findingErrors, 0);
    assert.equal(parsed.stats.findingWarnings, 0);
  });

  it('supports view model filtering, pagination and detail lookup', () => {
    const parsed = parseStylelintPostcssConfig(sampleStylelint, '.stylelintrc.json');
    const vm = new StylelintPostcssViewModel(parsed, '.stylelintrc.json', sampleStylelint.length);
    assert.equal(vm.totalCount(), parsed.rows.length);
    const fCount = vm.setFilter({ kind: 'findings' });
    assert.ok(fCount > 0 && fCount < vm.totalCount());
    const tCount = vm.setFilter({ text: 'no-duplicate-selectors' });
    assert.equal(tCount, 1);
    const d = vm.detail(0);
    assert.ok(d && d.name);
  });

  it('generates audit, diff, inventory markdown and csv reports', () => {
    const p1 = parseStylelintPostcssConfig(sampleStylelint, '.stylelintrc.json');
    const p2 = parseStylelintPostcssConfig(samplePostcss, 'postcss.config.js');
    const audit = buildAuditMarkdown([{ fileName: '.stylelintrc.json', parsed: p1 }]);
    assert.match(audit, /Stylelint & PostCSS Hygiene Audit/);
    assert.match(audit, /css-disabled-critical-rule/);
    const diff = buildDiffMarkdown('.stylelintrc.json', p1, 'postcss.config.js', p2);
    assert.match(diff, /Stylelint & PostCSS Config Diff/);
    const invMd = buildInventoryMarkdown(p1, '.stylelintrc.json');
    assert.match(invMd, /Stylelint & PostCSS Config Inventory/);
    const invCsv = buildInventoryCsv(p1);
    assert.match(invCsv, /^name,scope,kind,value,security,risk,line/m);
  });

  it('builds strict CSP editor HTML', () => {
    const html = editorHtml({ cspSource: 'vscode-webview://x', script: 'a.js', styleUri: 'a.css', title: '.stylelintrc.json', nonce: 'abc123' });
    assert.match(html, /default-src 'none'/);
    assert.match(html, /script-src 'nonce-abc123'/);
    assert.match(csp('vscode-webview://x', 'n1'), /style-src vscode-webview:\/\/x 'nonce-n1'/);
  });
});
