import reactHooksPlugin from 'eslint-plugin-react-hooks';
import sonarjs from 'eslint-plugin-sonarjs';
import tseslint from 'typescript-eslint';
import vitest from '@vitest/eslint-plugin';
import playwright from 'eslint-plugin-playwright';

/**
 * Unified ESLint configuration (shared rules S29, S30, S36): strict type-checked linting across all product
 * packages with cognitive complexity capped at 15, plus test-quality checks for Vitest and Playwright suites.
 */
export default tseslint.config(
  {
    ignores: [
      'dist/**/*',
      'dist-server/**/*',
      'packages/*/dist/**/*',
      'packages/*/dist-server/**/*',
      'packages/web/src/locales/**/*',
      'packages/server/src/data/**/*',
      'node_modules/**/*',
      'coverage/**/*',
      'playwright-report/**/*',
      'test-results/**/*',
      'reports/**/*',
    ],
  },
  {
    files: ['packages/*/src/**/*.{ts,tsx}'],
    extends: [tseslint.configs.recommendedTypeChecked, tseslint.configs.stylisticTypeChecked],
    plugins: {
      'react-hooks': reactHooksPlugin,
      sonarjs,
    },
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'sonarjs/cognitive-complexity': ['error', 15],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/switch-exhaustiveness-check': ['error', { considerDefaultExhaustiveForUnions: true }],
      '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports', fixStyle: 'inline-type-imports' }],
    },
  },
  {
    files: ['tests/{shared,server,web,quality}/**/*.{ts,tsx}'],
    plugins: { vitest },
    languageOptions: { parser: tseslint.parser },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      'vitest/expect-expect': ['error', { assertFunctionNames: ['expect', 'expect.soft'] }],
      'vitest/no-focused-tests': 'error',
      'vitest/no-disabled-tests': 'error',
      'vitest/no-commented-out-tests': 'error',
      'vitest/valid-expect': ['error', { maxArgs: 2 }],
      'vitest/no-identical-title': 'error',
      'vitest/no-standalone-expect': ['error', { additionalTestBlockFunctions: ['test.prop', 'it.prop'] }],
      'vitest/valid-title': 'error',
      'vitest/no-conditional-expect': 'error',
      'vitest/prefer-to-have-length': 'error',
    },
  },
  {
    files: ['tests/e2e/**/*.ts'],
    plugins: { playwright },
    languageOptions: { parser: tseslint.parser },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      'playwright/missing-playwright-await': 'error',
      'playwright/no-focused-test': 'error',
      'playwright/no-skipped-test': ['error', { allowConditional: true }],
      'playwright/valid-expect': 'error',
      'playwright/expect-expect': ['error', { assertFunctionNames: ['expect', 'assertNoA11yViolations'] }],
      'playwright/no-conditional-expect': 'error',
      'playwright/no-useless-await': 'error',
      'playwright/no-element-handle': 'error',
      'playwright/no-wait-for-selector': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.property.name='waitForTimeout']",
          message: 'Wait for an observable condition (expect, expect.poll) instead of a fixed sleep.',
        },
      ],
    },
  }
);
