import { importer, model, Settings } from '@coderline/alphatab';
import { extractTechniques, applyTechniques, markFifthStringNeckNotes, applyPaletteMarks, applyGradualTempos } from './musicxml-techniques';
import { MAX_MEASURES, MAX_MUSICXML_BYTES, normalizeScore, pitch as notePitch, type ImportedScoreDocument, type Score } from './score';
import { createSourceIdentityMap, reconcileSourceIdentityMap, sourceBeatIdsByAddress, type IdentityCarry, type SourceIdentityMap } from './source-identity';
import { musicXmlEditorState } from './musicxml-editor';
import { durationTime, fillRestTime, rationalTime } from '../editor/rhythm';
import { readSourceDocument } from './xml-cache';
import { applyFifthStringCapo, FIFTH_NUT_CHOICES, FIFTH_NUT_FIELD, FIFTH_STRING_NUT, fifthStringNut, markFifthStringNeck, type NeckStaff } from './editor/tuning';
import { scorePart } from './editor/xml';
import { readClefChanges, type ClefStaff } from './clefChanges';
import './fifthStringPlayback';
import './silentPlayback';
import { addPercussionStaves } from './percussionStaff';
import { drumName } from './drums';
export { openTabTuning } from './editor/tuning';

export type MusicXmlSourceFormat = 'musicxml' | 'tef' | 'pdf' | 'gp';
export type TimedLyric = { measure: number; beat: number; text: string };
export type ChordDiagramPreview = { name: string; strings: number[]; firstFret: number; barreFrets: number[] };
export type MusicXmlPreview = {
  id: string;
  // Marks that could not be attached and were skipped, one line each.
  importDiagnostics?: string[];
  // Why the score cannot be edited (it has no five-string banjo part).
  readOnlyReason?: string;
  // The MusicXML part id of each track (the main part first).
  partIds?: string[];
  // Each track's place among the file's parts (tracks put the edited part
  // first; parts are shown in the file's order).
  partOrder?: number[];
  source: string;
  filename: string;
  sourceFormat: MusicXmlSourceFormat;
  score: model.Score;
  tuningLabel: string;
  lyricsSection: string | null;
  timedLyrics: TimedLyric[];
  chordDiagrams: ChordDiagramPreview[];
  sourceIdentity?: SourceIdentityMap;
  sourceIdByModelNoteId?: Map<number, string>;
  sourceLocationById?: Map<string, { measure: number; beat: number; voice: number; string: number; fret: number }>;
  sourceIdByLocation?: Map<string, string>;
  sourceBeatIdByAddress?: Map<string, string>;
};

type ChordMetadata = { measure: number; position: number; name: string; strings: number[]; firstFret: number };

const elementChildren = (node: Element) => Array.from(node.childNodes).filter((child): child is Element => child.nodeType === 1);
const firstChild = (node: Element, name: string) => elementChildren(node).find(child => child.localName === name);
const childText = (node: Element, name: string) => firstChild(node, name)?.textContent ?? '';

function chordMetadata(source: string): ChordMetadata[] {
  const doc = readSourceDocument(source);
  // Most scores have no chord names; then there is nothing to walk.
  if (!doc.getElementsByTagNameNS('*', 'harmony').length) return [];
  const part = scorePart(doc)!;
  const metadata: ChordMetadata[] = [];
  let divisions = 1;
  elementChildren(part).filter(node => node.localName === 'measure').forEach((measure, measureIndex) => {
    let position = 0;
    for (const item of elementChildren(measure)) {
      if (item.localName === 'attributes') divisions = Number(childText(item, 'divisions')) || divisions;
      if (item.localName === 'backup') {
        position -= Number(childText(item, 'duration')) * 960 / divisions;
        continue;
      }
      if (item.localName === 'forward') {
        position += Number(childText(item, 'duration')) * 960 / divisions;
        continue;
      }
      if (item.localName === 'harmony') {
        const strings = (item.getAttribute('data-playtab-strings') ?? '').split(',')
          .map(value => Number(value.trim())).filter(value => Number.isInteger(value));
        if (strings.length === 5) metadata.push({
          measure: measureIndex,
          position: position + Number(childText(item, 'offset')) * 960 / divisions,
          name: chordName(item),
          strings,
          firstFret: Number(item.getAttribute('data-playtab-first-fret')) || 1,
        });
        continue;
      }
      if (item.localName !== 'note' || firstChild(item, 'chord')) continue;
      position += Number(childText(item, 'duration')) * 960 / divisions;
    }
  });
  return metadata;
}

function chordName(harmony: Element): string {
  const root = firstChild(harmony, 'root');
  const step = childText(root ?? harmony, 'root-step').trim();
  const alter = Number(childText(root ?? harmony, 'root-alter'));
  const accidental = alter > 0 ? '#'.repeat(alter) : alter < 0 ? 'b'.repeat(-alter) : '';
  const suffixes: Record<string, string> = {
    major: '', minor: 'm', dominant: '7', 'major-seventh': 'maj7', 'minor-seventh': 'm7',
    diminished: 'dim', 'diminished-seventh': 'dim7', augmented: 'aug', 'augmented-seventh': 'aug7',
    'suspended-second': 'sus2', 'suspended-fourth': 'sus4',
  };
  const kind = childText(harmony, 'kind').trim().toLowerCase();
  return step ? `${step}${accidental}${suffixes[kind] ?? (kind === 'other' ? '' : kind)}` : '';
}

function applyChordMetadata(tab: model.Staff, metadata: ChordMetadata[]) {
  for (const entry of metadata) {
    const beats = (tab.bars[entry.measure]?.voices ?? []).flatMap(voice => voice.beats);
    const barStart = Math.min(...beats.map(beat => beat.playbackStart));
    const positioned: typeof beats = [];
    const named: typeof beats = [];
    for (const beat of beats) {
      if (beat.chord?.name === entry.name) named.push(beat);
      if (Math.abs(beat.playbackStart - barStart - entry.position) < 0.01 && beat.chord) positioned.push(beat);
    }
    const matches = positioned.length > 0 ? positioned : named;
    for (const beat of matches) {
      beat.chord!.strings = [...entry.strings];
      beat.chord!.firstFret = entry.firstFret;
    }
  }
}

function timedLyrics(tab: model.Staff): TimedLyric[] {
  const lyrics = new Map<string, TimedLyric>();
  for (const bar of tab.bars) {
    for (const beat of bar.voices.flatMap(voice => voice.beats)) {
      for (const value of (beat.lyrics ?? []).map(text => text.trim()).filter(Boolean)) {
        const key = `${beat.playbackStart}:${value}`;
        lyrics.set(key, { measure: bar.index + 1, beat: beat.index + 1, text: value });
      }
    }
  }
  return [...lyrics.values()];
}

function chordDiagrams(tab: model.Staff): ChordDiagramPreview[] {
  return [...(tab.chords?.values() ?? [])].filter(chord => {
    if (chord.strings.length !== 5 || !chord.strings.some(fret => fret >= 0)) return false;
    return true;
  }).map(chord => ({ name: chord.name, strings: [...chord.strings], firstFret: chord.firstFret, barreFrets: [...chord.barreFrets] }));
}

export function configureChordDiagrams(score: model.Score, enabled: boolean) {
  if (!score.stylesheet) return;
  score.stylesheet.globalDisplayChordDiagramsInScore = false;
  score.stylesheet.globalDisplayChordDiagramsOnTop = enabled;
  for (const staff of score.tracks?.[0]?.staves ?? []) {
    for (const chord of staff.chords?.values() ?? []) chord.showDiagram = enabled && chord.strings.length === staff.tuning.length && chord.strings.some(fret => fret >= 0);
  }
}

function configureImportedPlayback(track: model.Track) {
  const program = 105;
  track.playbackInfo.program = program;
  track.playbackInfo.bank = 0;

  // alphaTab creates an initial instrument automation while importing the
  // MusicXML part. It uses the MusicXML one-based program value after
  // converting it to zero-based form, so changing playbackInfo alone does not
  // change the MIDI program emitted for the first beat.
  const firstBeat = track.staves[0]?.bars[0]?.voices[0]?.beats[0];
  if (firstBeat) {
    const instrument = firstBeat.getAutomation(model.AutomationType.Instrument);
    if (instrument) instrument.value = program;
    else firstBeat.automations.push(model.Automation.buildInstrumentAutomation(false, 0, program));
  }
}

// alphaTab reads a MusicXML dacapo or dalsegno sound as a plain D.C. or
// D.S., which ignores To Coda and Fine. A score that has a To Coda or a Fine
// means the al Coda or al Fine form.
export function configureJumps(score: model.Score) {
  const { Direction } = model;
  const has = (direction: model.Direction) => score.masterBars.some(bar => bar.directions?.has(direction));
  const suffix = has(Direction.JumpDaCoda) ? 'coda' : has(Direction.TargetFine) ? 'fine' : null;
  if (!suffix) return;
  const upgrades: [model.Direction, model.Direction][] = suffix === 'coda'
    ? [[Direction.JumpDaCapo, Direction.JumpDaCapoAlCoda], [Direction.JumpDalSegno, Direction.JumpDalSegnoAlCoda]]
    : [[Direction.JumpDaCapo, Direction.JumpDaCapoAlFine], [Direction.JumpDalSegno, Direction.JumpDalSegnoAlFine]];
  for (const bar of score.masterBars) {
    for (const [plain, target] of upgrades) {
      if (!bar.directions?.has(plain)) continue;
      bar.directions.delete(plain);
      bar.directions.add(target);
    }
  }
}

function previewId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  return `preview-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

// Preview keeps the imported model separate from the deliberately limited v1 document.
export function readMusicXml(source: string, filename: string, sourceFormat: MusicXmlSourceFormat = 'musicxml', previous?: { source: string; map: SourceIdentityMap; carries?: IdentityCarry[] }): MusicXmlPreview {
  if (new TextEncoder().encode(source).length > MAX_MUSICXML_BYTES) throw new Error('MusicXML preview is limited to 8 MB.');
  if (/<!ENTITY/i.test(source)) throw new Error('XML entity declarations are not supported.');
  if (!/<score-partwise[\s>]/.test(source)) throw new Error('Choose an uncompressed partwise MusicXML file.');
  const techniques = extractTechniques(source);
  const score = importer.ScoreLoader.loadScoreFromBytes(new TextEncoder().encode(techniques.source));
  // The banjo part (the first with five-string tablature) comes first, where
  // the editor and player look for it; other instruments follow in order.
  // Track reordering retains the same objects, so every later track is a key.
  const parts = new Map(score.tracks.map((candidate, index) => [candidate, index]));
  const sourcePartIds = [...source.matchAll(/<part\s+id="([^"]*)"/g)].map(match => match[1]);
  // A score with no five-string part (a tenor banjo or guitar tab) has its
  // first fretted part, not a drum part, as the edited one.
  const drums = (candidate: model.Track) => candidate.playbackInfo?.primaryChannel === 9;
  const editable = (candidate: model.Track) => candidate.staves.some(s => s.tuning.length > 0);
  // The part chosen for editing (see scorePart) comes first.
  const chosenId = /<miscellaneous-field\s+name="playtab-edited-part"\s*>([^<]*)</.exec(source)?.[1]?.trim();
  const chosen = chosenId ? score.tracks.find(candidate => sourcePartIds[parts.get(candidate)!] === chosenId && editable(candidate)) : undefined;
  // Unless chosen, a drum part is edited only when there is nothing else.
  const banjo = chosen ?? score.tracks.find(candidate => !drums(candidate) && candidate.staves.some(s => s.tuning.length === 5))
    ?? score.tracks.find(candidate => !drums(candidate) && editable(candidate))
    ?? score.tracks.find(editable);
  if (!banjo) throw new Error('This file does not contain tablature with explicit tuning.');
  const readOnlyReason = undefined;
  score.tracks = [banjo, ...score.tracks.filter(candidate => candidate !== banjo)];
  score.tracks.forEach((candidate, index) => { candidate.index = index; });
  const track = score.tracks[0];
  const tab = track.staves.find(s => s.tuning.length === 5) ?? track.staves.find(s => s.tuning.length > 0)!;
  if (score.masterBars.length > MAX_MEASURES) throw new Error(`Preview is limited to ${MAX_MEASURES} measures.`);
  const partMarkers = (candidate: model.Track) => techniques.markers.filter(marker => marker.part === parts.get(candidate));
  // A drum part's five lanes are not a banjo's strings.
  if (!drums(track)) markFifthStringNeck(score, tab, source);
  markFifthStringNeckNotes(tab, tab.index, partMarkers(track));

  // TuxGuitar exports standard notation and TAB as separate, duplicated staves.
  // Verify the duplication before removing the redundant staff from playback.
  const signature = (staff: model.Staff) => staff.bars.flatMap(bar => bar.voices.flatMap(voice => voice.beats.flatMap(beat => beat.notes.map(note => `${bar.index}:${beat.absolutePlaybackStart}:${beat.playbackDuration}:${note.realValueWithoutHarmonic - staff.capo}`)))).sort().join('|');
  for (const staff of track.staves) {
    if (staff !== tab && signature(staff) !== signature(tab)) throw new Error('This score contains independent staff music that this preview cannot combine safely.');
  }
  // Every part is shown as its tablature, whose notes the notation duplicates.
  const tabOnly = (staff: model.Staff) => {
    staff.track.staves = [staff];
    staff.index = 0;
    staff.showStandardNotation = false;
    staff.showTablature = true;
    // alphaTab reads a MusicXML slide as a shift slide, which picks the note
    // it arrives at again. On a fretted string the arrival note is not picked.
    for (const bar of staff.bars) for (const voice of bar.voices) for (const beat of voice.beats) for (const note of beat.notes) {
      if (note.slideOutType === model.SlideOutType.Shift) note.slideOutType = model.SlideOutType.Legato;
    }
  };
  const originalStaffIndex = tab.index;
  tabOnly(tab);
  const labelDrumLanes = (candidate: model.Track, staff: model.Staff) => {
    if (sourceFormat !== 'gp' || !drums(candidate)) return;
    const lanes = [...staff.tuning].reverse().map(drumName);
    staff.stringTuning.name = `Drum lanes: ${lanes.join(' / ')}`;
  };
  labelDrumLanes(track, tab);
  // The clef changes the editor set for each part, which its notation follows.
  const clefChanges = readClefChanges(source);
  const attachClefs = (candidate: model.Track, staff: model.Staff) => {
    const own = clefChanges.filter(change => change.part === sourcePartIds[parts.get(candidate)!]);
    if (own.length) (staff as ClefStaff).playtabClefChanges = own;
  };
  attachClefs(track, tab);
  // Playtab previews are banjo arrangements. Imported files often omit a
  // usable General MIDI instrument, while comparison banks may only contain
  // their banjo preset at program 105. Other parts keep their instruments.
  // A sound chosen for the banjo part in Playtab is kept.
  const chosenSounds = /<miscellaneous-field\s+name="playtab-chosen-sounds"\s*>([^<]*)</.exec(source)?.[1]?.split(',').map(id => id.trim()) ?? [];
  // Only a five-string part is taken for a banjo; other parts keep their sound.
  if (tab.tuning.length === 5 && !drums(track) && !chosenSounds.includes(sourcePartIds[parts.get(track)!] ?? '')) configureImportedPlayback(track);
  configureJumps(score);
  score.title = (score.title.trim() || filename.replace(/\.(musicxml|xml)$/i, '')).slice(0, 160);
  const importDiagnostics = applyTechniques(score, tab, originalStaffIndex, partMarkers(track));
  // Other instruments are shown and played as they are; one whose marks
  // cannot be placed keeps its notes without them.
  for (const other of score.tracks.slice(1)) {
    const otherTab = other.staves.find(s => s.tuning.length > 0);
    if (!otherTab) continue;
    const staffIndex = otherTab.index;
    // A second banjo writes fretted 5th-string notes at their neck fret
    // when it has no capo, as the banjo part does.
    if (otherTab.tuning.length === 5 && !otherTab.capo && !drums(other)) {
      (otherTab as NeckStaff).playtabFifthStringNeck = true;
      (otherTab as NeckStaff).playtabFifthStringNut = fifthStringNut(score);
    }
    tabOnly(otherTab);
    labelDrumLanes(other, otherTab);
    attachClefs(other, otherTab);
    try {
      importDiagnostics.push(...applyTechniques(score, otherTab, staffIndex, partMarkers(other)));
    } catch {
      score.finish(new Settings());
    }
  }
  applyPaletteMarks(tab, techniques.paletteMarks);
  applyGradualTempos(score, techniques.gradualTempos);
  applyChordMetadata(tab, chordMetadata(source));
  const timedLyricEntries = timedLyrics(tab);
  const diagramEntries = chordDiagrams(tab);
  configureChordDiagrams(score, false);
  const sourceIdentity = previous
    ? reconcileSourceIdentityMap(previous.source, previous.map, source, previous.carries)
    : createSourceIdentityMap(source);
  const sourceBeatIdByAddress = sourceBeatIdsByAddress(source, sourceIdentity);
  const editorNotes = musicXmlEditorState(source, score, sourceIdentity).notes;
  const sourceIdByModelNoteId = new Map<number, string>();
  const sourceLocationById = new Map<string, { measure: number; beat: number; voice: number; string: number; fret: number }>();
  const sourceIdByLocation = new Map<string, string>();
  editorNotes.forEach(note => {
    if (!note.sourceIdentity || note.modelNoteId === undefined) return;
    sourceIdByModelNoteId.set(note.modelNoteId, note.sourceIdentity.id);
    // Editor notes are constructed from modelNotes(), which always supplies voice.
    const location = { measure: note.measure + 1, beat: note.beat + 1, voice: note.voice! + 1, string: note.string, fret: note.fret };
    sourceLocationById.set(note.sourceIdentity.id, location);
    sourceIdByLocation.set(`${location.measure}:${location.beat}:${location.voice}:${location.string}:${location.fret}`, note.sourceIdentity.id);
  });
  const names = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const tuningLabel = [...tab.tuning].reverse().map((n, i) => i === 0 ? names[n % 12].toLowerCase() : names[n % 12]).join(' ');
  applyFifthStringCapo(score, tab, source);
  // A drum part's notation staff, derived from its lanes; last, so nothing above sees it.
  addPercussionStaves(score);
  return {
    id: previewId(), source, filename, sourceFormat, score, tuningLabel, readOnlyReason, importDiagnostics,
    partIds: score.tracks.map(candidate => sourcePartIds[parts.get(candidate)!] ?? ''),
    partOrder: score.tracks.map(candidate => parts.get(candidate)!),
    lyricsSection: techniques.lyricsSection, timedLyrics: timedLyricEntries, chordDiagrams: diagramEntries,
    sourceIdentity, sourceIdByModelNoteId, sourceLocationById, sourceIdByLocation, sourceBeatIdByAddress,
  };
}

export function toImportedScoreDocument(preview: MusicXmlPreview, warnings: string[]): ImportedScoreDocument {
  return {
    version: 2,
    kind: 'musicxml',
    title: preview.score.title.slice(0, 160),
    sourceName: preview.filename.slice(0, 160),
    sourceFormat: preview.sourceFormat,
    source: preview.source,
    warnings: [...warnings, ...(preview.importDiagnostics ?? [])],
  };
}

// Native v1 frets are written as MusicXML frets (5th-string ones at their
// neck fret). Materializing the same concert pitches in MusicXML lets a
// richer edit start without changing the stored v1 record until the caller
// explicitly saves the promoted document.
export function promoteNativeScore(original: Score): string {
  const score = normalizeScore(original);
  const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const pitch = (midi: number, prefix = '') => {
    const names: [string, number][] = [['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0]];
    const [step, alter] = names[((midi % 12) + 12) % 12];
    return `<${prefix}step>${step}</${prefix}step>${alter ? `<${prefix}alter>${alter}</${prefix}alter>` : ''}<${prefix}octave>${Math.floor(midi / 12) - 1}</${prefix}octave>`;
  };
  const tuning = score.tuning.map((midi, index) => `<staff-tuning line="${5 - index}">${pitch(midi, 'tuning-')}</staff-tuning>`).reverse().join('');
  const measures = score.measures.map((measure, index) => {
    const attributes = index === 0 ? `<attributes><divisions>16</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>5</staff-lines>${tuning}</staff-details></attributes><direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${score.tempo}</per-minute></metronome></direction-type><sound tempo="${score.tempo}"/></direction>` : '';
    const beatXml = measure.beats.map(beat => {
      const duration = 64 / beat.duration;
      const type = beat.duration === 4 ? 'quarter' : beat.duration === 8 ? 'eighth' : '16th';
      if (!beat.notes.length) return `<note><rest/><duration>${duration}</duration><voice>1</voice><type>${type}</type><staff>1</staff></note>`;
      return beat.notes.map((note, member) => `<note>${member ? '<chord/>' : ''}<pitch>${pitch(notePitch(note, score))}</pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type><staff>1</staff><notations><technical><string>${note.string}</string><fret>${note.fret}</fret></technical></notations></note>`).join('');
    }).join('');
    return `<measure number="${index + 1}">${attributes}${beatXml}</measure>`;
  }).join('');
  return `<?xml version="1.0" encoding="utf-8"?><score-partwise version="4.0"><work><work-title>${escape(score.title)}</work-title></work><part-list><score-part id="P1"><part-name>Banjo</part-name></score-part></part-list><part id="P1">${measures}</part></score-partwise>`;
}

// The part is a banjo unless another instrument (its name and zero-based
// General MIDI sound) is given.
// fifthNut: where a banjo's 5th string starts (5, or a long neck's 8).
export type BlankScoreOptions = { title: string; tempo: number; numerator: number; denominator: number; measures: number; tuning: number[];
  part?: { name: string; program: number }; fifthNut?: number };
export const OPEN_G_TUNING = [62, 59, 55, 50, 67];

// A new score is an ordinary MusicXML document: one TAB staff (five strings
// for a banjo) whose measures are filled with the exact rests of the chosen
// meter.
export function createBlankMusicXml(options: BlankScoreOptions): string {
  const title = options.title.trim();
  if (!title || title.length > 160) throw new Error('Title must be 1–160 characters.');
  if (!Number.isInteger(options.tempo) || options.tempo < 30 || options.tempo > 240) throw new Error('Tempo must be a whole number from 30 to 240 BPM.');
  if (!Number.isInteger(options.numerator) || options.numerator < 1 || options.numerator > 12 || ![2, 4, 8, 16].includes(options.denominator)) {
    throw new Error('Choose a time signature from 1 to 12 beats of 2, 4, 8, or 16.');
  }
  if (!Number.isInteger(options.measures) || options.measures < 1 || options.measures > MAX_MEASURES) throw new Error(`A score needs 1 to ${MAX_MEASURES} measures.`);
  if (options.tuning.length < 1 || options.tuning.length > 12 || options.tuning.some(midi => !Number.isInteger(midi) || midi < 23 || midi > 96)) {
    throw new Error('A part needs one to twelve open strings, each a MIDI pitch from 23 to 96.');
  }
  if (options.part && (!Number.isInteger(options.part.program) || options.part.program < 0 || options.part.program > 127)) throw new Error('Choose a sound from the list.');
  if (options.fifthNut !== undefined && !(FIFTH_NUT_CHOICES as readonly number[]).includes(options.fifthNut)) throw new Error('The 5th string starts at fret 5, or at fret 8 on a long-neck banjo.');
  // Only a five-string banjo part has a 5th string to move; a standard 5 is not written.
  const nutField = options.fifthNut !== undefined && options.fifthNut !== FIFTH_STRING_NUT && options.tuning.length === 5 && !options.part
    ? `<identification><miscellaneous><miscellaneous-field name="${FIFTH_NUT_FIELD}">${options.fifthNut}</miscellaneous-field></miscellaneous></identification>` : '';
  const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const names: [string, number][] = [['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0]];
  const tuningPitch = (midi: number) => {
    const [step, alter] = names[((midi % 12) + 12) % 12];
    return `<tuning-step>${step}</tuning-step>${alter ? `<tuning-alter>${alter}</tuning-alter>` : ''}<tuning-octave>${Math.floor(midi / 12) - 1}</tuning-octave>`;
  };
  const rests = fillRestTime(rationalTime(BigInt(options.numerator) * 4n, BigInt(options.denominator)));
  const gcd = (left: bigint, right: bigint): bigint => right === 0n ? left : gcd(right, left % right);
  const divisions = rests.reduce((value, rest) => { const unit = durationTime(rest)[1]; return value / gcd(value, unit) * unit; }, 1n);
  const types: Record<number, string> = { 1: 'whole', 2: 'half', 4: 'quarter', 8: 'eighth', 16: '16th', 32: '32nd', 64: '64th' };
  const restXml = rests.map(rest => {
    const [numerator, denominator] = durationTime(rest);
    return `<note><rest/><duration>${numerator * divisions / denominator}</duration><voice>1</voice><type>${types[rest]}</type><staff>1</staff></note>`;
  }).join('');
  const strings = options.tuning.length;
  const tuning = [...options.tuning].map((midi, index) => `<staff-tuning line="${strings - index}">${tuningPitch(midi)}</staff-tuning>`).reverse().join('');
  const measures = Array.from({ length: options.measures }, (_, index) => {
    const attributes = index === 0 ? `<attributes><divisions>${divisions}</divisions><key><fifths>0</fifths></key><time><beats>${options.numerator}</beats><beat-type>${options.denominator}</beat-type></time><clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>${strings}</staff-lines>${tuning}</staff-details></attributes><direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${options.tempo}</per-minute></metronome></direction-type><staff>1</staff><sound tempo="${options.tempo}"/></direction>` : '';
    return `<measure number="${index + 1}">${attributes}${restXml}</measure>`;
  }).join('');
  // Only work-title: alphaTab would also print a matching movement-title as a subtitle.
  const name = escape(options.part?.name.trim() || 'Banjo');
  const sound = options.part ? `<score-instrument id="P1-I1"><instrument-name>${name}</instrument-name></score-instrument><midi-instrument id="P1-I1"><midi-channel>1</midi-channel><midi-bank>1</midi-bank><midi-program>${options.part.program + 1}</midi-program></midi-instrument>` : '';
  return `<?xml version="1.0" encoding="utf-8"?><score-partwise version="4.0"><work><work-title>${escape(title)}</work-title></work>${nutField}<part-list><score-part id="P1"><part-name>${name}</part-name>${sound}</score-part></part-list><part id="P1">${measures}</part></score-partwise>`;
}
