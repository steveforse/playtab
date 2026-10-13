import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

// Vitest diagnostics include collection, environment setup, tests and hooks.
// Test duration alone misses the cost of importing alphaTab and creating jsdom.
export default class TestTimingReporter {
  onTestRunEnd(modules, errors, reason) {
    const output = process.env.PLAYTAB_TEST_PROFILE;
    if (!output) return;
    const files = modules.map(module => ({
      file: module.relativeModuleId,
      state: module.state(),
      ...module.diagnostic(),
      tests: [...module.children.allTests()].map(test => ({
        name: test.fullName,
        state: test.result().state,
        ...test.diagnostic(),
      })),
    }));
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, JSON.stringify({ reason, errors, files }, null, 2));
  }
}
