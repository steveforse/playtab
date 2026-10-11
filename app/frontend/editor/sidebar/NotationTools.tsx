import type { EditorCommands } from '../commands';
import { NOTATION_GROUPS } from '../notationEntries';

// The notation palette: every command as a toggle drawn with its own symbol,
// in groups that fold away, like a notation program's palettes. The ribbon's
// Notation menu and the right-click menu offer the same commands.
export function NotationTools({ commands }: { commands: EditorCommands }) {
  return <div className="properties-section notation-palette" aria-label="Notation">
    <span className="properties-field-label">Notation</span>
    {NOTATION_GROUPS.map(group => <details key={group.label} className="notation-palette-details" open>
      <summary>{group.label}</summary>
      <div className="notation-palette-group" role="group" aria-label={group.label}>
        {group.commands.map(({ id, glyph, color }) => {
          const command = commands[id];
          if (!command || command.hidden) return null;
          return <button key={id} type="button" className="notation-palette-button" aria-label={command.label} aria-pressed={command.pressed}
            disabled={command.disabled} title={command.disabled && command.reason ? `${command.label} — ${command.reason}` : command.title ?? command.label}
            onClick={event => command.run(event.currentTarget)}>
            <span aria-hidden="true" style={color ? { color } : undefined} className={/[-]/.test(glyph) || glyph === '⌒' ? 'notation-glyph' : 'notation-glyph notation-glyph-text'}>{glyph}</span>
          </button>;
        })}
      </div>
    </details>)}
  </div>;
}
