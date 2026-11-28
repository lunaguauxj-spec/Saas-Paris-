import type { Factor } from '@sportiq/engine';

/** Barres divergentes : effet de chaque facteur sur la probabilité (points de pourcentage, par ablation). */
export function FactorBars({ factors, max }: { factors: Factor[]; max?: number }) {
  if (!factors.length) return <p className="muted small">Aucun facteur notable (effet inférieur à 0,05 point).</p>;
  const m = max ?? Math.max(...factors.map((f) => Math.abs(f.deltaPP)), 0.5);
  return (
    <div>
      {factors.map((f) => {
        const w = (50 * Math.abs(f.deltaPP)) / m;
        return (
          <div className="factor-row" key={f.id}>
            <div>
              <div style={{ fontWeight: 600 }}>{f.label}</div>
              <div className="small muted">{f.detail}</div>
            </div>
            <div className="factor-bar" aria-hidden="true">
              <div className="mid" />
              <div className={`b ${f.deltaPP >= 0 ? 'pos' : 'neg'}`} style={{ width: `${w}%` }} />
            </div>
            <div className="num" style={{ textAlign: 'right', fontWeight: 700 }}>
              {f.deltaPP > 0 ? '+' : '−'}
              {Math.abs(f.deltaPP).toFixed(1).replace('.', ',')} pt
            </div>
          </div>
        );
      })}
    </div>
  );
}
