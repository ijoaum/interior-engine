// ESLint resolves both static imports and literal dynamic imports for domain files.
const { ESLint } = require('eslint');

(async () => {
  const eslint = new ESLint();
  const results = await eslint.lintFiles([
    'site/src/generation/**/*.js',
    'site/src/persistence/**/*.js',
  ]);
  const boundaryErrors = results.flatMap((result) =>
    result.messages
      .filter((message) => message.ruleId === 'architecture/domain-boundary' || message.fatal)
      .map((message) => `${result.filePath}:${message.line}:${message.column}: ${message.message}`),
  );
  if (boundaryErrors.length) throw new Error(boundaryErrors.join('\n'));
  console.log('Domain dependency boundaries are valid.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
