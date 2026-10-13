# Playtab

A Rails 8.1 + React/TypeScript practice room for five-string banjo, using alphaTab for notation and SoundFont playback.

The workspace supports account sign-in, private libraries, native TEF/PDF imports, and synchronized database-backed scores. Compose is a local development setup; production deployments must set the host and mailer environment variables described below.

See [TODO.md](TODO.md) for the ordered feature roadmap.

## Run with Docker

Requires Docker and Docker Compose. No host Ruby or PostgreSQL install is needed.

```sh
docker compose -f compose.yml up -d
docker compose -f compose.yml logs -f web
```

Use the current `docker compose` plugin, not legacy `docker-compose` v1 (which can fail with `ContainerConfig` on this Docker engine). Open **http://localhost:3000** after Rails finishes preparing the database. The first start installs dependencies. PostgreSQL data and Ruby/Node dependencies live in named volumes. Container startup clears a stale Rails PID file left by an interrupted shutdown.

```sh
docker compose -f compose.yml stop
```

Stopping preserves scores. Do not use `down --volumes` unless you intend to discard the database.

On the current workstation, `.env` sets `PLAYTAB_PORT=3001`, so open **http://localhost:3001**. Windows already forwards port 3000 to WSL's network interface, which conflicts with this application's loopback-only binding. Set `PLAYTAB_PORT` to choose another host port; the container still listens on 3000. For browser tests on this workstation, also set `PLAYTAB_URL=http://localhost:3001`.

## Run natively

Use Ruby 3.4, Node 22+, and PostgreSQL. Configure `PGHOST`, `PGUSER`, and `PGPASSWORD` for a database role with permission to create development/test databases, then run:

```sh
bin/setup
```

`bin/dev` runs Rails and Vite together. The checked-in Ruby version matches the container runtime. The workspace was bootstrapped in `/mnt/c/Projects/playtab`; Vite polling is enabled for reliable changes on this WSL mounted filesystem.

## Try it

1. Play the original open-G practice exercise. Adjust speed, switch the metronome on, and loop a selected range.
2. Choose **Import a tab** from the File menu and pick a file. A `.txt` file is read as plaintext tablature (eighth notes, titled after the file name).
3. Choose a note duration. Read the import assumptions before trusting playback.
4. Create an account or sign in, save to the library, and reopen the score after a page reload.
5. Export plaintext, MIDI, Playtab JSON, TEF2, TablEdit TEF3, or use the browser print dialog to save a PDF.

Play/pause and restart are available above and below the score, synchronized to one player.

### Supported score subset

- One five-string banjo track, open G tuning, no capo, 4/4.
- Full measures of equal quarter, eighth, or sixteenth notes; chords supported.
- String numbering is musician-facing: 1 is the top tab line, 5 is the bottom.
- Fifth-string frets are relative to its own nut: 0 sounds G4, 2 sounds A4. **Physical neck fret numbering is not supported yet.**
- JSON can preserve rest beats. ASCII import cannot infer rests or durations from whitespace; ASCII export rejects rests and mixed-duration measures to avoid silent loss.
- The stored version-1 score format remains intentionally limited. Imported MusicXML/TEF previews additionally preserve explicit alternate tunings, chords, section text, fingering, hammer-ons, pull-offs, bends, and selected other techniques where the source format provides enough information.

PDF uploads are supported as a reviewable MusicXML preview. Selectable-text and vector PDFs preserve visible tablature, section labels, chord names, standalone lyrics, visible repeats, first/second endings, and nearby technique/fingering marks where the PDF geometry is clear. Image-only PDFs use a 300-DPI raster and OCR fallback that recovers staff geometry, fret digits, readable time signatures, and direction-validated hammer-on/pull-off marks. Scan quality can still affect frets, timing, and other metadata, so the import reports those limits. The bundled MuseScore General Lite SF3 bank provides a fuller General MIDI baseline; it is still not a dedicated sampled banjo library.

### Direct TEF uploads

Choose **Import a tab** and select the original `.tef` or a PDF. Rails uses the native Ruby TEF parser and the selectable-text/vector or 300-DPI raster/OCR PDF recognizers; both open as playable MusicXML previews. Image-only PDFs can take longer to process, so the browser allows up to two minutes for a PDF import. No separate conversion or XML file selection is needed.

The native path supports legacy TEF2 and modern TablEdit TEF 3.00 files with one five-string track, bounded file size and measure count, source time signatures, alternate tunings, fingering, verified note effects, tuplets, grace notes, ties, voices, tempo changes, and alternate endings. Unsupported or malformed files return an error without replacing the current score. Values without a verified MusicXML equivalent remain explicit technical metadata and conversion warnings remain visible. Raw TEF2 repeat maps and source-only layout records are retained as bounded warnings until their playback semantics are verified. Save an imported TEF or PDF preview to the library to preserve its generated MusicXML document; selectable PDFs preserve more visible annotations than the raster/OCR path, which warns about annotations it cannot yet verify. TEF2 and TablEdit TEF3 export is available with explicit loss warnings.

`docker compose up -d` starts the Rails app, Vite, and PostgreSQL. Rails handles native TEF parsing and both PDF recognition paths in-process; PDF and TEF uploads do not require a separate converter service. The PDF path uses the MIT-licensed `pdf-reader` gem and Nokogiri, plus Poppler's `pdftoppm`, Tesseract OCR, and `ruby-vips` for image-only PDFs. Production requests are capped before Rails parameter parsing at 12 MB, with smaller limits for score, TEF, and PDF endpoints.

### Production configuration

Set `PLAYTAB_ALLOWED_HOSTS` to a comma-separated list of public hostnames, `PLAYTAB_HOST` to the hostname used in password-reset links, and `PLAYTAB_PROTOCOL=https`. Configure the production mail delivery adapter before enabling password resets. Rails forces HTTPS and uses secure, HttpOnly, same-site session cookies in production. `/up` remains available for health checks.

Set `PLAYTAB_TEFSOURCE` to a private `.tef` path to enable the real browser upload/conversion/playback regression. Never commit private arrangements as fixtures.

Run `bundle exec ruby script/check_pdf_corpus.rb /private/path/to/pdfs` to scan a local vector-PDF corpus. Use `--manifest tmp/pdf-corpus/manifest.json` for a paired corpus report; the checker skips byte-identical duplicates and writes no source files to the repository.

### MusicXML preview

Import an uncompressed `.musicxml` or `.xml` file containing one five-string tablature part (up to 2 MB and 256 measures). Preview supports explicit alternate tuning and offers playback, MIDI, printing, download of the original XML, and saving the imported document to the library. It cannot be exported to the restricted JSON/plaintext format. Verified duplicate notation/TAB staves are combined for playback; independent staff music is rejected.

Explicit hammer-on/pull-off pairs are connected and labeled H/PO. The adapter repairs alphaTab 1.8.4's imported string lookup and start/stop handling; ambiguous, unpaired, or wrong-direction spans are rejected. Preview rendering and printing run on the main thread to preserve the renderer's custom PO label (a version-pinned internal field); normal v1 scores still use rendering workers. A version-pinned patch makes both H/PO slurs arch upward; `npm ci` applies it automatically. Synthetic technique tests cover both labels, resize, and print preview. Fretting-hand fingers 1–4 remain separate from fret/pitch and are shown as circled annotations above the tablature. Timed MusicXML lyrics stay aligned with their notes. Imported TEF previews retain a standalone Lyrics & chords section when the source has untimed lyrics text, with configurable measures per line, compact lyric columns, and an explicit chord-diagram control when source voicings are available.

Playback tests verify pitch-changing MIDI events for imported slides and bends. H/PO hold the origin voice, apply an immediate destination pitch step, and add a short bank-native contact transient without a second picked attack. The result remains dependent on the selected SoundFont; dedicated sampled banjo articulations remain follow-up work.

This is an experimental preview, not lossless TEF import. The native TEF parser preserves verified timing, tuning, techniques, fingering, chords, sections, lyrics, and other supported metadata, while rejecting ambiguous or unsupported structures instead of silently guessing. Private input and generated artifacts belong in ignored `tmp/`, never public fixtures.

TEF2 annotation-flagged records are normalized before decoding: annotation payloads are preserved separately and never added to frets or interpreted as ordinary effect bytes. Known codes 2 and 4 become circled fretting-hand fingers 1 and 3; code 6 becomes the visible right-hand thumb marker `T`. Other codes remain `other-technical` XML metadata with a preview warning.

`script/review_musicxml.rb INPUT_XML REVIEW_JSON OUTPUT_XML` applies explicit, human-reviewed fret/pitch/fingering corrections to both duplicate staves. Reviews are bound to the input XML SHA-256 and expected original note values. The original XML is retained; private review manifests and outputs belong in ignored `tmp/`. This workflow does not imply a general annotation-decoding fix.

To include the private conversion in browser checks, set `PLAYTAB_TEFPREVIEW_XML` to its absolute MusicXML path along with `PLAYTAB_URL`.

### TEF export

Use the export menu on a native library score or an imported and edited preview to choose TEF2 or TablEdit TEF3. Playtab writes one five-string track and preserves notes, tuning, rhythm, supported techniques, fingering, chord names, section text, and the standalone lyric page where the selected format has a corresponding field. The download reports any source details that the selected format cannot represent, including timed lyrics, independent voices, rests, and some layout techniques. TEF2 is limited to 4/4 measures and frets 0–24; choose TablEdit TEF3 for larger frets or changing time signatures.

## Checks

```sh
npm ci
npm run typecheck
npm test
npm run build
docker compose -f compose.yml exec -T web bash -c 'CI=1 RAILS_ENV=test bundle exec rails db:prepare && CI=1 RAILS_ENV=test bundle exec rails test'
docker compose -f compose.yml exec -T web bundle exec rubocop
docker compose -f compose.yml exec -T web bundle exec brakeman --no-pager
npx playwright install --with-deps chromium
npm run test:browser
```

Browser tests expect the development app running at localhost:3000 (`PLAYTAB_URL` overrides it). They exercise playback, imports, exports, and mobile layout without saving test songs to the development library. Screenshots are written to `tmp/`.

See [test coverage and profiling](docs/testing-performance.md) for repeatable timing runs, CPU profiles, Ruby branch coverage, and the uncovered-branch inventory.

On this WSL machine, Chromium's missing ALSA library was extracted under `/tmp/playtab-browser-deps` without changing system packages. Until the system dependency is installed, run browser checks with `LD_LIBRARY_PATH=/tmp/playtab-browser-deps/usr/lib/x86_64-linux-gnu npm run test:browser`.

## Code map

- `app/frontend/music/`: independent score schema, ASCII parser/exporter, alphaTab adapter.
- `app/frontend/Player.tsx`: notation and audio lifecycle; React does not schedule audio.
- `app/services/score_document.rb`: server-side validation of the same bounded document contract.
- `app/models/song.rb`: JSONB score plus original plaintext source.
- `tests/unit/`: musical meaning and conversion checks.
- `test/`: database/API validation and persistence checks.

The schema is intentionally versioned. Expand it before attempting general TEF/MusicXML conversion; reject unsupported features rather than simplifying them silently.

Playback uses alphaTab's Web Audio AudioWorklet output, with synthesis running in a worker. The bundled MuseScore General Lite SF3 bank is selected as General MIDI program 105 (banjo); H/PO transitions use its attack sample as a short contact transient while the origin voice is repitched. The tracked Philharmonia Banjo SF2 is selected by default when available. Its source and redistribution limitation are documented in `app/frontend/public/soundfont/philharmonia-banjo-f.source.txt`. Other comparison banks remain optional local files under ignored `tmp/soundfonts/extracted/`.

See [THIRD_PARTY.md](THIRD_PARTY.md) for asset attribution. The production Dockerfile includes a frontend build stage, but this prototype has not been deployed publicly.
