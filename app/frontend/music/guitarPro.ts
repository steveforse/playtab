import { importer, model, Settings } from '@coderline/alphatab';

// Guitar Pro files (versions 3 to 8) are read by alphaTab, then written as
// partwise MusicXML in the dialect readMusicXml already imports: one part per
// tablature track, a TAB staff per part, string numbers counted from the top
// line, and frets as the file gives them. What MusicXML cannot carry here is
// left out, and counted in the warnings.

export type GuitarProConversion = { musicxml: string; warnings: string[] };

// The file extensions the importer takes (.gtp is Guitar Pro 1 and 2, read by guitarProLegacy.ts, or Guitar Pro 6 and later in a zip, read by alphaTab), and the largest file it reads (the largest Banjo Hangout file is about 124 KB).
export const GUITAR_PRO_EXTENSIONS = ['gp3', 'gp4', 'gp5', 'gpx', 'gp', 'gtp'];
export const GUITAR_PRO_MAX_BYTES = 2_000_000;

// Ticks per quarter note: alphaTab's own tick unit, so MusicXML durations need no scaling.
const DIVISIONS = 960;
const WHOLE = DIVISIONS * 4;
const TYPE_NAMES: Record<number, string> = { 1: 'whole', 2: 'half', 4: 'quarter', 8: 'eighth', 16: '16th', 32: '32nd', 64: '64th', 128: '128th', 256: '256th' };
// Rests in an empty stretch are written as powers of two, largest first.
const REST_TYPES: [number, string][] = [[WHOLE, 'whole'], [WHOLE / 2, 'half'], [WHOLE / 4, 'quarter'], [WHOLE / 8, 'eighth'], [WHOLE / 16, '16th'], [WHOLE / 32, '32nd'], [WHOLE / 64, '64th']];
const PITCH_CLASSES: [string, number][] = [['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0]];
// Chord name suffixes that read back as MusicXML chord kinds; any other suffix is kept as written.
const CHORD_KINDS: Record<string, string> = {
  '': 'major', m: 'minor', min: 'minor', '-': 'minor', '7': 'dominant', maj7: 'major-seventh', M7: 'major-seventh',
  m7: 'minor-seventh', min7: 'minor-seventh', dim: 'diminished', dim7: 'diminished-seventh', aug: 'augmented',
  aug7: 'augmented-seventh', sus2: 'suspended-second', sus4: 'suspended-fourth',
};
// Jumps and their <sound> attributes: alphaTab reads these back as the same directions.
const JUMP_SOUNDS = new Map<model.Direction, string>([
  [model.Direction.JumpDaCapo, 'dacapo="yes"'],
  [model.Direction.JumpDaCapoAlCoda, 'dacapo="yes" tocoda="coda"'],
  [model.Direction.JumpDaCapoAlFine, 'dacapo="yes" fine="yes"'],
  [model.Direction.JumpDalSegno, 'dalsegno="segno"'],
  [model.Direction.JumpDalSegnoAlCoda, 'dalsegno="segno" tocoda="coda"'],
  [model.Direction.JumpDalSegnoAlFine, 'dalsegno="segno" fine="yes"'],
  [model.Direction.JumpDaCoda, 'tocoda="coda"'],
  [model.Direction.TargetFine, 'fine="yes"'],
]);

const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

function pitchXml(midi: number): string {
  const [step, alter] = PITCH_CLASSES[((midi % 12) + 12) % 12];
  return `<pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${Math.floor(midi / 12) - 1}</octave></pitch>`;
}

// Counts what the converter leaves out, so the warnings can say how much.
class Dropped {
  private readonly counts = new Map<string, number>();
  add(what: string, count = 1) { this.counts.set(what, (this.counts.get(what) ?? 0) + count); }
  messages(): string[] { return [...this.counts].map(([what, count]) => `${count} ${what}`); }
}

// The written value of a beat in ticks, dots included.
function notatedTicks(beat: model.Beat): number {
  const base = beat.duration > 0 ? WHOLE / beat.duration : WHOLE * -beat.duration;
  return Math.round(base * (2 - 2 ** -beat.dots));
}

// The note type, dots and time modification (a tuplet's ratio) of a beat.
function typeXml(beat: model.Beat, ticks: number): string {
  const type = beat.duration === -2 ? 'breve' : beat.duration === -4 ? 'long' : TYPE_NAMES[beat.duration] ?? '64th';
  const notated = notatedTicks(beat);
  let modification = '';
  if (ticks !== notated) {
    const shared = gcd(ticks, notated);
    modification = `<time-modification><actual-notes>${notated / shared}</actual-notes><normal-notes>${ticks / shared}</normal-notes></time-modification>`;
  }
  return `<type>${type}</type>${'<dot/>'.repeat(beat.dots)}${modification}`;
}

// Rests that fill a stretch of time, as whole and fractional values.
function restsXml(ticks: number, voice: number): string {
  let remaining = ticks;
  let xml = '';
  for (const [value, type] of REST_TYPES) {
    while (remaining >= value) {
      xml += `<note><rest/><duration>${value}</duration><voice>${voice}</voice><type>${type}</type><staff>1</staff></note>`;
      remaining -= value;
    }
  }
  if (remaining > 0) xml += `<forward><duration>${remaining}</duration><voice>${voice}</voice></forward>`;
  return xml;
}

// A chord name such as "Am7" as a MusicXML harmony; null when the name has no root.
function harmonyXml(chord: model.Chord): string | null {
  const match = /^([A-G])([#♯b♭]?)(.*)$/.exec(chord.name.trim());
  if (!match) return null;
  const [, step, accidental, suffix] = match;
  const alter = accidental === '#' || accidental === '♯' ? 1 : accidental === 'b' || accidental === '♭' ? -1 : 0;
  const attributes = ['placement="above"'];
  // Five-string chord diagrams keep their frets, which readMusicXml reads back from these attributes.
  if (chord.strings.length === 5) attributes.push(`data-playtab-strings="${chord.strings.join(',')}"`);
  if (chord.firstFret > 0) attributes.push(`data-playtab-first-fret="${chord.firstFret}"`);
  const kind = CHORD_KINDS[suffix] ?? suffix;
  return `<harmony ${attributes.join(' ')}><root><root-step>${step}</root-step>${alter ? `<root-alter>${alter}</root-alter>` : ''}</root><kind>${escape(kind)}</kind></harmony>`;
}

// A hammer-on or pull-off mark on a note: its start, or the stop on the note it reaches.
type Legato = { kind: 'hammer-on' | 'pull-off'; type: 'start' | 'stop' };

// What carries from one beat to the next within a part: the open let-ring and
// palm-mute spans, the dynamic, the slides still waiting for their target (per
// voice and string), and each note's hammer-on and pull-off marks.
type PartState = { letRing: boolean; palmMute: boolean; dynamics: model.DynamicValue | null; slides: Set<string>; legato: Map<model.Note, Legato[]> };

// The note after this one on its string, in its voice (alphaTab links a hammer-on
// or pull-off to it, and so does the TEF export).
function nextNoteOnString(note: model.Note): model.Note | null {
  let beat = note.beat.nextBeat;
  while (beat && !beat.notes.some(candidate => candidate.string === note.string)) beat = beat.nextBeat;
  return beat?.notes.find(candidate => candidate.string === note.string) ?? null;
}

// Each hammer-on or pull-off runs from its note to the next note on the string, when
// that note is higher (hammer-on) or lower (pull-off); a same-fret mark is not written.
function legatoMarks(staff: model.Staff, dropped: Dropped): Map<model.Note, Legato[]> {
  const marks = new Map<model.Note, Legato[]>();
  const add = (note: model.Note, mark: Legato) => marks.set(note, [...(marks.get(note) ?? []), mark]);
  for (const bar of staff.bars) for (const voice of bar.voices) for (const beat of voice.beats) for (const note of beat.notes) {
    if (!note.isHammerPullOrigin || beat.graceType !== model.GraceType.None) continue;
    // A grace note carries no marks, so a mark that ends on one has no stop and is not written.
    const target = nextNoteOnString(note);
    if (!target || target.beat.graceType !== model.GraceType.None || target.fret === note.fret) {
      dropped.add('hammer-ons and pull-offs with no note to reach were not imported');
      continue;
    }
    const kind = target.fret > note.fret ? 'hammer-on' : 'pull-off';
    add(note, { kind, type: 'start' });
    add(target, { kind, type: 'stop' });
  }
  return marks;
}

// Bends: each rise is a bend and each fall a release, in semitones (alphaTab counts quarter tones).
function bendXml(note: model.Note): string {
  let xml = '';
  let previous = 0;
  for (const point of note.bendPoints!) {
    if (point.value === previous) continue;
    const alter = Math.abs(point.value - previous) / 2;
    xml += point.value > previous ? `<bend><bend-alter>${alter}</bend-alter></bend>` : `<bend><bend-alter>${alter}</bend-alter><release/></bend>`;
    previous = point.value;
  }
  return xml;
}

// A note's MusicXML: pitch, the string and fret, and its notations.
function noteXml(note: model.Note, beat: model.Beat, staff: model.Staff, voice: number, state: PartState, dropped: Dropped, lead: string, timing: string, lyrics: string): string {
  const count = staff.tuning.length;
  const midi = staff.tuning[count - note.string] + note.fret;
  const technical: string[] = [`<string>${count - note.string + 1}</string>`, `<fret>${note.fret}</fret>`];
  // A grace note keeps its pitch and string only: readMusicXml finds a mark by its
  // tick, and a grace note has none that alphaTab places on a beat.
  if (beat.graceType !== model.GraceType.None) {
    if (note.bendPoints?.length || note.slideOutType !== model.SlideOutType.None || note.isHammerPullOrigin || note.isStaccato || note.accentuated !== model.AccentuationType.None || note.vibrato !== model.VibratoType.None) dropped.add('grace notes with marks (slides, bends, hammer-ons) imported without their marks');
    return `<note>${lead}${pitchXml(midi)}<voice>${voice}</voice><staff>1</staff><notations><technical>${technical.join('')}</technical></notations></note>`;
  }
  const notations: string[] = [];
  if (note.isTieDestination) notations.push('<tied type="stop"/>');
  if (note.isTieOrigin) notations.push('<tied type="start"/>');
  // Slides pair within a voice and string, as alphaTab reads them.
  const slide = `${voice}:${note.string}`;
  if (state.slides.has(slide)) {
    state.slides.delete(slide);
    notations.push(`<slide type="stop" number="${note.string}"/>`);
  }
  // A slide into the note is written as Playtab's printed slide mark: "/" for a slide from below, "\\" from above.
  if (note.slideInType !== model.SlideInType.None) technical.push(`<other-technical>TEF slide ${note.slideInType === model.SlideInType.IntoFromAbove ? '\\' : '/'}</other-technical>`);
  if (note.slideOutType === model.SlideOutType.OutUp || note.slideOutType === model.SlideOutType.OutDown) {
    // A slide out with no note to reach is Playtab's own mark, not a MusicXML slide, which would reach the next note on the string.
    technical.push(`<other-technical>Playtab slide out ${note.slideOutType === model.SlideOutType.OutUp ? 'up' : 'down'}</other-technical>`);
  } else if (note.slideOutType !== model.SlideOutType.None) {
    state.slides.add(slide);
    notations.push(`<slide type="start" number="${note.string}"/>`);
  }
  // Stops come before starts, as a note can end one mark and begin the next.
  for (const legato of [...(state.legato.get(note) ?? [])].sort((a, b) => Number(a.type === 'start') - Number(b.type === 'start'))) {
    technical.push(`<${legato.kind} type="${legato.type}" number="1">${legato.kind === 'hammer-on' ? 'H' : 'P'}</${legato.kind}>`);
  }
  if (note.bendPoints?.length) technical.push(bendXml(note));
  if (note.harmonicType === model.HarmonicType.Natural) technical.push('<harmonic><natural/></harmonic>');
  else if (note.harmonicType === model.HarmonicType.Artificial) technical.push('<harmonic><artificial/></harmonic>');
  else if (note.harmonicType !== model.HarmonicType.None) dropped.add('pinch, tap and semi harmonics not imported');
  if (beat.tap) technical.push('<tap/>');
  // A strum is written on the beat's first note as readMusicXml reads a TEF strum (its up and down are the reverse of alphaTab's brush names).
  if (beat.notes[0] === note && (beat.brushType === model.BrushType.BrushUp || beat.brushType === model.BrushType.BrushDown)) {
    technical.push(`<other-technical>TEF strum ${beat.brushType === model.BrushType.BrushDown ? 'up' : 'down'}</other-technical>`);
  } else if (beat.notes[0] === note && (beat.brushType === model.BrushType.ArpeggioUp || beat.brushType === model.BrushType.ArpeggioDown)) dropped.add('arpeggio strums not imported');
  // A pick stroke is written on the beat's first note, as MusicXML's up-bow and down-bow (alphaTab reads them back as the beat's pick stroke).
  if (beat.notes[0] === note && beat.pickStroke !== model.PickStroke.None) technical.push(beat.pickStroke === model.PickStroke.Up ? '<up-bow/>' : '<down-bow/>');
  // Fretting-hand fingers 1 to 4 (index to little finger), as readMusicXml reads them.
  if (note.leftHandFinger >= model.Fingers.IndexFinger && note.leftHandFinger <= model.Fingers.LittleFinger) technical.push(`<fingering>${note.leftHandFinger}</fingering>`);
  else if (note.leftHandFinger === model.Fingers.Thumb) dropped.add('thumb fingerings on the fretting hand not imported');
  if (note.rightHandFinger >= model.Fingers.Thumb && note.rightHandFinger <= model.Fingers.LittleFinger) technical.push(`<pluck>${'pimac'[note.rightHandFinger]}</pluck>`);
  const ornaments: string[] = [];
  if (note.vibrato !== model.VibratoType.None) {
    if (note.vibrato === model.VibratoType.Wide) dropped.add('wide vibratos were imported as slight vibrato');
    ornaments.push('<wavy-line type="start"/>');
  }
  if (beat.tremoloPicking) ornaments.push(`<tremolo>${beat.tremoloPicking.marks}</tremolo>`);
  if (note.isTrill) dropped.add('trills not imported');
  if (note.ornament !== model.NoteOrnament.None) dropped.add('turns, mordents and shakes not imported');
  if (ornaments.length) notations.push(`<ornaments>${ornaments.join('')}</ornaments>`);
  const articulations: string[] = [];
  if (note.accentuated === model.AccentuationType.Normal) articulations.push('<accent/>');
  else if (note.accentuated === model.AccentuationType.Heavy) articulations.push('<strong-accent/>');
  else if (note.accentuated === model.AccentuationType.Tenuto) articulations.push('<tenuto/>');
  if (note.isStaccato) articulations.push('<staccato/>');
  if (articulations.length) notations.push(`<articulations>${articulations.join('')}</articulations>`);
  notations.push(`<technical>${technical.join('')}</technical>`);
  const head = note.isDead ? '<notehead>x</notehead>' : note.isGhost ? '<notehead parentheses="yes">normal</notehead>' : '';
  return `<note>${lead}${pitchXml(midi)}${timing}<voice>${voice}</voice>${head}<staff>1</staff><notations>${notations.join('')}</notations>${lyrics}</note>`;
}

// One voice of a measure: its beats in order, rests in the gaps between them,
// and grace beats before the beat they lead. Returns the voice's end in ticks.
function voiceXml(voice: model.Voice, number: number, staff: model.Staff, state: PartState, dropped: Dropped, first: boolean): { xml: string; end: number } {
  let cursor = 0;
  let xml = '';
  for (const beat of voice.beats) {
    if (beat.graceType !== model.GraceType.None) {
      // A grace before a measure's first beat is written at the end of the previous measure (the first measure has none).
      if (beat.playbackStart < 0 && !first) continue;
      // A grace note has no duration of its own, so it takes no place in the measure. alphaTab gives a grace
      // with no make-time the length of a 32nd, which would push the piece's first beat back by one; make-time="0" keeps it exact.
      const lead = beat.playbackStart < 0 ? '<grace make-time="0"/>' : '<grace/>';
      beat.notes.forEach((note, index) => { xml += noteXml(note, beat, staff, number, state, dropped, index ? `${lead}<chord/>` : lead, '', ''); });
      continue;
    }
    if (beat.playbackStart > cursor) xml += restsXml(beat.playbackStart - cursor, number);
    cursor = beat.playbackStart + Math.round(beat.playbackDuration);
    xml += beatXml(beat, staff, number, state, dropped);
  }
  return { xml, end: cursor };
}

// A beat's measure-level marks (chord, text, let ring, palm mute, dynamic) and its notes or rest.
function beatXml(beat: model.Beat, staff: model.Staff, voice: number, state: PartState, dropped: Dropped): string {
  let xml = '';
  if (beat.chord) {
    const harmony = harmonyXml(beat.chord);
    if (harmony) xml += harmony;
    else dropped.add('chord names with no root not imported');
  }
  if (beat.text) xml += `<direction placement="above"><direction-type><words>${escape(beat.text)}</words></direction-type></direction>`;
  if (beat.isLetRing !== state.letRing) {
    xml += `<direction placement="above"><direction-type><words>LetRing</words></direction-type><direction-type><dashes type="${beat.isLetRing ? 'start' : 'stop'}"/></direction-type></direction>`;
    state.letRing = beat.isLetRing;
  }
  if (beat.isPalmMute !== state.palmMute) {
    xml += `<direction placement="above"><direction-type><words>P.M.</words></direction-type><direction-type><dashes type="${beat.isPalmMute ? 'start' : 'stop'}"/></direction-type></direction>`;
    state.palmMute = beat.isPalmMute;
  }
  if (beat.dynamics !== state.dynamics) {
    xml += `<direction placement="above"><direction-type><dynamics><${model.DynamicValue[beat.dynamics].toLowerCase()}/></dynamics></direction-type></direction>`;
    state.dynamics = beat.dynamics;
  }
  if (beat.hasWhammyBar) dropped.add('tremolo bar movements not imported');
  if (beat.slap || beat.pop) dropped.add('slap and pop marks not imported');
  if (beat.crescendo !== model.CrescendoType.None) dropped.add('crescendo and decrescendo wedges not imported');
  if (beat.golpe !== model.GolpeType.None) dropped.add('golpe marks not imported');
  const ticks = Math.round(beat.playbackDuration);
  if (!beat.notes.length) {
    if (beat.pickStroke !== model.PickStroke.None) dropped.add('pick strokes on rests not imported');
    return `${xml}<note><rest/><duration>${ticks}</duration><voice>${voice}</voice>${typeXml(beat, ticks)}<staff>1</staff></note>`;
  }
  beat.notes.forEach((note, index) => {
    const lead = index ? '<chord/>' : '';
    const timing = `<duration>${ticks}</duration>${typeXml(beat, ticks)}`;
    const lyrics = index === 0 ? (beat.lyrics ?? []).map((text, line) => `<lyric number="${line + 1}"><text>${escape(text)}</text></lyric>`).join('') : '';
    xml += noteXml(note, beat, staff, voice, state, dropped, lead, timing, lyrics);
  });
  return xml;
}

// Repeat endings as MusicXML numbers, e.g. "1,2" for a bitmask of first and second endings.
function endingNumbers(mask: number): string {
  return Array.from({ length: 8 }, (_, bit) => bit + 1).filter(bit => (mask >> (bit - 1)) & 1).join(',');
}

// The measure's attributes: divisions, key, time and the TAB staff with its tuning and capo.
// A measure's key is read from its bar on the staff (alphaTab's MasterBar key is deprecated); a missing bar is C major.
const keyOf = (bar: model.Bar | undefined) => `${bar?.keySignature ?? 0}:${bar?.keySignatureType ?? model.KeySignatureType.Major}`;

function attributesXml(masterBar: model.MasterBar, bar: model.Bar | undefined, staff: model.Staff, first: boolean): string {
  const mode = bar?.keySignatureType === model.KeySignatureType.Minor ? '<mode>minor</mode>' : '';
  const key = `<key><fifths>${bar?.keySignature ?? 0}</fifths>${mode}</key>`;
  const time = masterBar.timeSignatureCommon
    ? `<time symbol="common"><beats>${masterBar.timeSignatureNumerator}</beats><beat-type>${masterBar.timeSignatureDenominator}</beat-type></time>`
    : `<time><beats>${masterBar.timeSignatureNumerator}</beats><beat-type>${masterBar.timeSignatureDenominator}</beat-type></time>`;
  if (!first) return `<attributes>${key}${time}</attributes>`;
  const count = staff.tuning.length;
  const tuning = Array.from({ length: count }, (_, index) => {
    const line = index + 1;
    return `<staff-tuning line="${line}">${pitchTuningXml(staff.tuning[count - line])}</staff-tuning>`;
  }).join('');
  const capo = staff.capo > 0 ? `<capo>${staff.capo}</capo>` : '';
  return `<attributes><divisions>${DIVISIONS}</divisions>${key}${time}<clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>${count}</staff-lines>${tuning}${capo}</staff-details></attributes>`;
}

function pitchTuningXml(midi: number): string {
  const [step, alter] = PITCH_CLASSES[((midi % 12) + 12) % 12];
  return `<tuning-step>${step}</tuning-step>${alter ? `<tuning-alter>${alter}</tuning-alter>` : ''}<tuning-octave>${Math.floor(midi / 12) - 1}</tuning-octave>`;
}

// One measure of one part. Measure-level marks come before the voices; the
// voices follow, each returning to the measure's start with a backup.
function measureXml(index: number, bars: model.MasterBar[], staff: model.Staff, state: PartState, dropped: Dropped, tempo: number): string {
  const masterBar = bars[index];
  const previous = bars[index - 1];
  const next = bars[index + 1];
  const barTicks = Math.round(masterBar.calculateDuration());
  let xml = '';
  const attributesChanged = index === 0 || keyOf(staff.bars[index]) !== keyOf(staff.bars[index - 1])
    || previous.timeSignatureNumerator !== masterBar.timeSignatureNumerator
    || previous.timeSignatureDenominator !== masterBar.timeSignatureDenominator || previous.timeSignatureCommon !== masterBar.timeSignatureCommon;
  if (attributesChanged) xml += attributesXml(masterBar, staff.bars[index], staff, index === 0);
  if (index === 0 && masterBar.tempoAutomations.length === 0) xml += tempoXml(tempo, 0);
  for (const automation of masterBar.tempoAutomations) xml += tempoXml(automation.value, Math.round(automation.ratioPosition * barTicks));
  if (masterBar.section) xml += `<direction placement="above"><direction-type><rehearsal>${escape(masterBar.section.marker)}</rehearsal></direction-type></direction>`;
  if (masterBar.isRepeatStart || (masterBar.alternateEndings && masterBar.alternateEndings !== previous?.alternateEndings)) {
    xml += '<barline location="left">';
    if (masterBar.isRepeatStart) xml += '<bar-style>heavy-light</bar-style><repeat direction="forward"/>';
    if (masterBar.alternateEndings && masterBar.alternateEndings !== previous?.alternateEndings) xml += `<ending number="${endingNumbers(masterBar.alternateEndings)}" type="start"/>`;
    xml += '</barline>';
  }
  // Each attribute once: two jumps may name the same target (a D.C. and a D.C. al Fine both carry dacapo).
  const sounds = new Set<string>();
  for (const direction of masterBar.directions ?? []) {
    const sound = JUMP_SOUNDS.get(direction);
    if (sound) for (const attribute of sound.split(' ')) sounds.add(attribute);
    else if (direction === model.Direction.TargetSegno) xml += '<direction placement="above"><direction-type><segno/></direction-type></direction>';
    else if (direction === model.Direction.TargetCoda) xml += '<direction placement="above"><direction-type><coda/></direction-type></direction>';
    else dropped.add('repeat and jump markings (segno, D.S. variants) not imported');
  }
  if (sounds.size) xml += `<sound ${[...sounds].join(' ')}/>`;
  if (masterBar.fermata?.size) dropped.add('fermatas not imported');
  if (staff.bars[index]?.sustainPedals.length) dropped.add('pedal markings not imported');
  const voices = (staff.bars[index]?.voices ?? []).filter(voice => voice.beats.length > 0);
  if (!voices.length) {
    xml += restsXml(barTicks, 1);
  } else {
    let end = 0;
    voices.forEach((voice, position) => {
      if (position > 0) xml += `<backup><duration>${end}</duration></backup>`;
      const result = voiceXml(voice, voice.index + 1, staff, state, dropped, index === 0);
      xml += result.xml;
      end = result.end;
    });
  }
  // Graces before the next measure's first beat (alphaTab places them before that beat).
  for (const voice of staff.bars[index + 1]?.voices ?? []) for (const beat of voice.beats) {
    if (beat.graceType !== model.GraceType.None && beat.playbackStart < 0) beat.notes.forEach((note, i) => { xml += noteXml(note, beat, staff, voice.index + 1, state, dropped, i ? '<grace/><chord/>' : '<grace/>', '', ''); });
  }
  const endNumber = masterBar.alternateEndings && masterBar.alternateEndings !== next?.alternateEndings;
  const rightBar = [
    masterBar.isRepeatEnd ? '<bar-style>light-heavy</bar-style>' : masterBar.isDoubleBar ? '<bar-style>light-light</bar-style>' : '',
    endNumber ? `<ending number="${endingNumbers(masterBar.alternateEndings)}" type="stop"/>` : '',
    masterBar.isRepeatEnd ? `<repeat direction="backward" times="${masterBar.repeatCount}"/>` : '',
  ].join('');
  if (rightBar) xml += `<barline location="right">${rightBar}</barline>`;
  return `<measure number="${index + 1}">${xml}</measure>`;
}

function tempoXml(bpm: number, offset: number): string {
  const value = Math.max(1, Math.round(bpm));
  const position = offset > 0 ? `<offset>${offset}</offset>` : '';
  return `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${value}</per-minute></metronome></direction-type>${position}<sound tempo="${value}"/></direction>`;
}

// A drum track as the tablature a TEF drum part is: one lane per drum, the lanes' tunings the drums' keys, and each hit
// on its drum's lane at fret 0, so the hit's pitch is its key. The lanes are the drums in the track, highest on the top line.
// alphaTab's notes are read through views that keep their other marks; the track itself is not changed.
function drumStaffView(track: model.Track, dropped: Dropped): model.Staff | null {
  const staff = track.staves[0];
  const hits = staff.bars.flatMap(bar => bar.voices.flatMap(voice => voice.beats.flatMap(beat => beat.notes)));
  const keys = [...new Set(hits.map(note => note.percussionArticulation).filter(key => key >= 0))].sort((a, b) => b - a);
  if (!keys.length) return null;
  const unnamed = hits.filter(note => note.percussionArticulation < 0).length;
  if (unnamed) dropped.add('drum hits with no drum sound not imported', unnamed);
  const hit = (note: model.Note): model.Note[] => note.percussionArticulation < 0 ? [] : [Object.assign(Object.create(note), { string: keys.indexOf(note.percussionArticulation) + 1, fret: 0 })];
  const beatView = (beat: model.Beat) => Object.assign(Object.create(beat), { notes: beat.notes.flatMap(hit) });
  const voiceView = (voice: model.Voice) => Object.assign(Object.create(voice), { beats: voice.beats.map(beatView) });
  const barView = (bar: model.Bar) => Object.assign(Object.create(bar), { voices: bar.voices.map(voiceView) });
  // alphaTab's string n has tuning index count - n, so the lanes are reversed.
  return Object.assign(Object.create(staff), { bars: staff.bars.map(barView), stringTuning: { tunings: [...keys].reverse() }, capo: 0 }) as model.Staff;
}

// The tablature tracks in part order: the five-string banjo first, then the rest in the file's order.
function tablatureTracks(score: model.Score, dropped: Dropped): { track: model.Track; staff: model.Staff; drum: boolean }[] {
  const tracks: { track: model.Track; staff: model.Staff; banjo: boolean; drum: boolean }[] = [];
  for (const track of score.tracks) {
    if (track.isPercussion) {
      const staff = drumStaffView(track, dropped);
      if (staff) tracks.push({ track, staff, banjo: false, drum: true });
      else dropped.add('percussion tracks with no drum hits not imported');
      continue;
    }
    const staff = track.staves.find(candidate => candidate.tuning.length > 0);
    if (!staff) { dropped.add('tracks with no tablature not imported'); continue; }
    if (track.staves.length > 1) dropped.add('additional staves of a track not imported');
    tracks.push({ track, staff, banjo: staff.tuning.length === 5, drum: false });
  }
  return [...tracks.filter(entry => entry.banjo), ...tracks.filter(entry => !entry.banjo)];
}

// MIDI channels run 1 to 16 without channel 10, which is General MIDI's drums; a drum part is on channel 10.
function partListXml(parts: { track: model.Track; drum: boolean }[]): string {
  let next = 1;
  return parts.map(({ track, drum }, index) => {
    const id = `P${index + 1}`;
    const name = escape(track.name.trim() || 'Banjo');
    let channel = 10;
    if (!drum) {
      if (next === 10) next++;
      channel = next++;
    }
    return `<score-part id="${id}"><part-name>${name}</part-name><score-instrument id="${id}-I1"><instrument-name>${name}</instrument-name></score-instrument>`
      + `<midi-instrument id="${id}-I1"><midi-channel>${channel}</midi-channel><midi-bank>${track.playbackInfo.bank + 1}</midi-bank><midi-program>${track.playbackInfo.program + 1}</midi-program></midi-instrument></score-part>`;
  }).join('');
}

// Converts a loaded alphaTab score to partwise MusicXML, with the warnings for what was left out.
export function guitarProToMusicXml(score: model.Score): GuitarProConversion {
  const dropped = new Dropped();
  const parts = tablatureTracks(score, dropped);
  if (!parts.length) throw new Error('This file does not contain tablature with explicit tuning.');
  const bars = score.masterBars;
  const tempo = bars[0].tempoAutomations[0]?.value ?? score.tempo;
  const partsXml = parts.map(({ staff }, index) => {
    const state: PartState = { letRing: false, palmMute: false, dynamics: null, slides: new Set(), legato: legatoMarks(staff, dropped) };
    const measures = bars.map((_, measure) => measureXml(measure, bars, staff, state, dropped, tempo)).join('');
    return `<part id="P${index + 1}">${measures}</part>`;
  }).join('');
  const title = escape(score.title.trim());
  const subtitle = score.subTitle.trim() ? `<credit page="1"><credit-type>subtitle</credit-type><credit-words>${escape(score.subTitle.trim())}</credit-words></credit>` : '';
  // Credits: Music by is the composer (Artist when there is no Music by), Tabbed by the arranger, Words by the lyricist,
  // and copyright the rights. Playtab's Score settings hold the composer and arranger; the words and notices go in the
  // TEF comment, with the credits as TablEdit writes them, so a TEF export keeps them.
  const music = score.music.trim();
  const artist = score.artist.trim();
  const composer = music || artist;
  const arranger = score.tab.trim();
  const lyricist = score.words.trim();
  const copyright = score.copyright.trim();
  const notices = score.notices.trim();
  const comment = [composer && `Composer: ${composer}`, arranger && `Arranged by: ${arranger}`, lyricist && `Words by: ${lyricist}`,
    music && artist && `Artist: ${artist}`, notices]
    .filter(Boolean).join('\r\n');
  const extraMetadata = [
    score.album.trim() && `<miscellaneous-field name="playtab-gp-album">${escape(score.album.trim())}</miscellaneous-field>`,
    score.instructions.trim() && `<miscellaneous-field name="playtab-gp-instructions">${escape(score.instructions.trim())}</miscellaneous-field>`,
  ].filter(Boolean).join('');
  const creators = [['composer', composer], ['arranger', arranger], ['lyricist', lyricist]]
    .filter(([, value]) => value).map(([type, value]) => `<creator type="${type}">${escape(value)}</creator>`).join('');
  const rights = copyright ? `<rights>${escape(copyright)}</rights>` : '';
  const miscellaneousFields = `${comment ? `<miscellaneous-field name="playtab-tef-comment">${escape(comment)}</miscellaneous-field>` : ''}${extraMetadata}`;
  const miscellaneous = miscellaneousFields ? `<miscellaneous>${miscellaneousFields}</miscellaneous>` : '';
  const identification = creators || rights || miscellaneous ? `<identification>${creators}${rights}${miscellaneous}</identification>` : '';
  const musicxml = `<?xml version="1.0" encoding="utf-8"?><score-partwise version="4.0">${title ? `<work><work-title>${title}</work-title></work>` : ''}${subtitle}${identification}`
    + `<part-list>${partListXml(parts)}</part-list>${partsXml}</score-partwise>`;
  return { musicxml, warnings: dropped.messages() };
}

// Reads the bytes of a Guitar Pro file and converts it.
export function readGuitarPro(bytes: Uint8Array): GuitarProConversion {
  let score: model.Score;
  try {
    score = importer.ScoreLoader.loadScoreFromBytes(bytes, new Settings());
  } catch {
    throw new Error('Could not read this Guitar Pro file.');
  }
  return guitarProToMusicXml(score);
}
