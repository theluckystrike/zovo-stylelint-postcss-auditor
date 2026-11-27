'use strict';
module.exports = {
  prefix: 'zovoStylelintPostcss',
  triesKey: 'zovoStylelintPostcss.proTrial',
  slot: '#protools',
  tools: [
    { id: 'auditStylelintPostcssConfig', title: 'Audit Stylelint and PostCSS config', command: 'zovoStylelintPostcss.auditStylelintPostcssConfig' },
    { id: 'diffStylelintPostcssConfig', title: 'Compare two CSS linter configs', command: 'zovoStylelintPostcss.diffStylelintPostcssConfig' },
    { id: 'exportStylelintPostcssInventory', title: 'Export CSS linter config report', command: 'zovoStylelintPostcss.exportStylelintPostcssInventory' },
  ],
};
