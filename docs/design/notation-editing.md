# Standard-notation editing

Roadmap item 34 ("Design a proper notation edit mode"), planned and built
overnight on 2026-10-11 while the owner slept. This note holds the findings, the
plan, the branch list and a **decision log** of every call made without asking.

## How the score is modelled today

- A score is a MusicXML document. A tablature part has two staves: staff 1 is
  standard notation, staff 2 (or the staff given `<staff-tuning>`) is the TAB
  staff. Paired notes carry the same pitch and duration.
- On import `readMusicXml` keeps **only the TAB staff** in the alphaTab model
  and checks that the notation staff duplicates it. `showNotation` then turns
  `showStandardNotation` on for that single staff, so alphaTab **draws the
  notation from the TAB staff's notes**. Everything the notation shows
  (articulations, ornaments, dynamics, slurs, clef) must therefore be on the
  TAB-staff note (or in a `<direction>` addressed to it).
- The editor's selection, commands and history all work on TAB notes
  (`ScoreSelection`, `TiePosition`, `sourceTabNoteRecords`). Each command
  rewrites the source MusicXML and the app re-reads it (`changeNoteTechnique`,
  `remember`). `linkedStaffNotes` / `rhythmLanes` give the paired notation-staff
  notes so both staves are kept in step.

## Probe: what alphaTab 1.8.4 draws from a TAB-staff note (`tests/unit/notation-render.test.ts`)

Probed by importing MusicXML and reading the alphaTab model.

| Feature | MusicXML | alphaTab |
| --- | --- | --- |
| Staccato, accent, marcato (strong-accent), tenuto | `<articulations>` | yes (`isStaccato`, `accentuated`) |
| Trill, turn, inverted turn, mordent, inverted mordent | `<ornaments>` | yes (`ornament`, `trillValue`) |
| Single-note tremolo (1–3 slashes) | `<tremolo type="single">` | yes (`tremoloSpeed`) |
| Fermata (normal/angled/square) | `<fermata>` | yes |
| Arpeggio up/down | `<arpeggiate>` | yes (`brushType`) |
| Up bow, down bow | `<technical>` | yes (`pickStroke`) |
| Slur | `<slur type=start/stop>` pair | yes (`slurOrigin`/`slurDestination`) |
| Glissando | `<glissando>` pair | yes (`slideOutType`) |
| Dynamics ppp–fff | note `<dynamics>` or `<direction>` | yes (`beat.dynamics`, persists) |
| Crescendo / diminuendo | `<wedge>` start/stop directions | yes (`beat.crescendo`) |
| Octave shift 8va/8vb/15ma/15mb | `<octave-shift>` | yes (`ottava`) |
| Key change | `<key><fifths>` | yes (`keySignature`) |
| Forced accidental | `<accidental>` | yes (`accidentalMode`) |
| Segno / coda | `<segno/>`, `<coda/>` | yes (masterBar directions) |
| Rehearsal, words, tempo | `<rehearsal>`, `<words>`, `<sound tempo>` | yes (already edited) |
| Stem up/down | `<stem>` | yes (`preferredBeamDirection`) |
| Fine, D.C., D.S., To Coda | words | **text only**; no jump parsing (patched in, see branch 9) |
| Clef change | `<clef>` | read, but `showNotation` overwrites every bar's clef from the tuning (branch 7) |
| Marks on the notation-staff note only | | **dropped** (staff is discarded) |

## Features to support (survey of Dorico, Sibelius, MuseScore, TablEdit)

Grouped by what they attach to.

1. **Note marks** — articulations (staccato, accent, marcato, tenuto, staccatissimo),
   ornaments (trill, turn, inverted turn, mordent, inverted mordent, tremolo
   1/2/3), fermata, arpeggio, bowing (up bow, down bow), harmonics.
2. **Dynamics** — ppp pp p mp mf f ff fff, sf sfz fp rfz, hairpins (cresc./dim.),
   text (cresc., dim. — existing Words).
3. **Spanners** — slur, glissando, ottava lines, hairpins, pedal.
4. **Pitch spelling** — sharp, flat, natural, double sharp/flat (spell the
   written note), forced/courtesy accidental, enharmonic respelling, transpose
   by semitone/octave, key signature changes.
5. **Staff context** — clef (treble, 8vb treble, bass, alto, tenor, percussion),
   clef changes mid-score, key signature, time signature (exists), octave lines.
6. **Stems and beams** — stem direction (auto/up/down), beam grouping,
   notehead shapes (x, diamond, triangle, slash), cue/small notes.
7. **Navigation** — Fine, D.C., D.S., D.C./D.S. al Fine/Coda, Segno, Coda, To Coda,
   repeats and endings (exist), rehearsal marks (exist), measure repeats.
8. **Text** — expression, chord symbols (exist), lyrics (exist), tempo (exist).
9. **Entry** — click a staff position to add a note at that pitch; step-time
   entry from the keyboard (letter names); piano keyboard (exists).
10. **Already done, kept**: durations, dots, tuplets, rests, ties, grace notes,
    voices, repeats/endings, time signatures, chord symbols, lyrics, sections.
11. **Out of scope** (no tablature-relevant use or no alphaTab rendering):
    figured bass, multi-measure rests, cross-staff beaming, orchestral
    divisi, tablature-less staves, system/page breaks, MIDI controllers.

## Design

- **Notation edit mode.** The Notation toggle becomes available while
  editing. Clicking a notehead on the standard-notation staff selects the same
  note a click on its tab number would (they are one model note); selection,
  inspector and commands do not change.
- **Marks catalog.** `music/editor/notation.ts` holds a data-driven catalog of
  note/beat marks. One generic `setMusicXmlMark(source, score, position, markId,
  on)` writes the mark on the beat's notes **in every staff lane** (TAB staff for
  rendering, notation staff for other apps) using `rhythmLanes`, the same way
  anchored text works. A single `readMusicXmlMarks` reports which marks a beat
  carries so toggles show their pressed state.
- **Directions at a beat** (dynamics, hairpins, ottava, navigation words) are
  `<direction>` elements written per staff lane at the beat's onset, like
  chords and words.
- **Spanners** (slur, glissando, hairpin, ottava) take a start and an end: the
  selected note and the range end (set with Set range end), or the next note
  when no range is set.
- **Palette + ribbon.** All commands live in the command table, so they appear in
  the ribbon, the context menu and (for the common ones) the Properties panel.
  A "Notation palette" panel groups the buttons as MuseScore's palettes do.
- **Range application.** A mark applied with a passage selected applies to every
  beat in the passage.

## Branches (each lands on `main` through its own PR)

1. `notation/edit-mode-toggle` — design note, enable the Notation toggle while
   editing, selection from the notation staff, regression tests.
2. `notation/note-marks` — marks catalog; articulations, ornaments, tremolo,
   fermata, arpeggio, bowing; ribbon menu, palette, context menu, shortcuts.
3. `notation/dynamics` — dynamics, hairpins, text dynamics.
4. `notation/spanners` — slur, glissando, ottava.
5. `notation/pitch-spelling` — accidentals, enharmonics, transposition.
6. `notation/stems-noteheads` — stem direction, notehead shapes.
7. `notation/clef-key` — clefs (per-measure), key signature changes.
8. `notation/navigation` — Fine, D.C., D.S., Segno, Coda, To Coda, with playback.
9. `notation/staff-entry` — add/move notes by clicking the staff.

## Decision log

Decisions made alone, in order. Each is easy to reverse.

1. **Branch per feature group, off `main`, merged one at a time** rather than one
   long branch. Each PR is small and testable. (The owner asked for multiple
   branches.)
2. **The TAB note stays the source of truth** and notation marks are written to
   both staves. Rationale: the model drops the notation staff, so marks only
   render from the TAB note, but other MusicXML tools read the notation staff.
3. **A generic mark catalog** instead of one command per mark in `App.tsx`
   (already 2,100 lines).
4. **Only marks alphaTab can draw** are offered. A mark the preview can't show
   would look like a bug. Staccatissimo, stress/unstress and breath marks
   are left out until alphaTab draws them.
5. **Dynamics as `<direction>` elements**, not note-level `<dynamics>`: this is
   what MuseScore and Dorico write, and alphaTab applies them to every beat
   after it, which is also what playing back does.
6. **Merging**: PRs are merged by me once CI is green, per the earlier "merge
   when green" pattern, so each later branch starts from an up-to-date `main`.
