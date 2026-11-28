import { UNAVAILABLE_MESSAGE, nameKey, type ProbabilityEstimate, type ScenarioSpec } from '@sportiq/engine';
import type { UserGateway } from '../gateway.ts';
import { QuotaError } from '../accounts/access.ts';
import { buildAttachments, followUpsFor, type ChatAttachment } from './chat.ts';
import { compactEstimate } from './tools.ts';

/**
 * Mode déterministe de SportIQ AI (sans LLM) : détection d'intention par mots-clés et réponses
 * par gabarits, exclusivement alimentées par le Probability Engine et soumises aux mêmes droits
 * et quotas que l'interface (via le gateway utilisateur).
 */

const pct = (p: number) => `${(Math.round(p * 1000) / 10).toFixed(1).replace('.', ',')} %`;
const num = (x: number, d = 2) => x.toFixed(d).replace('.', ',');

function line(e: ProbabilityEstimate): string {
  if (e.status !== 'available' || e.probability === undefined) return `- **${e.label}** : ${UNAVAILABLE_MESSAGE}`;
  const iv = e.interval ? ` (intervalle ${pct(e.interval.low)} – ${pct(e.interval.high)})` : '';
  return `- **${e.label}** : ${pct(e.probability)}${iv} · qualité ${e.dataQuality}/100 · confiance ${e.confidence.level}`;
}

export function deterministicAnswer(gw: UserGateway, question: string, eventId?: string) {
  const q = nameKey(question);
  const toolCalls: Array<{ name: string; input: unknown }> = [];
  const named: Array<{ name: string; output: unknown }> = [];
  const respond = (answer: string, extra: ChatAttachment[] = []) => ({
    answer,
    grounded: true,
    unverified: [] as string[],
    toolCalls,
    attachments: [...buildAttachments(named), ...extra].slice(0, 3),
    followUps: followUpsFor(toolCalls.map((t) => t.name), !!eventId),
  });
  const has = (...words: string[]) => words.some((w) => q.includes(w));

  try {
    // « Analyse les matchs du jour »
    if (!eventId || has('matchs du jour', 'du jour', 'aujourd hui', 'today')) {
      if (has('jour', 'aujourd', 'today', 'matchs', 'programme') || !eventId) {
        toolCalls.push({ name: 'get_match_summaries', input: {} });
        let pc;
        try {
          pc = gw.probabilityCenter();
        } catch (e) {
          if (e instanceof QuotaError) return respond(e.message);
          throw e;
        }
        const ok = pc.items.filter((s) => s.status === 'ok');
        named.push({
          name: 'get_match_summaries',
          output: { matches: ok.map((s) => ({ event_id: s.event.id, match: `${s.event.home.name} – ${s.event.away.name}`, intelligence_score: s.intelligenceScore?.score ?? null, main: s.main.map((m) => ({ scenario: m.label, probability_pct: m.probability === undefined ? null : Math.round(m.probability * 1000) / 10 })) })) },
        });
        if (!ok.length) {
          const evs = gw.events({ day: 'today' });
          return respond(
            pc.mode === 'essential'
              ? `Avec Starter, le résumé couvre les matchs dont vous avez lancé l’analyse aujourd’hui. ${evs.length ? `Matchs du jour :\n${evs.slice(0, 10).map((e) => `- ${e.home.name} – ${e.away.name} (${e.competition})`).join('\n')}` : 'Aucun match programmé aujourd’hui.'}`
              : 'Aucun match analysable dans les 48 prochaines heures (données insuffisantes ou calendrier vide).',
          );
        }
        const rows = ok.slice(0, 10).map((s) => {
          const best = s.main.reduce((b, m) => ((m.probability ?? 0) > (b?.probability ?? 0) ? m : b), s.main[0]);
          return `- **${s.event.home.name} – ${s.event.away.name}** (${s.event.competition}) · Match Intelligence Score ${s.intelligenceScore?.score ?? '—'}/100${best?.probability !== undefined ? ` · ${best.label} : ${pct(best.probability)}` : ''}`;
        });
        return respond(`### Matchs analysés\n${rows.join('\n')}\n\n_Le Match Intelligence Score mesure la fiabilité de l’analyse, pas la probabilité d’un résultat._`);
      }
    }

    const r = gw.analysis(eventId!);
    if (!r) return respond('Événement introuvable.');
    const an = r.analysis;
    toolCalls.push({ name: 'get_probabilities', input: { event_id: eventId } });
    const head = `**${an.event.home.name} – ${an.event.away.name}** · calcul du ${an.computedAt.slice(0, 16).replace('T', ' ')} UTC${an.dataReport.syntheticDataPresent ? '\n\n> ⚠️ Données synthétiques de test : ces chiffres ne décrivent aucun événement réel.' : ''}`;
    if (an.status !== 'ok') return respond(`${head}\n\n${UNAVAILABLE_MESSAGE}\n\n${an.message ?? ''}`);
    const avail = an.estimates.filter((e) => e.status === 'available');
    named.push({ name: 'get_probabilities', output: { event: `${an.event.home.name} – ${an.event.away.name}`, event_id: an.eventId, scenarios: avail.filter((e) => e.category === 'result' && !e.spec.period).map(compactEstimate) } });

    if (has('pourquoi', 'why', 'explique', 'influence', 'facteur') && !has('risque')) {
      const numM = /(\d+(?:[.,]\d+)?)\s*%/.exec(question);
      let target: ProbabilityEstimate | undefined;
      if (numM) {
        const v = Number(numM[1].replace(',', '.')) / 100;
        target = [...avail].sort((x, y) => Math.abs(x.probability! - v) - Math.abs(y.probability! - v))[0];
      }
      target ??= avail.find((e) => ['match_result', 'moneyline', 'match_winner'].includes(e.spec.market));
      if (!target) return respond(`${head}\n\nAucune estimation disponible à expliquer.`);
      const ex = gw.explain(eventId!, target.spec)!;
      toolCalls.push({ name: 'explain_probability', input: target.spec });
      const fav = ex.favourable.slice(0, 5).map((f) => `- ${f.label} (+${num(f.deltaPP, 1)} pt) — ${f.detail}`);
      const unf = ex.unfavourable.slice(0, 5).map((f) => `- ${f.label} (${num(f.deltaPP, 1)} pt) — ${f.detail}`);
      return respond(
        `${head}\n\n### Pourquoi ${target.probability !== undefined ? pct(target.probability) : ''} ?\n${ex.summary}\n\n**Facteurs favorables**\n${fav.join('\n') || '- aucun facteur notable'}\n\n**Facteurs défavorables**\n${unf.join('\n') || '- aucun facteur notable'}\n\n${ex.interpretation}`,
      );
    }
    if (has('risque', 'evoluer', 'changer', 'faire bouger')) {
      const risks = new Map<string, string>();
      for (const e of avail.slice(0, 30)) for (const rk of e.risks) risks.set(rk.label, rk.detail);
      return respond(`${head}\n\n### Principaux facteurs de risque\n${[...risks.entries()].map(([k, v]) => `- **${k}** : ${v}`).join('\n') || '- aucun risque spécifique signalé'}\n\nDonnées manquantes :\n${an.dataReport.missing.map((m) => `- ${m.label}`).join('\n') || '- aucune'}`);
    }
    if (has('manqu', 'missing', 'qualite', 'donnees')) {
      const d = an.dataReport;
      toolCalls.push({ name: 'get_data_report', input: { event_id: eventId } });
      return respond(
        `${head}\n\n### Qualité des données : ${d.score}/100\nComplétude ${d.components.completeness} · fraîcheur ${d.components.freshness} · échantillon ${d.components.sampleSize} · cohérence ${d.components.consistency} · sources ${d.components.sourceReliability}\n\n**Données manquantes**\n${d.missing.map((m) => `- ${m.label} (impact : ${m.affects.join(', ')})`).join('\n') || '- aucune'}`,
      );
    }
    if (has('confrontation', 'h2h', 'historique', 'head')) {
      toolCalls.push({ name: 'get_head_to_head', input: { event_id: eventId } });
      const h = an.h2h;
      if (!h || !h.matches) return respond(`${head}\n\nAucune confrontation directe dans les données disponibles.`);
      const list = an.h2hMeetings?.slice(0, 8).map((m) => `- ${m.date.slice(0, 10)} · ${m.home} ${m.score} ${m.away} (${m.competition})`) ?? [];
      return respond(
        `${head}\n\n### Confrontations directes\n${h.matches} match(s) : ${h.homeWins} victoire(s) ${an.event.home.name}, ${h.draws} nul(s), ${h.awayWins} victoire(s) ${an.event.away.name}${h.avgGoals !== null ? ` · ${num(h.avgGoals)} buts/points par match` : ''}.\n${list.length ? `\n${list.join('\n')}\n` : ''}\n_${h.note}_`,
      );
    }
    if (has('compare', 'comparer', 'deux equipes')) {
      toolCalls.push({ name: 'get_profiles', input: { event_id: eventId } });
      const rows = an.teams.map((t) => {
        const w = t.windows[t.windows.length - 1];
        return `| ${t.participant.name} | ${t.formIndex ?? '—'}/100 | ${w ? `${w.wins}-${w.draws}-${w.losses}` : '—'} | ${w ? num(w.scoredPerGame) : '—'} | ${w ? num(w.concededPerGame) : '—'} |`;
      });
      const mu = an.matchups?.rows.map((m) => `- ${m.title} : centiles ${m.left.percentile} vs ${m.right.percentile}`) ?? [];
      return respond(`${head}\n\n| Équipe | Forme | V-N-D (récent) | Marqués/m | Encaissés/m |\n|---|---|---|---|---|\n${rows.join('\n')}${mu.length ? `\n\n**Duels clés**\n${mu.join('\n')}` : ''}`);
    }
    const custom = /(plus|moins|over|under)\s+de\s+(\d+(?:[.,]\d+)?)\s*(points?|buts?|jeux|corners?|tirs?)/.exec(question.toLowerCase());
    if (custom) {
      const sel = custom[1].startsWith('plus') || custom[1] === 'over' ? 'over' : 'under';
      const raw = Number(custom[2].replace(',', '.'));
      const lineV = Number.isInteger(raw) ? raw + (sel === 'over' ? -0.5 : 0.5) : raw;
      const unit = custom[3];
      const market =
        an.sport === 'basketball' && unit.startsWith('point') ? 'total_points' : unit.startsWith('but') ? 'total_goals' : unit.startsWith('jeu') ? 'total_games' : unit.startsWith('corner') ? 'corners' : unit.startsWith('tir') ? (an.sport === 'hockey' ? 'shots_on_goal' : 'shots') : null;
      if (market) {
        const spec: ScenarioSpec = { market, selection: sel, line: lineV };
        const existing = avail.find((e) => e.spec.market === market && e.spec.selection === sel && e.spec.line === lineV);
        if (existing) return respond(`${head}\n\n${line(existing)}\n\nMéthode : ${existing.methodology}.`);
        toolCalls.push({ name: 'compute_scenarios', input: spec });
        const [e] = gw.scenarios(eventId!, [spec])!;
        return respond(`${head}\n\n${line(e)}`);
      }
    }
    if (has('joueur', 'player', 'buteur', 'marquer', 'marque', 'performance')) {
      toolCalls.push({ name: 'get_profiles', input: { event_id: eventId } });
      const props = avail
        .filter((e) => e.groups.includes('players'))
        .filter((e) => e.spec.market !== 'player_goal' || (e.spec.line ?? 0.5) <= 0.5)
        .sort((x, y) => y.probability! - x.probability!)
        .slice(0, 8);
      const profiles = an.players.slice(0, 8).map((p) => `- **${p.name}** · forme ${p.formIndex ?? '—'}/100 · temps de jeu estimé ${p.expectedMinutes === null ? '—' : `${Math.round(p.expectedMinutes)} min`} · ${p.status}`);
      return respond(
        `${head}\n\n### Joueurs\n${profiles.join('\n') || '- aucune donnée individuelle'}${props.length ? `\n\n### Probabilités individuelles\n${props.map(line).join('\n')}` : an.access.players !== 'advanced' ? '\n\n_Les probabilités individuelles détaillées sont incluses dans SportIQ Pro et Lifetime._' : ''}`,
      );
    }
    if (has('but', 'goal', 'total', 'points')) {
      const list = avail.filter((e) => e.groups.includes('totals') || e.category === 'btts').slice(0, 12);
      return respond(`${head}\n\n### Totaux\n${list.map(line).join('\n')}`);
    }
    if (has('plus probable', 'probables', 'likely')) {
      const list = [...avail].filter((e) => !e.spec.playerId).sort((x, y) => y.probability! - x.probability!).slice(0, 10);
      return respond(`${head}\n\n### Scénarios les plus probables\n${list.map(line).join('\n')}\n\n_Les scénarios très probables sont souvent peu informatifs (ex. « plus de 0,5 but »)._`);
    }
    const main = avail.filter((e) => e.category === 'result' && !e.spec.period).slice(0, 4);
    const totals = avail.filter((e) => e.groups.includes('totals')).slice(0, 6);
    return respond(
      `${head}\n\n### Résultat\n${main.map(line).join('\n')}\n\n### Totaux\n${totals.map(line).join('\n')}\n\nMatch Intelligence Score : ${an.intelligenceScore?.score ?? '—'}/100 (${an.intelligenceScore?.label ?? '—'}) · qualité des données ${an.dataReport.score}/100. Demandez « Pourquoi X % ? » pour le détail d’une probabilité.`,
    );
  } catch (e) {
    if (e instanceof QuotaError) return respond(e.message);
    throw e;
  }
}
