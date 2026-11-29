/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, afterAll } from 'vitest';
import Anthropic from '@anthropic-ai/sdk';
import { generateFootballLeague, type EventFixture } from '@sportiq/engine';
import { openDb } from '../src/db.ts';
import { createContext } from '../src/context.ts';
import { ingest } from '../src/ingest/service.ts';
import { chat, setAnthropicClient } from '../src/ai/chat.ts';
import { allowedPercentages } from '../src/ai/grounding.ts';

/** Faux serveur Messages API : vérifie la boucle d'outils et la relance d'ancrage, sans appel réseau. */
function fakeClient(script: Array<(body: any) => any>) {
  const bodies: any[] = [];
  let i = 0;
  const fetchImpl = async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    bodies.push(body);
    const content = script[Math.min(i++, script.length - 1)](body);
    const msg = { id: `msg_${i}`, type: 'message', role: 'assistant', model: body.model, content, stop_reason: content.some((c: any) => c.type === 'tool_use') ? 'tool_use' : 'end_turn', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 } };
    return new Response(JSON.stringify(msg), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { client: new Anthropic({ apiKey: 'test-key', fetch: fetchImpl as any, maxRetries: 0 }), bodies };
}

describe('SportIQ AI — boucle d’outils Claude (client simulé)', () => {
  const ctx = createContext(openDb(':memory:'), { billing: { prices: {}, appUrl: 'http://127.0.0.1' } });
  const repo = ctx.repo;
  const lg = generateFootballLeague({ seed: 3, nTeams: 10, seasons: 2, withPlayers: false, start: new Date(Date.now() - 480 * 86_400_000).toISOString() });
  const src = { id: 'it', name: 'test', reliability: 0.8, kind: 'manual' as const };
  const ev: EventFixture = { ...lg.fixtures[0], sourceId: 'it' };
  ingest(repo, { source: src, teamMatches: lg.matches.map((m) => ({ ...m, sourceId: 'it' })), events: [ev] });
  process.env.SPORTIQ_AI_FORCE = '1';
  afterAll(() => {
    delete process.env.SPORTIQ_AI_FORCE;
    setAnthropicClient(null);
  });

  it('appelle le moteur via un outil, puis relance si un pourcentage n’est pas ancré', async () => {
    let realPct = '';
    const { client, bodies } = fakeClient([
      () => [{ type: 'tool_use', id: 'tu_1', name: 'get_probabilities', input: { event_id: ev.id, market: 'match_result' } }],
      (body) => {
        const result = JSON.parse(body.messages[body.messages.length - 1].content[0].content);
        realPct = String(result.scenarios[0].probability_pct).replace('.', ',');
        // Valeur inventée garantie absente des valeurs autorisées (le jeu synthétique dépend de la date)
        const allowed = allowedPercentages([result]);
        let fake = 99.9;
        for (let k = 999; k > 0 && (allowed.has(fake.toFixed(1)) || Number.isInteger(fake)); k -= 7) fake = k / 10;
        expect(allowed.has(fake.toFixed(1))).toBe(false);
        return [{ type: 'text', text: `Victoire domicile : ${fake.toFixed(1).replace('.', ',')} %.` }];
      },
      () => [{ type: 'text', text: `Victoire domicile : ${realPct} %.` }],
    ]);
    setAnthropicClient(client);
    const user = await ctx.auth.signup('ia@example.test', 'motdepasse-solide-42', 'IA');
    ctx.access.grant(user.id, 'pro', 'test', 'test');
    const r = await chat(ctx.gateway(user), [{ role: 'user', content: 'Quelle est la probabilité de victoire ?' }], ev.id);
    expect(r.mode).toBe('claude');
    expect(r.toolCalls[0].name).toBe('get_probabilities');
    expect(r.grounded).toBe(true);
    expect(r.answer).toContain(realPct);
    expect(bodies).toHaveLength(3);
    expect(bodies[0].model).toBe('claude-opus-5-5');
    expect(bodies[0].fallbacks).toBe('default');
    expect(bodies[0].tools.every((t: any) => t.strict === true)).toBe(true);
    expect(bodies[2].messages.at(-1).content).toContain('Contrôle automatique');
    expect(r.attachments?.[0]?.type).toBe('probabilities');
    expect(r.followUps?.length).toBeGreaterThan(0);
  });
});
