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
| DM Sans / Libre Baskerville | Served through Google Fonts; see https://fonts.google.com/specimen/DM+Sans/license and https://fonts.google.com/specimen/Libre+Baskerville/license |

The Vite build copies the alphaTab font and the selected SoundFonts plus their attribution files into `public/notation/` during development and builds. The remaining optional banks described in `soundfont-catalog.json` are local comparison assets under ignored `tmp/`. Philharmonia's current terms prohibit making its samples available as-is, including as a sampler instrument. Do not publish or deploy the bundled SF2 until its redistribution rights are confirmed. Keep all attribution and license files with redistributed assets. The alphaTab ESM renderer has a small MPL-2.0 upward-slur patch in `patches/`; retain it with distributions.

The included four-measure practice roll is an original demo constructed for this project.
