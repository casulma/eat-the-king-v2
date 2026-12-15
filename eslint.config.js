import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'node_modules'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // The simulation must stay pure and deterministic.
    files: ['src/sim/**/*.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use world.rng (seeded).' },
        { object: 'Date', property: 'now', message: 'The simulation has no wall clock.' },
      ],
      'no-restricted-globals': ['error', 'window', 'document', 'performance'],
      'no-restricted-imports': ['error', { patterns: ['**/game/**'] }],
    },
  },
);
