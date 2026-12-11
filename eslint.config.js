import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import eslintConfigPrettier from 'eslint-config-prettier/flat';
import globals from 'globals';
import typescriptParser from '@typescript-eslint/parser';
import svelteParser from 'svelte-eslint-parser';

/** @type { import("eslint").Linter.Config } */
export default defineConfig([
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...svelte.configs.recommended,
  eslintConfigPrettier,
  ...svelte.configs.prettier,
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      parserOptions: {
        extraFileExtensions: ['.svelte']
      },
      globals: {
        ...globals.browser,
        ...globals.es2017,
        ...globals.node
      }
    },
    rules: {
      curly: ['error', 'all']
    }
  },
  {
    files: [
      '**/*.svelte',
      '*.svelte',
      // Need to specify the file extension for Svelte 5 with rune symbols
      '**/*.svelte.js',
      '*.svelte.js',
      '**/*.svelte.ts',
      '*.svelte.ts'
    ],
    languageOptions: {
      parser: svelteParser,
      parserOptions: {
        parser: typescriptParser
      }
    },
    rules: {
      // This seems to be overly noisy
      'svelte/valid-compile': 'warn'
    }
  },
  {
    // Email templates render absolute URLs into emails, outside of SvelteKit routing,
    // so resolve() does not apply.
    files: ['src/lib/server/email/**/*.svelte'],
    rules: {
      'svelte/no-navigation-without-resolve': 'off'
    }
  },
  {
    // The MCP server is anonymous and read-only (see docs/MCP.md): it must not
    // sign anyone in, manage subscriptions, send email, or change any data.
    // Block the modules that do those things so a new tool can't reach them.
    files: ['src/lib/server/mcp/**/*.ts', 'src/routes/mcp/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '$db/connection',
              message:
                'MCP code reads data through query functions in $queries/*, not the database directly.'
            },
            {
              name: '$queries/search',
              importNames: ['saveUserSearch', 'removeUserSearches'],
              message: 'The MCP server is read-only and must not change saved searches.'
            },
            {
              name: '$queries/line-types',
              importNames: ['loadDefaultLineTypes'],
              message: 'The MCP server is read-only and must not change data.'
            }
          ],
          patterns: [
            {
              group: [
                '@auth/*',
                '$server/auth*',
                '$lib/server/auth*',
                '$lib/users',
                '$queries/users',
                '$queries/subscriptions',
                '$server/subscriptions',
                '$lib/server/subscriptions',
                '$server/email/*',
                '$lib/server/email/*',
                '$server/load-file',
                '$lib/server/load-file'
              ],
              message:
                'The MCP server is anonymous and read-only: no auth, users, subscriptions, email, or data loading.'
            }
          ]
        }
      ]
    }
  },
  {
    ignores: [
      '**/.DS_Store',
      'node_modules/*',
      'build/*',
      'build-*/*',
      '.svelte-kit/*',
      'package',
      '**/.env',
      '**/.env.*',
      '**/!.env.example',
      '**/.cache/**',
      'notifications/*',
      // large files
      'test-data/*',
      // Ignore files for PNPM, NPM and YARN
      '**/pnpm-lock.yaml',
      '**/package-lock.json',
      '**/yarn.lock'
    ]
  }
]);
