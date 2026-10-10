import type { EditorCommands } from '../commands';
import { MARK_GLYPHS, MARK_GROUPS, markCommandId, marksOf } from '../notationEntries';

// The notation palette: every mark as a toggle drawn with its own symbol, in
// groups, like a notation program's palettes. The ribbon's Notation menu and
// the right-click menu offer the same commands.
export function NotationTools({ commands }: { commands: EditorCommands }) {
  return <div className="properties-section notation-palette" aria-label="Notation">
    <span className="properties-field-label">Notation</span>
    {MARK_GROUPS.map(([group, label]) => <div key={group} className="notation-palette-group" role="group" aria-label={label}>
      {marksOf(group).map(mark => {
        const command = commands[markCommandId(mark)];
        if (!command || command.hidden) return null;
        return <button key={mark} type="button" className="notation-palette-button" aria-label={command.label} aria-pressed={command.pressed}
          disabled={command.disabled} title={command.disabled && command.reason ? `${command.label} — ${command.reason}` : command.label}
          onClick={event => command.run(event.currentTarget)}>
          <span aria-hidden="true" className="notation-glyph">{MARK_GLYPHS[mark]}</span>
        </button>;
      })}
    </div>)}
  </div>;
}
