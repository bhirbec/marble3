import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      // Engine hook signatures (update(_delta, _engine), onCursorSelect(_player), ...) keep
      // their parameters for documentation even when an implementation ignores them.
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  { ignores: ['dist/', 'src/bullet/', 'website/', 'aws/', 'node_modules/'] },
);
