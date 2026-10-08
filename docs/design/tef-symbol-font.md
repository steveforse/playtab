# The TablEdit font, and its equivalent

Status: **research complete** (2026-10-08). For tab numbers and text **no font is needed** (D5) — the digits are ASCII and the text is already decoded to Unicode. For symbols the answer is SMuFL, which Playtab already ships. Work left: the mapping layer, the recognizer width fallback and the Mac Roman encoding check, ticketed SF-01..SF-05 under roadmap item 19.

Question from the user: "see if we can't find an equivalent to the TablEdit font."

---

## A. What the TablEdit font is (measured)

Source: `https://tabledit.com/download/ttf_font.zip` → `tef265.ttf` (34,660 bytes), and the catalogue `https://tabledit.com/download/symbols.zip` → "Symbols Library for tef265 font, Part A (all visible characters) 2019-07-16" (Alan Melvin), a `.pdf` plus the `.tef` it was printed from.

| Fact | Evidence |
| --- | --- |
| Name `Tef265`, style `Medium`, version 1.00; tables `OS/2 cmap cvt fpgm glyf head hhea hmtx kern loca maxp name post prep` | fontTools `name` table |
| 225 glyphs (`.notdef` + 224), 1000 units/em, ascender 1404, descender -1028 | `maxp`, `head`, `hhea` |
| Glyph names are `c33 … c255` — no semantic names | `getGlyphOrder` |
| Two cmap subtables: (1,0) format 0 at codes `0x20–0xFF`, and (3,0) format 4 at codes `0xF020–0xF0FF` (the private-use area). No Unicode (3,1) subtable, so `getBestCmap()` is empty | `cmap` |
| The encoding is **Mac OS Roman**: 188 of the 224 codes decode as Mac Roman characters — letters, digits, punctuation, accented letters, ligatures (`ƒ œ Œ ﬁ ﬂ`), and `π ∫ ª º Ω æ ø ¿ ¡ ¬ √ µ ¶ · ¹ ¼ ½ ¾` | `bytes([code]).decode('mac_roman')` against the catalogue |
| 36 codes carry **no outline**: TablEdit's spacers. Measured advances (units/em): 0 (242, 244), 150 (32, 33, 250), 183 (245), 300 (66, 76, 136, 223–234, 236–239, 249, 251–255), 502 (235, 248), 731 (243), 801 (247), 1097 (246) | `hmtx`, `glyf` |
| Time-signature digits sit at codes 33–37. Measured glyph boxes: 34 = 125×125 (1 contour), 35 = 226 wide, 36 = 200 wide, 37 = 178 wide | `glyf` |
| The ornaments (trill, mordents, turn, cadence, the custos TablEdit calls a "Direct") occupy the codes Mac Roman leaves free; TablEdit's Text Manager accepts `\x` + hex code for them | catalogue pages 1–4, 5 |

So the font is **Mac Roman text plus TablEdit's own ornament drawings in the spare codes** — a pre-SMuFL engraving font, addressed by byte.

## B. Where Playtab touches it (measured)

| Site | Use |
| --- | --- |
| `lib/tef2/pdf_recognizer.rb:34` `TIME_SIGNATURE_CODES = (33..37)`, `:80` | single-character strings in those codes, matched with `state.current_font` |
| `lib/tef2/pdf_recognizer.rb:118-135` `numerator_value` | pulls the **embedded** font program out of the PDF (`font_descriptor` → `@font_program_stream` → `Zlib::Inflate` → `TTFunk::File`), looks up `cmap[symbol[:code]]`, and classifies by glyph width: `<280 → 4`, `<370 → 3`, else `2`. No embedded program → returns nil → the time signature stays unresolved |
| `lib/tef2/pdf_vector_recognizer.rb:534` | TablEdit's vector export draws the tab numbers with one repeated outline font |
| Roadmap item 19 | special character `0xF5` is drawn as text; the other musical-sign codes (trill, mordent, …) are unimplemented |

## C. The blocker: a browser cannot load this font

Chromium rejects it outright. `new FontFace('tefprobe', url).load()` fails with `SyntaxError: Invalid font data in ArrayBuffer` for:

1. the original `tef265.ttf`;
2. a copy with the malformed `post` table deleted (fontTools warns "2 extra bytes in `post.stringData` array");
3. a fontTools round-trip TTF;
4. a WOFF2 conversion (magic `wOF2`, 13,944 bytes).

`fetch()` of the same URL returns 200 with the correct byte count, so the network and CSP are not the cause — the font data is. Adding a Unicode (3,1) cmap subtable does not help.

Consequence: **tef265 cannot render in Playtab at all**, independent of licensing.

## D. Licensing

The download ships no licence text. The site is © 1997–2026 tabledit.com and TablEdit is shareware; nothing grants redistribution inside an application. Repo rule: self-host only permissively licensed fonts — the precedents are Edwin (OFL, `public/font/`) and Bravura (OFL, `public/font/`).

## E. The equivalent (measured)

**SMuFL — and Playtab already ships it.** `app/frontend/public/font/Bravura.otf` (with `.woff`, `.woff2`, `.svg`, `.eot` and `Bravura-OFL.txt`) is served to the score by `app/frontend/Player.tsx:946` (`core: { fontDirectory: \`${base}font/\` }`). Bravura maps 3,542 glyphs. Every symbol TablEdit's Insert menu offers has a SMuFL glyph, and each one is present in the bundled font:

| Need | SMuFL glyph | Code point | In bundled Bravura |
| --- | --- | --- | --- |
| Trill | `ornamentTrill` | U+E566 | present |
| Short trill | `ornamentShortTrill` | U+E56C | present |
| Mordent | `ornamentMordent` | U+E56D | present |
| Tremblement | `ornamentTremblement` | U+E56E | present |
| Haydn ornament | `ornamentHaydn` | U+E56F | present |
| Turn / inverted / slashed / up | `ornamentTurn`, `…TurnInverted`, `…TurnSlash`, `…TurnUp` | U+E567–E56A | present |
| Cadence, trill-with-mordent, 26 more Baroque forms | `ornamentPrecompCadence`, `…TrillWithMordent`, range U+E5B0–E5C8 | — | present |
| Fermata, below, short, double | `fermata`, `fermataBelow`, `fermataShort`, `fermataDouble` | U+E4C0, E4C1, E4C2, E4C4 | present |
| Crescendo / diminuendo | `crescendo`, `diminuendo` | U+E460, U+E461 | present |
| Custos ("Direct") | `vCustos`, `gCustos` | U+E0A7, U+E0A8 | present |
| Pluck, tap, left/right-hand tap | `pluck`, `tap`, `leftHandTapping`, `rightHandTapping` | U+E0A0–E0A3 | present |
| Time-signature digits | `timeSig0` … `timeSig9` | U+E080–E089 | present |
| Glissando, arrows | `wiggleGlissando`, `arrowDown` | U+E640, U+E975 | present |

Rendered in the app (2026-10-08): `new FontFace('probe', "url('/notation/font/Bravura.woff2')").load()` resolves, `document.fonts.check('44px probe')` is true, and U+E566, U+E56D, U+E567, U+E4C0, U+E460, U+E0A7, U+E0A0, U+E084 and U+E086 draw as glyphs. The equivalent font is live in the app today; only the byte→glyph mapping is missing.

What SMuFL does **not** provide:

- **Byte-keyed addressing.** SMuFL is Unicode-keyed with semantic glyph names; TEF is byte-keyed (0x20–0xFF, exposed to browsers as U+F020–U+F0FF). An equivalent needs a code→glyph mapping, not a font swap.
- **Spacer advances.** TablEdit's eight spacer widths are advances, not glyphs; they need a code→advance table (the measured widths in §A), which no font supplies.
- **TablEdit's exact drawings.** SMuFL's ornaments are the standard engraving forms — the same symbols, not pixel-identical outlines. Nothing licensed reproduces TablEdit's own shapes.

## F. Decisions

- **D1 — do not ship `tef265.ttf`.** It is unlicensed for redistribution and Chromium refuses to load it (§C, §D).
- **D2 — the equivalent is the Bravura already in the repo.** No new font to acquire; OFL, self-hosted, already wired into the score renderer.
- **D3 — the missing piece is data, not a font.** A shared table `TEF_SYMBOL_GLYPHS` (byte → SMuFL code point) and `TEF_SPACER_ADVANCES` (byte → units/em, from §A).
- **D4 — recognition keeps the embedded-font path.** Add the measured tef265 widths as the fallback in `numerator_value` when a PDF omits the font program, so the width classification (280/370 thresholds) survives without the embedded program.
- **D5 — numbers and strings need no font at all** (user, 2026-10-08). The tab numbers are the ASCII digits at codes 0x30–0x39, and text items are already decoded to Unicode by `decode_text` (`full_parser.rb:565-573`, `tabledit_v3_parser.rb:545-550`: UTF-8 if valid, else Windows-1252, else Latin-1). Both render in the score text fonts chosen under roadmap item 33. The symbol fonts stay where they are, so SF-02 is deferred.
- **D6 — the Mac Roman fact is a text-encoding question, not a font question.** The font's cmap is Mac Roman because it is Mac-era; TEF *file* text is decoded as Windows-1252 today. A Mac-era file with accented letters decodes wrong: byte 0x80 is "Ä" in Mac Roman and "€" in Windows-1252, 0x8E is "é" vs "Ž", 0x83 is "É" vs "ƒ". The signature to look for in decoded titles, lyrics and text items is `€ ƒ ˆ ‰ Š Œ Ž`. **Checked (2026-10-08) on 378 banjo files: none of those characters appears in any decoded text**, so `decode_text` stays as it is.

## G. Ticket (under roadmap item 19)

- **SF-01** — the mapping module: byte → SMuFL code point, byte → spacer advance, byte → Mac Roman text. One table, consumed by the Ruby importer and the front end.
- **SF-02** — *(deferred by D5)* draw the unimplemented musical-sign codes (trill, mordent, …) as Bravura glyphs on the beat, the way fermatas and accents are drawn today.
- **SF-03** — *(done 2026-10-08, §I)* the width-based numerator is gone. Measured on 120 corpus pairs, numerators 2, 3 and 4 all fall in the 362–376 width band, so the 280/370 thresholds cannot separate them (117/120 match, and the matches rode on the `numerator code == denominator code → 4` rule and the 6/8 special case). The denominator rule (code 36 → 8, else 4) stayed; the numerator now comes from the durations the page prints.
- **SF-04** — tests: mapping table completeness and one drawn ornament. The recognizer case is covered by the derivation tests in `test/lib/tef2_pdf_recognizer_test.rb` (2/4, 3/4, 4/4, 6/8, pickup-only pages, glyph-identified 4/4); the width-threshold tests went with the code they pinned.
- **SF-05** — *(done 2026-10-08)* corpus scan for the D6 signature: no Mac Roman-encoded text found, no parser change.

Blocked on samples for the sign-code meanings (unchanged): the mapping can be written for the codes the catalogue documents, and the rest stays a warning.

## H. Banjo corpus (2026-10-08)

The user's banjo collection (`brainjo_tabs.zip`): 378 `.tef`, 637 `.pdf` (1,579 pages), 2 mp3.

| Measurement | Result |
| --- | --- |
| TEF import | 378 of 378 parse (TEF3, with the TEF2 fallback); 96,365 notes, 6,365 chords, 475 texts; every file 5-string |
| Palette marks | Zero musical signs, zero special characters, zero unknown record kinds; 3 beam breaks (byte1 0xBD) in total. Item 19's sign codes stay unrepresented in this corpus |
| Text encoding | No `€ ƒ ˆ ‰ Š Œ Ž` signature in any decoded text (D6) |
| PDF fonts | `Tef265` is the tab font in 636 of 637 PDFs; the subset font programs are embedded, so `numerator_value` has its font program |
| PDF conversion | 25 of 25 sampled PDFs convert to MusicXML; the warnings are the known inference ones (timing inferred, no printed tempo, no lyric page) |
| Time signatures | 58 of 60 matched pairs agree with the `.tef` ground truth; 2 read a true 2/4 as 3/4 |

The 360 matched `.tef` + `.pdf` pairs are a verification harness: the TEF file gives the true time signature, tuning and note count for the same sheet the PDF recognizer reads.

### Numerator glyph widths against the truth (120 pairs)

| True numerator | code 33 | code 34 | code 35 |
| --- | --- | --- | --- |
| 2 | n=182, 200–1500, median 376 | n=125, 370–376, median 370 | n=22, 256–370, median 320 |
| 3 | n=7, 200–376, median 200 | n=3, 362–376, median 362 | n=1, 362 |
| 4 | n=4, 376 | — | — |

Recognizer against the TEF truth: **117 match, 3 mismatch**. The width bands overlap: numerators 2, 3 and 4 all land in 362–376, so the 280/370 thresholds cannot separate them — the matches come mostly from the `numerator code == denominator code → 4` rule and the 6/8 special case, not from width. Each PDF embeds its own subset, so the same code carries a different digit per document and width is the only signal the current code uses.

Conclusion for SF-03: stop inferring the numerator from glyph width. The denominator is reliable (code 36 → 8, else 4). The numerator should come from the measure content the recognizer already measures (the sum of note durations on the first barline-bounded group), with the glyph pair used only to place the signature.

## I. SF-03 resolved: the numerator from measured durations (2026-10-08)

`numerator_value` and its embedded-TTF width thresholds are deleted, along with `infer_time_signature_from_spacing` as the primary rule and the `ttfunk`/`zlib` requires. `derive_time_signature_from_durations` replaces them.

The measurement is per bar and uses only signals that do not depend on an assumed numerator (bar width, event x-positions, printed rest x-positions):

- onsets = in-bar event positions + printed rest positions; cell = the smallest consecutive gap (> 1.5 pt);
- the bar is **full** when its onsets plus one cell reach the closing barline (fill ratio 0.95–1.06) — a bar carrying unprinted silence is not evidence;
- TablEdit's notation scale is fixed, so a cell under 15 pt is a 16th (64 ticks) and a wider cell is an 8th (128 ticks);
- `numerator = round(cells × cell_ticks × denominator / MEASURE_TICKS)`, accepted for 2–9, taken as the mode over all full bars (ties → the larger).

Fallbacks, in order: a full bar whose printed durations (beam counts, dots, triplets) sum exactly to `MEASURE_TICKS × N / D`; then the median printed gap (≥ 15 pt → 3, else 2) only for pages with no full bar at all, i.e. pickup-only pages. Glyph evidence is kept where it is real: the 6/8 pair (codes 37 + 36) is never overridden, the denominator rule is unchanged, and a numerator glyph identical to the denominator glyph is the 4/4 last resort.

Why the widths were hopeless, measured on 200 corpus files: the numerator glyph is ink box 0–376 for 2/4 (88 files), 3/4 (2) and 4/4 (2) alike. Note heads, stems and flags are not reliably exposed either (two of the failing files print 8 and 7 events with zero detected beams, flags and curve boxes), which is why the grid, not the note values, carries the measurement.

Harness on all 360 matched `.tef` + `.pdf` pairs: **360 agree, 0 disagree, 0 failed** (was 355/360; the 5 misses were true 2/4 read as 3/4 in four files and as 4/4 in one). `position_step`, `position_layout` and `measure_ticks` are never consulted, so the derivation cannot feed on its own assumption.
