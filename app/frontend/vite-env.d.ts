interface PlaytabSoundFontOption {
  id: string;
  label: string;
  filename: string;
  description: string;
}

declare module 'playtab:soundfonts' {
  const soundFonts: PlaytabSoundFontOption[];
  export default soundFonts;
}
