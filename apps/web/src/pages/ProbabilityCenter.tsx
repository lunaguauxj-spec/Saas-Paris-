import { useEffect, useMemo, useState } from 'react';
import type { CalibrationReport } from '@sportiq/engine';
import { api, type CalibrationResponse, type EventSummary } from '../lib/api';
import { useAuth } from '../lib/auth';
import { href } from '../lib/router';
import { CATEGORY_LABEL, SPORT_LABEL, dateTime, num, pct } from '../lib/format';
import { Empty, ErrorBanner, Locked, PageHead, ScoreRing, Skeleton, UpgradePrompt } from '../components/ui';
import { ProbabilityBar } from '../components/ProbabilityCard';
import { ReliabilityChart } from '../components/ReliabilityChart';
import { SPORT_ICONS } from '../components/Icons';

export function ProbabilityCenter({ tab }: { tab?: string }) {
  const current = tab === 'performance' ? 'performance' : 'matches';
  return (
    <>
      <PageHead title="Probability Center" subtitle="Les probabilités principales de tous vos matchs, et la performance mesurée du modèle." />
      <nav className="tabs" style={{ marginTop: 0 }}>
        <button className={current === 'matches' ? 'active' : ''} onClick={() => (window.location.hash = href('probability-center'))}>
          Matchs
        </button>
        <button className={current === 'performance' ? 'active' : ''} onClick={() => (window.location.hash = href('probability-center', 'performance'))}>
          Performance du modèle
        </button>
      </nav>
      {current === 'matches' ? <MatchesBoard /> : <ModelPerformance />}
    </>
  );
}

function MatchesBoard() {
  const { me } = useAuth();
  const [sport, setSport] = useState('');
  const [sort, setSort] = useState<'time' | 'score' | 'confidence'>('time');
  const [data, setData] = useState<{ mode: string; items: EventSummary[] } | null>(null);
  const [err, setErr] = useState<unknown>(null);
  useEffect(() => {
    if (!me || me.entitlements.probabilityCenter === 'none') return;
    setData(null);
    api.probabilityCenter(sport || undefined).then(setData, setErr);
  }, [sport, me?.plan]);
  const items = useMemo(() => {
    const l = [...(data?.items ?? [])];
    if (sort === 'score') l.sort((a, b) => (b.intelligenceScore?.score ?? -1) - (a.intelligenceScore?.score ?? -1));
    if (sort === 'confidence') l.sort((a, b) => Math.max(...b.main.map((m) => m.probability ?? 0)) - Math.max(...a.main.map((m) => m.probability ?? 0)));
    return l;
  }, [data, sort]);
  if (!me) return null;
  if (me.entitlements.probabilityCenter === 'none') return <UpgradePrompt title="Le Probability Center est inclus dans les offres SportIQ" cta="Voir les offres" />;
  return (
    <>
      {data?.mode === 'essential' && (
        <div className="banner info">
          <div style={{ flex: 1 }}>
            <strong>Probability Center essentiel (Starter)</strong>
            Affiche les matchs dont vous avez lancé l’analyse aujourd’hui. Le Probability Center complet (tous les matchs des prochaines 48 h) est inclus dans Pro et Lifetime.
          </div>
          <a className="btn primary sm" href={href('pricing')}>
            Découvrir Pro
          </a>
        </div>
      )}
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 16 }}>
        <div className="chips">
          {['', 'football', 'tennis', 'basketball', 'hockey'].map((s) => (
            <button key={s || 'all'} className={`chip ${sport === s ? 'on' : ''}`} onClick={() => setSport(s)}>
              {s ? SPORT_LABEL[s] : 'Tous les sports'}
            </button>
          ))}
        </div>
        {me.entitlements.advancedFilters && (
          <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Trier">
            <option value="time">Par horaire</option>
            <option value="score">Match Intelligence Score</option>
            <option value="confidence">Probabilité la plus élevée</option>
          </select>
        )}
      </div>
      <ErrorBanner error={err} />
      {!data && !err && <Skeleton h={150} n={6} />}
      {data && !items.length && (
        <Empty title="Aucun match à afficher">{data.mode === 'essential' ? 'Lancez l’analyse d’un match pour le retrouver ici.' : 'Aucun match analysable dans les 48 prochaines heures.'}</Empty>
      )}
      <div className="grid g3">
        {items.map((s) => {
          const Icon = SPORT_ICONS[s.event.sport];
          return (
            <a key={s.event.id} className="card match-card" href={href('match', s.event.id, 'probabilities')}>
              <div className="match-meta">
                <Icon size={15} /> {s.event.competition} <span style={{ marginLeft: 'auto' }}>{dateTime(s.event.startTime)}</span>
              </div>
              <div className="spread">
                <strong>
                  {s.event.home.name} – {s.event.away.name}
                </strong>
                <ScoreRing score={s.intelligenceScore?.score} size="sm" />
              </div>
              {s.status !== 'ok' ? (
                <span className="small muted">Probabilité indisponible — données insuffisantes.</span>
              ) : (
                <div className="stack" style={{ gap: 10 }}>
                  {s.main.map((m) => (
                    <div key={m.id} className="prob-row">
                      <span className="small">{m.label}</span>
                      <strong className="num small" style={{ textAlign: 'right' }}>
                        {pct(m.probability)}
                      </strong>
                      <ProbabilityBar p={m.probability ?? 0} interval={m.interval} />
                    </div>
                  ))}
                </div>
              )}
            </a>
          );
        })}
      </div>
    </>
  );
}

function Breakdown({ title, data, labels }: { title: string; data: Record<string, CalibrationReport>; labels?: Record<string, string> }) {
  const rows = Object.entries(data).sort((a, b) => b[1].n - a[1].n);
  if (!rows.length) return null;
  return (
    <section className="card table-wrap">
      <div style={{ padding: '14px 14px 0' }}>
        <h3>{title}</h3>
      </div>
      <table className="data small">
        <thead>
          <tr>
            <th>Groupe</th>
            <th className="r">n</th>
            <th className="r">Brier</th>
            <th className="r">Skill</th>
            <th className="r">ECE</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([k, r]) => (
            <tr key={k}>
              <td>
                {labels?.[k] ?? k}
                {!r.sufficient && <span className="faint"> · échantillon faible</span>}
              </td>
              <td className="r">{r.n}</td>
              <td className="r">{num(r.brier, 4)}</td>
              <td className="r">{num(r.brierSkill, 3)}</td>
              <td className="r">{pct(r.ece)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function ModelPerformance() {
  const { me } = useAuth();
  const [kind, setKind] = useState<'prematch' | 'backtest'>('prematch');
  const [sport, setSport] = useState('');
  const [c, setC] = useState<CalibrationResponse | null>(null);
  const [err, setErr] = useState<unknown>(null);
  useEffect(() => {
    setC(null);
    api.calibration({ kind, sport: sport || undefined }).then(setC, setErr);
  }, [kind, sport]);
  const o = c?.overall;
  const detailed = me?.entitlements.probabilityCenter === 'full';
  return (
    <>
      <p className="muted" style={{ marginTop: -6 }}>
        Les probabilités de 60 %, 70 % ou 80 % se réalisent-elles réellement à ces fréquences ? Les prévisions pré-match sont figées avant chaque match ; les erreurs ne sont jamais supprimées.
      </p>
      <div className="row" style={{ margin: '14px 0 18px', justifyContent: 'space-between' }}>
        <div className="segmented">
          <button className={kind === 'prematch' ? 'on' : ''} onClick={() => setKind('prematch')}>
            Prévisions pré-match
          </button>
          <button className={kind === 'backtest' ? 'on' : ''} onClick={() => setKind('backtest')}>
            Backtest walk-forward
          </button>
        </div>
        <div className="chips">
          {['', 'football', 'tennis', 'basketball', 'hockey'].map((s) => (
            <button key={s || 'all'} className={`chip ${sport === s ? 'on' : ''}`} onClick={() => setSport(s)}>
              {s ? SPORT_LABEL[s] : 'Tous'}
            </button>
          ))}
        </div>
      </div>
      <ErrorBanner error={err} />
      {c?.synthetic && (
        <div className="banner warn">
          <div>
            <strong>Backtest sur données synthétiques</strong>
            Valide la mécanique du moteur sur des données simulées ; ne mesure pas la performance réelle.
          </div>
        </div>
      )}
      {!c && !err && <Skeleton h={120} n={3} />}
      {c && o && o.n === 0 && (
        <Empty title="Pas encore de prévision résolue">
          {kind === 'prematch' ? `${c.pendingResolution} prévision(s) pré-match en attente de résultat.` : 'Aucun backtest n’a encore été exécuté sur ce serveur.'}
        </Empty>
      )}
      {c && o && o.n > 0 && (
        <>
          <div className="grid g4" style={{ marginBottom: 16 }}>
            {[
              ['Prévisions résolues', String(o.n), kind === 'prematch' ? `${c.pendingResolution} en attente` : `${c.runs.length} run(s)`],
              ['Score de Brier', num(o.brier, 4), `référence ${num(o.brierReference, 4)}`],
              ['Brier skill score', num(o.brierSkill, 3), '> 0 = mieux que la fréquence de base'],
              ['Erreur de calibration', pct(o.ece), `écart max ${pct(o.mce)}`],
            ].map(([k, v, s]) => (
              <div key={k} className="card pad">
                <div className="upper">{k}</div>
                <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4 }} className="num">
                  {v}
                </div>
                <div className="xs faint">{s}</div>
              </div>
            ))}
          </div>
          {!o.sufficient && <div className="banner">Échantillon encore faible ({o.n} prévisions) : la calibration est indicative.</div>}
          <div className="grid g2">
            <section className="card pad">
              <h3 style={{ marginBottom: 12 }}>Diagramme de fiabilité</h3>
              <ReliabilityChart
                series={[
                  { name: 'SportIQ', color: 'var(--series-1)', report: c.marketBenchmark ? c.marketBenchmark.model : o },
                  ...(c.marketBenchmark ? [{ name: 'Marché (cotes sans marge)', color: 'var(--series-2)', report: c.marketBenchmark.market }] : []),
                ]}
              />
            </section>
            <section className="card table-wrap" style={{ maxHeight: 480, overflowY: 'auto' }}>
              <div style={{ padding: '14px 14px 0' }}>
                <h3>Prévisions récentes, erreurs comprises</h3>
              </div>
              <table className="data small">
                <thead>
                  <tr>
                    <th>Scénario</th>
                    <th className="r">Prévu</th>
                    <th className="r">Réel</th>
                  </tr>
                </thead>
                <tbody>
                  {c.recent.slice(0, 40).map((r, i) => (
                    <tr key={i}>
                      <td>
                        {r.label}
                        <div className="xs faint">{dateTime(r.eventStart)}</div>
                      </td>
                      <td className="r">{pct(r.probability)}</td>
                      <td className="r">{r.outcome ? 'Réalisé' : 'Non réalisé'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
          {detailed ? (
            <div className="grid g2" style={{ marginTop: 14 }}>
              <Breakdown title="Par sport" data={c.bySport} labels={SPORT_LABEL} />
              <Breakdown title="Par catégorie de marché" data={c.byCategory} labels={CATEGORY_LABEL} />
              <Breakdown title="Par marché" data={c.byMarket} />
              <Breakdown title="Par modèle" data={c.byModel} />
            </div>
          ) : (
            <div style={{ marginTop: 14 }}>
              <Locked title="Performance détaillée par sport, marché et modèle" />
            </div>
          )}
        </>
      )}
    </>
  );
}
