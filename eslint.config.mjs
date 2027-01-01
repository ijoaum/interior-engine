import path from 'node:path';
import globals from 'globals';

// Domain modules may depend on other domain modules, but not on presentation,
// browser persistence or workers. Resolve relative imports before classifying.
const domainBoundary = {
  meta: {
    type: 'problem',
    schema: [],
    messages: { forbidden: 'Domain modules must not depend on {{target}}.' },
  },
  create(context) {
    const check = (node, specifier) => {
      if (typeof specifier !== 'string' || !specifier.startsWith('.')) return;
      const sourceRoot = path.resolve('site/src');
      const target = path.resolve(path.dirname(context.filename), specifier);
      const relative = path.relative(sourceRoot, target).replaceAll('\\', '/');
      if (/^(ui|rendering|app|workers)\//.test(relative)) {
        context.report({ node, messageId: 'forbidden', data: { target: relative } });
      }
    };
    return {
      ImportDeclaration: (node) => check(node, node.source.value),
      ExportNamedDeclaration: (node) => node.source && check(node, node.source.value),
      ExportAllDeclaration: (node) => check(node, node.source.value),
      ImportExpression: (node) => {
        if (node.source.type === 'Literal') check(node, node.source.value);
        else context.report({ node, message: 'Domain dynamic imports must use a literal path.' });
      },
    };
  },
};

export default [
  {
    ignores: [
      'site/vendor/**',
      'site/models/**',
      'site/optimized-models/**',
      'site/modelos/**',
      'site/modelos-leves/**',
      'node_modules/**',
    ],
  },
  {
    files: ['site/src/**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.worker, scheduler: 'readonly' },
    },
    rules: {
      'no-undef': 'error',
      'no-dupe-keys': 'error',
      'no-debugger': 'error',
      'no-constant-condition': ['error', { checkLoops: false }],
    },
  },
  {
    files: ['site/src/generation/**/*.js', 'site/src/persistence/**/*.js'],
    plugins: { architecture: { rules: { 'domain-boundary': domainBoundary } } },
    rules: { 'architecture/domain-boundary': 'error' },
  },
];
