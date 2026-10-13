import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

test('browser coverage preserves a failed test exit and never merges a partial run', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'playtab-coverage-command-'));
  try {
    mkdirSync(path.join(directory, 'bin'));
    mkdirSync(path.join(directory, 'script'));
    writeFileSync(path.join(directory, 'bin', 'playwright'), '#!/bin/sh\nexit 7\n');
    chmodSync(path.join(directory, 'bin', 'playwright'), 0o755);
    writeFileSync(path.join(directory, 'script', 'merge-browser-coverage.mjs'), "import fs from 'node:fs'; fs.writeFileSync('merged', 'partial');\n");
    const command = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).scripts['coverage:browser'];
    const result = spawnSync('sh', ['-c', command], { cwd: directory, env: { ...process.env, PATH: `${path.join(directory, 'bin')}:${process.env.PATH}` } });
    assert.equal(result.status, 7);
    assert.equal(existsSync(path.join(directory, 'merged')), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
