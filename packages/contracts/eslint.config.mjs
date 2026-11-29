import { createBaseEslintConfig } from '@jute/config/eslint.base.mjs';
import tseslint from 'typescript-eslint';

export default tseslint.config(...createBaseEslintConfig(), {
  languageOptions: {
    parserOptions: {
      projectService: true,
      tsconfigRootDir: import.meta.dirname,
    },
  },
});
