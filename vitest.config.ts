import { defineConfig } from 'vitest/config';
import { playtabSoundfonts } from './vite.config';

export default defineConfig({
  // Same module the dev server and the build serve, so unit tests see the
  // banks the player sees.
  plugins: [playtabSoundfonts()],
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/unit/setup.ts'],
    // One worker per physical core (this machine has 12, with hyperthreading to 24).
    // Each worker holds jsdom, React, alphaTab and coverage, about half a gigabyte;
    // more workers than physical cores only added contention.
    maxWorkers: Number(process.env.VITEST_MAX_WORKERS ?? 12),
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'json-summary', 'html'],
      reportsDirectory: 'coverage/javascript',
      // Enforce complete unit coverage independently of browser coverage.
      thresholds: { lines: 100, statements: 100, functions: 100, branches: 100 },
      include: ['app/frontend/**/*.ts', 'app/frontend/**/*.tsx'],
      // This bootstrap only mounts App; the application and player are covered directly.
      exclude: ['app/frontend/entrypoints/**'],
    },
  },
});
