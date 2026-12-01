import { nextJsConfig } from '@repo/eslint-config/next-js';
import { globalIgnores } from 'eslint/config';

export default [
  globalIgnores(['.cloudflare/**', '.vinext/**', 'dist/**']),
  ...nextJsConfig,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
];
