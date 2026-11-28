import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.ts';
import { Repository } from './repository.ts';
import { SportIQService } from './service.ts';
import { createApp } from './http/server.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const dbPath = process.env.SPORTIQ_DB ?? resolve(here, '../../../data/sportiq.db');
const port = Number(process.env.PORT ?? 8787);
const webDist = resolve(here, '../../web/dist');

const db = openDb(dbPath);
const repo = new Repository(db);
const svc = new SportIQService(repo);
const app = createApp(svc, { staticDir: existsSync(webDist) ? webDist : undefined, adminToken: process.env.SPORTIQ_ADMIN_TOKEN });
app.listen(port, () => {
  const c = repo.counts();
  console.log(`SportIQ API sur http://localhost:${port} — base ${dbPath}`);
  console.log(`  ${c.events} événements, ${c.team_matches} matchs, ${c.tennis_matches} matchs de tennis, ${c.player_games} lignes joueurs, ${c.predictions} prévisions enregistrées`);
  if (!process.env.ANTHROPIC_API_KEY) console.log('  SportIQ AI : mode déterministe (définissez ANTHROPIC_API_KEY pour activer Claude)');
});
