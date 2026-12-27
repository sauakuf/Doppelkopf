/** Aussehen des Stammtischs wählen: Wappen, Farbe und Hintergrund, mit Vorschau. Gespeichert gilt es für alle am Tisch. */
import { type ReactNode, useState } from 'react';
import { CREST_SHAPES, CREST_SYMBOLS, FIRST_LOOK, TABLE_COLORS, type TableLook } from '../net/table-look';
import { THEMES } from '../themes';
import { Crest } from './Crest';
import { Dialog } from './Dialog';

function Choice<T extends string | null>({ label, options, value, onChange, wide }: { label: string; options: readonly { id: T; name: string; pic: ReactNode }[]; value: T; onChange: (v: T) => void; wide?: boolean }) {
  return (
    <>
      <h3 className="sub">{label}</h3>
      <div className={wide ? 'look-choice wide' : 'look-choice'} role="group" aria-label={label}>
        {options.map((o) => (
          <button key={o.id ?? ''} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
            {o.pic}
            {o.name}
          </button>
        ))}
      </div>
    </>
  );
}

export function TableLookDialog({ name, look, onSave, onClose }: { name: string; look?: TableLook; /** Schlägt das Speichern fehl, bleibt der Dialog offen. */ onSave: (look: TableLook | null) => void | Promise<unknown>; onClose: () => void }) {
  const [draft, setDraft] = useState<TableLook>(look ?? FIRST_LOOK);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (x: Partial<TableLook>) => setDraft({ ...draft, ...x });
  const theme = THEMES.find((t) => t.id === draft.theme);
  const save = async (x: TableLook | null) => {
    setBusy(true);
    try {
      await onSave(x);
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Dialog title="Aussehen" onClose={onClose}>
      <div className={`look-preview ${theme ? (theme.dark ? 'dark' : 'light') : ''}`} style={theme && { background: theme.bg }}>
        <Crest look={draft} name={name} />
        <b>{name}</b>
      </div>
      <Choice label="Zeichen" value={draft.symbol} onChange={(symbol) => set({ symbol })} options={CREST_SYMBOLS.map((s) => ({ ...s, pic: <Crest look={{ ...draft, symbol: s.id }} name={name} /> }))} />
      <Choice label="Form" value={draft.shape} onChange={(shape) => set({ shape })} options={CREST_SHAPES.map((s) => ({ ...s, pic: <Crest look={{ ...draft, shape: s.id }} name={name} /> }))} />
      <Choice label="Farbe" value={draft.color} onChange={(color) => set({ color })} options={TABLE_COLORS.map((c) => ({ ...c, pic: <i style={{ background: c.hex }} /> }))} />
      <Choice<string | null>
        wide
        label="Tischhintergrund"
        value={draft.theme}
        onChange={(t) => set({ theme: t })}
        options={[{ id: null, name: 'Jeder seinen eigenen', pic: <i className="own" /> }, ...THEMES.map((t) => ({ id: t.id, name: t.name, pic: <i style={{ background: t.bg }} /> }))]}
      />
      <p className="small">Das sehen alle, die hier am Tisch sitzen. Wer Farbprofile oder hohen Kontrast nutzt, behält den eigenen Hintergrund. Abschalten lässt er sich auch in den Einstellungen unter „Hintergrund“.</p>
      {error && (
        <p className="small share-error" role="alert">
          {error}
        </p>
      )}
      <div className="row end sticky-foot">
        {look && (
          <button disabled={busy} onClick={() => void save(null)}>
            Entfernen
          </button>
        )}
        <button onClick={onClose}>Abbrechen</button>
        <button className="primary" disabled={busy} onClick={() => void save(draft)}>
          Speichern
        </button>
      </div>
    </Dialog>
  );
}
