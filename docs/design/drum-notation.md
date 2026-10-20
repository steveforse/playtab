# Drum staff notation: plan

Status: **steps 1–5 done; the rest is proposal.** Agreed (2026-10-11) as its own project, to begin after the other notation follow-ups in `TODO.md` item 34. Decision 25 of `notation-editing.md` left drum parts as tab-only. This is the plan for changing that, for review before any code.

## The problem

A drum part is stored as tab-style notes: each lane is a "string" and each hit a "fret", with the General MIDI key in `app/frontend/music/drums.ts` naming the drum. alphaTab draws percussion notation only for a note that is *not* stringed and has a percussion articulation (`Note.isPercussion` requires `!isStringed && percussionArticulation >= 0`). A drum lane therefore cannot also be drawn on a percussion staff from the same note.

## Approach

Give the render model a second, cloned staff for a drum track:

1. **Percussion map** (`music/percussionMap.ts`, new): General MIDI key → staff line, notehead (normal, x, diamond, triangle) and stem direction, following the usual drum-set layout (kick on the bottom space, snare on the third space, hi-hat as an x above the staff, ride and crash cymbals as x on the top lines, toms between). The map is data, so the score can override it later.
2. **Render clone**: after `readMusicXml` builds the tab staff, add a percussion staff whose notes are copies with `percussionArticulation` set from the lane's key and `isStringed` false. The tab staff stays the source of truth for editing; the clone is read-only and rebuilt on every edit.
3. **Selection**: a click on the percussion staff resolves to the same beat and lane as the matching tab note (the clone keeps a back-reference to the lane), so everything already built (marks, dynamics, spanners, durations) works from either staff.
4. **Editing from the drum staff**: clicking a staff line or space adds or removes the hit for the drum mapped to that line; note input (letters) is not used here, the pitch drag is replaced by "move to another drum".
5. **Export**: MusicXML already carries `<unpitched>` for drums; check the export keeps the lane to key mapping so the staff reads back the same.

## Steps (each its own branch)

| # | Branch | Result |
|---|---|---|
| 1 | `drums/percussion-map` | **Done.** `music/percussionMap.ts` places every General MIDI key (35–81) on a five-line staff with a notehead and stem direction, plus `keyAt` for the reverse lookup. The positions are alphaTab's own (its Guitar Pro derived articulation table: line = 8 − staffLine), so a click on the staff will mean what is drawn; the less usual drums (congas, guiros) sit far out on ledger lines because alphaTab draws them there |
| 2 | `drums/render-staff` | **Done.** `music/percussionStaff.ts` derives a second, percussion staff for every drum part when a score is read (the lanes' hits as percussion notes, serialized through alphaTab's JSON converter, five lines, percussion clef), placed before the tab so the notation sits above it (the usual convention; alphaTab draws a track's staves in array order), silent in playback, shown only while Notation is on. Verified in the browser |
| 3 | `drums/select-and-mark` | **Done.** A click on a hit on the percussion staff selects the tab note it was derived from (`tabNoteOf`), a click elsewhere on it selects the beat, and the selection is outlined on both staves (`percussionTwins`). The percussion staff is skipped when navigating by keyboard. Marks set on the hit are drawn on the percussion staff because it is rebuilt from the tab. Verified in the browser |
| 4 | `drums/enter-and-move` | **Done.** A click on an empty spot of the percussion staff names the drum written at that line (among the part's lanes) and the inspector offers `Add <drum>`, as a click on a pitched staff offers a note; Delete removes a selected hit; dragging a hit up or down to another drum's line moves it to that drum's lane on the same beat, as one undo step. Verified in the browser. Drums that share a line (open and closed hi-hat, snare and side stick) are all offered: the inspector shows an `Add <drum>` button for each, the plain-headed drum first (`keysAt`) |
| 5 | `drums/palette` | **Done.** The notehead commands (x, diamond, triangle, …) already reach the percussion staff, because the derived staff copies each hit's style: choosing X on a hit turns its whole-note head into the X whole-note head (browser-verified). Sticking marks are done: `Sticking: right hand (R)` and `left hand (L)` write the beat's anchored words, so R or L draws over the hit; the same hand again takes it off and the other hand replaces it (`music/editor/sticking.ts`, browser-verified). The `Drum` palette group (drum parts only, gated as Sticking is) adds: a ghost note (`<notehead parentheses="yes">`, which alphaTab reads as a ghost; `music/editor/noteStyle.ts`), a buzz roll (`<tremolo type="unmeasured">0</tremolo>`, which alphaTab draws as a buzz roll; the `buzz-roll` mark, kept out of the general Tremolo group), and the existing accent, marcato, open (o) and stopped (+) hi-hat marks and tremolo strokes, reused rather than duplicated. Not done: a flam (the grace writer always writes a slashed grace, so an unslashed flam needs a writer change) and choke (no MusicXML mark that alphaTab draws; needs a patch or an agreed convention) |

## Risks

- The clone must not leak into playback, tab export or counting (track and staff counts are used in several places).
- alphaTab draws percussion stems and beams its own way; the two staves may disagree on beaming for mixed rhythms.
- A drum part with more than the General MIDI range (custom lanes) needs a user-editable map, which is not in step 1.

## Open questions

- Show the drum staff by default, or only when the player turns it on (as with standard notation)? Recommendation: on by default for drum parts.
- Keep the tab under the drum staff? Recommendation: yes, it is what the editor edits.
- Put the percussion staff above the tab (the usual convention)? Done. It was first judged a broad, risky refactor because 45 places in `app/frontend` read the tab as `track.staves[0]`; trying it showed it was mechanical: a `tabStaffOf(track)` helper (the first staff that is not the derived percussion staff) now replaces every one of them, and the percussion staff is put first, so the tab keeps its bars and the editor still edits it. Selection numbering needed no change. Only eight tests that read `staves[0]` and expected the tab had to be updated, and the drum, parts, audition, range and notation browser specs pass.

## TEF drum patterns: survey (2026-10-19)

TablEdit's drum-pattern records were surveyed before any parser work, over the Banjo Hangout corpus (4,103 `.tef` files, 806 TEF3 and 3,297 TEF2 that parse as headers):

- **TEF2:** the header's percussion count (byte 234) is non-zero in 4 files. `full_parser.rb` skips the pattern records (76 or 108 bytes each, plus one byte per measure) and always returns `percussions: []`. Of the 4, 3 parse and have no drum track; 1 (`phb/Salty Dog Blues`) has a header that does not parse (measures read as 26,708). Drum parts in TEF2 come from track records with the percussion marker and ordinary content notes, not from patterns.
- **TEF3:** no pattern or percussion section was found. The TEF3 parser reads header pointers 0x3C, 0x40-0x50, 0x54, 0x58, 0x5C, 0x60, 0x80, 0x84 and 0x8C. Slot 0x64 is non-zero in all 806 files, but it points to a 480-byte table of ASCII `0`/`1` digits and symbols, present in drum and non-drum files alike, so it is not a pattern section. No other unread slot is set in more than 3 files (the others are data fields such as 0x0C, 0x1C and 0x20). The TablEdit exporter writes no percussion pointer either.
- **Drum kits in TEF3** are already read: 23 of 806 files have a drum-kit instrument with 6,242 hits, stored as ordinary content records on that instrument's strings (`parse_contents`, `other_parts`). Unknown record kinds (bytes 0xBE and 0x7E, 73 and 10 records in 13 files) are kept as score marks and none occur in drum files.
- No TEF2/TEF3 pairs with drum hits were checked, because no TEF3 pattern data exists to compare against. The private Brainjo set (380 files in `tmp/tef-corpus/`: 109 TEF3, 271 TEF2) was surveyed the same way and has no drum-kit notes, no TEF2 header pattern count and no unknown TEF3 record kinds.

Conclusion: there is no verified TEF3 drum-pattern layout to decode, so no pattern parser was added. TEF3 drum hits already reach drum parts through the content records.
