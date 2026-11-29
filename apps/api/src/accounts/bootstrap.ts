import type { AppContext } from '../context.ts';

export interface GrantResult {
  applied: number;
  unchanged: number;
  missing: number;
  invalid: string[];
}

/**
 * Attributions d'offre déclarées par l'opérateur dans l'environnement de l'hébergeur
 * (SPORTIQ_GRANT_PLANS="moi@exemple.fr:pro,associe@exemple.fr:lifetime"), appliquées au démarrage.
 * Seule une personne ayant accès à la configuration du serveur peut les définir. Idempotent :
 * aucune nouvelle attribution si le compte dispose déjà de cette offre. Le compte doit exister.
 */
export function applyEnvGrants(ctx: AppContext, spec: string | undefined): GrantResult {
  const out: GrantResult = { applied: 0, unchanged: 0, missing: 0, invalid: [] };
  for (const raw of (spec ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const i = raw.lastIndexOf(':');
    const email = i > 0 ? raw.slice(0, i).trim().toLowerCase() : '';
    const plan = i > 0 ? raw.slice(i + 1).trim().toLowerCase() : '';
    if (!email || !['starter', 'pro', 'lifetime'].includes(plan)) {
      out.invalid.push(raw.replace(/^[^@:]*/, '…'));
      continue;
    }
    const user = ctx.auth.userByEmail(email);
    if (!user) {
      out.missing++;
      continue;
    }
    // Déjà en place : l'offre effective est celle-ci, ou une attribution active de cette offre existe déjà
    const nowIso = ctx.now().toISOString();
    const existing = ctx.db
      .prepare('SELECT 1 FROM plan_grants WHERE user_id = ? AND plan = ? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?) LIMIT 1')
      .get(user.id, plan, nowIso);
    if (existing || ctx.access.planInfo(user.id).plan === plan) {
      out.unchanged++;
      continue;
    }
    ctx.access.grant(user.id, plan as 'pro', 'attribution par configuration du serveur (SPORTIQ_GRANT_PLANS)', 'env');
    out.applied++;
  }
  return out;
}
