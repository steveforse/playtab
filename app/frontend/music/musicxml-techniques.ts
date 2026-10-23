import { Settings, model } from '@coderline/alphatab';
import type { SilentNote } from './silentPlayback';
import type { NeckNote } from './editor/tuning';
import { originDocument, readSourceDocument } from './xml-cache';

type Marker = { part: number; bar: number; tick: number; staff: number; voice: string; string: number; fret: number; ghost?: boolean; grace?: boolean; kind: string; type: string; number: string };
type PlaytabBeat = model.Beat & { playtabFingerings?: string[]; playtabBaseText?: string };
const children = (node: Element) => Array.from(node.childNodes).filter((n): n is Element => n.nodeType === 1);
const child = (node: Element, name: string) => {
  const nodes = node.childNodes;
  for (let index = 0; index < nodes.length; index++) {
    const candidate = nodes[index];
    if (candidate.nodeType === 1 && (candidate as Element).localName === name) return candidate as Element;
  }
  return undefined;
};
const value = (node: Element, name: string) => child(node, name)?.textContent ?? '';

// alphaTab 1.8.4 treats stop markers as starts and resolves techniques before
// imported string lookup tables are ready. Read explicit pairs separately.
export function extractTechniques(source: string) {
  const shared = readSourceDocument(source);
  if (shared.getElementsByTagName('parsererror').length) throw new Error('Invalid MusicXML.');
  const lyricsField = Array.from(shared.getElementsByTagName('miscellaneous-field'))
    .find(field => field.getAttribute('name') === 'playtab-lyrics');
  const lyricsSection = lyricsField?.textContent?.replaceAll('\0', '').replace(/^\s*(?:LYRICS\s*&\s*CHORDS|CHORDS\s*&\s*LYRICS)\s*\r?\n?/i, '').trimEnd() || null;
  const markers: Marker[] = [];
  const paletteMarks: PaletteMark[] = [];
  const gradualTempos: GradualTempo[] = [];
  const parts = children(shared.documentElement).filter(n => n.localName === 'part');
  if (!parts.length) throw new Error('MusicXML has no part.');
  const origin = originDocument(shared);
  const originParts = origin ? children(origin.documentElement).filter(n => n.localName === 'part') : [];
  const removals: { part: number; bar: number; marks: [number, number][] }[] = [];
  // Each part's marks are kept for its own track.
  parts.forEach((part, partIndex) => {
    const originMeasures = originParts[partIndex] ? children(originParts[partIndex]).filter(n => n.localName === 'measure') : [];
    let divisions = 1;
    children(part).filter(n => n.localName === 'measure').forEach((measure, bar) => {
      const marks = measureMarks(measure, divisions, originMeasures[bar]);
      markers.push(...marks.markers.map(marker => ({ ...marker, part: partIndex, bar })));
      paletteMarks.push(...marks.paletteMarks.map(mark => ({ ...mark, bar })));
      gradualTempos.push(...marks.gradualTempos.map(tempo => ({ ...tempo, bar })));
      if (marks.removals.length) removals.push({ part: partIndex, bar, marks: marks.removals });
      divisions = marks.divisions;
    });
  });
  if (!removals.length) return { source, markers, lyricsSection, paletteMarks, gradualTempos };
  // alphaTab reads a copy without the marks read here.
  const doc = shared.cloneNode(true) as Document;
  const copiedMeasures = children(doc.documentElement).filter(n => n.localName === 'part')
    .map(part => children(part).filter(n => n.localName === 'measure'));
  for (const { part, bar, marks } of removals) {
    const items = children(copiedMeasures[part][bar]);
    const technicals = new Map<number, { technical: Element; tags: Element[] }>();
    for (const [position, index] of marks) {
      if (!technicals.has(position)) {
        const technical = child(child(items[position], 'notations')!, 'technical')!;
        technicals.set(position, { technical, tags: children(technical) });
      }
      const { technical, tags } = technicals.get(position)!;
      technical.removeChild(tags[index]);
    }
  }
  return { source: new XMLSerializer().serializeToString(doc), markers, lyricsSection, paletteMarks, gradualTempos };
}

type MeasureMarks = { markers: Omit<Marker, 'part' | 'bar'>[]; paletteMarks: Omit<PaletteMark, 'bar'>[]; gradualTempos: Omit<GradualTempo, 'bar'>[];
  removals: [number, number][]; divisions: number };
// Shared documents never change: a measure's marks are kept, and an edited
// copy reuses those of measures it did not change.
const measureMarkStore = new WeakMap<Element, { divisions: number; marks: MeasureMarks }>();

// A measure's technique marks, read without changing it: each removal is a
// note (by its position among the measure's elements) and the mark's
// position among the note's technical elements.
function measureMarks(measure: Element, startDivisions: number, previous?: Element): MeasureMarks {
  const known = measureMarkStore.get(measure);
  if (known && known.divisions === startDivisions) return known.marks;
  const reused = previous && measureMarkStore.get(previous);
  if (reused && reused.divisions === startDivisions && previous!.isEqualNode(measure)) {
    measureMarkStore.set(measure, reused);
    return reused.marks;
  }
  const markers: MeasureMarks['markers'] = [];
  const paletteMarks: MeasureMarks['paletteMarks'] = [];
  const gradualTempos: MeasureMarks['gradualTempos'] = [];
  const removals: [number, number][] = [];
  let divisions = startDivisions;
  let tick = 0, previousTick = 0;
  for (const [position, item] of children(measure).entries()) {
    if (item.localName === 'attributes') divisions = Number(value(item, 'divisions')) || divisions;
    if (item.localName === 'direction' && Number(item.getAttribute('data-playtab-tempo-duration')) > 0) {
      const bpm = Number(child(item, 'sound')?.getAttribute('tempo')) || Number(item.getElementsByTagName('per-minute')[0]?.textContent);
      if (bpm > 0) gradualTempos.push({ tick: tick + Number(value(item, 'offset') || 0) * 960 / divisions, bpm, quarters: Number(item.getAttribute('data-playtab-tempo-duration')) });
    }
    if (item.localName === 'direction') {
      const kind = paletteMarkKind(child(item, 'direction-type') && value(child(item, 'direction-type')!, 'other-direction'));
      // Palette marks carry an absolute offset from the start of the measure.
      if (kind) paletteMarks.push({ tick: Number(value(item, 'offset') || 0) * 960 / divisions, ...kind });
    }
    if (item.localName === 'backup') tick -= Number(value(item, 'duration')) * 960 / divisions;
    if (item.localName === 'forward') tick += Number(value(item, 'duration')) * 960 / divisions;
    if (item.localName !== 'note') continue;
    const onset = child(item, 'chord') ? previousTick : tick;
    if (!child(item, 'chord')) {
      previousTick = onset;
      tick += Number(value(item, 'duration')) * 960 / divisions;
    }
    const technical = child(item, 'notations') && child(child(item, 'notations')!, 'technical');
    if (!technical) continue;
    // An x notehead is a dead note (TablEdit, PDF and Guitar Pro exports all
    // write it); alphaTab's MusicXML import keeps only the notehead's shape.
    if (child(item, 'notehead')?.textContent === 'x') {
      markers.push({ tick: onset, staff: Number(value(item, 'staff') || 1) - 1, voice: value(item, 'voice') || '1',
        string: Number(value(technical, 'string')), fret: Number(value(technical, 'fret')),
        ghost: false, grace: Boolean(child(item, 'grace')), kind: 'dead', type: '', number: '' });
    }
    // A lone plain <bend> is Playtab's canonical Bend: reach the target by
    // the note midpoint and hold it. alphaTab would otherwise rise linearly
    // across the whole note. Bend-and-release pairs already import exactly.
    const technicalChildren = children(technical);
    const bends = technicalChildren.filter(tag => tag.localName === 'bend');
    let removedBend: Element | undefined;
    const bendAlter = bends.length === 1 && !bends[0].attributes.length && children(bends[0]).length === 1
      ? Number(value(bends[0], 'bend-alter')) : NaN;
    if ([0.5, 1, 2, 3, 4].includes(bendAlter)) {
      markers.push({ tick: onset, staff: Number(value(item, 'staff') || 1) - 1, voice: value(item, 'voice') || '1',
        string: Number(value(technical, 'string')), fret: Number(value(technical, 'fret')),
        ghost: child(item, 'notehead')?.getAttribute('parentheses') === 'yes', grace: Boolean(child(item, 'grace')),
        kind: 'playtab-bend', type: '', number: String(bendAlter) });
      removals.push([position, technicalChildren.indexOf(bends[0])]);
      removedBend = bends[0];
    }
    for (const tag of technicalChildren) {
      if (tag === removedBend) continue;
      let kind = tag.localName;
      const annotation = tag.textContent || '';
      let number = tag.localName === 'fingering' ? annotation.trim() : tag.getAttribute('number') || '1';
      if (tag.localName === 'pluck') {
        number = annotation.trim();
        if (!/^(?:[TIMRP]|[pimace])$/.test(number)) continue;
        kind = 'pluck';
      } else if (tag.localName === 'other-technical') {
        const unresolved = annotation.match(/(?:Unresolved TEF fingering annotation code|TEF fingering code)\s+(\d+)/i);
        // TablEdit's thumb stroke (stroke 1) is drawn as the thumb's T.
        const thumb = annotation.match(/TEF (?:fingering\s+T(?:humb)?|stroke 1)$/i);
        const rightHand = annotation.match(/TEF fingering\s+([IMRPAC])$/i);
        const pdfRightHand = annotation.match(/TEF right-hand fingering\s+([mpt])$/i);
        const pdfStrum = annotation.match(/TEF strum\s+(up|down)$/i);
        const rake = annotation.match(/TEF rake/i);
        const checkFret = annotation.trim() === 'Playtab check fret';
        const silent = annotation.trim() === 'Playtab silent';
        const belowFifthCapo = /^TEF below fifth capo \d+$/.test(annotation.trim());
        const printedTechnique = annotation.match(/TEF (slide|bend)\s+(.+)/i);
        const slideOut = annotation.match(/^Playtab slide out (up|down)$/i);
        if (checkFret) {
          kind = 'check-fret';
          number = '';
        } else if (silent) {
          kind = 'silent';
          number = '';
        } else if (belowFifthCapo) {
          kind = 'fifth-neck';
          number = '';
        } else if (rake) {
          kind = 'rake';
          number = 'R';
        } else if (pdfStrum) {
          kind = 'tef-strum';
          number = pdfStrum[1].toLowerCase();
        } else if (slideOut) {
          kind = 'playtab-slide-out';
          number = slideOut[1].toLowerCase();
        } else if (printedTechnique) {
          kind = `tef-${printedTechnique[1].toLowerCase()}`;
          number = printedTechnique[2].trim();
        } else {
          if (!unresolved && !thumb && !rightHand && !pdfRightHand) continue;
          kind = pdfRightHand ? 'tef-right-hand' : 'tef-fingering';
          number = unresolved?.[1] ?? (thumb ? 'T' : rightHand ? rightHand[1].toUpperCase() : pdfRightHand![1].toLowerCase());
        }
      }
      if (kind !== 'hammer-on' && kind !== 'pull-off' && kind !== 'fingering' && kind !== 'tef-fingering' && kind !== 'tef-right-hand' && kind !== 'pluck' && kind !== 'rake' && kind !== 'check-fret' && kind !== 'silent' && kind !== 'fifth-neck' && kind !== 'tef-strum' && kind !== 'tef-slide' && kind !== 'tef-bend' && kind !== 'playtab-slide-out') continue;
      markers.push({ tick: onset, staff: Number(value(item, 'staff') || 1) - 1, voice: value(item, 'voice') || '1',
        string: Number(value(technical, 'string')), fret: Number(value(technical, 'fret')),
        ghost: child(item, 'notehead')?.getAttribute('parentheses') === 'yes', grace: Boolean(child(item, 'grace')),
        kind, type: tag.getAttribute('type') || '', number });
      removals.push([position, technicalChildren.indexOf(tag)]);
    }
  }
  const marks = { markers, paletteMarks, gradualTempos, removals, divisions };
  measureMarkStore.set(measure, { divisions: startDivisions, marks });
  return marks;
}

type GradualTempo = { bar: number; tick: number; bpm: number; quarters: number };

// A tempo change spread over some quarter notes (TablEdit's tempo Duration)
// plays as a ramp: alphaTab has no gradual tempo, so the change becomes a
// step every sixteenth from the tempo before it, shown as accel./rit. where
// it starts and as the new tempo where it arrives.
export function applyGradualTempos(score: model.Score, changes: GradualTempo[]) {
  const bars = score.masterBars;
  const absolute = (bar: model.MasterBar, automation: model.Automation) => bar.start + automation.ratioPosition * bar.calculateDuration();
  for (const change of changes) {
    const bar = bars[change.bar];
    if (!bar) continue;
    const start = bar.start + change.tick;
    // alphaTab reads a direction's <offset> as its own ticks rather than
    // divisions, so the change is matched by tempo, nearest to its onset.
    const planned = bar.tempoAutomations.filter(item => Math.round(item.value) === Math.round(change.bpm))
      .sort((left, right) => Math.abs(absolute(bar, left) - start) - Math.abs(absolute(bar, right) - start))[0];
    if (!planned) continue;
    bar.tempoAutomations.splice(bar.tempoAutomations.indexOf(planned), 1);
    const before = bars.flatMap(item => item.tempoAutomations.map(automation => ({ at: absolute(item, automation), value: automation.value })))
      .filter(item => item.at <= start).sort((left, right) => left.at - right.at).at(-1)?.value ?? score.tempo;
    const steps = Math.max(1, Math.round(change.quarters * 4));
    const length = change.quarters * 960;
    for (let step = 0; step <= steps; step++) {
      const at = start + length * step / steps;
      const host = [...bars].reverse().find(item => item.start <= at) ?? bar;
      const ratio = Math.min(1, (at - host.start) / host.calculateDuration());
      const value = Math.round(before + (change.bpm - before) * step / steps);
      const automation = model.Automation.buildTempoAutomation(false, ratio, value, 2, step === 0 || step === steps);
      if (step === 0) automation.text = change.bpm >= before ? 'accel.' : 'rit.';
      host.tempoAutomations.push(automation);
      host.tempoAutomations.sort((left, right) => left.ratioPosition - right.ratioPosition);
    }
  }
}

type PaletteMark = { bar: number; tick: number; kind: 'fermata' | 'accent' | 'crescendo' | 'character'; text?: string };

// TablEdit palette marks kept by the TEF3 import as "TEF mark <8 bytes>":
// musical sign 0x36 (0x6B fermata, 0x6C inverted fermata), accent 0x37 and
// crescendo marker 0x38, and a special character 0xF5 (byte 2 the
// character). Others (legato controllers, beam breaks) are kept for export
// but not drawn.
function paletteMarkKind(text: string | undefined): Pick<PaletteMark, 'kind' | 'text'> | null {
  const bytes = text?.trim().match(/^TEF mark ((?:[0-9A-F]{2} ){7}[0-9A-F]{2})$/i)?.[1].split(' ').map(byte => parseInt(byte, 16));
  if (!bytes) return null;
  const type = bytes[0] & 0x3F;
  if (bytes[0] === 0xF5 && bytes[1] >= 0x20) return { kind: 'character', text: String.fromCharCode(bytes[1]) };
  if (type === 0x36 && (bytes[1] === 0x6B || bytes[1] === 0x6C)) return { kind: 'fermata' };
  if (type === 0x37) return { kind: 'accent' };
  if (type === 0x38) return { kind: 'crescendo' };
  return null;
}

// Draws each mark on the beat that starts where it sits; a mark on an
// empty position has no beat to carry it.
export function applyPaletteMarks(tab: model.Staff, marks: PaletteMark[]) {
  for (const mark of marks) {
    const beats = tab.bars[mark.bar]?.voices.flatMap(voice => voice.beats)
      .filter(beat => !beat.graceType && Math.abs(beat.playbackStart - mark.tick) < 0.01) ?? [];
    const beat = beats.find(item => item.notes.length) ?? beats[0];
    if (!beat) continue;
    if (mark.kind === 'character') {
      beat.text = [beat.text, mark.text].filter(Boolean).join(' ');
    } else if (mark.kind === 'fermata') {
      const fermata = new model.Fermata();
      fermata.type = model.FermataType.Medium;
      beat.voice.bar.masterBar.addFermata(beat.playbackStart, fermata);
    } else if (mark.kind === 'accent') {
      for (const note of beat.notes) note.accentuated = model.AccentuationType.Normal;
    } else {
      beat.crescendo = model.CrescendoType.Crescendo;
    }
  }
}

// A 5th-string note TablEdit keeps below the 5th-string capo is written at
// its neck fret; it is played from there, like a staff without that capo.
// Marked before anything compares the tablature's pitches.
export function markFifthStringNeckNotes(tab: model.Staff, staffIndex: number, markers: Marker[]) {
  for (const marker of markers) {
    if (marker.kind !== 'fifth-neck' || marker.staff !== staffIndex) continue;
    const notes = (tab.bars[marker.bar]?.voices ?? []).flatMap(voice => voice.beats)
      .filter(beat => !beat.graceType && Math.abs(beat.playbackStart - marker.tick) < 0.01)
      .flatMap(beat => beat.notes).filter(note => note.string === tab.tuning.length + 1 - marker.string && note.fret === marker.fret);
    for (const note of notes) (note as NeckNote).playtabFifthStringNeck = true;
  }
}

// A mark that cannot be attached is skipped and described in the returned
// diagnostics, so one malformed technique never refuses the whole import.
export function applyTechniques(score: model.Score, tab: model.Staff, staffIndex: number, markers: Marker[]): string[] {
  const diagnostics: string[] = [];
  const reject = (marker: Marker, reason: string) => {
    diagnostics.push(`${marker.kind} could not be attached (bar ${marker.bar + 1}, string ${marker.string}, fret ${marker.fret}): ${reason}`);
  };
  // MusicXML assigns string/fret after Beat.addNote; its lookup remains empty.
  for (const bar of tab.bars) for (const voice of bar.voices) for (const beat of voice.beats) {
    beat.noteStringLookup.clear();
    for (const note of beat.notes) if (note.isStringed) beat.noteStringLookup.set(note.string, note);
  }
  const pending = new Map<string, { from: model.Note; marker: Marker }>();
  const silent: model.Note[] = [];
  const spans: { from: model.Note; to: model.Note; label: string; marker: Marker }[] = [];
  const targetKey = (marker: Marker) => [marker.part, marker.bar, marker.tick, marker.staff, marker.voice,
    marker.string, marker.fret, marker.ghost, marker.grace].join(':');
  const handOrder = (marker: Marker) => marker.kind === 'fingering' ? 0
    : marker.kind === 'tef-fingering' || marker.kind === 'tef-right-hand' || marker.kind === 'pluck' ? 2 : 1;
  const relevantMarkers = markers.filter(marker => marker.staff === staffIndex && marker.kind !== 'fifth-neck');
  const markerGroups = new Map<string, Marker[]>();
  for (const marker of relevantMarkers) {
    const key = targetKey(marker);
    const group = markerGroups.get(key) ?? [];
    group.push(marker);
    markerGroups.set(key, group);
  }
  // Hand markings can be toggled in either order. Apply the fretting mark and
  // other beat text before picking labels so the same two rows are composed
  // regardless of the order in which the editor wrote the MusicXML elements.
  for (const group of markerGroups.values()) group.sort((left, right) => handOrder(left) - handOrder(right));
  const remainingByTarget = new Map([...markerGroups].map(([key, group]) => [key, [...group]]));
  const appendFingering = (note: model.Note, label: string) => {
    const beat = note.beat as PlaytabBeat;
    // Keep the beat's own words (such as a section label) and stack picking
    // fingerings above them, so a second fingering never drops the words.
    if (!beat.playtabFingerings) beat.playtabBaseText = beat.text ?? '';
    const fingerings = beat.playtabFingerings ?? [];
    if (!fingerings.includes(label)) fingerings.push(label);
    beat.playtabFingerings = fingerings;
    beat.text = [fingerings.join('\n'), beat.playtabBaseText].filter(Boolean).join('\n');
  };
  const beatsInBar = (bar: number) => tab.bars[bar]?.voices.flatMap(v => v.beats) ?? [];
  for (const original of relevantMarkers) {
    const marker = remainingByTarget.get(targetKey(original))!.shift()!;
    const beats = beatsInBar(marker.bar);
    const normalBeats = beats.filter(b => Math.abs(b.playbackStart - marker.tick) < 0.01);
    // A grace belongs to the ordinary beat at its source time; an
    // end-of-measure (after-)grace has none and forms the bar's trailing group.
    const targetBeats = marker.grace
      ? normalBeats.length ? normalBeats.flatMap(beat => beat.graceGroup?.beats ?? [])
        : beats.filter(beat => beat.graceType && beat.graceGroup && !beat.graceGroup.isComplete)
      : normalBeats;
    const notes = targetBeats.flatMap(b => b.notes)
      .filter(n => n.string === tab.tuning.length + 1 - marker.string && n.fret === marker.fret && (marker.ghost === undefined || n.isGhost === marker.ghost));
    // A dead note is only marked when it is found alone: a mark that cannot be placed is skipped, not an error.
    if (marker.kind === 'dead') {
      if (notes.length === 1) notes[0].isDead = true;
      continue;
    }
    if (notes.length !== 1) {
      reject(marker, notes.length ? `${notes.length} notes match, so none is chosen` : 'no note matches');
      continue;
    }
    const note = notes[0];
    if (marker.kind === 'playtab-bend') {
      const quarterTones = Number(marker.number) * 2;
      note.bendPoints = null;
      [[0, 0], [model.BendPoint.MaxPosition / 2, quarterTones], [model.BendPoint.MaxPosition, quarterTones]]
        .forEach(([offset, amount]) => note.addBendPoint(new model.BendPoint(offset, amount)));
      // An explicit type keeps finish() from reducing the hold to alphaTab's
      // linear two-point Bend; playback then follows these three points.
      note.bendType = model.BendType.Bend;
      continue;
    }
    if (marker.kind === 'fingering' && marker.number.toLowerCase() === 't') {
      // Render one circled text mark, matching the numbered fretting marks.
      // Setting alphaTab's native thumb finger here also draws a plain T.
      note.beat.text = [note.beat.text, 'Ⓣ'].filter(Boolean).join(' ');
      continue;
    }
    if (marker.kind === 'fingering') {
      // MusicXML's numeric fretting-hand fingers are not piano finger numbers.
      const finger = Number(marker.number);
      if (!Number.isInteger(finger) || finger < 1 || finger > 4) {
        reject(marker, 'the preview supports fretting-hand fingers 1–4');
        continue;
      }
      note.leftHandFinger = finger;
      const annotation = ['①', '②', '③', '④'][finger - 1];
      note.beat.text = [note.beat.text, annotation].filter(Boolean).join(' ');
      continue;
    }
    if (marker.kind === 'tef-fingering') {
      if (marker.number === '6' || /^[IMTRPAC]$/.test(marker.number)) {
        const label = marker.number === '6' ? 'T' : marker.number === 'A' ? 'R' : marker.number === 'C' ? 'P' : marker.number;
        appendFingering(note, label);
      }
      else note.beat.text = [note.beat.text, `TEF ${marker.number}`].filter(Boolean).join(' ');
      continue;
    }
    if (marker.kind === 'pluck') {
      appendFingering(note, marker.number);
      continue;
    }
    if (marker.kind === 'tef-right-hand') {
      const label = marker.number === 'm' ? 'M' : 'T';
      appendFingering(note, label);
      continue;
    }
    if (marker.kind === 'rake') {
      note.beat.text = [note.beat.text, 'R'].filter(Boolean).join(' ');
      note.beat.brushType = model.BrushType.ArpeggioDown;
      continue;
    }
    if (marker.kind === 'silent') {
      silent.push(note);
      continue;
    }
    if (marker.kind === 'check-fret') {
      // A scanned fret to review: drawn in red until edited or confirmed.
      note.style = new model.NoteStyle();
      note.style.colors.set(model.NoteSubElement.GuitarTabFretNumber, model.Color.fromJson('#C62828'));
      (note as model.Note & { playtabCheckFret?: boolean }).playtabCheckFret = true;
      continue;
    }
    if (marker.kind === 'playtab-slide-out') {
      note.slideOutType = marker.number === 'up' ? model.SlideOutType.OutUp : model.SlideOutType.OutDown;
      continue;
    }
    if (marker.kind === 'tef-strum') {
      // AlphaTab names brush direction by the stroke gesture; its BrushDown
      // glyph is the one with the arrowhead at the top of the tab stem.
      note.beat.brushType = marker.number === 'up' ? model.BrushType.BrushDown : model.BrushType.BrushUp;
      continue;
    }
    if (marker.kind === 'tef-slide' || marker.kind === 'tef-bend') {
      if (marker.kind === 'tef-slide' && marker.number === '/') {
        note.slideInType = model.SlideInType.IntoFromBelow;
        continue;
      }
      if (marker.kind === 'tef-slide' && marker.number === '\\') {
        note.slideInType = model.SlideInType.IntoFromAbove;
        continue;
      }
      note.beat.text = [note.beat.text, marker.number].filter(Boolean).join(' ');
      (note.beat as model.Beat & { playtabSlideAnnotation?: boolean }).playtabSlideAnnotation = true;
      continue;
    }
    const key = `${marker.voice}:${marker.string}:${marker.kind}:${marker.number}`;
    if (marker.type === 'start') {
      if (pending.has(key)) {
        reject(marker, 'it starts while an earlier one on this string is still open');
        continue;
      }
      pending.set(key, { from: note, marker });
    } else if (marker.type === 'stop') {
      const open = pending.get(key);
      if (!open) {
        reject(marker, 'it has no start');
        continue;
      }
      pending.delete(key);
      const from = open.from;
      let next = from.beat.nextBeat;
      while (next && !next.notes.some(n => n.string === from.string)) next = next.nextBeat;
      if (!next?.notes.includes(note)) {
        reject(open.marker, 'it does not end on the next note on its string');
        continue;
      }
      if (marker.kind === 'pull-off' ? from.fret <= note.fret : from.fret >= note.fret) {
        reject(open.marker, 'its frets run the wrong way');
        continue;
      }
      from.isHammerPullOrigin = true;
      from.beat.noteStringLookup.set(from.string, from);
      note.beat.noteStringLookup.set(note.string, note);
      spans.push({ from, to: note, label: marker.kind === 'pull-off' ? 'PO' : 'H', marker: open.marker });
    } else reject(marker, 'the marker type is not supported');
  }
  for (const { marker } of pending.values()) reject(marker, 'it has no stop');
  // Marked last so the notes are still found by their written noteheads.
  for (const note of silent) {
    note.isGhost = true;
    (note as SilentNote).playtabSilent = true;
  }
  score.finish(new Settings());
  for (const span of [...spans]) {
    if (span.from.hammerPullDestination === span.to) continue;
    reject(span.marker, 'the score does not keep the connection');
    spans.splice(spans.indexOf(span), 1);
  }
  // Version-pinned renderer bridge: custom slur text is internal in 1.8.4.
  // Main-thread rendering preserves it; workers do not serialize this field.
  for (const bar of tab.bars) for (const voice of bar.voices) for (const beat of voice.beats) for (const note of beat.notes) {
    const slur = (note as SlurNote).effectSlur;
    for (const segment of slur?.segments ?? []) {
      const span = spans.find(s => s.from === segment.fromNote && s.to === segment.toNote);
      if (span) segment.text = span.label;
    }
  }
  // Strings sliding together share one "sl.", on the top string's slide.
  for (const bar of tab.bars) for (const voice of bar.voices) for (const beat of voice.beats) {
    const slides = [...new Set(beat.notes.flatMap(note => (note as SlurNote).effectSlur?.segments ?? []))]
      .filter(segment => segment.kind === LEGATO_SLIDE && segment.fromNote.beat === beat)
      .sort((a, b) => b.fromNote.string - a.fromNote.string);
    for (const segment of slides.slice(1)) segment.text = '';
  }
  return diagnostics;
}

// alphaTab 1.8.4's internal SlurSegmentKind.LegatoSlide.
const LEGATO_SLIDE = 1;
type SlurNote = model.Note & { effectSlur?: { segments: { fromNote: model.Note; toNote: model.Note; kind: number; text: string | null }[] } };
