import { useEffect, useRef, useState } from 'react';
import { api, type AnalysisResponse, type OddsComparison, type ProbabilityEstimate, type ScenarioSpec } from '../lib/api';
import { SPORT_ICON, dateLong, dateTime, num, pct, qualityClass, relativeTime } from '../lib/format';
import { href } from '../lib/router';
import { ExplainDrawer } from '../components/ExplainDrawer';
import { ChatPanel } from '../components/ChatPanel';
import { ProbabilitiesTab } from './ProbabilitiesTab';

const TABS = [
  ['probabilities', 'PROBABILITIES'],
  ['analysis', 'Analyse'],
  ['players', 'Joueurs'],
  ['data', 'Données'],
  ['odds', 'Cotes'],
  ['history', 'Historique'],
  ['ai', 'SportIQ AI'],
] as const;
type Tab = (typeof TABS)[number][0];

export function EventPage({ id, tab }: { id: string; tab?: string }) {
  const [a, setA] = useState<AnalysisResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [explain, setExplain] = useState<ScenarioSpec | null>(null);
  const [loading, setLoading] = useState(false);
  const current = (TABS.find(([k]) => k === tab)?.[0] ?? 'probabilities') as Tab;
  const latest = useRef(id);
  const load = (refresh = false) => {
    setLoading(true);
    const requested = id;
    api.analysis(id, refresh).then(
      (r) => {
        if (latest.current !== requested) return; // réponse d'un autre événement : ignorée
        setA(r);
        setLoading(false);
      },
      (e) => {
        if (latest.current !== requested) return;
        setErr(e.message);
        setLoading(false);
      },
    );
  };
  useEffect(() => {
    latest.current = id;
    setA(null);
    setErr(null);
    setExplain(null);
    load();
  }, [id]);
  if (err) return <div className="banner">{err}</div>;
  if (!a) return <p className="muted">Calcul des probabilités…</p>;
  const ev = a.event;
  const main = a.estimates.filter((e) => e.category === 'result' && !e.spec.period && e.status === 'available').slice(0, 3);
  const onExplain = (e: ProbabilityEstimate) => setExplain(e.spec);
  return (
    <>
      <a href="#/" className="small">
        ← Événements
      </a>
      <div className="hero" style={{ marginTop: 10 }}>
        <div>
          <div className="small muted">
            {SPORT_ICON[ev.sport]} {ev.competition} · {dateLong(ev.startTime)}
            {ev.surface ? ` · surface : ${ev.surface}` : ''}
          </div>
          <div className="team-vs" style={{ marginTop: 6 }}>
            <span>{ev.home.name}</span>
            <span className="sep">vs</span>
            <span>{ev.away.name}</span>
            {ev.status === 'live' && <span className="badge bad">En direct {ev.live?.homeScore ?? ''}–{ev.live?.awayScore ?? ''}</span>}
            {ev.result && (
              <span className="badge">
                Terminé {ev.result.homeScore}–{ev.result.awayScore}
              </span>
            )}
          </div>
        </div>
        <div className="row">
          <span className="small muted">
            Calcul : {relativeTime(a.computedAt)} · données jusqu’au {dateTime(a.dataReport.latestDataAt)}
          </span>
          <button className="btn" onClick={() => load(true)} disabled={loading}>
            {loading ? 'Actualisation…' : 'Actualiser'}
          </button>
        </div>
      </div>
      {a.dataReport.syntheticDataPresent && (
        <div className="banner synthetic" style={{ marginTop: 14 }}>
          <span aria-hidden="true">⚠️</span>
          <div>
            <strong>Données synthétiques de test</strong>
            <span className="small">Ce match et ses données ont été générés pour tester l’application : les probabilités ne décrivent aucun événement réel et ne sont pas enregistrées dans l’historique de calibration.</span>
          </div>
        </div>
      )}
      <div className="stat-tiles" style={{ marginTop: 14 }}>
        {main.map((e) => (
          <button key={e.id} className="card tile" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => onExplain(e)}>
            <div className="k">{e.label}</div>
            <div className="v num">{pct(e.probability)}</div>
            <div className="small faint num">{e.interval ? `${pct(e.interval.low)} – ${pct(e.interval.high)}` : ''}</div>
          </button>
        ))}
        <div className="card tile">
          <div className="k">Qualité des données</div>
          <div className="v">
            <span className={`badge ${qualityClass(a.dataReport.score)}`} style={{ fontSize: 18 }}>
              {a.dataReport.score}/100
            </span>
          </div>
          <div className="small faint">{a.dataReport.missing.length} donnée(s) manquante(s)</div>
        </div>
        <div className="card tile">
          <div className="k">Scénarios calculés</div>
          <div className="v num">
            {a.estimates.filter((e) => e.status === 'available').length}
            <span className="faint" style={{ fontSize: 14 }}>
              /{a.estimates.length}
            </span>
          </div>
          <div className="small faint">{a.model ? `${a.model.id} v${a.model.version}` : 'aucun modèle'}</div>
        </div>
      </div>
      <nav className="tabs" aria-label="Sections">
        {TABS.map(([k, l]) => (
          <button key={k} className={`${current === k ? 'active' : ''} ${k === 'probabilities' ? 'prob-tab' : ''}`} onClick={() => (window.location.hash = href('event', id, k))}>
            {l}
          </button>
        ))}
      </nav>
      {a.status !== 'ok' && (
        <div className="card panel" style={{ marginBottom: 14 }}>
          <h3>Probabilité indisponible — données insuffisantes pour une estimation fiable.</h3>
          <p className="muted">{a.message}</p>
        </div>
      )}
      {current === 'probabilities' && a.status === 'ok' && <ProbabilitiesTab analysis={a} onExplain={onExplain} />}
      {current === 'analysis' && <AnalysisTab a={a} />}
      {current === 'players' && <PlayersTab a={a} onExplain={onExplain} />}
      {current === 'data' && <DataTab a={a} />}
      {current === 'odds' && <OddsTab id={id} />}
      {current === 'history' && <HistoryTab id={id} a={a} />}
      {current === 'ai' && <ChatPanel eventId={id} title={`${ev.home.name} – ${ev.away.name}`} />}
      {explain && <ExplainDrawer eventId={id} spec={explain} onClose={() => setExplain(null)} />}
    </>
  );
}

function AnalysisTab({ a }: { a: AnalysisResponse }) {
  return (
    <div className="grid">
      {a.model && (
        <div className="card panel">
          <h3>{a.model.name}</h3>
          <p className="muted">{a.model.description}</p>
          <div className="grid grid-2">
            <div>
              <h4 className="small muted" style={{ marginBottom: 6 }}>
                SORTIES DU MODÈLE
              </h4>
              <div className="kv">
                {a.model.expected.flatMap((x) => [
                  <div key={`${x.label}k`}>{x.label}</div>,
                  <div key={`${x.label}v`}>
                    {x.value <= 1 && x.label.toLowerCase().includes('probabilit') ? pct(x.value) : num(x.value)}
                    {x.se !== undefined ? <span className="faint"> ±{num(x.se)}</span> : null}
                  </div>,
                ])}
              </div>
            </div>
            <div>
              <h4 className="small muted" style={{ marginBottom: 6 }}>
                MÉTHODOLOGIE
              </h4>
              <ul className="steps small">
                {a.model.methodology.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
      <div className="grid grid-2">
        {a.teams.map((t) => (
          <div className="card panel" key={t.side}>
            <div className="spread">
              <h3>{t.participant.name}</h3>
              <span className="badge">{t.side === 'home' ? (a.sport === 'tennis' ? 'Joueur A' : 'Domicile') : a.sport === 'tennis' ? 'Joueur B' : 'Extérieur'}</span>
            </div>
            <div className="row" style={{ marginBottom: 10 }}>
              <div>
                <div className="small muted">Forme récente</div>
                <div style={{ fontSize: 22, fontWeight: 700 }}>{t.formIndex === null ? '—' : `${t.formIndex}/100`}</div>
              </div>
              <div>
                <div className="small muted">Repos</div>
                <div style={{ fontSize: 22, fontWeight: 700 }}>{t.restDays === null ? '—' : `${Math.round(t.restDays)} j`}</div>
              </div>
            </div>
            <table className="data small">
              <tbody>
                {t.ratings.map((r) => (
                  <tr key={r.label}>
                    <td>{r.label}</td>
                    <td className="r num">
                      {num(r.value, r.unit === 'pts' && Math.abs(r.value) > 100 ? 0 : 2)}
                      {r.se !== undefined && <span className="faint"> ±{num(r.se, r.unit === 'pts' && r.se > 20 ? 0 : 2)}</span>}
                    </td>
                    <td className="r faint">{r.percentile !== undefined ? `${r.percentile}e centile` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {t.windows.length > 0 && (
              <div className="table-wrap" style={{ marginTop: 10 }}>
                <table className="data small">
                  <thead>
                    <tr>
                      <th>Fenêtre</th>
                      <th className="r">V</th>
                      <th className="r">N</th>
                      <th className="r">D</th>
                      <th className="r">{a.sport === 'tennis' ? 'Sets +' : 'Marqués/m'}</th>
                      <th className="r">{a.sport === 'tennis' ? 'Sets −' : 'Encaissés/m'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {t.windows.map((w) => (
                      <tr key={w.window}>
                        <td>
                          {w.played < w.window ? `${w.played} derniers (dispo.)` : `${w.window} derniers`}
                        </td>
                        <td className="r">{w.wins}</td>
                        <td className="r">{w.draws}</td>
                        <td className="r">{w.losses}</td>
                        <td className="r">{num(w.scoredPerGame)}</td>
                        <td className="r">{num(w.concededPerGame)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {t.windows[t.windows.length - 1] && Object.keys(t.windows[t.windows.length - 1].stats).length > 0 && (
              <div className="table-wrap" style={{ marginTop: 10 }}>
                <table className="data small">
                  <thead>
                    <tr>
                      <th>Statistique ({t.windows[t.windows.length - 1].played} derniers)</th>
                      <th className="r">Pour</th>
                      <th className="r">Contre</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(t.windows[t.windows.length - 1].stats).map(([k, v]) => (
                      <tr key={k}>
                        <td>{k.replace(/_/g, ' ')}</td>
                        <td className="r">{num(v.for, 1)}</td>
                        <td className="r">{num(v.against, 1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {t.homeAwaySplit && (
              <p className="small muted">
                {a.sport === 'tennis'
                  ? `Sur la surface : ${t.homeAwaySplit.played} matchs, ${pct(t.homeAwaySplit.scoredPerGame, 0)} de victoires.`
                  : `${t.homeAwaySplit.context === 'home' ? 'À domicile' : 'À l’extérieur'} (${t.homeAwaySplit.played} derniers) : ${num(t.homeAwaySplit.scoredPerGame)} marqués, ${num(t.homeAwaySplit.concededPerGame)} encaissés par match.`}
              </p>
            )}
            <h4 className="small muted" style={{ margin: '10px 0 4px' }}>
              ABSENCES SIGNALÉES
            </h4>
            {t.absences.length ? (
              <ul className="steps small">
                {t.absences.map((x) => (
                  <li key={x.playerId}>
                    {x.name} — {x.status}
                    {x.reason ? ` (${x.reason})` : ''}
                    {x.impact ? ` · ${x.impact}` : ''}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="small faint">Aucune absence signalée par les sources connectées.</p>
            )}
          </div>
        ))}
      </div>
      {a.h2h && (
        <div className="card panel">
          <h3>Confrontations directes</h3>
          <p>
            {a.h2h.matches} match(s) : {a.h2h.homeWins} victoire(s) {a.event.home.name}, {a.h2h.draws} nul(s), {a.h2h.awayWins} victoire(s) {a.event.away.name}
            {a.h2h.avgGoals !== null ? ` · ${num(a.h2h.avgGoals)} buts/points par match` : ''}.
          </p>
          <p className="small muted">{a.h2h.note}</p>
        </div>
      )}
      {a.model && (
        <div className="card panel">
          <h3>Hypothèses et limites</h3>
          <ul className="steps">
            {a.model.assumptions.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function PlayersTab({ a, onExplain }: { a: AnalysisResponse; onExplain: (e: ProbabilityEstimate) => void }) {
  const byId = new Map(a.estimates.map((e) => [e.id, e]));
  if (!a.players.length)
    return (
      <div className="card empty">
        {a.sport === 'tennis' ? 'Les profils des joueurs de tennis figurent dans l’onglet Analyse.' : 'Aucune statistique individuelle disponible pour ces équipes : les scénarios joueurs sont indisponibles.'}
      </div>
    );
  return (
    <div className="grid grid-2">
      {a.players.map((p) => {
        const ests = p.estimateIds.map((id) => byId.get(id)).filter((e): e is ProbabilityEstimate => !!e);
        return (
          <div className="card panel" key={p.playerId}>
            <div className="spread">
              <div>
                <h3 style={{ marginBottom: 2 }}>{p.name}</h3>
                <div className="small muted">
                  {p.teamSide === 'home' ? a.event.home.name : a.event.away.name}
                  {p.position ? ` · ${p.position}` : ''}
                </div>
              </div>
              <span className={`badge ${p.status === 'available' ? 'good' : p.status === 'doubtful' ? 'warn' : p.status === 'out' || p.status === 'suspended' ? 'bad' : ''}`}>
                {{ available: 'Disponible', out: 'Absent', doubtful: 'Incertain', suspended: 'Suspendu', unknown: 'Statut inconnu' }[p.status]}
              </span>
            </div>
            <div className="stat-tiles" style={{ margin: '10px 0' }}>
              <div>
                <div className="small muted">Forme récente</div>
                <strong>{p.formIndex === null ? '—' : `${p.formIndex}/100`}</strong>
              </div>
              <div>
                <div className="small muted">Matchup</div>
                <strong>{p.matchupIndex === null ? '—' : `${p.matchupIndex}/100`}</strong>
              </div>
              <div>
                <div className="small muted">Temps de jeu estimé</div>
                <strong>{p.expectedMinutes === null ? '—' : `${num(p.expectedMinutes, 0)} min`}</strong>
              </div>
              <div>
                <div className="small muted">Confiance données</div>
                <strong>{p.dataConfidence}/100</strong>
              </div>
            </div>
            <div className="kv small">
              {p.expectedVolume && [<div key="vk">{p.expectedVolume.label}</div>, <div key="vv">{num(p.expectedVolume.value)}</div>]}
              {p.metrics.flatMap((m) => [<div key={`${m.label}k`}>{m.label}</div>, <div key={`${m.label}v`}>{num(m.value)}{m.unit === '%' ? ' %' : ''}</div>])}
              <div>Échantillon</div>
              <div>
                {p.sample.games} matchs · {num(p.sample.minutes, 0)} min
              </div>
            </div>
            {ests.length > 0 && (
              <table className="data small" style={{ marginTop: 10 }}>
                <tbody>
                  {ests.map((e) => (
                    <tr key={e.id}>
                      <td>{e.label.replace(`${p.name} : `, '').replace(p.name, '')}</td>
                      <td className="r num">
                        <strong>{e.status === 'available' ? pct(e.probability) : 'indisponible'}</strong>
                      </td>
                      <td className="r">
                        <button className="btn ghost small" onClick={() => onExplain(e)}>
                          Explain
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        );
      })}
    </div>
  );
}

function DataTab({ a }: { a: AnalysisResponse }) {
  const d = a.dataReport;
  const comps: Array<[string, number]> = [
    ['Complétude', d.components.completeness],
    ['Fraîcheur', d.components.freshness],
    ['Taille d’échantillon', d.components.sampleSize],
    ['Cohérence', d.components.consistency],
    ['Fiabilité des sources', d.components.sourceReliability],
  ];
  return (
    <div className="grid grid-2">
      <div className="card panel">
        <h3>
          Qualité des données : <span className={`badge ${qualityClass(d.score)}`}>{d.score}/100</span>
        </h3>
        {comps.map(([k, v]) => (
          <div key={k} style={{ marginBottom: 10 }}>
            <div className="spread small">
              <span>{k}</span>
              <strong className="num">{v}</strong>
            </div>
            <div className="meter">
              <div style={{ width: `${v}%` }} />
            </div>
          </div>
        ))}
        <p className="small faint">Pondération : complétude 25 %, fraîcheur 20 %, échantillon 30 %, cohérence 10 %, sources 15 %.</p>
      </div>
      <div className="card panel">
        <h3>Données manquantes</h3>
        {d.missing.length ? (
          d.missing.map((m) => (
            <div className="risk" key={m.key}>
              <span className={`dot ${m.severity === 'critical' ? 'high' : m.severity === 'warning' ? 'medium' : 'low'}`} />
              <div>
                <div style={{ fontWeight: 600 }}>{m.label}</div>
                <div className="small muted">Impact : {m.affects.join(', ')}</div>
              </div>
            </div>
          ))
        ) : (
          <p className="muted">Aucune donnée attendue ne manque.</p>
        )}
      </div>
      <div className="card panel">
        <h3>Observations utilisées</h3>
        <div className="kv">
          {Object.entries(d.observations).flatMap(([k, v]) => [<div key={`${k}k`}>{k.replace(/_/g, ' ')}</div>, <div key={`${k}v`}>{v}</div>])}
          <div>Enregistrements exclus (incohérents)</div>
          <div>{d.excludedRecords}</div>
          <div>Dernière donnée</div>
          <div>{dateTime(d.latestDataAt)}</div>
        </div>
        {d.issues.length > 0 && (
          <details style={{ marginTop: 10 }}>
            <summary className="small">Détail des exclusions</summary>
            <ul className="steps small">
              {d.issues.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <div className="card panel">
        <h3>Sources</h3>
        {d.sourcesUsed.map((s) => (
          <div key={s.id} className="risk">
            <span className={`dot ${s.kind === 'synthetic' ? 'high' : 'low'}`} />
            <div>
              <div style={{ fontWeight: 600 }}>{s.name}</div>
              <div className="small muted">
                {s.kind} · fiabilité {Math.round(s.reliability * 100)} %{s.license ? ` · ${s.license}` : ''}
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="card panel" style={{ gridColumn: '1 / -1' }}>
        <h3>Pipeline du Probability Engine</h3>
        <div className="pipeline">
          {a.pipeline.map((p) => (
            <div className="st" key={p.id}>
              <span>{p.status === 'ok' ? '✅' : p.status === 'warning' ? '⚠️' : p.status === 'failed' ? '⛔' : '⏭️'}</span>
              <div>
                <strong>{p.label}</strong>
                <div className="small muted">{p.detail}</div>
              </div>
              <span className="small faint num">{p.ms} ms</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function OddsTab({ id }: { id: string }) {
  const [c, setC] = useState<OddsComparison | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api.odds(id).then(setC, (e) => setErr(e.message));
  }, [id]);
  if (err) return <div className="banner">{err}</div>;
  if (!c) return <p className="muted">Chargement…</p>;
  if (!c.available)
    return (
      <div className="card panel">
        <h3>Aucune cote disponible</h3>
        <p className="muted">{c.message}</p>
        <p className="small faint">SportIQ n’affiche jamais de cotes simulées. Connectez une source autorisée (ex. variable ODDS_API_KEY pour The Odds API) pour activer la comparaison.</p>
      </div>
    );
  return (
    <div className="grid">
      <div className="banner info">
        <span aria-hidden="true">ℹ️</span>
        <div>
          <strong>{c.message}</strong>
          <span className="small">{c.disclaimer}</span>
        </div>
      </div>
      {c.markets.map((m) => (
        <div className="card panel" key={m.key}>
          <div className="spread">
            <h3>
              {m.bookmaker} · {m.market}
              {m.line !== undefined ? ` ${m.line}` : ''}
            </h3>
            <div className="row small">
              {m.stale && <span className="badge warn">Cotes périmées</span>}
              <span className="muted">
                Capturées {relativeTime(m.capturedAt)} · marge {m.overround === null ? 'non calculable (marché incomplet)' : pct(m.overround)}
              </span>
            </div>
          </div>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Scénario</th>
                  <th className="r">Cote</th>
                  <th className="r">Prob. implicite</th>
                  <th className="r">Sans marge</th>
                  <th className="r">SportIQ</th>
                  <th className="r">Incertitude SportIQ</th>
                  <th className="r">Écart</th>
                </tr>
              </thead>
              <tbody>
                {m.selections.map((s) => (
                  <tr key={s.selection + (s.side ?? '')}>
                    <td>{s.label}</td>
                    <td className="r num">{num(s.odds)}</td>
                    <td className="r num">{pct(s.implied)}</td>
                    <td className="r num">{pct(s.fair)}</td>
                    <td className="r num">
                      <strong>{pct(s.model)}</strong>
                    </td>
                    <td className="r num">{s.modelInterval ? `${pct(s.modelInterval.low)} – ${pct(s.modelInterval.high)}` : '—'}</td>
                    <td className="r num">
                      {s.gapPP === null ? '—' : `${s.gapPP > 0 ? '+' : ''}${num(s.gapPP, 1)} pt`}
                      {s.withinUncertainty === true && <div className="small faint">dans l’incertitude</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}

function HistoryTab({ id, a }: { id: string; a: AnalysisResponse }) {
  const [h, setH] = useState<Awaited<ReturnType<typeof api.history>> | null>(null);
  useEffect(() => {
    api.history(id).then(setH);
  }, [id, a.computedAt]);
  return (
    <div className="grid">
      <div className="card panel">
        <h3>Enregistrement pré-match</h3>
        <p className="muted">
          {a.ledger.recorded > 0
            ? `${a.ledger.recorded} probabilités enregistrées dans le registre immuable lors de ce calcul.`
            : `Aucun nouvel enregistrement lors de ce calcul : ${a.ledger.reason ?? '—'}.`}
        </p>
        <p className="small faint">
          Les probabilités pré-match sont figées dans un registre en ajout seul (modification et suppression interdites, chaîne de hachage vérifiable). Elles sont comparées au résultat réel pour mesurer la calibration.
        </p>
      </div>
      {h && (
        <div className="card panel">
          <h3>Instantanés ({h.snapshots.length})</h3>
          {h.snapshots.length ? (
            <table className="data small">
              <thead>
                <tr>
                  <th>Instantané</th>
                  <th>Calculé</th>
                  <th className="r">Probabilités</th>
                  <th>Version</th>
                </tr>
              </thead>
              <tbody>
                {h.snapshots.map((s) => (
                  <tr key={s.snapshot_id}>
                    <td className="mono">{s.snapshot_id}</td>
                    <td>{dateTime(s.computed_at)}</td>
                    <td className="r">{s.n}</td>
                    <td>{s.model_version}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">Aucun instantané enregistré pour cet événement.</p>
          )}
        </div>
      )}
    </div>
  );
}
