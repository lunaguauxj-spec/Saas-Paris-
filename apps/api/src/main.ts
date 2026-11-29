import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.ts';
import { createContext } from './context.ts';
import { createApp } from './http/server.ts';
import { startScheduler } from './scheduler.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const dbPath = process.env.SPORTIQ_DB ?? resolve(here, '../../../data/sportiq.db');
const port = Number(process.env.PORT ?? 8787);
const webDist = resolve(here, '../../web/dist');

const ctx = createContext(openDb(dbPath));
const app = createApp(ctx, { staticDir: existsSync(webDist) ? webDist : undefined });
if (process.env.SPORTIQ_SCHEDULER !== 'off') startScheduler(ctx);
app.listen(port, () => {
  const c = ctx.repo.counts();
  const b = ctx.billing.status();
  console.log(`SportIQ sur ${ctx.billingConfig.appUrl} (port ${port}) — base ${dbPath}`);
  console.log(`  ${c.events} événements, ${c.team_matches} matchs, ${c.tennis_matches} matchs de tennis, ${c.player_games} lignes joueurs, ${c.predictions} prévisions enregistrées`);
  console.log(`  Paiement : ${b.configured ? 'Stripe configuré' : `Stripe NON configuré (manque : ${b.missing.join(', ')}) — aucun paiement possible`}`);
  if (b.configured)
    ctx.billing.verifyAllPrices().then(
      (issues) => (issues.length ? issues.forEach((i) => console.warn(`  ⚠ ${i}`)) : console.log('  Tarifs Stripe vérifiés : 10 €/mois, 19 €/mois, 99 € unique')),
      (e) => console.warn(`  ⚠ Vérification des tarifs Stripe impossible : ${e instanceof Error ? e.message : e}`),
    );
  if (!process.env.ANTHROPIC_API_KEY) console.log('  SportIQ AI : mode déterministe (définissez ANTHROPIC_API_KEY pour activer Claude)');
});
