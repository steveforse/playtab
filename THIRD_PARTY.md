# Third-party components

Dependencies remain under their respective licenses; this repository does not relicense them.

| Component | License / location |
| --- | --- |
| Rails | MIT; https://github.com/rails/rails |
| React | MIT; https://github.com/facebook/react |
| Vite / Vite Ruby | MIT; https://vite.dev / https://vite-ruby.netlify.app |
| alphaTab and its Vite plugin | MPL-2.0; https://github.com/CoderLine/alphaTab |
| @xmldom/xmldom (test-only XML DOM) | MIT; https://github.com/xmldom/xmldom |
| pdf-reader 2.16.0 (native vector PDF recognition) | MIT; https://github.com/yob/pdf-reader |
| Bravura notation font | SIL Open Font License; bundled `Bravura-OFL.txt` |
| MuseScore General Lite SoundFont | Bundled attribution and MIT/public-domain/CC0 notices are in `app/frontend/public/soundfont/MuseScore_General_Lite.copyright`; source package: https://packages.debian.org/bookworm/all/musescore-general-soundfont-small |
| Philharmonia Banjo SoundFont | No separate redistribution license for the SF2 was found; source and terms note: `app/frontend/public/soundfont/philharmonia-banjo-f.source.txt` |
| Interface and score webfonts: IBM Plex Sans, IBM Plex Mono, Atkinson Hyperlegible, Newsreader, Gentium Plus, Arimo, Tinos, EB Garamond, Libre Caslon Text, Lato, Open Sans, Fira Sans, Alegreya, Lora, Josefin Sans, Space Grotesk, Share Tech Mono | SIL Open Font License 1.1, shipped by the `@fontsource/*` packages; each package carries its own licence in `node_modules/@fontsource/<family>/OFL.txt`. Sources: https://fonts.google.com/specimen/IBM+Plex+Sans , https://fonts.google.com/specimen/IBM+Plex+Mono , https://fonts.google.com/specimen/Atkinson+Hyperlegible , https://fonts.google.com/specimen/Newsreader , https://fonts.google.com/specimen/Gentium+Plus |
| Edwin score text font (MuseScore's text face) | SIL Open Font License 1.1 with Reserved Font Name "Edwin"; bundled `app/frontend/public/font/Edwin-LICENSE.txt` and `Edwin-FONTLOG.txt`; source: https://github.com/MuseScoreFonts/Edwin |
| Academico score text font (Steinberg) | SIL Open Font License 1.1 with Reserved Font Name "Academico"; bundled `app/frontend/public/font/Academico-LICENSE.txt`; unmodified copy from a third-party site (fontesk.com), as Steinberg has no official download |

The Vite build copies the alphaTab font and the selected SoundFonts plus their attribution files into `public/notation/` during development and builds. The remaining optional banks described in `soundfont-catalog.json` are local comparison assets under ignored `tmp/`. Philharmonia's current terms prohibit making its samples available as-is, including as a sampler instrument. Do not publish or deploy the bundled SF2 until its redistribution rights are confirmed. Keep all attribution and license files with redistributed assets. The alphaTab ESM renderer has a small MPL-2.0 upward-slur patch in `patches/`; retain it with distributions.

The webfonts above are imported in `app/frontend/styles.css` from the `@fontsource/*` packages and bundled by Vite (Latin subsets, `font-display: swap`). Nothing requests fonts from a third party at runtime.

The included four-measure practice roll is an original demo constructed for this project.
