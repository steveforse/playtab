import { test as base, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

// With PLAYTAB_COVERAGE set, each test records Chromium's V8 coverage of the app's
// own modules (served unbundled by the Vite dev server) and writes it to
// tmp/browser-coverage. `script/merge-browser-coverage.mjs` maps it back to the
// sources and adds it to the unit tests' report.
export const test = base.extend<{ coverage: void }>({
  coverage: [async ({ page, browserName }, use, testInfo) => {
    const recording = Boolean(process.env.PLAYTAB_COVERAGE) && browserName === 'chromium';
    if (recording) await page.coverage.startJSCoverage({ resetOnNavigation: false });
    await use();
    if (!recording) return;
    const entries = (await page.coverage.stopJSCoverage()).filter(entry => /\/vite-dev\/(?!@)[^?]*\.tsx?(\?|$)/.test(entry.url));
    const directory = process.env.PLAYTAB_BROWSER_COVERAGE_DIR ?? path.join('tmp', 'browser-coverage');
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, `${testInfo.testId}.json`), JSON.stringify(entries));
  }, { auto: true }],
});

export { expect };
export type { Locator, Page } from '@playwright/test';
