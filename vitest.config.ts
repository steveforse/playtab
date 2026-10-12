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
      all: true,
      reporter: ['text', 'json', 'json-summary', 'html'],
      reportsDirectory: 'coverage/javascript',
      // Keep the gate high enough to catch regressions while leaving room for
      // browser-only alphaTab integration paths that are not practical to
      // exercise in the jsdom unit suite. It only goes up: raise it when coverage does.
      thresholds: { lines: 99.6, statements: 99.6, functions: 99.6 },
      include: ['app/frontend/**/*.ts', 'app/frontend/**/*.tsx'],
      // This bootstrap only mounts App; the application and player are covered directly.
      exclude: ['app/frontend/entrypoints/**'],
    },
  },
});
