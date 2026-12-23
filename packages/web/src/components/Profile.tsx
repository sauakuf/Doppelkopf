/** Spielerprofil: das eigene mit „Bearbeiten“, dazu die Profile von Freunden und Mitspielern am Tisch. */
import { useEffect, useState } from 'react';
import { ERFOLGE, type ErfolgeData } from '../erfolge';
import { initErfolge } from '../erfolge-log';
import { syncErfolge } from '../erfolge-store';
import { serverBase } from '../error-report';
import { loadOnline } from '../online-choice';
import { type Audience, type OwnedCard, type ProfileList, type ProfileLook, type ProfileViewKind, type PublicProfile, CARDS_MAX, addStats, bestFirst, erfolgOf, showcase } from '../profile';
import { loadProfile, loadProfiles, ownProfile, ownedCards, profileAccount, setLook, syncProfile } from '../profile-store';
import { Dialog } from './Dialog';
import { AccountSetup } from './LeagueView';
import { Compare, Emblem, type Near, type ProfileData, ProfileBody } from './ProfileViews';

const VIEW_TEXT: Record<ProfileViewKind, [name: string, text: string]> = {
  pass: ['Spielerpass', 'Ausweis mit Wappen, Lieblingskarten und allen Spielen'],
  vitrine: ['Vitrine', 'Die Erfolge groß im Regal, die Statistik in Kürze'],
  zettel: ['Spielzettel', 'Die Statistik vorn, je Spiel mit Verlauf und Tabelle'],
};
const AUDIENCE_TEXT: Record<Audience, [name: string, text: string]> = {
  ich: ['Nur ich', 'Andere sehen nur deinen Namen.'],
  freunde: ['Freunde und Gruppen', 'Bestätigte Freunde und Mitglieder deiner Gruppen.'],
  tisch: ['Alle an meinem Tisch', 'Freunde und Gruppen, dazu Fremde, solange ihr zusammen an einem Online-Tisch sitzt.'],
};

/** Karten, denen am wenigsten zur nächsten Stufe fehlt. */
function nearest(d: ErfolgeData, cards: readonly OwnedCard[]): Near[] {
  return ERFOLGE.flatMap((e): Near[] => {
    const tier = cards.find((c) => c.id === e.id)?.tier ?? -1;
    const next = e.tiers[tier + 1];
    const value = e.value(d);
    return !next || e.steps || !value || value >= next[0] || (e.hidden && tier < 0) ? [] : [{ e, tier, value, goal: next[0] }];
  })
    .sort((a, b) => b.value / b.goal - a.value / a.goal)
    .slice(0, 2);
}

function ownData(): ProfileData & { look: ProfileLook } {
  const { look, stats, ranks, since } = ownProfile();
  const { data } = initErfolge();
  const cards = ownedCards(data);
  const name = profileAccount()?.name ?? (loadOnline().name.trim() || 'Du');
  return { name, since, look, stats: addStats(...stats), ranks, cards, secret: 0, streak: data.best.serie ?? 0, near: nearest(data, cards) };
}

export function Profile({ onClose, onCards }: { onClose: () => void; onCards: () => void }) {
  const [data, setData] = useState(ownData);
  const [account, setAccount] = useState(profileAccount);
  const [error, setError] = useState<string | null>(null);
  const [list, setList] = useState<ProfileList | null>(null);
  const [other, setOther] = useState<{ id: string; name: string } | null>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    let live = true;
    if (account)
      void (async () => {
        // Die Erfolge ziehen den Abgleich des Profils nach sich, hier zählt sein Ergebnis.
        await syncErfolge();
        const e = await syncProfile();
        const l = await loadProfiles(account).catch(() => null);
        if (!live) return;
        setError(e);
        setList(l);
        setData(ownData());
      })();
    return () => {
      live = false;
    };
  }, [account]);
  if (other) return <OtherProfile id={other.id} name={other.name} onBack={() => setOther(null)} />;
  if (editing)
    return (
      <Edit
        data={data}
        account={!!account}
        onAccount={() => setAccount(profileAccount())}
        onChange={(c) => {
          setLook(c);
          setData(ownData());
        }}
        onDone={() => {
          setEditing(false);
          void syncProfile().then(setError);
        }}
      />
    );
  const others = [...(list?.table.map((p) => ({ ...p, here: true })) ?? []), ...(list?.friends.map((p) => ({ ...p, here: false })) ?? [])];
  return (
    <Dialog title="Mein Profil" wide onClose={onClose}>
      <ProfileBody key={data.look.view} data={data} />
      {others.length > 0 && (
        <section className="pf-others" aria-label="Andere Profile">
          <h3>Andere Profile</h3>
          <div className="row">
            {others.map((p) => (
              <button key={p.id} onClick={() => setOther(p)}>
                {p.name}
                {p.here ? ' (am Tisch)' : ''}
              </button>
            ))}
          </div>
        </section>
      )}
      <p className="small">
        {error
          ? `Der Abgleich mit deinem Spielerkonto hat nicht geklappt: ${error}`
          : account
            ? `Sichtbar für: ${AUDIENCE_TEXT[data.look.audience][0]}. Ändern kannst du das unter „Bearbeiten“.`
            : 'Dieses Profil gibt es nur auf diesem Gerät. Mit einem Spielerkonto können Freunde es ansehen.'}{' '}
        Gezählt werden Spiele gegen den Computer und online.
      </p>
      <div className="row end sticky-foot">
        <button onClick={() => setEditing(true)}>Bearbeiten</button>
        <button onClick={onCards}>Alle Erfolge</button>
        <button className="primary" onClick={onClose}>
          Schließen
        </button>
      </div>
    </Dialog>
  );
}

/** Profil eines Freundes oder Mitspielers, mit Vergleich. */
export function OtherProfile({ id, name, onBack }: { id: string; name: string; onBack: () => void }) {
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [error, setError] = useState('');
  const [mine] = useState(ownData);
  useEffect(() => {
    let live = true;
    const a = profileAccount();
    if (!a) return setError('Dafür brauchst du ein Spielerkonto auf diesem Server.');
    loadProfile(a, id).then(
      (p) => live && setProfile(p),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [id]);
  return (
    <Dialog title={`Profil von ${name}`} wide onClose={onBack}>
      {error && <p role="alert">{error}</p>}
      {!error && !profile && <p role="status">Wird geladen …</p>}
      {profile && (
        <>
          <ProfileBody data={profile} />
          <Compare d={profile} mine={mine} />
          {profile.secret > 0 && (
            <p className="small">
              {profile.secret === 1 ? 'Eine versteckte Karte' : `${profile.secret} versteckte Karten`} von {name} hast du selbst noch nicht. Welche, bleibt ein Geheimnis.
            </p>
          )}
        </>
      )}
      <div className="row end sticky-foot">
        <button className="primary" onClick={onBack}>
          Zurück
        </button>
      </div>
    </Dialog>
  );
}

function Edit({ data, account, onAccount, onChange, onDone }: { data: ProfileData & { look: ProfileLook }; account: boolean; onAccount: () => void; onChange: (c: Partial<ProfileLook>) => void; onDone: () => void }) {
  const { look } = data;
  const cards = bestFirst(data.cards);
  const { emblem, cards: favs } = showcase(data.cards, look);
  const chosen = favs.map((c) => c.id);
  const server = serverBase();
  const toggle = (id: string) => onChange({ cards: chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id] });
  return (
    <Dialog title="Profil bearbeiten" wide onClose={onDone}>
      <Choices title="Ansicht" texts={VIEW_TEXT} value={look.view} onPick={(view) => onChange({ view })} />
      <h3 className="sub">Wappen</h3>
      {!cards.length && <p className="small">Wappen und Lieblingskarten wählst du aus deinen Erfolgen. Noch ist keiner dabei.</p>}
      <div className="pf-pick" role="group" aria-label="Wappen">
        {cards.map((c) => (
          <button key={c.id} aria-pressed={c.id === emblem?.id} onClick={() => onChange({ emblem: c.id })}>
            <Emblem card={c} />
            {erfolgOf(c.id)!.name}
          </button>
        ))}
      </div>
      {cards.length > 0 && (
        <>
          <h3 className="sub">Lieblingskarten</h3>
          <p className="small">
            Bis zu {CARDS_MAX}, in der Reihenfolge, in der du sie antippst. {chosen.length >= CARDS_MAX && 'Für eine andere nimm zuerst eine weg.'}
          </p>
          <div className="pf-pick" role="group" aria-label="Lieblingskarten">
            {cards.map((c) => (
              <button key={c.id} aria-pressed={chosen.includes(c.id)} disabled={!chosen.includes(c.id) && chosen.length >= CARDS_MAX} onClick={() => toggle(c.id)}>
                <Emblem card={c} />
                {erfolgOf(c.id)!.name}
              </button>
            ))}
          </div>
        </>
      )}
      {account ? (
        <>
          <Choices title="Wer sieht mein Profil?" texts={AUDIENCE_TEXT} value={look.audience} onPick={(audience) => onChange({ audience })} />
          <p className="small">
            Zu sehen sind Wappen, Erfolge, Rangwert und die Zahlen je Spiel. Gegen wen und wann du gespielt hast und deine einzelnen Spiele sieht dort niemand außer dir.
          </p>
        </>
      ) : (
        server && (
          <details className="league-admin">
            <summary>Profil mit Freunden teilen</summary>
            <AccountSetup serverUrl={server} suggestedName={loadOnline().name.trim()} onDone={onAccount} intro="Mit einem Spielerkonto ist dein Profil auf allen Geräten gleich, und Freunde können es ansehen. Es hat kein Passwort: Du bekommst einen Anmeldecode für weitere Geräte." />
          </details>
        )
      )}
      <div className="row end sticky-foot">
        <button className="primary" onClick={onDone}>
          Fertig
        </button>
      </div>
    </Dialog>
  );
}

function Choices<T extends string>({ title, texts, value, onPick }: { title: string; texts: Record<T, [name: string, text: string]>; value: T; onPick: (x: T) => void }) {
  return (
    <>
      <h3 className="sub">{title}</h3>
      <div className="pf-choices" role="group" aria-label={title}>
        {(Object.entries(texts) as [T, [string, string]][]).map(([id, [name, text]]) => (
          <button key={id} className="choice" aria-pressed={id === value} onClick={() => onPick(id)}>
            <b>{name}</b>
            <span className="small">{text}</span>
          </button>
        ))}
      </div>
    </>
  );
}
