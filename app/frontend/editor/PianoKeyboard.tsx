import { useLayoutEffect, useRef } from 'react';
import { isBlackKey, pitchName } from '../music/editor/pitchEntry';

// Key sizes in pixels: a full keyboard is 52 white keys, so the keys keep a
// playable size and the row scrolls sideways when the window is narrower.
const WHITE_KEY_PX = 14;
const BLACK_KEY_PX = 9;
const MIDDLE_C = 60;

/**
 * A piano keyboard for entering notes by pitch. Each key enters its pitch at
 * the selected beat; keys the instrument cannot sound are disabled. It opens
 * scrolled to middle C.
 */
export function PianoKeyboard({ pitches, playable, onPress }: {
  pitches: number[]; playable: (pitch: number) => boolean; onPress: (pitch: number) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = scroller.current;
    const middle = node?.querySelector<HTMLElement>(`[data-pitch="${MIDDLE_C}"]`);
    if (node && middle) node.scrollLeft = middle.offsetLeft - node.clientWidth / 2;
  }, []);
  // A black key sits over the join between the white keys either side of it.
  const whitesBelow = (pitch: number) => pitches.filter(white => !isBlackKey(white) && white < pitch).length;
  return (
    <div ref={scroller} className="piano-keyboard" role="group" aria-label="Piano keyboard">
      <div className="piano-keys" style={{ width: `${pitches.filter(pitch => !isBlackKey(pitch)).length * WHITE_KEY_PX}px` }}>
        {pitches.map(pitch => {
          const name = pitchName(pitch);
          const disabled = !playable(pitch);
          const title = disabled ? `${name} is outside this instrument's range` : `Enter ${name}`;
          if (isBlackKey(pitch)) {
            return <button key={pitch} type="button" className="piano-key piano-key-black" data-pitch={pitch} aria-label={`Enter ${name}`} title={title}
              disabled={disabled} style={{ left: `${whitesBelow(pitch) * WHITE_KEY_PX - BLACK_KEY_PX / 2}px`, width: `${BLACK_KEY_PX}px` }}
              onClick={() => onPress(pitch)} />;
          }
          return <button key={pitch} type="button" className="piano-key piano-key-white" data-pitch={pitch} aria-label={`Enter ${name}`} title={title}
            disabled={disabled} style={{ width: `${WHITE_KEY_PX}px` }} onClick={() => onPress(pitch)} />;
        })}
      </div>
    </div>
  );
}
