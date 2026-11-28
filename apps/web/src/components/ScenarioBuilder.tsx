import { useMemo, useState } from 'react';
import type { EventAnalysis } from '@sportiq/engine';
import { api, type ProbabilityEstimate, type ScenarioSpec } from '../lib/api';

/**
 * Constructeur de scénarios personnalisés : l'utilisateur choisit un marché, une ligne, une équipe
 * ou un joueur ; le moteur calcule la probabilité (ou indique qu'elle est indisponible).
 */

interface MarketDef {
  market: string;
  label: string;
  selections: Array<[string, string]>;
  line?: number;
  side?: boolean;
  player?: boolean;
  periods?: Array<[string, string]>;
}

const OU: Array<[string, string]> = [
  ['over', 'Plus de'],
  ['under', 'Moins de'],
];
const YES: Array<[string, string]> = [['yes', 'Oui']];

const MARKETS: Record<string, MarketDef[]> = {
  football: [
    { market: 'match_result', label: 'Résultat', selections: [['home', 'Victoire domicile'], ['draw', 'Nul'], ['away', 'Victoire extérieur']], periods: [['FT', 'Match'], ['1H', '1re mi-temps'], ['2H', '2e mi-temps']] },
    { market: 'total_goals', label: 'Total de buts', selections: OU, line: 2.5, periods: [['FT', 'Match'], ['1H', '1re mi-temps'], ['2H', '2e mi-temps']] },
    { market: 'team_total', label: 'Buts d’une équipe', selections: OU, line: 1.5, side: true },
    { market: 'btts', label: 'Les deux équipes marquent', selections: [['yes', 'Oui'], ['no', 'Non']] },
    { market: 'handicap', label: 'Handicap', selections: YES, line: -1.5, side: true },
    { market: 'exact_score', label: 'Score exact', selections: [['1-0', '1-0'], ['2-1', '2-1'], ['1-1', '1-1'], ['0-0', '0-0'], ['2-0', '2-0'], ['0-1', '0-1'], ['1-2', '1-2'], ['2-2', '2-2'], ['3-1', '3-1']] },
    { market: 'corners', label: 'Corners (total)', selections: OU, line: 9.5 },
    { market: 'yellow_cards', label: 'Cartons jaunes (total)', selections: OU, line: 4.5 },
    { market: 'shots_on_target', label: 'Tirs cadrés (total)', selections: OU, line: 8.5 },
    { market: 'player_goal', label: 'Joueur : buts', selections: YES, line: 0.5, player: true },
    { market: 'player_assist', label: 'Joueur : passe décisive', selections: YES, line: 0.5, player: true },
    { market: 'player_shots', label: 'Joueur : tirs', selections: OU, line: 1.5, player: true },
    { market: 'player_shots_on_target', label: 'Joueur : tirs cadrés', selections: OU, line: 0.5, player: true },
  ],
  tennis: [
    { market: 'match_winner', label: 'Vainqueur', selections: [['home', 'Joueur A'], ['away', 'Joueur B']] },
    { market: 'total_games', label: 'Total de jeux', selections: OU, line: 22.5 },
    { market: 'player_games', label: 'Jeux gagnés par un joueur', selections: OU, line: 12.5, side: true },
    { market: 'games_handicap', label: 'Handicap jeux', selections: YES, line: -3.5, side: true },
    { market: 'total_sets', label: 'Nombre de sets', selections: [...OU, ['exact', 'Exactement']], line: 2.5 },
    { market: 'tiebreak', label: 'Tie-break', selections: [['yes', 'Au moins un'], ['no', 'Aucun']], periods: [['FT', 'Match'], ['S1', '1er set']] },
    { market: 'total_breaks', label: 'Total de breaks', selections: OU, line: 3.5 },
    { market: 'player_breaks', label: 'Breaks d’un joueur (au moins ligne+0,5)', selections: YES, line: 1.5, side: true },
  ],
  basketball: [
    { market: 'moneyline', label: 'Vainqueur', selections: [['home', 'Domicile'], ['away', 'Extérieur']] },
    { market: 'total_points', label: 'Total de points', selections: OU, line: 220.5 },
    { market: 'team_points', label: 'Points d’une équipe', selections: OU, line: 110.5, side: true },
    { market: 'spread', label: 'Handicap', selections: YES, line: -4.5, side: true },
    { market: 'player_points', label: 'Joueur : points', selections: OU, line: 19.5, player: true },
    { market: 'player_rebounds', label: 'Joueur : rebonds', selections: OU, line: 7.5, player: true },
    { market: 'player_assists', label: 'Joueur : passes', selections: OU, line: 5.5, player: true },
    { market: 'player_threes_made', label: 'Joueur : paniers à 3 pts', selections: OU, line: 2.5, player: true },
    { market: 'player_pra', label: 'Joueur : points + rebonds + passes', selections: OU, line: 30.5, player: true },
    { market: 'player_double_double', label: 'Joueur : double-double', selections: YES, player: true },
    { market: 'player_triple_double', label: 'Joueur : triple-double', selections: YES, player: true },
  ],
  hockey: [
    { market: 'moneyline', label: 'Vainqueur (prol. incluse)', selections: [['home', 'Domicile'], ['away', 'Extérieur']] },
    { market: 'match_result', label: 'Résultat après 60 min', selections: [['home', 'Domicile'], ['draw', 'Égalité'], ['away', 'Extérieur']], periods: [['REG', 'Temps réglementaire']] },
    { market: 'total_goals', label: 'Total de buts', selections: OU, line: 5.5, periods: [['FT', 'Prolongation incluse'], ['REG', 'Temps réglementaire']] },
    { market: 'puck_line', label: 'Handicap', selections: YES, line: -1.5, side: true },
    { market: 'overtime', label: 'Prolongation', selections: [['yes', 'Oui'], ['no', 'Non']] },
    { market: 'shots_on_goal', label: 'Tirs cadrés (total)', selections: OU, line: 59.5 },
    { market: 'player_goal', label: 'Joueur : but', selections: YES, line: 0.5, player: true },
    { market: 'player_points', label: 'Joueur : points', selections: YES, line: 0.5, player: true },
    { market: 'player_shots', label: 'Joueur : tirs', selections: OU, line: 2.5, player: true },
    { market: 'goalie_saves', label: 'Gardien : arrêts', selections: OU, line: 27.5, player: true },
  ],
};

export function ScenarioBuilder({ analysis, onResult }: { analysis: EventAnalysis; onResult: (e: ProbabilityEstimate) => void }) {
  const defs = MARKETS[analysis.sport] ?? [];
  const [mi, setMi] = useState(0);
  const def = defs[mi];
  const [sel, setSel] = useState(def?.selections[0][0] ?? '');
  const [line, setLine] = useState<string>(def?.line !== undefined ? String(def.line) : '');
  const [side, setSide] = useState<'home' | 'away'>('home');
  const [player, setPlayer] = useState('');
  const [period, setPeriod] = useState(def?.periods?.[0][0] ?? 'FT');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const players = useMemo(() => analysis.players.filter((p) => p.status !== 'out'), [analysis.players]);
  if (!def) return null;
  const choose = (i: number) => {
    const d = defs[i];
    setMi(i);
    setSel(d.selections[0][0]);
    setLine(d.line !== undefined ? String(d.line) : '');
    setPeriod(d.periods?.[0][0] ?? 'FT');
    if (d.player && !player && players[0]) setPlayer(players[0].playerId);
  };
  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      const spec: ScenarioSpec = {
        market: def.market,
        selection: sel,
        line: def.line !== undefined && line !== '' ? Number(line.replace(',', '.')) : undefined,
        side: def.side ? side : undefined,
        playerId: def.player ? player || undefined : undefined,
        period: period !== 'FT' ? period : undefined,
      };
      const [e] = await api.scenarios(analysis.eventId, [spec]);
      onResult(e);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card panel">
      <h3>Scénario personnalisé</h3>
      <div className="row">
        <select value={mi} onChange={(e) => choose(Number(e.target.value))} aria-label="Marché">
          {defs.map((d, i) => (
            <option key={d.market + i} value={i}>
              {d.label}
            </option>
          ))}
        </select>
        <select value={sel} onChange={(e) => setSel(e.target.value)} aria-label="Sélection">
          {def.selections.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        {def.line !== undefined && <input style={{ width: 90 }} value={line} onChange={(e) => setLine(e.target.value)} inputMode="decimal" aria-label="Ligne" />}
        {def.side && (
          <select value={side} onChange={(e) => setSide(e.target.value as 'home' | 'away')} aria-label="Équipe">
            <option value="home">{analysis.event.home.name}</option>
            <option value="away">{analysis.event.away.name}</option>
          </select>
        )}
        {def.player && (
          <select value={player} onChange={(e) => setPlayer(e.target.value)} aria-label="Joueur" style={{ maxWidth: 220 }}>
            <option value="">— joueur —</option>
            {players.map((p) => (
              <option key={p.playerId} value={p.playerId}>
                {p.name} ({p.teamSide === 'home' ? analysis.event.home.name : analysis.event.away.name})
              </option>
            ))}
          </select>
        )}
        {def.periods && (
          <select value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Période">
            {def.periods.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        )}
        <button className="btn primary" onClick={run} disabled={busy || (def.player && !player)}>
          {busy ? 'Calcul…' : 'Calculer'}
        </button>
      </div>
      {err && <p className="small" style={{ color: 'var(--critical-ink)' }}>{err}</p>}
      <p className="small faint" style={{ marginBottom: 0 }}>
        Lignes entières : la probabilité affichée est celle d’un dépassement strict (l’égalité est exclue).
      </p>
    </div>
  );
}
