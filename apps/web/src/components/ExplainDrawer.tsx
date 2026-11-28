import { useEffect, useState } from 'react';
import { api, type ProbabilityExplanation, type ScenarioSpec } from '../lib/api';
import { dateTime, pct, qualityClass, relativeTime } from '../lib/format';
import { FactorBars } from './FactorBars';
import { ProbabilityBar, uncertaintyLabel } from './ProbabilityCard';

/** « Pourquoi X % ? » — explication détaillée produite par le moteur (pas par un LLM). */
export function ExplainDrawer({ eventId, spec, onClose }: { eventId: string; spec: ScenarioSpec; onClose: () => void }) {
  const [ex, setEx] = useState<ProbabilityExplanation | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setEx(null);
    api.explain(eventId, spec).then(setEx, (e) => setErr(String(e.message)));
    const onKey = (k: KeyboardEvent) => k.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [eventId, JSON.stringify(spec)]);
  const e = ex?.estimate;
  const ok = e?.status === 'available' && e.probability !== undefined;
  const maxF = ex ? Math.max(0.5, ...[...ex.favourable, ...ex.unfavourable].map((f) => Math.abs(f.deltaPP))) : 1;
  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Explication de la probabilité">
        <div className="spread">
          <span className="badge">Explication du modèle</span>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer">
            ✕
          </button>
        </div>
        {err && <div className="banner">{err}</div>}
        {!ex && !err && <p className="muted">Calcul de l’explication…</p>}
        {ex && e && (
          <>
            <h2 style={{ marginTop: 12 }}>{e.label}</h2>
            {ok ? (
              <>
                <div className="row" style={{ alignItems: 'baseline', marginTop: 10 }}>
                  <span style={{ fontSize: 40, fontWeight: 800, letterSpacing: '-0.02em' }} className="num">
                    {pct(e.probability)}
                  </span>
                  <span className="muted">probabilité estimée</span>
                </div>
                <ProbabilityBar p={e.probability!} interval={e.interval} />
                <div className="kv" style={{ marginTop: 14 }}>
                  <div>Intervalle d’incertitude ({Math.round((e.interval?.level ?? 0.9) * 100)} %)</div>
                  <div>{e.interval ? `${pct(e.interval.low)} – ${pct(e.interval.high)}` : 'non estimé'}</div>
                  <div>Niveau d’incertitude</div>
                  <div>{uncertaintyLabel(e).text}</div>
                  <div>Qualité des données</div>
                  <div>
                    <span className={`badge ${qualityClass(e.dataQuality)}`}>{e.dataQuality}/100</span>
                  </div>
                  <div>Confiance du modèle</div>
                  <div>
                    {e.confidence.level} ({e.confidence.score}/100)
                  </div>
                  <div>Observations utilisées</div>
                  <div>{e.observations}</div>
                  <div>Date de calcul</div>
                  <div>{dateTime(e.computedAt)}</div>
                  <div>Dernière actualisation des données</div>
                  <div>{relativeTime(e.dataAsOf)}</div>
                  <div>Modèle</div>
                  <div className="small">
                    {e.modelId} v{e.modelVersion}
                  </div>
                </div>
              </>
            ) : (
              <div className="banner" style={{ marginTop: 12 }}>
                <div>
                  <strong>Probabilité indisponible — données insuffisantes pour une estimation fiable.</strong>
                  <span className="small muted">{e.unavailableReason?.replace('Probabilité indisponible — données insuffisantes pour une estimation fiable.', '')}</span>
                </div>
              </div>
            )}
            <div className="section">
              <h4>Résumé</h4>
              <p>{ex.summary}</p>
              <p className="muted">{ex.interpretation}</p>
            </div>
            {ok && (
              <>
                <div className="section">
                  <h4>Facteurs ayant augmenté l’estimation</h4>
                  <FactorBars factors={ex.favourable} max={maxF} />
                </div>
                <div className="section">
                  <h4>Facteurs ayant diminué l’estimation</h4>
                  <FactorBars factors={ex.unfavourable} max={maxF} />
                </div>
                <p className="small faint">
                  Effet mesuré par ablation : chaque composante du modèle est remplacée par sa valeur neutre (moyenne de la compétition) et la probabilité recalculée.
                </p>
                <div className="section">
                  <h4>Facteurs de risque</h4>
                  {ex.risks.length ? (
                    ex.risks.map((r) => (
                      <div className="risk" key={r.id}>
                        <span className={`dot ${r.severity}`} aria-label={`sévérité ${r.severity}`} />
                        <div>
                          <div style={{ fontWeight: 600 }}>
                            {r.label} <span className="small faint">({r.severity === 'high' ? 'élevé' : r.severity === 'medium' ? 'moyen' : 'faible'})</span>
                          </div>
                          <div className="small muted">{r.detail}</div>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="muted small">Aucun risque spécifique signalé.</p>
                  )}
                </div>
                <div className="section">
                  <h4>Entrées du modèle</h4>
                  <div className="kv">
                    {ex.inputs.flatMap((i) => [<div key={`${i.label}-k`}>{i.label}</div>, <div key={`${i.label}-v`}>{i.value}</div>])}
                  </div>
                </div>
                <div className="section">
                  <h4>Méthodologie et étapes de calcul</h4>
                  <ol className="steps">
                    {ex.steps.map((s, i) => (
                      <li key={i}>{s.replace(/^\d+\.\s*/, '')}</li>
                    ))}
                  </ol>
                </div>
              </>
            )}
            {ex.dataQuality.missing.length > 0 && (
              <div className="section">
                <h4>Données manquantes pour cet événement</h4>
                <ul className="steps">
                  {ex.dataQuality.missing.map((m) => (
                    <li key={m.key}>
                      {m.label} <span className="faint small">— {m.affects.join(', ')}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {ex.model && (
              <div className="section">
                <h4>Hypothèses du modèle</h4>
                <ul className="steps">
                  {ex.model.assumptions.map((a, i) => (
                    <li key={i} className="small">
                      {a}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </aside>
    </>
  );
}
