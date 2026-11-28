import { useState } from 'react';
import type { CalibrationReport, ReliabilityBin } from '@sportiq/engine';
import { pct } from '../lib/format';

interface Series {
  name: string;
  color: string;
  report: CalibrationReport;
}

interface Tip {
  x: number;
  y: number;
  series: string;
  bin: ReliabilityBin;
}

/**
 * Diagramme de fiabilité : fréquence observée en fonction de la probabilité prévue, par tranche
 * de 10 points. Les points sur la diagonale indiquent des probabilités bien calibrées.
 * Barres d'erreur : intervalle de Wilson à 90 %. Histogramme : nombre de prévisions par tranche.
 */
export function ReliabilityChart({ series, height = 380 }: { series: Series[]; height?: number }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const [table, setTable] = useState(false);
  const W = 560;
  const H = height;
  const m = { l: 58, r: 16, t: 14, b: 8 };
  const histH = 56;
  // zone du diagramme, puis graduations + titre de l'axe X, puis histogramme
  const plotH = H - m.t - m.b - histH - 64;
  const plotW = W - m.l - m.r;
  const x = (p: number) => m.l + p * plotW;
  const y = (p: number) => m.t + (1 - p) * plotH;
  const maxN = Math.max(1, ...series.flatMap((s) => s.report.bins.map((b) => b.n)));
  const r = (n: number) => 4 + 6 * Math.sqrt(n / maxN);
  const ticks = [0, 0.2, 0.4, 0.6, 0.8, 1];
  const histTop = m.t + plotH + 60;
  const binW = plotW / 10;
  const barW = Math.min(24, (binW - 6) / series.length);
  return (
    <div>
      <div className="spread" style={{ marginBottom: 8 }}>
        {series.length > 1 ? (
          <div className="legend">
            {series.map((s) => (
              <span key={s.name}>
                <i style={{ background: s.color }} />
                {s.name}
              </span>
            ))}
            <span>
              <i style={{ background: 'transparent', border: '1px solid var(--axis)', borderRadius: 0, height: 1, width: 14 }} />
              Calibration parfaite
            </span>
          </div>
        ) : (
          <span className="small muted">Diagonale = calibration parfaite · taille du point = nombre de prévisions</span>
        )}
        <button className="btn ghost small" onClick={() => setTable((t) => !t)}>
          {table ? 'Voir le graphique' : 'Voir le tableau'}
        </button>
      </div>
      {table ? (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Tranche</th>
                {series.map((s) => (
                  <th key={s.name} className="r" colSpan={3}>
                    {s.name}
                  </th>
                ))}
              </tr>
              <tr>
                <th />
                {series.flatMap((s) => [
                  <th key={`${s.name}n`} className="r">
                    n
                  </th>,
                  <th key={`${s.name}p`} className="r">
                    Prévu
                  </th>,
                  <th key={`${s.name}o`} className="r">
                    Observé (IC 90 %)
                  </th>,
                ])}
              </tr>
            </thead>
            <tbody>
              {series[0].report.bins.map((b, i) => (
                <tr key={i}>
                  <td>
                    {Math.round(b.lo * 100)}–{Math.round(b.hi * 100)} %
                  </td>
                  {series.flatMap((s) => {
                    const bb = s.report.bins[i];
                    return [
                      <td key={`${s.name}n`} className="r">
                        {bb.n}
                      </td>,
                      <td key={`${s.name}p`} className="r">
                        {bb.n ? pct(bb.meanPredicted) : '—'}
                      </td>,
                      <td key={`${s.name}o`} className="r">
                        {bb.n ? `${pct(bb.observedFrequency)} (${pct(bb.ciLow, 0)}–${pct(bb.ciHigh, 0)})` : '—'}
                      </td>,
                    ];
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Diagramme de fiabilité des probabilités" onMouseLeave={() => setTip(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} stroke="var(--grid)" strokeWidth={1} />
              <text x={m.l - 8} y={y(t) + 4} textAnchor="end">
                {Math.round(t * 100)} %
              </text>
              <text x={x(t)} y={m.t + plotH + 14} textAnchor="middle">
                {Math.round(t * 100)} %
              </text>
            </g>
          ))}
          <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke="var(--axis)" strokeWidth={1} />
          <text x={14} y={m.t + plotH / 2} transform={`rotate(-90 14 ${m.t + plotH / 2})`} textAnchor="middle">
            Fréquence observée
          </text>
          {series.map((s) =>
            s.report.bins
              .filter((b) => b.n > 0)
              .map((b) => (
                <g key={`${s.name}-${b.lo}`}>
                  <line x1={x(b.meanPredicted)} x2={x(b.meanPredicted)} y1={y(b.ciLow)} y2={y(b.ciHigh)} stroke={s.color} strokeWidth={2} strokeLinecap="round" opacity={0.55} />
                  <circle cx={x(b.meanPredicted)} cy={y(b.observedFrequency)} r={r(b.n)} fill={s.color} stroke="var(--surface)" strokeWidth={2} />
                  <circle
                    cx={x(b.meanPredicted)}
                    cy={y(b.observedFrequency)}
                    r={Math.max(12, r(b.n) + 4)}
                    fill="transparent"
                    tabIndex={0}
                    onMouseMove={(ev) => setTip({ x: ev.clientX, y: ev.clientY, series: s.name, bin: b })}
                    onFocus={(ev) => {
                      const rc = (ev.target as SVGCircleElement).getBoundingClientRect();
                      setTip({ x: rc.right, y: rc.top, series: s.name, bin: b });
                    }}
                    onBlur={() => setTip(null)}
                  >
                    <title>{`${s.name} : prévu ${pct(b.meanPredicted)}, observé ${pct(b.observedFrequency)} sur ${b.n} prévisions`}</title>
                  </circle>
                </g>
              )),
          )}
          <text x={m.l + plotW / 2} y={m.t + plotH + 32} textAnchor="middle">
            Probabilité prévue
          </text>
          {/* Histogramme des prévisions (finesse) */}
          <text x={m.l} y={histTop - 8} textAnchor="start">
            Nombre de prévisions par tranche
          </text>
          <line x1={m.l} x2={W - m.r} y1={histTop + histH} y2={histTop + histH} stroke="var(--axis)" strokeWidth={1} />
          {series.map((s, si) =>
            s.report.bins.map((b, i) => {
              if (!b.n) return null;
              const h = Math.max(2, (histH * b.n) / maxN);
              const bx = m.l + i * binW + (binW - barW * series.length) / 2 + si * barW;
              return (
                <path
                  key={`${s.name}-h${i}`}
                  d={`M${bx},${histTop + histH} v${-(h - 4)} q0,-4 4,-4 h${barW - 10} q4,0 4,4 v${h - 4} z`}
                  fill={s.color}
                  opacity={0.85}
                >
                  <title>{`${s.name} : ${b.n} prévisions entre ${Math.round(b.lo * 100)} et ${Math.round(b.hi * 100)} %`}</title>
                </path>
              );
            }),
          )}

        </svg>
      )}
      {tip && (
        <div className="tooltip" style={{ left: tip.x + 12, top: tip.y - 10 }}>
          <div>
            <b className="num">{pct(tip.bin.observedFrequency)}</b> observé
          </div>
          <div className="num">prévu en moyenne {pct(tip.bin.meanPredicted)}</div>
          <div className="num muted">
            IC 90 % : {pct(tip.bin.ciLow, 0)} – {pct(tip.bin.ciHigh, 0)} · {tip.bin.n} prévisions
          </div>
          <div className="muted small">{tip.series}</div>
        </div>
      )}
    </div>
  );
}
