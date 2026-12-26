/** Ein beendetes Spiel (alle außer Doppelkopf) Zug für Zug ansehen, mit allen Karten offen. */
import { type ReactNode, useMemo, useState } from 'react';
import { Dialog } from '../../components/Dialog';
import { ReplayControls } from '../../components/ReplayControls';
import { faceSrc } from '../../table-info';
import { rommeSrc } from '../romme/card-src';
import { cardSrc as schafkopfSrc } from '../schafkopf/card-src';
import { type SkatDeck, skatCardSrc } from '../skat/cards';
import { SkatReplay } from '../skat/SkatReplay';
import { type SkatStart, KITS } from './hand';
import { type ReplayRow, nextStop, replayFrames } from './replay';
import type { GameHand, HandKind } from './types';

type Src = (c: never, deck: SkatDeck) => string;
const srcOf = (kind: HandKind): Src => (kind === 'romme' ? rommeSrc : kind === 'stiche' ? (c: { suit: string; rank: string }) => faceSrc(`${c.suit}-${c.rank}-1`) : kind === 'schafkopf' ? schafkopfSrc : skatCardSrc);

/** `report`: Bericht, der unter der Wiederholung steht. */
export function GameReplay({ hand, title = 'Spiel ansehen', report, onClose }: { hand: GameHand; title?: string; report?: ReactNode; onClose: () => void }) {
  if (hand.kind !== 'skat') return <Frames hand={hand} title={title} report={report} onClose={onClose} />;
  const { config, hands, skat } = hand.start as SkatStart;
  return <SkatReplay report={{ config, initialHands: hands, initialSkat: skat, actions: hand.actions as never }} names={hand.names} deck={hand.deck} title={title} below={report} onClose={onClose} />;
}

function Frames({ hand, title, report, onClose }: { hand: GameHand; title: string; report?: ReactNode; onClose: () => void }) {
  const frames = useMemo(() => {
    try {
      return replayFrames(hand);
    } catch {
      return null;
    }
  }, [hand]);
  const [i, setI] = useState(0);
  const close = (
    <div className="row end">
      <button onClick={onClose}>Schließen</button>
    </div>
  );
  if (!frames)
    return (
      <Dialog title={title} onClose={onClose}>
        <p>Dieses Spiel lässt sich nicht nachspielen.</p>
        {close}
      </Dialog>
    );
  const last = frames.length - 1;
  const f = frames[i]!;
  const jump = (d: 1 | -1) => setI(nextStop(frames.map((x) => x.stop), i, d));
  const src = srcOf(hand.kind);
  const row = ({ label, cards }: ReplayRow, key: number) => (
    <div key={key} className="replay-row">
      {label && <span className="small">{label}</span>}
      <div className="replay-cards">
        {cards.map((c, k) => {
          if (!c) return <span key={k} className="replay-gap" />;
          const text = KITS[hand.kind].cardLabel(c.card as never, hand.deck);
          return (
            <figure key={k}>
              <img src={src(c.card as never, hand.deck)} alt={`${c.who ? `${c.who}: ` : ''}${text}${c.win ? ' (gewinnt)' : ''}`} title={text} className={c.win ? 'win' : c.fresh ? 'fresh' : undefined} />
              {c.who && <figcaption>{c.who}</figcaption>}
            </figure>
          );
        })}
      </div>
    </div>
  );
  return (
    <Dialog title={title} wide onClose={onClose}>
      <div className="skat-replay game-replay">
        <p className="small">
          {f.head && `${f.head}. `}Zug {i} von {last}
        </p>
        <p role="status" className="replay-said">
          <b>{f.said}</b>
        </p>
        <div className="replay-mid">{f.mid.map(row)}</div>
        {f.end && <p className="replay-end">{f.end}</p>}
        <div className={f.seats.length > 4 ? 'replay-seats many' : 'replay-seats'}>
          {f.seats.map((s) => (
            <div key={s.seat} className={`replay-seat ${s.active ? 'active' : ''}`}>
              <div className="replay-who">
                <b>{s.name}</b> <span className="small">{s.note}</span>
              </div>
              {s.rows.map(row)}
            </div>
          ))}
        </div>
      </div>
      {report}
      <div className="replay-foot sticky-foot">
        <ReplayControls at={i} last={last} go={setI} back={() => jump(-1)} forward={() => jump(1)} unit={hand.kind === 'maumau' || hand.kind === 'schwimmen' || hand.kind === 'romme' ? 'Eigener Zug' : 'Stich'} />
        {close}
      </div>
    </Dialog>
  );
}
