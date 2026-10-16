import { FIFTH_STRING_NUT, writtenFretPitch } from '../music/editor/tuning';
import { pitchName } from '../music/editor/pitchEntry';

// The editor accepts frets 0 to 22 (the same limit as fret entry).
const FRETS = Array.from({ length: 23 }, (_, fret) => fret);

/**
 * A fingerboard for entering notes by string and fret, running down the
 * column: frets go down from the nut, strings run across with string 5 on the
 * left and string 1 on the right. A cell enters that string and fret at the selected beat. With neck
 * numbering the 5th string's nut is its 5th fret, so its frets 1–5 are empty.
 */
export function Fingerboard({ tuning, neck, nut = FIFTH_STRING_NUT, selectedString, selectedNotes = [], onPress }: {
  tuning: number[]; neck: boolean; nut?: number; selectedString: number | null;
  selectedNotes?: { string: number; fret: number }[]; onPress: (string: number, fret: number) => void;
}) {
  // Facing the neck as a banjo is played: string 5 on the left, string 1 on the right.
  const strings = tuning.map((_, index) => index + 1).reverse();
  const selectedPositions = new Set(selectedNotes.map(note => `${note.string}:${note.fret}`));
  return (
    <div className="fingerboard" role="group" aria-label="Fingerboard">
      <div className="fingerboard-row fingerboard-head" aria-hidden="true">
        <span className="fingerboard-fret-number" />
        {strings.map(string => (
          <span key={string} className={selectedString === string ? 'fingerboard-label is-selected' : 'fingerboard-label'}>{string}</span>
        ))}
      </div>
      {FRETS.map(fret => (
        <div key={fret} className="fingerboard-row" role="group" aria-label={`Fret ${fret}`}>
          <span className="fingerboard-fret-number" aria-hidden="true">{fret === 0 ? '' : fret}</span>
          {strings.map(string => {
            const gapped = neck && string === 5 && fret >= 1 && fret <= nut;
            if (gapped) return <span key={string} className="fingerboard-gap" aria-hidden="true" />;
            const name = pitchName(writtenFretPitch(tuning, string, fret, neck, nut));
            const inSelectedBeat = selectedPositions.has(`${string}:${fret}`);
            return (
              <button key={string} type="button" className={`fingerboard-cell${fret === 0 ? ' is-open' : ''}${inSelectedBeat ? ' is-selected' : ''}`}
                aria-label={`String ${string}, fret ${fret}${inSelectedBeat ? ', in selected beat' : ''}`} title={name}
                onClick={() => onPress(string, fret)} />
            );
          })}
        </div>
      ))}
    </div>
  );
}
