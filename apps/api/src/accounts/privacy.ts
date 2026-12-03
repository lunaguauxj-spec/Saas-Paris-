import type { Db } from '../db.ts';
import type { AuthService, User } from './auth.ts';
import type { AccessService } from './access.ts';
import type { ConsentService } from './consents.ts';
import type { BillingService } from '../billing/stripe.ts';
import { AuthError } from './auth.ts';

/**
 * Droits RGPD : accès / portabilité (export) et effacement (suppression du compte).
 *
 * Suppression : les données personnelles sont effacées (sessions, favoris, historique, alertes,
 * notifications, conversations) et le compte est pseudonymisé (adresse e-mail, nom et mot de passe
 * supprimés). Sont conservés, sans lien avec une adresse e-mail : les paiements et factures
 * (obligation comptable), les preuves de consentement et le journal de consommation des quotas
 * (immuable). L'abonnement Stripe actif est résilié immédiatement avant toute suppression.
 */
export class PrivacyService {
  constructor(
    private readonly db: Db,
    private readonly auth: AuthService,
    private readonly access: AccessService,
    private readonly consents: ConsentService,
    private readonly billing: BillingService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  export(user: User) {
    const all = (sql: string) => this.db.prepare(sql).all(user.id);
    const conversations = (all('SELECT id, title, event_id, created_at, updated_at FROM conversations WHERE user_id = ? ORDER BY created_at') as Array<Record<string, unknown>>).map((c) => ({
      ...c,
      messages: this.db.prepare('SELECT role, content, created_at FROM conversation_messages WHERE conversation_id = ? ORDER BY id').all(String(c.id)),
    }));
    return {
      exportedAt: this.now().toISOString(),
      notice: 'Export de vos données SportIQ (article 15 et 20 du RGPD).',
      account: { id: user.id, email: user.email, name: user.name, createdAt: user.createdAt, preferences: user.prefs },
      plan: this.access.planInfo(user.id),
      favorites: all('SELECT kind, ref, label, sport, created_at FROM favorites WHERE user_id = ? ORDER BY id'),
      viewedAnalyses: all('SELECT event_id, viewed_at FROM user_history WHERE user_id = ? ORDER BY viewed_at'),
      alerts: all('SELECT * FROM alerts WHERE user_id = ? ORDER BY id'),
      notifications: all('SELECT title, body, link, read_at, created_at FROM notifications WHERE user_id = ? ORDER BY id'),
      conversations,
      usage: all('SELECT kind, ref, day_key, outcome, plan, created_at FROM usage_events WHERE user_id = ? ORDER BY id'),
      subscriptions: all('SELECT plan, status, current_period_end, cancel_at_period_end, canceled_at, created_at FROM subscriptions WHERE user_id = ? ORDER BY created_at'),
      lifetimePurchases: all('SELECT amount, currency, status, created_at FROM lifetime_purchases WHERE user_id = ?'),
      planGrants: all('SELECT plan, reason, created_at, expires_at, revoked_at FROM plan_grants WHERE user_id = ?'),
      payments: all('SELECT kind, description, amount, currency, status, invoice_url, created_at FROM payments WHERE user_id = ? ORDER BY created_at'),
      consents: this.consents.list(user.id),
    };
  }

  async deleteAccount(user: User, password: string): Promise<{ subscriptionCancelled: boolean }> {
    if (!(await this.auth.verifyUserPassword(user.id, password))) throw new AuthError(401, 'Mot de passe incorrect.');
    // Résiliation d'abord : si elle échoue, rien n'est supprimé (aucun prélèvement possible sur un compte effacé).
    const subscriptionCancelled = await this.billing.cancelForAccountDeletion(user);
    const at = this.now().toISOString();
    const run = (sql: string, ...args: Array<string | number | null>) => this.db.prepare(sql).run(...args);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const table of ['sessions', 'password_resets', 'favorites', 'user_history', 'alerts', 'notifications', 'conversations']) run(`DELETE FROM ${table} WHERE user_id = ?`, user.id);
      run('UPDATE plan_grants SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', at, user.id);
      run('DELETE FROM login_attempts WHERE key IN (?, ?)', `email:${user.email}`, `reset:email:${user.email}`);
      run(
        "UPDATE users SET email = ?, name = 'Compte supprimé', password_hash = '!deleted', prefs = '{}', deleted_at = ? WHERE id = ?",
        `supprime-${user.id}@compte-supprime.invalid`,
        at,
        user.id,
      );
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    return { subscriptionCancelled };
  }
}
