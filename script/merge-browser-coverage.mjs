// Adds the browser tests' coverage to the unit tests' report.
//
//   PLAYTAB_COVERAGE=1 npx playwright test          (writes tmp/browser-coverage/*.json)
//   npx vitest run --coverage                         (writes coverage/javascript/coverage-final.json)
//   node script/merge-browser-coverage.mjs [unit-coverage-final.json] [out-dir]
//
// Each browser entry is Chromium's V8 coverage of one module as the Vite dev
// server served it, with the module's inline source map. It is converted to
// Istanbul form with the same converter Vitest uses, then its hits are added to
// the unit report's statements, functions and branches at the same source
// locations. The unit report's statement list is kept as it is, so the totals
// count the same statements; a browser statement with no match is reported.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { convert } from 'ast-v8-to-istanbul';
import { parseAstAsync } from 'vite';
import libCoverage from 'istanbul-lib-coverage';
import { mergeScriptCovs } from '@bcoe/v8-coverage';
import { exactBranchPairs } from './coverage-locations.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const frontend = path.join(root, 'app', 'frontend');
const unitPath = path.resolve(process.argv[2] ?? path.join(root, 'coverage', 'javascript', 'coverage-final.json'));
const outDir = path.resolve(process.argv[3] ?? path.dirname(unitPath));
const browserDir = path.resolve(process.argv[4] ?? process.env.PLAYTAB_BROWSER_COVERAGE_DIR ?? path.join(root, 'tmp', 'browser-coverage'));

const unit = libCoverage.createCoverageMap(JSON.parse(fs.readFileSync(unitPath, 'utf8')));
const browser = libCoverage.createCoverageMap({});

const files = fs.existsSync(browserDir) ? fs.readdirSync(browserDir).filter(name => name.endsWith('.json')) : [];
let staleModules = 0;
const revisions = new Map();
let scriptCount = 0;
for (const name of files) {
  for (const entry of JSON.parse(fs.readFileSync(path.join(browserDir, name), 'utf8'))) {
    const relative = decodeURIComponent(new URL(entry.url).pathname.replace(/^\/vite-dev\//, ''));
    const file = path.join(frontend, relative);
    if (!fs.existsSync(file) || !entry.source) continue;
    const match = /\/\/# sourceMappingURL=data:application\/json;base64,([A-Za-z0-9+/=]+)\s*$/.exec(entry.source);
    if (!match) continue;
    const sourceMap = JSON.parse(Buffer.from(match[1], 'base64').toString('utf8'));
    sourceMap.sources = sourceMap.sources.map(source => path.resolve(path.dirname(file), source));
    // A dev-server run can overlap source edits. Never attribute an older
    // revision's browser hits to the current file at coincidentally equal lines.
    const original = fs.readFileSync(file, 'utf8');
    if (!sourceMap.sources.some((source, index) => source === file && sourceMap.sourcesContent?.[index] === original)) {
      staleModules++;
      continue;
    }
    // Different transforms of the same TS revision can have different V8
    // offsets. Merge only identical served code, with the range-tree merger
    // Vitest uses, then parse and convert that revision once.
    if (!revisions.has(file)) revisions.set(file, new Map());
    const versions = revisions.get(file);
    if (!versions.has(entry.source)) versions.set(entry.source, { file, sourceMap, scripts: [] });
    versions.get(entry.source).scripts.push({ scriptId: file, url: pathToFileURL(file).href, functions: entry.functions });
    scriptCount++;
  }
}
let conversions = 0;
for (const versions of revisions.values()) {
  for (const [code, revision] of versions) {
    const data = await convert({
      ast: parseAstAsync(code), code, wrapperLength: 0,
      coverage: mergeScriptCovs(revision.scripts), sourceMap: revision.sourceMap,
    });
    // JSON turns an open end column (Infinity) into null, as the unit report has it.
    browser.merge(JSON.parse(JSON.stringify(data)));
    conversions++;
  }
}

// Hits are added where a browser item sits at the same source location as a unit item.
// The two transforms do not always start an item at the same column (Vite's strips
// types and maps a declaration to its value), so an item with no exact match is
// paired with the unmatched unit item on the same start line that ends where it
// ends, else on the same lines with the nearest start column.
const key = loc => `${loc.start.line}:${loc.start.column}-${loc.end.line}:${loc.end.column}`;
const pair = (targetMap, sourceMap, locOf) => {
  const pairs = new Map();
  const taken = new Set();
  const byKey = new Map(Object.entries(targetMap).map(([id, item]) => [key(locOf(item)), id]));
  const byLine = new Map();
  for (const [id, item] of Object.entries(targetMap)) {
    const line = locOf(item).start.line;
    byLine.set(line, [...(byLine.get(line) ?? []), id]);
  }
  const rest = [];
  for (const [id, item] of Object.entries(sourceMap)) {
    const at = byKey.get(key(locOf(item)));
    if (at !== undefined && !taken.has(at)) { pairs.set(id, at); taken.add(at); } else rest.push(id);
  }
  for (const rule of [
    (a, b) => a.end.line === b.end.line && a.end.column === b.end.column,
    (a, b) => a.end.line === b.end.line,
    (a, b) => Math.abs(a.end.line - b.end.line) <= 1,
  ]) {
    for (const id of rest.filter(id => !pairs.has(id))) {
      const loc = locOf(sourceMap[id]);
      const candidates = (byLine.get(loc.start.line) ?? []).filter(at => !taken.has(at) && rule(locOf(targetMap[at]), loc));
      const best = candidates.sort((a, b) => Math.abs(locOf(targetMap[a]).start.column - loc.start.column) - Math.abs(locOf(targetMap[b]).start.column - loc.start.column))[0];
      if (best !== undefined) { pairs.set(id, best); taken.add(best); }
    }
  }
  return pairs;
};
let unmatched = 0;
for (const file of unit.files()) {
  if (!browser.data[file]) continue;
  const target = unit.fileCoverageFor(file).data;
  const source = browser.fileCoverageFor(file).data;
  const add = (targetMap, targetHits, sourceMap, sourceHits, locOf, branches = false) => {
    const pairs = branches ? exactBranchPairs(targetMap, sourceMap) : pair(targetMap, sourceMap, locOf);
    for (const [id] of Object.entries(sourceMap)) {
      const at = pairs.get(id);
      if (at === undefined) { if (Array.isArray(sourceHits[id]) ? sourceHits[id].some(hits => hits > 0) : sourceHits[id] > 0) unmatched++; continue; }
      if (Array.isArray(targetHits[at])) targetHits[at] = targetHits[at].map((count, index) => count + (sourceHits[id][index] ?? 0));
      else targetHits[at] += sourceHits[id];
    }
  };
  add(target.statementMap, target.s, source.statementMap, source.s, item => item);
  add(target.fnMap, target.f, source.fnMap, source.f, item => item.loc);
  add(target.branchMap, target.b, source.branchMap, source.b, item => item.loc, true);
}

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'coverage-merged.json'), JSON.stringify(unit.toJSON()));
const summary = unit.getCoverageSummary().toJSON();
console.log(`browser modules: ${browser.files().length} from ${files.length} tests; executed browser items with no unit counterpart: ${unmatched}`);
console.log(`browser modules skipped without matching current source: ${staleModules}`);
console.log(`converted ${conversions} module revisions from ${scriptCount} browser entries`);
for (const kind of ['statements', 'lines', 'functions', 'branches']) {
  console.log(`${kind.padEnd(10)} ${summary[kind].covered}/${summary[kind].total} (${summary[kind].pct}%)`);
}
