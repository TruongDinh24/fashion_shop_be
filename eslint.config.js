// @ts-check
import js from '@eslint/js';
import prettierConfig from 'eslint-config-prettier';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Files allowed to use the `unknown` keyword (narrowed immediately there). */
const UNKNOWN_BOUNDARY_FILES = ['src/lib/errors/error-guards.ts', 'src/config/env.ts'];

/** Restricted syntax shared by every TS file. */
const BASE_RESTRICTED_SYNTAX = [];

const BAN_UNKNOWN = {
  selector: 'TSUnknownKeyword',
  message:
    'Do not use `unknown`. Narrow external input at the boundaries (src/config/env.ts, src/lib/errors/error-guards.ts) and use concrete types elsewhere.',
};

export default defineConfig(
  {
    ignores: ['dist/**', 'coverage/**', 'node_modules/**', 'src/db/migrations/**'],
  },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      globals: globals.node,
      parserOptions: {
        projectService: {
          allowDefaultProject: ['eslint.config.js'],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      'no-restricted-syntax': ['error', ...BASE_RESTRICTED_SYNTAX, BAN_UNKNOWN],
      'max-lines': ['warn', { max: 400, skipBlankLines: true, skipComments: true }],
      'max-depth': ['error', 4],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: UNKNOWN_BOUNDARY_FILES,
    rules: {
      // Severity-only entries inherit earlier options, so turn the rule off
      // when there is nothing left to restrict in these files.
      'no-restricted-syntax':
        BASE_RESTRICTED_SYNTAX.length > 0 ? ['error', ...BASE_RESTRICTED_SYNTAX] : 'off',
    },
  },
  {
    files: ['**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
  },
  prettierConfig,
);
