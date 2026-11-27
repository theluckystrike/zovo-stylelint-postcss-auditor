'use strict';
// Offline static parser and hygiene auditor for Stylelint (.stylelintrc*, stylelint.config.*) and PostCSS (postcss.config.*, .postcssrc.json).

const CRITICAL_STYLELINT_RULES = new Set([
  'no-duplicate-selectors',
  'declaration-block-no-duplicate-properties',
  'no-invalid-double-slash-comments',
  'function-url-scheme-disallowed-list',
  'color-no-invalid-hex',
  'block-no-empty',
  'property-no-unknown',
  'selector-pseudo-class-no-unknown',
  'at-rule-no-unknown',
  'no-descending-specificity',
]);

const DEPRECATED_STYLELINT_RULES = new Set([
  'indentation',
  'string-quotes',
  'color-hex-case',
  'max-line-length',
  'declaration-colon-space-after',
  'declaration-colon-space-before',
  'block-opening-brace-space-before',
  'selector-list-comma-newline-after',
  'no-eol-whitespace',
  'no-missing-end-of-source-newline',
]);

const BROAD_IGNORE_RE = /^(\*|\*\*|\*\*\/\*|\*\*\/\*\.s?css|\.?\/?(src|app|styles?|components?)(\/\*\*)?)$/i;

function stripJsonComments(text) {
  let out = '';
  let inStr = false;
  let quote = '';
  let esc = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (inStr) {
      out += ch;
      if (esc) { esc = false; }
      else if (ch === '\\') { esc = true; }
      else if (ch === quote) { inStr = false; }
      continue;
    }
    if (ch === '"' || ch === "'") {
      inStr = true;
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i += 1;
      out += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
        if (text[i] === '\n') out += '\n';
        i += 1;
      }
      i += 1;
      continue;
    }
    out += ch;
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

function findLine(lines, token) {
  if (!token) return 1;
  const needle = String(token);
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].includes(needle)) return i + 1;
  }
  return 1;
}

function detectFormat(fileName, text) {
  const base = String(fileName || '').toLowerCase();
  if (base.includes('postcss')) {
    return base.endsWith('.json') ? 'PostCSS JSON' : 'PostCSS JS';
  }
  if (base.endsWith('.yml') || base.endsWith('.yaml')) return 'Stylelint YAML';
  if (/\.(js|mjs|cjs)$/.test(base)) return 'Stylelint JS';
  if (base.endsWith('.json') || text.trim().startsWith('{')) return 'Stylelint JSON';
  return 'Stylelint YAML';
}

function formatRuleValue(v) {
  if (v === null) return 'null (disabled)';
  if (typeof v === 'boolean' || typeof v === 'number' || typeof v === 'string') return String(v);
  try { return JSON.stringify(v); } catch (e) { return String(v); }
}

function isRuleDisabled(v) {
  return v === null || v === false || v === 'null' || v === 'false' || v === 'off';
}

function parseStylelintObject(data, lines, format) {
  const extendsList = Array.isArray(data.extends) ? data.extends.map(String) : (data.extends ? [String(data.extends)] : []);
  const pluginsList = Array.isArray(data.plugins) ? data.plugins.map(String) : (data.plugins ? [String(data.plugins)] : []);
  const customSyntax = data.customSyntax ? String(data.customSyntax) : 'default';

  const meta = {
    format,
    extendsCount: extendsList.length,
    customSyntax,
    defaultSeverity: String(data.defaultSeverity || 'error'),
  };

  const rules = [];
  const overrides = [];
  const paths = [];
  const findings = [];
  const rows = [];

  const pushFinding = (severity, category, rule, target, message, line) => {
    findings.push({ severity, category, rule, target, message, line: line || 1 });
  };

  const addRow = (obj) => {
    const itemFindings = findings.filter((f) => f.target === obj.name || f.target === obj.matchKey);
    const errorCount = itemFindings.filter((f) => f.severity === 'error').length;
    const warningCount = itemFindings.filter((f) => f.severity === 'warning').length;
    rows.push({
      index: rows.length,
      line: obj.line || 1,
      name: obj.name,
      scope: obj.scope,
      kind: obj.kind,
      value: obj.value,
      security: obj.security || 'ok',
      badge: obj.badge || obj.kind,
      risk: errorCount ? `${errorCount} error(s)` : (warningCount ? `${warningCount} warning(s)` : 'clean'),
      errorCount,
      warningCount,
      raw: obj.raw || `${obj.name}: ${obj.value}`,
      findings: itemFindings,
      attrs: obj.attrs || [{ key: 'Scope', value: obj.scope }, { key: 'Value', value: obj.value }],
    });
  };

  for (const ext of extendsList) {
    const ln = findLine(lines, ext);
    overrides.push({ target: ext, kind: 'extends', detail: 'shared preset', line: ln });
    addRow({
      name: ext,
      scope: 'extends',
      kind: 'override',
      value: 'preset',
      security: 'inherited',
      badge: 'extends',
      line: ln,
      raw: `extends: "${ext}"`,
      attrs: [{ key: 'Preset', value: ext }, { key: 'Line', value: String(ln) }],
    });
  }

  for (const pl of pluginsList) {
    const ln = findLine(lines, pl);
    rules.push({ name: pl, scope: 'plugins', value: 'enabled', status: 'active', line: ln });
    addRow({
      name: pl,
      scope: 'plugins',
      kind: 'plugin',
      value: 'enabled',
      security: 'plugin',
      badge: 'plugin',
      line: ln,
      raw: `plugin: "${pl}"`,
      attrs: [{ key: 'Plugin', value: pl }, { key: 'Line', value: String(ln) }],
    });
  }

  const ruleEntries = data.rules && typeof data.rules === 'object' ? Object.entries(data.rules) : [];
  if (ruleEntries.length === 0 && extendsList.length === 0) {
    pushFinding('warning', 'Coverage', 'css-rules-empty', 'rules', 'Config defines neither extends presets nor rules.', 1);
  }

  for (const [k, v] of ruleEntries) {
    const valStr = formatRuleValue(v);
    const ln = findLine(lines, k);
    const disabled = isRuleDisabled(v);
    if (disabled && CRITICAL_STYLELINT_RULES.has(k)) {
      pushFinding('error', 'Rules', 'css-disabled-critical-rule', k, `Critical CSS reliability/security rule ${k} is disabled (${valStr}).`, ln);
    }
    if (DEPRECATED_STYLELINT_RULES.has(k)) {
      pushFinding('warning', 'Deprecation', 'css-deprecated-rule', k, `Formatting rule ${k} was removed in Stylelint v16; use Prettier or @stylistic/stylelint-plugin.`, ln);
    }
    if (/url-scheme-allowed-list/i.test(k) && /javascript|data:text\/html/i.test(valStr)) {
      pushFinding('error', 'Security', 'css-unsafe-url-scheme', k, `Rule ${k} allows unsafe URL scheme (${valStr}).`, ln);
    }
    rules.push({ name: k, scope: 'rules', value: valStr, status: disabled ? 'disabled' : 'active', line: ln });
    addRow({
      name: k,
      scope: 'rules',
      kind: 'rule',
      value: valStr,
      security: disabled ? 'disabled' : 'enabled',
      badge: 'rule',
      line: ln,
      raw: `"${k}": ${JSON.stringify(v)}`,
      attrs: [
        { key: 'Rule', value: k },
        { key: 'Value', value: valStr },
        { key: 'Critical', value: CRITICAL_STYLELINT_RULES.has(k) ? 'yes' : 'no' },
        { key: 'Line', value: String(ln) },
      ],
    });
  }

  const ignoreFiles = Array.isArray(data.ignoreFiles) ? data.ignoreFiles.map(String) : (data.ignoreFiles ? [String(data.ignoreFiles)] : []);
  for (const p of ignoreFiles) {
    const ln = findLine(lines, p);
    const mk = `ignoreFiles:${p}`;
    if (BROAD_IGNORE_RE.test(p)) {
      pushFinding('warning', 'Coverage', 'css-broad-ignore', mk, `ignoreFiles pattern "${p}" skips linting across a broad stylesheet tree.`, ln);
    }
    paths.push({ kind: 'ignoreFiles', pattern: p, line: ln });
    addRow({
      name: p,
      matchKey: mk,
      scope: 'ignoreFiles',
      kind: 'path',
      value: 'ignored',
      security: 'suppressed',
      badge: 'ignore',
      line: ln,
      raw: `ignoreFiles: "${p}"`,
      attrs: [{ key: 'Pattern', value: p }, { key: 'Line', value: String(ln) }],
    });
  }

  const ovList = Array.isArray(data.overrides) ? data.overrides : [];
  for (let i = 0; i < ovList.length; i += 1) {
    const ov = ovList[i] || {};
    const files = Array.isArray(ov.files) ? ov.files.join(', ') : String(ov.files || `override[${i}]`);
    const ln = findLine(lines, Array.isArray(ov.files) ? ov.files[0] : ov.files);
    const ovRuleCount = ov.rules && typeof ov.rules === 'object' ? Object.keys(ov.rules).length : 0;
    overrides.push({ target: files, kind: 'override', detail: `${ov.customSyntax || 'default'} · ${ovRuleCount} rules`, line: ln });
    addRow({
      name: files,
      scope: 'overrides',
      kind: 'override',
      value: `${ovRuleCount} rule(s)`,
      security: 'override',
      badge: 'override',
      line: ln,
      raw: JSON.stringify(ov, null, 2),
      attrs: [
        { key: 'Files', value: files },
        { key: 'Custom Syntax', value: String(ov.customSyntax || 'inherit') },
        { key: 'Rules', value: String(ovRuleCount) },
      ],
    });
  }

  return { meta, rules, overrides, paths, findings, rows };
}

function parseStylelintYaml(text, lines) {
  const data = { extends: [], plugins: [], rules: {}, ignoreFiles: [] };
  let section = 'root';
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i].replace(/#.*$/, '');
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const indent = raw.length - raw.trimStart().length;
    if (indent === 0) {
      const m = trimmed.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
      if (m) {
        section = m[1];
        const rest = m[2].trim().replace(/^["']|["']$/g, '');
        if (rest) {
          if (section === 'extends') data.extends.push(rest);
          else if (section === 'plugins') data.plugins.push(rest);
          else if (section === 'ignoreFiles') data.ignoreFiles.push(rest);
          else data[section] = rest;
        }
      }
      continue;
    }
    if (trimmed.startsWith('- ')) {
      const item = trimmed.slice(2).trim().replace(/^["']|["']$/g, '');
      if (section === 'extends') data.extends.push(item);
      else if (section === 'plugins') data.plugins.push(item);
      else if (section === 'ignoreFiles') data.ignoreFiles.push(item);
      continue;
    }
    if (section === 'rules') {
      const rm = trimmed.match(/^["']?([A-Za-z0-9_/-]+)["']?:\s*(.*)$/);
      if (rm) {
        const val = rm[2].trim().replace(/^["']|["']$/g, '');
        if (val === 'null') data.rules[rm[1]] = null;
        else if (val === 'false') data.rules[rm[1]] = false;
        else if (val === 'true') data.rules[rm[1]] = true;
        else data.rules[rm[1]] = val || 'configured';
      }
    }
  }
  return parseStylelintObject(data, lines, 'Stylelint YAML');
}

function parsePostcssConfig(text, lines, format) {
  const plugins = [];
  const findings = [];
  const rows = [];
  const rules = [];
  const overrides = [];
  const paths = [];

  const pushFinding = (severity, category, rule, target, message, line) => {
    findings.push({ severity, category, rule, target, message, line: line || 1 });
  };

  if (format === 'PostCSS JSON') {
    const cleaned = stripJsonComments(text);
    let data;
    try { data = JSON.parse(cleaned); } catch (e) { throw new Error(`Invalid JSON in ${format}: ${e.message}`); }
    const pObj = data.plugins || {};
    if (Array.isArray(pObj)) {
      pObj.forEach((p, idx) => plugins.push({ name: String(p), options: '{}', order: idx + 1, line: findLine(lines, String(p)) }));
    } else if (typeof pObj === 'object') {
      Object.entries(pObj).forEach(([k, v], idx) => plugins.push({ name: k, options: formatRuleValue(v), order: idx + 1, line: findLine(lines, k) }));
    }
  } else {
    // Static extraction of plugins from postcss.config.{js,mjs,cjs} without eval
    const seen = new Set();
    const pushPlug = (name, line, opts) => {
      if (!name || seen.has(name)) return;
      seen.add(name);
      plugins.push({ name, options: opts || 'configured', order: plugins.length + 1, line });
    };
    const knownPlugRe = /['"]((?:@tailwindcss\/postcss|tailwindcss|autoprefixer|postcss-[a-z0-9-]+|cssnano|purgecss))['"]|(?:\b(tailwindcss|autoprefixer|cssnano)\b\s*:)/g;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (/^\s*\/\//.test(line)) continue;
      let m;
      knownPlugRe.lastIndex = 0;
      while ((m = knownPlugRe.exec(line)) !== null) {
        const name = m[1] || m[2];
        pushPlug(name, i + 1, line.trim());
      }
    }
  }

  const names = plugins.map((p) => p.name);
  const idxImport = names.indexOf('postcss-import');
  if (idxImport > 0) {
    pushFinding('warning', 'Pipeline', 'postcss-plugin-order', 'postcss-import', 'postcss-import should be the first plugin in the PostCSS pipeline.', plugins[idxImport].line);
  }
  const idxTw = names.findIndex((n) => n === 'tailwindcss' || n === '@tailwindcss/postcss');
  const idxAp = names.indexOf('autoprefixer');
  if (idxTw >= 0 && idxAp >= 0 && idxAp < idxTw) {
    pushFinding('error', 'Pipeline', 'postcss-plugin-order', 'autoprefixer', 'autoprefixer is ordered before tailwindcss; Tailwind utilities will not be prefixed.', plugins[idxAp].line);
  }
  const idxNano = names.indexOf('cssnano');
  if (idxNano >= 0 && !/NODE_ENV|production/i.test(text)) {
    pushFinding('warning', 'Performance', 'postcss-plugin-order', 'cssnano', 'cssnano runs unconditionally without a production environment guard.', plugins[idxNano].line);
  }
  const idxPreset = names.indexOf('postcss-preset-env');
  if (idxPreset >= 0 && !/stage|browsers/i.test(text)) {
    pushFinding('warning', 'Compatibility', 'postcss-unpinned-preset', 'postcss-preset-env', 'postcss-preset-env does not pin a CSS stage or browsers target.', plugins[idxPreset].line);
  }

  for (const p of plugins) {
    const f = findings.filter((x) => x.target === p.name);
    rules.push({ name: p.name, scope: `stage #${p.order}`, value: p.options, status: f.length ? 'flagged' : 'active', line: p.line });
    rows.push({
      index: rows.length,
      line: p.line,
      name: p.name,
      scope: `stage #${p.order}`,
      kind: 'plugin',
      value: p.options,
      security: f.length ? 'review' : 'ordered',
      badge: 'plugin',
      risk: f.length ? `${f.length} finding(s)` : 'clean',
      errorCount: f.filter((x) => x.severity === 'error').length,
      warningCount: f.filter((x) => x.severity === 'warning').length,
      raw: `${p.order}. ${p.name} (${p.options})`,
      findings: f,
      attrs: [
        { key: 'Plugin', value: p.name },
        { key: 'Pipeline Order', value: String(p.order) },
        { key: 'Options', value: p.options },
        { key: 'Line', value: String(p.line) },
      ],
    });
  }

  return {
    meta: { format, extendsCount: 0, customSyntax: 'postcss', defaultSeverity: 'error' },
    rules, overrides, paths, findings, rows,
  };
}

function parseStylelintJs(text, lines) {
  const data = { extends: [], plugins: [], rules: {}, ignoreFiles: [] };
  const extMatch = text.match(/extends\s*:\s*(\[[\s\S]*?\]|['"][^'"]+['"])/);
  if (extMatch) {
    const strs = extMatch[1].match(/['"]([^'"]+)['"]/g) || [];
    data.extends = strs.map((s) => s.slice(1, -1));
  }
  const igMatch = text.match(/ignoreFiles\s*:\s*(\[[\s\S]*?\]|['"][^'"]+['"])/);
  if (igMatch) {
    const strs = igMatch[1].match(/['"]([^'"]+)['"]/g) || [];
    data.ignoreFiles = strs.map((s) => s.slice(1, -1));
  }
  for (let i = 0; i < lines.length; i += 1) {
    const rm = lines[i].match(/['"]([a-z0-9-]+\/[a-z0-9-]+|[a-z]+-[a-z0-9-]+)['"]\s*:\s*(null|false|true|\[[^\]]*\]|['"][^'"]+['"])/);
    if (rm && rm[1] !== 'ignoreFiles' && rm[1] !== 'customSyntax') {
      const rawVal = rm[2].trim();
      if (rawVal === 'null') data.rules[rm[1]] = null;
      else if (rawVal === 'false') data.rules[rm[1]] = false;
      else if (rawVal === 'true') data.rules[rm[1]] = true;
      else data.rules[rm[1]] = rawVal.replace(/^['"]|['"]$/g, '');
    }
  }
  return parseStylelintObject(data, lines, 'Stylelint JS');
}

function parseStylelintPostcssConfig(input, fileName = '.stylelintrc.json') {
  const text = Buffer.isBuffer(input) ? input.toString('utf8') : String(input || '');
  const lines = text.split(/\r?\n/);
  const format = detectFormat(fileName, text);

  let parsed;
  if (format === 'PostCSS JSON' || format === 'PostCSS JS') {
    parsed = parsePostcssConfig(text, lines, format);
  } else if (format === 'Stylelint JSON') {
    const cleaned = stripJsonComments(text);
    let data;
    try { data = JSON.parse(cleaned); } catch (e) { throw new Error(`Invalid JSON in ${format}: ${e.message}`); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(`${format} root must be a JSON object.`);
    parsed = parseStylelintObject(data, lines, format);
  } else if (format === 'Stylelint JS') {
    parsed = parseStylelintJs(text, lines);
  } else {
    parsed = parseStylelintYaml(text, lines);
  }

  const findingErrors = parsed.findings.filter((f) => f.severity === 'error').length;
  const findingWarnings = parsed.findings.filter((f) => f.severity === 'warning').length;
  const hygieneItems = parsed.findings.map((f) => ({
    target: f.target,
    check: f.rule,
    status: f.severity,
    detail: f.message,
  }));

  return {
    ...parsed,
    totalLines: lines.length,
    hygieneItems,
    stats: {
      rowCount: parsed.rows.length,
      ruleCount: parsed.rules.length,
      overrideCount: parsed.overrides.length,
      pathCount: parsed.paths.length,
      hygieneCount: hygieneItems.length,
      findingErrors,
      findingWarnings,
    },
  };
}

function buildAuditMarkdown(entries) {
  const out = ['# Stylelint & PostCSS Hygiene Audit', ''];
  for (const entry of entries) {
    const p = entry.parsed;
    out.push(`## ${entry.fileName}`);
    out.push('');
    out.push(`- Format: **${p.meta.format}**`);
    out.push(`- Extends presets: **${p.meta.extendsCount}**`);
    out.push(`- Rules / Plugins: **${p.stats.ruleCount}**`);
    out.push(`- Overrides & Ignore Globs: **${p.stats.overrideCount + p.stats.pathCount}**`);
    out.push(`- Findings: **${p.stats.findingErrors} error(s)**, **${p.stats.findingWarnings} warning(s)**`);
    out.push('');
    if (p.findings.length) {
      out.push('| Severity | Category | Rule | Target | Finding |');
      out.push('| --- | --- | --- | --- | --- |');
      for (const f of p.findings) {
        out.push(`| ${f.severity.toUpperCase()} | ${f.category} | \`${f.rule}\` | \`${f.target}\` | ${f.message.replace(/\|/g, '\\|')} |`);
      }
    } else {
      out.push('No hygiene findings.');
    }
    out.push('');
  }
  return out.join('\n');
}

function buildDiffMarkdown(leftName, left, rightName, right) {
  const leftMap = new Map(left.rows.map((r) => [`${r.scope}:${r.name}`, r.value]));
  const rightMap = new Map(right.rows.map((r) => [`${r.scope}:${r.name}`, r.value]));
  const keys = Array.from(new Set([...leftMap.keys(), ...rightMap.keys()])).sort();
  const out = [
    `# Stylelint & PostCSS Config Diff: ${leftName} vs ${rightName}`,
    '',
    `- Left: **${left.meta.format}** (${left.stats.ruleCount} rules/plugins, ${left.stats.findingErrors} errors, ${left.stats.findingWarnings} warnings)`,
    `- Right: **${right.meta.format}** (${right.stats.ruleCount} rules/plugins, ${right.stats.findingErrors} errors, ${right.stats.findingWarnings} warnings)`,
    '',
    '| Key | Left | Right | Status |',
    '| --- | --- | --- | --- |',
  ];
  for (const k of keys) {
    const lv = leftMap.get(k);
    const rv = rightMap.get(k);
    if (lv === rv) continue;
    const status = lv === undefined ? 'added' : (rv === undefined ? 'removed' : 'changed');
    out.push(`| \`${k}\` | \`${lv === undefined ? '—' : lv}\` | \`${rv === undefined ? '—' : rv}\` | ${status} |`);
  }
  out.push('');
  return out.join('\n');
}

function buildInventoryMarkdown(parsed, fileName) {
  const out = [
    `# Stylelint & PostCSS Config Inventory: ${fileName}`,
    '',
    `| Item | Scope | Kind | Value | Posture | Risk | Line |`,
    `| --- | --- | --- | --- | --- | --- | ---: |`,
  ];
  for (const r of parsed.rows) {
    out.push(`| \`${r.name}\` | \`${r.scope}\` | ${r.kind} | \`${String(r.value).replace(/\|/g, '\\|')}\` | ${r.security} | ${r.risk} | ${r.line} |`);
  }
  out.push('');
  return out.join('\n');
}

function csvCell(v) {
  const s = String(v == null ? '' : v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function buildInventoryCsv(parsed) {
  const lines = ['name,scope,kind,value,security,risk,line'];
  for (const r of parsed.rows) {
    lines.push([r.name, r.scope, r.kind, r.value, r.security, r.risk, r.line].map(csvCell).join(','));
  }
  return `${lines.join('\n')}\n`;
}

module.exports = {
  parseStylelintPostcssConfig,
  buildAuditMarkdown,
  buildDiffMarkdown,
  buildInventoryMarkdown,
  buildInventoryCsv,
};
