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

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const frontend = path.join(root, 'app', 'frontend');
const unitPath = path.resolve(process.argv[2] ?? path.join(root, 'coverage', 'javascript', 'coverage-final.json'));
const outDir = path.resolve(process.argv[3] ?? path.dirname(unitPath));
const browserDir = path.join(root, 'tmp', 'browser-coverage');

const unit = libCoverage.createCoverageMap(JSON.parse(fs.readFileSync(unitPath, 'utf8')));
const browser = libCoverage.createCoverageMap({});

const files = fs.existsSync(browserDir) ? fs.readdirSync(browserDir).filter(name => name.endsWith('.json')) : [];
for (const name of files) {
  for (const entry of JSON.parse(fs.readFileSync(path.join(browserDir, name), 'utf8'))) {
    const relative = decodeURIComponent(new URL(entry.url).pathname.replace(/^\/vite-dev\//, ''));
    const file = path.join(frontend, relative);
    if (!fs.existsSync(file) || !entry.source) continue;
    const match = /\/\/# sourceMappingURL=data:application\/json;base64,([A-Za-z0-9+/=]+)\s*$/.exec(entry.source);
    if (!match) continue;
    const sourceMap = JSON.parse(Buffer.from(match[1], 'base64').toString('utf8'));
    sourceMap.sources = sourceMap.sources.map(source => path.resolve(path.dirname(file), source));
    const data = await convert({
      ast: parseAstAsync(entry.source),
      code: entry.source,
      wrapperLength: 0,
      coverage: { url: pathToFileURL(file).href, functions: entry.functions },
      sourceMap,
    });
    // JSON turns an open end column (Infinity) into null, as the unit report has it.
    browser.merge(JSON.parse(JSON.stringify(data)));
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
  const add = (targetMap, targetHits, sourceMap, sourceHits, locOf) => {
    const pairs = pair(targetMap, sourceMap, locOf);
    for (const [id] of Object.entries(sourceMap)) {
      const at = pairs.get(id);
      if (at === undefined) { if (sourceHits[id]) unmatched++; continue; }
      if (Array.isArray(targetHits[at])) targetHits[at] = targetHits[at].map((count, index) => count + (sourceHits[id][index] ?? 0));
      else targetHits[at] += sourceHits[id];
    }
  };
  add(target.statementMap, target.s, source.statementMap, source.s, item => item);
  add(target.fnMap, target.f, source.fnMap, source.f, item => item.loc);
  add(target.branchMap, target.b, source.branchMap, source.b, item => item.loc);
}

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'coverage-merged.json'), JSON.stringify(unit.toJSON()));
const summary = unit.getCoverageSummary().toJSON();
console.log(`browser modules: ${browser.files().length} from ${files.length} tests; executed browser statements with no unit counterpart: ${unmatched}`);
for (const kind of ['statements', 'lines', 'functions', 'branches']) {
  console.log(`${kind.padEnd(10)} ${summary[kind].covered}/${summary[kind].total} (${summary[kind].pct}%)`);
}
