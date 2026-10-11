import { defineConfig } from 'vitest/config';
import { playtabSoundfonts } from './vite.config';

export default defineConfig({
  // Same module the dev server and the build serve, so unit tests see the
  // banks the player sees.
  plugins: [playtabSoundfonts()],
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      all: true,
      reporter: ['text', 'json', 'json-summary', 'html'],
      reportsDirectory: 'coverage/javascript',
      // Keep the gate high enough to catch regressions while leaving room for
      // browser-only alphaTab integration paths that are not practical to
      // exercise in the jsdom unit suite. It only goes up: raise it when coverage does.
      thresholds: { lines: 97.9, statements: 97.9, functions: 97.9 },
      include: ['app/frontend/**/*.ts', 'app/frontend/**/*.tsx'],
      // This bootstrap only mounts App; the application and player are covered directly.
      exclude: ['app/frontend/entrypoints/**'],
    },
  },
});
