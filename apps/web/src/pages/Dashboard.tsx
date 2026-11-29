import { useEffect, useState } from 'react';
import { api, type Dashboard as D } from '../lib/api';
import { useAuth } from '../lib/auth';
import { href } from '../lib/router';
import { SPORT_LABEL, capitalize, dateLong, pct, relativeTime } from '../lib/format';
import { ErrorBanner, Empty, MatchCard, MatchRow, PageHead, QuotaCard, ScoreRing, Skeleton, UpgradePrompt } from '../components/ui';
import { IArrowRight, ISpark, SPORT_ICONS } from '../components/Icons';

const SUGGESTIONS = ['Analyse les matchs du jour', 'Quels matchs ont l’analyse la plus fiable ?', 'Explique le Match Intelligence Score'];

export function DashboardPage() {
  const { me } = useAuth();
  const [d, setD] = useState<D | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [day, setDay] = useState<'today' | 'tomorrow' | 'live'>('today');
  const [sport, setSport] = useState('');
  const [events, setEvents] = useState<D['upcoming'] | null>(null);
  useEffect(() => {
    api.dashboard().then(setD, setErr);
  }, []);
  useEffect(() => {
    setEvents(null);
    api.events({ day, sport: sport || undefined }).then(setEvents, setErr);
  }, [day, sport]);
  if (!me) return null;
  const first = me.user.name.split(' ')[0];
  const scoreOf = new Map((d?.highlights ?? []).map((h) => [h.event.id, h.intelligenceScore?.score ?? null]));
  return (
    <>
      <PageHead
        title={`Bonjour ${first}`}
        subtitle={capitalize(dateLong(new Date().toISOString()).replace(/ à .*/, ''))}
        actions={
          <a className="btn" href={href('ai')}>
            <ISpark size={16} /> Demander à SportIQ AI
          </a>
        }
      />
      <ErrorBanner error={err} />
      {me.plan === 'none' && <UpgradePrompt title="Choisissez votre offre pour lancer vos premières analyses" reason="Votre compte est prêt." cta="Voir les offres" />}
      {d && (
        <div className="grid g4" style={{ marginTop: me.plan === 'none' ? 16 : 0 }}>
          {[
            ['Aujourd’hui', d.counts.today.all, 'matchs'],
            ['Demain', d.counts.tomorrow.all, 'matchs'],
            ['En direct', d.counts.live.all, 'matchs'],
          ].map(([k, v, u]) => (
            <div key={k as string} className="card pad">
              <div className="upper">{k}</div>
              <div style={{ fontSize: 28, fontWeight: 700, marginTop: 4 }} className="num">
                {v} <span className="faint" style={{ fontSize: 14, fontWeight: 500 }}>{u}</span>
              </div>
            </div>
          ))}
          {me.plan === 'starter' ? (
            <QuotaCard usage={d.usage} compact />
          ) : (
            <div className="card pad">
              <div className="upper">SportIQ AI</div>
              <div style={{ fontSize: 28, fontWeight: 700, marginTop: 4 }} className="num">
                {d.usage.ai.remainingToday} <span className="faint" style={{ fontSize: 14, fontWeight: 500 }}>messages restants</span>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="section-title">
        <h2>Matchs</h2>
        <a className="small" href={href('matches')}>
          Tout voir <IArrowRight size={13} />
        </a>
      </div>
      <div className="row" style={{ marginBottom: 14, justifyContent: 'space-between' }}>
        <div className="segmented" role="tablist" aria-label="Période">
          {(
            [
              ['today', 'Aujourd’hui'],
              ['tomorrow', 'Demain'],
              ['live', 'Live'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} className={day === k ? 'on' : ''} onClick={() => setDay(k)} role="tab" aria-selected={day === k}>
              {l}
            </button>
          ))}
        </div>
        <div className="chips">
          {['', 'football', 'tennis', 'basketball', 'hockey'].map((s) => (
            <button key={s || 'all'} className={`chip ${sport === s ? 'on' : ''}`} onClick={() => setSport(s)}>
              {s ? SPORT_LABEL[s] : 'Tous les sports'}
            </button>
          ))}
        </div>
      </div>
      {!events && <Skeleton h={130} n={3} />}
      {events && !events.length && (
        <Empty title={day === 'live' ? 'Aucun match en direct' : `Aucun match ${day === 'today' ? 'aujourd’hui' : 'demain'}`}>
          {d?.upcoming.length ? 'Prochains matchs ci-dessous.' : 'Aucun match à venir dans les données importées.'}
        </Empty>
      )}
      {events && events.length > 0 && (
        <div className="grid g3">
          {events.slice(0, 9).map((e) => (
            <MatchCard key={e.id} e={e} score={scoreOf.get(e.id)} />
          ))}
        </div>
      )}
      {events && !events.length && d && d.upcoming.length > 0 && (
        <div className="card" style={{ marginTop: 12 }}>
          {d.upcoming.slice(0, 6).map((e) => (
            <MatchRow key={e.id} e={e} />
          ))}
        </div>
      )}

      <div className="grid g2" style={{ marginTop: 28 }}>
        <section>
          <div className="section-title" style={{ marginTop: 0 }}>
            <h2>Probabilités importantes</h2>
            <a className="small" href={href('probability-center')}>
              Probability Center <IArrowRight size={13} />
            </a>
          </div>
          {!d && <Skeleton h={200} />}
          {d && !d.highlights.length && (
            <Empty title="Rien à afficher pour l’instant">
              {me.plan === 'starter' ? 'Les matchs dont vous lancez l’analyse apparaîtront ici.' : me.plan === 'none' ? 'Disponible avec une offre SportIQ.' : 'Aucun match analysable dans les 48 prochaines heures.'}
            </Empty>
          )}
          {d && d.highlights.length > 0 && (
            <div className="card">
              {d.highlights.map((h) => {
                const best = [...h.main].sort((a, b) => (b.probability ?? 0) - (a.probability ?? 0))[0];
                const Icon = SPORT_ICONS[h.event.sport];
                return (
                  <a key={h.event.id} className="list-row" href={href('match', h.event.id)} style={{ gridTemplateColumns: '44px 1fr auto' }}>
                    <ScoreRing score={h.intelligenceScore?.score} size="sm" />
                    <span>
                      <span style={{ fontWeight: 600 }}>
                        {h.event.home.name} – {h.event.away.name}
                      </span>
                      <span className="small faint row" style={{ gap: 6 }}>
                        <Icon size={13} /> {best ? best.label : 'Probabilités principales'}
                      </span>
                    </span>
                    <strong className="num">{best ? pct(best.probability) : '—'}</strong>
                  </a>
                );
              })}
            </div>
          )}
        </section>
        <section>
          <div className="section-title" style={{ marginTop: 0 }}>
            <h2>SportIQ AI</h2>
          </div>
          <div className="card pad">
            <p className="muted" style={{ marginBottom: 12 }}>
              Posez une question : l’IA interroge le Probability Engine et cite uniquement ses résultats.
            </p>
            <div className="stack" style={{ gap: 8 }}>
              {SUGGESTIONS.map((s) => (
                <a key={s} className="btn block" style={{ justifyContent: 'space-between' }} href={`#/ai?q=${encodeURIComponent(s)}`}>
                  {s} <IArrowRight size={15} />
                </a>
              ))}
            </div>
          </div>
          <div className="section-title">
            <h2>Dernières analyses</h2>
            <a className="small" href={href('history')}>
              Historique <IArrowRight size={13} />
            </a>
          </div>
          {d && !d.recent.length && <Empty title="Aucune analyse récente">Ouvrez un match pour lancer votre première analyse.</Empty>}
          {d && d.recent.length > 0 && (
            <div className="card">
              {d.recent.map((r) => (
                <a key={r.eventId + r.viewedAt} className="list-row" href={href('match', r.eventId)} style={{ gridTemplateColumns: '1fr auto' }}>
                  <span>
                    <span style={{ fontWeight: 600 }}>
                      {r.summary.home} – {r.summary.away}
                    </span>
                    <span className="small faint" style={{ display: 'block' }}>
                      {r.summary.competition} · consulté {relativeTime(r.viewedAt)}
                    </span>
                  </span>
                  <IArrowRight size={16} className="faint" />
                </a>
              ))}
            </div>
          )}
          {d && d.favoriteEvents.length > 0 && (
            <>
              <div className="section-title">
                <h2>Vos favoris</h2>
                <a className="small" href={href('favorites')}>
                  Gérer <IArrowRight size={13} />
                </a>
              </div>
              <div className="card">
                {d.favoriteEvents.map((e) => (
                  <MatchRow key={e.id} e={e} />
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}
