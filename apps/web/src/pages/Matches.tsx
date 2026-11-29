import { useEffect, useMemo, useState } from 'react';
import { api, type EventFixture } from '../lib/api';
import { SPORT_LABEL, capitalize } from '../lib/format';
import { href } from '../lib/router';
import { Empty, ErrorBanner, MatchCard, PageHead, Skeleton } from '../components/ui';
import { SPORT_ICONS } from '../components/Icons';

/** Liste des matchs (tous sports ou un sport) avec filtres Aujourd'hui / Demain / Live / À venir. */
export function MatchesPage({ sport, initialQuery }: { sport?: string; initialQuery?: string }) {
  const [day, setDay] = useState<'today' | 'tomorrow' | 'live' | 'all'>(sport ? 'all' : 'today');
  const [q, setQ] = useState(initialQuery ?? '');
  const [events, setEvents] = useState<EventFixture[] | null>(null);
  const [favs, setFavs] = useState<Set<string>>(new Set());
  const [err, setErr] = useState<unknown>(null);
  useEffect(() => setQ(initialQuery ?? ''), [initialQuery]);
  useEffect(() => {
    setEvents(null);
    const t = setTimeout(() => api.events({ day, sport, q: q || undefined }).then(setEvents, setErr), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [day, sport, q]);
  useEffect(() => {
    api.favorites().then((f) => setFavs(new Set(f.filter((x) => x.kind === 'event').map((x) => x.ref))), () => undefined);
  }, []);
  const groups = useMemo(() => {
    const m = new Map<string, EventFixture[]>();
    for (const e of events ?? []) {
      const k = new Date(e.startTime).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
      m.set(k, [...(m.get(k) ?? []), e]);
    }
    return [...m.entries()];
  }, [events]);
  const Icon = sport ? SPORT_ICONS[sport] : null;
  return (
    <>
      <PageHead
        title={
          sport ? (
            <span className="row" style={{ gap: 10 }}>
              {Icon && <Icon size={26} />} {SPORT_LABEL[sport]}
            </span>
          ) : (
            'Matchs'
          )
        }
        subtitle={sport ? `Tous les matchs de ${SPORT_LABEL[sport].toLowerCase()} suivis par SportIQ.` : 'Choisissez un match pour ouvrir son analyse.'}
      />
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 18 }}>
        <div className="segmented" role="tablist" aria-label="Période">
          {(
            [
              ['today', 'Aujourd’hui'],
              ['tomorrow', 'Demain'],
              ['live', 'Live'],
              ['all', 'À venir'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} className={day === k ? 'on' : ''} onClick={() => setDay(k)} role="tab" aria-selected={day === k}>
              {l}
            </button>
          ))}
        </div>
        <div className="row">
          {!sport && (
            <div className="chips">
              {['football', 'tennis', 'basketball', 'hockey'].map((s) => (
                <a key={s} className="chip" href={href(s)}>
                  {SPORT_LABEL[s]}
                </a>
              ))}
            </div>
          )}
          <input placeholder="Filtrer…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filtrer les matchs" style={{ width: 200 }} />
        </div>
      </div>
      <ErrorBanner error={err} />
      {!events && <Skeleton h={130} n={6} />}
      {events && !events.length && (
        <Empty title="Aucun match pour ce filtre">
          {day !== 'all' ? (
            <button className="btn sm" onClick={() => setDay('all')}>
              Voir les matchs à venir
            </button>
          ) : (
            'Aucun match dans les données importées.'
          )}
        </Empty>
      )}
      {groups.map(([d, evs]) => (
        <section key={d} style={{ marginBottom: 24 }}>
          <h3 className="upper" style={{ marginBottom: 10, letterSpacing: 0, fontSize: 13, textTransform: 'none' }}>
            {capitalize(d)}
          </h3>
          <div className="grid g3">
            {evs.map((e) => (
              <MatchCard key={e.id} e={e} favorite={favs.has(e.id)} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
