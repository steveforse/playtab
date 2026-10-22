# Playtab

A practice room and score editor for five-string banjo. Rails 8.1 and PostgreSQL on the server, React and TypeScript in the browser, and [alphaTab](https://alphatab.net) 1.8.4 for notation and SoundFont playback.

Import a tab from TablEdit, a PDF or MusicXML, practise it with looping and tempo control, edit it as tablature or standard notation, and export it again. Scores are saved to a private library behind an account.

See [TODO.md](TODO.md) for the roadmap and what is still open.

## What it does

**Practise**
- Play, pause, restart and loop a range; change speed, volume and sound bank; a metronome click.
- A score with several parts shows a parts column: show one part alone or several, and mute, solo or set each part's volume.
- Lyrics and chord diagrams in their own section, with a configurable layout.
- Appearance settings: the score's typeface and text size, and a light, dark or system colour mode kept with your account.

**Edit** (switch between **Practice** and **Edit** at the top right)
- Edit tablature directly: select a position with a click or the arrow keys, type a fret, and choose durations, rests, dots, tuplets, grace notes and ties. Undo and redo cover every change.
- Banjo techniques: hammer-ons, pull-offs, slides, bends, the 5th-string capo, and both hands' fingerings.
- Measures: insert, delete, repeats and alternate endings, time, key and tempo changes (gradual too), swing feel, and pickup measures.
- Standard notation editing on the same score: articulations, ornaments, dynamics and hairpins, slurs, octave lines, clefs, accidental spelling, moving notes by semitone or octave, noteheads, stems and beams, cue notes, harmonics, navigation marks (segno, coda, D.C., D.S.) and more. The tablature stays the source of truth; every notation edit is written to both staves.
- Drum parts, drawn and edited on a percussion staff.
- Several parts per score (**Score ▸ Parts…**), each with its own instrument sound, tuning and capo. Long-neck banjos are supported.
- A toolbox column holds each surface's tools, with search. You can hide and reorder its groups and keep favourite tools at the top (the **Customise toolbox** button). Commands are also in the ribbon menus and the right-click menu (Shift+F10). The status bar names the selection.
- Phone and tablet layouts: below 800 px the toolbox becomes a drawer opened from the title bar.

**Import** (**File ▸ Import a tab…**)
- **TablEdit TEF**: legacy TEF2 and TablEdit 3 files, parsed natively in Ruby. Timing, tunings, capos, techniques, fingerings, voices, tuplets, grace notes, repeats and endings, chords, sections and lyrics are kept. Values with no verified equivalent stay as visible warnings, never silent guesses. Multi-instrument files import each instrument as a part, a drum kit included.
- **PDF**:
  - PDFs with real text (such as TablEdit's own exports) are read from their text and vector drawing.
  - Image-only PDFs (scans) go through a 300-DPI raster pipeline with Tesseract OCR that finds staves, fret digits, time signatures, techniques, chords, sections, lyrics and chord diagrams.
  - Scanned frets that OCR read with low confidence are flagged in red for review.
- **Guitar Pro** (`.gp3`, `.gp4`, `.gp5`, `.gpx`, `.gp`, `.gtp`): read in the browser by alphaTab and converted to MusicXML. Guitar Pro 1 and 2 files (`.gtp`, versions 1.0x and 2.2x) are read by a separate reader that follows their layout (see `docs/design/guitar-pro-legacy-format.md`). Tracks, tunings, capos, measures, repeats and endings, notes, durations, ties, tuplets, grace notes, bends, slides, hammer-ons and pull-offs, harmonics, dead and ghost notes, and chord names are kept. Anything MusicXML cannot hold is left out and listed in the import warnings.
- **MusicXML** (`.musicxml`, `.xml`), **plaintext ASCII tab** (`.txt`) and **Playtab JSON** (`.json`).

**Export** (**File ▸ Export…**): print or save as PDF, MIDI, TEF2, TablEdit TEF3, MusicXML, plaintext and Playtab JSON. Each export lists anything the chosen format cannot hold.

## Run with Docker

Requires Docker with the `docker compose` plugin (not legacy `docker-compose` v1). No host Ruby or PostgreSQL is needed.

```sh
docker compose -f compose.yml up -d
docker compose -f compose.yml logs -f web
```

Open **http://localhost:3000** once Rails has prepared the database; the first start installs dependencies. PostgreSQL data and the Ruby and Node dependencies live in named volumes, so `docker compose -f compose.yml stop` keeps your scores. Don't run `down --volumes` unless you mean to discard the database.

Set `PLAYTAB_PORT` (for example in `.env`) to publish on another host port; the container still listens on 3000. On WSL, use mirrored networking (`networkingMode=mirrored` in `.wslconfig`) so Windows reaches the app at `localhost:3000`; an old `netsh interface portproxy` rule on port 3000 would block it.

Compose runs three services: `db` (PostgreSQL), `web` (Rails, which also does TEF parsing and both PDF recognizers in-process) and `vite` (the frontend dev server).

- **After changing `lib/`:** Rails reloads `app/` on each request but not `lib/` (the TEF and PDF pipelines), so restart the web container: `docker compose -f compose.yml restart web`.
- **After changing the alphaTab patch:** the `vite` container has its own `node_modules` and runs `npm ci` when it starts. Restart it with `docker compose -f compose.yml restart vite`.

## Run natively

Use Ruby 3.4, Node 22 or later, and PostgreSQL. For image-only PDFs also install Poppler (`pdftoppm`), Tesseract, ImageMagick and libvips. Point `PGHOST`, `PGUSER` and `PGPASSWORD` at a role that can create databases, then:

```sh
bin/setup
bin/dev      # Rails and Vite together
```

Node 25 hides jsdom's `localStorage` behind its own Web Storage, so run the unit tests with `NODE_OPTIONS=--no-experimental-webstorage`. Node 20 is too old: alphaTab uses iterator helpers.

## Checks

```sh
npm run typecheck
npm run test:coverage        # vitest; the gate is 100% statements, branches, functions and lines
npm run build
docker compose -f compose.yml exec -T web bin/rails test
docker compose -f compose.yml exec -T web bin/rubocop
docker compose -f compose.yml exec -T web bin/brakeman --no-pager
docker compose -f compose.yml exec -T web bundle exec bundler-audit check --update
```

Browser tests (Playwright, Chromium) run against the running dev app:

```sh
npx playwright install --with-deps chromium
PLAYTAB_URL=http://localhost:3000 npm run test:browser
```

- **Shared account:** the suite signs up one account and shares it across specs. A spec that changes account settings signs up its own account.
- **Sound banks:** `soundfonts.spec.ts` loads every sound bank, and under parallel load it can exceed its timeout; rerun it alone.
- **Browser coverage:** `npm run coverage:browser` records the app's coverage in the browser and merges it with the unit tests'.

See [docs/testing-performance.md](docs/testing-performance.md) for timing runs, CPU profiles and Ruby branch coverage.

### Private corpora

Real tablature stays out of the repository: put it in the ignored `tmp/`. Public fixtures (`tests/fixtures/`) are synthetic. Some checks use a private corpus when one is available:

- **TEF upload test:** `PLAYTAB_TEFSOURCE=/path/to/file.tef` turns on the end-to-end browser test (upload, conversion and playback).
- **TEF preview test:** `PLAYTAB_TEFPREVIEW_XML=/path/to/file.musicxml` turns on the preview test.
- **Vector PDF corpus:** `bundle exec ruby script/check_pdf_corpus.rb /path/to/pdfs` scans a folder of vector PDFs. Add `--manifest tmp/pdf-corpus/manifest.json` for a report on paired TEF and PDF files.
- **Scan evaluation:** `bin/rails runner script/evaluate_raster_corpus.rb` renders the paired vector PDFs as 200-DPI scans. It compares scan recognition with vector recognition (notes, timing, exact measures, time signatures and chord diagrams). `IDS=1,2,3` limits it to those files.
- **Reviewed corrections:** `script/review_musicxml.rb INPUT_XML REVIEW_JSON OUTPUT_XML` applies human-reviewed fret, pitch and fingering corrections to an imported MusicXML file.

## alphaTab patch

alphaTab 1.8.4 is patched with patch-package (`patches/@coderline+alphatab+1.8.4.patch`, applied by `npm ci`). The patch adds what the editor needs and upstream doesn't draw or read, such as cue notes, courtesy accidentals, breath marks, harmonics, quarter tones, note colours, stem shifts and measure repeats.

- **Regenerating:** run `npx patch-package @coderline/alphatab`, then delete the `old mode` / `new mode` lines WSL adds.
- **Where logic goes:** keep notation logic in `app/frontend` where it can live there; the plan is eventually to own the dependency (TODO item 40).

## Sound banks

- **MuseScore General Lite (SF3):** bundled. It is the General MIDI baseline, using program 105 (banjo).
- **Philharmonia Banjo (SF2):** tracked and used by default when present. Its redistribution rights are **not** established (see `app/frontend/public/soundfont/philharmonia-banjo-f.source.txt`), so don't ship it in a public deployment until they are.
- **Other banks:** optional local files under the ignored `tmp/soundfonts/extracted/`.

## Production configuration

Set these before deploying:

- `PLAYTAB_ALLOWED_HOSTS`: a comma-separated list of the public hostnames.
- `PLAYTAB_HOST`: the hostname used in password-reset links.
- `PLAYTAB_PROTOCOL=https`.

Configure a mail delivery adapter before enabling password resets.

In production Rails forces HTTPS and uses secure, HttpOnly, same-site session cookies, and `/up` answers health checks. Requests are capped at 12 MB before parameter parsing, with smaller limits for score, TEF and PDF uploads. The production Dockerfile has a frontend build stage. Playtab has not been deployed publicly.

## Code map

**Frontend**
- `app/frontend/App.tsx`: the workspace (title bar, library, edit mode and dialogs).
- `app/frontend/Player.tsx`: alphaTab rendering, playback, and the score's pointer handling (React doesn't schedule audio).
- `app/frontend/editor/`: the editor UI.
  - The command table (`editorCommands.tsx`) and key bindings (`keymap.ts`).
  - The toolbox (`ContextualToolbox.tsx`), ribbon (`EditorToolbar.tsx`), context menu and dialogs.
  - Selection, passages and undo history.
- `app/frontend/music/`: score formats and the alphaTab adapter.
  - `music/editor/` holds the MusicXML editing operations, each a function from source to new source with unit tests.
  - Also here: the percussion staff, and the ASCII and JSON formats.

**Server**
- `app/controllers/api/`: songs, account preferences, TEF import and export, and PDF import.
- `app/services/score_document.rb`: server-side validation of stored scores.
- `lib/tef2/`: the TEF2 and TEF3 parsers, the TEF exporter, the MusicXML builders, and the PDF recognizers (`pdf_recognizer.rb` for vector PDFs, `pdf_raster_recognizer.rb` for scans).

**Tests**
- `tests/unit/`: vitest.
- `tests/browser/`: Playwright, with shared helpers in `tests/browser/support/`.
- `test/`: Rails.

**Design notes**
- `docs/design/`: notably `notation-editing.md` (its numbered decision log), `drum-notation.md`, `appearance-settings.md` and `tef-symbol-font.md`.

See [THIRD_PARTY.md](THIRD_PARTY.md) for asset attribution.
