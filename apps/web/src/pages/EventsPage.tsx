import { useEffect, useMemo, useState } from 'react';
import { api, type EventFixture, type Meta } from '../lib/api';
import { SPORT_ICON, SPORT_LABEL, dateTime } from '../lib/format';
import { href } from '../lib/router';

export function EventsPage({ meta }: { meta: Meta | null }) {
  const [sport, setSport] = useState('');
  const [q, setQ] = useState('');
  const [showPast, setShowPast] = useState(false);
  const [events, setEvents] = useState<EventFixture[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api.events({ sport: sport || undefined, q: q || undefined }).then(setEvents, (e) => setErr(e.message));
  }, [sport, q]);
  const list = useMemo(() => (events ?? []).filter((e) => showPast || e.status !== 'finished'), [events, showPast]);
  const byDay = useMemo(() => {
    const m = new Map<string, EventFixture[]>();
    for (const e of list) {
      const d = new Date(e.startTime).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
      m.set(d, [...(m.get(d) ?? []), e]);
    }
    return [...m.entries()];
  }, [list]);
  return (
    <>
      <div className="hero" style={{ marginBottom: 16 }}>
        <div>
          <h1>Événements</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            Probabilités calculées par le SportIQ Probability Engine à partir des données réelles importées.
          </p>
        </div>
        <div className="row">
          <input placeholder="Rechercher une équipe, un joueur…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher" />
        </div>
      </div>
      <div className="row" style={{ marginBottom: 14 }}>
        {['', 'football', 'tennis', 'basketball', 'hockey'].map((s) => (
          <button key={s || 'all'} className={`chip ${sport === s ? 'on' : ''}`} onClick={() => setSport(s)}>
            {s ? `${SPORT_ICON[s]} ${SPORT_LABEL[s]}` : 'Tous les sports'}
          </button>
        ))}
        <label className="check" style={{ marginLeft: 'auto' }}>
          <input type="checkbox" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} /> Afficher les matchs terminés
        </label>
      </div>
      {err && <div className="banner">{err}</div>}
      {events && !list.length && <Onboarding meta={meta} />}
      {byDay.map(([day, evs]) => (
        <section key={day} style={{ marginBottom: 18 }}>
          <h3 className="small muted" style={{ textTransform: 'capitalize', margin: '0 0 8px 4px' }}>
            {day}
          </h3>
          <div className="card">
            {evs.map((e) => (
              <a key={e.id} className="event-row" href={href('event', e.id)}>
                <div className="num muted">{new Date(e.startTime).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</div>
                <div>
                  <div className="vs">
                    {e.home.name} <span className="faint">–</span> {e.away.name}
                  </div>
                  <div className="small muted">
                    {SPORT_ICON[e.sport]} {e.competition}
                    {e.surface ? ` · ${e.surface}` : ''}
                    {e.sourceId === 'synthetic' ? ' · données synthétiques' : ''}
                  </div>
                </div>
                <div className="row">
                  {e.status === 'live' && <span className="badge bad">En direct</span>}
                  {e.status === 'finished' && <span className="badge">Terminé</span>}
                  {e.status === 'scheduled' && <span className="badge">{dateTime(e.startTime)}</span>}
                  <span className="btn ghost">Probabilités →</span>
                </div>
              </a>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

function Onboarding({ meta }: { meta: Meta | null }) {
  return (
    <div className="card panel">
      <h3>Aucun événement à analyser</h3>
      <p className="muted">
        SportIQ n’invente aucune donnée : les probabilités n’apparaissent qu’après l’import de données réelles. Importez des résultats historiques et des matchs à venir avec la CLI :
      </p>
      <pre className="mono" style={{ background: 'var(--surface-2)', padding: 12, borderRadius: 10, overflowX: 'auto' }}>
        {`# Football (Football-Data.co.uk) — saisons passées + matchs à venir
npm run cli -w @sportiq/api -- fetch football-data E0 2425
npm run cli -w @sportiq/api -- fetch fixtures

# Tennis (fichiers Jeff Sackmann téléchargés localement)
npm run cli -w @sportiq/api -- import sackmann atp_matches_2025.csv

# Hockey (API publique LNH)
npm run cli -w @sportiq/api -- fetch nhl 2025-10-07 2025-11-30

# Tout sport : lot JSON au format canonique SportIQ
npm run cli -w @sportiq/api -- import json mon-lot.json`}
      </pre>
      {meta && (
        <p className="small faint">
          Base actuelle : {meta.counts.team_matches} matchs, {meta.counts.tennis_matches} matchs de tennis, {meta.counts.player_games} lignes joueurs.
        </p>
      )}
    </div>
  );
}
