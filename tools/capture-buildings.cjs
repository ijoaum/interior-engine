const { captureTemplates } = require('./capture-templates.cjs');

captureTemplates({
  modulePath: './src/generation/building-assembly.js',
  exportName: 'PREDIOS',
  timeout: 20000,
});
