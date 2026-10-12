import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readMusicXml } from '../../../app/frontend/music/musicxml';
import * as ed from '../../../app/frontend/music/musicxml-editor';
import { setMusicXmlTrillLine } from '../../../app/frontend/music/editor/trillLine';
import { setMusicXmlTwoNoteTremolo } from '../../../app/frontend/music/editor/twoNoteTremolo';
import './support';
import { rich } from './support';

// A score edited by the app is always one the engine wrote, but a file can arrive damaged: a note
// gone from one staff, a duration that no longer adds up, a voice or staff number that points
// nowhere. Whatever edit is asked of such a file, the engine must stop with a readable Error (or
// succeed); it must never fail with a TypeError that reaches the person as "undefined is not ...".

const fixtures = {
  paired: fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8'),
  tie: fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8'),
  grace: fs.readFileSync('tests/fixtures/editor-after-grace.musicxml', 'utf8'),
  band: fs.readFileSync('tests/fixtures/editor-band.musicxml', 'utf8'),
  rich,
};

const noteBlocks = (source: string) => [...source.matchAll(/<note>[\s\S]*?<\/note>/g)].map(match => ({ text: match[0], at: match.index! }));

// Each mutation rewrites one note of the source.
const mutations: [string, (note: string) => string | null][] = [
  ['removed', () => ''],
  ['longer', note => note.replace(/<duration>(\d+)<\/duration>/, (_, ticks) => `<duration>${Number(ticks) + 1}</duration>`)],
  ['no duration', note => note.replace(/<duration>\d+<\/duration>/, '')],
  ['other staff', note => note.replace(/<staff>(\d)<\/staff>/, (_, staff) => `<staff>${staff === '1' ? '2' : '1'}</staff>`)],
  ['other voice', note => note.replace(/<voice>(\d)<\/voice>/, (_, voice) => `<voice>${Number(voice) + 2}</voice>`)],
  ['no pitch', note => note.replace(/<pitch>[\s\S]*?<\/pitch>/, '')],
  ['rest', note => note.includes('<rest') ? null : note.replace(/<pitch>[\s\S]*?<\/pitch>/, '<rest/>')],
  ['chord toggled', note => note.includes('<chord/>') ? note.replace('<chord/>', '') : note.replace('<note>', '<note><chord/>')],
  ['no string', note => note.replace(/<string>\d+<\/string>/, '')],
  ['tie start', note => note.replace(/<duration>/, '<tie type="start"/><duration>')],
  ['grace', note => note.replace('<note>', '<note><grace/>')],
  ['other type', note => note.replace(/<type>[^<]*<\/type>/, '<type>whole</type>')],
  ['dotted', note => note.includes('<dot/>') ? note.replace('<dot/>', '') : note.replace(/<\/type>/, '</type><dot/>')],
  ['tuplet', note => note.replace(/<\/type>/, '</type><time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>')],
  ['doubled', note => note + note],
  ['tie stop', note => note.replace(/<duration>/, '<tie type="stop"/><duration>')],
  ['no staff', note => note.replace(/<staff>\d<\/staff>/, '')],
];

const at = { measure: 0, beat: 0, voice: 0 };
const next = { measure: 0, beat: 1, voice: 0 };
const tabAt = { ...at, voice: 0, string: 3, fret: 0 };

const operations: Record<string, (source: string, score: ReturnType<typeof readMusicXml>['score']) => unknown> = {
  removeNote: (s, c) => ed.removeMusicXmlNotes(s, c, tabAt),
  addNote: (s, c) => ed.addMusicXmlNote(s, c, { ...at, string: 2, fret: 2 }),
  duration: (s, c) => ed.changeMusicXmlDuration(s, c, at, 8),
  insertBeat: (s, c) => ed.insertMusicXmlBeat(s, c, { ...at, placement: 'after', kind: 'rest', denominator: 8, dotted: false }),
  triplet: (s, c) => ed.createMusicXmlTriplet(s, c, at),
  tuplet: (s, c) => ed.createMusicXmlTuplet(s, c, at, 'quintuplet' as never),
  untriplet: (s, c) => ed.removeMusicXmlTriplet(s, c, at),
  mark: (s, c) => ed.setMusicXmlMark(s, c, at, 'staccato', true),
  markOff: (s, c) => ed.setMusicXmlMark(s, c, at, 'staccato', false),
  dynamic: (s, c) => ed.setMusicXmlDynamic(s, c, at, 'mf'),
  hairpin: (s, c) => ed.addMusicXmlHairpin(s, c, at, next, 'crescendo'),
  slur: (s, c) => ed.addMusicXmlSlur(s, c, at, next),
  gliss: (s, c) => ed.addMusicXmlGlissando(s, c, at),
  ottava: (s, c) => ed.addMusicXmlOttava(s, c, at, next, '8va'),
  pedal: (s, c) => ed.addMusicXmlPedal(s, c, at, next),
  tie: (s, c) => ed.connectMusicXmlTie(s, c, tabAt, { ...tabAt, beat: 1 }),
  hammer: (s, c) => ed.connectMusicXmlTransition(s, c, 'hammer-on', tabAt, { ...tabAt, beat: 1, fret: 2 }),
  bend: (s, c) => ed.setMusicXmlBend(s, c, tabAt, { amount: 2, shape: 'bend' }),
  spelling: (s, c) => ed.setMusicXmlSpelling(s, c, [at], 'sharp'),
  transpose: (s, c) => ed.transposeMusicXmlBeats(s, c, [at], 2),
  stem: (s, c) => ed.setMusicXmlStems(s, c, [at], 'up'),
  notehead: (s, c) => ed.setMusicXmlNoteheads(s, c, [at], 'x'),
  lyric: (s, c) => ed.setMusicXmlLyric(s, c, at, 1, { text: 'la', syllabic: 'single' }),
  anchor: (s, c) => ed.changeMusicXmlAnchor(s, c, at, 'words' as never, null, 'hello'),
  grace: (s, c) => ed.addMusicXmlGraceGroup(s, c, next, [{ string: 2, fret: 2, from: 'none' } as never], 16),
  graceRemove: (s, c) => ed.removeMusicXmlGraceGroup(s, c, at, 'before'),
  insertMeasure: (s, c) => ed.insertMusicXmlMeasure(s, c, 0, 'after'),
  duplicateMeasure: (s, c) => ed.duplicateMusicXmlMeasure(s, c, 0),
  deleteMeasure: (s, c) => ed.deleteMusicXmlMeasure(s, c, 0),
  meter: (s, c) => ed.changeMusicXmlMeter(s, c, 0, 3, 4, 'this'),
  pickup: (s, c) => ed.changeMusicXmlPickup(s, c, 1, 4),
  cut: (s, c) => ed.cutMusicXmlMeasures(s, c, 0, 0),
  voiceAdd: (s, c) => ed.addMusicXmlVoice(s, c, 0),
  repeat: (s, c) => ed.addMusicXmlRepeat(s, c, 0, 0, 2),
  trillLine: (s, c) => setMusicXmlTrillLine(s, c, [at, next], true),
  tremolo: (s, c) => setMusicXmlTwoNoteTremolo(s, c, at, 2 as never),
  stemShift: (s, c) => ed.setMusicXmlStemShift(s, c, [at], 'longer'),
  quarter: (s, c) => ed.setMusicXmlQuarterTone(s, c, [at], 'half-sharp' as never),
  copy: (s, c) => ed.copyMusicXmlMeasures(s, c, 0, 0),
  nav: (s, c) => ed.setMusicXmlNavigation(s, 0, 'segno', true),
  voiceRemove: (s, c) => ed.removeMusicXmlVoice(s, c, 0),
  clef: (s, c) => ed.setMusicXmlClef(s, 0, 'bass'),
  feel: (s, c) => ed.setMusicXmlFeel(s, 0, 'swing' as never),
};

// Whole-staff damage: a staff that has lost its notes, or only rests, in a measure.
const staffDamage: [string, (source: string) => string][] = [
  ['notation staff only rests', source => source.replace(/<note>(?:<chord\/>)?<pitch>[\s\S]*?<\/note>/g, note => note.includes('<staff>1</staff>')
    ? (note.includes('<chord/>') ? '' : note.replace(/<pitch>[\s\S]*?<\/pitch>/, '<rest/>')) : note)],
  ['notation staff gone', source => source.replace(/<note>(?:(?!<\/note>)[\s\S])*?<staff>1<\/staff>[\s\S]*?<\/note>/g, '')],
  ['tab staff only rests', source => source.replace(/<note>(?:<chord\/>)?<pitch>[\s\S]*?<\/note>/g, note => note.includes('<staff>2</staff>')
    ? (note.includes('<chord/>') ? '' : note.replace(/<pitch>[\s\S]*?<\/pitch>/, '<rest/>').replace(/<notations>[\s\S]*?<\/notations>/, '')) : note)],
];

export function defineMatrix(only: string) {
  describe('a damaged file is refused with an Error, whatever the edit', () => {
  for (const [name, source] of Object.entries(fixtures)) {
    if (name !== only) continue;
    it(`${name}: every whole-staff damage, in each of two measures, under every edit`, () => {
      const failures: string[] = [];
      for (const [damage, rewrite] of staffDamage) {
        for (const twoBars of [false, true]) {
          let base = source;
          let baseScore;
          try { baseScore = readMusicXml(base, 'base.musicxml').score; if (twoBars) { base = ed.duplicateMusicXmlMeasure(base, baseScore, 0).source; } } catch { continue; }
          const damaged = twoBars ? (() => { const [head, tail] = base.split('<measure number="2"'); return tail === undefined ? base : `${head}<measure number="2"${rewrite(tail)}`; })() : rewrite(base);
          if (damaged === base) continue;
          let score;
          try { score = readMusicXml(base, 'base.musicxml').score; } catch { continue; }
          for (const [operation, run] of Object.entries(operations)) {
            try { run(damaged, score); } catch (error) {
              if (!(error instanceof Error) || error instanceof TypeError || error instanceof RangeError || error instanceof ReferenceError) {
                failures.push(`${damage} (${twoBars ? 'second measure' : 'whole score'}) / ${operation}: ${String(error)}`);
              }
            }
          }
        }
      }
      expect(failures.slice(0, 20)).toEqual([]);
    }, 120000);

    it(`${name}: every mutation of every note, under every edit`, () => {
      const notes = noteBlocks(source).slice(0, 14);
      const failures: string[] = [];
      for (const [index, note] of notes.entries()) {
        for (const [mutation, rewrite] of mutations) {
          const rewritten = rewrite(note.text);
          if (rewritten === null || rewritten === note.text) continue;
          const damaged = source.slice(0, note.at) + rewritten + source.slice(note.at + note.text.length);
          let score;
          try { score = readMusicXml(damaged, 'damaged.musicxml').score; } catch { continue; }
          for (const [operation, run] of Object.entries(operations)) {
            try { run(damaged, score); } catch (error) {
              if (!(error instanceof Error) || error instanceof TypeError || error instanceof RangeError || error instanceof ReferenceError) {
                failures.push(`note ${index} ${mutation} / ${operation}: ${String(error)}`);
              }
            }
          }
        }
      }
      expect(failures.slice(0, 20)).toEqual([]);
    }, 120000);
  }
});
}
