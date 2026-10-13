import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const [input = 'coverage/javascript/coverage-final.json', output = 'tmp/test-profile/branch-gaps.json', check] = process.argv.slice(2);
const report = JSON.parse(readFileSync(input, 'utf8'));
const ruby = Boolean(report.meta?.branch_coverage);
if (report.meta && !ruby) throw new Error('Ruby branch coverage is not enabled in this report.');
if (check !== undefined && (check !== '--check' || !ruby)) throw new Error('--check is supported for Ruby branch reports only.');
const files = ruby ? Object.entries(report.coverage).map(([file, coverage]) => {
  const branches = coverage.branches ?? [];
  const gaps = branches.filter(branch => branch.coverage <= 0).map(branch => ({
    type: branch.type, hits: branch.coverage, line: branch.report_line,
    location: { start: { line: branch.start_line }, end: { line: branch.end_line } },
  }));
  const lineGaps = (coverage.lines ?? []).flatMap((hits, index) => hits === 0 ? [index + 1] : []);
  return { file, total: branches.length, covered: branches.length - gaps.length, missed: gaps.length, gaps, lineGaps };
}).sort((a, b) => b.missed - a.missed) : Object.entries(report).map(([path, coverage]) => {
  const marker = path.lastIndexOf('/app/frontend/');
  const file = marker >= 0 ? path.slice(marker + 1) : path;
  const gaps = Object.entries(coverage.b).flatMap(([id, counts]) => counts.flatMap((hits, arm) => {
    if (hits > 0) return [];
    const branch = coverage.branchMap[id];
    return [{ id, arm, hits, type: branch.type, location: branch.locations[arm], line: branch.line }];
  }));
  const total = Object.values(coverage.b).reduce((sum, counts) => sum + counts.length, 0);
  return { file, total, covered: total - gaps.length, missed: gaps.length, gaps };
}).sort((a, b) => b.missed - a.missed);
mkdirSync(dirname(resolve(output)), { recursive: true });
writeFileSync(output, JSON.stringify({ missed: files.reduce((sum, file) => sum + file.missed, 0), files }, null, 2));
for (const file of files.filter(file => file.missed).slice(0, 20)) console.log(`${String(file.missed).padStart(4)} uncovered  ${file.file}`);
console.log(`Branch locations: ${output}`);
if (check === '--check') {
  for (const target of ['app/services/score_document.rb', 'app/models/user.rb', 'app/controllers/api/songs_controller.rb', 'app/controllers/api/account_controller.rb',
    'lib/tef2/parser.rb', 'lib/tef2/reading_list.rb', 'lib/tef2/timeline.rb', 'lib/tef2/exporter.rb', 'lib/tef2/full_parser.rb', 'lib/tef2/tabledit_v3_parser.rb', 'lib/tef2/pdf_vector_recognizer.rb',
    'lib/tef2/full_musicxml_builder.rb', 'lib/tef2/musicxml_builder.rb', 'lib/tef2/pdf_musicxml_builder.rb', 'lib/tef2.rb',
    'lib/tef2/pdf_recognizer.rb', 'lib/tef2/pdf_raster_recognizer.rb']) {
    const file = files.find(file => file.file === target);
    if (!file?.total || file.missed) {
      console.error(`${target}: expected 100% branch coverage, ${file?.total ? `${file.missed} branches uncovered` : 'no branch measurements found'}`);
      process.exitCode = 1;
    }
    if (file?.lineGaps.length) {
      console.error(`${target}: expected 100% line coverage, ${file.lineGaps.length} lines uncovered`);
      process.exitCode = 1;
    }
  }
}
