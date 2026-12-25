import boundaries from 'eslint-plugin-boundaries';
import svelte from 'eslint-plugin-svelte';
import tseslint from 'typescript-eslint';
import svelteConfig from './svelte.config.js';

const layer = (type) => ({ type, pattern: `src/${type}` });
const allow = (from, to, extra = {}) => ({
  from: { element: { type: from } },
  allow: { to: { element: { types: to } }, ...extra },
});

export default tseslint.config(
  { ignores: ['dist/', 'node_modules/', 'test-results/', 'playwright-report/', '.claude/'] },
  ...tseslint.configs.recommended,
  ...svelte.configs.recommended,
  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: { parserOptions: { parser: tseslint.parser, extraFileExtensions: ['.svelte'], svelteConfig } },
  },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      complexity: ['error', 15],
      eqeqeq: 'error',
      'no-undef': 'off',
      'svelte/no-at-html-tags': 'error',
    },
  },
  {
    files: ['src/**/*.{ts,svelte}'],
    plugins: { boundaries },
    settings: {
      'boundaries/elements': ['engine', 'game', 'content', 'app', 'adapters', 'ui'].map(layer),
      'import/resolver': { node: { extensions: ['.ts', '.js', '.svelte'] } },
    },
    rules: {
      'boundaries/dependencies': ['error', {
        default: 'disallow',
        policies: [
          allow('engine', ['engine']),
          allow('game', ['game', 'engine']),
          allow('content', ['content']),
          allow('content', ['game'], { dependency: { kind: 'type' } }),
          allow('app', ['app', 'game', 'content']),
          allow('adapters', ['adapters', 'app']),
          allow('ui', ['ui', 'app']),
        ],
      }],
    },
  },
  {
    // fast-check 5 returns a promise from every assert. Without `await`, a failing property would pass.
    files: ['tests/**/*.ts'],
    languageOptions: { parserOptions: { projectService: true } },
    rules: { '@typescript-eslint/no-floating-promises': 'error' },
  },
  {
    files: ['src/{engine,game,content}/**/*.ts'],
    rules: {
      'no-restricted-globals': ['error', 'window', 'document', 'localStorage', 'sessionStorage', 'navigator', 'Date', 'performance', 'crypto', 'fetch'],
      'no-restricted-properties': ['error', { object: 'Math', property: 'random', message: 'Use the seeded streams.' }],
    },
  },
);
