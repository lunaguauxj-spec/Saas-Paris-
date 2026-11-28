import type { OddsQuote, ProbabilityEstimate } from '../core/types.ts';
import { quantile } from '../math/stats.ts';
import { devig, overround, type DevigMethod } from './devig.ts';

/**
 * Comparaison des probabilités SportIQ avec les probabilités implicites des cotes réelles.
 * Aucune cote n'est jamais générée : sans source de cotes connectée, la comparaison est absente.
 * Un écart n'est pas une garantie de profit : il peut refléter une erreur du modèle.
 */

export interface SelectionComparison {
  selection: string;
  side?: string;
  label: string;
  odds: number;
  implied: number;
  fair: number | null;
  model: number | null;
  modelInterval: { low: number; high: number } | null;
  gapPP: number | null;
  withinUncertainty: boolean | null;
  estimateId: string | null;
}

export interface MarketComparison {
  key: string;
  market: string;
  line?: number;
  period?: string;
  playerId?: string;
  bookmaker: string;
  sourceId: string;
  capturedAt: string;
  ageMinutes: number;
  stale: boolean;
  complete: boolean;
  overround: number | null;
  method: DevigMethod;
  selections: SelectionComparison[];
}

export interface OddsComparison {
  available: boolean;
  message: string;
  markets: MarketComparison[];
  consensus: Array<{ estimateId: string; label: string; fairMedian: number; bookmakers: number; model: number | null; gapPP: number | null }>;
  disclaimer: string;
}

export const ODDS_DISCLAIMER =
  'Les probabilités implicites proviennent des cotes publiées par la source connectée. Un écart entre SportIQ et le marché n’est pas une garantie de profit : il peut provenir d’une information que le modèle ne connaît pas, d’une erreur de modèle ou de la variance. Pariez de manière responsable.';

const HANDICAP_MARKETS = new Set(['handicap', 'spread', 'puck_line', 'games_handicap']);

function completeSet(market: string, ids: string[]): boolean {
  const s = new Set(ids);
  if (s.has('home') && s.has('away') && s.has('draw') && s.size === 3) return true;
  if (s.size === 2 && s.has('home') && s.has('away')) return !['match_result'].includes(market);
  if (s.size === 2 && s.has('over') && s.has('under')) return true;
  if (s.size === 2 && s.has('yes') && s.has('no')) return true;
  return false;
}

export function compareOdds(
  estimates: ProbabilityEstimate[],
  quotes: OddsQuote[],
  nowIso: string,
  opts: { maxAgeMinutes?: number; method?: DevigMethod } = {},
): OddsComparison {
  const maxAge = opts.maxAgeMinutes ?? 180;
  const method = opts.method ?? 'multiplicative';
  const valid = quotes.filter((q) => Number.isFinite(q.decimalOdds) && q.decimalOdds > 1);
  if (!valid.length)
    return {
      available: false,
      message: 'Aucune cote disponible : aucune source de cotes autorisée n’est connectée pour cet événement.',
      markets: [],
      consensus: [],
      disclaimer: ODDS_DISCLAIMER,
    };
  const now = Date.parse(nowIso);
  const groups = new Map<string, OddsQuote[]>();
  for (const q of valid) {
    const handicap = HANDICAP_MARKETS.has(q.market);
    const keyLine = q.line === undefined ? '' : handicap && q.selection === 'away' ? -q.line : q.line;
    const key = [q.bookmaker, q.market, keyLine, q.playerId ?? '', q.sourceId].join('|');
    const list = groups.get(key) ?? [];
    // garde la cote la plus récente pour chaque sélection
    const prev = list.findIndex((x) => x.selection === q.selection);
    if (prev >= 0) {
      if (Date.parse(q.capturedAt) > Date.parse(list[prev].capturedAt)) list[prev] = q;
    } else list.push(q);
    groups.set(key, list);
  }
  const findEstimate = (q: OddsQuote) =>
    estimates.find((e) => {
      const s = e.spec;
      if (s.market !== q.market || (s.playerId ?? '') !== (q.playerId ?? '')) return false;
      if (HANDICAP_MARKETS.has(q.market)) return (s.side ?? 'home') === q.selection && s.line === q.line;
      return s.selection === q.selection && (s.line ?? null) === (q.line ?? null);
    });
  const markets: MarketComparison[] = [];
  for (const [key, list] of groups) {
    const ids = list.map((q) => q.selection);
    const complete = completeSet(list[0].market, ids);
    const fair = complete ? devig(list.map((q) => q.decimalOdds), method) : null;
    const captured = list.reduce((m, q) => (Date.parse(q.capturedAt) > Date.parse(m) ? q.capturedAt : m), list[0].capturedAt);
    const age = (now - Date.parse(captured)) / 60000;
    markets.push({
      key,
      market: list[0].market,
      line: list[0].line,
      playerId: list[0].playerId,
      bookmaker: list[0].bookmaker,
      sourceId: list[0].sourceId,
      capturedAt: captured,
      ageMinutes: Math.round(age),
      stale: age > maxAge,
      complete,
      overround: complete ? overround(list.map((q) => q.decimalOdds)) : null,
      method,
      selections: list.map((q, i) => {
        const est = findEstimate(q);
        const model = est?.status === 'available' ? est.probability ?? null : null;
        const f = fair ? fair[i] : null;
        const iv = est?.interval ? { low: est.interval.low, high: est.interval.high } : null;
        return {
          selection: q.selection,
          label: est?.label ?? `${q.market} ${q.selection}${q.line !== undefined ? ` ${q.line}` : ''}`,
          odds: q.decimalOdds,
          implied: 1 / q.decimalOdds,
          fair: f,
          model,
          modelInterval: iv,
          gapPP: model !== null && f !== null ? Math.round((model - f) * 1000) / 10 : null,
          withinUncertainty: f !== null && iv ? f >= iv.low && f <= iv.high : null,
          estimateId: est?.id ?? null,
        };
      }),
    });
  }
  // Consensus de marché : médiane des probabilités "justes" sur les bookmakers non périmés
  const bySel = new Map<string, { label: string; values: number[]; model: number | null }>();
  for (const m of markets) {
    if (!m.complete || m.stale) continue;
    for (const s of m.selections) {
      if (!s.estimateId || s.fair === null) continue;
      const e = bySel.get(s.estimateId) ?? { label: s.label, values: [], model: s.model };
      e.values.push(s.fair);
      bySel.set(s.estimateId, e);
    }
  }
  const consensus = [...bySel.entries()].map(([estimateId, v]) => {
    const med = quantile(v.values, 0.5);
    return { estimateId, label: v.label, fairMedian: med, bookmakers: v.values.length, model: v.model, gapPP: v.model !== null ? Math.round((v.model - med) * 1000) / 10 : null };
  });
  const staleCount = markets.filter((m) => m.stale).length;
  return {
    available: true,
    message: `${markets.length} marché(s) coté(s) par ${new Set(markets.map((m) => m.bookmaker)).size} bookmaker(s)${staleCount ? ` — ${staleCount} marché(s) aux cotes périmées (> ${maxAge} min)` : ''}.`,
    markets,
    consensus,
    disclaimer: ODDS_DISCLAIMER,
  };
}
