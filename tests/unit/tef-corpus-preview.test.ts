import { expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../app/frontend/music/musicxml';
import './editor/support';

// Opt-in private corpus check: every TEF file converted to MusicXML must open
// in the preview. Generate the directory first, e.g.
//   docker compose -f compose.yml exec -T web bin/rails runner 'Dir["tmp/tef-corpus/*.tef"].each { |f| File.write("tmp/preview-check/#{File.basename(f, ".tef")}.musicxml", Tef2.convert(File.binread(f))[:musicxml]) }'
//   PLAYTAB_TEF_PREVIEW_DIR=tmp/preview-check npx vitest run tests/unit/tef-corpus-preview.test.ts
// Large directories can be split across processes with
// PLAYTAB_TEF_PREVIEW_SHARD=1/8 ... 8/8, each with its own report.
const directory = process.env.PLAYTAB_TEF_PREVIEW_DIR;
const [shard, shards] = (process.env.PLAYTAB_TEF_PREVIEW_SHARD ?? '1/1').split('/').map(Number);
// Optional: write every failure to this file (the assertion diff truncates).
const report = process.env.PLAYTAB_TEF_PREVIEW_REPORT;

it.skipIf(!directory)('opens every converted private TEF file in the preview', () => {
  const failures = fs.readdirSync(directory!).filter(name => name.endsWith('.musicxml'))
    .filter((_, index) => index % shards === shard - 1).flatMap(name => {
    try { readMusicXml(fs.readFileSync(`${directory}/${name}`, 'utf8'), name, 'tef'); return []; }
    catch (failure) { return [`${name}: ${(failure as Error).message}`]; }
  });
  if (report) fs.writeFileSync(report, failures.join('\n'));
  expect(failures).toEqual([]);
}, 1800000);
