import { ResponsibleGambling } from '../components/Legal';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FilterGroup } from '@sportiq/engine';
import { api, ApiError, type AnalysisResult, type EventPreview, type OddsComparison, type ProbabilityEstimate, type ScenarioSpec, type ShapedAnalysis } from '../lib/api';
import { useAuth } from '../lib/auth';
import { href } from '../lib/router';
import { CATEGORY_LABEL, GROUP_LABEL, SPORT_LABEL, capitalize, dateLong, dateTime, num, pct, qualityClass, relativeTime } from '../lib/format';
import { ExplainDrawer } from '../components/ExplainDrawer';
import { ProbabilityBar, ProbabilityCard } from '../components/ProbabilityCard';
import { ScenarioBuilder } from '../components/ScenarioBuilder';
import { ChatView } from '../components/ChatView';
import { ErrorBanner, FavoriteStar, IntelligenceBlock, Locked, QuotaCard, Skeleton, SyntheticNotice, TeamBadge, UpgradePrompt } from '../components/ui';
import { IArrowRight, IRefresh, ISpark, SPORT_ICONS } from '../components/Icons';

const TABS = [
  ['overview', 'Overview'],
  ['probabilities', 'Probabilities'],
  ['statistics', 'Statistics'],
  ['h2h', 'Head-to-Head'],
  ['players', 'Players'],
  ['matchups', 'Matchups'],
  ['ai', 'AI Analysis'],
] as const;
type Tab = (typeof TABS)[number][0];

export function MatchPage({ id, tab }: { id: string; tab?: string }) {
  const { me, refresh } = useAuth();
  const [preview, setPreview] = useState<EventPreview | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<ApiError | Error | null>(null);
  const [running, setRunning] = useState(false);
  const [explain, setExplain] = useState<ScenarioSpec | null>(null);
  const current = (TABS.find(([k]) => k === tab)?.[0] ?? 'overview') as Tab;
  const latest = useRef(id);

  const run = async (refreshAnalysis = false) => {
    const requested = id;
    setRunning(true);
    setError(null);
    try {
      const r = await api.analysis(id, refreshAnalysis);
      if (latest.current !== requested) return;
      setResult(r);
      refresh();
    } catch (e) {
      if (latest.current === requested) setError(e as Error);
    } finally {
      if (latest.current === requested) setRunning(false);
    }
  };

  useEffect(() => {
    latest.current = id;
    setPreview(null);
    setResult(null);
    setError(null);
    setExplain(null);
    api.event(id).then(
      (p) => {
        if (latest.current !== id) return;
        setPreview(p);
        // Analyse automatique si elle ne consomme pas de crédit quotidien (déjà débloquée, ou offre sans quota)
        if (p.canAnalyze && (p.unlockedToday || !p.requiresCredit)) run();
      },
      (e) => latest.current === id && setError(e),
    );
  }, [id]);

  if (error && !preview) return <ErrorBanner error={error} />;
  if (!preview || !me) return <Skeleton h={160} n={3} />;
  const ev = preview.event;
  const a = result?.analysis;
  const Icon = SPORT_ICONS[ev.sport];
  const quota = error instanceof ApiError && error.code === 'quota_exceeded';
  // Quota Starter déjà épuisé (valeur calculée par le serveur) : on affiche directement l’invitation Pro
  const exhausted = preview.requiresCredit && !preview.unlockedToday && me.usage.analyses.limit !== null && (me.usage.analyses.remaining ?? 0) === 0;
  return (
    <>
      <a className="small muted" href={href(ev.sport)}>
        ← {SPORT_LABEL[ev.sport]}
      </a>
      <header className="card pad" style={{ marginTop: 12 }}>
        <div className="spread" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div>
            <div className="match-meta">
              <Icon size={15} /> {ev.competition} · {capitalize(dateLong(ev.startTime))}
              {ev.surface ? ` · ${ev.surface}` : ''}
            </div>
            <div className="row" style={{ gap: 14, marginTop: 12 }}>
              <span className="team" style={{ fontSize: 22 }}>
                <TeamBadge name={ev.home.name} /> {ev.home.name}
              </span>
              <span className="faint">vs</span>
              <span className="team" style={{ fontSize: 22 }}>
                <TeamBadge name={ev.away.name} /> {ev.away.name}
              </span>
              {ev.status === 'live' && <span className="badge live">Live {ev.live?.homeScore ?? ''}–{ev.live?.awayScore ?? ''}</span>}
              {ev.result && (
                <span className="badge">
                  Terminé {ev.result.homeScore}–{ev.result.awayScore}
                </span>
              )}
            </div>
          </div>
          <div className="row">
            <FavoriteStar kind="event" refId={ev.id} label={`${ev.home.name} – ${ev.away.name}`} sport={ev.sport} initial={preview.favorite} />
            {a && (
              <button className="btn sm" onClick={() => run(true)} disabled={running} aria-label="Actualiser l’analyse">
                {running ? <span className="spinner" /> : <IRefresh size={15} />} Actualiser
              </button>
            )}
          </div>
        </div>
        {a && (
          <div className="row" style={{ marginTop: 16, justifyContent: 'space-between' }}>
            <IntelligenceBlock s={a.intelligenceScore} />
            <span className="xs faint">
              Calcul {relativeTime(a.computedAt)} · données jusqu’au {dateTime(a.dataReport.latestDataAt)} · {a.model ? `${a.model.id} v${a.model.version}` : 'aucun modèle'}
            </span>
          </div>
        )}
      </header>
      {ev.sourceId === 'synthetic' && <div style={{ marginTop: 14 }}><SyntheticNotice /></div>}

      {!a && (
        <div style={{ marginTop: 18 }} className="stack">
          {error && !quota && <ErrorBanner error={error} />}
          {!preview.canAnalyze && <UpgradePrompt title="Choisissez une offre pour analyser ce match" reason="L’analyse complète est incluse dans toutes les offres SportIQ." cta="Voir les offres" />}
          {preview.canAnalyze && (quota || exhausted) && (
            <>
              <UpgradePrompt
                reason={quota ? error.message : `Vous avez utilisé vos ${me.usage.analyses.limit} analyses gratuites de votre abonnement Starter pour aujourd’hui.`}
                title="Passez à SportIQ Pro"
              />
              <QuotaCard usage={me.usage} />
            </>
          )}
          {preview.canAnalyze && !quota && !exhausted && preview.requiresCredit && !preview.unlockedToday && (
            <div className="grid g2">
              <div className="card pad">
                <h3>Lancer l’analyse complète</h3>
                <p className="muted" style={{ margin: '8px 0 16px' }}>
                  Probabilités principales, statistiques essentielles, H2H et Match Intelligence Score. L’analyse utilise 1 crédit et reste consultable toute la journée sans nouveau crédit.
                </p>
                <button className="btn primary" onClick={() => run()} disabled={running}>
                  {running ? <span className="spinner" /> : <ISpark size={16} />} Lancer l’analyse (1 crédit)
                </button>
              </div>
              <QuotaCard usage={me.usage} />
            </div>
          )}
          {running && <Skeleton h={140} n={3} />}
        </div>
      )}

      {a && (
        <>
          <nav className="tabs" aria-label="Sections de l’analyse">
            {TABS.map(([k, l]) => (
              <button key={k} className={current === k ? 'active' : ''} onClick={() => (window.location.hash = href('match', id, k))}>
                {l}
              </button>
            ))}
          </nav>
          {a.status !== 'ok' ? (
            <div className="card pad">
              <h3>Probabilité indisponible — données insuffisantes pour une estimation fiable.</h3>
              <p className="muted" style={{ marginTop: 8 }}>
                {a.message} Aucun crédit n’a été consommé.
              </p>
            </div>
          ) : (
            <>
              {current === 'overview' && <Overview a={a} onExplain={(e) => setExplain(e.spec)} />}
              {current === 'probabilities' && <Probabilities a={a} onExplain={(e) => setExplain(e.spec)} />}
              {current === 'statistics' && <Statistics a={a} />}
              {current === 'h2h' && <HeadToHead a={a} />}
              {current === 'players' && <Players a={a} onExplain={(e) => setExplain(e.spec)} />}
              {current === 'matchups' && <Matchups a={a} />}
              {current === 'ai' && (
                <div style={{ height: 'min(70vh, 720px)' }}>
                  <ChatView eventId={id} />
                </div>
              )}
            </>
          )}
        </>
      )}
      {explain && <ExplainDrawer eventId={id} spec={explain} onClose={() => setExplain(null)} />}
    </>
  );
}

/* ------------------------------ Overview ------------------------------ */

function Overview({ a, onExplain }: { a: ShapedAnalysis; onExplain: (e: ProbabilityEstimate) => void }) {
  const main = a.estimates.filter((e) => e.status === 'available' && e.category === 'result' && !e.spec.period).slice(0, 3);
  const totals = a.estimates.filter((e) => e.status === 'available' && e.category === 'totals' && e.spec.selection === 'over').sort((x, y) => Math.abs((x.probability ?? 0) - 0.5) - Math.abs((y.probability ?? 0) - 0.5)).slice(0, 2);
  const driver = main[0];
  const risks = new Map<string, { label: string; detail: string; severity: string }>();
  for (const e of main) for (const r of e.risks) if (r.severity !== 'low') risks.set(r.id, r);
  return (
    <div className="grid g2">
      <section className="card pad">
        <div className="spread" style={{ marginBottom: 14 }}>
          <h3>Probabilités clés</h3>
          <a className="small" href={href('match', a.eventId, 'probabilities')}>
            Toutes <IArrowRight size={13} />
          </a>
        </div>
        <div className="stack" style={{ gap: 16 }}>
          {[...main, ...totals].map((e) => (
            <button key={e.id} className="prob-row" onClick={() => onExplain(e)} style={{ background: 'transparent', border: 0, textAlign: 'left', padding: 0 }}>
              <span style={{ fontWeight: 600 }}>{e.label}</span>
              <strong className="num" style={{ textAlign: 'right', fontSize: 17 }}>
                {pct(e.probability)}
              </strong>
              <ProbabilityBar p={e.probability!} interval={e.interval} />
              <span className="xs faint" style={{ gridColumn: '1 / -1' }}>
                Intervalle {pct(e.interval?.low)} – {pct(e.interval?.high)} · données {e.dataQuality}/100 · pourquoi ?
              </span>
            </button>
          ))}
        </div>
      </section>
      <section className="stack">
        {driver && (
          <div className="card pad">
            <h3 style={{ marginBottom: 12 }}>Ce qui influence « {driver.label} »</h3>
            {driver.factors.slice(0, 4).map((f) => (
              <div key={f.id} className="spread small" style={{ padding: '7px 0', borderBottom: '1px solid var(--border)' }}>
                <span>{f.label}</span>
                <strong className="num" style={{ color: f.deltaPP >= 0 ? 'var(--pos)' : 'var(--neg)' }}>
                  {f.deltaPP > 0 ? '+' : '−'}
                  {num(Math.abs(f.deltaPP), 1)} pt
                </strong>
              </div>
            ))}
            <button className="btn link small" style={{ marginTop: 8 }} onClick={() => onExplain(driver)}>
              Explication détaillée
            </button>
          </div>
        )}
        <div className="card pad">
          <h3 style={{ marginBottom: 10 }}>Fiabilité</h3>
          <div className="kv small">
            <div>Qualité des données</div>
            <div>
              <span className={`badge ${qualityClass(a.dataReport.score)}`}>{a.dataReport.score}/100</span>
            </div>
            <div>Données manquantes</div>
            <div>{a.dataReport.missing.length}</div>
            <div>Observations</div>
            <div>{Object.values(a.dataReport.observations)[0] ?? '—'}</div>
          </div>
          {risks.size > 0 && (
            <ul className="steps small muted" style={{ marginTop: 12 }}>
              {[...risks.values()].slice(0, 4).map((r) => (
                <li key={r.label}>
                  <strong style={{ color: 'var(--text)' }}>{r.label}</strong> — {r.detail}
                </li>
              ))}
            </ul>
          )}
        </div>
        <a className="card pad hover row" href={href('match', a.eventId, 'ai')} style={{ color: 'var(--text)', flexWrap: 'nowrap' }}>
          <span className="brand-mark">
            <ISpark size={15} color="#fff" />
          </span>
          <span style={{ flex: 1 }}>
            <strong>Analyser avec SportIQ AI</strong>
            <span className="small muted" style={{ display: 'block' }}>
              Questions, comparaisons et explications sur ce match
            </span>
          </span>
          <IArrowRight size={16} />
        </a>
      </section>
    </div>
  );
}

/* ------------------------------ Probabilities ------------------------------ */

function Probabilities({ a, onExplain }: { a: ShapedAnalysis; onExplain: (e: ProbabilityEstimate) => void }) {
  const adv = a.access.advancedFilters;
  const [group, setGroup] = useState<FilterGroup | 'all'>('all');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState<'default' | 'probability' | 'confidence' | 'uncertainty'>('default');
  const [search, setSearch] = useState('');
  const [custom, setCustom] = useState<ProbabilityEstimate[]>([]);
  const [compare, setCompare] = useState<ProbabilityEstimate[]>([]);
  const [odds, setOdds] = useState<OddsComparison | null>(null);
  const [oddsErr, setOddsErr] = useState<string | null>(null);
  const all = useMemo(() => {
    const seen = new Set(a.estimates.map((e) => e.id));
    return [...custom.filter((c) => !seen.has(c.id)), ...a.estimates];
  }, [a.estimates, custom]);
  const list = useMemo(() => {
    let l = all;
    if (group !== 'all') l = l.filter((e) => e.groups.includes(group));
    if (category) l = l.filter((e) => e.category === category);
    if (search) l = l.filter((e) => e.label.toLowerCase().includes(search.toLowerCase()));
    const p = (e: ProbabilityEstimate) => (e.status === 'available' ? e.probability! : -1);
    if (sort === 'probability') l = [...l].sort((x, y) => p(y) - p(x));
    if (sort === 'confidence') l = [...l].sort((x, y) => y.confidence.score - x.confidence.score);
    if (sort === 'uncertainty') l = [...l].sort((x, y) => (x.interval ? x.interval.high - x.interval.low : 9) - (y.interval ? y.interval.high - y.interval.low : 9));
    return l;
  }, [all, group, category, sort, search]);
  const groups: Array<FilterGroup | 'all'> = ['all', 'teams', 'players', 'totals', 'handicap', 'scenarios', 'individual'];
  const toggle = a.access.compareProbabilities ? (e: ProbabilityEstimate) => setCompare((c) => (c.some((x) => x.id === e.id) ? c.filter((x) => x.id !== e.id) : c.length >= 6 ? c : [...c, e])) : undefined;
  return (
    <>
      {a.access.customScenarios ? (
        <ScenarioBuilder analysis={a} onResult={(e) => setCustom((c) => [e, ...c.filter((x) => x.id !== e.id)])} />
      ) : null}
      {a.access.lockedEstimates > 0 && (
        <div className="banner info" style={{ marginTop: a.access.customScenarios ? 14 : 0 }}>
          <div style={{ flex: 1 }}>
            <strong>{a.access.lockedEstimates} probabilités détaillées incluses dans SportIQ Pro</strong>
            {Object.entries(a.access.lockedByCategory)
              .map(([k, v]) => `${CATEGORY_LABEL[k] ?? k} (${v})`)
              .join(' · ')}
            . Scénarios personnalisés, comparaison et cotes également inclus.
          </div>
          <a className="btn primary sm" href={href('pricing')}>
            Découvrir Pro
          </a>
        </div>
      )}
      <div className="chips" style={{ margin: '16px 0 10px' }}>
        {groups.map((g) => {
          const n = g === 'all' ? all.length : all.filter((e) => e.groups.includes(g as FilterGroup)).length;
          if (!n && g !== 'all') return null;
          return (
            <button key={g} className={`chip ${group === g ? 'on' : ''}`} onClick={() => setGroup(g)}>
              {GROUP_LABEL[g]} <span className="n">{n}</span>
            </button>
          );
        })}
      </div>
      {adv && (
        <div className="row" style={{ marginBottom: 14 }}>
          <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Type de scénario">
            <option value="">Tous les types</option>
            {[...new Set(all.map((e) => e.category))].map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c] ?? c}
              </option>
            ))}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Trier">
            <option value="default">Ordre du modèle</option>
            <option value="probability">Probabilité décroissante</option>
            <option value="confidence">Confiance décroissante</option>
            <option value="uncertainty">Incertitude croissante</option>
          </select>
          <input placeholder="Rechercher un scénario…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Rechercher un scénario" />
        </div>
      )}
      <div className="grid g3">
        {list.map((e) => (
          <ProbabilityCard key={e.id} e={e} onExplain={onExplain} selected={compare.some((c) => c.id === e.id)} onToggle={toggle} />
        ))}
      </div>
      {compare.length > 0 && (
        <div className="card pad" style={{ position: 'sticky', bottom: 80, marginTop: 16, zIndex: 5, boxShadow: 'var(--shadow)' }}>
          <div className="spread" style={{ marginBottom: 10 }}>
            <strong>Comparaison ({compare.length}/6)</strong>
            <button className="btn ghost sm" onClick={() => setCompare([])}>
              Effacer
            </button>
          </div>
          <div className="stack" style={{ gap: 12 }}>
            {[...compare].sort((x, y) => (y.probability ?? 0) - (x.probability ?? 0)).map((e) => (
              <div key={e.id} className="prob-row">
                <span className="small" style={{ fontWeight: 550 }}>
                  {e.label}
                </span>
                <strong className="num small" style={{ textAlign: 'right' }}>
                  {pct(e.probability)}
                </strong>
                <ProbabilityBar p={e.probability ?? 0} interval={e.interval} />
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="section-title">
        <h2>Comparaison avec les cotes</h2>
      </div>
      <div style={{ marginBottom: 12 }}>
        <ResponsibleGambling compact />
      </div>
      {!a.access.oddsComparison ? (
        <Locked title="Comparaison avec les cotes réelles" />
      ) : odds ? (
        !odds.available ? (
          <div className="card pad muted">{odds.message} SportIQ n’affiche jamais de cotes simulées.</div>
        ) : (
          <div className="stack">
            <div className="banner info">
              <div>
                <strong>{odds.message}</strong>
                {odds.disclaimer}
              </div>
            </div>
            {odds.markets.map((m) => (
              <div key={m.key} className="card table-wrap">
                <div className="spread" style={{ padding: '12px 14px' }}>
                  <strong>
                    {m.bookmaker} · {m.market}
                    {m.line !== undefined ? ` ${m.line}` : ''}
                  </strong>
                  <span className="xs faint">
                    {m.stale ? 'Cotes périmées · ' : ''}capturées {relativeTime(m.capturedAt)} · marge {m.overround === null ? 'n/c' : pct(m.overround)}
                  </span>
                </div>
                <table className="data small">
                  <thead>
                    <tr>
                      <th>Scénario</th>
                      <th className="r">Cote</th>
                      <th className="r">Implicite</th>
                      <th className="r">Sans marge</th>
                      <th className="r">SportIQ</th>
                      <th className="r">Écart</th>
                    </tr>
                  </thead>
                  <tbody>
                    {m.selections.map((s) => (
                      <tr key={s.selection}>
                        <td>{s.label}</td>
                        <td className="r">{num(s.odds)}</td>
                        <td className="r">{pct(s.implied)}</td>
                        <td className="r">{pct(s.fair)}</td>
                        <td className="r">
                          <strong>{pct(s.model)}</strong>
                        </td>
                        <td className="r">{s.gapPP === null ? '—' : `${s.gapPP > 0 ? '+' : ''}${num(s.gapPP, 1)} pt${s.withinUncertainty ? ' (dans l’incertitude)' : ''}`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="card pad row">
          <span className="muted" style={{ flex: 1 }}>
            Compare les probabilités SportIQ aux probabilités implicites des cotes de la source connectée.
          </span>
          <button className="btn" onClick={() => api.odds(a.eventId).then(setOdds, (e) => setOddsErr(e.message))}>
            Comparer
          </button>
          {oddsErr && <span className="small" style={{ color: 'var(--critical-ink)' }}>{oddsErr}</span>}
        </div>
      )}
    </>
  );
}

/* ------------------------------ Statistics ------------------------------ */

function Statistics({ a }: { a: ShapedAnalysis }) {
  const advanced = a.access.statistics === 'advanced';
  return (
    <div className="stack">
      <div className="grid g2">
        {a.teams.map((t) => (
          <section key={t.side} className="card pad">
            <div className="spread" style={{ marginBottom: 12 }}>
              <h3 className="row" style={{ gap: 6 }}>
                {t.participant.name}
                <FavoriteStar kind="team" refId={t.participant.id} label={t.participant.name} sport={a.sport} />
              </h3>
              <span className="badge">{t.side === 'home' ? (a.sport === 'tennis' ? 'Joueur A' : 'Domicile') : a.sport === 'tennis' ? 'Joueur B' : 'Extérieur'}</span>
            </div>
            <div className="grid g4" style={{ gap: 10, marginBottom: 14 }}>
              <div>
                <div className="upper">Forme</div>
                <strong style={{ fontSize: 20 }}>{t.formIndex === null ? '—' : `${t.formIndex}/100`}</strong>
              </div>
              <div>
                <div className="upper">Repos</div>
                <strong style={{ fontSize: 20 }}>{t.restDays === null ? '—' : `${Math.round(t.restDays)} j`}</strong>
              </div>
            </div>
            {t.windows.length > 0 && (
              <div className="table-wrap">
                <table className="data small">
                  <thead>
                    <tr>
                      <th>Fenêtre</th>
                      <th className="r">V</th>
                      <th className="r">N</th>
                      <th className="r">D</th>
                      <th className="r">{a.sport === 'tennis' ? 'Sets +' : 'Pour / m'}</th>
                      <th className="r">{a.sport === 'tennis' ? 'Sets −' : 'Contre / m'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {t.windows.map((w) => (
                      <tr key={w.window}>
                        <td>{w.played < w.window ? `${w.played} derniers` : `${w.window} derniers`}</td>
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
            {t.homeAwaySplit && a.sport !== 'tennis' && (
              <p className="small muted" style={{ marginTop: 10 }}>
                {t.homeAwaySplit.context === 'home' ? 'À domicile' : 'À l’extérieur'} ({t.homeAwaySplit.played} matchs) : {num(t.homeAwaySplit.scoredPerGame)} pour, {num(t.homeAwaySplit.concededPerGame)} contre par match.
              </p>
            )}
            {t.absences.length > 0 && (
              <p className="small" style={{ marginTop: 8 }}>
                <strong>Absences :</strong> {t.absences.map((x) => `${x.name} (${x.status})`).join(', ')}
              </p>
            )}
            {advanced && t.ratings.length > 0 && (
              <>
                <div className="divider" />
                <div className="upper" style={{ marginBottom: 8 }}>
                  Ratings du modèle
                </div>
                <table className="data small">
                  <tbody>
                    {t.ratings.map((r) => (
                      <tr key={r.label}>
                        <td>{r.label}</td>
                        <td className="r">
                          {num(r.value, Math.abs(r.value) > 100 ? 0 : 2)}
                          {r.se !== undefined && <span className="faint"> ±{num(r.se, r.se > 20 ? 0 : 2)}</span>}
                        </td>
                        <td className="r faint">{r.percentile !== undefined ? `${r.percentile}e centile` : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
            {advanced && t.windows.length > 0 && Object.keys(t.windows[t.windows.length - 1].stats).length > 0 && (
              <>
                <div className="divider" />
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
              </>
            )}
          </section>
        ))}
      </div>
      {!advanced && <Locked title="Statistiques avancées">Ratings du modèle avec centiles, fenêtre de 20 matchs, tirs, corners, cartons et sorties du modèle sont inclus dans SportIQ Pro et Lifetime.</Locked>}
      {advanced && a.model && (
        <section className="card pad">
          <h3 style={{ marginBottom: 8 }}>{a.model.name}</h3>
          <p className="muted small">{a.model.description}</p>
          <div className="kv small" style={{ marginTop: 10 }}>
            {a.model.expected.flatMap((x) => [<div key={`${x.label}k`}>{x.label}</div>, <div key={`${x.label}v`}>{x.value <= 1 && /probabilit|conserv|gagnés/i.test(x.label) ? pct(x.value) : num(x.value)}</div>])}
          </div>
        </section>
      )}
      <section className="card pad">
        <h3 style={{ marginBottom: 10 }}>Qualité des données et pipeline</h3>
        <div className="grid g2">
          <div>
            {(
              [
                ['Complétude', a.dataReport.components.completeness],
                ['Fraîcheur', a.dataReport.components.freshness],
                ['Échantillon', a.dataReport.components.sampleSize],
                ['Cohérence', a.dataReport.components.consistency],
                ['Sources', a.dataReport.components.sourceReliability],
              ] as const
            ).map(([k, v]) => (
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
          </div>
          <div>
            <div className="upper" style={{ marginBottom: 6 }}>
              Données manquantes
            </div>
            {a.dataReport.missing.length ? (
              <ul className="steps small muted">
                {a.dataReport.missing.map((m) => (
                  <li key={m.key}>
                    {m.label} <span className="faint">— {m.affects.join(', ')}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="small muted">Aucune.</p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

/* ------------------------------ H2H ------------------------------ */

function HeadToHead({ a }: { a: ShapedAnalysis }) {
  const h = a.h2h;
  return (
    <div className="stack">
      <section className="card pad">
        {!h || !h.matches ? (
          <p className="muted">Aucune confrontation directe dans les données disponibles.</p>
        ) : (
          <>
            <div className="grid g4" style={{ textAlign: 'center' }}>
              {[
                [a.event.home.name, h.homeWins],
                ['Nuls', h.draws],
                [a.event.away.name, h.awayWins],
              ].map(([k, v]) => (
                <div key={k as string}>
                  <div style={{ fontSize: 30, fontWeight: 700 }} className="num">
                    {v}
                  </div>
                  <div className="small muted">{k}</div>
                </div>
              ))}
              <div>
                <div style={{ fontSize: 30, fontWeight: 700 }} className="num">
                  {h.avgGoals === null ? '—' : num(h.avgGoals, 1)}
                </div>
                <div className="small muted">{a.sport === 'basketball' ? 'points / match' : 'buts / match'}</div>
              </div>
            </div>
            <p className="small muted" style={{ marginTop: 14, textAlign: 'center' }}>
              {h.matches} confrontation(s). {h.note}
            </p>
          </>
        )}
      </section>
      {a.h2hMeetings ? (
        a.h2hMeetings.length > 0 && (
          <section className="card table-wrap">
            <table className="data small">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Compétition</th>
                  <th>Match</th>
                  <th className="r">Score</th>
                </tr>
              </thead>
              <tbody>
                {a.h2hMeetings.map((m, i) => (
                  <tr key={i}>
                    <td>{new Date(m.date).toLocaleDateString('fr-FR')}</td>
                    <td>{m.competition}</td>
                    <td>
                      {m.home} – {m.away}
                    </td>
                    <td className="r">{m.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )
      ) : (
        <Locked title="Analyse H2H complète">Le détail match par match des confrontations est inclus dans SportIQ Pro et Lifetime.</Locked>
      )}
    </div>
  );
}

/* ------------------------------ Players ------------------------------ */

function Players({ a, onExplain }: { a: ShapedAnalysis; onExplain: (e: ProbabilityEstimate) => void }) {
  const advanced = a.access.players === 'advanced';
  const byPlayer = new Map<string, ProbabilityEstimate[]>();
  for (const e of a.estimates) if (e.spec.playerId) byPlayer.set(e.spec.playerId, [...(byPlayer.get(e.spec.playerId) ?? []), e]);
  if (!a.players.length)
    return <div className="card empty">{a.sport === 'tennis' ? 'Les profils des joueurs de tennis figurent dans Statistics.' : 'Aucune statistique individuelle disponible pour ces équipes.'}</div>;
  return (
    <div className="stack">
      {!advanced && <div className="banner info"><div>Analyse de joueurs basique : statut, forme et temps de jeu estimé. Les métriques et probabilités individuelles sont incluses dans SportIQ Pro et Lifetime.</div></div>}
      <div className="grid g3">
        {a.players.slice(0, 30).map((p) => (
          <section key={p.playerId} className="card pad">
            <div className="spread">
              <div>
                <strong>{p.name}</strong>
                <div className="xs faint">
                  {p.teamSide === 'home' ? a.event.home.name : a.event.away.name}
                  {p.position ? ` · ${p.position}` : ''}
                </div>
              </div>
              <span className={`badge ${p.status === 'available' ? 'good' : p.status === 'doubtful' ? 'warn' : p.status === 'out' || p.status === 'suspended' ? 'bad' : ''}`}>
                {{ available: 'Disponible', out: 'Absent', doubtful: 'Incertain', suspended: 'Suspendu', unknown: 'Inconnu' }[p.status]}
              </span>
            </div>
            <div className="kv small" style={{ marginTop: 12 }}>
              <div>Forme récente</div>
              <div>{p.formIndex === null ? '—' : `${p.formIndex}/100`}</div>
              <div>Temps de jeu estimé</div>
              <div>{p.expectedMinutes === null ? '—' : `${Math.round(p.expectedMinutes)} min`}</div>
              {advanced && (
                <>
                  <div>Matchup</div>
                  <div>{p.matchupIndex === null ? '—' : `${p.matchupIndex}/100`}</div>
                  <div>Confiance données</div>
                  <div>{p.dataConfidence}/100</div>
                </>
              )}
              {advanced && p.metrics.flatMap((m) => [<div key={`${m.label}k`}>{m.label}</div>, <div key={`${m.label}v`}>{num(m.value)}{m.unit === '%' ? ' %' : ''}</div>])}
            </div>
            {advanced && (byPlayer.get(p.playerId)?.length ?? 0) > 0 && (
              <div className="stack" style={{ gap: 10, marginTop: 12 }}>
                {byPlayer.get(p.playerId)!.slice(0, 4).map((e) => (
                  <button key={e.id} className="prob-row" onClick={() => onExplain(e)} style={{ background: 'transparent', border: 0, padding: 0, textAlign: 'left' }}>
                    <span className="small">{e.label.replace(`${p.name} : `, '').replace(p.name, '').trim()}</span>
                    <strong className="num small" style={{ textAlign: 'right' }}>
                      {e.status === 'available' ? pct(e.probability) : 'n/d'}
                    </strong>
                    {e.status === 'available' && <ProbabilityBar p={e.probability!} interval={e.interval} />}
                  </button>
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------ Matchups ------------------------------ */

function Matchups({ a }: { a: ShapedAnalysis }) {
  if (!a.matchups) return <Locked title="Matchups">Duels attaque contre défense, service contre retour, statistiques pour/contre et joueurs face à la défense adverse sont inclus dans SportIQ Pro et Lifetime.</Locked>;
  const m = a.matchups;
  return (
    <div className="stack">
      {m.rows.map((r) => (
        <section key={r.title} className="card pad">
          <div className="spread" style={{ marginBottom: 12 }}>
            <h3>{r.title}</h3>
            <span className={`badge ${r.edge === 'balanced' ? '' : 'accent'}`}>{r.edge === 'balanced' ? 'Équilibré' : `Avantage : ${r.edge === 'left' ? r.left.label : r.right.label}`}</span>
          </div>
          {[r.left, r.right].map((s) => (
            <div key={s.label} style={{ marginBottom: 10 }}>
              <div className="spread small">
                <span>{s.label}</span>
                <strong className="num">{s.percentile}e centile</strong>
              </div>
              <div className="meter">
                <div style={{ width: `${s.percentile ?? 0}%` }} />
              </div>
            </div>
          ))}
          <p className="xs faint" style={{ margin: 0 }}>
            {r.note}
          </p>
        </section>
      ))}
      {m.stats.length > 0 && (
        <section className="card table-wrap">
          <table className="data small">
            <thead>
              <tr>
                <th>Statistique (par match)</th>
                <th className="r">{a.event.home.name} pour</th>
                <th className="r">{a.event.away.name} concède</th>
                <th className="r">{a.event.away.name} pour</th>
                <th className="r">{a.event.home.name} concède</th>
              </tr>
            </thead>
            <tbody>
              {m.stats.map((s) => (
                <tr key={s.stat}>
                  <td>{s.stat.replace(/_/g, ' ')}</td>
                  <td className="r">{num(s.home, 1)}</td>
                  <td className="r">{num(s.awayConceded, 1)}</td>
                  <td className="r">{num(s.away, 1)}</td>
                  <td className="r">{num(s.homeConceded, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {m.players.length > 0 && (
        <section className="card pad">
          <h3 style={{ marginBottom: 10 }}>Joueurs face à la défense adverse</h3>
          {m.players.map((p) => (
            <div key={p.name} style={{ marginBottom: 10 }}>
              <div className="spread small">
                <span>
                  {p.name} <span className="faint">({p.side === 'home' ? a.event.home.name : a.event.away.name})</span>
                </span>
                <strong className="num">{p.matchupIndex}/100</strong>
              </div>
              <div className="meter">
                <div style={{ width: `${p.matchupIndex}%` }} />
              </div>
            </div>
          ))}
          <p className="xs faint" style={{ margin: 0 }}>
            Indice de matchup : centile de perméabilité défensive de l’adversaire (100 = défense la plus perméable de la compétition).
          </p>
        </section>
      )}
    </div>
  );
}
