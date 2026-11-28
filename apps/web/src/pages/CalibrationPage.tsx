import { useEffect, useState } from 'react';
import type { CalibrationReport } from '@sportiq/engine';
import { api, type CalibrationResponse } from '../lib/api';
import { CATEGORY_LABEL, SPORT_LABEL, dateTime, num, pct } from '../lib/format';
import { ReliabilityChart } from '../components/ReliabilityChart';

function Breakdown({ title, data, labels }: { title: string; data: Record<string, CalibrationReport>; labels?: Record<string, string> }) {
  const rows = Object.entries(data).sort((a, b) => b[1].n - a[1].n);
  if (!rows.length) return null;
  return (
    <div className="card panel">
      <h3>{title}</h3>
      <div className="table-wrap">
        <table className="data small">
          <thead>
            <tr>
              <th>Groupe</th>
              <th className="r">n</th>
              <th className="r">Brier</th>
              <th className="r">Skill</th>
              <th className="r">Log-loss</th>
              <th className="r">ECE</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([k, r]) => (
              <tr key={k}>
                <td>
                  {labels?.[k] ?? k}
                  {!r.sufficient && <span className="faint"> (échantillon faible)</span>}
                </td>
                <td className="r">{r.n}</td>
                <td className="r">{num(r.brier, 4)}</td>
                <td className="r">{num(r.brierSkill, 3)}</td>
                <td className="r">{num(r.logLoss, 3)}</td>
                <td className="r">{pct(r.ece)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function CalibrationPage() {
  const [kind, setKind] = useState<'prematch' | 'backtest'>('prematch');
  const [sport, setSport] = useState('');
  const [c, setC] = useState<CalibrationResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setC(null);
    api.calibration({ kind, sport: sport || undefined }).then(setC, (e) => setErr(e.message));
  }, [kind, sport]);
  const o = c?.overall;
  return (
    <>
      <div className="hero" style={{ marginBottom: 14 }}>
        <div>
          <h1>Calibration et historique</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            Les probabilités de 60 %, 70 % ou 80 % se réalisent-elles réellement à ces fréquences ? Les prévisions erronées ne sont jamais supprimées ni modifiées.
          </p>
        </div>
      </div>
      <div className="row" style={{ marginBottom: 14 }}>
        <button className={`chip ${kind === 'prematch' ? 'on' : ''}`} onClick={() => setKind('prematch')}>
          Prévisions pré-match (registre)
        </button>
        <button className={`chip ${kind === 'backtest' ? 'on' : ''}`} onClick={() => setKind('backtest')}>
          Backtest walk-forward
        </button>
        <span style={{ width: 12 }} />
        {['', 'football', 'tennis', 'basketball', 'hockey'].map((s) => (
          <button key={s || 'all'} className={`chip ${sport === s ? 'on' : ''}`} onClick={() => setSport(s)}>
            {s ? SPORT_LABEL[s] : 'Tous'}
          </button>
        ))}
      </div>
      {err && <div className="banner">{err}</div>}
      {c?.synthetic && (
        <div className="banner synthetic">
          <span aria-hidden="true">⚠️</span>
          <div>
            <strong>Backtest sur données synthétiques</strong>
            <span className="small">Ce backtest valide la mécanique du moteur sur des données simulées ; il ne mesure pas la performance réelle.</span>
          </div>
        </div>
      )}
      {c && o && (
        <>
          {o.n === 0 ? (
            <div className="card panel">
              <h3>Pas encore de prévision résolue</h3>
              <p className="muted">
                {kind === 'prematch'
                  ? `Les probabilités pré-match sont enregistrées avant chaque événement puis comparées au résultat réel. ${c.pendingResolution} prévision(s) en attente de résultat.`
                  : 'Lancez un backtest : npm run cli -w @sportiq/api -- backtest football "Premier League"'}
              </p>
            </div>
          ) : (
            <>
              <div className="stat-tiles" style={{ marginBottom: 14 }}>
                <div className="card tile">
                  <div className="k">Prévisions résolues</div>
                  <div className="v num">{o.n}</div>
                  <div className="small faint">{kind === 'prematch' ? `${c.pendingResolution} en attente` : `${c.runs.length} run(s)`}</div>
                </div>
                <div className="card tile">
                  <div className="k">Score de Brier</div>
                  <div className="v num">{num(o.brier, 4)}</div>
                  <div className="small faint">référence {num(o.brierReference, 4)}</div>
                </div>
                <div className="card tile">
                  <div className="k">Brier skill score</div>
                  <div className="v num">{num(o.brierSkill, 3)}</div>
                  <div className="small faint">&gt; 0 = mieux que la fréquence de base</div>
                </div>
                <div className="card tile">
                  <div className="k">Erreur de calibration (ECE)</div>
                  <div className="v num">{pct(o.ece)}</div>
                  <div className="small faint">écart max {pct(o.mce)}</div>
                </div>
                <div className="card tile">
                  <div className="k">Log-loss</div>
                  <div className="v num">{num(o.logLoss, 3)}</div>
                  <div className="small faint">finesse {pct(o.sharpness)}</div>
                </div>
              </div>
              {!o.sufficient && <div className="banner">Échantillon encore faible ({o.n} prévisions) : la calibration est indicative.</div>}
              <div className="grid grid-2">
                <div className="card panel">
                  <h3>Diagramme de fiabilité</h3>
                  <ReliabilityChart
                    series={[
                      { name: 'SportIQ', color: 'var(--series-1)', report: c.marketBenchmark ? c.marketBenchmark.model : o },
                      ...(c.marketBenchmark ? [{ name: 'Marché (cotes historiques sans marge)', color: 'var(--series-2)', report: c.marketBenchmark.market }] : []),
                    ]}
                  />
                  {c.marketBenchmark && (
                    <p className="small muted">
                      Sur {c.marketBenchmark.n} prévisions disposant de cotes historiques : Brier SportIQ {num(c.marketBenchmark.model.brier, 4)} vs marché {num(c.marketBenchmark.market.brier, 4)} (plus bas = meilleur).
                    </p>
                  )}
                </div>
                <div className="card panel">
                  <h3>Prévisions récentes (y compris erronées)</h3>
                  <div className="table-wrap" style={{ maxHeight: 420, overflowY: 'auto' }}>
                    <table className="data small">
                      <thead>
                        <tr>
                          <th>Scénario</th>
                          <th>Date</th>
                          <th className="r">Prévu</th>
                          <th className="r">Réel</th>
                          <th className="r">Erreur</th>
                        </tr>
                      </thead>
                      <tbody>
                        {c.recent.map((r, i) => (
                          <tr key={i}>
                            <td>{r.label}</td>
                            <td>{dateTime(r.eventStart)}</td>
                            <td className="r num">{pct(r.probability)}</td>
                            <td className="r">{r.outcome ? '✔ réalisé' : '✘ non'}</td>
                            <td className="r num">{num(r.error, 2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
              <div className="grid grid-2" style={{ marginTop: 14 }}>
                <Breakdown title="Par sport" data={c.bySport} labels={SPORT_LABEL} />
                <Breakdown title="Par catégorie de marché" data={c.byCategory} labels={CATEGORY_LABEL} />
                <Breakdown title="Par marché" data={c.byMarket} />
                <Breakdown title="Par modèle" data={c.byModel} />
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}
