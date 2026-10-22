// Writes synthetic Guitar Pro 1 and 2 files for the tests. Nothing private is written here.

export type Effect = { kind: number; bend?: number };
export type NoteSpec = { bit: number; fret: number; dynamic?: number; effect?: Effect; grace?: boolean };
export type BeatSpec = {
  duration?: number; dotted?: boolean; tuplet?: boolean; rest?: boolean; tie?: boolean; text?: string;
  chord?: { name: string; first?: number; frets?: number[] } | 'old';
  beatEffect?: Effect; mix?: { flags: number; tempo?: number }; stroke?: boolean; notes?: NoteSpec[];
};
export type BarSpec = { numerator?: number; denominator?: number; repeatOpen?: boolean; repeatClose?: number; alternative?: number; voices?: BeatSpec[][]; beatCount?: number };
export type TrackSpec = { strings?: number[]; rawStringCount?: number; program?: number; name?: string; offset?: number };
export type FileSpec = { version?: string; title?: string; rawTitleLength?: number; author?: string; copyright?: string; tempo?: number; key?: number; tracks?: TrackSpec[]; rawBarCount?: number; bars: BarSpec[] };

export const BANJO = [62, 59, 55, 50, 67];
// The bend byte a bend of `semitones` is written as, and read back from.
const bendByte = (semitones: number) => (semitones + 26) * 8;

class Bytes {
  private readonly data: number[] = [];
  byte(...values: number[]) { this.data.push(...values.map(value => value & 0xff)); }
  int(value: number) { this.byte(value, value >> 8, value >> 16, value >> 24); }
  text(value: string) { for (const char of value) this.data.push(char.charCodeAt(0)); }
  shortText(value: string) { this.byte(value.length); this.text(value); }
  sizedText(value: string, length = value.length) { this.byte(value.length + 1, length); this.text(value); }
  array(): Uint8Array { return Uint8Array.from(this.data); }
}

function encodeBend(out: Bytes, semitones: number) {
  out.byte(0, 0, 0, 0, 0, 0, bendByte(semitones), 0);
}

function encodeBeat(out: Bytes, beat: BeatSpec, gp2: boolean) {
  const notes = beat.notes ?? [];
  out.int(0);
  out.byte(beat.duration ?? 0);
  const flags = (beat.dotted ? 0x10 : 0) | (beat.tuplet ? 0x20 : 0) | (beat.beatEffect ? 0x04 : 0) | (beat.chord ? 0x02 : 0) | (beat.text ? 0x01 : 0) | (beat.tie ? 0x40 : 0) | (beat.rest ? 0x08 : 0);
  if (gp2) out.byte(flags, (beat.mix ? 0x02 : 0) | (beat.stroke ? 0x01 : 0));
  else out.byte(flags);
  if (beat.mix) {
    out.byte(beat.mix.flags);
    if (beat.mix.flags & 0x20) {
      out.int(beat.mix.tempo ?? 120);
      out.byte(0);
    }
    if (beat.mix.flags & 0x10) out.byte(0, 0);
    if (beat.mix.flags & 0x08) out.byte(0, 0);
    if (beat.mix.flags & 0x04) out.byte(0, 0);
    if (beat.mix.flags & 0x02) out.byte(0, 0);
    if (beat.mix.flags & 0x01) out.byte(0);
  }
  if (beat.stroke) out.byte(1, 2);
  if (beat.tuplet) out.byte(3);
  if (beat.beatEffect) {
    out.byte(beat.beatEffect.kind);
    if (beat.beatEffect.kind === 3) encodeBend(out, beat.beatEffect.bend ?? 1);
  }
  if (beat.chord === 'old') out.sizedText('old');
  else if (beat.chord) {
    out.shortText(beat.chord.name);
    out.byte(0);
    if (!beat.chord.first) {
      out.int(12);
      out.int(0);
    } else {
      out.int(3);
      out.text('x'.repeat(32));
      out.int(beat.chord.first);
      for (const fret of beat.chord.frets ?? [0, 0, 0, 0, 0, 0]) out.int(fret);
    }
  }
  if (beat.text) out.shortText(beat.text);
  if (!beat.tie && !beat.rest) {
    let strings = 0;
    let effects = 0;
    let grace = 0;
    for (const note of notes) {
      strings |= 1 << note.bit;
      if (note.effect) effects |= 1 << note.bit;
      if (note.grace) grace |= 1 << note.bit;
    }
    out.byte(strings, effects);
    if (gp2) out.byte(grace);
    for (let bit = 5; bit >= 0; bit--) {
      const note = notes.find(candidate => candidate.bit === bit);
      if (note) {
        out.byte(note.fret);
        if (gp2) out.byte(note.dynamic ?? 0);
        if (note.effect) {
          out.byte(note.effect.kind);
          if (note.effect.kind === 5 || note.effect.kind === 6) encodeBend(out, note.effect.bend ?? 3);
        }
      }
      if (grace & (1 << bit)) out.byte(9, 9, 9);
    }
  }
}

// Writes a file in the layout the reader follows: the header, the tracks, then the bars.
export function encode(spec: FileSpec): Uint8Array {
  const version = spec.version ?? 'FICHIER GUITARE PRO v1.04';
  const gp2 = version.startsWith('FICHIER GUITAR PRO v2');
  const code = gp2 ? 4 : Number(/\.0(\d)$/.exec(version)?.[1] ?? 0);
  const extended = gp2 || code > 2;
  const out = new Bytes();
  out.byte(version.length);
  out.text(version.padEnd(30, '\0'));
  const title = spec.title ?? 'Synthetic';
  out.sizedText(title, spec.rawTitleLength ?? title.length);
  out.sizedText(spec.author ?? 'Tester');
  out.sizedText(spec.copyright ?? '');
  out.int(spec.tempo ?? 120);
  out.int(0);
  if (extended) out.int(spec.key ?? 0);
  const trackCount = extended ? 8 : 1;
  const tracks = Array.from({ length: trackCount }, (_, index) => {
    const track = spec.tracks?.[index] ?? {};
    return { ...track, strings: track.strings ?? (index === 0 ? BANJO : BANJO.slice(0, 4)) };
  });
  for (const track of tracks) {
    if (gp2 || code > 1) {
      out.int(track.rawStringCount ?? track.strings.length);
      for (const value of track.strings) out.int(value);
    } else {
      for (const value of [...track.strings, 40, 45, 50, 55, 60, 65].slice(0, 6)) out.int(value);
    }
  }
  out.int(spec.rawBarCount ?? spec.bars.length);
  for (const track of tracks) {
    out.int(track.program ?? 105);
    if (extended) {
      out.int(22);
      out.sizedText(track.name ?? 'Banjo');
      out.byte(0);
      out.int(100);
      out.int(64);
      out.int(0);
      out.int(0);
      out.int(track.offset ?? 0);
    }
  }
  if (extended) out.byte(0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  for (const bar of spec.bars) {
    out.byte(bar.numerator ?? 4, bar.denominator ?? 4);
    out.byte(0, 0, 0, 0, 0, 0);
    const voices = bar.voices ?? tracks.map(() => []);
    for (let index = 0; index < trackCount; index++) {
      out.byte(0, 0, bar.beatCount ?? voices[index]?.length ?? 0);
      out.byte(0, 0, 0, 0, 0, 0, 0, 0, 0);
    }
    out.byte(0, 0);
    const flags = (bar.repeatOpen ? 1 : 0) | (bar.repeatClose !== undefined ? 2 : 0) | (bar.alternative !== undefined ? 4 : 0);
    out.byte(flags);
    if (bar.repeatClose !== undefined) out.byte(bar.repeatClose);
    if (bar.alternative !== undefined) out.byte(bar.alternative);
    for (let index = 0; index < trackCount; index++) for (const beat of voices[index] ?? []) encodeBeat(out, beat, gp2);
  }
  out.int(0);
  return out.array();
}

export const note = (bit: number, fret: number, extra: Partial<NoteSpec> = {}): NoteSpec => ({ bit, fret, ...extra });
