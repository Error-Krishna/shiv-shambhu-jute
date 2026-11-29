import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export function createBaseEslintConfig() {
  return tseslint.config(
    js.configs.recommended,
    ...tseslint.configs.recommendedTypeChecked,
    {
      rules: {
        '@typescript-eslint/no-explicit-any': 'error',
        '@typescript-eslint/no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
        ],
        '@typescript-eslint/consistent-type-imports': 'warn',
      },
    },
    {
      ignores: ['dist/**', '.next/**', 'coverage/**', 'node_modules/**', '*.config.*'],
    },
  );
}
