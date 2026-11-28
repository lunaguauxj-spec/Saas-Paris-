import { useMemo, useState } from 'react';
import type { FilterGroup } from '@sportiq/engine';
import type { AnalysisResponse, ProbabilityEstimate } from '../lib/api';
import { CATEGORY_LABEL, GROUP_LABEL, pct, qualityClass } from '../lib/format';
import { ProbabilityBar, ProbabilityCard } from '../components/ProbabilityCard';
import { ScenarioBuilder } from '../components/ScenarioBuilder';

type Sort = 'default' | 'probability' | 'confidence' | 'category' | 'uncertainty';

export function ProbabilitiesTab({ analysis, onExplain }: { analysis: AnalysisResponse; onExplain: (e: ProbabilityEstimate) => void }) {
  const [group, setGroup] = useState<FilterGroup | 'all'>('all');
  const [category, setCategory] = useState<string>('');
  const [sort, setSort] = useState<Sort>('default');
  const [search, setSearch] = useState('');
  const [showUnavailable, setShowUnavailable] = useState(true);
  const [custom, setCustom] = useState<ProbabilityEstimate[]>([]);
  const [compare, setCompare] = useState<ProbabilityEstimate[]>([]);
  const all = useMemo(() => {
    const seen = new Set(analysis.estimates.map((e) => e.id));
    return [...custom.filter((c) => !seen.has(c.id)), ...analysis.estimates];
  }, [analysis.estimates, custom]);
  const categories = useMemo(() => [...new Set(all.map((e) => e.category))], [all]);
  const list = useMemo(() => {
    let l = all;
    if (group !== 'all') l = l.filter((e) => e.groups.includes(group));
    if (category) l = l.filter((e) => e.category === category);
    if (!showUnavailable) l = l.filter((e) => e.status === 'available');
    if (search) {
      const s = search.toLowerCase();
      l = l.filter((e) => e.label.toLowerCase().includes(s));
    }
    const p = (e: ProbabilityEstimate) => (e.status === 'available' ? e.probability! : -1);
    if (sort === 'probability') l = [...l].sort((a, b) => p(b) - p(a));
    if (sort === 'confidence') l = [...l].sort((a, b) => b.confidence.score - a.confidence.score);
    if (sort === 'category') l = [...l].sort((a, b) => a.category.localeCompare(b.category));
    if (sort === 'uncertainty') l = [...l].sort((a, b) => (a.interval ? a.interval.high - a.interval.low : 9) - (b.interval ? b.interval.high - b.interval.low : 9));
    return l;
  }, [all, group, category, sort, search, showUnavailable]);
  const available = all.filter((e) => e.status === 'available').length;
  const toggle = (e: ProbabilityEstimate) => setCompare((c) => (c.some((x) => x.id === e.id) ? c.filter((x) => x.id !== e.id) : c.length >= 6 ? c : [...c, e]));
  const groups: Array<FilterGroup | 'all'> = ['all', 'teams', 'players', 'totals', 'handicap', 'scenarios', 'individual'];
  return (
    <>
      <ScenarioBuilder
        analysis={analysis}
        onResult={(e) => {
          setCustom((c) => [e, ...c.filter((x) => x.id !== e.id)]);
          setGroup('all');
          setCategory('');
          setSearch('');
          setSort('default');
        }}
      />
      <div className="sticky-filters">
        <div className="row" style={{ marginTop: 12 }}>
          {groups.map((g) => (
            <button key={g} className={`chip ${group === g ? 'on' : ''}`} onClick={() => setGroup(g)}>
              {GROUP_LABEL[g]}
              <span className="faint">{g === 'all' ? all.length : all.filter((e) => e.groups.includes(g as FilterGroup)).length}</span>
            </button>
          ))}
        </div>
        <div className="row" style={{ marginTop: 8 }}>
          <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Type de scénario">
            <option value="">Tous les types de scénario</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c] ?? c}
              </option>
            ))}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Trier">
            <option value="default">Ordre du modèle</option>
            <option value="probability">Probabilité décroissante</option>
            <option value="confidence">Confiance décroissante</option>
            <option value="uncertainty">Incertitude croissante</option>
            <option value="category">Type de scénario</option>
          </select>
          <input placeholder="Filtrer les scénarios…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Filtrer" />
          <label className="check">
            <input type="checkbox" checked={showUnavailable} onChange={(e) => setShowUnavailable(e.target.checked)} /> Afficher les indisponibles
          </label>
          <span className="small muted" style={{ marginLeft: 'auto' }}>
            {available}/{all.length} scénarios calculables · {list.length} affiché(s)
          </span>
        </div>
      </div>
      {list.length ? (
        <div className="grid grid-cards">
          {list.map((e) => (
            <ProbabilityCard key={e.id} e={e} onExplain={onExplain} selected={compare.some((c) => c.id === e.id)} onToggle={toggle} />
          ))}
        </div>
      ) : (
        <div className="card empty">Aucun scénario pour ce filtre.</div>
      )}
      {compare.length > 0 && (
        <div className="card compare-bar">
          <div className="spread" style={{ marginBottom: 8 }}>
            <strong>Comparaison ({compare.length}/6)</strong>
            <button className="btn ghost" onClick={() => setCompare([])}>
              Effacer
            </button>
          </div>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Scénario</th>
                  <th style={{ width: '30%' }}>Probabilité</th>
                  <th className="r">Intervalle</th>
                  <th className="r">Qualité</th>
                  <th className="r">Confiance</th>
                </tr>
              </thead>
              <tbody>
                {[...compare].sort((a, b) => (b.probability ?? 0) - (a.probability ?? 0)).map((e) => (
                  <tr key={e.id}>
                    <td>{e.label}</td>
                    <td>
                      <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                        <strong className="num" style={{ width: 56 }}>
                          {pct(e.probability)}
                        </strong>
                        <div style={{ flex: 1 }}>
                          <ProbabilityBar p={e.probability ?? 0} interval={e.interval} />
                        </div>
                      </div>
                    </td>
                    <td className="r num">{e.interval ? `${pct(e.interval.low)} – ${pct(e.interval.high)}` : '—'}</td>
                    <td className="r">
                      <span className={`badge ${qualityClass(e.dataQuality)}`}>{e.dataQuality}</span>
                    </td>
                    <td className="r">{e.confidence.level}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {compare.length >= 2 && compare[0].probability !== undefined && compare[1].probability !== undefined && (
            <p className="small muted" style={{ margin: '8px 0 0' }}>
              Écart entre « {compare[0].label} » et « {compare[1].label} » : {(100 * Math.abs(compare[0].probability - compare[1].probability)).toFixed(1).replace('.', ',')} points.
            </p>
          )}
        </div>
      )}
    </>
  );
}
