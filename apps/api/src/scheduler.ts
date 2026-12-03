import type { AppContext } from './context.ts';

/**
 * Tâches périodiques :
 *  - évaluation des alertes (seuils de probabilité, nouveaux matchs d'équipes favorites) ;
 *  - préchauffage du cache d'analyses des matchs des prochaines 48 h (Probability Center).
 */

type Row = Record<string, unknown>;

export function evaluateAlerts(ctx: AppContext): number {
  let fired = 0;
  const alerts = ctx.db.prepare('SELECT * FROM alerts WHERE active = 1').all() as Row[];
  const now = ctx.now();
  for (const a of alerts) {
    const userId = String(a.user_id);
    const ent = ctx.access.entitlements(userId);
    if (!ent.alertKinds.includes(a.kind as 'favorite_team_match')) continue; // offre résiliée : alerte suspendue
    if (a.kind === 'favorite_team_match' && a.team_id) {
      const since = (a.last_triggered_at as string) ?? String(a.created_at);
      const fresh = ctx.db
        .prepare("SELECT json FROM events WHERE (home_id = ? OR away_id = ?) AND updated_at > ? AND start_time > ? AND status = 'scheduled' ORDER BY start_time LIMIT 5")
        .all(String(a.team_id), String(a.team_id), since, now.toISOString()) as Row[];
      for (const r of fresh) {
        const ev = JSON.parse(String(r.json));
        ctx.userData.notify(userId, `Nouveau match : ${ev.home.name} – ${ev.away.name}`, `${ev.competition} · ${new Date(ev.startTime).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}`, `#/match/${encodeURIComponent(ev.id)}`);
        fired++;
      }
      if (fresh.length) ctx.db.prepare('UPDATE alerts SET last_triggered_at = ? WHERE id = ?').run(now.toISOString(), Number(a.id));
    }
    if (a.kind === 'probability_threshold' && a.event_id && a.spec_json) {
      const ev = ctx.repo.event(String(a.event_id));
      if (!ev || ev.status !== 'scheduled') continue;
      const entry = ctx.svc.analyze(String(a.event_id));
      if (!entry) continue;
      const [est] = ctx.svc.engine.estimate(entry.prep, [JSON.parse(String(a.spec_json))]);
      if (est?.status !== 'available' || est.probability === undefined) continue;
      const p = est.probability;
      const th = Number(a.threshold);
      const hit = a.direction === 'above' ? p >= th : p <= th;
      const wasHit = a.last_value === null ? false : a.direction === 'above' ? Number(a.last_value) >= th : Number(a.last_value) <= th;
      if (hit && !wasHit) {
        ctx.userData.notify(
          userId,
          `Alerte : ${est.label}`,
          `Probabilité ${(100 * p).toFixed(1).replace('.', ',')} % (seuil ${(100 * th).toFixed(0)} %, ${a.direction === 'above' ? 'franchi à la hausse' : 'franchi à la baisse'}).`,
          `#/match/${encodeURIComponent(String(a.event_id))}/probabilities`,
        );
        ctx.db.prepare('UPDATE alerts SET last_triggered_at = ? WHERE id = ?').run(now.toISOString(), Number(a.id));
        fired++;
      }
      ctx.db.prepare('UPDATE alerts SET last_value = ? WHERE id = ?').run(p, Number(a.id));
    }
  }
  return fired;
}

export function warmCache(ctx: AppContext, limit = 40): number {
  const now = ctx.now();
  const evs = ctx.repo.events({ from: now.toISOString(), to: new Date(now.getTime() + 48 * 3_600_000).toISOString(), status: 'scheduled', limit });
  let n = 0;
  for (const e of evs) {
    try {
      ctx.svc.analyze(e.id);
      n++;
    } catch (err) {
      console.error(`préchauffage ${e.id} :`, (err as Error).message);
    }
  }
  return n;
}

/** Durées de conservation annoncées dans la politique de confidentialité. */
export function purgeSecurityData(ctx: AppContext): void {
  const now = ctx.now().getTime();
  ctx.db.prepare('DELETE FROM login_attempts WHERE created_at < ?').run(new Date(now - 30 * 86_400_000).toISOString());
  ctx.db.prepare('DELETE FROM password_resets WHERE expires_at < ?').run(new Date(now - 86_400_000).toISOString());
  ctx.db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(new Date(now).toISOString());
}

export function startScheduler(ctx: AppContext, everyMs = 10 * 60_000): () => void {
  const tick = () => {
    try {
      warmCache(ctx);
      evaluateAlerts(ctx);
      purgeSecurityData(ctx);
    } catch (e) {
      console.error('planificateur :', e);
    }
  };
  const first = setTimeout(tick, 2_000);
  const id = setInterval(tick, everyMs);
  first.unref();
  id.unref();
  return () => {
    clearTimeout(first);
    clearInterval(id);
  };
}
