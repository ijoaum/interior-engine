const { captureTemplates } = require('./capture-templates.cjs');

captureTemplates({
  modulePath: './src/generation/templates/houses.js',
  exportName: 'CASAS',
  timeout: 40000,
});
