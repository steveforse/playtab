# Playtab feature roadmap

This is the ordered feature backlog for Playtab. Each item has a planned branch name; create that branch when implementation begins and land the work through a pull request into `main`. GitHub Actions has been unavailable since 2026-10-12 (decision 55 in `docs/design/notation-editing.md`), so each PR is checked locally (`tmp/gates.sh`: Rails tests, RuboCop, typecheck, vitest coverage, build) before it is squash-merged.

## Ordered feature work

- [x] **1. Save imported scores to the library** — `feature/persist-imported-scores`
  - Expand the versioned score document so it can preserve imported alternate tunings, rhythms, techniques, lyrics, chords, sections, and metadata.
  - Save TEF and MusicXML previews without silently simplifying unsupported content.
  - Add reopen, validation, and migration coverage.

- [x] **2. Improve playback fidelity** — `feature/improve-playback-fidelity`
  - Imported hammer-ons and pull-offs use held-note legato pitch transitions instead of destination reattacks.
  - Imported slide and bend MIDI output retains the source note keys while generating pitch movement.
  - alphaTab AudioWorklet output is enabled after start, pause, synchronized transport, and browser playback smoke tests passed.

- [x] **3. Expand TEF compatibility** — `feature/expand-tef-compatibility`
  - Decode verified TEF2 and TablEdit TEF3 effects, tuplets, grace notes, ties, voices, tempo changes, and alternate endings.
  - Preserve fingering and unsupported effect values as explicit MusicXML technical metadata with import warnings.
  - Keep raw TEF2 repeat maps and source-only layout records explicit until their playback semantics are independently verified.

- [x] **4. Add score editing** — `feature/score-editing`
  - Edit notes, measures, tuning, tempo, lyrics, chords, sections, annotations, and techniques after import.
  - Native scores edit their notes, measures, title, and tempo in the bounded JSON model.
  - Imported scores update targeted MusicXML nodes and preserve untouched source information when saved.

- [x] **5. Add TEF export** — `feature/tef-export`
  - Export supported library scores and edited imports back to `.tef`.
  - Export native scores and imported MusicXML through bounded TEF2 and TablEdit TEF3 writers.
  - Report fields that cannot be represented by the selected TEF version before download.

- [x] **6. Add vector PDF recognition/import** — `feature/pdf-recognition`
  - Extract tablature, lyrics, chord names, sections, techniques, and fingering marks from vector source PDFs.
  - Emit a bounded five-string MusicXML preview through the Rails upload flow.
  - Preserve reviewable recognition counts and warnings for inferred timing, missing tempo, unresolved voicings, and uncertain marks.
  - Completed on commit `c561d33`; all 356 paired Brainjo PDFs recognize successfully.
  - Follow-up implementation now detects eighth-, sixteenth-, and 32nd-note spacing per measure, recognizes more section and technique label variants, accepts common selectable metronome markings, and runs entirely through the native Ruby Rails path. `script/check_pdf_corpus.rb` repeats private corpus scans while skipping byte-identical duplicates and can target the paired corpus manifest.
  - Ruby recognition parses all 356 private paired Brainjo PDFs successfully. The Wellerman PDF retains 34 measures, 294 notes, 6 sections, 14 chords, 20 techniques, 4 fingerings, and standalone lyrics; flat chord symbols are preserved.
  - Reference-model differences remain in some PDFs because PDF glyph decoding and close note/annotation placement are ambiguous. Lyrics are preserved as standalone text, although token spacing can differ from the source layout.
  - Remaining: decode graphical rhythm and time-signature markings where the PDF contains no selectable text, improve semantic alignment for PDFs whose written measure layout differs from the matching TEF, and add confidence review for ambiguous marks.

- [x] **7. Improve lyrics and chord presentation** — `feature/lyrics-chord-presentation`
  - Timed MusicXML lyrics remain attached to their alphaTab beats and render with the notation.
  - Untimed lyrics remain in their standalone section with configurable columns and compact print spacing.
  - Imported TEF and MusicXML chord voicings can be shown as diagrams through an explicit control; chord names alone do not enable diagrams.

- [x] **8. Improve banjo audio assets** — `feature/banjo-audio-assets`
  - Replaced the former SONiVOX starter bank with MuseScore General Lite 0.2.1 SF3 for General MIDI program 105 (banjo).
  - Preserved the Debian source attribution and complete MIT/public-domain/CC0 notices beside the bundled asset.
  - Added asset-integrity and player-configuration tests; browser playback exercises the bank through alphaTab.
  - Follow-up on `feature/realistic-banjo-articulation` holds the picked H/PO origin voice, applies an immediate destination pitch step, and adds a short quiet attack transient from the selected bank without a second picked attack.
  - Dedicated sampled banjo articulations and bank-specific legato samples remain future audio-quality work.

- [x] **9. Productize the workspace** — `feature/productize-workspace`
  - Add authentication, multi-user libraries, synchronization, and deployment hardening.
  - Reassess upload limits and service isolation before public hosting.
  - Added password authentication, account registration, password reset, secure production sessions, and sign-out.
  - Scoped every saved score and import/export API operation to the signed-in account; database persistence provides cross-session library synchronization.
  - Existing unowned prototype scores are claimed by the first newly registered account during the local-to-account transition.
  - Protected upload endpoints with CSRF, production host authorization, HTTPS enforcement, secure cookies, and a pre-parse 12 MB request cap. Native parsers remain in-process with endpoint-specific limits and no converter service.

- [ ] **10. Add scanned PDF recognition/import** — `feature/scanned-pdf-recognition`
  - Detect image-only PDFs and route them to a separate recognition pipeline.
  - Render pages at a controlled resolution, deskew and clean the images, then recognize tablature staff lines, fret numbers, rhythms, lyrics, chords, sections, and techniques.
  - Attach confidence scores and provide a review workflow for uncertain recognition before creating MusicXML.
  - Build a labeled, private evaluation corpus and enforce resource, timeout, and upload limits for OCR/OMR processing.
  - In progress on `feature/scanned-pdf-recognition`: image-only pages now use a 300-DPI Ruby `ruby-vips`/Tesseract pipeline for staff geometry and fret-digit recovery, while the existing vector recognizer remains the first path. Raster imports now detect printed time signatures, recover open strings split by staff lines, and preserve direction-validated hammer-on/pull-off marks; title and tuning are preserved when recognized.
  - Remaining work is broader reliable rhythm recovery and chord-diagram dot/grid detection (spurious grids, misread dot rows on 6 of the 20 evaluation files).
  - **2026-10-20** (#364, #365): a neighbour's label is kept out of a scanned chord grid's name (diagrams 52 → 53 of 65), and the LYRICS heading is found when OCR merges it into the first lyric line or garbles it (exact lyric lines 58 → 79, word precision ~91%). Lyrics on tab pages with no heading were looked at and dropped: the vector recognizer reads none either, and a below-the-last-staff rule added false lines.
  - **2026-10-20, false scanned zeros:** an unread glyph is read as fret 0 only if it has at least 200 px of ink, about a full zero at 300 DPI. Small marks beside the staff (stems, slurs, scraps) had been read as zeros, and each one shifted its measure's rhythm grid.
    - Tuning set: timing 91.6% → 96.1%, exact measures 56.9% → 66.1%, content 89.4% → 89.5%.
    - Held-out set (20 other files): timing 91.5% → 95.9%, exact measures 57.5% → 71.7%, content 92.0% → 92.4%.
    - Tried and dropped: a ring-shape gate (it lost as many real zeros as false ones), and leaving unread zeros out of the timing grid.
    - Still open: staves whose lines are hidden by dense fret digits, or printed faintly, are not found. One file loses a whole system (6 measures), another its last two-measure staff.
  - **2026-10-20, sharp chord names:** vector PDF imports read every sharp in a chord name as a flat ("F♯ Maj" became "Fb Maj"). TablEdit's Tef265 font draws both signs at code `!`. The flat glyph is 198 units wide and the sharp 224, so the width now tells them apart. Across the Brainjo PDFs the narrow sign comes only after A, B and E (1,422 times) and the wide one after F, C, G, D and A (191 times).
  - **2026-10-20, staves hidden by digits:** a staff line now runs on across gaps of up to 40 px, because fret digits and specks break a printed line into pieces too short to count. A staff that one detection pass finds over lines the other pass misses is kept too. One evaluation file had lost a whole system (6 measures).
    - Tuning set: content 89.5% → 96.9%, timing 96.1% → 96.6%, exact measures 66.1% → 74.6%.
    - Held-out set: content 92.4% → 97.3%, timing 95.9% → 96.0%, exact measures 71.7% → 76.2%.
    - No file got worse on either set.
    - Still open: a final staff printed faintly enough that only 2 of its 5 lines are dark enough to detect.
  - **2026-10-20, short final staves:** a staff only a fifth of the page wide is kept (the minimum was a quarter), so a closing two-measure staff is no longer dropped. Tuning set: content 96.9% → 97.4%, exact measures 74.6% → 75.0%, and two files reach the vector reading's measure count. The held-out set is unchanged on every file.
  - **2026-10-20, scanned chord labels:** the sign between a label's root and its suffix is read from its ink. A flat is a tall left stem with a closed bowl in its lower half; a sharp is two bars across with no stem. A sign that is neither drops the label rather than guessing. Labels with all-capital suffixes ("GSUS") are read, crop labels are centred on their band, and the page-wide read of a label the crop already read is dropped. `normalize_chord` now accepts sus2 and sus4 (the pattern had `\d` in a double-quoted string). The evaluation also counts extra raster diagrams and same-name mismatches.
    - Tuning set: diagrams 53 → 54 of 65; extra 5, differ 2.
    - Held-out set: 45 of 56, extra 10, differ 1, all unchanged.
    - Tried and dropped: reading an unmarked string as open (+4 on the tuning set, but +4 extra grids on the held-out set).
    - Still open: barre bounds, a grid read 3 strings wide, and labels lost to noise or to a neighbouring grid.
  - **2026-10-21, light "1"s:** a narrow, holeless glyph that OCR leaves unread (8–14 px wide) is read as a 1. The zero fallback had been dropping it, which cut the first digit off two-digit frets. Tuning set: content 97.4% → 97.5%, exact measures 75.0% → 75.3%. Held-out set: exact measures 76.2% → 76.3%. No file got worse.
    - Classifying the 158 inexact tuning measures gave: missing note 59, wrong fret 27, position only 26, extra note 23, mixed 23. The main causes are lost or invented zeros, and two-digit frets losing a digit.
  - **2026-10-21, scanned chord grids (round 3):** a grid with fewer than four strings is dropped when a longer grid on the same top and bottom contains it, so a three-string sub-read no longer replaces a four-string diagram. A label root with one misread glyph keeps its root when a suffix follows, and the sign is then read from its ink ("Fi Maj" → F# Maj). Tuning set: diagrams 54 → 55 of 65; extra and differ unchanged. Held-out set: unchanged on every column. Still open: Maj read as "ij" (252, 270), barre bounds (36, 90), spurious five-line grids that a label can attach to.
  - **2026-10-21, PDF pair evaluation (#395):** `script/stage_pdf_pairs.rb`, `gp_notes.mjs` and `evaluate_pdf_pairs.rb` score imports against Banjo Hangout TEF and Guitar Pro originals (staged in ignored `tmp/pdf-pairs/`). Baseline: TEF sample 88.5% content recall (held-out 82.2%), Guitar Pro 48.3% on 34 of 129 usable pairs, PlayBetterBanjo 160 of 192 import. The 32 that fail report no five-line staff; 26 are Mac Quartz prints with hairline staff lines. The MusicXML reader now reads `tuning-alter`, and the TEF truth keeps the first pass of each measure number (TablEdit's conversion writes repeats out in playing order).
  - **2026-10-21, import speed (#397):** raster pages and deskew run in parallel (`PLAYTAB_PDF_THREADS`); Tesseract is single-threaded per process; vector glyph clustering computes each bounding box once. Output is identical on a 100-PDF snapshot (`script/pdf_snapshot.rb`). Brainjo scans: total 416 → 291 s. One deadline (`PLAYTAB_PDF_DEADLINE`, 100 s) kills external commands and fails with a clear message. Still open: pure-Ruby pixel loops hold Ruby's global lock (GVL), so pages barely overlap; batched OCR; deskew without ImageMagick's measuring pass.
  - **2026-10-21, Guitar Pro pairs (#399):** Guitar Pro tunings now compare in MusicXML line order (0/34 → 14/34 match), and starts compare on a 1/96 grid. The 48% is recognition, not truth: track, measures, string order and the 5th string were checked by eye on 8 pages. Causes:
    - tab digits in a symbol-encoded font (llPDFLib);
    - no five-line detection on Qt 5.9 and macOS prints;
    - banjo and guitar staves merged;
    - measures over-split.

    53 of the 61 "arrangement mismatches" are recognition failures (the PDF read ≤ 20 notes).
  - **2026-10-21, Mac Quartz prints (#400):** the vector segment frame is now the page CropBox, replacing a fixed 607×782 clip that cut 901×1275 pages. Filled thin rectangles count as barlines, staff runs join under printed text, and a page keeps vector systems only when every staff group became one. The 100-PDF snapshot has 94 files identical and 6 improved (4 errors now import). PBB Quartz files: 27 → 29 of 57 import, notes 975 → 1342. Still open:
    - t/i/m fingerings drawn as paths;
    - partly read pages (Red Hills, Act Naturally).
  - **2026-10-21, import speed round 2:** pages run in forked workers, so the pure-Ruby loops overlap. libvips never runs in a process that forks: children of a process that has used libvips hang. The other changes:
    - staff lines are found from per-row ink runs;
    - text-PDF circle and dot centres are computed once per page;
    - vector glyph containment goes through a grid;
    - Tesseract word OCR overlaps staff finding;
    - a libvips lean estimate gates ImageMagick's deskew.

    The output is identical on the 100-PDF snapshot. Timings:

    | Set | Before | After |
    |---|---|---|
    | Brainjo scans, total | 217 s | 114 s |
    | PBB files, total | 210 s | 78 s |
    | Nobody's Fault But Mine | 41.6 s | 2.6 s |
    | Through Puma: Buffalo Gals | 32.7 s | 3.8 s |
    | Through Puma: 4-page scan | 14.9 s | 7.3 s |

    Still open: batching Tesseract (psm-6 per page, vector shape atlas).
  - **2026-10-21, honest pair scoring (#403):** a PDF that read fewer than half the truth's notes counts as a recognition failure, not "another arrangement".
  - **2026-10-21, Guitar Pro symbol-font digits (#404):** the Guitar Pro 5 tab font has no ToUnicode map and puts fret n at code 0x21 + n. Runs in a font named like "Guitar Pro" are read as digits. GP pairs: matched notes 5,083 → 14,842, errors 29 → 7.
  - **2026-10-21, Tesseract overlap (#405):** vector shape reads run on threads, and scan technique and glyph reads run beside the grid OCR. Output identical; PBB total time −13%.
  - **2026-10-21, rhythm from stems and beams on vector prints (#406):** Guitar Pro Qt prints with path-drawn digits (most PlayBetterBanjo files) took timing from spacing only. Stems (filled rectangles) and beams (filled quads) under the tab now time each bar through the TablEdit beam pass (`Tef2::BeamRhythm`, shared with the text route); a bar that doesn't fill 4/4 falls back to spacing, and the warning counts those bars. Header OCR reads at two resolutions and picks word by word; all-caps lines are title-cased and web addresses lower-cased. PBB Qt: 1,427 of 2,446 bars beam-timed. Still open on this route:
    - missed digits, ghost "(0)" glyphs and split two-digit frets (most of the spacing fallbacks);
    - time signature (assumed 4/4), dots, rests, tuplets;
    - quad beams on the text route (Banjo Hangout GP Qt pairs).
  - **2026-10-21, Guitar Pro bar assembly (#407):** short notation staves above a tab staff and six-line staves beside a five-line one are not counted; small measure numbers don't hide barlines; barline clustering 10 pt. GP pairs: ok 59 → 119, measure count right 28 → 76 of 129, content recall 72.3% → 86.7%, exact measures 31.1% → 46.4%. TEF tuning: content 88.2% → 91.3%, nothing worse. Still open: Qt/Quartz rectangle barlines (broken staff lines first), clipped left-edge bars, a second five-line tab staff on one page.
  - **2026-10-22, vector prints, events (#409, #412):** missed and two-digit frets, "(n)" ghost notes, a page time signature from beam sums, rests, muted X notes as dead notes, and offset chord digits. PBB Qt bars timed from beams: 1,427 → 2,126 of 2,446. Carpe Diem (TEF tuning 16406) prints 2/4 while its TEF says 4/4; the import follows the print.
  - **2026-10-22, text route for Qt/Ghostscript Guitar Pro prints (#416, Astra):** staves drawn as hairline rectangles, SMuFL (Bravura) rests and time signatures, triplets. The Old French Reel (24608) moves off the raster route: 19/19 measures and 126/126 notes exact. Still open: the "timing inferred from horizontal layout" warning shows even when the bars are beam-timed.
  - **2026-10-22, barline copies (#419):** #416's 1.5 pt filled/stroked barline gap gave TablEdit PDFs a phantom bar per system (19977 read 2/4, 16623 4/8). A lone rectangle within 10 pt of a stroke is its copy; a pair is a printed repeat. TEF tuning exact measures 50.4% → 50.9%, held-out 52.6% → 53.0%; Melinda keeps its repeat.
  - 2026-10-08, on the user's banjo collection (378 `.tef`, 637 PDFs, 1,579 pages): all 378 TEF files parse (96,365 notes, 6,365 chords, 475 texts, all 5-string); 25 of 25 sampled PDFs convert to MusicXML with only the known inference warnings; `Tef265` is the tab font in 636 of 637 PDFs and its subset font program is embedded in them. 360 files exist as matched `.tef` + `.pdf` pairs, which is a ground-truth harness. The recognized time signature matched the TEF file on all **360 of 360** pairs. It was 355/360 until the numerator stopped being inferred from glyph width (numerator 2, 3 and 4 all sit in the 362–376 band the 280/370 thresholds cannot separate) and started being measured from the durations the page prints. Details in `docs/design/tef-symbol-font.md` §H and §I.
  - 2026-09-26: the branch's work is all on main already; its PDF library files match main. Repeats, endings, fingerings, technique labels, grace notes and time signatures are recognized from scans.
  - **Deskew done.** Each rendered page is straightened with ImageMagick when its lean exceeds 0.2° (up to 8°), keeping the page size. On a copy of the Foggy Mountain scan tilted 1.2° or 1.8°, recognition went from 0 notes to 84–85 of 85, 56–61 of them identical to the straight scan. Most differences are digits blurred by the test's double resampling. The Ballad and Foggy private regressions are unchanged.
  - **Confidence-aware review done.** A scanned fret is flagged when Tesseract didn't read it with at least 85 confidence: a low score, a digit changed after reading, or a zero overriding a read digit. Zeros found by their ring shape are not flagged. The import warning lists the measures, the preview draws flagged frets in red, and editing the fret or Note → "Fret is correct" clears the flag. Flagged: Ballad 27 of 160 notes, Foggy 47 of 724.
  - **Scanned chords and sections done.** Tesseract words are joined into phrases with their neighbours, and only phrases read with at least 80 confidence that are a chord name or a known section word (optionally numbered, like "2nd break") are placed. So "Key of G" gives no chord and lyric lines give no section. Foggy Mountain now gets 13 chords (G, Em) and "2nd break"; the Ballad scan's only "Verse" sits inside a lyric line and is left out. Lyrics and chord diagrams from scans are still not imported.
  - **Scan evaluation and layout fixes.** `script/evaluate_raster_corpus.rb` renders 20 of the private Brainjo vector PDFs as 200-DPI image-only scans and compares scan recognition with vector recognition. Fixes it drove: staves whose lines are broken by fret digits are found; a staff's width is followed across digit gaps (it was cut to one stretch, losing most barlines); short final staves are kept; and bold time signatures are read by shape when Tesseract fails. Result: time signatures 2 → 20 of 20, notes matching 46% → 82%, positions matching among those 23% → 89%, identical measures 0.6% → 29%. Ballad and Foggy regressions unchanged.
  - **Scanned digits on larger staves.** Staff-line cleanup was tuned for 24-pixel spacing: on larger print it cut digits in two across the line and erased the sides of 0s. Cleanup now scales with staff spacing and keeps strokes that run straight through the line. Glyphs the grid OCR leaves empty are re-read one per line, keeping only reads of 85+ confidence (Tesseract read whole grid rows as one zero-confidence word). A 0 read as 6/8/9 is corrected when it has one tall, centred hole. Tesseract whitelist arguments were also being ignored (passed after `tsv`). Evaluation: notes matching 82% → 90%, identical measures 29% → 51%.
  - **Scan timing clean-up.** The time-signature zone scales with staff spacing, so 4/4 digits are no longer read as frets. Technique-label letters (the H of "H", the P of "Po") are no longer guessed as fret 0: the fallback 0 is refused for H and P shapes, and glyphs re-read one per line are not forced to digits. Evaluation: positions matching 90% → 92%, identical measures 51% → 57%. Counting beams under scanned notes, as the vector recognizer does, agreed with the vector counts 96% of the time but didn't improve timing on the 20 scans (90.8% vs 91.6%) and broke a Ballad regression, so it was left out.
  - **Scanned lyrics imported (2026-10-07)** on `feature/scanned-lyrics-import` (landed as `82d5772`): the page OCR keeps its row-joined lines marked, and `lyrics` reads them from the printed "LYRICS & CHORDS" page, from the pages that follow it, and from a page with no tablature at all. A line is kept when every word was read with at least 80 confidence, it sits in the left margin outside a staff band (so fret digits, fingering letters and technique labels are never lyrics), and it is not a lone chord name, a lone number, or a row of single lowercase fingering letters. The import warning now lists only what is still missing. The private Ballad and Foggy scans are not mounted on this machine, so their lyric pages are unverified.
  - **Scanned chord diagrams imported (2026-10-09)** on `feature/scanned-chord-diagrams` (#220): `raster_chord_diagrams` was called by `page_data` but never defined, so every image-only PDF import failed with `undefined method 'raster_chord_diagrams'`. The stage finds grids in the page pixels (fret-bar stacks joined by overlap, so a barre printed over the nut reads as one grid; strings, dots, barre lines), maps them to PDF points, and reads each printed label from an atlas of band crops in one Tesseract call (bands normalized to a fixed height, blank gaps between tiles, barre ink blanked). Labels are accepted by chord-name shape with a one-edit suffix repair (`G Mai` → `G Maj`), never guessed. On 7 private Brainjo files the raster path reproduces 19 of the 23 diagrams the vector path finds exactly (4/4, 3/3, 2/2, 4/4, 5/7, 1/3); it also finds 3 diagrams on Alabama Jubilee where the vector path finds none. `script/evaluate_raster_corpus.rb` now reports diagram agreement.

- [x] **11. Audit editor UI against parsed TEF3 fields** — `chore/editor-parity-audit`
  - Check `app/frontend/music/editor/*` and `app/frontend/music/score.ts` for whether capo, clef, per-note dynamics, pick-stroke direction, and the second voice-per-string are exposed anywhere in the editing UI, given that the TEF3 parser already reads them.
  - Result determines scope for items 12 and 17 below: fields with existing (even partial) editor support only need export wiring; fields with none need editor work too.
  - No code changes expected beyond findings; produces a short note per field (present / absent / partial) to fold into the affected tickets.
  - Findings (2026-09-26). TEF3 export reads the edited MusicXML (`Exporter::Model.from_musicxml`), not the parsed TEF, so a field survives a round trip only if the importer writes it into MusicXML, the editor keeps it, and the exporter reads it back.
    - **Capo — partial.** Import writes only a "Capo N" words direction (item 20). The editor reads that, converts it to `<capo>`, and edits capo and 5th-string capo in Score settings. The exporter ignores both, so the TEF instrument capo is always 0.
    - **Clef — absent.** The importer hardcodes treble-8vb notation plus TAB and never uses the parsed `clef`/`middle_c`. The editor keeps `<clef>` attributes but offers no control. The exporter writes no clef. Export wiring only; no editor work unless a non-default clef turns up in the corpus.
    - **Per-note dynamics — absent.** Parsed (`dynamic`, byte 2 bits 5–7) but never written to MusicXML, so nothing reaches the editor or exporter. Needs an importer representation (MusicXML `<dynamics>`, or `<note dynamics="…">` for velocity), editor controls, and export.
    - **Pick-stroke direction — partial.** Only `stroke == 1` is used, as the thumb marker ("TEF fingering T"), which the editor exposes as the Thumb fingering choice. The exporter writes thumb as fingering code 6, not as a stroke. Other stroke values are dropped on import, so the editor has nothing to show.
    - Update (2026-09-27, More Fingering sample). Byte 7's top three bits follow the Hand palette's top row: 1 thumb stroke, 2 other-finger stroke, 3 upstroke (▽), 4 downstroke (△). The value 7 puts the left-hand fingering in the notation; the right-hand part of the byte then holds its placement, in the palette's bottom-row order (0 default, 1 further right, 2 below, 3 left, 4 above), not a finger. Pick strokes now import as MusicXML up-bow/down-bow, drawn by alphaTab. The thumb stroke still shows as a T but is kept as its own value, and all of these export back exactly. The other-finger stroke and placements are kept but not drawn. Value 6 (6 notes in 5 songs, always with a right-hand T) shows the right-hand letter above the tablature instead of below it, confirmed in Mean m1. Playtab shows the T in its usual place and exports the value back unchanged.
    - **Second voice per string — partial.** The importer writes `<voice>2</voice>`. The editor addresses beats by voice (Properties → Go to → Voice 1–4) and edits existing voice-2 beats in place. It cannot create a voice-2 beat where the source has none. The exporter reads no voice and writes none, and warns that independent voices are not preserved.

- [x] **12. Close TEF3 export data loss** — `feature/tef3-export-parity`
  - `lib/tef2/exporter.rb::TableditWriter.note_record` currently hardcodes `effect2`/`effect3` to `0, 0, 0` on every note regardless of source data — fix so parsed effect bytes round-trip.
  - Write back `dynamic`, `stroke` (pick direction), and grace-note effect/fret, all of which are parsed but currently dropped on export.
  - Write back per-instrument `capo` and `clef`, parsed in `parse_instruments` but never referenced in `TableditWriter`.
  - Stop hardcoding MIDI program 105 (banjo) in export; write the source instrument's actual `midi_voice`/`midi_bank`.
  - Add round-trip tests: import a fixture exercising each field, export, re-import, assert values match the original.
  - Scope from item 11: capo, clef, stroke/thumb and grace fields need exporter wiring only (MusicXML already carries them, or the importer can add them without new editor UI). Dynamics also need an importer representation before export can round-trip them; editor controls for dynamics can follow in item 17. Raw `effect2`/`effect3` bytes are not in MusicXML today, so round-tripping them means writing them as `other-technical` metadata on import (as unsupported effect codes already are).
  - Done (2026-09-26). TEF3 import now keeps the raw secondary effects, non-default dynamics and pick strokes as per-note `TEF …` metadata, writes the real one-based MIDI program and bank, and keeps non-default clef, middle-C and 5th-string capo bytes as `playtab-tef-*` identification fields. Export reads them back, reads the capo from `<capo>` or the legacy "Capo N" words (no longer exported as a text), restores absolute 5th-string frets, derives the remaining primary and secondary effects from MusicXML that did not come from TEF, folds each grace note into the TablEdit note it leads into (warning when a grace cannot be represented), and lays out the instrument record as TablEdit does. The parser no longer reads byte 2's top bit (the dynamic's high bit) as a tie.
  - Private corpus check (104 TEF3 files, 28,778 notes): every note and instrument field round-trips except known equivalents. Hammer-on/pull-off take their direction from fret movement on import. An open 5th string written as the capo fret returns as 0; it looks and plays the same. Two same-fret legato markers were already dropped on import.
  - Dynamics have no documented TablEdit value order, so they carry no playback meaning yet.

- [x] **13. Restore TEF3 repeat support** — `feature/tef3-repeats`
  - `lib/tef2/tabledit_v3_parser.rb` hardcodes `repeats: []` for the modern TEF3 layout even though the older `full_parser.rb` (TEF2) already decodes a repeat table — port/adapt that logic to the TEF3 content stream.
  - **Before implementing**, read TablEdit's own "Reading List" manual page (`reading_list.htm` / `glos_reading_guides.htm` in its help file) in full: TablEdit does not store simple start/end barline pairs. It stores an ordered list of up to 96 measure-range sequences (e.g. "1-16, 3-14, 17-18") and *derives* repeat signs, voltas, Da Capo/Da Segno/Segno markers, and named section labels from that list. Modeling this as flat barline pairs will misrepresent any file using Da Capo/Da Segno or named sequences.
  - Export repeat barlines in `TableditWriter` instead of relying on the existing loss-warning at `exporter.rb:358`.
  - Cover with a fixture containing simple and nested repeat sections, plus at least one using Da Capo/Da Segno.
  - Done (2026-09-26). The reading list sits at header pointer 0x80: a u16 record size (32) and count, then per range a u16 first and last measure (1-based); the rest of each record is the range name, which TablEdit leaves as uninitialized memory. `Tef2::ReadingList` decodes it into repeats (with play counts), first/second endings (any first-ending length, one-measure second ending, as TablEdit prints them; checked against the private PDFs for Big Sciota, Jolene, On the Road Again and Silver Bell), and D.C./D.S. al Coda or al Fine with segno and coda. It works out alphaTab's playing order, and export writes the playing order back as a reading list. The frontend reads a D.C./D.S. as al Coda or al Fine when the score has a To Coda or Fine; alphaTab's MusicXML reader only makes plain jumps. Duplicating a measure leaves its jump marks behind.
  - Private corpus: 36 of 104 TEF3 files have a reading list. All decode to TablEdit's playing order except Silver Bell, whose D.S. retakes repeats that alphaTab plays once; the import warns. Import then export reproduces the playing order for 103 of 104 files. Lists may re-split: "1-4, 1-4, 1-4, 5-8" can come back as "1-4, 1-4, 1-8".
  - Nested repeats have no plain form; they fall back to a D.C./D.S. with a warning. None are in the corpus.

- [x] **14. Export alternate endings** — `feature/tef3-alternate-endings`
  - Endings are already parsed (`parser.rb:268-279`) and rendered in MusicXML but never written back to `.tef` — add the write path in `TableditWriter` and remove the now-inapplicable loss warning.
  - Depends on or can be bundled with item 13 since both derive from the same Reading List structure, not independent barline pairs — see item 13's note.
  - Done with item 13: no TEF3 file in the corpus has explicit ending records (0xB7). TablEdit keeps endings in the reading list, so TEF3 export writes them that way and no longer warns. TEF2 export still warns that repeats, endings and jumps are written in order.

- [x] **15. Support mid-score tempo and time signature changes** — `feature/tef3-tempo-timesig-changes`
  - Tempo changes are parsed (`parser.rb:280-287`) but `TableditWriter` only ever exports the single global header tempo — add mid-score tempo change export.
  - Mid-score time signature changes aren't parsed at all for TEF3 (`time_sig_changes: []` is hardcoded) — determine the TEF3 encoding for a time signature change event and decode it, mirroring how tempo changes are found.
  - Fixture files should include at least one file with a tempo change and one with a time signature change partway through.
  - Status (2026-09-26). Time signatures: TablEdit 3 keeps one per measure in the measure table, which import already reads and TEF3 export writes; `time_sig_changes: []` only matters for TEF2. A round-trip test now covers 3/4 → 4/4 → 6/8, and 3 private files change meter.
  - Tempo changes are **blocked on a sample**: no private TEF (104 TEF3, 271 TEF2) has a mid-score tempo change, and MuseScore's TablEdit importer reads only the header tempo. The parser's 0xFE record is unverified, so export does not write it. Instead it warns that later tempo changes are not represented. Needs a TablEdit file saved with a tempo change.
  - Unblocked (2026-09-26) with a TablEdit sample (private `0376-Tempo_Change.tef`, changes to 240 and 180 BPM): a tempo change is content record 0xFE with the BPM in bytes 2–3, at the note's position. Import now places each change by offset, and TEF3 export writes it back. The dialog's Duration (a gradual change, in quarter notes) is byte 4, confirmed with a second sample (Durations 4 and 2). It's kept on the tempo direction as `data-playtab-tempo-duration` and exported, but the preview plays the change instantly.
  - Found alongside: MuseScore's importer (`src/importexport/tabledit/internal/importtef.cpp`) marks a tie on the second note as dynamic value 7 in byte 2. Import and TEF3 export now follow that; byte 8 bit 1 is still read for earlier Playtab exports.

- [x] **16. Add key signature and transpose support** — `feature/key-signature-transpose`
  - Neither exists anywhere in the codebase today. Reverse-engineer where TablEdit stores key signature (likely near the instrument or header block) using minimal-diff sample files the same way prior format work was done.
  - Transpose is an editing operation in TablEdit rather than stored state — decide whether to implement it as a score-level edit action in the frontend editor plus corresponding fret/tuning recalculation, or scope it out if it's genuinely just a transient UI convenience with no persisted effect.
  - Done (2026-09-26). TablEdit 3 stores the key per measure: a signed fifths byte at offset 2 of each measure-table record, which MuseScore's TablEdit importer also reads. Import now writes the opening key and any key change; it no longer hardcodes G major, though TEF2 imports keep G. TEF3 export writes each measure's key back. The private corpus has key 0 (TablEdit's default) in 103 files and A major in one, with no key changes. The editor already edits the key in Score settings.
  - Transpose is scoped out. TablEdit's transpose is a one-off edit with no stored state. On a banjo, the capo (Score settings) transposes while keeping fingerings, and a tuning change with "Keep pitches" rewrites frets. A fret-shifting transpose can't keep open-string fingerings when it goes down. Revisit if a real arrangement needs one.

- [x] **17. Decode the extended note-effect cluster** — `feature/extended-note-effects`
  - The TEF primary, secondary, and combination effect fields are decoded, and raw effect settings are retained for TEF round-trip. This does not mean every effect has full playback semantics, an editing control, or a paired tablature/notation rendering; finish those in item 36.
  - The importer keeps the effect dimensions separate. The combination list is not another name for the primary effect: it can change playback or engraving of the selected note, and must remain independently editable (see item 36).
  - Effect-specific setting values are retained as `TEF effect setting N` and written back to TEF3. Their playback/rendering meanings (roll speed, vibrato rate/depth, tremolo subdivision, choke amount, staccato duration, and other parameters) are still unfinished under item 36.
  - Staccato (secondary 7) has its own code path, separate from the legato pairing logic.
  - Reference: MuseScore's TablEdit importer reads byte 7's low five bits as right hand × 6 + left hand (left hand 1 = open, 2–5 = fingers 1–4; right hand 1 = thumb, then index, middle…). Playtab decodes only the single values 2–6. The private corpus uses nothing else.
  - Status (2026-09-26), following MuseScore's TablEdit effect table (`note.cpp`):
    - The primary effect (byte 3 low nibble) is 1–15: hammer-on, pull-off, slide, choke, brush, natural and artificial harmonic, muted, tapping, vibrato, tremolo, bend, bend-release, roll, dead note.
    - The secondary effect (byte 5 low nibble) is 1–9: let ring, slap, rasgueado, ghost, tremolo bar up/down and dive/return, staccato, fade in, fade out.
    - The combination effect (byte 5 high nibble) is hammer-on, pull-off, roll, brush, harmonics, let ring, ghost, variation. So `effect1`/`effect2`/`effect3` already separate primary, secondary and combination.
    - Import now also draws brush, combination brush and rasgueado as a strum, muted as an x notehead, and combination ghost in parentheses. It stops drawing combination value 10 as a dead note (not in MuseScore's table). Brush and muted carry `TEF brush`/`TEF muted` so TEF3 export writes the primary effect back; the raw secondary and combination values already round-trip (item 12).
    - Both hands' fingerings (right hand × 6 + left hand) now decode, render (`TEF fingering I/M/A/C`) and export.
    - Staccato (secondary 7) has its own code path, separate from the legato pairing.
  - Effect settings (2026-09-26, from the user's TablEdit samples `0378-Effects_Default` / `0379-Effects_Change`): the setting adjusted with `<` / `>` is byte 4 of the note record, the same byte as a grace note's fret. Nothing else in the file changes.
    - After three `>` presses the roll holds 0x30 (speed in the high half). Two presses on vibrato, tremolo, choke, staccato and brush each gave 0x02. A single `>` on vibrato (amplitude) left no trace.
    - Import keeps the byte as `TEF effect setting N` on notes without a grace note, and TEF3 export writes it back (the sample round-trips). Mapping each effect's value to playback (roll speed, vibrato rate and depth, tremolo subdivision, choke amount, staccato length) is still to do. It needs samples that step one setting at a time.

- [x] **18. Finish second-voice-per-string support** — `feature/second-voice-support`
  - `voice` is already parsed (`parser.rb:247`) and rendered in MusicXML (`full_musicxml_builder.rb:419,459`), making this the most complete of the unfinished features — but `TableditWriter.note_record` has no voice field at all, and item 11's audit should confirm whether the editor UI supports it.
  - Scope depends on item 11: if the editor already has partial support, this may just need export wiring; if not, editor work is needed too.
  - Item 11 result: partial. The editor navigates to and edits existing voice-2 beats; adding a beat to an empty second voice, and TEF3 export of the voice bits (byte 3 bits 4–5), are the remaining work. MuseScore reads byte 3 bits 4–5 as 0 default, 2 upper and 3 lower voice.
  - Done (2026-09-26):
    - **Editor.** Measure → "Add second voice" adds whole-measure rests in a new voice on each staff (after a `<backup>`) and selects them, so the usual rest-to-note entry fills it. "Remove second voice" takes it out again once it holds only rests.
    - **Voice pairing.** Staves are paired by voice order, so a MuseScore-style score (notation voice 1, TAB voice 2) works. The paired notation rest is now matched in the same voice, not by beat number across voices.
    - **TEF3 export.** The TAB staff's second voice in each measure is written as TablEdit's lower voice (byte 3 bits 4–5 = 3). A third voice warns and joins the first; TEF2 export warns that it merges voices.
    - **Upper voice.** TablEdit's explicit upper voice (2) reads as the first voice; no corpus file uses voices.

- [ ] **19. Add remaining score markings and symbols** — `feature/musical-symbols`
  - TablEdit's Insert menu musical symbols (trill, mordent, fermata, emphasis points), crescendo/decrescendo markings, and scale diagrams have no code footprint — lowest priority of this list since they're less commonly used than the note-effect cluster.
  - Percussion events are also unimplemented for TEF3 (`percussions: []` hardcoded); the older TEF2 `full_parser.rb` path has some percussion handling worth checking for reusable logic first.
  - Partly done (2026-09-26), from the same sample with one item from each of TablEdit's custom-palette kinds. The kinds are: musical sign 0x36 (byte 2 the sign: 0x6B fermata, 0x6C inverted fermata), accent 0x37, crescendo marker 0x38 (byte 7 the change, "+16"), legato controller 0x3D, beam break 0xBD, special character 0xF5 (byte 2 the character), and reading guide 0xB7. Import keeps them as `TEF mark` metadata and TEF3 export writes them back byte for byte. TablEdit 3 files also keep a non-default instrument output value (0x0730 in the new sample) through export.
  - The preview now draws fermatas (both signs as alphaTab's medium fermata), accents and crescendos on the beat at their position. A mark on an empty position stays undrawn but is still exported. Tempo changes now sit at the start of the measure with an absolute offset, so alphaTab places them where TablEdit does (the second change in the sample had been drawn a half measure late).
  - Special characters now draw as text on the beat at their position (2026-09-26).
  - Percussion and other modules: the TEF3 parser used to reject any file with more than one instrument. It now imports the first five-string instrument (TablEdit numbers all modules' strings in one sequence, as MuseScore's importer reads them) and warns which instruments, and how many notes, are left out. Playtab has no percussion part to put drum notes in.
  - TEF3 drum patterns (2026-10-20, #366): the 806 TEF3 files in the Banjo Hangout corpus carry no pattern section; drum kits import through ordinary records. Closed unless a TablEdit file that uses patterns turns up.
  - Remaining, **blocked on samples**: the other musical-sign codes (trill, mordent, …), and what a legato controller draws.
  - The TablEdit font question is answered (2026-10-08, `docs/design/tef-symbol-font.md`): **no font is needed for tab numbers and text** — the digits are ASCII and `decode_text` already yields Unicode, drawn in the item 33 score fonts. `tef265.ttf` is Mac Roman text plus TablEdit's own ornaments keyed by byte; Chromium refuses to load it (verified against four rewrites) and it ships no licence, so it cannot be used. For symbols the equivalent is **SMuFL, already bundled as Bravura (OFL)**, which carries every symbol TablEdit's Insert menu offers; symbol fonts stay as they are. The banjo corpus (378 files) carries **no musical signs, no special characters and no unknown mark kinds**, and shows no Mac Roman text encoding, so the sign codes stay blocked on samples; SF-05 is closed and SF-01..SF-04 stay open.

- [x] **34. Notation edit mode** — `notation/*` (design and decision log in `docs/design/notation-editing.md`)
  - Done (2026-10-11, overnight, PRs #226–#234): the Notation toggle works while editing and a notehead click selects its note. The tablature note stays the source of truth and every notation edit is written on the beat's notes in both staves. Built: articulations, ornaments, tremolo, fermata, arpeggio and bowing marks; dynamics and hairpins; slurs, glissandi and octave lines; accidental spelling and moving notes by semitone or octave; stem direction and nine notehead shapes; clef and key signature changes; segno, coda, To Coda, Fine, D.C. and D.S. (refusing jumps that would never end); and entering a note by clicking a pitch on the staff. Commands are in the ribbon's Notation menu, the right-click menu and a folding palette in the Properties panel.
  - The follow-ups first listed here are built: keyboard shortcuts and staff note entry (decisions 15, 20, 27), dragging notes (21, 23), rests from the staff (20), beam grouping, cue notes (30), courtesy accidentals (31) and marks on grace notes (22, 24). What is still open is tracked in item 39.

- [ ] **35. Support changing the music font** — `feature/music-font-choice`
  - Deferred (2026-10-09): for now, notation glyphs come from alphaTab's default music font (Bravura). Score text can be changed on the Appearance page; music glyphs cannot.
  - Options surveyed in `docs/design/appearance-settings.md` (section G): Finale's Maestro, Dorico's Bravura and Petaluma, LilyPond's Emmentaler. Each would need SMuFL coverage checked against alphaTab before offering it.

- [x] **36. Long-neck banjo** — `feature/long-neck-banjo`
  - Done (2026-10-10): a long-neck banjo (three frets longer, tuned a minor third lower) starts its 5th string at fret 8, not 5. The start is a score setting, `playtab-fifth-string-nut` in the MusicXML identification (absent means 5), read by `documentFifthStringNut` and carried to alphaTab's model as `playtabFifthStringNut`; `writtenFret`, `writtenFretPitch`, `neckFretError`, the 5th-string playback override and the move-to-string maths all take it as a final argument that defaults to 5.
  - Score settings has "5th string starts at" (Fret 5 standard, Fret 8 long neck) and the tuning presets gain "Long neck (E)" (eBEG#B, start 8). Moving the start rewrites every fretted 5th-string note so its pitch is unchanged (fret 7 becomes 10), and the 5th-string capo (spike) pairs at capo + 8. New score takes the same preset and control. The fingerboard leaves frets 1–8 empty on the 5th string, and the piano keyboard places 5th-string pitches from fret 9.
  - Limits: TEF numbers the 5th string from fret 5, so TEF export refuses a long-neck score (client message and `ScoreDocument.long_neck?` in the export endpoint); TEF and PDF import still read every file as a standard neck. Native v1 scores stay open G on a standard neck.

- [x] **37. Parts dialog** — `feature/parts-dialog`
  - Done (2026-10-10): the parts are managed in their own dialog, **Score ▸ Parts…**, not in Score settings. Add part… is at the top and a Part dropdown (in the file's order, so it does not reshuffle) chooses the part, with Remove part… beside it (it asks first, as removing from the parts list does, and is off for a score's only part); below it are that part's name, sound, tuning (with the 5th string's start) and capo. Choosing a part makes it the edited part, as clicking it in the parts list does; adding one from the dialog does the same. Apply keeps the dialog open and says what changed, so several parts can be set in one visit. Score settings keeps the score's own title, credits, tempo, feel, key and display.
  - Limit: choosing another part discards unapplied changes to the one before.

- [x] **38. Parts in practice, and a faster multi-part TEF import** — `feature/practice-parts`
  - Done (2026-10-10): practice mode has the same parts column as the editor for a score with several parts (it was only inside the Playback settings popover): click a name to show that part alone, the eye adds or hides one, Show all, and mute, solo and volume. The Playback settings popover also opens upward now, so its sound bank selector is no longer off the foot of the window.
  - Done (2026-10-10): a five-part TEF (`Rocky Raccoon.tef`, 2.7 MB of MusicXML) took 3.2 s to convert because `FullMusicxmlBuilder.write_measure_notes` rebuilt the hammer-on, slide and tie pairs from all of a part's notes for every measure. They are built once per part (`note_pairs`): 1.2 s, with byte-identical MusicXML for 168 sampled files and a test that the builders run once per part. The page itself was never the problem: with all five parts shown it holds about 27,000 DOM nodes and still scrolls at 60 fps. What remains of the ~5 s import is the client parse (~1.2 s) and alphaTab's layout (~2.5 s).

- [ ] **41. Guitar Pro import completeness and editor feature parity with Guitar Pro** — `feature/guitar-pro-parity`
  - Done (2026-10-22, #410): Guitar Pro 3–8 import (`.gp3 .gp4 .gp5 .gpx .gp`) through alphaTab and `music/guitarPro.ts` (score → MusicXML). Round trip exact on 42,284 notes (129 Banjo Hangout pairs) and 96,600 notes (287 catalog files). Dead notes (`<notehead>x</notehead>`) are now read, which also restores dead notes in TEF and PDF imports (user: they must always render, by design).
  - Done (2026-10-22, #413): percussion tracks, credits, slide-in/out mapping, pick-stroke import/export, and first-beat timing for a leading grace.
  - Done (2026-10-22, #414): Guitar Pro 1/2 `.gtp` import (67 Banjo Hangout files) through Playtab's parser.
  - Done (2026-10-22, #415): preserve GP album/instructions in MusicXML miscellaneous fields, show imported drum lane names, and report directional TEF slide loss.
  - Editor parity survey: [Guitar Pro 8 feature comparison](docs/design/guitar-pro-8-parity-survey.md). First slice: pick direction on the tablature surface (it is already editable in Music Notation as Up bow / Down bow, Alt+U/Alt+D); import mapping and MusicXML/TEF export already exist. Follow with one tested feature family per slice.

- [ ] **42. Glyph classifier trained on our paired PDFs** — `feature/pdf-glyph-model` (candidate, user 2026-10-23)
  - Off-the-shelf optical music recognition (Audiveris, oemer, research transformers; commercial scanners) reads standard notation, not banjo tab, so it is at most a second opinion on the notation staves Guitar Pro prints above the tab.
  - Our own labelled data is the asset: ~300 TablEdit and 129 Guitar Pro files paired with their PDFs give tens of thousands of glyphs with known answers (digits, zeros split by staff lines, rests, flags, stems and beam patterns). Train a small classifier on those to replace Tesseract on scans (the remaining misreads are zeros read as 8/4, 3 read as 1, rests read as 7) and to flag notes where the classifier and the rules disagree, like the red uncertain frets.
  - Cost: a Python/ONNX runtime in the import path, strict train/score splits (never train on the tuning or held-out scoring files), and a labelling pipeline from the evaluator's note alignment. Start with a measured trial on scans, after the rule-based layout work (time signatures, notation staves, rhythm above the staff).

- [ ] **43. Fretlark parity** — one branch per slice (user 2026-11-28)
  - Bring over the Fretlark features we want, one PR each: alphaTab fixes (MIDI-info recursion, long horizontal effect bands, GP mix automation), count-in, hi-fi playback, backing track, hand-position guide, MIDI import, WAV and video export, command palette, drum pad, share links, setlists, album art, device-only songs, two-factor login, email verification, owner tools, self-hosting and backups.
  - The slices, their branches and "Done when" checks are in [`docs/design/fretlark-parity.md`](docs/design/fretlark-parity.md). Lessons and a native mobile app need a scope decision first.

## Already completed

- Native Ruby TEF2 and TablEdit TEF3 import with bounded validation and explicit unsupported-feature warnings.
- Imported TEF and MusicXML previews saved as version-2 library documents and reconstructed on reopen.
- Full private Brainjo corpus validation: 375 unique files parsed and loaded by alphaTab.
- TEF chords, sections, fingering, thumb markers, hammer-ons, pull-offs, bends, and standalone lyrics preservation.
- Configurable measures per line, lyric columns, and PDF layout fixes.
- TEF2 and TablEdit TEF3 export with explicit loss warnings.
- Public GitHub repository with passing Rails, frontend, lint, and security CI.

- [x] **20. Write a real capo on TEF import** — `fix/tef-capo-element`
  - `lib/tef2/full_musicxml_builder.rb` writes the capo only as a "Capo N" words direction, so imported capo scores play two semitones low until Score settings converts the text into a `<staff-details><capo>` (the editor reads the text as the capo since #77).
  - Write `<capo>` in the first measure's TAB `staff-details` and drop the words direction; if a TEF records a 5th-string capo other than capo + 5, write the `playtab-fifth-string-capo` identification field the editor already reads.
  - Relates to item 12 (capo export). Revalidate the private capo corpus: 5th-string display frets stay capo-relative.
  - Done (2026-09-26). Import writes `<capo>` in the TAB staff details instead of a "Capo N" words direction. Written pitches now follow the frets shown in the tablature (capo-relative, the 5th string's too), so the notation still matches the TAB once alphaTab applies the capo. Before this, Way Over Yonder failed the preview's staff check.
  - Private capo corpus (18 files): 15 load, and every note plays its expected pitch (open + capo + fret on strings 1–4, open + stored fret on the 5th). A stored 5th-string 0 below the capo plays as open + capo, like a 5th string spiked at the capo.
  - The other 3 fail the staff check on main too, with an unrelated timing bug (item 32).
  - The 5th-string capo byte's meaning is still unknown (see item 12), so no `playtab-fifth-string-capo` field is written.

- [x] **21. Transitions from an earlier note into a before-grace** — `feature/grace-incoming-transitions`
  - After-graces (#83–#84) cover a note sliding, hammering or pulling into a grace note. The remaining case is a transition from an earlier main note into the grace group *before* a later note; the ordinary Techniques commands and the before-grace dialog still exclude it.
  - Only needed if a real arrangement requires it; musically it matches an after-grace on the earlier note.
  - Real case: the Ballad of Jed Clampett tabs (raster PDFs, `/mnt/h/Banjo/Ballad of Jed Clampett.pdf` and `Tabs/Ballad of Jed Clampett 2.pdf`; working copies `tmp/ballad-jed-*.pdf`). Deferred until scanned-PDF import (item 10) can bring them in, or until the passage is entered by hand in the editor.
  - Done (2026-09-27). With the scan importing, the Ballad's measure 7 shows the case: a main 3 hammers on to a small grace 4, which pulls off to the next note. The grace dialog's before-group rows have a "From earlier note" choice (None, Hammer-on, Pull-off, Slide). It connects the grace to the nearest earlier ordinary note on its string in the same measure, checks the fret direction, and is refused when that note already starts a technique or when an earlier grace in the group is on the same string. Imported groups with such a span now read back as editable instead of read-only, and editing the group without it removes the start from the earlier note.

- [x] **22. Range selection follow-ups** — `feature/range-selection-followups`
  - Clicking an empty area inside the staff still selects a string position; only the zone above the staff selects the whole measure.
  - Ranges are per voice; support and describe all-voice ranges ("Measures 2–4, all voices").
  - Done (2026-09-26). A double-click on an empty spot inside the staff selects the whole measure; a single click still picks a string position for adding notes. This is also in Keyboard help and the Properties hint.
  - Whole-measure ranges already act on every voice (copy, cut, clear and paste work on whole measures). Where the measures hold more than one voice, the status now says so ("Measure 1 selected, all voices"). A partial range acts on one voice and names it ("M1 B1 – M1 B3 selected, voice 2").

- [x] **23. Feel changes within a score** — `feature/feel-changes`
  - Score settings sets one feel (straight, swung 2:1, dotted 3:1) for the whole score; allow a feel change at a chosen measure via `<sound><swing>`, which alphaTab already plays and marks.
  - Done (2026-09-26). Measure → **Feel…** sets straight, swung or dotted eighths from the selected measure on, and can remove the change again. A change to straight writes `<swing><straight/></swing>`. A feel the measure already inherits isn't written. Measure 1 stays with Score settings. alphaTab carries a feel forward to later measures, so one change lasts until the next.

- [ ] **24. Editor accessibility and device pass** — `chore/editor-a11y-device-pass`
  - Screen-reader pass over the edit title bar, ribbon menus, context menu, Properties panel and status bar; touch long-press on a real device; printing from edit mode.
  - Known timing-flaky browser tests under 2-worker load (editor-add-note 200% zoom, ED-02 selection, ED-23 phone sheet) should be made deterministic.
  - Done (2026-09-26):
    - `tests/browser/editor-a11y.spec.ts` runs axe over edit mode, a ribbon menu, the context menu, Score settings, and the phone layout with its Properties sheet.
    - Fixes: muted text colours raised to at least 4.5:1 (`--muted`, `--faint`, `--label` and literal greys); the score context menu now sits inside `<main>`; the song title stays an `<h1>` for screen readers on phones.
    - Printing: a print stylesheet prints only the score paper and lyrics from practice or edit mode, without app chrome, cursors or selection highlights (`editor-print.spec.ts`).
    - Flaky tests: the ED-02 failure was a real race. alphaTab rebuilds its bounds lookup only at `postRenderFinished`, so the selection highlight is now also redrawn then. 70 of 70 stress runs (4 workers) of the three named tests pass, and the full suite passes with 2 workers.
  - Still owed (manual, needs the user): a real screen reader (NVDA/VoiceOver) pass and touch long-press on a real phone.
  - 2026-10-20 (#370–#381): after the 2026-10-16 redesign removed the Properties panel, 84 of 195 browser tests failed; the suite is repaired (189 passed, 12 skipped) with shared helpers in `tests/browser/support/navigate.ts`. Fixed on the way: toolbox heading order (axe), a title-bar height feedback loop under CSS zoom, and staff clicks and drags that named no pitch or drum with Music Notation shown alone. JavaScript coverage is back at 100%.
  - ED-23.1 and ED-23.4 amended on page 27 (2026-10-20, user decision): the phone tools are a left drawer the toolbox column's width, and pointer targets are at least 24×24 px (WCAG 2.2 AA), superseding page 26's 50%-height bottom sheet and 32/44 px targets; the two responsive specs check the amended criteria and pass. Two items first reported here as bugs were stale specs (2026-10-20): the % repeat dialog's default inserts a new measure after (keeping this one's notes), and Play with a note selected auditions just that beat (ED-06); the specs now choose "Show this measure as a repeat" and "Play from here".

- [x] **25. Finish splitting App.tsx** — `refactor/app-commands-session`
  - App is still about 1,800 lines. Move the editor command table (`useEditorCommands`) and the save / leave / conflict session logic (`useScoreSession`) into their own modules, as R-03–R-05 did for dialogs, selection info and shortcuts.
  - Done (2026-09-26). The session logic lives in `editor/useScoreSession.ts` (with `api.ts` and `music/previewDocument.ts`), and the command table in `editor/editorCommands.tsx` (`buildEditorCommands` with a typed `EditorCommandContext`). App went from 1,934 to about 1,690 lines and dropped about 35 unused imports. No behaviour change.

- [x] **26. Support the banjo 5th-string partial capo** — `feature/fifth-string-capo`
  - Distinct from the main instrument capo (already tracked in item 12/20): TablEdit has a separate "Capo 5th" field specific to the 5-string banjo's short drone string. Unlike the main capo it does not transpose pitch — it only changes fret-number display (notes at the capo position show as 0, notes above show as negative unless capos are "aligned") and blocks entering frets below the capo position.
  - This is common in real clawhammer banjo arrangements, so worth its own ticket rather than folding into item 12 — it's a distinct field with its own display/validation logic, not just another value to write through on export.
  - See TablEdit's `special_instruments.htm` (Clawhammer banjo section) for the exact display rules to replicate.
  - Editor side already exists (#77): Score settings has a 5th-string capo that follows capo + 5 when the capo changes and can be set separately (or None). Playtab's model differs from TablEdit's: the MusicXML keeps the *open* 5th-string tuning, frets stay capo-relative, and a spike other than capo + 5 is stored as the `playtab-fifth-string-capo` identification field and applied as a playback-only offset (`app/frontend/music/editor/tuning.ts`). TEF import/export must convert between the two (TablEdit's 5th-string tuning is already the sounding pitch), or the 5th string is raised twice. Still missing on the editor side: TablEdit's display rules (negative frets below the capo unless aligned) and blocking fret entry below the capo.
  - Done (2026-09-26):
    - **TEF encoding.** The banjo5 byte's low nibble is the 5th-string capo as "neck fret − 5" (0 for none), which equals the main capo when the two are aligned, as in every capo file in the private corpus. TablEdit writes 5th-string frets from that string's own nut.
    - **Import.** 5th-string frets are shifted by that value, so they count from the 5th-string capo as Playtab expects. A non-aligned or missing 5th-string capo is written as `playtab-fifth-string-capo` (neck fret, or `none`).
    - **Export.** Reverses both, keeping the byte's flag bits when the raw imported value still agrees.
    - **Editor rules not needed.** Playtab frets count from the capo and can't be negative, so there's no "below the capo" note to show negative or block.

- [x] **27. Verify structured lyrics round-trip** — `chore/lyrics-structure-audit`
  - TablEdit's lyrics support up to 8 numbered verses, per-syllable inline chord names (e.g. `[C]Twin-kle`), a link to a specific instrument module, and independent Y-position/font settings (`lyrics.htm`) — much richer than a single free-text blob.
  - Check whether `indirect_text(bytes, 0x4C)` (`lyrics_text`) already captures this whole structure as one opaque string (round-trip likely fine even if unparsed) or whether verses/inline chords are separately encoded and currently being dropped. Only build structured parsing if the audit finds real data loss.
  - Done (2026-09-26):
    - **Two text slots.** 0x4C is TablEdit's free-text "Notes" page (MuseScore's importer calls it that). It's where the corpus's "LYRICS & CHORDS" text lives; it has always round-tripped as `playtab-lyrics`. The aligned lyrics (verses, syllables, `[C]` chords) are a separate length-prefixed text at 0x50, directly before the text table. It's empty in all 108 private TEF3 files, so there was no loss today.
    - **Kept, not parsed.** A file with aligned lyrics would have lost them, so import now keeps that text as `playtab-tef-aligned-lyrics` with a warning that it isn't shown under the notes, and TEF3 export writes it back.
    - **Still unconfirmed.** 0x50 as the lyrics slot is inferred from layout. A TablEdit sample with two verses and a chord would confirm it and allow showing lyrics under notes.

- [x] **28. Verify Title Information fields round-trip** — `chore/title-info-audit`
  - Beyond title/subtitle/comment (already tracked in item A), TablEdit's Title Information dialog has distinct fields for Composer, Date of composition, a Copyright field separate from Comments, password-protection status, and an optional hyperlink + description (`title_information.htm`).
  - Check whether these live in the same indirect-text block already parsed or are separate fields being silently dropped on import/export.
  - Editor side (#77): Score settings edits Subtitle (`<credit>` with `credit-type` subtitle), Composer and Arranger (`<identification><creator>`), which alphaTab prints in the score header. Map TablEdit's fields onto these on import (and back on export) rather than adding new storage; Date, Copyright (`<rights>`) and the hyperlink have no editor field yet.
  - Done (2026-09-26). The fields are header text slots:
    - **Slots.** 0x40 title, 0x44 subtitle (TablEdit's author/date line), 0x48 comments, 0x84 link, 0x8C copyright, as MuseScore's TablEdit importer also reads them. Password protection is already refused on import. The private corpus fills title (106 of 108 TEF3 files), subtitle (102) and comments (108); import used to drop all three.
    - **Import.** Title → `<work-title>` (the preview showed the file name before). Subtitle → the subtitle `<credit>` that Score settings edits and alphaTab prints. Copyright → `<rights>`. Link → `<source>`. Comments stay as `playtab-tef-comment`.
    - **Export.** Writes all five back. A score without TablEdit comments exports its Composer and Arranger as the comments.

- [x] **29. Defensive handling for unrecognized marker types** — `fix/marker-type-coverage`
  - TablEdit's marker/anchor-point taxonomy (`markers.htm`) includes independent fingering indicators (separate from per-note fingering), connection markers, line breaks, beam breaks, stem-length markers, and spacing markers, beyond the already-tracked text/chord/tempo/symbol markers.
  - Mostly print-layout cosmetics, not musical content, so low priority for playback — but audit `parse_contents`'s marker-type switch in `tabledit_v3_parser.rb` to confirm unrecognized marker types are explicitly logged/warned rather than silently skipped, so future gaps surface instead of hiding.
  - Done (2026-09-26). Known kinds after items 15, 19 and #97:
    - notes (< 0x33, with 0x40 grace and 0x80 flags), gap 0x33, chord 0x35, text 0x39;
    - fingering mark 0x3E, musical sign 0x36, accent 0x37, crescendo 0x38;
    - legato controller 0x3D, beam break 0xBD, special character 0xF5, reading guide 0xB7, tempo 0xFE.

    Any other record is now kept as written (a `TEF mark`, so TEF3 export returns it), and import warns with its kind and count. No private TEF3 file has one.

- [x] **30. Rename editor "event" terminology to "beat"** — `refactor/event-to-beat-naming`
  - Done: the selection model (`ScoreSelection.beat`), dialog targets, transitions, source identity (`sourceBeatId`, identity kind `beat`), grace types (`GraceBeatSpec`, `graceBeats`) and all editor identifiers now say beat; user-facing text reads beat (labels such as "M1 B1", "Selection beat", "Insert beat…"). Grace-group entries read "Grace note N" in the UI, since grace notes take no beat time. DOM and MIDI events keep their names.
  - The editor layer (`app/frontend/music/editor/durations.ts`, `grace.ts`, `clipboard.ts`, and others — ~226 occurrences across 14 files) calls a rhythmic position "event" (`eventIndex`, `eventTime`, error messages like "Select an ordinary event"), while the score model one layer down (`app/frontend/music/score.ts`) already calls the same concept `beats` (`bars[...].voices[...].beats[...]`).
  - "Event" is overloaded (DOM events, MIDI events, app-level events) and doesn't match any of the terminology used by MIDI, TablEdit, LilyPond, or MusicXML for this concept; "beat" is what Guitar Pro/alphaTab (which playtab renders through) calls it, and it's already the name playtab's own data model uses.
  - Rename `eventIndex`/`eventTime`/local `event` variables and identifiers to `beat`-based names to match `score.ts`, and reword user-facing error/status strings (e.g. "Select an ordinary event to edit its rhythm" → "Select an ordinary beat to edit its rhythm").
  - Check `app/frontend/App.tsx`/`ContextMenu.tsx` and any other `.tsx` files for the same terminology before considering this complete, not just the `editor/*.ts` files.

- [x] **31. Play gradual tempo changes** — `feature/gradual-tempo-playback`
  - TablEdit's tempo dialog has a Duration (item 15): the change happens gradually over that many quarter notes, as an accelerando or rallentando. Import keeps it as `data-playtab-tempo-duration` on the tempo direction, and TEF3 export writes it back. The preview player still jumps to the new tempo at once, because alphaTab reads no gradual change from MusicXML.
  - Play it: e.g. expand the change into stepped tempo automations across the duration in the alphaTab model after import (ramping from the previous tempo), and check the result against TablEdit's playback of the private samples `0376`/`0377`.
  - Show it: draw "accel." or "rit." with a dashed line over the duration, and let Score settings or the tempo command edit the duration.
  - Done (2026-09-26):
    - **Playback.** After import, each gradual change becomes tempo steps every sixteenth, ramping from the tempo before it (alphaTab ignores `isLinear` for tempo).
    - **Display.** The change shows "accel." or "rit." with the starting tempo where it begins, and the new tempo where it arrives. The steps in between are hidden. alphaTab can't draw a dashed continuation line.
    - **Editing.** Set tempo here… has "Reach it over (quarter notes; 0 = at once)", stored as `data-playtab-tempo-duration`, which TEF3 export writes back (item 15).
    - **alphaTab quirk.** It reads a direction's `<offset>` in its own ticks, not divisions. Playtab's TEF imports use 960 divisions, which match, so this doesn't affect them.

- [x] **32. Fix TEF imports the preview rejects as "independent staff music"** — `fix/tef-staff-timing`
  - 106 of 379 private TEF files (28%) fail to open in the preview with "This score contains independent staff music that this preview cannot combine safely." The commit before 2026-09-26 failed 112, so this is long-standing.
  - Cause seen in three capo files: in a bar with a gap (e.g. Jolie Louise's first bar starts with half a measure of silence), the notation staff places the notes earlier than the TAB staff. Rest insertion differs between the two staves in `FullMusicxmlBuilder.write_measure_notes`.
  - Fix the builder so both staves carry identical timing, and add a corpus check that every private TEF file opens in the preview.
  - Done (2026-09-26): all 379 private TEF files now open in the preview (was 273). Four causes:
    1. Staff 2 backed up one measure length, not what staff 1 wrote. A last note held past the barline, or per-note duration rounding, started the TAB off.
    2. A note held past the next note forced a backup inside the voice, which alphaTab misplaces. It's now written up to the next note, and its TablEdit length is kept as `TEF held N`; TEF3 export restores it exactly. That's 155 of 70,124 notes, which now stop ringing when the next note starts.
    3. Chord members could be sorted before their main note (`sort_by` isn't stable), attaching them to the previous beat.
    4. A chained hammer-on/pull-off (0 h 2 p 0) kept only one mark on the middle note. Also, in the TEF2 parser a time-signature change's position offset carried on past its measure, giving later notes negative positions.
  - `tests/unit/tef-corpus-preview.test.ts` runs the corpus check when `PLAYTAB_TEF_PREVIEW_DIR` is set.

- [x] **33. Add an appearance settings page for the score (typeface, size, colour mode)** — `feature/appearance-settings`
  - A page for the **score's** appearance: a score typeface (three sans and four serif faces), score text size 70%…150%, and colour mode (light / dark / match system), with a live preview on the real player and a reset to defaults. The interface keeps its current typography.
  - Design, the measured starting state, tickets AP-01..AP-06 and the risks are in `docs/design/appearance-settings.md`.
  - Measured starting state: the design fonts already ship (`styles.css` imports `@fontsource/ibm-plex-sans`, `-ibm-plex-mono`, `newsreader`; the built stylesheet had 10 `@font-face` rules and 10 woff2 URLs, now 22 and 22 with the score faces). The score's typography is alphaTab's own: `settings.display.resources` fonts default to Georgia (fingering/effect) and Arial (TAB, numbered notation), and nothing in `app/frontend` set them. There is no colour mode of any kind, and 222 hex colour literals sit in `app/frontend/styles/*.css`.
  - Decided (2026-10-07): settings persist on the account — a `preferences` JSON column plus a per-account `PATCH` endpoint, with a `localStorage` fallback before sign-in; score typography is in scope; the colour mode covers the whole app, so AP-02 is the full literal-to-token sweep.
  - Done (2026-10-07): **AP-01 score typeface.** `app/frontend/appearance.ts` maps the stored choice to `Bravura, Newsreader, Georgia, serif` or `Bravura, IBM Plex Sans, system-ui, sans-serif` and applies it to the seven `settings.display.resources` fonts; `Player.tsx` applies it before render and rebuilds the instance on change. `localStorage` key `playtab:appearance` until AP-06 moves it onto the account.
  - Done (2026-10-07): **AP-04 the appearance page.** `app/frontend/AppearancePanel.tsx` opens from the practice topbar with the typeface control, reset to defaults, and the real `Player` as a live preview (mounted only while the page is open). Styles in `app/frontend/styles/appearance.css`. Size and colour-mode controls join it in AP-05 and AP-03.
  - Done (2026-10-07): **AP-05 score text size.** A 70–150% slider (5% steps) on the page; `applyScoreScale` multiplies each `settings.display.resources` font from its own default (TAB 14 → 21 at 150%), clamped in code and on read. `engravingSettings.musicFontSize` and `display.scale` stay untouched — staves follow the score's zoom, not the text control. The stored value is now JSON `{"scoreTypeface","scoreScale"}`; the reader still accepts the bare typeface string AP-01 wrote.
  - Done (2026-10-07): **AP-01b more faces, Bravura out of the text stacks.** The user's report "our sans serif option appears to have serifs" came from Bravura's serif engraving letterforms, which AP-01 put first in both text stacks; notation glyphs come from `core.fontDirectory` and the SMuFL family, so Bravura is out. Faces grew from 2 to 7: IBM Plex Sans, Source Sans 3, Atkinson Hyperlegible | Newsreader, Source Serif 4, Gentium Plus, Edwin. The four new families are `@fontsource` 5.3.0 packages; Edwin (MuseScore's score text font, OFL) is self-hosted as three OTFs in `app/frontend/public/font/` served at `/notation/font/` by the existing copy plugin, with `styles/fonts-local.css` declaring the faces. Family names are quoted in the stacks because jsdom's cssstyle drops an inline `font-family` with unquoted multi-word names. Also fixed in the browser: the preview never mounted in Chromium — `showModal()` fires no `open` event, so the panel now sets its open state where it opens the dialog.
  - Done (2026-10-07): **AP-02 the colour-token sweep.** Every colour literal in the 13 stylesheets is now a custom property: 214 literal uses replaced by `var()`, 120 new tokens in `base.css` grouped `--surface-*`, `--ink-*`, `--rule-*`, `--accent-*`, `--shadow-*`, each holding its original value, reusing the tokens `base.css` already had (`white` → `--wb-surface`). The built stylesheet has 572 `var(--` references and 148 hex values, all of them token definitions. Light-mode rendering proven unchanged in the browser: computed colour/border/shadow properties for 31 selector groups on the library, the editor and the sign-in page are identical before and after. AP-03 flips this block.
  - Done (2026-10-07): **AP-03 colour mode.** Light, dark and match-system for the whole app. `applyColorMode` is the only writer of `document.documentElement.dataset.colorMode` and returns the resolved mode, which `Player.tsx` feeds to `applyScoreColours` — the interface and the score cannot disagree. The dark palette is 155 tokens derived from the light ones (hue kept, lightness remapped by role) inside `@media screen`, so print stays on paper; five tokens were split where one light value served both text and background (`--accent-ink`, `--ink-on-accent`, `--green-ink`, `--danger-surface`, `--pressed-surface`). The score's ink goes through alphaTab's `Color.raw` (an ARGB int) plus `updateRgba()` — `r`/`g`/`b`/`a` are getter-only views, so assigning them throws. `App.tsx` listens to `(prefers-color-scheme: dark)` and bumps `colorModeRevision` so a system-theme flip re-renders the score. Contrast: 0 of the 73 token background+colour rule pairs below 4.5:1 in dark, light unchanged; axe reports 0 colour-contrast violations on the library and in the editor in dark; `tests/browser/appearance-colour.spec.ts` (4 tests) covers apply-before-paint, the control repainting interface and score ink, editor axe in dark, and print staying light. `config/environments/development.rb` now authorizes the `web` and `vite` compose hosts so the browser suite can drive the app container-to-container.
  - Done (2026-10-07): **AP-06 the account store.** `users.preferences` (jsonb, `null: false, default: {}`) and `GET`/`PATCH /api/account`, which writes `current_user` and takes no id — a request cannot name another account. `User` validates the stored shape (known keys, a face and colour mode Playtab offers, a scale within 70%…150%), so a bad write is refused with 422 and nothing is stored. The workspace page carries the account's settings in `#playtab-root`'s `data-preferences`; `readAppearance` prefers them over `localStorage`, which is the copy used before sign-in, and Rails pins `data-color-mode` from the account so a dark page never paints light. `writeAppearance` writes `localStorage` at once and `PATCH`es once the movement settles (400 ms), so a slider drag is one request. Browser: the choice survives a reload, follows the account into a second browser context whose `localStorage` is empty, and the score renders with the stored face, size and ink. 5 Rails integration tests, 4 new frontend tests, 3 browser tests.

- [ ] **39. Finish notation editing (follow-ups from the overnight run)** — `docs/design/notation-editing.md`
  - Harmonics are built (decision 35). The private TEF corpus check (`PLAYTAB_TEF_PREVIEW_DIR`) was run after it: 378 of 378 files open in the preview.
  - **Note-entry change list** (not started):
    - [ ] Support note durations with up to four augmentation dots. Entry and editing currently support only undotted or single-dotted values; imported multi-dot MusicXML is preserved but cannot be edited.
    - [ ] Note-effect editing and its tablature/notation renderings are tracked together in item 36.
  - **Drum staff notation**: its own project. Steps 1 (the percussion map), 2 (the derived percussion staff, `music/percussionStaff.ts`) 3 (select and mark through it), 4 (enter and move hits from the staff) and 5 (noteheads, sticking marks) are done; the percussion staff now sits above the tab (decision 36). Plan in `docs/design/drum-notation.md` (percussion map, cloned percussion staff, select/mark/enter/move, palette).
  - [x] **Cue notes**: alphaTab patched to keep them, draw the head and accidental small, and play nothing; a `Cue note` toggle in the Notation menu and palette (decision 30). Looked at in a browser with the patch applied to the served bundle (small head confirmed). Stems and flags now follow the cue scale (checked in beamed pairs). The dev container now carries the patch (restart it to reapply `patches/`); a browser spec covers it.
  - [x] **Courtesy accidentals**: alphaTab patched to draw an accidental in parentheses; `Courtesy accidental` toggle in the Accidental menu and palette (decision 31). Looked at in a browser with the patch applied to the served bundle: "(♯)" reads correctly. The dev container now carries the patch; a browser spec covers it. Longer term the project expects to replace alphaTab, so keep notation logic out of the patch where it can live in `app/frontend`.
  - [x] **Note-input duration carry-forward**: done (decision 29). A typed duration stays in force; the empty beat is resized as the note is entered, in one undo step. Covered by a real-engine unit test and a browser spec.
  - [x] **Dynamics, hairpins and octave lines on grace notes**: settled (decision 24). They are placed in time, so on a selected grace note they apply to the ordinary note it leads to; they are no longer refused.
  - [x] **Keyboard shortcut registry**: `app/frontend/editor/keymap.ts` is the one table of bindings and every key handler dispatches from it (`bindingOf`); a unit test refuses a repeated chord (decision 27).
  - [x] Beams on grace notes: allowed (alphaTab reads the beam onto the grace beat; tested at the model level).
  - [x] Percussion clef on a pitched part: refused, the command disabled with a reason (decision 66, #363).
  - [x] Slurs and octave lines over a range that spans several voices: one per voice (decision 65, #362).
  - [x] SMuFL code points audited: eight wrong ones fixed, alto and tenor captioned (#361; table in `notation-editing.md`).
  - [x] Drum palette: ghost notes, buzz roll, accents, open/closed, tremolo strokes (#367). Not built: flam (the grace writer always slashes) and choke (no drawable MusicXML mark).
  - [x] Stem length: room for a lengthened stem and a dragged handle (decision 68, #396). Single-note tremolo and stem-end marks don't follow the stem yet.
  - [x] Palette customisation (decision 67, #385): a Customise toolbox dialog per surface (show, hide and reorder groups, Reset to default), and favourite tools added from a tool's right-click menu into a Favourites group at the top. Hidden groups stay searchable. Stored in the account preference `toolbox`; `PATCH /api/account` now merges keys instead of replacing them.

- [ ] **40. Own the alphaTab dependency** — deferred, low priority (user decision 2026-10-01)
  - Fork alphaTab 1.8.4, turn each patch hunk into a source commit with a test, and drop patch-package; then replace MIDI generation from our own model. First deliverable is a fork plan for review. Assessment on BookStack page 24 ("Deferred backlog: own the alphaTab dependency").

- [ ] **35. Localize the Playtab interface**
  - Support English (`en`), Simplified and Traditional Chinese (`zh-Hans`, `zh-Hant`), Hindi (`hi`), Spanish (`es`), Modern Standard Arabic (`ar`), Brazilian and European Portuguese (`pt-BR`, `pt-PT`), Russian (`ru`), German (`de`), Bengali (`bn`), Indonesian (`id`), Urdu (`ur`), Japanese (`ja`), Vietnamese (`vi`), Turkish (`tr`), Korean (`ko`), Persian (`fa`), Marathi (`mr`), Telugu (`te`), Tamil (`ta`), Punjabi in Gurmukhi and Shahmukhi (`pa-Guru`, `pa-Arab`), Thai (`th`), and Malay (`ms`).
  - Translate the complete user interface: library and account pages, menus, toolboxes, dialogs, help, hover text, status and toast messages, validation and error messages. Keep user-authored score titles, lyrics, annotations, and other score content unchanged.
  - Add locale detection and an explicit language selector; persist the choice on the account with a local fallback. Display language names in their own scripts and keep each locale's terminology consistent across editing and practice.
  - Support right-to-left layout and bidirectional text for Arabic, Persian, Urdu, and Shahmukhi Punjabi while keeping music notation and tablature in their normal left-to-right engraving direction.
  - Localize number, date, and plural formatting, and test representative narrow/wide labels, scripts, search fields, keyboard shortcuts, and account preference persistence in every locale.
  - Have native or expert reviewers check terminology and typography before calling a language complete; don't treat English fallback as a completed translation.

- [ ] **36. Complete special-effects editing and rendering across tablature and notation** — `feature/special-effects-editor`
  - Audit the full effect set in the TablEdit Special Effects dialog against PlayTab's editing controls, playback, and rendering. Existing hammer-on, pull-off, slide, bend, harmonic, staccato, arpeggio, and tremolo controls count only for the behavior they actually support; do not assume a similarly named standard notation mark implements the full TablEdit effect.
  - Use one shared effect state regardless of whether the user edits from tablature or music notation. The default is to provide a meaningful, conventional visual representation in **both** views, with the effect editable and its active state apparent from either view. A different glyph in each view is expected where notation conventions differ. If an effect truly cannot be meaningfully shown in one view, document the reason and a visible fallback before implementation rather than silently omitting it.
  - Add or complete direct editing and paired rendering for the screenshot's primary/secondary effects: hammer-on, pull-off, slide, Keith's tuner/Choke (resolve the label and file-format semantics), brush, natural and artificial harmonics, muted note, tapping, vibrato, single-note tremolo, simple bend, bend-and-release, roll, dead note, ringing note, slap, rasgueado, ghost note, tremolo-bar up/down, tremolo-bar dive/return, staccato, fade-in, and fade-out. Reuse current controls where their behavior is complete; add the missing controls and renderings.
  - Add independent editing for the Combination choices: None, hammer-on, pull-off, brush, roll, natural and artificial harmonic, ringing note, ghost note, dead note, and variation. Support clearing the combination alone as well as clearing all effects from the selected note. Preserve the distinct engraving/playback behavior of combinations instead of flattening them into one effect.
  - Keep effects with similar marks or sounds semantically distinct: pitched muted notes vs. unpitched dead notes; ghost vs. muted; roll vs. rasgueado vs. brush; tapping vs. hammer-on and hand-fingering **T**; single-note tremolo vs. two-note tremolo; tremolo-bar effects vs. fretted bends; ringing sustain vs. a tie. Give roll and rasgueado their own patterns and markings, including the tablature pattern mark (such as `R4`) and a deliberate notation treatment.
  - Model and apply effect parameters, not just effect names. Cover roll speed, vibrato frequency and amplitude, tremolo subdivision, choke/bend amount, staccato duration and dynamic behavior, ringing duration, brush/rasgueado direction or pattern, and fade timing/volume. Match TablEdit's fixed muted/ghost playback changes where appropriate or document a deliberate PlayTab behavior.
  - For each effect and combination, verify editing and removal from both views, consistent marks in both views, playback, undo/redo, MusicXML preservation where the format supports it, and TEF2/TEF3 import/export including numeric settings. Raw TEF metadata round-tripping alone does not count as completed editing or rendering.

- [ ] **37. Complete measure-level command coverage in the Measure menu**
  - The Measure dropdown already includes measure selection, insertion, duplication and deletion, time signature, feel, repeat, pickup/measure length, and second voice.
  - Use a consistent scope for the editor: the toolbox is for note- and beat-level actions, Measure is for measure-scoped actions, and Score is for score-wide settings and structure.
  - Move measure-scoped controls out of the notation toolbox and into Measure, including key signatures, barlines, measure repeats, and system breaks. Key signatures currently live in the Notation toolbox even though a key change applies from the selected measure onward.
  - Review clef, feel, pickup/measure length, voice, and other controls against their actual scope; put each in Measure if it changes a measure or a run of measures, and in Score if it sets a score-wide value. Keep the toolbox focused on note/beat editing such as rhythm, pitch spelling, articulation, and string techniques.
  - Keep score-wide settings, score metadata, and part management in Score. A global/default value belongs there even if a corresponding change can also be made at a particular measure.
  - Make each command's scope clear for the current measure and any selected measure range. Preserve the existing time-signature choices (this measure or from here until the next explicit signature); show the key-signature change's actual extent and avoid implying range behavior it does not support.
  - Remove duplicate or misplaced menu entries after regrouping, while preserving a clear route to each action from its relevant editing context.

## Project rules

- Work on the matching feature branch and merge through a pull request.
- Keep private tablature, PDFs, generated MusicXML, credentials, and local artifacts out of the repository.
- Add focused tests and update this roadmap when an item is complete.
