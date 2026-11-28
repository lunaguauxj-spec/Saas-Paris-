import Anthropic from '@anthropic-ai/sdk';
import type { SportIQService } from '../service.ts';
import { allowedPercentages, checkGrounding } from './grounding.ts';
import { TOOL_DEFS, executeTool } from './tools.ts';
import { deterministicAnswer } from './fallback.ts';

/**
 * SportIQ AI — couche conversationnelle.
 * Claude interprète et explique les résultats du Probability Engine via des outils ; il ne calcule
 * aucune probabilité. Chaque pourcentage de la réponse est vérifié contre les sorties d'outils.
 * Sans clé API, un mode déterministe (gabarits alimentés par le moteur) répond aux questions courantes.
 */

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatResponse {
  answer: string;
  mode: 'claude' | 'deterministic';
  grounded: boolean;
  unverified: string[];
  toolCalls: Array<{ name: string; input: unknown }>;
  model?: string;
  notice?: string;
}

export const AI_MODEL = process.env.SPORTIQ_AI_MODEL ?? 'claude-opus-5-5';
const EFFORT = (process.env.SPORTIQ_AI_EFFORT ?? 'medium') as 'low' | 'medium' | 'high';

export const SYSTEM_PROMPT = `Tu es SportIQ AI, l'assistant d'analyse de la plateforme SportIQ.

Ton rôle : interpréter et expliquer les résultats du SportIQ Probability Engine, un moteur statistique (GLM pénalisés, Dixon-Coles, chaînes de Markov, lois normales et binomiales négatives, incertitude par tirages a posteriori). Tu n'es pas la source des probabilités : le moteur l'est.

Règles absolues :
1. N'invente jamais de statistique, probabilité, résultat, cote, blessure, composition, classement ou information sur un joueur. Chaque chiffre que tu cites doit provenir d'un résultat d'outil obtenu dans cette conversation. Si tu n'as pas l'information, appelle un outil ; si l'outil ne l'a pas, dis-le.
2. Ne calcule pas de nouvelle probabilité toi-même (pas de multiplication, de moyenne ni d'estimation mentale). Pour un scénario non listé, utilise compute_scenarios. Tu peux citer l'écart entre deux probabilités renvoyées par les outils.
3. Si le moteur renvoie une estimation indisponible, écris exactement : « Probabilité indisponible — données insuffisantes pour une estimation fiable. » puis explique brièvement pourquoi si l'outil le précise.
4. Une probabilité n'est jamais une certitude. Mentionne l'intervalle d'incertitude et la qualité des données quand c'est utile, et signale les estimations fragiles (intervalle large, qualité faible, peu d'observations).
5. Pas de conseil de mise, pas de promesse de gain. Un écart avec les cotes n'est pas une garantie de profit. Si l'utilisateur parle de paris, rappelle sobrement le jeu responsable.
6. Si des données synthétiques de test sont signalées, précise que les chiffres ne décrivent aucun événement réel.

Méthode :
- Si aucun événement n'est précisé, utilise list_events pour l'identifier (ou demande lequel).
- Pour « pourquoi X % ? » ou « quels facteurs ? », utilise explain_probability.
- Pour les données manquantes ou la qualité, utilise get_data_report.
- Pour la performance historique, utilise get_calibration.
- Pour composer un scénario personnalisé, consulte list_markets si besoin, puis compute_scenarios.

Style : réponds dans la langue de l'utilisateur (français par défaut), de façon claire et structurée (titres courts, listes, tableaux Markdown si utile). Écris les pourcentages au format français avec une décimale, comme dans les outils (ex. 57,4 %). Reste concis.`;

export function aiAvailable(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.SPORTIQ_AI_FORCE);
}

const tools: Anthropic.Beta.BetaTool[] = TOOL_DEFS.map((t) => ({
  name: t.name,
  description: t.description,
  input_schema: t.input_schema as Anthropic.Beta.BetaTool.InputSchema,
  strict: true,
}));

let client: Anthropic | null = null;

/** Injection d'un client (tests, configuration avancée : proxy, plateforme cloud…). */
export function setAnthropicClient(c: Anthropic | null): void {
  client = c;
}

export async function chat(svc: SportIQService, messages: ChatMessage[], eventId?: string): Promise<ChatResponse> {
  const last = messages[messages.length - 1];
  if (!last || last.role !== 'user' || !last.content.trim()) throw new Error('Le dernier message doit être une question de l’utilisateur.');
  if (!aiAvailable()) {
    const d = deterministicAnswer(svc, last.content, eventId);
    return { ...d, mode: 'deterministic', notice: 'Mode déterministe : aucune clé ANTHROPIC_API_KEY configurée. Les réponses sont générées par gabarits à partir du moteur.' };
  }
  try {
    return await claudeChat(svc, messages, eventId);
  } catch (err) {
    const d = deterministicAnswer(svc, last.content, eventId);
    const reason =
      err instanceof Anthropic.AuthenticationError
        ? 'clé API invalide'
        : err instanceof Anthropic.RateLimitError
          ? 'limite de débit atteinte'
          : err instanceof Anthropic.APIError
            ? `erreur API ${err.status ?? ''}`
            : err instanceof Anthropic.APIConnectionError
              ? 'connexion impossible'
              : (err as Error).message;
    return { ...d, mode: 'deterministic', notice: `SportIQ AI (Claude) indisponible (${reason}) : réponse déterministe à partir du moteur.` };
  }
}

async function claudeChat(svc: SportIQService, history: ChatMessage[], eventId?: string): Promise<ChatResponse> {
  client ??= new Anthropic();
  const convo: Anthropic.Beta.BetaMessageParam[] = history.slice(-12).map((m) => ({ role: m.role, content: m.content }));
  const lastUser = history[history.length - 1].content;
  if (eventId) {
    const ev = svc.repo.event(eventId);
    if (ev) {
      const tail = convo[convo.length - 1];
      tail.content = `[Contexte : événement sélectionné dans l’interface — event_id="${ev.id}", ${ev.home.name} – ${ev.away.name}, ${ev.competition}, ${ev.startTime}]\n\n${lastUser}`;
    }
  }
  const toolOutputs: unknown[] = [];
  const toolCalls: Array<{ name: string; input: unknown }> = [];
  let correctionDone = false;
  for (let iter = 0; iter < 10; iter++) {
    const res = await client.beta.messages.create({
      model: AI_MODEL,
      max_tokens: 16000,
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      tools,
      messages: convo,
      output_config: { effort: EFFORT },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
    if (res.stop_reason === 'refusal') {
      return { answer: 'SportIQ AI ne peut pas répondre à cette demande.', mode: 'claude', grounded: true, unverified: [], toolCalls, model: res.model };
    }
    const uses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
    if (res.stop_reason === 'tool_use' && uses.length) {
      convo.push({ role: 'assistant', content: res.content });
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const u of uses) {
        toolCalls.push({ name: u.name, input: u.input });
        try {
          const out = executeTool(svc, u.name, (u.input ?? {}) as Record<string, unknown>);
          toolOutputs.push(out);
          results.push({ type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(out) });
        } catch (e) {
          results.push({ type: 'tool_result', tool_use_id: u.id, is_error: true, content: (e as Error).message });
        }
      }
      convo.push({ role: 'user', content: results });
      continue;
    }
    const answer = res.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('\n')
      .trim();
    const check = checkGrounding(answer, allowedPercentages(toolOutputs), lastUser);
    if (!check.grounded && !correctionDone) {
      // Une seule relance : on demande à Claude de n'utiliser que les valeurs des outils.
      correctionDone = true;
      convo.push({ role: 'assistant', content: res.content });
      convo.push({
        role: 'user',
        content: `[Contrôle automatique SportIQ] Ces valeurs ne correspondent à aucune sortie d'outil : ${check.unverified.join(', ')}. Réécris ta réponse complète en n'utilisant que des valeurs renvoyées par les outils (appelle un outil si nécessaire).`,
      });
      continue;
    }
    return { answer, mode: 'claude', grounded: check.grounded, unverified: check.unverified, toolCalls, model: res.model };
  }
  return { answer: 'Analyse interrompue : trop d’étapes. Reformulez la question plus précisément.', mode: 'claude', grounded: true, unverified: [], toolCalls };
}
