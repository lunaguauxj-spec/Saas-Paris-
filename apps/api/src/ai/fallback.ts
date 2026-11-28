import { UNAVAILABLE_MESSAGE, nameKey, type ProbabilityEstimate, type ScenarioSpec } from '@sportiq/engine';
import type { SportIQService } from '../service.ts';

/**
 * Mode déterministe de SportIQ AI (sans LLM) : détection d'intention par mots-clés et
 * réponses par gabarits, exclusivement alimentées par les sorties du Probability Engine.
 */

const pct = (p: number) => `${(Math.round(p * 1000) / 10).toFixed(1).replace('.', ',')} %`;

function line(e: ProbabilityEstimate): string {
  if (e.status !== 'available' || e.probability === undefined) return `- **${e.label}** : ${UNAVAILABLE_MESSAGE}`;
  const iv = e.interval ? ` (intervalle ${pct(e.interval.low)} – ${pct(e.interval.high)})` : '';
  return `- **${e.label}** : ${pct(e.probability)}${iv} · qualité ${e.dataQuality}/100 · confiance ${e.confidence.level}`;
}

export function deterministicAnswer(svc: SportIQService, question: string, eventId?: string) {
  const q = nameKey(question);
  const toolCalls: Array<{ name: string; input: unknown }> = [];
  const respond = (answer: string) => ({ answer, grounded: true, unverified: [] as string[], toolCalls });

  if (!eventId) {
    const evs = svc.repo.events({ limit: 10 });
    toolCalls.push({ name: 'list_events', input: {} });
    if (!evs.length) return respond('Aucun événement n’est suivi pour le moment : importez des données réelles (voir la documentation) pour obtenir des analyses.');
    return respond(`Sélectionnez un événement pour que je puisse l’analyser. Événements disponibles :\n${evs.map((e) => `- ${e.home.name} – ${e.away.name} (${e.competition}, ${e.startTime.slice(0, 16).replace('T', ' ')})`).join('\n')}`);
  }
  const a = svc.analyze(eventId);
  if (!a) return respond('Événement introuvable.');
  const an = a.analysis;
  toolCalls.push({ name: 'get_probabilities', input: { event_id: eventId } });
  const head = `**${an.event.home.name} – ${an.event.away.name}** · calcul du ${an.computedAt.slice(0, 16).replace('T', ' ')} UTC${an.dataReport.syntheticDataPresent ? '\n\n> ⚠️ Données synthétiques de test : ces chiffres ne décrivent aucun événement réel.' : ''}`;
  if (an.status !== 'ok') {
    return respond(`${head}\n\n${UNAVAILABLE_MESSAGE}\n\n${an.message ?? ''}\n\nDonnées manquantes :\n${an.dataReport.missing.map((m) => `- ${m.label}`).join('\n') || '- (aucune)'}`);
  }
  const es = an.estimates;
  const avail = es.filter((e) => e.status === 'available');
  const has = (...words: string[]) => words.some((w) => q.includes(w));

  // « Pourquoi 64 % ? » / « pourquoi cette probabilité »
  if (has('pourquoi', 'why', 'explique', 'influence', 'facteur')) {
    const num = /(\d+(?:[.,]\d+)?)\s*%/.exec(question);
    let target: ProbabilityEstimate | undefined;
    if (num) {
      const v = Number(num[1].replace(',', '.')) / 100;
      target = [...avail].sort((x, y) => Math.abs(x.probability! - v) - Math.abs(y.probability! - v))[0];
    }
    target ??= avail.find((e) => ['match_result', 'moneyline', 'match_winner'].includes(e.spec.market));
    if (!target) return respond(`${head}\n\nAucune estimation disponible à expliquer.`);
    const ex = svc.explain(eventId, target.spec)!;
    toolCalls.push({ name: 'explain_probability', input: target.spec });
    const fav = ex.favourable.slice(0, 5).map((f) => `- ${f.label} (${f.deltaPP > 0 ? '+' : ''}${f.deltaPP.toFixed(1).replace('.', ',')} pt) — ${f.detail}`);
    const unf = ex.unfavourable.slice(0, 5).map((f) => `- ${f.label} (${f.deltaPP.toFixed(1).replace('.', ',')} pt) — ${f.detail}`);
    const risks = ex.risks.slice(0, 6).map((r) => `- ${r.label} : ${r.detail}`);
    return respond(
      `${head}\n\n### Pourquoi ${target.probability !== undefined ? pct(target.probability) : ''} ?\n${ex.summary}\n\n**Facteurs favorables**\n${fav.join('\n') || '- aucun facteur notable'}\n\n**Facteurs défavorables**\n${unf.join('\n') || '- aucun facteur notable'}\n\n**Facteurs de risque**\n${risks.join('\n') || '- aucun'}\n\n${ex.interpretation}`,
    );
  }
  if (has('manqu', 'missing', 'qualite', 'donnees')) {
    const d = an.dataReport;
    toolCalls.push({ name: 'get_data_report', input: { event_id: eventId } });
    return respond(
      `${head}\n\n### Qualité des données : ${d.score}/100\nComplétude ${d.components.completeness} · fraîcheur ${d.components.freshness} · échantillon ${d.components.sampleSize} · cohérence ${d.components.consistency} · sources ${d.components.sourceReliability}\n\n**Données manquantes**\n${d.missing.map((m) => `- ${m.label} (impact : ${m.affects.join(', ')})`).join('\n') || '- aucune'}\n\n**Observations utilisées**\n${Object.entries(d.observations).map(([k, v]) => `- ${k.replace(/_/g, ' ')} : ${v}`).join('\n')}`,
    );
  }
  if (has('evoluer', 'changer', 'faire bouger')) {
    const risks = new Map<string, string>();
    for (const e of avail.slice(0, 20)) for (const r of e.risks) risks.set(r.label, r.detail);
    return respond(`${head}\n\n### Ce qui pourrait faire évoluer ces probabilités\n${[...risks.entries()].map(([k, v]) => `- **${k}** : ${v}`).join('\n')}\n\nDonnées encore manquantes :\n${an.dataReport.missing.map((m) => `- ${m.label}`).join('\n') || '- aucune'}`);
  }
  if (has('cote', 'odds', 'bookmaker')) {
    const c = svc.odds(eventId)!;
    toolCalls.push({ name: 'compare_odds', input: { event_id: eventId } });
    if (!c.available) return respond(`${head}\n\n${c.message}`);
    const rows = c.markets.slice(0, 4).flatMap((m) =>
      m.selections.map((s) => `| ${m.bookmaker} | ${s.label} | ${s.odds.toFixed(2)} | ${pct(s.implied)} | ${s.fair === null ? '—' : pct(s.fair)} | ${s.model === null ? '—' : pct(s.model)} |`),
    );
    return respond(`${head}\n\n| Bookmaker | Scénario | Cote | Implicite | Sans marge | SportIQ |\n|---|---|---|---|---|---|\n${rows.join('\n')}\n\n_${c.disclaimer}_`);
  }
  if (has('calibration', 'historique', 'performance', 'fiable')) {
    const c = svc.calibration({ sport: an.sport });
    toolCalls.push({ name: 'get_calibration', input: { sport: an.sport } });
    const o = c.overall;
    if (!o.n) return respond(`${head}\n\nAucune prévision pré-match résolue pour l’instant : la calibration sera disponible après les premiers résultats enregistrés.`);
    return respond(`${head}\n\n### Calibration (${o.n} prévisions pré-match résolues)\n- Brier : ${o.brier.toFixed(3)} (référence ${o.brierReference.toFixed(3)})\n- Erreur de calibration (ECE) : ${pct(o.ece)}\n${o.bins.filter((b) => b.n > 0).map((b) => `- Prévu ${pct(b.meanPredicted)} → observé ${pct(b.observedFrequency)} (${b.n} cas)`).join('\n')}`);
  }
  // Scénario personnalisé : « plus de 220 points », « plus de 2,5 buts »
  const custom = /(plus|moins|over|under)\s+de\s+(\d+(?:[.,]\d+)?)\s*(points?|buts?|jeux|corners?|tirs?|rebonds?|passes?)/.exec(question.toLowerCase());
  if (custom) {
    const sel = custom[1].startsWith('plus') || custom[1] === 'over' ? 'over' : 'under';
    const raw = Number(custom[2].replace(',', '.'));
    const lineV = Number.isInteger(raw) ? raw + (sel === 'over' ? -0.5 : 0.5) : raw;
    const unit = custom[3];
    const market =
      an.sport === 'basketball' && unit.startsWith('point') ? 'total_points'
      : unit.startsWith('but') ? 'total_goals'
      : unit.startsWith('jeu') ? 'total_games'
      : unit.startsWith('corner') ? 'corners'
      : unit.startsWith('tir') ? (an.sport === 'hockey' ? 'shots_on_goal' : 'shots')
      : null;
    if (market) {
      const spec: ScenarioSpec = { market, selection: sel, line: lineV };
      const [e] = svc.scenarios(eventId, [spec])!;
      toolCalls.push({ name: 'compute_scenarios', input: spec });
      return respond(`${head}\n\n${line(e)}\n\n${e.status === 'available' ? `Méthode : ${e.methodology}.` : ''}`);
    }
  }
  if (has('joueur', 'player', 'buteur', 'marquer', 'marque')) {
    const pm = has('marqu', 'buteur', 'goal') ? ['player_goal'] : ['player_goal', 'player_points', 'player_assist', 'player_rebounds'];
    const list = avail
      .filter((e) => pm.includes(e.spec.market))
      .filter((e) => e.spec.market !== 'player_goal' || (e.spec.line ?? 0.5) <= 0.5)
      .sort((x, y) => y.probability! - x.probability!)
      .slice(0, 10);
    const ps = list.length ? list : avail.filter((e) => e.groups.includes('players')).sort((x, y) => y.probability! - x.probability!).slice(0, 10);
    if (!ps.length) return respond(`${head}\n\nAucune probabilité individuelle disponible (données joueurs manquantes ou insuffisantes).`);
    return respond(`${head}\n\n### Probabilités individuelles\n${ps.map(line).join('\n')}`);
  }
  if (has('but', 'goal', 'total', 'points')) {
    const list = avail.filter((e) => e.groups.includes('totals') || e.category === 'btts').slice(0, 16);
    return respond(`${head}\n\n### Totaux\n${list.map(line).join('\n')}`);
  }
  if (has('plus probable', 'probables', 'likely')) {
    const list = [...avail].filter((e) => !e.spec.playerId).sort((x, y) => y.probability! - x.probability!).slice(0, 12);
    return respond(`${head}\n\n### Scénarios les plus probables\n${list.map(line).join('\n')}\n\n_Les scénarios très probables sont souvent peu informatifs (ex. « plus de 0,5 but »)._`);
  }
  // Par défaut : vue d'ensemble
  const main = avail.filter((e) => e.category === 'result' && !e.spec.period).slice(0, 4);
  const totals = avail.filter((e) => e.groups.includes('totals')).slice(0, 6);
  const scen = avail.filter((e) => e.groups.includes('scenarios')).sort((x, y) => y.probability! - x.probability!).slice(0, 5);
  return respond(
    `${head}\n\n### Résultat\n${main.map(line).join('\n')}\n\n### Totaux\n${totals.map(line).join('\n')}\n\n### Scénarios\n${scen.map(line).join('\n')}\n\nQualité des données : ${an.dataReport.score}/100 · ${avail.length}/${es.length} scénarios calculables. Demandez « Pourquoi X % ? » pour le détail d’une probabilité.`,
  );
}
