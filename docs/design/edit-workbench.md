# Edit Workbench: a new editing interface

Status: designed and built overnight on 2026-10-01 at the user's request, on the branch `edit-workbench`, for review. The design went through four steps:
- **A.** A fresh design.
- **B.** A comparison with Astra's design study (BookStack page 32).
- **C.** A synthesis of the two.
- **D.** An adversarial review of the synthesis.

---

## A. A fresh design: "the workbench"

Editing tablature is mostly a loop:
1. find a spot
2. type a fret
3. adjust the rhythm or technique
4. listen
5. repeat

Everything that is not part of that loop should cost no attention and no space.

### Principles

1. **The score is the work surface.** It gets the width and height. Edit mode drops the score's "paper" decoration: the big title, the "PLAYTAB / IMPORT PREVIEW" eyebrow and the footer hints.
2. **Show each fact once.** Today the selection is described by the ribbon (fret), the panel header, the panel summary line and the status bar. The workbench shows it in one place: the inspector header.
3. **Keyboard first, pointer friendly.** Digits, arrows, Delete, Space and context menus work as today. Anything a pointer needs to change is one click away and big enough to hit.
4. **Commands in one home; quick actions in context.** The menu bar holds every command and the right-click menu holds the common ones (ES-01..ES-04). The inspector edits values and never repeats commands.
5. **Quiet chrome, strong selection.** Neutral surfaces, one accent colour, and a selection that is unmistakable.

### Layout (desktop, 1100 px and wider)

```
┌ Title bar 48 ─────────────────────────────────────────────────────────────┐
│ ← Library  Cedar Creek ▾  · Saved      [Practice|Edit]     ↶ ↷  Export  Save │
├ Command bar 44 ──────────────────────────────────────────────────────────────┤
│ 𝅝 𝅗𝅥 ♩ ♪ ♬ … · ³ 𝄽 │ Note Techniques Measure Text Selection Score │ Zoom ?│
├─────────────────────────────────────────────────────┬───────────────────────┤
│ Banjo · Open G · 4/4 · 96 BPM            (context)  │ NOTE  m2 · b1          │
│                                                     │ String 3  G3           │
│   score (alphaTab), full width, no paper card       │ [ − ]  [  2  ]  [ + ]  │
│                                                     │ String ① ② ●③ ④ ⑤     │
│                                                     │ ○ keep fret ● pitch    │
│                                                     │ Duration  1/8 dotted   │
│                                                     │ Hammer-on → m2 b2  ×   │
│                                                     │ Pick  – T I M          │
│                                                     │ Fret  – 1 2 3 4 T      │
│                                                     │ Chord  C/G             │
├ Transport + status 44 ───────────────────────────────┴───────────────────────┤
│ ⏮ ▶ 0:12 / 1:40  ⟲ Loop  Click  100% ── │ m2 b1 s3 · 0–9 fret · right-click │
└─────────────────────────────────────────────────────────────────────────────┘
```

- **Title bar.** It holds:
  - the score title as a menu button with Save a copy… and Discard changes… (this replaces "More")
  - the save state
  - a Practice/Edit switch (this replaces "Edit score" and "Done editing")
  - undo/redo, Export and Save
- **Command bar.** The duration palette, then the six menus, then View and keyboard help. The "Fret" readout is gone: the inspector shows the fret and its typing state.
- **Context line.** One quiet line above the score: part, tuning, meter, tempo. It replaces the paper's tuning legend and title block in edit mode.
- **Inspector (300 px, collapsible to a 0-width edge handle).**
  - **Header:** "Note · Measure 2 · Beat 1" with pitch, string and offset in a second line.
  - **Fret:** a large stepper field showing the typed digits live.
  - **String:** one-tap buttons for the strings, plus a Keep fret / Keep pitch segmented switch. A tap moves the note at once, with no separate Move button.
  - **Duration:** in words.
  - **Connections:** chips.
  - **Hands:** segmented buttons (Pick: none T I M; Fret: none 1 2 3 4 T) replace the two dropdowns.
  - **Text here:** rows.
  - **Go to:** the selects, collapsed in a disclosure for keyboard and screen-reader users.
- **Bottom bar.** Transport (restart, play, time, loop, click, speed) on the left and the status line on the right: selection plus the key hints that apply now. The separate status strip and the title-bar transport are gone.

### Visual system

- **Type.** IBM Plex Sans for the interface, IBM Plex Mono for numbers you scan (frets, times, measure and beat), and Newsreader for the score title. The fonts are bundled locally through @fontsource, replacing the DM Sans and Libre Baskerville that were loaded from Google Fonts.
- **Colour tokens:**

  | Token | Value | Use |
  |---|---|---|
  | `--wb-canvas` | #EEF0ED | cool sage-grey canvas |
  | `--wb-surface` | #FFFFFF | panels |
  | `--wb-ink` | #1D2420 | main text |
  | `--wb-muted` | #5C6862 | secondary text |
  | `--wb-rule` | #D8DDD9 | rules and borders |
  | `--wb-accent` | #1F5F55 | spruce: primary actions, selection and focus |
  | `--wb-accent-soft` | #E2EEEB | accent backgrounds |
  | `--wb-amber` | #A86A14 | review and warnings |
  | `--wb-danger` | #A73B2A | errors and destructive actions |

- **Density.** A 4 px grid. Controls are 32 px on desktop (44 px on coarse pointers) with 6 px corners and no shadows except on menus and dialogs.

### Responsive behaviour

- **800 px and narrower:** the inspector becomes a bottom sheet (as today), the command bar wraps into two rows, and the bottom bar keeps play, time and loop.
- **801–1099 px:** the inspector collapses to its edge handle by default when the score would be narrower than 640 px.

---

## B. Comparison with Astra's study (page 32)

| Astra proposes | Verdict | Why |
|---|---|---|
| Compact header with a Practice/Edit segmented switch | **Take** | Clearer than "Edit score" / "Done editing" and keeps the mode visible. |
| Fixed bottom transport | **Take** | Playback stays reachable while the score scrolls, and it frees the title bar. Merged with the status line, so it costs no extra row. |
| Context strip "Editing Banjo · 4/4 · G major · Open G" | **Take** | It replaces the paper title block and tuning legend in edit mode. |
| Right Properties with String + Fret side by side | **Take**, adapted | String as one-tap buttons instead of a dropdown. |
| "On this beat: chord/text, lyrics" | Already built | This is our "Text here" (ES-03). |
| Technique buttons in Properties (Hammer, Pull-off, Slide) | **Reject** | It repeats the menus and the right-click menu, which ES-01..ES-03 just removed. |
| "Selected passage" box with a Select measures button | **Reject** | It repeats the Selection menu; the range summary already covers it. |
| Narrow navigation rail plus a separate Library view | **Defer** | Not part of editing. The title bar's "← Library" covers leaving. |
| Left arrangement panel with mute/solo/volume and Listen to presets | **Partly** | The existing parts column stays for band scores. Its restyle follows the tokens; presets are out of scope tonight. |
| Warm paper and forest green kept | **Changed** | The new direction is cooler and quieter (sage-grey and spruce), so the score's black ink and the selection stand out more. |
| 4/8 px grid, 6 px corners, AA contrast, 44 px touch targets | **Take** | Same values in the workbench. |

---

## C. Synthesis

The workbench layout from A, with Astra's mode switch, bottom transport and context strip, and Astra's spacing rules. Everything Astra placed in Properties that repeats a menu stays out.

---

## D. Adversarial review

Each concern is taken as a challenge, with the decision made.

1. **"Removing the ribbon's Fret readout hides typing feedback when the inspector is collapsed."**
   The bottom status line shows "Typing 1_ (another digit for 10–19)" while digits are buffered. Feedback is never lost, and there is still only one place at a time.
2. **"One-tap string buttons make accidental moves easy."**
   Every move is one undo step, and the target string's result (fret and pitch) shows as the button's tooltip. A tap on the current string does nothing. This is fewer clicks than today's dropdown + Move.
3. **"Segmented hand buttons take more room than selects."**
   They take 2 rows of 32 px against 2 labelled selects at about 60 px each. They are faster (1 click against 2) and show the current value at a glance.
4. **"Hiding the paper title in edit mode loses the score's identity."**
   The title is in the title bar. Practice keeps the paper presentation, and print is unaffected (print.css styles the score itself).
5. **"The bottom bar duplicates the title bar's play button."**
   The title-bar transport is removed, so play exists once. Space still plays.
6. **"The Practice/Edit switch duplicates Edit score / Done editing."**
   It replaces them.
7. **"White space: the inspector is 300 px of mostly empty panel when nothing is selected."**
   With nothing selected it shows the score summary. It can also be collapsed (remembered per browser), giving the score the full width.
8. **"The import warning banner wastes vertical space."**
   In edit mode it becomes a single amber line under the context line, still dismissible.
9. **"The Go to selects are clutter."**
   Decided while building: they become the location display. They show measure, beat, voice and string in one compact row, so the header no longer repeats "Measure · Beat" and names the pitch instead. Collapsing them would have hidden the location and the keyboard and screen-reader path.
10. **"Least effort for the common loop."**
    - Select a note: 1 click, or arrows.
    - Change the fret: digits.
    - Change the duration: 1 click in the palette.
    - Add a technique: right-click and choose it from Techniques (2 clicks), or the menu bar.
    - Move the note to another string: 1 click.
    - Listen: Space.

    No step needs a dialog except the ones that need input.
11. **"Fonts add weight."**
    The Latin subsets in the 400/500/600 weights are about 100 KB in total, cached, and served from our own origin. This replaces a request to Google Fonts.
12. **"Restyling everything risks regressions."**
    The workbench changes edit mode only. The new tokens apply app-wide through the existing variables (`--ink`, `--rule` and so on), so practice and library pick up the new palette without layout changes.

## Build plan (branch `edit-workbench`)

1. Tokens, bundled fonts and palette (app-wide variables).
2. Title bar: title menu (Save a copy, Discard), Practice/Edit switch; remove More, Edit score and Done editing in edit mode.
3. Bottom bar: transport moved from the title bar, merged with the status line (including typing feedback).
4. Command bar: drop the Fret readout.
5. Score area in edit mode: context line, no paper title or eyebrow or footer hints, compact import notice.
6. Inspector: header, fret stepper, string buttons with keep switch, segmented hands, Go to disclosure, collapse handle.
7. Responsive check (390, 768, 1024, 1440), browser tests updated, screenshots for review.

## As built (branch `edit-workbench`)

- **Tokens and type:** the `--wb-*` tokens and `--font-ui`/`--font-mono`/`--font-title` in `base.css`. Every hard-coded warm green across the styles shifted to the spruce hue, with lightness kept and saturation capped, so practice and library match. Fonts are bundled through @fontsource.
- **Title bar:**
  - the title as a menu (Save a copy…, Discard unsaved changes…)
  - the save state
  - a Practice/Edit switch, replacing Done editing
  - undo/redo, Export and Save
- **Command bar:** the Fret readout removed (the inspector field and the status line show it). A Properties panel toggle sits at the right, remembered per browser. On phones the bar wraps into two rows, View moves to the title bar, and copy/cut/paste and keyboard help are left to the Selection and Score menus.
- **Score:** the paper eyebrow and footer, playback tips, score title and credits, and the tuning legend are hidden in edit mode. The legend is hidden through the stylesheet flag, because alphaTab 1.8.4 keeps a legend it drew once if only its notation element is switched off. The score fills the space between the panels. The context line reads "Banjo · A4 D3 G3 B3 D4 · 4/4 · 96 BPM", and the import notice collapses to one amber line.
- **Bottom bar:** the transport, moved out of the title bar, and the status line. The selection part of the status line shows only on phones, where the inspector is a sheet.
- **Inspector:**
  - a header with the kind and pitch, and the Go to row as the location
  - a fret stepper with Apply
  - one-tap string buttons with Keep fret / Keep pitch
  - duration in words, connections, hands as segmented buttons, Text here
- **Tests:**
  - `tests/browser/support/edit.ts` (`enterEditMode` waits for the score to settle after its title block goes)
  - `tests/browser/editor-workbench.spec.ts` (mode switch, context line, title menu, bottom bar, string and hand buttons, panel toggle, fit at 1100 and 390 px)
  - unit and browser updates for the new controls
