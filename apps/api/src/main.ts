import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.ts';
import { createContext } from './context.ts';
import { createApp } from './http/server.ts';
import { startScheduler } from './scheduler.ts';
import { refreshDemoData } from './ingest/synthetic.ts';
import { applyEnvGrants } from './accounts/bootstrap.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const dbPath = process.env.SPORTIQ_DB ?? resolve(here, '../../../data/sportiq.db');
const port = Number(process.env.PORT ?? 8787);
const webDist = resolve(here, '../../web/dist');

const ctx = createContext(openDb(dbPath));

// Mode démonstration (opt-in) : données SYNTHÉTIQUES étiquetées, rechargées pour garder des matchs à venir
const demo = process.env.SPORTIQ_DEMO_DATA === 'synthetic';
if (demo) {
  const refresh = () => {
    try {
      if (refreshDemoData(ctx.repo, ctx.db)) console.log('  Mode démo : données synthétiques (re)chargées');
    } catch (e) {
      console.error('  Mode démo : rechargement impossible —', e instanceof Error ? e.message : e);
    }
  };
  refresh();
  setInterval(refresh, 3_600_000).unref();
}

// Attributions d'offre déclarées dans la configuration de l'hébergeur (sans paiement, tracées)
if (process.env.SPORTIQ_GRANT_PLANS) {
  const g = applyEnvGrants(ctx, process.env.SPORTIQ_GRANT_PLANS);
  console.log(`  SPORTIQ_GRANT_PLANS : ${g.applied} attribuée(s), ${g.unchanged} déjà en place, ${g.missing} compte(s) introuvable(s) — un compte créé plus tard est traité dans les 5 minutes${g.invalid.length ? `, ${g.invalid.length} entrée(s) invalide(s)` : ''}`);
  // Nouvelle vérification toutes les 5 minutes : un compte créé après le démarrage reçoit son offre sans redémarrage
  setInterval(() => applyEnvGrants(ctx, process.env.SPORTIQ_GRANT_PLANS), 5 * 60_000).unref();
}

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
  if (demo) {
    console.log('  Mode démo actif (SPORTIQ_DEMO_DATA=synthetic) : matchs synthétiques, signalés dans toute l’interface');
    // Premier backtest pour la page « Performance du modèle » (une seule fois, en arrière-plan)
    const hasBacktest = ctx.db.prepare('SELECT 1 FROM backtest_runs LIMIT 1').get();
    if (!hasBacktest)
      setTimeout(() => {
        try {
          const r = ctx.svc.runBacktest({ sport: 'football', competition: 'SYN-L1', limit: 160, warmup: 120 });
          console.log(`  Mode démo : backtest initial terminé (${r.n} prévisions)`);
        } catch (e) {
          console.error('  Mode démo : backtest initial impossible —', e instanceof Error ? e.message : e);
        }
      }, 5_000).unref();
  }
});

// Arrêt propre lors d'un redéploiement (l'hébergeur envoie SIGTERM)
for (const sig of ['SIGTERM', 'SIGINT'] as const)
  process.on(sig, () => {
    console.log(`Arrêt (${sig})…`);
    app.close(() => {
      ctx.db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 8_000).unref();
  });
