import { useContext, useEffect, useRef, useState } from 'react';
import { ERFOLGE, RARITIES, RARITY_LABEL } from '../erfolge';
import { initErfolge } from '../erfolge-log';
import { playErfolgSound } from '../erfolge-sound';
import { type Unlock, onUnlock, syncSoon } from '../erfolge-store';
import { PrefsCtx } from '../prefs-context';
import { ErfolgEmblem } from './ErfolgEmblem';

const SHOW_MS = 5500;

const cardOf = (u: Unlock) => {
  const e = ERFOLGE.find((x) => x.id === u.id)!;
  const [n, rarity] = e.tiers[u.tier]!;
  return { e, n, rarity };
};

/**
 * Kurze Einblendung „Erfolg freigeschaltet“ mit Klang, sobald eine Runde einen Erfolg bringt. Bei mehreren steht der
 * seltenste vorn. Sie nimmt keine Klicks an: Was darunter liegt, bleibt bedienbar. Karten zum Ansehen gibt es danach
 * über `NeueErfolge`. Gezählt wird erst nach der Runde, also verrät sie nichts, was am Tisch noch geheim ist.
 */
export function ErfolgToast({ viewing }: { /** Die Karten sind gerade offen: nichts davor einblenden. */ viewing: boolean }) {
  const [queue, setQueue] = useState<{ id: number; unlocks: Unlock[]; past: boolean }[]>([]);
  const { erfolgSound } = useContext(PrefsCtx);
  const ids = useRef(0);
  useEffect(() => {
    const rank = (u: Unlock) => RARITIES.indexOf(cardOf(u).rarity);
    const off = onUnlock((u, past) => setQueue((q) => [...q, { id: ids.current++, unlocks: [...u].sort((a, b) => rank(b) - rank(a)), past }]));
    initErfolge();
    syncSoon();
    return off;
  }, []);
  useEffect(() => {
    if (viewing) setQueue([]);
  }, [viewing]);
  const now = queue[0];
  useEffect(() => {
    if (!now) return;
    if (!now.past && erfolgSound) playErfolgSound(cardOf(now.unlocks[0]!).rarity);
    const t = setTimeout(() => setQueue((q) => q.slice(1)), SHOW_MS);
    return () => clearTimeout(t);
  }, [now?.id]);
  const top = now && cardOf(now.unlocks[0]!);
  const more = now ? now.unlocks.length - 1 : 0;
  return (
    <div role="status">
      {now && top && (
        <div className={`ek-toast r-${top.rarity}`} key={now.id}>
          <ErfolgEmblem e={top.e} rarity={top.rarity} />
          <span className="ek-toast-text">
            {now.past ? (
              <>
                <b>{more ? `${more + 1} Karten` : 'Eine Karte'} für deine Sammlung</b>
                <span>Aus deinen bisherigen Spielen. Zu finden im Menü unter „Erfolge“.</span>
              </>
            ) : (
              <>
                <span className="ek-toast-head">Erfolg freigeschaltet</span>
                <b>{top.e.name}</b>
                <span>
                  {RARITY_LABEL[top.rarity]}
                  {more > 0 && ` · und ${more === 1 ? 'ein weiterer' : `${more} weitere`}`}
                </span>
              </>
            )}
          </span>
        </div>
      )}
    </div>
  );
}
