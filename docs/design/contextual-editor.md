# Contextual editor proposal

Status: implemented in the editor on 14 October 2026. The interactive mockup remains a design reference; its illustrated score and sample controls are separate from the live application.

[Open the mockup](mockups/editor-workspace/index.html). It can be opened directly in a browser; fonts and scripts are local. The mockup uses the existing sage / spruce palette and bundled Bravura music font.

Screenshots: [Notation](mockups/editor-workspace/notation.png), [Tablature with Parts & mixer](mockups/editor-workspace/tablature-and-parts.png), [Phone layout](mockups/editor-workspace/mobile.png).

## Layout

- **Left: tools for the editing surface.** Labelled, collapsible palettes replace the notation menu and the notation palette currently embedded in Properties. Note entry and rhythm move here too. Search only searches tools for the current surface.
- **Above the score: persistent part tabs.** One click chooses the part to edit. The selected tab has an underline and pressed state. Tabs scroll when there are many parts; Manage always opens the complete list. Part order matches score order.
- **Below the score: Parts & mixer.** A collapsed dock stays visible above the transport. Expand it for visibility, mute, solo, volume, and settings. Settings hold name, sound, tuning, capo, ordering, and removal; Add part lives here. This brings the existing parts panel's responsibilities together without taking another full-height column.
- **Right: selection properties.** Show the selected note or passage's values and existing markings. The command palettes live on the left. Collapse Properties to give the score more room.
- **Top: document and structural commands.** File, Edit, Measure, Selection, Score, undo/redo, and panel toggles. Keep text labels for discoverability. Bottom transport stays in its familiar location.

## Editing context

Notation / Tablature selects the active editing surface for the current part. This is independent of Practice / Edit and of which other parts are visible. Default to the surface the user was already editing; remember the choice per part. Switching surface preserves part, musical position, selection, and undo history. Settle any pending fret entry through the existing guard before switching.

“Show both” displays the other representation of the same music as a companion staff. Selecting a note on that staff makes its representation active, updates the switch, and replaces the toolbox. The active surface is always labelled. Never combine both complete toolboxes. Disabling Show both keeps the active surface visible.

| Toolbox | Contents |
| --- | --- |
| Both | Durations, dots, rests, tuplets, ties, grace notes, relevant expression, repeats, barlines, chords, lyrics, and text |
| Notation | Accidentals and spelling, clefs and key signatures, articulation symbols, dynamics and lines, beams, stems, noteheads, ornaments, tremolo, and relevant instrument markings |
| Tablature | Fret entry, hammer-ons, pull-offs, slides, bends, picking and fretting hand annotations; expression in a compact labelled group |

Filter by both surface and instrument capabilities. Piano shows pedal tools; bowed strings show bowing; percussion shows drum-specific tools. Parts without a tab staff have a disabled Tablature choice with an explanation. Do not infer tab capability solely from a General MIDI sound in production; use the actual track/staff model.

Shared musical properties remain available in either representation. For example, hiding the sheet-music dynamics palette in tab mode must not remove access to playback dynamics. Preserve unsupported imported markings and expose existing markings in the inspector with a reason when they cannot be edited.

## Parts behavior

Editing, visibility, and playback are separate. Selecting a part makes it the editable part; showing another part adds a subdued reference staff. The edited part is always visible. Mute/solo only affects playback, and the part tabs show M/S indicators even with the drawer closed. Clicking an active tab never hides its part. “Hear whole band” clears mute and solo.

The drawer defaults closed for writing and can remain open while arranging or balancing playback. Keep its height bounded and its list scrollable for large ensembles. The mockup uses four sample parts and lets you add, rename, remove, reorder, and adjust them locally. Removal in the real app keeps the existing confirmation and undo behavior.

## Smaller screens and keyboard use

At intermediate widths, Properties starts collapsed and opens as an overlay. On phones, both side panels start collapsed; Tools and Properties open drawers while the part strip remains reachable. Close one overlay when opening the other in production. Score and mixer content can scroll within their own regions without forcing the document wider.

Carry the existing toolbar's arrow-key navigation into each palette, preserve shortcuts, announce the active part/surface, and return focus to the score after commands. Tooltips and accessible names accompany musical symbols. Group disclosures and tool search provide a route that does not depend on recognizing glyphs. Keep the score selection stable while changing modes.

## What this preview demonstrates

Mode and part switching, filtered palettes and search, a companion staff, note selection, the collapsible mixer, mute/solo/volume state, local part management, panel toggles, and compact layouts work. Editing commands and transport display a preview notice. The score is a hand-drawn SVG illustration, not the application's renderer: added instrument types and reference parts demonstrate placement and filtering rather than full engraving. No music or audio is changed or saved.

Browser verification: mode filtering, per-part mode memory, notation-only instruments, companion surface switching, search, mute/reset, adding/removing parts, piano tool filtering, and layouts at 1440, 1024, 768, and 390 pixels. No JavaScript errors or document-level horizontal overflow in the checked layouts.

## Implementation notes

Reuse `EditorCommands` for palette actions, disabled states, shortcuts, and context menus. Introduce capability/context metadata rather than creating a second command implementation. Refactor `NOTATION_GROUPS` into the left palettes; move `PartsPanel` controls into tabs plus the drawer; keep `SelectionInspector` on the right. Replace the duplicated Notation/Techniques toolbar surfaces with the contextual toolbox. Keep all supported commands reachable through the appropriate group or structural menu.

The application now uses contextual palettes, a part strip and mixer drawer, per-part surface choice, and a companion staff option. Continue validating instrument changes, long part lists, unsupported imported techniques, pending fret entry, keyboard focus, and touch targets as the editor evolves.
