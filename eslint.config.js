import { fileURLToPath } from 'node:url'
import js from '@eslint/js'
import checkFile from 'eslint-plugin-check-file'
import { defineConfig, includeIgnoreFile } from 'eslint/config'
import tseslint from 'typescript-eslint'

/** Each folder of mod/ with those above it, from which its files load nothing. */
const layers = [
  ['core', ['io', 'ops', 'events']],
  ['text', ['io', 'ops', 'events']],
  ['io', ['ops', 'events']],
  ['ops', ['events']],
]

export default defineConfig(
  includeIgnoreFile(fileURLToPath(new URL('.gitignore', import.meta.url))),
  { linterOptions: { noInlineConfig: true } },
  {
    files: ['**/*.ts'],
    extends: [js.configs.recommended, tseslint.configs.strictTypeChecked],
    plugins: { 'check-file': checkFile },
    languageOptions: {
      parserOptions: {
        // Both by name: the project service looks for files named tsconfig.json alone.
        project: ['tsconfig.json', 'tsconfig.node.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // The preset passes over strings, where such a character is as hard to see.
      'no-irregular-whitespace': ['error', { skipStrings: false }],
      '@typescript-eslint/consistent-type-imports': 'error',
      // Node's runner waits for its tests by itself.
      '@typescript-eslint/no-floating-promises': [
        'error',
        { allowForKnownSafeCalls: [{ from: 'package', package: 'node:test', name: 'test' }] },
      ],
      '@typescript-eslint/naming-convention': [
        'error',
        { selector: 'default', format: ['camelCase'] },
        // The `_` that holds the place of a parameter before the one in use.
        { selector: 'parameter', modifiers: ['unused'], format: ['camelCase'], leadingUnderscore: 'allow' },
        { selector: 'import', format: ['camelCase', 'PascalCase'] },
        { selector: 'typeLike', format: ['PascalCase'], custom: { regex: '^I[A-Z][a-z]', match: false } },
        // A key is often another program's, such as a tool's `file_path`.
        { selector: ['objectLiteralProperty', 'typeProperty'], format: null },
      ],
      'check-file/filename-naming-convention': ['error', { '**/*.ts': 'KEBAB_CASE' }, { ignoreMiddleExtensions: true }],
      'check-file/folder-naming-convention': ['error', { '**/': 'KEBAB_CASE' }],
    },
  },
  ...layers.map(([folder, above]) => ({
    files: [`mod/${folder}/*.ts`],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ regex: `^\\.\\./(${above.join('|')})/`, message: `It stands above mod/${folder}/.` }] },
      ],
    },
  })),
  {
    // JSON allows no control character within a string, so the pattern for one names them.
    files: ['mod/core/fields.ts'],
    rules: { 'no-control-regex': 'off' },
  },
  {
    // Comparing an argument with every form Claude Code declares for `on` takes this rule more than 4 GB of memory. The
    // mod wires its events through `on` in this one file, and a test registers its stubs through the same `on`.
    files: ['mod/index.ts', 'tests/**/*.ts'],
    rules: { '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { arguments: false } }] },
  },
)
