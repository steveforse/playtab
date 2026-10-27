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
| Fine, D.C., D.S., To Coda | measure-level `<sound fine/dacapo/dalsegno/tocoda>` | yes, drawn and played (words in a direction are only text) |
| Clef change | `<clef>` | read, but `showNotation` overwrites every bar's clef from the tuning (see Decision 10) |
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
10. **Already done, kept**: durations, single-dot values, tuplets, rests, ties, grace notes,
    voices, repeats/endings, time signatures, chord symbols, lyrics, sections.
11. **Out of scope** (no tablature-relevant use or no alphaTab rendering):
    figured bass, multi-measure rests, cross-staff beaming, orchestral
    divisi, tablature-less staves, system/page breaks, MIDI controllers.

## Coverage against Dorico, Sibelius, MuseScore and TablEdit

A feature-by-feature check of what those programs let you put on a staff, against what this editor
does (audited 2026-10-11 after the build; "built" means it is editable from the staff and was looked
at in the real app). Where something is not offered the reason is given, so each can be overruled.

| Family | Feature | Status |
| --- | --- | --- |
| Articulation | staccato, staccatissimo, accent, marcato, tenuto | built |
| Articulation | portato / louré, accent-staccato combinations | staccato and tenuto/accent can be set together; a dedicated portato glyph is not drawn by alphaTab |
| Ornament | trill, turn, inverted turn, mordent, inverted mordent | built |
| Ornament | tremolo (1–3 strokes) | built |
| Ornament | two-note (fingered) tremolo | built (alphaTab patch): strokes between the two stems, and the MIDI alternates the two pitches |
| Ornament | trill line (tr with a wavy extension over a range) | built: `<trill-mark/>` with `<wavy-line start/continue/stop>`, which alphaTab reads and draws (an earlier note here said it did not) |
| Ornament | shake | built (alphaTab patch): the tremblement sign over the note; it plays as the plain note |
| Ornament | schleifer | built (alphaTab patch, with the shake): `<schleifer/>` drawn with the slide ornament; an earlier note here said MusicXML has no element for it, which was wrong |
| Pause | fermata (short, normal, long), breath mark, caesura | built (breath and caesura via the alphaTab patch, also on rests) |
| Dynamics | ppp to fff, fp, sf, sfz, sffz, rfz | built; pppp/ffff, niente and sfp are not in alphaTab's dynamics |
| Dynamics | crescendo and diminuendo hairpins | built; text forms (cresc., dim.) through Words |
| Spanners | slur, tie, glissando, slide, octave lines (8va, 8vb, 15ma, 15mb), pedal | built |
| Spanners | slur above/below placement | not offered; alphaTab places slurs from the stems |
| Pitch | sharp, flat, natural, double sharp/flat, courtesy accidentals, enharmonic respelling | built (courtesy via the patch) |
| Pitch | transpose by semitone or octave (selection, range, or Cmd/Ctrl+A for the whole voice) | built |
| Pitch | quarter-tone accidentals | built (alphaTab patch), as a sign and a bend rather than a fractional pitch: quarter/three-quarters flat and sharp, on a natural note; see decision 48 |
| Staff | clefs (treble, 8vb/8va treble, bass, alto, tenor, percussion) and mid-score clef changes | built |
| Staff | key signatures (all 15) and key changes | built |
| Staff | time signatures, pickup measures | built before this work |
| Staff | barline styles (single, double, final, dashed, dotted, heavy) | built |
| Staff | repeats, voltas (endings), D.S., D.C., Fine, To Coda, segno, coda | built |
| Staff | measure repeat (%) | built (alphaTab patch) |
| Staff | system breaks (a new line at a chosen measure) | built; `<print new-system>`, honoured by the paginated and vertical views (alphaTab reads it; an earlier note here said it ignored it, which was wrong) |
| Staff | multi-measure rests | built as a reading option: `View` > `Combine empty measures` (alphaTab's multi-bar rests; off while editing so every measure stays selectable) |
| Staff | page breaks, staff size | page breaks are system breaks here (alphaTab maps both to a line break); staff size is not offered |
| Stems | stem up/down/auto, beam split/join, cue notes (small, silent), grace-note stems, noteheads and beams | built |
| Stems | manual stem length, beam slant | built (alphaTab patch): MusicXML's `<stem relative-y>` moves a stem end; see decision 49 |
| Noteheads | normal, x, diamond, triangle, inverted triangle, square, slash, circle-x, plus | built |
| Rhythm | durations 1/1 to 1/64, dots, rests, ties, voices | built before this work |
| Rhythm | duplets, triplets, quadruplets, quintuplets, sextuplets, septuplets, nonuplets | built (duplet and quadruplet split a dotted beat, in compound time) |
| Rhythm | grace notes (before/after, slash), grace chords | built before this work, extended (marks, spelling, slurs, stems, noteheads, beams) |
| Entry | click a staff position; letter-name note input with accidentals, octaves, durations and carry-forward; pitch drag; Alt+drag to move; keyboard shortcuts for common marks | built |
| Text | chord symbols, lyrics, tempo, words, sections (rehearsal marks), sticking | built (sticking via anchored words) |
| Tablature | hammer-on, pull-off, bends, slides, vibrato, harmonics (natural and artificial), let ring, palm mute, fingerings | built before this work, harmonics added |
| Percussion | percussion clef, drum notation on its own staff above the tab, entry by click, drag to another drum, noteheads, sticking | built |
| Piano | pedal marks | built |
| Cosmetic | note colours | built (alphaTab patch): a `Colour` palette group sets a MusicXML `color` on the notes, which other programs read too |
| Cosmetic | hidden notes, custom fonts per element | not offered: not notation edits; the appearance page covers typeface, size and colour mode for the whole score |

Not offered because the renderer cannot draw it, not because it was skipped: any row marked "not
drawn" or "out of scope" above. They would each need a new alphaTab patch like the cue-note one; the
project expects to replace alphaTab eventually, so the cost is weighed against that.

## What was built

| Branch | PR | Adds |
| --- | --- | --- |
| `notation/edit-mode-toggle` | #226 | The Notation toggle works while editing; a notehead click selects the note; selection outlines the notehead and the fret number |
| `notation/note-marks` | #227 | Marks catalog: staccato, accent, marcato, tenuto; trill, turn, inverted turn, mordent, inverted mordent; tremolo 1–3; fermata (normal, short, long); arpeggio up/down; up bow, down bow. Ribbon Notation menu, right-click submenu, palette |
| `notation/dynamics` | #228 | ppp–fff, fp, sf, sfz, sffz, rfz; crescendo and diminuendo hairpins |
| `notation/spanners` + `notation/pitch-spelling` | #230 (#229 closed) | Slur, glissando, 8va/8vb/15ma/15mb lines; accidental spelling (sharp, flat, natural, double sharp/flat, automatic); raise/lower by semitone or octave |
| `notation/stems-noteheads` | #231 | Stem up/down/auto; nine notehead shapes |
| `notation/clef-key` | #232 | Clef changes (treble, 8vb, 8va, bass, alto, tenor) and key signature changes at any measure |
| `notation/navigation` | #233 | Segno, coda, To Coda, Fine, D.C., D.S., with a guard against jumps that never end |
| `notation/staff-entry` | #234 | Click a pitch on the staff to be offered the note on the string and fret that play it |

## Design

- **The TAB staff's note is the source of truth.** The preview keeps only that
  staff, so every mark is written on the beat's notes in every staff lane (the
  TAB staff, which alphaTab draws the notation from, and the notation staff, for
  other MusicXML programs) with `rhythmLanes`, the way anchored text is.
- **One engine module per family** under `music/editor/`: `notation.ts` (marks),
  `dynamics.ts`, `rangeDirections.ts` (hairpins and octave lines share it),
  `spanners.ts`, `pitchSpelling.ts`, `noteStyle.ts`, `clefs.ts`, `navigation.ts`.
  Each takes the source, the rendered score and a position and returns a new
  source, like the older commands; each has unit tests against the rich fixture.
- **One palette, three surfaces.** `editor/notationEntries.ts` lists every
  notation command with its name and SMuFL glyph. The command table
  (`editorCommands.tsx`) builds a toggle for each (pressed from the selection),
  the ribbon's Notation menu and the right-click menu offer them as submenus,
  and the Properties panel draws them as folding groups of Bravura buttons.
- **Range application.** With a range selected and the selection inside it, a
  command covers every beat of the range (`editor/passage.ts`); otherwise just
  the selected beat (a slur: to the next note).
- **Clicks on the staff.** A notehead selects its note. A click on the staff
  more than a staff space and a half from a notehead names a pitch, read from the
  noteheads already drawn in that row (alphaTab does not expose the staff's own
  geometry): `editor/staffPitch.ts`.

## Decision log

Decisions made without asking, in order. Each is easy to reverse.

1. **Branch per feature group, stacked and merged one at a time.** Each PR is
   small and testable; I merged each once CI was green (per the earlier
   "merge when green" pattern) and rebased the next branch onto `main`. #229 failed the
   coverage gate alone and was closed; #230 carries it together with the pitch work.
2. **The TAB note stays the source of truth**; marks go on both staves (see Design).
3. **A data-driven mark catalog and one palette**, not a command per mark in `App.tsx`
   (already 2,100 lines).
4. **Only marks alphaTab can draw are offered.** A mark the preview can't show
   would look like a bug. Left out: staccatissimo, stress/unstress, breath mark,
   caesura, harmonics (alphaTab imports none of them), pedal (no banjo use).
5. **Dynamics are `<direction>` elements**, not note-level `<dynamics>`: this is
   what MuseScore and Dorico write, and alphaTab applies them to every beat after.
6. **Without a range, a hairpin or an octave line covers the selected beat, and a
   slur runs to the next note.** A glissando always runs to the next note.
7. **Glissando is separate from the existing Slide.** Slide is a legato slide
   between frets; glissando is a shift slide (`<glissando>`), drawn as a line.
8. **Sharp/flat/natural are spellings, not pitch changes.** Pitch comes from the
   string and fret, so "sharp" re-spells the same sound (and fails where no
   letter takes it, e.g. a natural on a black key); "Raise/Lower a semitone or
   octave" moves the fret. Ties are re-spelled and moved as a chain, a hammer-on,
   pull-off or slide moves only with both ends, and a move off the neck is refused.
   A new fret clears a forced accidental, which belonged to the old pitch.
9. **Stem direction and notehead shape are children of the note** in MusicXML's order.
10. **Clefs live in a score-level field (`playtab-clefs`).** The importer's notation
    staff always carries a banjo treble-8vb clef (alphaTab draws the clef from the
    tuning), so the notation staff's clef cannot be trusted as the user's choice.
    The field says which measures change clef; the importer hands it to the staff
    and `showNotation` applies it. A real `<clef>` is also written on the notation
    staff for other programs. Clefs apply to the edited part only. Key changes are
    ordinary MusicXML; the opening key stays in Score settings.
11. **Navigation marks are validated by simulating alphaTab's jumps.** A Coda placed
    before the D.C./D.S. that leads to it, or in its own measure, sends alphaTab's
    audio generation round forever and froze the page. Adding such a mark is refused
    with an explanation. A D.C./D.S. is "al Coda" or "al Fine" when the score has a
    To Coda or a Fine, as alphaTab and the TEF import already read it.
12. **Staff entry offers rather than adds.** A click that names a pitch selects the
    position on the string that plays it (lowest fret, an open string first, the
    higher string on a tie) and shows an "Add G3 · fret 0" button; it does not add
    on the click, because a stray click should not edit the score.
13. **A click directly on a notehead above the top line selects the note** (it used
    to select the measure), and the hidden import file input is `aria-hidden`
    (the a11y audit flagged it after the import dialog was removed).
14. **The ribbon menu is called Notation, like the display toggle**, which keeps its
    visible name. Two buttons share a name; their roles differ (menu button / toggle).
15. **Alt+letter shortcuts for the common marks** (staccato, accent, marcato, tenuto, trill, fermata, bows, slur, glissando, hairpins), by key code so layouts and Mac Option don't matter. Keyboard input follows the active surface: A–G enter pitches and 1–7 set durations on Music Notation; digits enter frets on Tablature.
16. **The 90% coverage gate** drove an App-level palette test (`app.test.tsx`) that
    drives every command through the real command table with the engine mocked.

17. **Phone ribbon wraps its menu group.** The Notation menu made seven menus, which no
    longer fit a 390 px row; found by running the whole browser suite after the
    last merge (three phone-layout specs), fixed in a follow-up.
18. **Selection inspection is cached per document.** Hairpin, octave-line, slur and
    glissando scans walked every measure on each selection (a click took 460 ms on a
    173-measure, five-part score); a read-only document now keeps them (65 ms).
19. **TEF export warns** that dynamics, hairpins, slurs, glissandi, octave lines, stem
    directions and clef changes are left out; TablEdit has no place for them.

20. **Surface-specific note entry.** On Music Notation, letters A–G enter a note at the selected empty beat, nearest the last note and in the key, on the string and fret `suggestFret` picks; R makes a rest; both advance. It never overwrites a note. On Tablature, digits enter fret numbers. No separate Note input mode is needed.

21. **Dragging a notehead up or down changes its pitch.** Press a notehead on the notation staff, move mostly vertically and release: the note moves to the pitch under the pointer, by the same transposition as the semitone commands (one undo step). A mostly-sideways drag still selects a range.

22. **Marks, spelling and a slur on grace notes**: articulations, ornaments, the sharp/flat/natural spellings and a slur to the note the grace leads to are allowed on a selected grace note (its own notes, every staff lane); everything else still needs an ordinary beat.
23. **Alt+drag moves a note to another beat.** A plain horizontal drag from a notehead still extends the range, so moving a note takes Alt: press the note with Alt held and let go on another beat of the same voice. The note is added there (same string and fret) and taken from where it was, as one undo step; it refuses a note with a tie or other attachment, a grace note, and a target string that is already taken.

24. **Dynamics, hairpins and octave lines on a grace note go on the note it leads to.** These marks are placed in time, and a grace note has none of its own: a dynamic written beside a grace note and one beside the note it leads to are the same moment, differing only in a few pixels of position (engravers set them at the main note). So with a grace note selected, a dynamic, hairpin or octave line is applied to the next ordinary beat of its voice (and the buttons show that beat's state), rather than being refused. A grace note at the end of a bar with no note after it reports so. Slurs and glissandi are drawn from the grace itself, so they start on it (decision 22).

25. **Drum notation is a separate project.** Drum parts keep their tab because their lanes are drums, not pitches: staff notation for them needs a percussion-map model (lane to staff line and notehead) that does not exist yet. See `drum-notation.md`. (Duration carry-forward, first left out here, was built after review: decision 29.)

26. **A range edit reaches every voice.** Marks, stems, noteheads, spelling and pitch moves over a selected range apply to the beats of all voices that sound inside it, matched by time rather than beat number (the voices' numbering differs). Slurs and octave lines stay in the selection's voice because they run along one. (Superseded for slurs and octave lines by decision 65.)

27. **One keyboard registry.** `editor/keymap.ts` lists every binding with its scope; the help dialog, the Alt+letter lookup and the ribbon hints read it, and a unit test checks conflicts. Music Notation and Tablature are separate scopes, so digits may set a duration on one surface and enter a fret on the other. Every key handler dispatches from the registry through `bindingOf`: workspace shortcuts (save, undo, redo, clipboard) and score keys (arrows, Alt+arrows, digits, Enter, Escape, Backspace, Delete, Space, context-menu keys, select all, range extension). The visible Ctrl modifier is shown as Cmd on macOS.
28. **Review answers (2026-10-11).** The drum staff is its own project (`drum-notation.md`), not a follow-up here. Cue notes and courtesy accidentals: patch alphaTab, since the project expects to replace it and should not be limited by it. Duration carry-forward is built as part of Music Notation entry. Decision 24 (dynamics on grace notes) is to be re-checked against real scores rather than assumed. A flaky test is tracked in `TODO.md` item 34.

29. **Music Notation carries the typed duration.** A digit (or dot) typed while Music Notation is active stays in force for later entered notes until the active surface changes. When a note is entered on an empty beat of a different length, the beat is resized to that duration and the note goes in as the same undo step, rather than resizing the next beat after the move (two earlier attempts at that could not be told apart from the editor's own rest rebalancing). A duration that does not fit before the barline, or a beat in a tuplet, keeps the beat's own length.

30. **Cue notes: alphaTab patched to keep them.** Upstream's MusicXML importer drops any note with `<cue/>`, so a cue note vanished from the score. The patch keeps the note, flags its beat (`playtabCue`, carried to the render worker with the other Playtab beat fields), draws its notehead and accidental at the grace scale and skips it when generating MIDI (a cue shows another part's line and must not sound). The editor's `Cue note` command writes `<cue/>` on the beat's notes in every staff lane, after any `<grace/>`. A cue note still takes its own time in the voice, as in MusicXML.

31. **Courtesy accidentals.** `Courtesy accidental` toggles `parentheses="yes"` on a note's written `<accidental>` in every lane; it needs an accidental to be written first (the Accidental menu), since a courtesy accidental restates a pitch rather than naming one. The alphaTab patch reads the attribute onto `note.playtabAccidentalParens` (carried to the render worker) and draws the accidental between SMuFL's accidental parentheses (E26A, E26B).

32. **Staccatissimo: patched into alphaTab.** `Staccatissimo` (the wedge) is a mark exclusive with `Staccato`, written as `<staccatissimo/>` in every lane. alphaTab's importer ignored that element, so the patch reads it as a staccato (playback) flagged `playtabStaccatissimo` and draws SMuFL's wedge (E4A6) in the dot's place. Looked at in a browser with the patch applied to the served bundle: the wedge shows above the note beside a plain staccato's dot.

33. **Breath marks and caesuras: patched into alphaTab.** `Breath mark` and `Caesura` (a `Breath` palette group, exclusive with each other) write `<breath-mark/>` or `<caesura/>` in every lane. alphaTab's importer ignored both, so the patch reads them onto the beat and draws them in an effect band over the staff beside the fermata band, just after the note (or the rest). Looked at in a browser with the patch applied to the served bundle: the comma sits after its note and the \"//\" after the last note of the bar, both above the staff.

34. **Pedal marks.** `Pedal mark` (a `Pedal` palette group) writes a `<pedal type="start" line="yes"/>` at the first beat and a `<pedal type="stop"/>` at the last of the selected range, in every staff lane, as one hairpin-style range; with no range it runs from the selected beat to the end of the measure. alphaTab already imports `<pedal>` into its pedal markers and draws the line under the staff, so no patch was needed. Browser-verified (no patched bundle): the pedal glyph appears and goes away.

35. **Natural and artificial harmonics: patched into alphaTab.** `Natural harmonic` and `Artificial harmonic` (a `Harmonic` palette group, exclusive) write `<harmonic><natural/></harmonic>` or `<artificial/>` in every lane. Upstream's importer skips the element, so the patch reads it onto the note. I had ruled this out because a harmonic note's `realValue` becomes its sounding pitch, which I believed the editor used widely; counting showed three uses, and two needed a one-line change to the written pitch (`realValueWithoutHarmonic`): the pitch readout, and the check that a duplicated staff pair carries the same music. The third, the notation-click pitch sampling in `Player.tsx`, is unchanged. Browser-verified with the patch applied to the served bundle: diamond head, `N.H.` and `<2>` in the tab. TEF imports already write `<harmonic>`, so they now show and play as harmonics. The private TEF corpus check was run afterwards (2026-10-11): all 378 files convert and open in the preview, 2 of them containing harmonics.

36. **The percussion staff is above the tab.** I had left it below, judging a reorder to be a broad risky refactor (45 places read the tab as `staves[0]`). I tried it instead of assuming: a `tabStaffOf(track)` helper replaces those reads, the derived percussion staff goes first in the track, and the tab keeps its own bars and index, so nothing else moved. Eight tests needed updating and the browser suite passes (see the PR).

37. **Measure repeats (%).** `Measure repeat (%)` (a `Measure repeat` palette group) writes `<measure-repeat type="start">` in the selected measure (or each measure of the range) and a `stop` in the measure after the run. It was in the first survey and never built. alphaTab already reads the element and plays the previous bar; its `_clearBar` assumed the repeated measure was empty, so the patch drops the bar's own beats, which lets the source keep the measure's notes and makes the toggle non-destructive. The first measure cannot be a repeat. A first unit test passed misleadingly because the fixture's measure was empty; the real check is a measure with notes (a unit test on the promoted native demo, and a browser spec that sees the `%` appear, the noteheads go, and the notes return).

38. **Tuplets beyond the triplet.** The editor only made 3:2 triplets. A `Quintuplet`, `Sextuplet`, `Septuplet` and `Nonuplet` command (Note menu, beside Triplet) now split a beat into 5 in the time of 4, 6 in 4, 7 in 4 or 9 in 8, as one undo step; `Remove tuplet` takes any of them out again. The code is the triplet code made general (`TUPLET_RATIOS` in `time.ts`, `createMusicXmlTuplet`, `tupletStart`), the written child note is the parent shortened by the normal count (a quarter beat's quintuplet is sixteenths) and may not be shorter than 1/64. Notes can be put on and taken off a quintuplet child without moving anything (tested). A ratio outside this set (4:3 for instance) is still preserved read-only. Duplets and quadruplets (compound-time ratios) are not offered.

39. **Barline styles.** A `Barline` palette group (single, double, final, dashed, dotted, heavy) sets the closing barline of the selected measure, or of every measure of a selected range, as `<bar-style>` in the measure's right `<barline>`; single takes it off again. alphaTab already reads and draws all of them (looked at in a browser: double, dashed and final). A measure that ends in a repeat sign keeps it and refuses the change, since the barline then belongs to the repeat. It applies to the edited part's measures.

40. **System breaks.** `System break` (a `Layout` palette group) writes `<print new-system="yes"/>` at the selected measure so it opens a new line; pressing it again joins the system. I had listed this as out of scope on the belief that alphaTab ignores the element; reading its page layout showed it honours line breaks (`_needsLineBreak`), so it needed only the command. Browser-verified: the measure moves to a new row, further left, and returns when the break is removed. Horizontal (continuous) view has no systems, so it ignores breaks.

41. **Multi-measure rests.** `Combine empty measures` (View panel in practice) turns on alphaTab's multi-bar rest stylesheet option, so a run of empty measures draws as one bar with a count. I had listed it as out of scope because MusicXML does not carry it; alphaTab has it as a render option, so it is a reading preference, not a score edit, and is applied only outside edit mode (merged bars would break measure selection). Browser-verified.

42. **Note colours.** A `Colour` palette group (automatic, red, orange, gold, green, blue, purple, grey) sets `color="#RRGGBB"` on the selected notes in every lane, as one undo step. Upstream's importer ignores the attribute, so the patch reads it onto the note's style, merged with a notehead shape chosen for the same note. Looked at in the real app: the head is drawn in the colour. Cosmetic, but Sibelius, MuseScore and Dorico all offer it, and the attribute is standard MusicXML.

43. **Duplets and quadruplets.** `Duplet` (2 in the time of 3) and `Quadruplet` (4 in 3) split a *dotted* beat into children written one step shorter (a dotted quarter becomes two or four eighths), the compound-time counterparts of the triplet family; they are offered only on a dotted beat, and the simple tuplets only on a plain one. `Remove duplet/quadruplet` restores the dotted beat. Engine tests create and remove both, and a browser spec covers them and the nonuplet (which had been engine-tested only).

44. **Trill lines.** `Trill line` (a palette group of its own) writes `<trill-mark/>` with `<wavy-line type="start">` on the first note of the selected range, `continue` on the notes between, and `stop` on the note after the range (alphaTab trills every note from the start to the stop and the stop note itself is not trilled; with nothing after the range the stop goes on the last note). The line is drawn "tr~~~" over the staff and the tab. Pressing it on any beat of a line takes the whole line out. I had listed trill lines as not drawn; reading alphaTab's ornament parser showed it handles `wavy-line`. Browser-checked.

45. **Shake.** `Shake` joins the ornaments (exclusive with trill, turn and the mordents) and writes `<shake/>` in every lane. Upstream's ornament set stops at the mordents, so the patch adds a Shake value, the importer case and the glyph. It is drawn but not synthesised (it plays as the plain note), which is what the patch states plainly rather than faking a trill.

46. **Two-note (fingered) tremolo.** `Tremolo between notes` (1, 2 or 3 strokes) pairs the selected note with the next one in its voice: `<tremolo type="start">N</tremolo>` on the first and `stop` on the second, in every lane; pressing it again, or on either note of the pair, takes it out, and it replaces a one-note tremolo. Upstream treated start/stop as a one-note tremolo on each note, so the patch keeps the pair, draws the strokes between the stems and alternates the pitches in the MIDI (unit-tested: two keys, alternating). The pair must last the same time. Looked at in the real app on quarter notes (strokes joining the stems) and beamed eighths (short strokes mid-gap).

47. **Schleifer.** `Schleifer` joins the ornaments (exclusive with the others) and writes MusicXML's `<schleifer/>` in every lane. I had left it out believing MusicXML has no element for it; MusicXML 4.0 does. It reuses the shake patch (an ornament value, an importer case, SMuFL's slide glyph E587 in place of the tremblement) and plays as the plain note. Browser-checked with the other patched marks. Correction (decision 51): the glyph first used here, E5E2, is a brass smear; the schleifer sign is E587.

48. **Quarter tones.** I had called this a deep patch (a fractional pitch through the model), and left it out. A narrow one works: the note keeps its natural semitone in the model, MusicXML's `quarter-flat`, `quarter-sharp`, `three-quarters-flat` and `three-quarters-sharp` accidentals are read onto the note (`playtabQuarter`), drawn with SMuFL's signs (E280 to E283), and played with a pitch bend of a half or one and a half semitones. Because a bend on the shared channel would bend every note, a quarter-tone note goes on the secondary channel. The editor's fret arithmetic is untouched: the commands (palette group "Quarter tone") only work on a natural note, and say so otherwise. Unit-tested (written, read, the 8192+256 wheel value on a non-shared channel) and checked in the real app. A tab fret still shows the natural fret, since a fret number cannot say "a quarter tone sharp".
49. **Manual stem length and beam slant.** I had called these a layout patch and left them out; the beam's two end points are already computed in one place, so the override is small. MusicXML's own `<stem relative-y>` (tenths of a staff space, up positive) is read onto the beat (`playtabStemShift`) and added to the beam's start (first beat) and end (last beat); a lone note's stem moves the same way. Commands (palette group "Stem length and beam slant"): lengthen, shorten (along the stem), raise, lower (raw, in half-space steps up to four spaces) and reset. Slanting a beam is raising or lowering its last note. The stem needs an explicit up or down first (the staff chooses a direction only when drawing), and changing the direction keeps the shift. Unit-tested and looked at in the real app. Not done: the collision logic (the staff does not move other symbols out of a lengthened stem's way) and a dragged handle.

50. **Articulation signs: portato, snap pizzicato, stopped, open.** A second audit, listing what the four programs offer that the matrix never mentioned, found these single-sign articulations missing. They write MusicXML's `detached-legato`, `snap-pizzicato`, `stopped` and `open`, and alphaTab (patched) draws SMuFL's signs (E4B2, E631, E633, E5E7) in the staccato's place, so they replace a staccato and are exclusive with it. They do not change playback. Unit-tested and checked in the real app (snap pizzicato). Jazz articulations and the soft accent were left out of this one and built next (decision 51).

51. **Jazz articulations, soft accent, and a schleifer correction.** `Scoop`, `Plop`, `Doit`, `Fall-off` (MusicXML `scoop`, `plop`, `doit`, `falloff`) and `Soft accent` (`soft-accent`, drawn as SMuFL's tenuto-accent sign E4B4). The jazz marks are drawn beside the note at its own height: scoop (E5D0) and plop (E5E0) before it, doit (E5D5) and fall-off (E5D8) after it, one jazz mark per note. They do not change playback and are not given room in the beat's width, so a doit or fall-off before a close neighbour can touch it. I chose the codepoints by rendering Bravura's brass-technique range and looking at the shapes, since the loaded metrics have no glyph names. **That check also caught a bug in decision 47:** I had used E5E2 for the schleifer, a brass smear, because I only asserted that some glyph rendered and never looked at it. It is now E587, the real schleifer sign, and looked at.

52. **Coverage stays at the 90% gate (not 100%, not ratcheted).** At 90.36% the gap is about 1,250 statements. About 720 are in `App.tsx` (command handlers, checked in the browser specs, which CI does not run) and `Player.tsx` (alphaTab click, drag and render handling that jsdom cannot exercise). Most of the rest is defensive guards in the engine, such as "the source beat does not match the rendered score" and "the paired notation beats do not align", which only fire when the MusicXML and the render disagree. Testing those one by one raises the number without protecting behaviour; testing the handlers means mocking alphaTab, which tests the mock. If the project does want a higher bar, the first step is a jsdom harness for `App` with a mocked alphaTab, not more guard tests. The repo's only stated rule is the 90% gate in `vitest.config.ts`; I found no 100% rule.

53. **Coverage target is 100%, with no `v8 ignore` marks.** Decision 52 stopped at 90%; the user then asked for 95% and "all the way to 100", so the gate has been ratcheted (now 97%). The rule for each uncovered line: write the test that reaches it (mock the call to throw, change the document between a preview and its confirmation, stub the viewport, or feed the engine a corrupt or mismatched fixture such as `tests/unit/editor/paired-mismatch.test.ts`), or delete the branch when no caller can reach it. An unreachable guard is not excused with a coverage-ignore mark: PR #310 removed the 39 marks that #308 had added, deleting 35 dead `if (!target) return` checks. Handlers that need a selection go through `whenSelected`; dialog-owned handlers assert their target with `!`, so a broken invariant fails loudly instead of returning silently. Why the dead guards existed: they were written to satisfy the type checker's null narrowing, without asking whether any caller could reach them. Seven handlers lost compound guards (a note kind, a string and fret, an ordinary non-grace beat) along with their null checks: bend, anchor, lyric, tempo, remove-tie, remove-transition and move-string. I checked each against the command or inspector button that calls it: the ribbon commands disable themselves for those states (`disabled: !selection || selection.graceIndex !== null`, `!selectedTechniques`, `!moveOutcome`), and the tie and transition buttons only render for a selected note, so the refusal messages could not be reached. If a new entry point (a shortcut, say) calls one of these handlers directly, it must check the state itself.

54. **Coverage plateaus near 98.7%; the last ~170 statements are not chased with contrived tests.** After decision 53 the gate went 90% → 98.4% (coverage 98.69% on #324) through real tests, a damaged-file matrix, and about 60 dead branches deleted. What is left is of three kinds: (a) `App.tsx` handlers whose triggers are state combinations the UI already disables (a compound selection that no button offers), (b) alphaTab layout and hit-testing arithmetic in `Player.tsx` that needs a faithful alphaTab layout fake, and (c) engine guards for files that disagree with themselves in ways my probes (note removed, duration changed, voice or staff moved, pitch removed, tie added, a chord doubled) could not reach. For (c) I tried several hundred damaged variants and kept every refusal they found; the remaining lines need a specific malformed MusicXML for each. Update: by deleting dead guards (about 90 across `durations`, `measures`, `notation`, `parts`, `App`, `Player`, `editorCommands`) and writing damaged-file tests, coverage rose to 99.04% and the gate to 99%; the plateau is now about 125 statements. Original recommendation: hold the gate at 98.4% (it is a ratchet; raise it when coverage rises) and add a test only when a real bug report names one of these paths. A coverage-ignore mark is still not used. If 100% is wanted regardless, the way to get it is to delete the guards (accepting a TypeError instead of a readable refusal on a damaged file), which I would not recommend.

55. **PRs #324 onward merge without CI.** From 2026-10-12 GitHub Actions would not start any job (failed payment on the account), and the user decided not to pay for it. Each PR is instead checked locally before `gh pr merge --squash`: `npm run typecheck` and the full `vitest run --coverage` (which enforces the coverage gate; the report directory is pointed elsewhere because `coverage/` and `public/notation/font` are root-owned from Docker, which also stops `npm run build` locally). Ruby checks (brakeman, bundler-audit, rubocop, `rails test`) did not run; none of these PRs touched Ruby. A check that fails for a real reason still blocks a merge. Coverage stands at 99.35% with the gate at 99.3%; the ~80 statements left are guards that sit behind other guards and UI paths that need a custom alphaTab setup (decision 54).

56. **Coverage stops at 99.43% (gate 99.3%); the last ~72 statements stay uncovered, by my decision.** I was told to go with my own recommendation and not wait. Since decision 54 I built damaged files for each remaining guard (a notation staff of only rests, a staff gone from one measure, doubled notes, notes moved to other voices, a hairpin ending in a bare measure, a chord diagram under a respelled chord, and more). Each refusal that could be reached became a test; the damaged-file matrix (`tests/unit/editor/mutation-matrix.test.ts`) now also runs whole-staff damage and requires a readable `Error` rather than a `TypeError`, and it finds none. What is left is (a) engine checks that an earlier check always pre-empts, (b) UI handlers the screen already disables, and (c) alphaTab layout code that needs a custom layout fake. Reaching exactly 100% would mean deleting (a) and (b); I recommend against it because a damaged file would then fail with a raw `TypeError` instead of a readable message, and a permission check also blocked that deletion. Anyone who wants it can delete the lines listed by `npx vitest run --coverage` and lower nothing else; the gate then rises to 100.

57. **Seven checks removed after proving nothing before them can fail; nothing else deleted.** You said: delete or test, but lose nothing. For every uncovered check I first tried to build the input that reaches it (a source damaged against a good score, which is how the editing functions are called when the file and the drawing disagree). Reached and now tested: the tie into a measure whose notation staff lost its notes, settings with no part, an attribute-less clipboard, a positioned direction in other timing units, the key restated before an existing clef, an unreadable direction offset, and others (PRs #324–#335). Removed, each with what makes it impossible and the test that pins that:

| Removed | Why nothing is lost | Pinned by |
|---|---|---|
| `measures.ts` meter precision check | `newDivisions = lcm(restDivisions, newCapacity[1])`, so the duration division is exact | meter changes across divisions 1, 3, 7, 960 write whole-number durations (`damaged-reach.test.ts`) |
| `rangeDirections.ts` and `text.ts` "beat cannot be located/anchored" | `measureTimeline` gives every note of the measure an onset, and the anchor is one of them | every note of the fixture has an onset |
| `selectionInfo.ts` neck-fret check in `suggestFret` | `writtenFret` returns `above + nut`, never in `1..nut` | suggestions on string 5 are 0 or above the nut |
| `ContextMenu.tsx` "key from outside the menu" | React only delivers keys from inside the menu; the next line's check still rejects other menus | existing context-menu tests |
| `grace.ts` grace partner count and main-note partner count | a missing or doubled partner throws "cannot be uniquely matched" first, and a notation staff of only rests throws "voice cannot be matched" in `rhythmLanes` first | both refusals asserted in `damaged-reach.test.ts` |

**58. Two more removals, both proven by the compiler or by the control flow (2026-10-12).** (1) `Player.tsx` `outlineSelection` began with `if (!target || !root) return;` only because TypeScript drops narrowing inside a hoisted function declaration. It is now a `const` arrow defined after the checks, and `tsc` accepts it without the guard, so nothing can reach it with a missing target. (2) `App.tsx` `removeSelected` passed `updateSelectedScore` an imported-score callback (`note.deleted = true`) that never ran: the imported branch returns at `commitImportedRemoval` before the native `updateSelectedScore` call is reached. The parameter is now `undefined` there and the call site uses `editImported?.(note)`. Also found and fixed on the way: cancelling the unsaved-changes dialog never returned focus, because the leave guard was registered with a `null` opener (decision 53's rule: a line that cannot run is a bug or dead code; this one was a bug). It is tested now.

(3) The `move-string` command, `moveString` state and the `moveOutcome` returned for it: `moveString` was reset to the selected note's own string on every selection change, and `moveOutcome` is `null` when the destination equals the string, so the command was always disabled and never rendered (it sat in `RIBBON_EXEMPT`). Moving goes through the inspector's string buttons, which pass the destination. Pinned by `small-ui.test.ts` (no outcome for the same string or none, an outcome for another string).

**59. Browser coverage joins the unit report (2026-10-12).** The browser specs now record Chromium's V8 coverage of the app's modules as the Vite dev server serves them (`tests/browser/fixtures.ts`, on with `PLAYTAB_COVERAGE=1`), and `script/merge-browser-coverage.mjs` converts it with the converter Vitest uses and adds its hits to the unit report's statements. The unit report's statement list is kept, so the totals count the same statements; the two transforms start some statements at different columns, so an item with no exact match is paired with the unit item on the same start line. `npm run coverage:browser` runs both steps against a running server. It is a local report, not the CI gate: CI does not run the browser specs. The 158 existing specs reached none of the 25 statements the unit tests miss. `tests/browser/edge-paths.spec.ts` reaches 12 of them through the real UI: a hairpin on an end-of-measure grace note (refused, there is no note after it), a hairpin or octave line over a range holding only a grace note, a pitch-keeping move that needs a fret above the native limit of 22, a move inside a native chord, the import notice dismissed while editing, a refused sign-out on a phone, and site storage that throws. Combined: 12,780 of 12,793 statements (99.89%).

**60. Any measure can be shortened, not only the pickup (irregular measures).** You asked for the MuseScore and Dorico behaviour: an incomplete bar before a repeat is as ordinary as a pickup. `changeMusicXmlMeasureLength` (`app/frontend/music/editor/measures.ts`) takes a measure index and shortens that measure in every part, the way the pickup code did for measure 1; `changeMusicXmlPickup` is now that function with index 0, so its callers and tests are unchanged. `restoreMusicXmlMeasureLength` returns a shortened measure to full length and refuses a measure that is already full. A meter change that reaches a shortened measure at any index keeps that measure's actual length (it used to check only index 0), and it refuses with "the existing short measure must remain shorter" when the new signature would not be longer than the length. The command is `Pickup…` on measure 1 and `Measure length…` elsewhere; the dialog titles follow the measure, and the old guard `selection.measure !== 1` is gone. The command is disabled only when nothing is selected. **Trade-off, accepted:** MusicXML marks a shortened measure `implicit="yes"`. Other programs read that as "not counted in measure numbering", so a score written by this editor may number its bars differently elsewhere. alphaTab needs `implicit="yes"` to make a short measure an anacrusis and to play it at its real length, so the attribute stays. Engine tests: `tests/unit/editor/measures.test.ts` ("irregular measure length"); the browser spec `tests/browser/irregular-measure.spec.ts` is written but not run in this change. Entering the full time signature in the dialog restores a shortened measure (`restoreMusicXmlMeasureLength`); on a measure that is already full it says so. The dialog opener goes through `whenSelected` like the other dialog openers, so it has no "no selection" check of its own behind the command's disabled state, and the dialog builds its contents only while open (decision 63).
**61. Dragging a drum hit to another drum lane-by-lane (2026-10-12).** A hit dragged on the percussion staff goes to the lane that plays the drum at the lowest fret (`staffSuggestion`). Two cases were silent before. (1) The drum is on the hit's own lane at another fret (closed to pedal hi-hat, say): nothing happened. Now only the fret changes, through `updateSelectionFret`, as one undo step, with "Hit moved." in the status. The same drum at the same fret does nothing. (2) No lane plays the dropped drum: the drop now sets the error "No lane of this drum part plays that drum." instead of returning. `updateSelectionFret` returns whether it changed the fret. Unit-tested in `app.part6.test.tsx`; the browser spec `drum-drag-lane.spec.ts` was written but not run, so its drag offset is an estimate.
**62. Guards behind the disabled buttons removed; a range from a grace note slurs the range (2026-10-12).** The Enter key in the Fret field now does nothing when the Apply command is disabled, as its button already does, so no path reaches the fret guard for a selection with no string. Each caller of `updateSelectionFret` was read: the typed digits and Backspace (the string is checked, and the typing session is keyed by a position that includes the string), the fret edit commit (only offered when a string is selected), the drum hit, the staff-note and staff-alternative buttons (rendered only for a selected string), and `enterPosition` (the string is its argument). The guard is removed. The other removals are the same kind: each is reached only through a control that is disabled or not rendered for that state.

| Removed | Why nothing is lost | Pinned by |
|---|---|---|
| `updateSelectionFret` "no string selected" return | the Apply command is disabled without a string, and Enter now respects that; every other caller passes a string | Enter in the Fret field with Apply disabled does not run it (`part-settings.test.tsx`) |
| `moveSelectedString` destination range and "same string" check | the inspector's string buttons offer only 1 to the score's strings and disable the current one | the inspector offers each string but the current one as a move target (`part-settings.test.tsx`) |
| `changeNoteTechnique` "not a note with a string and fret" return | `selectedTechniques` is null unless the selection is such a note, and the hand pickers and the Bend command (`disabled: !selectedTechniques`) exist only then | `inspectSelection` gives `selectedTechniques === null` for a rest and an empty position (`small-ui.test.ts`) |

Slurs: a range selected from a grace note now slurs the whole range, as a range from any other beat does (the grace-only slur had ignored the range). The grace slur is kept for a grace note with no range, and for removing a slur from a grace note (the removal still names the grace note). A range holding only a grace note is refused with "Select the notes the slur covers.", which is now reachable. Pinned by `app.part2.test.tsx`.

Not removed: the native removal's `if (!updateSelectedScore(...)) return;`. The native branch of `updateSelectedScore` can still return false (its `validateScore` call), and the code after the check would set the selection and refocus after a refused edit, so the check stays.
**63. Test time went to queries and closed dialogs, not to app code (2026-10-12).** Four agents running the full coverage suite at once ran WSL (16 GB) out of memory, and the App tests had started timing out. A CPU profile of the slowest App test (22.6 s alone) put under 1.5 s in app code; the rest was jsdom answering Testing Library role queries: each `getByRole(..., { name })` computes every element's accessible name and checks its visibility through `getComputedStyle`, over a page that was 65% closed dialogs (391 of 599 elements in edit mode; Keyboard help alone held 218). Changes: (1) dialogs render their contents only while open, as Tempo already did (Keyboard help, Insert beat, Repeat, Time signature, Bend, Lyrics text and the confirmations; Pickup follows when the irregular-measure branch lands, and Appearance stays as it is because its contents must exist before `showModal` for focus); the editor's page is now 247 elements; (2) `tests/unit/setup.ts` makes role queries skip the visibility check by default; queries that must ignore a hidden copy (a background score tab keeps its whole editor mounted, by design) pass `hidden: false`; (3) the two palette tests find buttons by label instead of a role query per command (23.6 s to 4.3 s, and 6.9 s to 1.9 s alone); (4) Vitest uses at most 12 workers, one per physical core. The full coverage gate went from 111 s and flaky to about 75 s at the original per-test limits. The engine mutation matrix stays long by design: it clones each damaged score once per edit, about 7,700 times, at about 1 ms each in xmldom.

**64. The last three repeated checks removed, and the save race forced (2026-10-12).** With browser coverage added (decision 59), four statements were left that nothing reaches.

| Removed | Why nothing is lost | Pinned by |
|---|---|---|
| `moveDrumHit` "target is not a note on a lane" return | the Player reports a pitch drag only when the press started on a hit, and builds that selection with `selectionFromNote` | the percussion drag test asserts a note with a string, and that a drag from an empty spot reports nothing |
| native move's `if (!existing) return` | `moveOutcome` is null unless the selected string has a note in the beat, and the move stops on a null outcome before editing | a selection on a string with no note has no pitch and no move outcome (`small-ui.test.ts`) |
| native removal's `if (!updateSelectedScore(...)) return` | the check above it guarantees the beat exists, and taking a note or a whole beat out of a valid native score keeps it valid | every single note and every whole beat of the demo can be taken out and the score still validates |

Kept and forced in a unit test instead: `save` dropping a response that arrives after another document began its session (`useScoreSession.ts`). The UI cannot start a session mid-save (a tab with a save in flight counts as having unsaved work, so it is never reused, and Discard and Reload are disabled while saving), but the check stops a late response from renaming the wrong document, so it stays.

Everything else that was uncovered is being tested, not removed.

**65. A slur or octave line over a range covers every voice in it (2026-10-19).** Decision 26 kept these in the selection's voice; that is now changed for a range. Over a selected range, a slur is added in each voice that has at least two notes in the range, from its first note to its last, and an octave line in each voice that has at least one, from its first note to its last. The voices are matched by time, as decision 26 does for marks (`passagePositionsAllVoices`), so a voice whose beats are numbered differently is reached too. A voice with one note in the range gets no slur, and an octave line over that one note. A range with no note at all is refused ("Select the notes the octave line covers."); before, an octave line over rests alone was drawn, and it now trims to the notes. Removing over a range takes out the slur or line the selected beat is under, and in each other voice the ones its beats in the range are under, in one undo step. Without a range, both commands act on the selected beat as before. Octave lines of several voices in one staff take MusicXML `number` 1, 2, ... so they stay apart; a single line keeps number 1, as it did. Unit-tested on `tests/fixtures/editor-two-voice.musicxml` (voice 1: four quarter notes; voice 2: a half and a half), covering both voices slurred, the one-note case, refusals, removal from either voice's beat, and octave lines per voice. Not yet looked at in a browser.

**66. The percussion clef is refused on a pitched part (2026-10-19).** A pitched part's notes have no drum to draw, so a percussion clef change drew them on one line. Options: draw them as the derived percussion staff does (it has no drum mapping for a pitched note, so there is nothing to draw), let the change through, or refuse it. I refused it: `setMusicXmlClef` throws "The percussion clef is for drum parts: a pitched part has no drum to draw." (the editor shows it as the error), and the Clef palette entry is disabled with the same reason, tested in `editor-commands-clef.test.ts`. The part test is the XML `drumPart` check (MIDI channel 10 in the part list), the same one the editor uses for other drum rules. The refusal does not block Automatic clef, so a change already in a score can be taken out. Other clefs are unchanged. One thing I found and left alone: on a drum part, `showNotation` skips clef changes for the tab staff (`showStandardNotation = show && !drums`), and the derived percussion staff is always drawn on the percussion clef. So every clef change on a drum part is recorded in the source but draws nothing, the percussion clef included. Making a drum part's clef change draw would need that staff to take the clef, which is not done.

**67. Toolbox customisation (2026-10-20).** The toolbox can be arranged for each surface. A `Customise toolbox` button in its header opens a dialog titled that way, headed for the surface ("Music Notation tools" or "Tablature tools"): every group with a `Show` checkbox and `Move up` and `Move down` buttons (disabled at the ends), then `Reset to default` and `Done`. Changes apply to the toolbox behind the dialog as they are made; Escape closes it. Right-clicking a tool (or Shift+F10 or the menu key while it has focus) opens one item, `Add to Favourites` or `Remove from Favourites`. Favourites form a `Favourites` group at the top, open by default, in the order they were added; it is absent when empty and not listed in the dialog. A hidden group is left out of the palette but `Find a tool…` still searches it, so no tool becomes unreachable. The choices are one account preference, `toolbox`, shaped `{ notation: { order, hidden, favourites }, tab: { ... } }`. The page writes `localStorage` at once and the account after a 400 ms pause, as `appearance.ts` does; a change still waiting when the page goes away (`pagehide`) is sent at once with `keepalive`, because a reload reads the account before the local copy and would otherwise lose it. Each write also updates the page's copy of the account, so a toolbox mounted later in the visit reads the new choices. Reset to default removes only that surface's entry. On read, a label or command id the app no longer has is ignored, and a group missing from `order` goes straight after the group before it in the default order (first, if it leads). `PATCH /api/account` now merges the keys it is sent into the stored preferences instead of replacing them, so a colour-mode write no longer wipes the toolbox and the reverse holds; a key sent as `null` is removed. `User` validates the `toolbox` shape and its limits (200 names of 100 characters per list), and the same limits are applied on read. The palette's order and open groups were fixed for every user, which is what the customisation replaces (TODO item 39). What was left out: the order is per surface, not per instrument, and the dialog lists the groups the instrument can show (Pedal only on a piano, say), so a group that the instrument lacks keeps its place in the stored order without appearing. A group with no tool in this part is listed but has no palette entry. Account changes reach another browser on its next page load. A keyboard user cannot open the favourites menu on a disabled tool, because a disabled button takes no focus; a mouse can, since Chromium delivers the right-click. How tested: `toolboxPreferences.test.ts` (normalising, ordering, read and write with failing storage and an unreachable account) and `contextual-toolbox.test.tsx` (dialog show, move, reset and Escape; favourites add, remove and stale ids; a hidden group found by search; the context menu not bubbling to the score) reach 100% of both files. `test/models/user_test.rb` and `test/controllers/api/account_controller_test.rb` cover the validation and the merge. `editor-toolbox-customise.spec.ts` drives the dialog in edit mode, including a reload and a reset, and a phone-width run; `editor-a11y.spec.ts` and `editor-responsive.spec.ts` still pass.

**68. Stem length: the staff makes room for it, and a handle drags it (2026-10-21).** Decision 49 left out two things: a lengthened stem or raised beam did not move the staff's other symbols, and a stem could only be lengthened with the palette's commands. Now:

- *Room.* A beamed note's shifted end already counted toward the bar's overflow, so the system below moves down when a beam is lengthened; a lone note's stem did not. alphaTab drew a lone note's stem and flag from its unshifted end, so the shift is drawn on lone notes too, and their overflow counts it. Only the first and last notes of a beam move (decision 49), so the shift of a middle note is kept but moves nothing, and its marks do not move either.
- *Handle.* With the notation shown and one beat selected (no range), a 24 px square sits at that beat's stem end. Dragging it up or down moves the square, and on release the stem is set in half-space steps (5 tenths, up to four spaces either way) as one undo step. A stem with no direction takes the one the staff drew it in. Escape cancels the drag. The keyboard path stays the palette's Stem length and beam slant commands, and the handle's title says so. The handle is named "Stem length handle".
- *Where the end is.* alphaTab renders in a worker and paints some partials lazily, after the bounds have gone to the editor. So the patch records each stem end at layout (`playtabStemEnd` on the beat, and in the bounds' JSON), and the editor reads it from the bounds. A TAB staff's stems are not recorded.
- *Room, and marks at the stem end.* The chord's `TopWithStem`/`BottomWithStem` positions (alphaTab's stem-side reference, which the bar reserves room by) include the manual stem length. Without that, a lengthened stem went into the tempo mark and the staff did not move (checked in the browser, this session). The marks themselves do not follow the stem end: the single-note tremolo's strokes stay on the stem near its default top (checked on a beamed note and a lone note of the rich fixture: they moved with the staff, not the stem end), and Shake, Fermata and Snap pizzicato do not move with it either. Making the tremolo follow the stem end needs alphaTab's tremolo placement changed; that is left for later.
- *Undo and the surface.* An undo that took a materialized score back to its native source reset the editing surface to the preference (the part effect ran on the part id change). That was in the code before this branch, and reproduced here before the fix; decision 69 fixes it.
- *Left out.* No handle on a middle note of a beam (its stem is the beam), on a grace note's stem, or for a range. The preview is the square moving, not a redrawn stem.
- *Tested.* Model: the drag's arithmetic (`stem-handle.test.ts`: snapping, limit, no-size guard) and the command, including the direction fix and the step check (`note-style.test.ts`). Browser: `editor-stem-handle.spec.ts` (a drag lengthens the stem and the staff moves down, undo takes it back, Escape cancels, no handle on a range). `editor-notation`, `editor-a11y` and `techniques` pass with it.

**69. Undo changes the data, not the view (user decision, 2026-10-21).** Undo and redo restore the score, and nothing else the user is looking at. What they used to restore or reset, and what they do now:

- *The editing surface.* Undo to a native source reset it to the preference (the part effect ran when the edited part's id changed). Now the surface the user has stays: `moveHistory` records it and the part effect applies it for the one commit that restores the score (`restoredSurface` in `App.tsx`).
- *The selection.* The history entry's selection was put back. Now the selection stays where the user has it; the `Player` moves it to the nearest place the restored score still has (`nearestSelectionTarget`: the last place before it, else the first), and takes the score's current values for that place (a restored fret, say), since the history no longer supplies them.
- *Zoom, scroll, layout, panels.* Undo never set the score scale, the score face, the layout or any panel, and it does not touch them now. The score scale and face are saved with the document (`withScoreDisplay`), and the history's copy of a document carries them too, but undo reads only the score and never applies them. Scroll is the browser's own; the browser spec does not check it.
- *What undo still clears:* the pending removal, tie and fret drafts (they belong to the edit being undone), and it moves focus to the notation. Those are interaction state, not view.
- *Left out:* an undo that removes the edited part itself (a part added then undone) has to show some part, so the surface is that part's own. This is the only way undo changes which part is shown.

Tested: `app.part3.test.tsx` (an edit on Notation, the surface changed, then undo: the surface is the same; an undo to the native source keeps Notation), `nearest-selection.test.ts` (the nearest place, before and after the score's end), and `editor-stem-handle.spec.ts` (undo with Tablature shown keeps Tablature and the same beat in the status). Three existing App tests that checked the fret label after undo now check the redo state instead: the mocked Player does not refresh the selection's values, which the real one does.

## SMuFL glyph audit (2026-10-19)

Every SMuFL code point the palette draws (`app/frontend/editor/notationEntries.ts`), checked against the official SMuFL names (`glyphnames.json` from w3c/smufl) and rendered in Bravura to look at. "Fixed" marks the ones that were wrong and are now corrected in the code, pinned by `tests/unit/palette-glyphs.test.ts`. This covers the palette only; how alphaTab draws the same marks in the score is a separate check.

| Command | Code point | SMuFL name | Result |
|---|---|---|---|
| mark-soft-accent | U+E4B4 | articTenutoAccentAbove | WRONG, fixed to U+ED40 articSoftAccentAbove |
| mark-mordent | U+E56C | ornamentShortTrill | WRONG, fixed to U+E56D ornamentMordent |
| mark-inverted-mordent | U+E56D | ornamentMordent | WRONG, fixed to U+E56C ornamentShortTrill (the upper mordent, MusicXML `inverted-mordent`; the old mordent and inverted mordent were swapped) |
| mark-up-bow | U+E610 | stringsDownBow | WRONG, fixed to U+E612 stringsUpBow |
| mark-down-bow | U+E612 | stringsUpBow | WRONG, fixed to U+E610 stringsDownBow |
| notehead-inverted-triangle | U+E0C8 | noteheadTriangleUpRightWhite | WRONG, fixed to U+E0C7 noteheadTriangleDownBlack |
| notehead-slash | U+E104 | noteheadSlashDiamondWhite (a large diamond) | WRONG, fixed to U+E100 noteheadSlashVerticalEnds |
| glissando | U+EAAE | wiggleArpeggiatoDownArrow | WRONG, fixed to U+EAAF wiggleGlissando |
| clef-alto, clef-tenor | U+E05C (both) | cClef | Shared glyph; the two now carry captions "alto" and "tenor" |
| mark-staccatissimo | U+E4A6 | articStaccatissimoAbove | OK |
| mark-portato | U+E4B2 | articTenutoStaccatoAbove | OK |
| mark-scoop, mark-plop, mark-doit, mark-falloff | U+E5D0, E5E0, E5D5, E5D8 | brassScoop, brassPlop, brassDoitMedium, brassFallLipMedium | OK |
| mark-snap-pizzicato, mark-stopped, mark-open | U+E631, E633, E5E7 | pluckedSnapPizzicatoAbove, pluckedLeftHandPizzicato, brassMuteOpen | OK |
| mark-shake, mark-schleifer | U+E56E, E587 | ornamentTremblement, ornamentSchleifer | OK |
| mark-breath-mark, mark-caesura | U+E4CE, E4D1 | breathMarkComma, caesura | OK |
| mark-staccato, -accent, -marcato, -tenuto | U+E4A2, E4A0, E4AC, E4A4 | articStaccatoAbove, articAccentAbove, articMarcatoAbove, articTenutoAbove | OK |
| mark-trill, -turn, -inverted-turn | U+E566, E567, E568 | ornamentTrill, ornamentTurn, ornamentTurnInverted | OK |
| mark-tremolo-1..3, tremolo-pair-1..3 | U+E220..E222 | tremolo1..tremolo3 | OK |
| mark-fermata, -short, -long | U+E4C0, E4C4, E4C6 | fermataAbove, fermataShortAbove, fermataLongAbove | OK |
| mark-arpeggio-up, -down | U+E634, E635 | arpeggiatoUp, arpeggiatoDown | OK |
| dynamic p, m, f, r, s, z | U+E520..E525 | dynamicPiano, dynamicMezzo, dynamicForte, dynamicRinforzando, dynamicSforzando, dynamicZ | OK |
| spell-flat, -natural, -sharp, -double-sharp, -double-flat | U+E260..E264 | accidentalFlat, accidentalNatural, accidentalSharp, accidentalDoubleSharp, accidentalDoubleFlat | OK |
| quarter-flat, -sharp, three-quarters-flat, -sharp | U+E280..E283 | accidentalQuarterToneFlatStein, accidentalQuarterToneSharpStein, accidentalThreeQuarterTonesFlatZimmermann, accidentalThreeQuarterTonesSharpStein | OK |
| notehead-normal, -x, -diamond, -square, -circle-x, -cross | U+E0A4, E0A9, E0DB, E0B8, E0B3, E0AF | noteheadBlack, noteheadXBlack, noteheadDiamondBlack, noteheadSquareWhite, noteheadCircleX, noteheadPlusBlack | OK |
| notehead-triangle | U+E0BE | noteheadTriangleUpBlack | OK |
| barline-regular, -double, -final, -heavy, -dashed, -dotted | U+E030, E031, E032, E034, E036, E037 | barlineSingle, barlineDouble, barlineFinal, barlineHeavy, barlineDashed, barlineDotted | OK |
| segno, coda | U+E047, E048 | segno, coda | OK |
| clef-treble, -treble-8vb, -treble-8va, -bass, -percussion | U+E050, E052, E053, E062, E069 | gClef, gClef8vb, gClef8va, fClef, unpitchedPercussionClef1 | OK |
| measure-repeat | U+E500 | repeat1Bar | OK |
| trill-line | U+E566 | ornamentTrill | OK |
| pedal | U+E650 | keyboardPedalPed | OK |
| cue-note | U+E0A4 | noteheadBlack | OK |
| ottava 8va, 8vb, 15ma, 15mb | U+E510, E512, E514, E516 | ottava, ottavaBassa, quindicesima, quindicesimaBassa | OK |
| hairpin crescendo, diminuendo | U+E53E, E53F | dynamicCrescendoHairpin, dynamicDiminuendoHairpin | OK |
| harmonic natural, artificial | U+25C7, U+25C6 | not SMuFL (text diamonds) | Deliberate |
| arrows, check, cross, multiply and other text glyphs | plain Unicode | not SMuFL | Deliberate |

The alphaTab patch (`patches/@coderline+alphatab+1.8.4.patch`) draws E4CE, E4D1, E4A6, E4B2, E280..E283, E26A and E26B (accidentalParensLeft and Right), and E5D0, E5E0, E5D5 and E5D8, all correct. Its soft accent was E4B4 (articTenutoAccentAbove) and is now ED40 (articSoftAccentAbove), as in the palette. Every corrected code point was checked to be in the bundled Bravura.


## Not done, and where to pick it up

- Multiple augmentation dots: note entry and editing currently support only undotted or single-dotted values. MusicXML imports preserve multi-dot durations but do not allow editing them yet; the note-entry backlog is tracked under item 34 in `TODO.md`.
- Courtesy accidentals: the parentheses are drawn with an estimated width (half a staff space each) because alphaTab's loaded font metrics omit those two glyphs. Looked at in a browser (2026-10-11, with the patch applied to the served bundle): "(♯)" reads correctly beside its note; refine the width from Bravura's metadata if it ever looks tight.
- Cue notes: the head, accidental and silence are done and the small head was looked at in a browser (2026-10-11, patch applied to the served bundle); the stem offset and flag now follow the cue scale too (checked inside beamed pairs, where nothing broke; a lone flagged cue was not looked at). The dev container was restarted (its `npm ci` reapplies `patches/`) and `tests/browser/editor-notation.spec.ts` now checks the cue note, courtesy accidental, staccatissimo, breath mark, caesura and harmonic in the normal app.
- Beams on a grace note are allowed too (alphaTab reads a grace note's `<beam>` as its beaming: tested at the model level; how the grace beam draws is alphaTab's). Stems and noteheads are allowed on a grace note; clef and key changes are per measure, so they never needed the grace note. Dynamics, hairpins and octave lines set on a grace note go on the note it leads to (decision 24).
- Octave lines in several voices are one staff-level direction each (decision 65): the model does not know which voice a line belongs to, so a beat's `ottava` reading is the first line of its staff that covers it, whichever voice it belongs to. Making the line voice-aware needs a voice identity on the direction, which MusicXML does not give it.
- Drum notation is built (steps 1–5 of `drum-notation.md`); the percussion staff sits above the tab (decision 36). The percussion clef is offered only on a drum part: on a pitched part its command is disabled ("The percussion clef is for drum parts") and the editor refuses it (decision 66). A score saved before that still carries the change and draws its pitched notes on one line; taking it out with Automatic clef works.
- `<print new-system>` line breaks and page breaks (alphaTab's layout ignores them).
- [x] Stem length handle and room for a lengthened stem, built in decision 68 (its left-out list is there).
- [x] Palette customisation, built in decision 67. The SMuFL code points were checked and corrected (see the SMuFL glyph audit above).
- Staccatissimo is built (decision 32). Breath marks and caesuras are built too (decision 33). Pedal marks are built (decision 34; this list first said alphaTab could not draw them, which was wrong: it reads `<pedal>`). Harmonics are built too (decision 35); nothing alphaTab can draw is left unoffered. The harmonic case is deliberate, not a missing patch: alphaTab's importer skips `<harmonic>` (TEF imports already write it), and a note it reads as a harmonic takes the sounding pitch as its `realValue`, which the editor's pitch readout, pitch moves and spelling all use, so reading harmonics would change how every harmonic note edits and plays. Doing it properly means giving the editor the written fret instead of `realValue` first. Each would need a new alphaTab rendering patch like the cue-note one; they are rare in the tab music this app is for. The editable set matches every articulation, ornament, bow, fermata, arpeggio and tremolo its importer reads.
