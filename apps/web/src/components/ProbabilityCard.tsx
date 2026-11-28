import type { ProbabilityEstimate } from '../lib/api';
import { CATEGORY_LABEL, pct, qualityClass, relativeTime } from '../lib/format';

export function ProbabilityBar({ p, interval }: { p: number; interval?: { low: number; high: number } }) {
  return (
    <div className="pbar" role="img" aria-label={`Probabilité ${pct(p)}${interval ? `, intervalle ${pct(interval.low)} à ${pct(interval.high)}` : ''}`}>
      {interval && <div className="interval" style={{ left: `${100 * interval.low}%`, width: `${100 * Math.max(0.004, interval.high - interval.low)}%` }} />}
      <div className="fill" style={{ width: `${Math.max(0.6, 100 * p)}%` }} />
    </div>
  );
}

export function uncertaintyLabel(e: ProbabilityEstimate): { text: string; cls: 'good' | 'warn' | 'bad' } {
  if (!e.interval) return { text: 'Incertitude non estimée', cls: 'warn' };
  const w = e.interval.high - e.interval.low;
  if (w < 0.08) return { text: 'Incertitude faible', cls: 'good' };
  if (w < 0.18) return { text: 'Incertitude modérée', cls: 'warn' };
  return { text: 'Incertitude élevée', cls: 'bad' };
}

export function ProbabilityCard({
  e,
  onExplain,
  selected,
  onToggle,
}: {
  e: ProbabilityEstimate;
  onExplain: (e: ProbabilityEstimate) => void;
  selected?: boolean;
  onToggle?: (e: ProbabilityEstimate) => void;
}) {
  const available = e.status === 'available' && e.probability !== undefined;
  const u = uncertaintyLabel(e);
  return (
    <article className={`card pcard ${available ? '' : 'unavail'} ${selected ? 'selected' : ''}`}>
      <div className="spread">
        <span className="badge">{CATEGORY_LABEL[e.category] ?? e.category}</span>
        {available && <span className={`badge ${e.confidence.level === 'élevée' ? 'good' : e.confidence.level === 'moyenne' ? 'warn' : 'bad'}`}>Confiance {e.confidence.level}</span>}
      </div>
      <div className="label">{e.label}</div>
      {available ? (
        <>
          <div className="big num">
            {(100 * e.probability!).toFixed(1).replace('.', ',')}
            <small>%</small>
          </div>
          <ProbabilityBar p={e.probability!} interval={e.interval} />
          <div className="meta">
            {e.interval && (
              <span className="num">
                Intervalle {Math.round(e.interval.level * 100)} % : {pct(e.interval.low)} – {pct(e.interval.high)}
              </span>
            )}
          </div>
          <div className="meta">
            <span className={`badge ${u.cls}`}>{u.text}</span>
            <span className={`badge ${qualityClass(e.dataQuality)}`}>Données {e.dataQuality}/100</span>
            <span className="badge">{e.observations} obs.</span>
          </div>
        </>
      ) : (
        <div className="big">{e.unavailableReason?.split('. ')[0] ?? 'Probabilité indisponible'}</div>
      )}
      <div className="foot">
        {onToggle && available ? (
          <label className="check">
            <input type="checkbox" checked={!!selected} onChange={() => onToggle(e)} /> Comparer
          </label>
        ) : (
          <span className="small faint">{relativeTime(e.computedAt)}</span>
        )}
        <button className="btn ghost" onClick={() => onExplain(e)} aria-label={`Expliquer : ${e.label}`}>
          {available ? `Pourquoi ${(100 * e.probability!).toFixed(1).replace('.', ',')} % ?` : 'Explain'}
        </button>
      </div>
    </article>
  );
}
