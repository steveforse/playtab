import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject, type RefObject } from 'react';
import { isPercussionStaff, percussionTwins, tabBeatOf, tabNoteOf, tabStaffOf } from './music/percussionStaff';
import { bindingOf } from './editor/keymap';
import { keysAt } from './music/percussionMap';
import { createPortal } from 'react-dom';
import { AlphaTabApi, NotationElement, PlayerOutputMode, TabRhythmMode, model } from '@coderline/alphatab';
import { toAlphaTab } from './music/alphatab';
import type { ClefId, ClefStaff } from './music/clefChanges';
import { pitchOfStep, stepAtHeight, stepOf, writtenShift, type StaffSample } from './editor/staffPitch';
import { applyColorMode, applyScoreColours, applyScoreFace, applyScoreScale, defaultAppearance, isolateScoreFonts, type AppearanceSettings } from './appearance';
import { exportAscii } from './music/ascii';
import type { Score } from './music/score';
import { configureChordDiagrams, toImportedScoreDocument, type MusicXmlPreview } from './music/musicxml';
import { formatSeconds, PlaybackTransport } from './PlaybackTransport';
import { Icon } from './ui/icons';
import { dimOtherParts } from './music/dimParts';
import { playerString, staffStrings } from './music/editor/strings';
import { stemEndOfBounds, stemShiftForDrag, stemShiftOf } from './music/editor/stemHandle';
import { PartsPanel, type PartChange, type PartMix } from './PartsPanel';
import { PartsWorkspace } from './editor/PartsWorkspace';
import { linearAuditionMidi, pitchNoteMidi, scoreHasRepeats, writtenPlaybackRange, type PlaybackEndpoints } from './editor/audition';
import { FIFTH_STRING_NUT, fifthStringNut } from './music/editor/tuning';
import soundFontBanks from 'playtab:soundfonts';
import { queryShown } from './ui/shown';

export type SoundFontOption = PlaytabSoundFontOption;
const bundledSoundFont: SoundFontOption = {
  id: 'musescore-general-lite', label: 'MuseScore General Lite', filename: 'musescore-general-lite.sf3', description: 'Bundled General MIDI baseline',
};
export const availableSoundFonts: SoundFontOption[] = soundFontBanks.length > 0 ? soundFontBanks : [bundledSoundFont];
const preferredSoundFontId = 'philharmonia-banjo-f';
const MAX_PLAYBACK_BPM = 200;
const DEFAULT_MAX_PLAYBACK_SPEED = 1.5;
const PLAYBACK_SPEED_STEP = 0.01;
export type ScoreView = 'continuous' | 'a4-portrait' | 'a4-landscape' | 'letter-portrait' | 'letter-landscape';
export type ScrollDirection = 'vertical' | 'horizontal';

// How alphaTab draws each clef a score can set (see music/editor/clefs.ts).
const CLEF_DRAWING = {
  treble: { clef: model.Clef.G2, ottava: model.Ottavia.Regular }, 'treble-8vb': { clef: model.Clef.G2, ottava: model.Ottavia._8vb },
  'treble-8va': { clef: model.Clef.G2, ottava: model.Ottavia._8va }, bass: { clef: model.Clef.F4, ottava: model.Ottavia.Regular },
  alto: { clef: model.Clef.C3, ottava: model.Ottavia.Regular }, tenor: { clef: model.Clef.C4, ottava: model.Ottavia.Regular },
  percussion: { clef: model.Clef.Neutral, ottava: model.Ottavia.Regular },
} as const;
const originalTabVisibility = new WeakMap<model.Staff, boolean>();

// Standard notation above each part's tablature, written from its frets.
// A drum part's tablature lines are drums, not pitches, so it keeps its tab.
export function showNotation(score: model.Score, show: boolean, tabVisible = true) {
  for (const track of score.tracks ?? []) {
    const drums = track.playbackInfo?.primaryChannel === 9;
    for (const staff of track.staves ?? []) {
      // A drum part's notation is its own derived staff; the tab keeps showing the lanes.
      if (isPercussionStaff(staff)) { staff.showStandardNotation = show; continue; }
      // Editing can show notation alone. Restore the tab when switching back;
      // alphaTab renders the same underlying notes in either representation.
      if (!originalTabVisibility.has(staff)) originalTabVisibility.set(staff, Boolean(staff.showTablature));
      if (!originalTabVisibility.get(staff)) continue;
      staff.showTablature = Boolean(originalTabVisibility.get(staff)) && tabVisible;
      staff.showStandardNotation = show && !drums;
      if (!staff.showStandardNotation) continue;
      // The clef follows the tuning, as each instrument is usually written:
      // fiddle and mandolin (nothing below G3) at pitch, banjo and guitar an
      // octave above where they sound, and bass (below E2) on the bass clef.
      const lowest = Math.min(...staff.tuning);
      // A clef the editor set holds from its measure until the next one.
      const changes = (staff as ClefStaff).playtabClefChanges ?? [];
      let set: (typeof CLEF_DRAWING)[ClefId] | null = null;
      let next = 0;
      for (const bar of staff.bars) {
        bar.clef = lowest < 40 ? model.Clef.F4 : model.Clef.G2;
        bar.clefOttava = lowest >= 55 ? model.Ottavia.Regular : model.Ottavia._8vb;
        while (next < changes.length && changes[next].measure - 1 <= bar.index) set = CLEF_DRAWING[changes[next++].clef];
        if (set) { bar.clef = set.clef; bar.clefOttava = set.ottava; }
      }
    }
  }
}

// Runs of empty measures drawn as one measure with a count over it (alphaTab's multi-bar rests).
// Only for reading: while editing, every measure stays selectable.
function applyMultiRests(score: model.Score, tracks: number[], on: boolean) {
  const stylesheet = score.stylesheet as (model.RenderStylesheet & { multiTrackMultiBarRest?: boolean; perTrackMultiBarRest?: Set<number> | null }) | undefined;
  if (!stylesheet) return;
  stylesheet.multiTrackMultiBarRest = on;
  stylesheet.perTrackMultiBarRest = on ? new Set(tracks) : null;
}

function renderDocument(instance: AlphaTabApi, score: Score, preview: MusicXmlPreview | null, showChordDiagrams: boolean, hideTabClef: boolean, reuseViewport = false, tracks: number[] = [0], notation = false, editing = false, multiRests = false, tabVisible = true) {
  const renderedScore = preview ? preview.score : toAlphaTab(score);
  if (preview) configureChordDiagrams(renderedScore, showChordDiagrams);
  showNotation(renderedScore, notation, tabVisible);
  dimOtherParts(renderedScore, editing);
  const stylesheet = renderedScore.stylesheet ?? (renderedScore.stylesheet = {} as typeof renderedScore.stylesheet);
  (stylesheet as typeof stylesheet & { playtabHideTabClef?: boolean }).playtabHideTabClef = hideTabClef;
  showTuningLegend(renderedScore, !editing);
  const shown = tracks.filter(track => track < (renderedScore.tracks?.length ?? 1));
  const trackIndexes = shown.length ? shown : [0];
  applyMultiRests(renderedScore, trackIndexes, multiRests && !editing);
  if (reuseViewport) instance.renderScore(renderedScore, trackIndexes, { reuseViewport: true });
  else instance.renderScore(renderedScore, trackIndexes);
}

export type ScoreSelectionKind = 'note' | 'rest' | 'empty';
export type ScoreSelection = {
  noteId: number | null;
  track: number;
  staff: number;
  measure: number;
  beat: number;
  voice: number;
  string: number | null;
  fret: number | null;
  kind: ScoreSelectionKind;
  graceIndex: number | null;
  graceGroupId: string | null;
  mappingReason?: string;
  // A click on the standard-notation staff on no note: the sounding pitch of
  // the line or space clicked, for entering a note there.
  staffPitch?: number;
  // On a drum part, the other drums written on the clicked line (an open hi-hat beside a closed one).
  staffAlternatives?: number[];
  /** The rendered staff the pointer used when both representations are visible. */
  clickedSurface?: 'notation' | 'tab';
  sourceId?: string;
  sourceBeatId?: string;
  sourceMeasureId?: string;
};

export type TabNoteHoverTarget = {
  selection: ScoreSelection;
  x: number;
  y: number;
  source: 'pointer' | 'touch' | 'keyboard';
};

type SelectionTarget = { selection: ScoreSelection; beat: model.Beat; note: model.Note | null };

function beatNumberOf(beat: model.Beat) {
  if (Number.isInteger(beat.index) && beat.index >= 0) return beat.index + 1;
  return Math.max(1, beat.voice.beats.indexOf(beat) + 1);
}

function locationForBeat(beat: model.Beat) {
  const bar = beat.voice.bar;
  const staff = bar.staff;
  return {
    track: staff.track.index + 1,
    staff: staff.index + 1,
    measure: bar.index + 1,
    beat: beatNumberOf(beat),
    voice: beat.voice.index + 1,
    graceIndex: Number(beat.graceType ?? 0) === 0 ? null : beat.graceIndex,
    graceGroupId: beat.graceGroup?.id ?? null,
  };
}

export function selectionFromNote(note: model.Note, mappingReason?: string): ScoreSelection {
  const location = locationForBeat(note.beat);
  const string = playerString(note);
  return {
    ...location,
    noteId: note.id,
    string,
    fret: note.fret,
    kind: 'note',
    mappingReason,
  };
}

export function selectionFromBeat(beat: model.Beat, kind: ScoreSelectionKind = beat.isRest ? 'rest' : 'empty', string: number | null = null): ScoreSelection {
  return { ...locationForBeat(beat), noteId: null, string, fret: null, kind };
}

function uniqueBeats(voice: model.Voice) {
  const beats: model.Beat[] = [];
  const seen = new Set<model.Beat>();
  const add = (beat: model.Beat) => { if (!seen.has(beat)) { seen.add(beat); beats.push(beat); } };
  voice.beats.forEach(beat => {
    add(beat);
    beat.graceGroup?.beats.forEach(add);
  });
  return beats;
}

export function buildSelectionTargets(score: model.Score): SelectionTarget[] {
  const targets: SelectionTarget[] = [];
  // Only the edited part (the first track) is selected and edited.
  // (A drum part's percussion staff is derived from its tab and is selected through it.)
  score.tracks.slice(0, 1).forEach(track => track.staves.filter(staff => !isPercussionStaff(staff)).forEach(staff => staff.bars.forEach(bar => bar.voices.forEach(voice => {
    uniqueBeats(voice).forEach(beat => {
      const occupiedStrings = new Set<number>();
      beat.notes.forEach(note => {
        const selection = selectionFromNote(note);
        if (selection.string !== null) occupiedStrings.add(selection.string);
        targets.push({ selection, beat, note });
      });
      // Every beat exposes each of its part's string positions as navigation
      // and insertion targets. A missing note is still a real place in the grid.
      for (let string = 1; string <= staffStrings(staff); string++) {
        if (!occupiedStrings.has(string)) targets.push({ selection: selectionFromBeat(beat, beat.isRest ? 'rest' : 'empty', string), beat, note: null });
      }
    });
  }))));
  return targets;
}

function sameLocation(a: ScoreSelection, b: ScoreSelection) {
  return a.track === b.track && a.staff === b.staff && a.measure === b.measure && a.beat === b.beat && a.voice === b.voice && a.graceIndex === b.graceIndex;
}

function sameSelectionIdentity(a: ScoreSelection, b: ScoreSelection) {
  return sameLocation(a, b) && a.string === b.string && a.kind === b.kind;
}

export function resolveSelectionTarget(score: model.Score, selection: ScoreSelection | null): SelectionTarget | null {
  if (!selection) return null;
  const targets = buildSelectionTargets(score);
  const exact = targets.find(target => {
    if (!sameLocation(target.selection, selection)) return false;
    if (selection.string !== null && target.selection.string !== selection.string) return false;
    if (selection.kind === 'note') return target.selection.kind === 'note';
    return target.selection.kind === selection.kind || target.selection.kind === 'note';
  });
  if (exact) return exact;
  const locationTarget = targets.find(target => sameLocation(target.selection, selection));
  if (!locationTarget) return null;
  if (selection.kind === 'empty') return { selection: { ...selection, noteId: null, fret: null }, beat: locationTarget.beat, note: null };
  return locationTarget;
}

// The place a selection moves to when the score no longer has it (an undo removed its note or beat): the last
// place before it in the score, else the first place in the part.
export function nearestSelectionTarget(score: model.Score, selection: ScoreSelection): SelectionTarget | null {
  const targets = buildSelectionTargets(score).sort((a, b) => compareSelections(a.selection, b.selection));
  return targets.filter(target => compareSelections(target.selection, selection) <= 0).at(-1) ?? targets[0] ?? null;
}

function selectionSortKey(selection: ScoreSelection) {
  return [selection.track, selection.staff, selection.measure, selection.beat, selection.voice, selection.graceIndex ?? -1];
}

// Whether a beat lies inside a range, whichever string was clicked.
function withinRange(range: PlaybackEndpoints | null, selection: ScoreSelection) {
  if (!range) return false;
  const at = (item: ScoreSelection) => [item.measure, item.beat] as const;
  const before = (a: readonly [number, number], b: readonly [number, number]) => a[0] < b[0] || a[0] === b[0] && a[1] <= b[1];
  return before(at(range.start), at(selection)) && before(at(selection), at(range.end));
}

function compareSelections(a: ScoreSelection, b: ScoreSelection) {
  const left = selectionSortKey(a); const right = selectionSortKey(b);
  for (let index = 0; index < left.length; index++) if (left[index] !== right[index]) return left[index] - right[index];
  return (a.string ?? 0) - (b.string ?? 0);
}
export type PlayerPreferences = {
  speed: number;
  volume: number;
  loop: boolean;
  metronome: boolean;
  barsPerRow: number;
  lyricsColumns: number;
  scoreView: ScoreView;
  scrollDirection: ScrollDirection;
  showChordDiagrams: boolean;
  multiRests: boolean;
  hideTabClef: boolean;
  showNotation: boolean;
  soundFontId: string;
};
const scoreViews: Record<ScoreView, { label: string; width?: string; height?: string; pageSize?: string }> = {
  continuous: { label: 'Continuous' },
  'a4-portrait': { label: 'A4 · Portrait', width: '210mm', height: '297mm', pageSize: 'A4 portrait' },
  'a4-landscape': { label: 'A4 · Landscape', width: '297mm', height: '210mm', pageSize: 'A4 landscape' },
  'letter-portrait': { label: 'Letter · Portrait', width: '8.5in', height: '11in', pageSize: 'letter portrait' },
  'letter-landscape': { label: 'Letter · Landscape', width: '11in', height: '8.5in', pageSize: 'letter landscape' },
};

export function cssLengthInPixels(value: string) {
  const match = value.match(/^([\d.]+)(mm|in|px)$/);
  if (!match) return Number.parseFloat(value) || 0;
  const amount = Number(match[1]);
  return match[2] === 'mm' ? amount * 96 / 25.4 : match[2] === 'in' ? amount * 96 : amount;
}

export function defaultPlayerPreferences(): PlayerPreferences {
  return {
    speed: 1,
    volume: 1,
    loop: false,
    metronome: false,
    barsPerRow: 4,
    lyricsColumns: 2,
    scoreView: 'continuous',
    scrollDirection: 'vertical',
    showChordDiagrams: false,
    multiRests: false,
    hideTabClef: false,
    showNotation: false,
    soundFontId: availableSoundFonts.find(option => option.id === preferredSoundFontId)?.id || availableSoundFonts[0].id,
  };
}

export function paginateAlphaTabSurface(surface: HTMLElement, view: ScoreView, horizontal = false) {
  const direction = horizontal ? 'horizontal' : 'vertical';
  if (!scoreViews[view].height || surface.dataset.playtabPaginated === view && surface.dataset.playtabPaginationDirection === direction) return;
  const systems = Array.from(surface.children).filter(child => child instanceof HTMLElement) as HTMLElement[];
  if (systems.length === 0) return;

  const pageGap = 24;
  const pageHeight = Math.max(300, cssLengthInPixels(scoreViews[view].height!) - 48);
  const pages: HTMLElement[][] = [[]];
  const pageTops = [0];
  let pageTop = 0;
  for (const system of systems) {
    const top = Number.parseFloat(system.style.top) || system.offsetTop;
    const height = Number.parseFloat(system.style.height) || system.offsetHeight;
    if (pages[pages.length - 1].length > 0 && top + height > pageTop + pageHeight) {
      // The wrapper supplies the visual page gap. Keep the systems' local
      // coordinates relative to the first system on this page so the spacing
      // between rows remains exactly what alphaTab rendered.
      pageTop = top;
      pages.push([]);
      // Keep the original alphaTab coordinate of the first system on this
      // page. It is also the local layout origin for systems in this wrapper.
      pageTops.push(top);
    }
    system.dataset.playtabPage = String(pages.length);
    system.style.top = `${Math.max(0, top - pageTop)}px`;
    pages[pages.length - 1].push(system);
  }

  const pageElements = pages.map((pageSystems, index) => {
    const page = document.createElement('div');
    page.className = 'score-page';
    page.dataset.pageNumber = String(index + 1);
    page.style.height = `${pageHeight}px`;
    const surfaceWidth = surface.style.width.endsWith('px') ? Number.parseFloat(surface.style.width) : surface.getBoundingClientRect().width;
    if (surfaceWidth > 0) page.style.width = `${surfaceWidth + 54}px`;
    pageSystems.forEach(system => page.append(system));
    return page;
  });
  surface.replaceChildren(...pageElements);
  surface.style.height = horizontal ? `${pageHeight}px` : `${pages.length * pageHeight + (pages.length - 1) * pageGap}px`;
  surface.dataset.playtabPaginated = view;
  surface.dataset.playtabPaginationDirection = direction;
  surface.dataset.playtabOriginalPageTops = JSON.stringify(pageTops);
}

export function paginatedPageForY(root: HTMLElement, originalY: number) {
  const surface = root.matches('.at-surface') ? root : root.querySelector<HTMLElement>('.at-surface');
  if (!surface) return { page: undefined, pageIndex: 0, pageTops: [] as number[] };
  const pages = Array.from(surface.querySelectorAll<HTMLElement>('.score-page'));
  const pageTops = JSON.parse(surface.dataset.playtabOriginalPageTops || '[]') as number[];
  if (pages.length === 0 || pageTops.length === 0) return { page: undefined, pageIndex: 0, pageTops };
  let pageIndex = 0;
  for (let index = 1; index < pageTops.length; index++) {
    if (originalY >= pageTops[index]) pageIndex = index;
    else break;
  }
  const page = pages[pageIndex] ?? pages[pages.length - 1];
  return { page, pageIndex, pageTops };
}

export function paginatedCursorPosition(root: HTMLElement, originalY: number) {
  const { page, pageIndex, pageTops } = paginatedPageForY(root, originalY);
  if (!page) return { x: 0, y: originalY };
  // The page was queried inside the surface, so it always has its parent.
  const surface = page.parentElement!;
  const surfaceMarginLeft = Number.parseFloat(getComputedStyle(surface).marginLeft) || 0;
  return {
    x: page.offsetLeft + surfaceMarginLeft,
    y: page.offsetTop + Math.max(0, originalY - pageTops[pageIndex]),
  };
}

export function paginatedPoint(root: HTMLElement, event: MouseEvent) {
  const surface = root.matches('.at-surface') ? root : root.querySelector<HTMLElement>('.at-surface');
  if (!surface) return null;
  const pages = Array.from(surface.querySelectorAll<HTMLElement>('.score-page'));
  const pageTops = JSON.parse(surface.dataset.playtabOriginalPageTops || '[]') as number[];
  const pageIndex = pages.findIndex(page => {
    const bounds = page.getBoundingClientRect();
    return event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
  });
  if (pageIndex < 0 || pageIndex >= pageTops.length) return null;
  const page = pages[pageIndex];
  const point = elementPoint(page, event);
  return {
    x: point.x - page.clientLeft,
    y: pageTops[pageIndex] + point.y - page.clientTop,
    pageIndex,
  };
}

function elementPoint(element: HTMLElement, event: MouseEvent) {
  const bounds = element.getBoundingClientRect();
  // Browser zoom and CSS transforms change screen coordinates, while
  // alphaTab's bounds lookup stays in the element's layout coordinates.
  const scaleX = bounds.width / (element.offsetWidth || bounds.width) || 1;
  const scaleY = bounds.height / (element.offsetHeight || bounds.height) || 1;
  return { x: (event.clientX - bounds.left) / scaleX, y: (event.clientY - bounds.top) / scaleY };
}

function scorePoint(root: HTMLElement, event: MouseEvent, view: ScoreView) {
  if (view !== 'continuous') return paginatedPoint(root, event);
  const surface = root.querySelector<HTMLElement>('.at-surface');
  if (!surface) return null;
  return elementPoint(surface, event);
}

function clampTabString(value: number, strings: number) {
  return Math.max(1, Math.min(strings, Math.round(value)));
}

function editingStringRows(lookup: NonNullable<AlphaTabApi['boundsLookup']>, beat: model.Beat) {
  const samples: Array<{ string: number; y: number }> = [];
  const staff = beat.voice.bar.staff;
  // The staff's height spans the gaps between its string lines.
  const lineGaps = Math.max(1, staffStrings(staff) - 1);
  for (const system of lookup.staffSystems) {
    // A model staff spans every system in the score; only the rendered row
    // containing this beat can supply its string coordinates.
    if (!system.bars.some(masterBar => masterBar.bars.some(bar => bar.beats.some(bounds => bounds.beat === beat)))) continue;
    for (const masterBar of system.bars) {
      // With standard notation shown the staff is drawn twice; its string rows
      // are those of the tablature, the lower of its rows.
      const own = masterBar.bars.filter(bar => bar.beats.some(bounds => bounds.beat.voice.bar.staff === staff));
      const tabRow = own.sort((left, right) => right.realBounds.y - left.realBounds.y)[0];
      for (const beatBounds of tabRow?.beats ?? []) {
        if (beatBounds.beat.voice.bar.staff !== staff || !beatBounds.notes) continue;
        for (const noteBounds of beatBounds.notes) {
          const string = playerString(noteBounds.note);
          if (string === null) continue;
          samples.push({ string, y: noteBounds.noteHeadBounds.y + noteBounds.noteHeadBounds.h / 2 });
        }
      }
    }
  }

  const rows = new Map<number, number[]>();
  samples.forEach(sample => rows.set(sample.string, [...(rows.get(sample.string) ?? []), sample.y]));
  const rowCenters = Array.from(rows, ([string, values]) => ({ string, y: values.reduce((sum, value) => sum + value, 0) / values.length }));
  if (rowCenters.length >= 2) {
    const meanString = rowCenters.reduce((sum, row) => sum + row.string, 0) / rowCenters.length;
    const meanY = rowCenters.reduce((sum, row) => sum + row.y, 0) / rowCenters.length;
    const denominator = rowCenters.reduce((sum, row) => sum + (row.string - meanString) ** 2, 0);
    // Distinct Map keys give distinct strings, so their variance is positive.
    const slope = rowCenters.reduce((sum, row) => sum + (row.string - meanString) * (row.y - meanY), 0) / denominator;
    const intercept = meanY - slope * meanString;
    if (slope > 0.1) return { top: intercept + slope, spacing: slope };
  }
  if (rowCenters.length === 1) {
    // A single visible note still gives us a useful row origin. AlphaTab's
    // tab staff uses a stable line spacing, so extrapolate the other strings.
    const row = rowCenters[0];
    const beatBounds = tabRowBounds(lookup, beat);
    const spacing = beatBounds && beatBounds.visualBounds.h > 0 ? beatBounds.visualBounds.h / lineGaps : 14;
    return { top: row.y - (row.string - 1) * spacing, spacing };
  }
  const beatBounds = tabRowBounds(lookup, beat);
  if (beatBounds && beatBounds.visualBounds.h > 0) {
    const spacing = beatBounds.visualBounds.h / lineGaps;
    return { top: beatBounds.visualBounds.y, spacing };
  }
  return { top: 0, spacing: 14 };
}

// The bounds of a beat on its tablature row: the lower of its rows when the
// standard notation is shown above it.
function tabRowBounds(lookup: NonNullable<AlphaTabApi['boundsLookup']>, beat: model.Beat) {
  return allBeatBounds(lookup, beat).sort((left, right) => right.barBounds.realBounds.y - left.barBounds.realBounds.y)[0] ?? lookup.findBeat(beat);
}

function screenPointForTabNote(root: HTMLElement, api: AlphaTabApi, view: ScoreView, selection: ScoreSelection) {
  const score = api.score;
  const lookup = api.boundsLookup;
  const target = score ? resolveSelectionTarget(score, selection) : null;
  if (!target?.note || !lookup) return null;
  const rows = allBeatBounds(lookup, target.beat).sort((left, right) => left.barBounds.realBounds.y - right.barBounds.realBounds.y);
  const tabRow = rows.at(-1);
  if (!tabRow) return null;
  const noteBounds = tabRow.notes?.find(item => item.note === target.note || item.note.id === target.note?.id);
  const bounds = noteBounds?.noteHeadBounds ?? tabRow.visualBounds;
  const surface = root.querySelector<HTMLElement>('.at-surface');
  if (!surface) return null;
  const offset = view === 'continuous' ? { x: 0, y: 0 } : paginatedCursorPosition(root, bounds.y);
  const rect = surface.getBoundingClientRect();
  const scaleX = rect.width / (surface.offsetWidth || rect.width) || 1;
  const scaleY = rect.height / (surface.offsetHeight || rect.height) || 1;
  return {
    x: rect.left + (bounds.x + offset.x + bounds.w / 2) * scaleX,
    y: rect.top + (bounds.y + offset.y + bounds.h / 2) * scaleY,
  };
}

// Every bounds entry of a beat: one per staff row it is drawn on (the
// standard-notation row and the tablature row).
function allBeatBounds(lookup: NonNullable<AlphaTabApi['boundsLookup']>, beat: model.Beat) {
  return lookup.staffSystems.flatMap(system => system.bars.flatMap(masterBar => masterBar.bars.flatMap(bar => bar.beats.filter(bounds => bounds.beat === beat))));
}

const OTTAVA_NAMES = { [model.Ottavia.Regular]: 'regular', [model.Ottavia._8va]: '8va', [model.Ottavia._8vb]: '8vb', [model.Ottavia._15ma]: '15ma', [model.Ottavia._15mb]: '15mb' } as const;
// The spelling an accidental the score forces gives a note, for placing it on the staff.
function forcedSpelling(mode: model.NoteAccidentalMode): 'sharp' | 'flat' | 'natural' | undefined {
  const { NoteAccidentalMode } = model;
  if (mode === NoteAccidentalMode.ForceSharp || mode === NoteAccidentalMode.ForceDoubleSharp) return 'sharp';
  if (mode === NoteAccidentalMode.ForceFlat || mode === NoteAccidentalMode.ForceDoubleFlat) return 'flat';
  return mode === NoteAccidentalMode.ForceNatural ? 'natural' : undefined;
}

// The sounding pitch of the staff position clicked in the standard-notation
// row of a beat, read from the noteheads already drawn in that row of the
// system (the staff's own geometry is not exposed), with how far the click is
// from the beat's nearest notehead. Null when the click is not on that row or
// there is no notehead to measure from.
function notationPitchAt(lookup: NonNullable<AlphaTabApi['boundsLookup']>, beat: model.Beat, y: number): { pitch: number; space: number; distance: number } | null {
  const entries = allBeatBounds(lookup, beat).sort((a, b) => a.barBounds.realBounds.y - b.barBounds.realBounds.y);
  const bar = beat.voice.bar;
  // The notation row is the top one. With both surfaces drawn the tab row is below it and a
  // point that low is on the tab; the Music Notation surface alone draws only the notation row.
  const notationOnly = entries.length === 1 && bar.staff.showStandardNotation && !bar.staff.showTablature;
  if (entries.length < 2 && !notationOnly) return null;
  const [row, below] = [entries[0].barBounds, entries[1]?.barBounds];
  if (below && y >= below.realBounds.y - 2) return null;
  const samples: StaffSample[] = [];
  let space = 0;
  for (const system of lookup.staffSystems) {
    if (!system.bars.some(masterBar => masterBar.bars.some(candidate => candidate === row))) continue;
    for (const masterBar of system.bars) for (const candidate of masterBar.bars) {
      // The bar a bounds entry is of (the entry's own bar field is not filled in).
      const other = candidate.beats[0]?.beat.voice.bar;
      if (!other || Math.abs(candidate.realBounds.y - row.realBounds.y) > 3 || other.clef !== bar.clef || other.clefOttava !== bar.clefOttava) continue;
      const shift = writtenShift(OTTAVA_NAMES[other.clefOttava]);
      for (const beatBounds of candidate.beats) for (const noteBounds of beatBounds.notes ?? []) {
        const note = noteBounds.note;
        samples.push({ y: noteBounds.noteHeadBounds.y + noteBounds.noteHeadBounds.h / 2,
          step: stepOf(note.realValue + shift, other.masterBar.keySignature, forcedSpelling(note.accidentalMode)) });
        space = space || noteBounds.noteHeadBounds.h;
      }
    }
  }
  const step = stepAtHeight(samples, space || 9)?.(y);
  if (step === undefined) return null;
  const heads = (entries[0].notes ?? []).map(noteBounds => noteBounds.noteHeadBounds.y + noteBounds.noteHeadBounds.h / 2);
  return { pitch: pitchOfStep(step, bar.masterBar.keySignature) - writtenShift(OTTAVA_NAMES[bar.clefOttava]), space: space || 9,
    distance: heads.length ? Math.min(...heads.map(centre => Math.abs(centre - y))) : Infinity };
}

function editingStringAtY(lookup: NonNullable<AlphaTabApi['boundsLookup']>, beat: model.Beat, y: number) {
  const rows = editingStringRows(lookup, beat);
  return clampTabString((y - rows.top) / rows.spacing + 1, staffStrings(beat.voice.bar.staff));
}

export type SelectionScope = 'beat' | 'measure';
// The parts host is the editor's parts column; without one (a narrow window)
// the parts list stays in the playback settings.
export type EditChromeHosts = {
  transport: HTMLElement | null; view: HTMLElement | null; parts?: HTMLElement | null; partsWorkspace?: boolean;
  partsSettingsOpen?: boolean; onClosePartsSettings?: () => void; partsSettingsReturnFocus?: RefObject<HTMLElement | null>;
};
// While editing, the title bar and context line name the score, its tuning
// and meter, so the score drops its own title block and tuning legend.
const SCORE_INFO = [NotationElement.ScoreTitle, NotationElement.ScoreSubTitle, NotationElement.ScoreArtist, NotationElement.ScoreAlbum,
  NotationElement.ScoreWords, NotationElement.ScoreMusic, NotationElement.ScoreWordsAndMusic, NotationElement.ScoreCopyright];
function showScoreInfo(api: AlphaTabApi, show: boolean) {
  for (const element of SCORE_INFO) api.settings.notation.elements.set(element, show);
}
// The tuning legend follows the score's stylesheet: alphaTab 1.8.4 keeps a
// legend it drew once if only the GuitarTuning element is hidden.
type TuningStylesheet = model.RenderStylesheet & { playtabDisplayTuning?: boolean };
function showTuningLegend(score: model.Score, show: boolean) {
  const stylesheet = score.stylesheet as TuningStylesheet | undefined;
  if (!stylesheet) return;
  stylesheet.playtabDisplayTuning ??= stylesheet.globalDisplayTuning;
  stylesheet.globalDisplayTuning = show && stylesheet.playtabDisplayTuning;
}

export type ContextMenuRequest = { x: number; y: number; scope: SelectionScope | 'range' };
// A preference can change while its audio renderer is unavailable; the React
// preference is retained and the next renderer receives it during initialization.
export function setPlaybackProperty<K extends 'playbackSpeed' | 'masterVolume' | 'isLooping' | 'metronomeVolume'>(instance: AlphaTabApi | null, property: K, value: AlphaTabApi[K]) {
  if (instance) instance[property] = value;
}

export function clearPlayerPlaybackRange(instance: AlphaTabApi | null, linearMidi: boolean) {
  if (!instance) return;
  if (linearMidi) instance.stop();
  instance.playbackRange = null;
  if (linearMidi) instance.loadMidiForScore();
}

// Native dialogs and the fallback agree on the open state, including hosts
// which retain controls after the dialog has been unmounted.
export function setDialogOpen(dialog: HTMLDialogElement | null, open: boolean) {
  if (!dialog) return;
  const method = open ? 'showModal' : 'close';
  if (typeof dialog[method] === 'function') dialog[method]();
  else dialog.open = open;
}

export type PlayerControls = { playFrom: () => void; playSelection: () => void; playPitch: (pitch: number) => void; canPlay: boolean; openExport: () => void };

// The edited part is the score's first track; the others shown while
// editing are dimmed references.
function onEditedPart(beat: model.Beat) {
  return (beat.voice?.bar?.staff?.track?.index ?? 0) === 0;
}

// How far a point is above or below a staff (0 on it); fret numbers on the
// outer lines reach a little past the staff.
function distanceY(bounds: { y: number; h: number }, y: number) {
  return y < bounds.y ? bounds.y - y : y > bounds.y + bounds.h ? y - bounds.y - bounds.h : 0;
}

// A part written as tablature (strings, or a drum part's lanes) can be edited.
export function editableTrack(track: Partial<model.Track> | undefined) {
  return Boolean(track && track.staves?.some(staff => (staff.tuning?.length ?? 0) > 0));
}

// Whether an event is on the stem length handle.
function isStemHandlePress(event: Event) {
  return event.target instanceof Element && event.target.closest('.editor-stem-handle') !== null;
}

export function createEditingStaffInteractionHandler(root: HTMLElement, api: AlphaTabApi, view: ScoreView, onSelection: (selection: ScoreSelection, extend: boolean, scope?: SelectionScope) => void,
  onContext?: (selection: ScoreSelection, scope: SelectionScope, x: number, y: number) => boolean, suppressKeyboardMenu: () => boolean = () => false,
  onOtherPart?: (trackIndex: number, selection: ScoreSelection) => void, onPitchDrag?: (selection: ScoreSelection, pitch: number) => void, onNoteMove?: (from: ScoreSelection, to: ScoreSelection) => void,
  onTabNoteHover?: (target: TabNoteHoverTarget | null) => void) {
  let dragStart: { x: number; y: number } | null = null;
  // A notehead pressed on the notation staff: letting go higher or lower moves its pitch.
  let dragPitch: { selection: ScoreSelection; pitchAt: (y: number) => number | null } | null = null;
  // A note pressed with Alt held: letting go on another beat moves it there.
  let dragMove: ScoreSelection | null = null;
  let hoverTimer: number | undefined;
  let touchDismissTimer: number | undefined;
  let hoverKey = '';
  let hoverSource: TabNoteHoverTarget['source'] | null = null;
  let lastPointerType: string | null = null;
  // A point on another part drawn around the edited one: its note or string
  // position there, found in that part's own bar.
  const hitAt = (event: MouseEvent): { selection: ScoreSelection; scope: SelectionScope; otherPart?: number; pitchAt?: (y: number) => number | null } | null => {
    const point = scorePoint(root, event, view);
    const lookup = api.boundsLookup;
    if (!point || !lookup) return null;
    const found = lookup.getBeatAtPos(point.x, point.y);
    const foundBounds = found && lookup.findBeat(found);
    if (!found || !foundBounds) return null;
    // With several parts drawn, the part is the staff under the point
    // (alphaTab can report another part's beat there); above the top staff
    // (the measure number and tempo zone) is the edited part's measure.
    const bars = foundBounds.barBounds?.masterBarBounds?.bars ?? [];
    const top = bars[0]?.visualBounds.y;
    const above = top !== undefined && point.y < top - 2;
    const bar = bars.length < 2 ? undefined
      : above ? bars.find(item => onEditedPart(item.beats[0]?.beat ?? found))
      : [...bars].sort((a, b) => distanceY(a.visualBounds, point.y) - distanceY(b.visualBounds, point.y))[0];
    const beat = bar?.findBeatAtPos(point.x)?.beat ?? found;
    const beatBounds = beat === found ? foundBounds : lookup.findBeat(beat);
    if (!beatBounds) return null;
    // A drum part's percussion staff selects what its tab does: the hit clicked, or the beat.
    const origin = onEditedPart(beat) ? tabBeatOf(beat) : null;
    if (origin) {
      const hit = lookup.getNoteAtPos(beat, point.x, point.y);
      const tabNote = hit ? tabNoteOf(hit) : null;
      // The drum written at a height on the staff, among the part's lanes. The bar's five lines
      // run from its top edge to its bottom.
      // With the percussion staff drawn alone (no tab row), its bar is the master bar's only one.
      const lines = (bar ?? bars[0])?.realBounds;
      const lanes = origin.voice.bar.staff.tuning.map(value => value + origin.voice.bar.staff.capo);
      const drumsAt = (y: number) => lines ? keysAt(Math.round((lines.y + lines.h - y) / (lines.h / 8)), lanes) : [];
      const drumAt = (y: number) => drumsAt(y)[0] ?? null;
      // A hit can be dragged up or down to another drum.
      if (tabNote) return { selection: { ...selectionFromNote(tabNote), clickedSurface: 'notation' }, scope: 'beat', pitchAt: drumAt };
      // An empty spot on the staff names the drum written at that line, which the editor turns
      // into the lane and fret that play it.
      const [key, ...others] = drumsAt(point.y);
      return { selection: { ...selectionFromBeat(origin, origin.isRest ? 'rest' : 'empty', null), clickedSurface: 'notation', ...(key === undefined ? {} : { staffPitch: key, ...(others.length ? { staffAlternatives: others } : {}) }) }, scope: 'beat' };
    }
    // A notehead above the top line (a high note, or one lifted by a mark) is
    // still a note: only empty space above the staff selects the measure.
    const note = lookup.getNoteAtPos(beat, point.x, point.y);
    if (above && !note) return onEditedPart(beat) ? { selection: selectionFromBeat(beat, beat.isRest ? 'rest' : 'empty', null), scope: 'measure' } : null;
    const source = note as (model.Note & { playtabMappingReason?: string }) | null;
    // A click on the notation staff names a pitch, which the editor turns
    // into the string and fret that play it; on the tab it names a string.
    // A click well away from a beat's notehead (more than a staff space and a
    // half) is an empty position at that pitch, so a chord can take another note.
    const clicked = onEditedPart(beat) ? notationPitchAt(lookup, beat, point.y) : null;
    // The pitch lookup can be unavailable at a notehead's font baseline. The
    // rendered row still tells us which staff the user chose with both surfaces visible.
    const ownRows = bars.filter(item => item.beats[0]?.beat.voice.bar.staff.track.index === beat.voice.bar.staff.track.index)
      .sort((left, right) => left.realBounds.y - right.realBounds.y);
    const onNotationRow = ownRows.length > 1 ? bar === ownRows[0] : Boolean(clicked);
    const onNote = note && !(clicked && clicked.distance > clicked.space * 1.5);
    const selection = onNote ? selectionFromNote(note, source?.playtabMappingReason)
      : clicked ? { ...selectionFromBeat(beat, beat.isRest ? 'rest' : 'empty', null), staffPitch: clicked.pitch }
        : selectionFromBeat(beat, beat.isRest ? 'rest' : 'empty', editingStringAtY(lookup, beat, point.y));
    // A point on another part shown with the edited part picks that part.
    if (!onEditedPart(beat)) return { selection, scope: 'beat', otherPart: beat.voice.bar.staff.track.index };
    // A notehead on the notation staff can be dragged to another pitch.
    return { selection: { ...selection, clickedSurface: onNotationRow ? 'notation' : 'tab' }, scope: 'beat', pitchAt: onNote && clicked ? y => notationPitchAt(lookup, beat, y)?.pitch ?? null : undefined };
  };
  const hoverTargetAt = (event: MouseEvent, source: TabNoteHoverTarget['source']) => {
    const hit = hitAt(event);
    if (!hit || hit.otherPart !== undefined || hit.selection.kind !== 'note' || hit.selection.clickedSurface !== 'tab') return null;
    return { selection: hit.selection, x: event.clientX, y: event.clientY, source } satisfies TabNoteHoverTarget;
  };
  const noteHoverKey = (selection: ScoreSelection) => [selection.track, selection.staff, selection.measure, selection.beat,
    selection.voice, selection.string, selection.fret, selection.noteId, selection.graceIndex].join(':');
  const clearHoverTimers = () => {
    if (hoverTimer !== undefined) window.clearTimeout(hoverTimer);
    if (touchDismissTimer !== undefined) window.clearTimeout(touchDismissTimer);
    hoverTimer = undefined;
    touchDismissTimer = undefined;
  };
  const clearHover = (force = false) => {
    if (!force && hoverSource === 'touch') return;
    clearHoverTimers();
    if (!hoverKey && !hoverSource) return;
    hoverKey = '';
    hoverSource = null;
    onTabNoteHover?.(null);
  };
  const showHover = (target: TabNoteHoverTarget | null, delay = 0) => {
    if (!target) { clearHover(true); return; }
    if (touchDismissTimer !== undefined) window.clearTimeout(touchDismissTimer);
    touchDismissTimer = undefined;
    const key = noteHoverKey(target.selection);
    if (key === hoverKey && target.source === hoverSource) return;
    if (hoverTimer !== undefined) window.clearTimeout(hoverTimer);
    hoverTimer = undefined;
    if (hoverSource === 'pointer' || target.source !== 'pointer') onTabNoteHover?.(null);
    hoverKey = key;
    hoverSource = target.source;
    if (delay > 0) {
      // Every change of the hovered note clears this timer first, so it can fire only for the note it was set for.
      hoverTimer = window.setTimeout(() => {
        hoverTimer = undefined;
        onTabNoteHover?.(target);
      }, delay);
    } else onTabNoteHover?.(target);
  };
  const onMouseDown = (event: MouseEvent) => {
    if (event.button !== 0) return;
    // The stem length handle takes its own presses (capture runs here before the handle hears them).
    if (isStemHandlePress(event)) return;
    const hit = hitAt(event);
    if (!hit) return;
    if (lastPointerType !== 'touch') showHover(hoverTargetAt(event, 'pointer'));
    event.preventDefault();
    if (hit.otherPart !== undefined) { onOtherPart?.(hit.otherPart, hit.selection); return; }
    // Resolve populated note heads here as well as through alphaTab's beat.
    // SVG glyphs (clefs, stems, and labels) can sit above a note's text in the
    // DOM, so relying only on alphaTab's noteMouseDown event leaves real mouse
    // clicks unable to select an otherwise valid note.
    dragStart = { x: event.clientX, y: event.clientY };
    dragPitch = hit.pitchAt && !event.altKey ? { selection: hit.selection, pitchAt: hit.pitchAt } : null;
    dragMove = event.altKey && hit.selection.kind === 'note' ? hit.selection : null;
    // A double-click on an empty spot inside the staff selects the whole
    // measure; a single click there still picks a string position.
    const scope = event.detail >= 2 && hit.selection.kind !== 'note' ? 'measure' : hit.scope;
    onSelection(hit.selection, event.shiftKey, scope);
  };
  const onMouseMove = (event: MouseEvent) => {
    if (!dragStart || (event.buttons & 1) === 0 || Math.hypot(event.clientX - dragStart.x, event.clientY - dragStart.y) < 6) return;
    if (dragMove) return;
    // Mostly up or down from a notehead is a pitch drag, not a range.
    if (dragPitch && Math.abs(event.clientY - dragStart.y) > Math.abs(event.clientX - dragStart.x)) return;
    const hit = hitAt(event);
    if (!hit || hit.otherPart !== undefined) return;
    event.preventDefault();
    onSelection(hit.selection, true, hit.scope);
  };
  const onMouseUp = (event: MouseEvent) => {
    const start = dragStart;
    const pressed = dragPitch;
    const moving = dragMove;
    dragStart = null;
    dragPitch = null;
    dragMove = null;
    if (moving && onNoteMove) {
      const hit = hitAt(event);
      if (hit && hit.otherPart === undefined && (hit.selection.measure !== moving.measure || hit.selection.beat !== moving.beat || hit.selection.voice !== moving.voice)) onNoteMove(moving, hit.selection);
      return;
    }
    if (!start || !pressed || !onPitchDrag || Math.abs(event.clientY - start.y) < 6 || Math.abs(event.clientY - start.y) <= Math.abs(event.clientX - start.x)) return;
    const point = scorePoint(root, event, view);
    const pitch = point ? pressed.pitchAt(point.y) : null;
    if (pitch !== null) onPitchDrag(pressed.selection, pitch);
  };
  // Right-click (and a touch long-press) opens the editor menu for a score
  // target; elsewhere the browser's own menu still opens.
  let pressTimer: number | undefined;
  let pressStart: { x: number; y: number } | null = null;
  let pressedAt = 0;
  const openContext = (event: MouseEvent, point: { x: number; y: number } = { x: event.clientX, y: event.clientY }) => {
    const hit = onContext && hitAt(event);
    return Boolean(hit && hit.otherPart === undefined && onContext!(hit.selection, hit.scope, point.x, point.y));
  };
  const onContextMenu = (event: MouseEvent) => {
    if (Date.now() - pressedAt < 800) { event.preventDefault(); return; }
    if (pressStart) {
      // A long-press that the browser reports itself (Android) opens once.
      const point = pressStart;
      cancelPress();
      if (openContext(event, point)) { pressedAt = Date.now(); event.preventDefault(); }
      return;
    }
    // The ContextMenu key and Shift+F10 already opened the menu at the selection.
    if (event.button !== 2) { if (suppressKeyboardMenu()) event.preventDefault(); return; }
    if (openContext(event)) event.preventDefault();
  };
  const cancelPress = () => { window.clearTimeout(pressTimer); pressTimer = undefined; pressStart = null; };
  const onPointerDown = (event: PointerEvent) => {
    // The stem length handle takes its own presses (capture runs here before the handle hears them).
    if (isStemHandlePress(event)) return;
    lastPointerType = event.pointerType;
    if (event.pointerType === 'touch') {
      showHover(hoverTargetAt(event, 'touch'));
      if (!onContext) return;
    } else showHover(hoverTargetAt(event, 'pointer'));
    if (event.pointerType !== 'touch' || !onContext) return;
    cancelPress();
    pressStart = { x: event.clientX, y: event.clientY };
    pressTimer = window.setTimeout(() => {
      pressTimer = undefined;
      if (openContext(event)) pressedAt = Date.now();
    }, 550);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (pressStart && Math.hypot(event.clientX - pressStart.x, event.clientY - pressStart.y) > 10) cancelPress();
    if (event.pointerType === 'touch') return;
    if (event.pointerType === 'mouse') return;
    if (event.buttons !== 0) { clearHover(); return; }
    showHover(hoverTargetAt(event, 'pointer'), 350);
  };
  const onHoverMouseMove = (event: MouseEvent) => {
    if (event.buttons !== 0) { clearHover(); return; }
    showHover(hoverTargetAt(event, 'pointer'), 350);
  };
  const onPointerLeave = (event: PointerEvent) => { if (event.pointerType !== 'touch') clearHover(true); };
  const onPointerUp = (event: PointerEvent) => {
    // The stem length handle takes its own presses (capture runs here before the handle hears them).
    if (isStemHandlePress(event)) return;
    cancelPress();
    if (event.pointerType !== 'touch' || hoverSource !== 'touch') return;
    if (touchDismissTimer !== undefined) window.clearTimeout(touchDismissTimer);
    touchDismissTimer = window.setTimeout(() => clearHover(true), 5000);
  };
  const onPointerCancel = () => { cancelPress(); clearHover(true); };
  const onOutsidePointerDown = (event: PointerEvent) => {
    if (hoverSource === 'touch' && event.target instanceof Node && !root.contains(event.target)) clearHover(true);
  };
  root.addEventListener('mousedown', onMouseDown, true);
  root.addEventListener('contextmenu', onContextMenu, true);
  root.addEventListener('pointerdown', onPointerDown, true);
  root.addEventListener('pointermove', onPointerMove, true);
  root.addEventListener('mousemove', onHoverMouseMove, true);
  root.addEventListener('pointerleave', onPointerLeave);
  root.addEventListener('pointerup', onPointerUp, true);
  root.addEventListener('pointercancel', onPointerCancel, true);
  document.addEventListener('pointerdown', onOutsidePointerDown, true);
  window.addEventListener('mousemove', onMouseMove, true);
  window.addEventListener('mouseup', onMouseUp, true);
  return () => {
    cancelPress();
    clearHover(true);
    root.removeEventListener('mousedown', onMouseDown, true);
    root.removeEventListener('contextmenu', onContextMenu, true);
    root.removeEventListener('pointerdown', onPointerDown, true);
    root.removeEventListener('pointermove', onPointerMove, true);
    root.removeEventListener('mousemove', onHoverMouseMove, true);
    root.removeEventListener('pointerleave', onPointerLeave);
    root.removeEventListener('pointerup', onPointerUp, true);
    root.removeEventListener('pointercancel', onPointerCancel, true);
    document.removeEventListener('pointerdown', onOutsidePointerDown, true);
    window.removeEventListener('mousemove', onMouseMove, true);
    window.removeEventListener('mouseup', onMouseUp, true);
  };
}

export function createPaginatedInteractionHandlers(root: HTMLElement, api: AlphaTabApi, isEditing: () => boolean = () => false) {
  let selectionStart: model.Beat | null = null;
  let interactionActive = false;

  const stopEvent = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  const beatAt = (event: MouseEvent) => {
    const point = paginatedPoint(root, event);
    return point ? api.boundsLookup?.getBeatAtPos(point.x, point.y) ?? null : null;
  };
  const onMouseDown = (event: MouseEvent) => {
    if (event.button !== 0 || !paginatedPoint(root, event)) return;
    if (isEditing()) return;
    stopEvent(event);
    interactionActive = true;
    selectionStart = beatAt(event);
    if (selectionStart) api.highlightPlaybackRange(selectionStart, selectionStart);
  };
  const onMouseMove = (event: MouseEvent) => {
    if (!interactionActive) return;
    stopEvent(event);
    const beat = beatAt(event);
    if (selectionStart && beat) api.highlightPlaybackRange(selectionStart, beat);
  };
  const onMouseUp = (event: MouseEvent) => {
    if (!interactionActive) return;
    stopEvent(event);
    const beat = beatAt(event);
    if (selectionStart) {
      if (beat) api.highlightPlaybackRange(selectionStart, beat);
      api.applyPlaybackRangeFromHighlight();
    }
    selectionStart = null;
    interactionActive = false;
  };
  root.addEventListener('mousedown', onMouseDown, true);
  root.addEventListener('mousemove', onMouseMove, true);
  window.addEventListener('mouseup', onMouseUp, true);
  return () => {
    root.removeEventListener('mousedown', onMouseDown, true);
    root.removeEventListener('mousemove', onMouseMove, true);
    window.removeEventListener('mouseup', onMouseUp, true);
  };
}

export function mapPaginatedSelection(root: HTMLElement, blocks: Array<{ x: number; y: number }>) {
  const overlays = Array.from(root.querySelectorAll<HTMLElement>('.at-selection > *'));
  blocks.forEach((block, index) => {
    const overlay = overlays[index];
    if (!overlay) return;
    const position = paginatedCursorPosition(root, block.y);
    overlay.style.left = `${block.x + position.x}px`;
    overlay.style.top = `${position.y}px`;
    // alphaTab's selection element stores the original bounds in both its
    // `left`/`top` properties and a translate transform. The page translation
    // belongs in one place only after the row has been moved into a wrapper.
    const scale = overlay.style.transform.match(/scale\([^)]*\)/)?.[0];
    overlay.style.transform = scale ?? 'none';
  });
}

export function createPaginatedCursorHandler(root: HTMLElement) {
  const handler: NonNullable<AlphaTabApi['customCursorHandler']> = {
    onAttach: () => {},
    onDetach: () => {},
    placeBarCursor: (barCursor, beatBounds) => {
      const bounds = beatBounds.barBounds.masterBarBounds.visualBounds;
      const position = paginatedCursorPosition(root, bounds.y);
      barCursor.setBounds(bounds.x + position.x, position.y, bounds.w, bounds.h);
    },
    placeBeatCursor: (beatCursor, beatBounds, startBeatX) => {
      const bounds = beatBounds.barBounds.masterBarBounds.visualBounds;
      const position = paginatedCursorPosition(root, bounds.y);
      const x = startBeatX + position.x;
      beatCursor.transitionToX(0, x);
      beatCursor.setBounds(x, position.y, 1, bounds.h);
    },
    transitionBeatCursor: (beatCursor, beatBounds, _startBeatX, nextBeatX, duration, _cursorMode) => {
      const bounds = beatBounds.barBounds.masterBarBounds.visualBounds;
      const position = paginatedCursorPosition(root, bounds.y);
      beatCursor.transitionToX(duration, nextBeatX + position.x);
    },
  };
  return handler;
}

export function createHorizontalPageScrollHandler(root: HTMLElement, viewport: HTMLElement) {
  let lastPageIndex: number | undefined;
  const scrollToBeat = (beatBounds: { barBounds: { masterBarBounds: { visualBounds: { x: number; y: number } } } }, force = false) => {
    const bounds = beatBounds.barBounds.masterBarBounds.visualBounds;
    const { page, pageIndex } = paginatedPageForY(root, bounds.y);
    if (!force && pageIndex === lastPageIndex) return;
    lastPageIndex = pageIndex;
    const pageLeft = page?.getBoundingClientRect().left ?? viewport.getBoundingClientRect().left;
    const viewportLeft = viewport.getBoundingClientRect().left;
    // Fixed-page mode changes pages as a unit. Align the new page with the
    // viewport instead of following the beat within that page.
    const target = viewport.scrollLeft + pageLeft - viewportLeft;
    viewport.scrollTo({ left: Math.max(0, target), behavior: 'smooth' });
  };
  const handler: NonNullable<AlphaTabApi['customScrollHandler']> = {
    [Symbol.dispose]: () => {},
    forceScrollTo: beatBounds => scrollToBeat(beatBounds, true),
    onBeatCursorUpdating: startBeat => scrollToBeat(startBeat),
  };
  return handler;
}

// alphaTab scrolls to its cursor after every render (so after every edit)
// and when playback pauses. Follow the music only while it plays; otherwise
// the page stays where the reader put it.
export function playbackOnlyScrollHandler(api: AlphaTabApi, custom: AlphaTabApi['customScrollHandler'] | null, playing: () => boolean) {
  const inner = () => custom ?? (api as unknown as { _defaultScrollHandler?: NonNullable<AlphaTabApi['customScrollHandler']> })._defaultScrollHandler;
  const handler: NonNullable<AlphaTabApi['customScrollHandler']> = {
    [Symbol.dispose]: () => {},
    forceScrollTo: beatBounds => { if (playing()) inner()?.forceScrollTo(beatBounds); },
    onBeatCursorUpdating: (...args) => { if (playing()) inner()?.onBeatCursorUpdating(...args); },
  };
  return handler;
}

export function download(text: string, filename: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadBytes(encoded: string, filename: string, type = 'application/octet-stream') {
  const binary = atob(encoded);
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}


// The score's parts: the banjo first, then other instruments.
function currentPartNames(preview: MusicXmlPreview | null) {
  const tracks = preview?.score.tracks ?? [];
  return tracks.length ? tracks.map((track, index) => track.name?.trim() || (index === 0 ? 'Banjo' : `Part ${index + 1}`)) : ['Banjo'];
}

// The parts shown, remembered by part id ("P1,P3"; indexes and "all" from
// before).
function storedParts(key: string, ids: string[]): string[] {
  try {
    const stored = localStorage.getItem(key);
    if (stored === 'all' && ids.length > 1) return ids;
    const chosen = (stored ?? '').split(',').filter(Boolean)
      .map(entry => ids.includes(entry) ? entry : /^\d+$/.test(entry) ? ids[Number(entry)] : undefined)
      .filter((id): id is string => id !== undefined);
    return chosen.length ? [...new Set(chosen)] : ids.slice(0, 1);
  } catch {
    return ids.slice(0, 1);
  }
}

const UNMIXED: PartMix = { mute: false, solo: false, volume: 1 };

// A MIDI file of every part as mixed: a muted part (or one left out by a
// solo) is silent, and each part's volume is scaled.
export function downloadMixedMidi(instance: AlphaTabApi, mix: PartMix[]) {
  const tracks = instance.score?.tracks ?? [];
  const solo = mix.some(part => part.solo);
  const volumes = tracks.map(track => track.playbackInfo.volume);
  tracks.forEach((track, index) => {
    const part = mix[index];
    if (!part) return;
    const audible = !part.mute && (!solo || part.solo);
    track.playbackInfo.volume = audible ? Math.round(track.playbackInfo.volume * part.volume) : 0;
  });
  try { instance.downloadMidi(); } finally { tracks.forEach((track, index) => { track.playbackInfo.volume = volumes[index]; }); }
}

function applyMix(instance: AlphaTabApi, mix: PartMix[]) {
  const tracks = instance.score?.tracks ?? [];
  mix.forEach((part, index) => {
    const track = tracks[index];
    if (!track) return;
    instance.changeTrackMute([track], part.mute);
    instance.changeTrackSolo([track], part.solo);
    instance.changeTrackVolume([track], part.volume);
  });
}

export function Player({ score, preview, preferences, appearance = defaultAppearance, colorModeRevision = 0, onPreferencesChange, onEditPart, onAddPart, onMovePart, onRemovePart, onPartChange, onStemLength, editing = false, editingSurface = 'tab', showBoth = false, onEditingSurfaceChange, active = true, selection = null, passage = null, onSelectionChange, onPassageChange, onFretKey, onNotationKey, onPitchDrag, onNoteMove, onBeforeNavigate, onSelectionDelete, sessionKey = 0, exportBlockedReason = null, editChrome, onRenderResult, onPlayerError, onContextMenu, onTabNoteHover, tabNoteHoverDescriptionId, controlsRef }: {
  score: Score;
  preview?: MusicXmlPreview | null;
  preferences?: PlayerPreferences;
  appearance?: AppearanceSettings;
  onPreferencesChange?: (changes: Partial<PlayerPreferences>) => void;
  // Edit another part (from the parts list, a click on its note, or
  // Alt+Up/Down), selecting a place in it.
  onEditPart?: (trackIndex: number, selection?: ScoreSelection | null) => void;
  onAddPart?: (opener: HTMLElement) => void;
  onMovePart?: (trackIndex: number, direction: 'up' | 'down') => void;
  onRemovePart?: (trackIndex: number, opener: HTMLElement) => void;
  // Rename a part or choose its sound; true once the change is made.
  onPartChange?: (trackIndex: number, change: PartChange) => boolean;
  editing?: boolean;
  editingSurface?: 'notation' | 'tab';
  showBoth?: boolean;
  onEditingSurfaceChange?: (surface: 'notation' | 'tab') => void;
  active?: boolean;
  selection?: ScoreSelection | null;
  passage?: PlaybackEndpoints | null;
  onSelectionChange?: (selection: ScoreSelection | null) => void;
  onPassageChange?: (passage: PlaybackEndpoints | null) => void;
  // The App owns the visible fret buffer; the surface forwards editing keys.
  // Returns true when the key was consumed (for example Backspace in a buffer).
  onFretKey?: (selection: ScoreSelection, key: string) => boolean;
  // An Alt+letter notation shortcut (the key's code, e.g. KeyS); whether it was used.
  onNotationKey?: (code: string) => boolean;
  // A notehead dragged on the notation staff to this pitch.
  onPitchDrag?: (selection: ScoreSelection, pitch: number) => void;
  // A note dragged with Alt held onto another beat.
  onNoteMove?: (from: ScoreSelection, to: ScoreSelection) => void;
  // The stem length handle dragged to a shift (tenths of a staff space) on the selected beat.
  onStemLength?: (selection: ScoreSelection, shift: number, up: boolean) => void;
  // Details for a tablature note under the pointer, touched, or keyboard-selected.
  onTabNoteHover?: (target: TabNoteHoverTarget | null) => void;
  tabNoteHoverDescriptionId?: string;
  onBeforeNavigate?: () => boolean;
  exportBlockedReason?: string | null;
  // Edit mode moves playback, view options, parts and Export into the edit
  // workspace through these hosts.
  editChrome?: EditChromeHosts;
  onRenderResult?: (result: { ok: true } | { ok: false; message: string }) => void;
  onPlayerError?: (message: string | null) => void;
  // Opens the editor's context menu for what was right-clicked, long-pressed
  // or reached with the ContextMenu key; the selection is already updated.
  onContextMenu?: (request: ContextMenuRequest) => void;
  controlsRef?: MutableRefObject<PlayerControls | null>;
  onSelectionDelete?: (selection: ScoreSelection) => void;
  sessionKey?: number;
  // Bumped when the colour mode resolves differently (the OS flips while the
  // page is set to match system), so the score re-renders in the new ink.
  colorModeRevision?: number;
}) {
  const defaults = preferences ?? defaultPlayerPreferences();
  const element = useRef<HTMLDivElement>(null);
  const scoreViewport = useRef<HTMLDivElement>(null);
  const scorePaper = useRef<HTMLElement>(null);
  const lyricsSection = useRef<HTMLElement>(null);
  const exportDialog = useRef<HTMLDialogElement>(null);
  const api = useRef<AlphaTabApi | null>(null);
  const renderedDocument = useRef<{ score: Score; preview: MusicXmlPreview | null } | null>(null);
  const editingRef = useRef(editing);
  const activeRef = useRef(active);
  activeRef.current = active;
  const noteMoveRef = useRef(onNoteMove);
  noteMoveRef.current = onNoteMove;
  const pitchDragRef = useRef(onPitchDrag);
  pitchDragRef.current = onPitchDrag;
  const stemLengthRef = useRef(onStemLength);
  stemLengthRef.current = onStemLength;
  const editPartRef = useRef(onEditPart);
  editPartRef.current = onEditPart;
  const selectionRef = useRef<ScoreSelection | null>(selection);
  const passageRef = useRef<PlaybackEndpoints | null>(passage);
  const rangeAnchor = useRef<PlaybackEndpoints | null>(null);
  const selectionCallbackRef = useRef(onSelectionChange);
  const tabNoteHoverCallbackRef = useRef(onTabNoteHover);
  const tabNoteHoverSourceRef = useRef<TabNoteHoverTarget['source'] | null>(null);
  const passageCallbackRef = useRef(onPassageChange);
  const fretKeyCallbackRef = useRef(onFretKey);
  const notationKeyCallbackRef = useRef(onNotationKey);
  const beforeNavigateRef = useRef(onBeforeNavigate);
  const selectionDeleteCallbackRef = useRef(onSelectionDelete);
  const previousSessionKey = useRef(sessionKey);
  const playbackEndpointsRef = useRef<PlaybackEndpoints | null>(null);
  const usingLinearMidi = useRef(false);
  const [updatingScore, setUpdatingScore] = useState(false);
  const updatingScoreRef = useRef(false);
  const renderResultRef = useRef(onRenderResult);
  renderResultRef.current = onRenderResult;
  const playerErrorRef = useRef(onPlayerError);
  playerErrorRef.current = onPlayerError;
  const playerActive = useRef(false);
  const contextMenuRef = useRef(onContextMenu);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  useEffect(() => {
    // Edit-workspace popovers close on an outside press or Escape.
    if (!settingsOpen && !viewOpen) return;
    const close = () => { setSettingsOpen(false); setViewOpen(false); };
    const outside = (event: Event) => { if (!(event.target instanceof Element && event.target.closest('.edit-popover-anchor'))) close(); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', escape); };
  }, [settingsOpen, viewOpen]);
  const keyboardMenuAt = useRef(0);
  contextMenuRef.current = onContextMenu;
  updatingScoreRef.current = updatingScore;
  editingRef.current = editing;
  selectionRef.current = selection;
  passageRef.current = passage;
  selectionCallbackRef.current = onSelectionChange;
  tabNoteHoverCallbackRef.current = onTabNoteHover;
  passageCallbackRef.current = onPassageChange;
  fretKeyCallbackRef.current = onFretKey;
  notationKeyCallbackRef.current = onNotationKey;
  beforeNavigateRef.current = onBeforeNavigate;
  selectionDeleteCallbackRef.current = onSelectionDelete;
  const [ready, setReady] = useState(false);
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const [playing, setPlaying] = useState(false);
  const [error, setErrorState] = useState('');
  const setError = (message: string) => {
    setErrorState(message);
    playerErrorRef.current?.(message || null);
  };
  const [audioRetryRevision, setAudioRetryRevision] = useState(0);
  const [exportNotice, setExportNotice] = useState('');
  const [speed, setSpeed] = useState(defaults.speed);
  const [volume, setVolume] = useState(defaults.volume);
  const [loop, setLoop] = useState(defaults.loop);
  const [metronome, setMetronome] = useState(defaults.metronome);
  const [position, setPosition] = useState({ currentTime: 0, endTime: 0 });
  const [rendered, setRendered] = useState(false);
  const [barsPerRow, setBarsPerRow] = useState(defaults.barsPerRow);
  const [lyricsColumns, setLyricsColumns] = useState(defaults.lyricsColumns);
  const [scoreView, setScoreView] = useState<ScoreView>(defaults.scoreView);
  const [scrollDirection, setScrollDirection] = useState<ScrollDirection>(defaults.scrollDirection);
  const [activeView, setActiveView] = useState<'tablature' | 'lyrics'>('tablature');
  const scoreTabsVisible = !editing || Boolean(preview?.lyricsSection) || activeView === 'lyrics';
  const [exportFormat, setExportFormat] = useState('pdf');
  const [showChordDiagrams, setShowChordDiagrams] = useState(defaults.showChordDiagrams);
  const [multiRests, setMultiRests] = useState(defaults.multiRests);
  const [hideTabClef, setHideTabClef] = useState(defaults.hideTabClef);
  // Standard notation is drawn from the tablature staff's notes, so it can be
  // shown while editing: a click on a notehead selects the same note as its
  // fret number (docs/design/notation-editing.md).
  const [notationPreference, setNotationPreference] = useState(defaults.showNotation);
  const tabSurfaceAvailable = !preview || Boolean(tabStaffOf(preview.score.tracks?.[0])?.tuning?.length);
  const notationShown = editing ? editingSurface === 'notation' || showBoth : notationPreference;
  const notationShownRef = useRef(notationShown);
  notationShownRef.current = notationShown;
  const tabVisible = tabSurfaceAvailable && (!editing || editingSurface === 'tab' || showBoth);
  const [soundFontId, setSoundFontId] = useState(defaults.soundFontId);
  const soundFont = availableSoundFonts.find(option => option.id === soundFontId) ?? availableSoundFonts[0];
  // A score can hold several instruments' parts. The edited part is shown by
  // default (and always while editing); the parts shown are remembered per
  // song. Every part plays, through the mixer.
  const partNames = currentPartNames(preview ?? null);
  // Parts are known by their ids, so what is shown and the mix follow a
  // part when another becomes the edited (first) part.
  const partIds = partNames.map((_, index) => preview?.partIds?.[index] || String(index));
  const partIdsKey = partIds.join(',');
  const partsKey = `playtab.parts.${preview?.filename ?? ''}`;
  const [shownIds, setShownIds] = useState<string[]>(() => storedParts(partsKey, partIds));
  // A part added to the score is shown with the parts already shown.
  const knownIds = useRef({ key: partsKey, ids: partIds });
  useEffect(() => {
    const known = knownIds.current;
    const added = known.key === partsKey ? partIds.filter(id => !known.ids.includes(id)) : [];
    knownIds.current = { key: partsKey, ids: partIds };
    const stored = storedParts(partsKey, partIds);
    const shown = added.length ? [...new Set([...stored, ...added])] : stored;
    setShownIds(shown);
    if (added.length) { try { localStorage.setItem(partsKey, shown.join(',')); } catch { /* storage unavailable: the choice lasts this visit */ } }
  }, [partsKey, partIdsKey]);
  const shownIndexes = partIds.flatMap((id, index) => shownIds.includes(id) ? [index] : []);
  const shownParts = shownIndexes.length ? shownIndexes : [0];
  // Parts are drawn and listed in the file's order; the edited part (the
  // first track) takes its place among them.
  const partOrder = preview?.partOrder;
  const displayOrder = partNames.map((_, index) => index).sort((a, b) => (partOrder?.[a] ?? a) - (partOrder?.[b] ?? b));
  const inDisplayOrder = (indexes: number[]) => displayOrder.filter(index => indexes.includes(index));
  // While editing, the edited part (the first) is always shown, with any
  // other parts chosen drawn in grey around it.
  const renderTracks = partNames.length < 2 ? [0] : inDisplayOrder(editing ? [0, ...shownParts] : shownParts);
  // Entering or leaving the editor redraws other parts shown, dimmed or not.
  const renderTracksKey = `${renderTracks.join(',')}${editing && renderTracks.length > 1 ? ' dimmed' : ''}`;
  const renderTracksRef = useRef(renderTracks);
  renderTracksRef.current = renderTracks;
  const choosePart = (value: number[]) => {
    const ids = value.map(index => partIds[index]);
    setShownIds(ids);
    try { localStorage.setItem(partsKey, ids.join(',')); } catch { /* storage unavailable: the choice lasts this visit */ }
  };
  const [mixById, setMixById] = useState<Record<string, PartMix>>({});
  useEffect(() => { setMixById({}); }, [partsKey]);
  const mix = partIds.map(id => mixById[id] ?? UNMIXED);
  // PartsPanel changes mix with map(), preserving one entry per part id.
  const setMix = (next: PartMix[]) => setMixById(Object.fromEntries(partIds.map((id, index) => [id, next[index]])));
  const mixKey = JSON.stringify(mix);
  const mixRef = useRef(mix);
  mixRef.current = mix;
  const currentPreview = preview ?? null;
  const previewMode = currentPreview !== null;
  useEffect(() => {
    if (previousSessionKey.current === sessionKey) return;
    previousSessionKey.current = sessionKey;
    playbackEndpointsRef.current = null;
    usingLinearMidi.current = false;
  }, [sessionKey]);
  // A score that is switched away from stops playing.
  useEffect(() => {
    if (!active) api.current?.pause();
  }, [active]);
  // A practice range is for listening; edit mode starts with no range.
  useEffect(() => {
    if (!editing) return;
    clearPlaybackRange();
  }, [editing]);
  // Renderer configuration changes need a new instance; score edits do not.
  useEffect(() => {
    setReady(false); setPlaying(false); setRendered(false); setError(''); setExportNotice('');
    setPosition({ currentTime: 0, endTime: 0 });
    const base = '/notation/';
    const layoutMode = scoreView !== 'continuous' || scrollDirection !== 'horizontal' ? 'page' : 'horizontal';
    const instance = new AlphaTabApi(element.current!, {
      core: { fontDirectory: `${base}font/`, includeNoteBounds: true, useWorkers: !previewMode && !hideTabClef, enableLazyLoading: !previewMode && !hideTabClef },
      // Keep TAB duration marks visible alongside standard notation. alphaTab's
      // automatic mode hides them whenever a standard staff is also displayed.
      notation: { rhythmMode: TabRhythmMode.ShowWithBars },
      // 1.0 puts the staff at 13 px; TablEdit prints 9.35 pt (12.5 px). 1.1 was 14 px.
      // A little extra band padding keeps one-line annotations clear of beams
      // by the same margin that stacked labels get naturally.
      display: { scale: 1, barsPerRow, layoutMode, effectBandPaddingBottom: 4 },
      player: {
        enablePlayer: true, soundFont: `${base}soundfont/${soundFont.filename}`,
        // alphaTab's AudioWorklet output now passes the start/pause smoke
        // tests and avoids the legacy ScriptProcessor scheduling path.
        outputMode: PlayerOutputMode.WebAudioAudioWorklets,
        enableCursor: true, enableUserInteraction: !editingRef.current,
        scrollElement: scrollDirection === 'horizontal' ? scoreViewport.current! : 'html',
      },
    });
    api.current = instance;
    // alphaTab draws score text from its own render resources (Georgia and
    // Arial by default) and its ink from the colour entries beside them, so the
    // stored appearance is applied before the render.
    isolateScoreFonts(instance.settings.display.resources);
    applyScoreFace(instance.settings.display.resources, appearance.scoreFace);
    applyScoreScale(instance.settings.display.resources, appearance.scoreScale);
    applyScoreColours(instance.settings.display.resources, applyColorMode(appearance.colorMode));
    showScoreInfo(instance, !editingRef.current);
    // alphaTab reports its own note and beat presses after the staff handler
    // below has already chosen the precise target (for example a string on a
    // rest); those later reports must not replace that choice.
    let staffHandledAt = 0;
    const staffJustHandled = () => Date.now() - staffHandledAt < 300;
    const selectNote = (note: model.Note) => {
      if (editingRef.current && !staffJustHandled() && onEditedPart(note.beat)) {
        element.current?.focus({ preventScroll: true });
        const source = note as model.Note & { playtabMappingReason?: string };
        selectionCallbackRef.current?.(selectionFromNote(note, source.playtabMappingReason));
      }
    };
    const selectBeat = (beat: model.Beat) => {
      if (editingRef.current && beat.notes.length === 0 && !staffJustHandled() && onEditedPart(beat)) {
        element.current?.focus({ preventScroll: true });
        selectionCallbackRef.current?.(selectionFromBeat(beat));
      }
    };
    const detachNoteMouseDown = instance.noteMouseDown.on(selectNote);
    const detachBeatMouseDown = instance.beatMouseDown.on(selectBeat);
    const detachEditingStaffInteraction = createEditingStaffInteractionHandler(element.current!, instance, scoreView, (selection, extend, scope = 'beat') => {
      staffHandledAt = Date.now();
      if (editingRef.current) {
        element.current?.focus({ preventScroll: true });
        const span = scope === 'measure' ? measureSpan(selection) : { start: selection, end: selection };
        if (!span) return;
        if (extend && selectionRef.current) extendRange(span);
        else if (scope === 'measure') { rangeAnchor.current = span; passageCallbackRef.current?.(span); }
        else { rangeAnchor.current = null; passageCallbackRef.current?.(null); }
        selectionCallbackRef.current?.(span.start === selection ? selection : span.start);
      }
    }, (selection, scope, x, y) => {
      if (!editingRef.current || !contextMenuRef.current) return false;
      element.current?.focus({ preventScroll: true });
      const passage = passageRef.current;
      if (withinRange(passage, selection) && scope === 'beat') { contextMenuRef.current({ x, y, scope: 'range' }); return true; }
      if (scope === 'measure') {
        const span = measureSpan(selection);
        if (!span) return false;
        rangeAnchor.current = span;
        passageCallbackRef.current?.(span);
        selectionCallbackRef.current?.(span.start);
      } else {
        rangeAnchor.current = null;
        passageCallbackRef.current?.(null);
        selectionCallbackRef.current?.(selection);
      }
      contextMenuRef.current({ x, y, scope });
      return true;
    }, () => Date.now() - keyboardMenuAt.current < 1000, (trackIndex, selection) => {
      staffHandledAt = Date.now();
      if (editingRef.current) editPartRef.current?.(trackIndex, selection);
    }, (selection, pitch) => {
      if (editingRef.current) pitchDragRef.current?.(selection, pitch);
    }, (from, to) => {
      if (editingRef.current) noteMoveRef.current?.(from, to);
    }, target => {
      tabNoteHoverSourceRef.current = target?.source ?? null;
      tabNoteHoverCallbackRef.current?.(target);
    });
    let detachPaginatedInteraction: (() => void) | undefined;
    let detachPaginatedSelection: (() => void) | undefined;
    if (scoreView !== 'continuous') {
      instance.customCursorHandler = createPaginatedCursorHandler(element.current!);
      detachPaginatedInteraction = createPaginatedInteractionHandlers(element.current!, instance, () => editingRef.current);
      detachPaginatedSelection = instance.playbackRangeHighlightChanged.on(event => {
        mapPaginatedSelection(element.current!, event.highlightBlocks ?? []);
      });
    }
    const pageScroll = scoreView !== 'continuous' && scrollDirection === 'horizontal' ? createHorizontalPageScrollHandler(element.current!, scoreViewport.current!) : null;
    instance.customScrollHandler = playbackOnlyScrollHandler(instance, pageScroll, () => playerActive.current);
    instance.playbackSpeed = speed;
    instance.masterVolume = volume;
    instance.isLooping = loop;
    instance.metronomeVolume = metronome ? 0.6 : 0;
    instance.playerReady.on(() => setReady(true));
    instance.playerStateChanged.on(event => { playerActive.current = event.state === 1; setPlaying(event.state === 1); });
    instance.playerPositionChanged.on(event => setPosition({ currentTime: event.currentTime, endTime: event.endTime }));
    instance.renderFinished.on(() => {
      renderResultRef.current?.({ ok: true });
      setRendered(true);
      const activeRange = playbackEndpointsRef.current;
      if (activeRange && instance.score) {
        const ticks = writtenPlaybackRange(instance.score, activeRange);
        if (ticks) {
          usingLinearMidi.current = scoreHasRepeats(instance.score);
          if (usingLinearMidi.current) instance.player?.loadMidiFile(linearAuditionMidi(instance.score));
          instance.playbackRange = ticks;
          instance.tickPosition = ticks.startTick;
        } else {
          playbackEndpointsRef.current = null;
          instance.playbackRange = null;
        }
      }
      setUpdatingScore(false);
      const surface = element.current?.querySelector('.at-surface');
      const finishLayout = () => {
        if (scoreView !== 'continuous' && surface instanceof HTMLElement) paginateAlphaTabSurface(surface, scoreView, scrollDirection === 'horizontal');
        renderSelectionOverlay();
      };
      if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(finishLayout);
      else finishLayout();
    });
    // alphaTab rebuilds its bounds lookup only after rendering finishes, so
    // a selection drawn at renderFinished can miss a layout change; draw it
    // again once the new bounds exist.
    instance.postRenderFinished.on(() => {
      if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(renderSelectionOverlay);
      else renderSelectionOverlay();
    });
    instance.error.on(error => {
      const message = error.message || 'Notation or audio could not load.';
      setError(message);
      renderResultRef.current?.({ ok: false, message });
    });
    // alphaTab reloads its MIDI on every render, resetting the mixer.
    instance.midiLoaded.on(() => applyMix(instance, mixRef.current));
    renderDocument(instance, score, currentPreview, showChordDiagrams, hideTabClef, false, renderTracksRef.current, notationShown, editingRef.current, multiRests, tabVisible);
    renderedDocument.current = { score, preview: currentPreview };
    return () => {
      // alphaTab's event subscriptions always return their unsubscribe function.
      detachNoteMouseDown();
      detachBeatMouseDown();
      detachEditingStaffInteraction();
      detachPaginatedInteraction?.();
      detachPaginatedSelection?.();
      instance.destroy();
      api.current = null;
      renderedDocument.current = null;
    };
  }, [previewMode, scoreView, barsPerRow, scrollDirection, showChordDiagrams, multiRests, hideTabClef, notationShown, tabVisible, soundFont, audioRetryRevision, appearance.scoreFace, appearance.scoreScale, appearance.colorMode, colorModeRevision]);

  // Showing other parts draws the same score again with those tracks.
  const renderedTracks = useRef(renderTracksKey);
  useEffect(() => {
    const instance = api.current;
    if (!instance || renderedTracks.current === renderTracksKey) return;
    renderedTracks.current = renderTracksKey;
    renderDocument(instance, score, currentPreview, showChordDiagrams, hideTabClef, false, renderTracksRef.current, notationShown, editingRef.current, multiRests, tabVisible);
  }, [renderTracksKey]);
  // This follows the initialization effect, which installs the current renderer.
  useEffect(() => { applyMix(api.current!, mix); }, [mixKey]);

  // Keep the existing surface mounted so the document height cannot collapse on each edit.
  useLayoutEffect(() => {
    const instance = api.current;
    const previous = renderedDocument.current;
    if (!instance || (previous?.score === score && previous.preview === currentPreview)) return;
    // alphaTab scrolls to its cursor whenever playback pauses, so an edit
    // only stops playback that is actually running; stopping never scrolls.
    if (instance.playerState === 1) instance.stop();
    setPlaying(false);
    setUpdatingScore(true);
    try {
      renderDocument(instance, score, currentPreview, showChordDiagrams, hideTabClef, true, renderTracksRef.current, notationShown, editingRef.current, multiRests, tabVisible);
    } catch (failure) {
      setUpdatingScore(false);
      renderResultRef.current?.({ ok: false, message: (failure as Error).message || 'The score could not be rendered.' });
    }
    renderedDocument.current = { score, preview: currentPreview };
  }, [score, currentPreview, showChordDiagrams, hideTabClef]);

  useEffect(() => {
    // The renderer is created by the effect before this one.
    const instance = api.current!;
    instance.settings.player.enableUserInteraction = !editing;
    // Practice ranges belong to the practice surface. Drop their marker when
    // changing modes, and discard the stored playback range on entry to edit.
    instance.clearPlaybackRangeHighlight();
    if (editing) clearPlaybackRange();
    const shown = instance.settings.notation.elements.get(NotationElement.ScoreTitle) !== false;
    if (shown === !editing) return;
    showScoreInfo(instance, !editing);
    instance.updateSettings();
    if (instance.score) {
      showTuningLegend(instance.score, !editing);
      applyMultiRests(instance.score, renderTracksRef.current, multiRests && !editing);
      instance.render();
    }
  }, [editing]);
  useEffect(() => {
    // Playback scrolls the current system to the top of the window; in the
    // edit workspace that top is covered by the sticky title bar and ribbon.
    const instance = api.current!;
    const chrome = editChrome ? queryShown<HTMLElement>(".edit-chrome") : null;
    const update = () => { instance.settings.player.scrollOffsetY = chrome ? -Math.ceil(chrome.getBoundingClientRect().height + 12) : 0; };
    if (!chrome || typeof ResizeObserver !== 'function') {
      update();
      return;
    }
    // The observer reports the bar's size once it is laid out; measuring it
    // here would force a layout of the whole score after every render.
    const observer = new ResizeObserver(update);
    observer.observe(chrome);
    return () => observer.disconnect();
  });

  function renderSelectionOverlay() {
    const root = element.current;
    const currentApi = api.current;
    const currentSelection = selectionRef.current;
    if (!root) return;
    if (editingRef.current && currentApi) {
      const passage = passageRef.current;
      const start = passage && currentApi.score && resolveSelectionTarget(currentApi.score, passage.start)?.beat;
      const end = passage && currentApi.score && resolveSelectionTarget(currentApi.score, passage.end)?.beat;
      if (start && end && start !== end) currentApi.highlightPlaybackRange(start, end);
      else currentApi.clearPlaybackRangeHighlight();
    }
    root.querySelectorAll('.editor-note-selection, .editor-stem-handle').forEach(node => node.remove());
    if (!editingRef.current || !currentApi || !currentSelection) return;
    const renderedScore = currentApi.score;
    const target = renderedScore ? resolveSelectionTarget(renderedScore, currentSelection) : null;
    if (!target) {
      // The score no longer has the selected place (an undo removed it): the selection moves to the nearest one.
      const nearest = renderedScore ? nearestSelectionTarget(renderedScore, currentSelection) : null;
      if (nearest) selectionCallbackRef.current?.(nearest.selection);
      return;
    }
    // The place is still there, but what it holds may have changed (an undo restored a fret): the selection takes the score's values.
    if (target.selection.fret !== currentSelection.fret || target.selection.noteId !== currentSelection.noteId) {
      selectionCallbackRef.current?.(target.selection);
      return;
    }
    const lookup = currentApi.boundsLookup;
    const firstBounds = lookup?.findBeat(target.beat);
    if (!lookup || !firstBounds) return;
    // With standard notation shown, a note is in the bounds twice, once per
    // staff row: its notehead and its fret number. Both are outlined.
    const sameNote = (item: { note: model.Note }) => item.note === target.note || item.note.id === target.note?.id;
    const matches = target.note ? allBeatBounds(lookup, target.beat).flatMap(beatBounds => (beatBounds.notes ?? []).filter(sameNote).map(noteBounds => ({ beatBounds, noteBounds }))) : [];
    // A drum part's percussion staff outlines the same hit.
    const twinMatches = target.note ? percussionTwins(target.beat, target.note).flatMap(twin => allBeatBounds(lookup, twin.beat)
      .flatMap(beatBounds => (beatBounds.notes ?? []).filter(item => item.note === twin.note).map(noteBounds => ({ beatBounds, noteBounds })))) : [];
    const outlineSelection = (beatBounds: NonNullable<typeof firstBounds>, noteBounds: (typeof matches)[number]['noteBounds'] | undefined) => {
    const bounds = noteBounds?.noteHeadBounds ?? { ...beatBounds.visualBounds };
    if (!noteBounds && currentSelection!.string !== null && lookup) {
      const rows = editingStringRows(lookup, target.beat);
      const cellHeight = Math.max(12, rows.spacing - 2);
      bounds.y = rows.top + (currentSelection!.string - 1) * rows.spacing - cellHeight / 2;
      bounds.h = cellHeight;
      bounds.x = beatBounds.onNotesX;
      bounds.w = 14;
    }
    const surface = root.querySelector<HTMLElement>('.at-surface') ?? root;
    const position = scoreView === 'continuous' ? { x: 0, y: bounds.y } : paginatedCursorPosition(root, bounds.y);
    if (noteBounds && target.note) {
      // The rendered SVG text, not alphaTab's shared chord bounds, determines
      // the actual white interruption in the staff line for each fret.
      const surfaceRect = surface.getBoundingClientRect();
      const scaleX = surfaceRect.width / (surface.offsetWidth || surfaceRect.width) || 1;
      const scaleY = surfaceRect.height / (surface.offsetHeight || surfaceRect.height) || 1;
      const expectedX = surfaceRect.left + (beatBounds.onNotesX + position.x) * scaleX;
      const expectedY = surfaceRect.top + (position.y + bounds.h / 2) * scaleY;
      const selectedFret = String(target.note.fret);
      const glyph = Array.from(surface.querySelectorAll<SVGTextElement>('svg text'))
        .filter(item => item.textContent?.trim() === selectedFret)
        .map(item => ({ item, rect: item.getBoundingClientRect() }))
        .sort((a, b) => Math.abs(a.rect.x + a.rect.width / 2 - expectedX) + Math.abs(a.rect.y + a.rect.height / 2 - expectedY)
          - Math.abs(b.rect.x + b.rect.width / 2 - expectedX) - Math.abs(b.rect.y + b.rect.height / 2 - expectedY))[0];
      if (glyph && Math.abs(glyph.rect.x + glyph.rect.width / 2 - expectedX) < 20 * scaleX
        && Math.abs(glyph.rect.y + glyph.rect.height / 2 - expectedY) < 10 * scaleY) {
        const textBounds = glyph.item.getBBox();
        const frame = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        frame.setAttribute('class', 'editor-note-selection editor-note-selection-svg');
        frame.setAttribute('aria-hidden', 'true');
        frame.setAttribute('data-note-id', String(target.note.id));
        frame.setAttribute('x', String(textBounds.x - 2));
        frame.setAttribute('y', String(textBounds.y - 1));
        frame.setAttribute('width', String(textBounds.width + 4));
        frame.setAttribute('height', String(textBounds.height + 2));
        frame.setAttribute('rx', '2');
        glyph.item.parentNode?.insertBefore(frame, glyph.item.parentNode.firstChild);
        return;
      }
    }
    const overlay = document.createElement('div');
    overlay.className = `editor-note-selection editor-note-selection-html${noteBounds ? ' editor-note-selection-html-note' : ' editor-note-selection-empty'}`;
    overlay.setAttribute('aria-hidden', 'true');
    overlay.dataset.noteId = String(target.note?.id ?? '');
    overlay.style.left = `${bounds.x + position.x - (noteBounds ? 2 : bounds.w / 2)}px`;
    overlay.style.top = `${position.y - (noteBounds ? 1 : 0)}px`;
    overlay.style.width = `${noteBounds ? bounds.w + 4 : bounds.w}px`;
    overlay.style.height = `${noteBounds ? bounds.h + 2 : bounds.h}px`;
    surface.append(overlay);
    };
    for (const { beatBounds, noteBounds } of matches.length ? [...matches, ...twinMatches] : [{ beatBounds: firstBounds, noteBounds: undefined }]) outlineSelection(beatBounds, noteBounds);
    const passage = passageRef.current;
    renderStemHandle(root, firstBounds, Boolean(passage && compareSelections(passage.start, passage.end) !== 0));
  }

  // The stem length handle: a square at the end of a selected beat's stem, dragged up or down to lengthen or
  // shorten it in half staff spaces (decision 68). One beat only, and only where the notation is shown.
  function renderStemHandle(root: HTMLElement, bounds: { beat: model.Beat }, ranged: boolean) {
    const end = stemEndOfBounds(bounds);
    if (!end || !end.moves || ranged || !editingRef.current || !notationShownRef.current || !stemLengthRef.current) return;
    const surface = root.querySelector<HTMLElement>('.at-surface') ?? root;
    const surfaceRect = surface.getBoundingClientRect();
    const scale = surfaceRect.height / (surface.offsetHeight || surfaceRect.height) || 1;
    const position = scoreView === 'continuous' ? { x: 0, y: end.y } : paginatedCursorPosition(root, end.y);
    const start = stemShiftOf(bounds.beat);
    const pixelsPerSpace = end.space * scale;
    const handle = document.createElement('button');
    handle.type = 'button';
    handle.className = 'editor-stem-handle';
    handle.setAttribute('aria-label', 'Stem length handle');
    handle.title = 'Drag up or down to change the stem length. The Stem length and beam slant commands in the palette do the same from the keyboard.';
    handle.tabIndex = -1;
    handle.style.left = `${end.x + position.x - 12}px`;
    handle.style.top = `${position.y - 12}px`;
    surface.append(handle);
    // The drag: the handle follows the pointer in half-space steps, and the stem is set on release (one edit).
    let drag: { id: number; startY: number; shift: number } | null = null;
    const show = (shift: number) => {
      handle.style.transform = `translateY(${-(shift - start) / 10 * pixelsPerSpace}px)`;
    };
    const finish = (commit: boolean) => {
      const shift = drag!.shift;
      drag = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', escape, true);
      handle.style.transform = '';
      const selected = selectionRef.current;
      if (commit && selected && shift !== start) stemLengthRef.current?.(selected, shift, end.up);
    };
    const move = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      drag.shift = stemShiftForDrag(start, drag.startY - event.clientY, pixelsPerSpace);
      show(drag.shift);
    };
    const release = (event: PointerEvent) => { if (drag && event.pointerId === drag.id) finish(true); };
    const cancel = (event: PointerEvent) => { if (drag && event.pointerId === drag.id) finish(false); };
    // Escape takes the drag back before the editor sees the key.
    const escape = (event: KeyboardEvent) => { if (event.key !== 'Escape' || !drag) return; event.preventDefault(); event.stopImmediatePropagation(); finish(false); };
    // The handle keeps its presses to itself, so the staff under it is not selected too.
    for (const type of ['mousedown', 'pointerdown', 'click'] as const) handle.addEventListener(type, event => event.stopPropagation());
    handle.addEventListener('pointerdown', event => {
      if (event.button !== 0 || drag) return;
      event.preventDefault();
      drag = { id: event.pointerId, startY: event.clientY, shift: start };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', release);
      window.addEventListener('pointercancel', cancel);
      window.addEventListener('keydown', escape, true);
    });
  }

  // The fixed end of a range while it is extended by Shift-click, dragging
  // or Shift+arrows; a measure click anchors the whole measure.
  function currentAnchor(): PlaybackEndpoints {
    const passage = passageRef.current;
    const anchor = rangeAnchor.current;
    if (passage && anchor && compareSelections(passage.start, anchor.start) <= 0 && compareSelections(anchor.end, passage.end) <= 0) return anchor;
    if (passage) return { start: passage.start, end: passage.start };
    // Both range-extension callers require a current selection.
    return { start: selectionRef.current!, end: selectionRef.current! };
  }

  function extendRange(span: PlaybackEndpoints) {
    const anchor = currentAnchor();
    rangeAnchor.current = anchor;
    passageCallbackRef.current?.({
      start: compareSelections(anchor.start, span.start) <= 0 ? anchor.start : span.start,
      end: compareSelections(anchor.end, span.end) >= 0 ? anchor.end : span.end,
    });
  }

  function voiceLocations(voice: number) {
    const targets = selectionTargetsForNavigation();
    const reference = selectionRef.current ?? targets[0]?.selection;
    return targets.filter(target => target.selection.voice === voice && target.selection.staff === reference?.staff && target.selection.track === reference?.track)
      .reduce<ScoreSelection[]>((events, target) => {
        if (!events.some(existing => sameLocation(existing, target.selection))) events.push(target.selection);
        return events;
      }, []);
  }

  function measureSpan(selection: ScoreSelection): PlaybackEndpoints | null {
    const events = voiceLocations(selectionRef.current?.voice ?? selection.voice).filter(item => item.measure === selection.measure);
    return events.length ? { start: events[0], end: events[events.length - 1] } : null;
  }

  function extendByKeyboard(direction: 'left' | 'right', byMeasure: boolean) {
    const current = selectionRef.current;
    if (!current) return;
    if (beforeNavigateRef.current && !beforeNavigateRef.current()) return;
    const events = voiceLocations(current.voice);
    const index = events.findIndex(item => sameLocation(item, current));
    if (index < 0) return;
    let next: ScoreSelection | undefined;
    if (!byMeasure) next = events[index + (direction === 'right' ? 1 : -1)];
    else if (direction === 'right') {
      // To the end of this measure, then to the end of each following one.
      const endOfMeasure = events.filter(item => item.measure === current.measure).at(-1)!;
      const target = sameLocation(endOfMeasure, current) ? current.measure + 1 : current.measure;
      next = events.filter(item => item.measure === target).at(-1);
    } else {
      const startOfMeasure = events.find(item => item.measure === current.measure)!;
      const target = sameLocation(startOfMeasure, current) ? current.measure - 1 : current.measure;
      next = events.find(item => item.measure === target);
    }
    if (!next) return;
    extendRange({ start: next, end: next });
    selectionCallbackRef.current?.(next);
  }

  function selectAllBeats() {
    const events = voiceLocations(selectionRef.current?.voice ?? 1);
    if (!events.length) return;
    const all = { start: events[0], end: events[events.length - 1] };
    rangeAnchor.current = all;
    passageCallbackRef.current?.(all);
    if (!selectionRef.current) selectionCallbackRef.current?.(events[0]);
  }

  function selectionTargetsForNavigation() {
    return api.current?.score ? buildSelectionTargets(api.current.score).sort((a, b) => compareSelections(a.selection, b.selection)) : [];
  }

  function navigateSelection(direction: 'left' | 'right' | 'up' | 'down') {
    // A valid buffered fret is committed once before moving; an invalid one
    // keeps the selection so the error can be corrected.
    if (beforeNavigateRef.current && !beforeNavigateRef.current()) return;
    const current = selectionRef.current;
    const targets = selectionTargetsForNavigation();
    if (targets.length === 0) return;
    // A keyboard-only user starts from the first beat of the score.
    if (!current) { selectionCallbackRef.current?.(targets[0].selection); return; }
    const sameBeat = (target: SelectionTarget) => sameLocation(target.selection, current);
    if (direction === 'up' || direction === 'down') {
      const currentString = current.string ?? 1;
      const strings = staffStrings(tabStaffOf(api.current?.score?.tracks?.[0]));
      const nextString = Math.max(1, Math.min(strings, currentString + (direction === 'up' ? -1 : 1)));
      const candidates = targets.filter(target => sameBeat(target) && target.selection.string === nextString);
      const nearest = candidates[0] ?? targets.filter(target => sameBeat(target) && target.selection.string !== null)
        // The filtered targets all have a string.
        .sort((a, b) => Math.abs(a.selection.string! - nextString) - Math.abs(b.selection.string! - nextString))[0];
      selectionCallbackRef.current?.(nearest?.selection ?? { ...current, noteId: null, fret: null, string: nextString, kind: 'empty' });
      return;
    }
    const orderedLocations = targets.filter(target => target.selection.track === current.track && target.selection.staff === current.staff && target.selection.voice === current.voice)
      .reduce<SelectionTarget[]>((events, target) => {
        if (!events.some(existing => sameLocation(existing.selection, target.selection))) events.push(target);
        return events;
      }, []);
    const currentIndex = orderedLocations.findIndex(target => sameLocation(target.selection, current));
    const step = direction === 'right' ? 1 : -1;
    const nextLocation = orderedLocations[currentIndex + step];
    if (!nextLocation) return;
    const sameString = current.string === null ? null : targets.find(target => sameLocation(target.selection, nextLocation.selection) && target.selection.string === current.string);
    selectionCallbackRef.current?.((sameString ?? nextLocation).selection);
  }

  function handleEditorKeyDown(event: { key: string; preventDefault: () => void; target?: EventTarget | null; shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; code?: string }) {
    tabNoteHoverSourceRef.current = 'keyboard';
    const key = event.key.toLowerCase();
    const binding = bindingOf(event);
    if (binding?.id === 'select-all') {
      event.preventDefault();
      selectAllBeats();
      return;
    }
    if (binding?.id === 'context-menu') {
      if (!contextMenuRef.current || !selectionRef.current) return;
      event.preventDefault();
      keyboardMenuAt.current = Date.now();
      // This React key handler belongs to the mounted notation element.
      const anchor = element.current!.querySelector('.editor-note-selection')?.getBoundingClientRect()
        ?? element.current!.getBoundingClientRect();
      const current = selectionRef.current;
      const passage = passageRef.current;
      contextMenuRef.current({ x: anchor.left + anchor.width / 2, y: anchor.bottom, scope: withinRange(passage, current) ? 'range' : 'beat' });
      return;
    }
    if (binding?.id === 'extend-beat' || binding?.id === 'extend-measure') {
      event.preventDefault();
      extendByKeyboard(key === 'arrowleft' ? 'left' : 'right', binding.id === 'extend-measure');
      return;
    }
    if (binding?.id === 'play-pause' && event.target instanceof Node && element.current?.contains(event.target)) {
      event.preventDefault();
      togglePlayback();
      return;
    }
    if (binding?.id === 'switch-part') {
      // The part shown below or above becomes the edited part, going round.
      event.preventDefault();
      const shown = renderTracksRef.current.filter(index => index === 0 || editableTrack(api.current?.score?.tracks?.[index]));
      const at = shown.indexOf(0);
      const next = shown.length > 1 ? shown[(at + (key === 'arrowdown' ? 1 : -1) + shown.length) % shown.length] : undefined;
      if (next !== undefined && next !== 0) editPartRef.current?.(next, selectionRef.current);
      return;
    }
    if (binding?.id === 'navigate-beat' || binding?.id === 'navigate-string') {
      event.preventDefault();
      navigateSelection(key.slice(5) as 'left' | 'right' | 'up' | 'down');
      return;
    }
    const current = selectionRef.current;
    if (!current) return;
    if (binding?.id === 'backspace' || binding?.id === 'delete') {
      event.preventDefault();
      if (binding.id === 'backspace' && fretKeyCallbackRef.current?.(current, 'Backspace')) return;
      selectionDeleteCallbackRef.current?.(current);
      return;
    }
    if (binding?.id === 'fret' || binding?.id === 'enter' || binding?.id === 'escape') {
      const consumed = (current.string !== null || /^[0-9]$/.test(event.key)) && Boolean(fretKeyCallbackRef.current?.(current, event.key));
      if (consumed) event.preventDefault();
      else if (binding.id === 'escape' && passageRef.current) {
        // Escape clears the range once no typed fret is left to cancel.
        event.preventDefault();
        rangeAnchor.current = null;
        passageCallbackRef.current?.(null);
      }
      return;
    }
    // Alt+letter runs a notation command on the selected beat or range.
    if (event.altKey && !event.ctrlKey && !event.metaKey && /^Key[A-Z]$/.test(event.code ?? "") && notationKeyCallbackRef.current?.(event.code!)) { event.preventDefault(); return; }
    // Plain letters are offered to the editor for Music Notation pitch entry.
    if (/^[a-z+\-',.]$/.test(key) && !event.altKey && !event.ctrlKey && !event.metaKey && fretKeyCallbackRef.current?.(current, key)) { event.preventDefault(); return; }
    // Tab leaves the surface normally after committing a buffered fret.
    if (key === 'tab') fretKeyCallbackRef.current?.(current, 'Tab');
  }

  useEffect(() => {
    // Capture before alphaTab's canvas handlers so a redraw or canvas focus
    // cannot swallow the selected target's editing keys.
    const onDocumentKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!editingRef.current || !activeRef.current) return;
      const target = event.target instanceof HTMLElement ? event.target : document.activeElement;
      if (target instanceof HTMLElement && (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'SUMMARY', 'A'].includes(target.tagName)
        || target.closest('[role="button"], [role="menu"], [contenteditable="true"], dialog'))) return;
      handleEditorKeyDown(event);
    };
    document.addEventListener('keydown', onDocumentKeyDown, true);
    return () => document.removeEventListener('keydown', onDocumentKeyDown, true);
  }, []);

  useEffect(() => {
    if (editing && selection && api.current?.score) {
      const target = resolveSelectionTarget(api.current.score, selection);
      if (target && !sameSelectionIdentity(selection, target.selection)) selectionCallbackRef.current?.(target.selection);
    }
    if (!editing || !selection) {
      renderSelectionOverlay();
      return;
    }
    const update = () => renderSelectionOverlay();
    if (typeof window.requestAnimationFrame === 'function') {
      const frame = window.requestAnimationFrame(update);
      return () => window.cancelAnimationFrame(frame);
    }
    update();
  }, [editing, selection, passage, scoreView, scrollDirection]);

  useEffect(() => {
    if (tabNoteHoverSourceRef.current !== 'keyboard') return;
    if (!editing || !selection || selection.kind !== 'note' || selection.string === null || !api.current || document.activeElement !== element.current) {
      tabNoteHoverSourceRef.current = null;
      tabNoteHoverCallbackRef.current?.(null);
      return;
    }
    const point = screenPointForTabNote(element.current!, api.current, scoreView, selection);
    if (point) tabNoteHoverCallbackRef.current?.({ selection, ...point, source: 'keyboard' });
  }, [editing, selection, scoreView]);

  const baseTempo = preview?.score.tempo ?? score.tempo;
  const maxPlaybackSpeed = Math.max(
    DEFAULT_MAX_PLAYBACK_SPEED,
    Math.ceil((MAX_PLAYBACK_BPM / baseTempo) / PLAYBACK_SPEED_STEP) * PLAYBACK_SPEED_STEP,
  );
  function playSelection() {
    const instance = api.current;
    const currentSelection = selectionRef.current;
    const endpoints = passageRef.current
      ?? (currentSelection ? { start: currentSelection, end: currentSelection } : playbackEndpointsRef.current);
    if (!instance?.score || !endpoints || !readyRef.current || updatingScoreRef.current) return;
    const ticks = writtenPlaybackRange(instance.score, endpoints);
    if (!ticks) { setError('The selected passage cannot be mapped to playable score beats.'); return; }
    if (playerActive.current) instance.stop();
    usingLinearMidi.current = scoreHasRepeats(instance.score);
    if (usingLinearMidi.current) instance.player?.loadMidiFile(linearAuditionMidi(instance.score));
    instance.playbackRange = ticks;
    instance.tickPosition = ticks.startTick;
    playbackEndpointsRef.current = endpoints;
    instance.play();
  }
  // Plays from the selected beat to the end of the score.
  function playFrom() {
    const instance = api.current;
    const current = selectionRef.current;
    if (!instance?.score || !current || !readyRef.current || updatingScoreRef.current) return;
    const ticks = writtenPlaybackRange(instance.score, { start: current, end: current });
    if (!ticks) { setError('The selected beat cannot be mapped to a playable position.'); return; }
    if (playerActive.current) instance.stop();
    clearPlaybackRange();
    instance.tickPosition = ticks.startTick;
    instance.play();
  }
  function togglePlayback() {
    // The renderer is created by the effect that also attaches the key handler, and only that effect's cleanup clears it.
    const instance = api.current!;
    if (updatingScoreRef.current) { instance.pause(); return; }
    if (playerActive.current) { instance.pause(); return; }
    if (editingRef.current && (selectionRef.current || passageRef.current || playbackEndpointsRef.current)) {
      playSelection();
      return;
    }
    instance.playPause();
  }
  // A piano key sounds its pitch on the edited part's channel, so it sounds like the banjo.
  function playPitch(pitch: number) {
    const instance = api.current;
    if (!instance?.player || !readyRef.current) return;
    instance.player.playOneTimeMidiFile(pitchNoteMidi(pitch, instance.score?.tracks[0]?.playbackInfo.primaryChannel ?? 0));
  }
  if (controlsRef) controlsRef.current = {
    playFrom, playSelection, playPitch, canPlay: Boolean(ready && !updatingScore && !error),
    openExport: () => { if (exportBlocked) setError(exportBlocked); else openExportDialog(); },
  };
  function clearPlaybackRange() {
    clearPlayerPlaybackRange(api.current, usingLinearMidi.current);
    usingLinearMidi.current = false;
    playbackEndpointsRef.current = null;
  }
  function restartPlayback() {
    const instance = api.current!;
    instance.stop();
    const endpoints = playbackEndpointsRef.current;
    const ticks = endpoints && instance.score ? writtenPlaybackRange(instance.score, endpoints) : null;
    instance.tickPosition = ticks?.startTick ?? 0;
  }
  const transport = { ready: ready && !error, updating: updatingScore, playing, ...position, onRestart: restartPlayback,
    onPlayPause: togglePlayback };
  const retryAudio = error && <button type="button" className="retry-audio" onClick={() => { setError(''); setAudioRetryRevision(value => value + 1); }}>Retry audio</button>;
  const speedControl = <label className="speed-control">
      <span className="speed-value">{Math.round(baseTempo * speed)} <span>BPM</span></span>
      <input aria-label="Playback speed" type="range" min="0.25" max={maxPlaybackSpeed} step={PLAYBACK_SPEED_STEP} value={speed} onChange={e => { const value = Number(e.target.value); setSpeed(value); onPreferencesChange?.({ speed: value }); setPlaybackProperty(api.current, 'playbackSpeed', value); }} />
      <small>{Math.round(speed * 100)}%</small>
    </label>;
  const volumeControl = <label className="volume-control">
      <span className="volume-value">Volume <small>{Math.round(volume * 100)}%</small></span>
      <input aria-label="Playback volume" type="range" min="0" max="1" step="0.01" value={volume} onChange={e => { const value = Number(e.target.value); setVolume(value); onPreferencesChange?.({ volume: value }); setPlaybackProperty(api.current, 'masterVolume', value); }} />
    </label>;
  const toggleLoop = () => { const value = !loop; setLoop(value); onPreferencesChange?.({ loop: value }); setPlaybackProperty(api.current, 'isLooping', value); };
  const clickButton = <button aria-pressed={metronome} onClick={() => { const value = !metronome; setMetronome(value); onPreferencesChange?.({ metronome: value }); setPlaybackProperty(api.current, 'metronomeVolume', value ? 0.6 : 0); }}><Icon name="metronome" size={14} />Click</button>;
  const soundBankControl = availableSoundFonts.length > 1 && <label className="soundfont-control">Sound bank
      <select aria-label="Sound bank" value={soundFont.id} onChange={e => { setSoundFontId(e.target.value); onPreferencesChange?.({ soundFontId: e.target.value }); }}>
        {availableSoundFonts.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select>
    </label>;
  const partsNote = editing
    ? `Editing ${partNames[0]}. To edit another part, click its name or one of its notes.`
    : soundFont.id === preferredSoundFontId ? 'This sound bank has only a banjo. Choose a General MIDI sound bank to hear the other parts.' : undefined;
  const partsColumn = editChrome?.parts ?? null;
  const partsPanel = partNames.length > 1 && <PartsPanel collapsible={Boolean(partsColumn)} order={displayOrder} names={partNames} tracks={preview!.score.tracks} shown={renderTracks} onShowChange={choosePart}
    mix={mix} onMixChange={setMix} onPartChange={onPartChange} editing={editing} note={partsNote}
    editable={partNames.map((_, index) => !preview?.readOnlyReason && editableTrack(preview?.score.tracks[index]))} onEditPart={onEditPart ? index => onEditPart(index) : undefined}
    onAddPart={onAddPart} onMovePart={onMovePart} onRemovePart={onRemovePart} />;
  // Playback lives in the bottom bar: transport, loop, time and the score's
  // range, with speed, volume and sound in a popover.
  const editTransport = <div className="edit-transport" role="group" aria-label="Playback controls">
    <button type="button" className="edit-transport-button" aria-label="Restart" title="Restart" disabled={!transport.ready && !updatingScore} onClick={restartPlayback}><Icon name="restart" /></button>
    <button type="button" className="edit-play" aria-label={playing || updatingScore ? 'Pause' : 'Play'} title={playing || updatingScore ? 'Pause (Space)' : 'Play (Space)'}
      disabled={!transport.ready && !updatingScore} onClick={transport.onPlayPause}><Icon name={playing || updatingScore ? 'pause' : 'play'} size={16} /></button>
    <button type="button" className="edit-transport-button" aria-label="Loop" title="Loop" aria-pressed={loop} onClick={toggleLoop}><Icon name="loop" /></button>
    {volumeControl}
    <span className="edit-time">{formatSeconds(position.currentTime)} / {formatSeconds(position.endTime)}</span>
    <span className="edit-popover-anchor">
      <button type="button" className="edit-transport-text" aria-haspopup="dialog" aria-expanded={settingsOpen} onClick={() => setSettingsOpen(open => !open)}
        aria-label="Playback settings">{Math.round(baseTempo * speed)} BPM · {Math.round(speed * 100)}%</button>
      {settingsOpen && <div className="edit-popover edit-playback-popover" role="dialog" aria-label="Playback settings">
        {speedControl}<div className="player-toggles">{clickButton}</div>{soundBankControl}{!partsColumn && partsPanel}
      </div>}
    </span>
    {retryAudio}
    {updatingScore && <span className="visually-hidden" role="status">Updating score</span>}
  </div>;
  const playbackControls = editChrome?.transport && createPortal(editTransport, editChrome.transport);
  function printPreviewWithLyrics() {
    const paper = scorePaper.current!;
    const lyrics = lyricsSection.current!;
    const popup = window.open('', '_blank', 'width=1200,height=900');
    if (!popup) throw new Error('The print preview window was blocked by the browser.');

    const printablePaper = paper.cloneNode(true) as HTMLElement;
    printablePaper.hidden = false;
    printablePaper.querySelectorAll('.at-cursors').forEach(node => node.remove());
    const printableLyrics = lyrics.cloneNode(true) as HTMLElement;
    printableLyrics.hidden = false;
    const view = scoreViews[scoreView];
    const printWidth = view.width ?? '100%';
    const pageSize = view.pageSize ?? 'auto';
    const styles = Array.from(document.head.querySelectorAll('link[rel="stylesheet"], style'))
      .map(node => node.outerHTML).join('');
    popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Playtab</title>${styles}<style>
      body { margin: 0; background: white; }
      .print-root { width: ${printWidth}; max-width: 100%; margin: 0 auto; }
      .score-paper, .lyrics-section { box-shadow: none; border-radius: 0; }
      .score-paper { border: 0; }
      .lyrics-section { break-before: page; page-break-before: always; margin-top: 0; }
      @page { size: ${pageSize}; margin: 12mm; }
    </style></head><body><main class="print-root">${printablePaper.outerHTML}${printableLyrics.outerHTML}</main></body></html>`);
    popup.document.close();
    popup.document.title = preview?.score.title || score.title;

    const fitNotationToPage = () => {
      const printPaper = popup.document.querySelector('.score-paper');
      const surface = printPaper?.querySelector('.at-surface') as HTMLElement | null;
      if (!printPaper || !surface || surface.dataset.printFit) return;
      const surfaceWidth = Number.parseFloat(surface.style.width) || surface.getBoundingClientRect().width;
      const surfaceHeight = Number.parseFloat(surface.style.height) || surface.getBoundingClientRect().height;
      const paperStyle = popup.getComputedStyle(printPaper);
      const paperWidth = printPaper.getBoundingClientRect().width;
      const horizontalPadding = Number.parseFloat(paperStyle.paddingLeft) + Number.parseFloat(paperStyle.paddingRight);
      const horizontalBorder = Number.parseFloat(paperStyle.borderLeftWidth) + Number.parseFloat(paperStyle.borderRightWidth);
      const availableWidth = paperWidth - horizontalPadding - horizontalBorder;
      const scale = Math.min(1, availableWidth / surfaceWidth);
      if (scale >= 1) {
        surface.dataset.printFit = 'true';
        return;
      }
      const wrapper = popup.document.createElement('div');
      wrapper.style.width = `${surfaceWidth * scale}px`;
      wrapper.style.height = `${surfaceHeight * scale}px`;
      wrapper.style.overflow = 'visible';
      surface.parentNode?.replaceChild(wrapper, surface);
      wrapper.appendChild(surface);
      surface.style.transformOrigin = 'top left';
      surface.style.transform = `scale(${scale})`;
      surface.dataset.printFit = 'true';
    };

    let printed = false;
    const print = () => {
      if (printed || popup.closed) return;
      fitNotationToPage();
      printed = true;
      popup.focus();
      popup.print();
    };
    void popup.document.fonts.ready.then(print);
    setTimeout(print, 1000);
  }
  async function exportTef(version: 'tef2' | 'tef3') {
    // TEF numbers the 5th string from fret 5; a long neck's starts at fret 8.
    if (preview && fifthStringNut(preview.score) !== FIFTH_STRING_NUT) {
      throw new Error('TEF export does not support a long-neck banjo yet: its 5th string starts at fret 8, and TEF numbers it from fret 5.');
    }
    const payload = preview ? toImportedScoreDocument(preview, []) : score;
    const response = await fetch('/api/tef_exports', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? '',
      },
      body: JSON.stringify({ score: payload, version }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `TEF export failed (${response.status}).`);
    if (typeof body.content !== 'string' || typeof body.filename !== 'string') throw new Error('TEF export returned an invalid file.');
    downloadBytes(body.content, body.filename);
    const warnings = Array.isArray(body.warnings) ? body.warnings.filter((warning: unknown): warning is string => typeof warning === 'string') : [];
    setExportNotice(warnings.length > 0 ? `TEF export completed with warnings:\n${warnings.join('\n')}` : 'TEF export completed.');
  }
  function openExportDialog() {
    setError(''); setExportNotice('');
    setDialogOpen(exportDialog.current, true);
  }
  function closeExportDialog() {
    setDialogOpen(exportDialog.current, false);
  }
  // Exports always come from the current rendered draft, so they wait for
  // a finished render and for any pending input to be applied.
  const exportBlocked = exportBlockedReason ?? (rendered ? null : 'Export is available once the score finishes rendering.');
  function confirmExport() {
    // The button is disabled while an export is blocked, so it is only pressed when it is not.
    closeExportDialog();
    exportFile(exportFormat);
  }
  function exportFile(format: string) {
    setError(''); setExportNotice('');
    if (format === 'tef2' || format === 'tef3') {
      void exportTef(format).catch(e => setError((e as Error).message));
      return;
    }
    try {
      // alphaTab stores titles with non-breaking spaces; filenames use plain ones.
      if (preview && format === 'musicxml') download(preview.source, `${preview.score.title.replaceAll('\u00a0', ' ')}.musicxml`, 'application/vnd.recordare.musicxml+xml');
      if (format === 'json') download(JSON.stringify(score, null, 2), `${score.title}.playtab.json`, 'application/json');
      if (format === 'txt') download(exportAscii(score), `${score.title}.txt`);
      if (format === 'midi' && api.current) downloadMixedMidi(api.current, mixRef.current);
      if (format === 'pdf') {
        if (preview?.lyricsSection) printPreviewWithLyrics();
        else {
          // The parts drawn in grey around the edited part print plainly.
          const instance = api.current;
          const dimmed = editing && renderTracksRef.current.length > 1 && instance?.score;
          if (dimmed) dimOtherParts(dimmed, false);
          instance?.print(scoreViews[scoreView].width, {
            core: preview ? { useWorkers: false } : undefined,
              display: { barsPerRow, layoutMode: scoreView !== 'continuous' || scrollDirection !== 'horizontal' ? 'page' : 'horizontal' },
          });
          // The print window draws from the score; grey it again for the
          // editor once that has had time to finish.
          if (dimmed) window.setTimeout(() => { if (editingRef.current && api.current?.score === dimmed) dimOtherParts(dimmed, true); }, 5000);
        }
      }
    } catch (e) { setError((e as Error).message); }
  }
  return <>
    {playbackControls}
    {partsColumn && (editChrome?.partsWorkspace
      ? createPortal(<PartsWorkspace names={partNames} tracks={preview?.score.tracks ?? []} activePart={0} onSelectPart={index => onEditPart?.(index)}
          shown={renderTracks} onShowChange={choosePart} mix={mix} onMixChange={setMix} onPartChange={onPartChange}
          editable={partNames.map((_, index) => !preview || (!preview.readOnlyReason && editableTrack(preview.score.tracks[index])))}
          onAddPart={onAddPart} order={displayOrder} onMovePart={onMovePart} onRemovePart={onRemovePart} note={partsNote}
          settingsOpen={editChrome?.partsSettingsOpen ?? false} onSettingsClose={editChrome?.onClosePartsSettings ?? (() => {})}
          returnFocus={editChrome?.partsSettingsReturnFocus} />, partsColumn)
      : partsPanel && createPortal(partsPanel, partsColumn))}
    {editChrome?.view && createPortal(<span className="edit-popover-anchor">
      <button type="button" className="edit-view-button" aria-haspopup="dialog" aria-expanded={viewOpen} onClick={() => setViewOpen(open => !open)}>View<Icon name="chevron" size={12} /></button>
      {viewOpen && <div className="edit-popover edit-view-popover" role="dialog" aria-label="View options">
      {editing && <div className="view-editor-controls">
        <strong>Editing surface</strong>
        <div className="editing-surface-controls" role="group" aria-label="Editing surface">
          <button type="button" aria-pressed={editingSurface === 'notation' || showBoth}
            aria-disabled={!showBoth && editingSurface === 'notation' ? true : undefined}
            title={!showBoth && editingSurface === 'notation' ? 'At least one editing surface must remain visible.' : undefined}
            onClick={() => onEditingSurfaceChange?.('notation')}>Notation</button>
          <button type="button" aria-pressed={tabSurfaceAvailable && (editingSurface === 'tab' || showBoth)}
            aria-disabled={!showBoth && editingSurface === 'tab' ? true : undefined}
            disabled={!tabSurfaceAvailable}
            title={!tabSurfaceAvailable
              ? 'This part has no tablature staff'
              : !showBoth && editingSurface === 'tab' ? 'At least one editing surface must remain visible.' : undefined}
            onClick={() => onEditingSurfaceChange?.('tab')}>Tablature</button>
        </div>
      </div>}
      {scoreTabsVisible && <div className="segmented" role="tablist" aria-label="Score views">
        <button id="tab-tablature" type="button" role="tab" aria-selected={activeView === 'tablature'} aria-controls="tab-score" className={activeView === 'tablature' ? 'selected' : ''} onClick={() => setActiveView('tablature')}>Tablature</button>
        {preview?.lyricsSection && <button id="tab-lyrics" type="button" role="tab" aria-selected={activeView === 'lyrics'} aria-controls="tab-lyrics-content" className={activeView === 'lyrics' ? 'selected' : ''} onClick={() => setActiveView('lyrics')}>Lyrics &amp; chords</button>}
      </div>}
        <div className="layout-controls" aria-label="Layout settings">
          {activeView === 'tablature' && <>
            {!editing && (
              <label className="layout-checkbox"><input aria-label="Show sheet music" type="checkbox" checked={notationPreference}
                onChange={event => { const value = event.target.checked; setNotationPreference(value); onPreferencesChange?.({ showNotation: value }); }} /> Sheet music</label>
            )}
            <label>View <select aria-label="Score view" value={scoreView} onChange={e => { const value = e.target.value as ScoreView; setScoreView(value); onPreferencesChange?.({ scoreView: value }); }}>
              {Object.entries(scoreViews).map(([value, option]) => <option key={value} value={value}>{option.label}</option>)}
            </select></label>
            <label>Scroll <select aria-label="Scroll direction" value={scrollDirection} onChange={e => { const value = e.target.value as ScrollDirection; setScrollDirection(value); onPreferencesChange?.({ scrollDirection: value }); }}>
              <option value="vertical">Vertical</option><option value="horizontal">Horizontal</option>
            </select></label>
            <label>Measures / line <select aria-label="Measures per line" value={barsPerRow} onChange={e => { const value = Number(e.target.value); setBarsPerRow(value); onPreferencesChange?.({ barsPerRow: value }); }}>
              {[1, 2, 3, 4, 5, 6].map(value => <option key={value} value={value}>{value}</option>)}
            </select></label>
 <label className="layout-checkbox"><input aria-label="Combine empty measures" type="checkbox" checked={multiRests} onChange={e => { const value = e.target.checked; setMultiRests(value); onPreferencesChange?.({ multiRests: value }); }} /> Combine empty measures</label>
            <label className="layout-checkbox"><input aria-label="Hide TAB labels" type="checkbox" checked={hideTabClef} onChange={e => { const value = e.target.checked; setHideTabClef(value); onPreferencesChange?.({ hideTabClef: value }); }} /> Hide TAB labels</label>
            {(preview?.chordDiagrams?.length ?? 0) > 0 && <label className="layout-checkbox"><input aria-label="Show chord diagrams" type="checkbox" checked={showChordDiagrams} onChange={e => { const value = e.target.checked; setShowChordDiagrams(value); onPreferencesChange?.({ showChordDiagrams: value }); }} /> Chord diagrams</label>}
          </>}
          {activeView === 'lyrics' && preview?.lyricsSection && <label>Column <select aria-label="Lyrics columns" value={lyricsColumns} onChange={e => { const value = Number(e.target.value); setLyricsColumns(value); onPreferencesChange?.({ lyricsColumns: value }); }}>
            {[1, 2, 3].map(value => <option key={value} value={value}>{value}</option>)}
          </select></label>}
        </div>
      </div>}
    </span>, editChrome.view)}
    {error && !onPlayerError && <p className="alert" role="alert">{error}</p>}
    {exportNotice && <p className="success export-notice" role="status">{exportNotice}</p>}
    <div ref={scoreViewport} className={`score-viewport score-viewport-${scrollDirection}`}>
    <section ref={scorePaper} id="tab-score" role="tabpanel" aria-labelledby={scoreTabsVisible ? 'tab-tablature' : undefined} className={`score-paper score-paper-${scoreView} score-paper-${scrollDirection}${scoreView !== 'continuous' ? ' score-paper-paginated' : ''}`} aria-label="Banjo tablature" hidden={activeView !== 'tablature'}>
      {!rendered && <p className="loading">Setting out your music…</p>}
      <div ref={element} data-testid="notation" tabIndex={editing ? 0 : -1} aria-describedby={tabNoteHoverDescriptionId}
        onFocus={() => {
          if (tabNoteHoverSourceRef.current === 'pointer' || tabNoteHoverSourceRef.current === 'touch') return;
          const current = selectionRef.current;
          if (!editingRef.current || !current || current.kind !== 'note' || current.string === null || !api.current) return;
          const point = screenPointForTabNote(element.current!, api.current, scoreView, current);
          if (!point) return;
          tabNoteHoverSourceRef.current = 'keyboard';
          tabNoteHoverCallbackRef.current?.({ selection: current, ...point, source: 'keyboard' });
        }} />
    </section>
    </div>
    {preview?.lyricsSection && <section ref={lyricsSection} id="tab-lyrics-content" role="tabpanel" aria-labelledby="tab-lyrics" className="lyrics-section" aria-label="Lyrics and chords" hidden={activeView !== 'lyrics'}>
      <h2>Lyrics &amp; chords</h2>
      <pre style={{ columnCount: lyricsColumns }}>{preview.lyricsSection}</pre>
    </section>}
    {preview && !editing && <p className="player-hint">Audio preview: imported hammer-ons and pull-offs use held-note articulation; slides and bends retain their pitch movement.</p>}
    <dialog ref={exportDialog} className="export-dialog" aria-labelledby="export-dialog-title">
      <div className="dialog-heading"><div><div className="eyebrow">SAVE OR SHARE YOUR TAB</div><h2 id="export-dialog-title">Export score</h2></div><button type="button" className="dialog-close" aria-label="Close export" onClick={closeExportDialog}><Icon name="clear" size={12} strokeWidth={1.6} /></button></div>
      <p>Choose an output format. The current view and layout settings will be used for PDF export.</p>
      <label className="export-format-label">Format<select aria-label="Export format" value={exportFormat} onChange={e => setExportFormat(e.target.value)}>
        <option value="pdf">Print / save PDF</option><option value="midi">MIDI (.mid)</option><option value="tef2">TEF2 (.tef)</option><option value="tef3">TablEdit TEF3 (.tef)</option>{preview ? <option value="musicxml">MusicXML (.musicxml)</option> : <><option value="txt">Plaintext (.txt)</option><option value="json">Playtab (.json)</option></>}
      </select></label>
      <div className="dialog-footer"><button type="button" onClick={closeExportDialog}>Cancel</button><button type="button" className="primary" disabled={Boolean(exportBlocked)} onClick={confirmExport}>Export file</button></div>
    </dialog>
  </>;
}
