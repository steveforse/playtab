import { describe, expect, it } from 'vitest';
import { model } from '@coderline/alphatab';
import { applyGradualTempos, applyPaletteMarks, applyTechniques, extractTechniques, markFifthStringNeckNotes } from '../../app/frontend/music/musicxml-techniques';
import { createBlankMusicXml, OPEN_G_TUNING, readMusicXml } from '../../app/frontend/music/musicxml';
import './editor/support';

describe('MusicXML annotation boundaries', () => {
  it('ignores an invalid ramp tempo and reads empty annotations without inventing a fingering', () => {
    const source = '<score-partwise><part id="P1"><measure number="1"><direction data-playtab-tempo-duration="2"><sound tempo="0"/></direction><note><notations><technical><string>3</string><fret>0</fret><fingering/><other-technical/></technical></notations></note></measure></part></score-partwise>';
    const result = extractTechniques(source);
    expect(result.gradualTempos).toEqual([]);
    expect(result.markers).toEqual([expect.objectContaining({ kind: 'fingering', number: '' })]);
    expect(result.source).not.toContain('<fingering');
    expect(result.source).toContain('<other-technical/>');
  });

  it('keeps a reviewed silent note and canonical bend when staff and voice are implicit', () => {
    const source = createBlankMusicXml({ title: 'Reviewed', tempo: 96, numerator: 4, denominator: 4, measures: 1, tuning: OPEN_G_TUNING })
      .replace('<rest/>', '<pitch><step>D</step><octave>4</octave></pitch>')
      .replace('</note>', '<notations><technical><string>1</string><fret>0</fret><bend><bend-alter>1</bend-alter></bend><other-technical>Playtab silent</other-technical><other-technical>Playtab check fret</other-technical></technical></notations></note>')
      .replaceAll('<staff>1</staff>', '').replace('<voice>1</voice>', '');
    const extracted = extractTechniques(source);
    expect(extracted.markers.map(marker => [marker.kind, marker.staff, marker.voice])).toEqual([
      ['playtab-bend', 0, '1'], ['silent', 0, '1'], ['check-fret', 0, '1'],
    ]);
    const note = readMusicXml(source, 'reviewed.musicxml').score.tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0];
    expect(note.isGhost).toBe(true);
    expect(note).toMatchObject({ playtabSilent: true, playtabCheckFret: true });
    expect(note.style?.colors.get(model.NoteSubElement.GuitarTabFretNumber)).toBeTruthy();
    expect(note.bendPoints?.map(point => [point.offset, point.value])).toEqual([[0, 0], [30, 2], [60, 2]]);
  });

  it('ramps from the score tempo when no earlier automation exists, including a negative offset', () => {
    const bar = new model.MasterBar();
    const score = { masterBars: [bar], tempo: 90 } as unknown as model.Score;
    bar.start = 0; bar.timeSignatureNumerator = 4; bar.timeSignatureDenominator = 4;
    bar.tempoAutomations.push(model.Automation.buildTempoAutomation(false, 0, 120, 2, true));
    applyGradualTempos(score, [{ bar: 0, tick: -960, bpm: 120, quarters: 1 }]);
    expect(bar.tempoAutomations.map(item => item.value)).toEqual([90, 98, 105, 113, 120]);
    expect(bar.tempoAutomations[0].text).toBe('accel.');
    expect(bar.tempoAutomations.at(-1)?.ratioPosition).toBe(0);
  });

  it('starts a ramp from the most recent of several preceding tempos', () => {
    const bar = new model.MasterBar(); bar.start = 0;
    bar.timeSignatureNumerator = 4; bar.timeSignatureDenominator = 4;
    for (const [ratio, bpm] of [[0, 80], [0.25, 100], [0.5, 120]]) {
      bar.tempoAutomations.push(model.Automation.buildTempoAutomation(false, ratio, bpm, 2, true));
    }
    applyGradualTempos({ masterBars: [bar], tempo: 90 } as unknown as model.Score, [{ bar: 0, tick: 1920, bpm: 120, quarters: 1 }]);
    expect(bar.tempoAutomations.find(item => item.text === 'accel.')?.value).toBe(100);
    expect(bar.tempoAutomations.at(-1)?.value).toBe(120);
    expect(bar.tempoAutomations.slice(0, 2).map(item => item.value)).toEqual([80, 100]);
  });

  it('ignores stale drawing and fifth-neck markers, while refusing an unlocatable technique', () => {
    const score = new model.Score(); const track = new model.Track(); score.addTrack(track);
    const staff = new model.Staff(); track.addStaff(staff);
    staff.stringTuning = new model.Tuning('Banjo', [62, 59, 55, 50, 67], false);
    applyPaletteMarks(staff, [{ bar: 99, tick: 0, kind: 'accent' }]);
    const marker = { part: 0, bar: 99, tick: 0, staff: 0, voice: '1', string: 5, fret: 0, kind: 'fifth-neck', type: '', number: '' };
    markFifthStringNeckNotes(staff, 0, [marker]);
    expect(staff.bars).toEqual([]);
    expect(applyTechniques(score, staff, 0, [{ ...marker, kind: 'fingering', number: '1' }])).toEqual([expect.stringContaining('no note matches')]);
  });

  it('skips a technique that matches two notes, without choosing one', () => {
    const twin = { string: 4, fret: 0, isStringed: true, isGhost: false, beat: null as unknown };
    const beat: any = { playbackStart: 0, notes: [twin, { ...twin }], nextBeat: null, noteStringLookup: new Map() };
    twin.beat = beat;
    const tab: any = { tuning: [62, 59, 55, 50, 67], bars: [{ voices: [{ beats: [beat] }] }] };
    const score: any = { finish: () => {} };
    const diagnostics = applyTechniques(score, tab, 0, [
      { bar: 0, tick: 0, staff: 0, voice: '1', string: 2, fret: 0, kind: 'fingering', type: '', number: '1' } as any,
    ]);
    expect(diagnostics).toEqual([expect.stringContaining('2 notes match, so none is chosen')]);
    expect(beat.notes).toHaveLength(2);
  });
});

describe('pluck annotations the editor cannot read', () => {
  it('skips a pluck whose token is not a finger letter', () => {
    const source = '<score-partwise><part id="P1"><measure number="1"><note><notations><technical><pluck>X</pluck></technical></notations></note></measure></part></score-partwise>';
    expect(extractTechniques(source).markers).toEqual([]);
  });
});
