import Stripe from 'stripe';
import type { Db } from '../db.ts';
import type { User } from '../accounts/auth.ts';
import type { AccessService } from '../accounts/access.ts';
import type { UserDataService } from '../accounts/userdata.ts';
import { PLANS, type PaidPlanId } from './plans.ts';
import { NullMailer, escapeHtml, layoutHtml, type Mailer } from '../email/mailer.ts';
import { CONSENT_TEXTS } from '../legal/legal.ts';

/**
 * Facturation Stripe.
 *  - Starter et Pro : abonnements mensuels (Checkout en mode `subscription`).
 *  - Lifetime : paiement unique (Checkout en mode `payment`, facture générée).
 *  - Changement de plan (upgrade/downgrade avec prorata), annulation en fin de période, reprise.
 *  - Portail client Stripe : moyens de paiement, factures.
 *  - Webhooks signés et idempotents : seule source de vérité pour accorder ou retirer l'accès.
 * Sans configuration, toutes les routes de paiement renvoient une erreur explicite : aucun
 * paiement n'est jamais simulé.
 */

export interface BillingConfig {
  secretKey?: string;
  webhookSecret?: string;
  prices: Partial<Record<PaidPlanId, string>>;
  appUrl: string;
}

/**
 * URL publique de l'application : APP_URL si elle est définie, sinon l'adresse fournie
 * automatiquement par l'hébergeur (Render, Railway, Fly.io), sinon localhost.
 */
export function publicUrlFromEnv(env: NodeJS.ProcessEnv = process.env): string {
  const url =
    env.APP_URL ||
    env.RENDER_EXTERNAL_URL ||
    (env.RAILWAY_PUBLIC_DOMAIN ? `https://${env.RAILWAY_PUBLIC_DOMAIN}` : '') ||
    (env.FLY_APP_NAME ? `https://${env.FLY_APP_NAME}.fly.dev` : '') ||
    `http://localhost:${env.PORT ?? 8787}`;
  return url.replace(/\/$/, '');
}

export function billingConfigFromEnv(env: NodeJS.ProcessEnv = process.env): BillingConfig {
  return {
    secretKey: env.STRIPE_SECRET_KEY || undefined,
    webhookSecret: env.STRIPE_WEBHOOK_SECRET || undefined,
    prices: { starter: env.STRIPE_PRICE_STARTER || undefined, pro: env.STRIPE_PRICE_PRO || undefined, lifetime: env.STRIPE_PRICE_LIFETIME || undefined },
    appUrl: publicUrlFromEnv(env),
  };
}

export class BillingError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code = 'billing_error',
  ) {
    super(message);
  }
}

type Row = Record<string, unknown>;
const iso = (unix?: number | null) => (unix ? new Date(unix * 1000).toISOString() : null);

export class BillingService {
  private readonly stripe: Stripe | null;
  /** Prix Stripe déjà vérifiés (identifiant → horodatage) : évite un appel API à chaque paiement. */
  private readonly verifiedPrices = new Map<string, number>();

  constructor(
    private readonly db: Db,
    private readonly cfg: BillingConfig,
    private readonly access: AccessService,
    private readonly userData: UserDataService,
    client?: Stripe,
    private readonly mailer: Mailer = new NullMailer(),
  ) {
    this.stripe = client ?? (cfg.secretKey ? new Stripe(cfg.secretKey, { maxNetworkRetries: 2, appInfo: { name: 'SportIQ' } }) : null);
  }

  status() {
    const missing: string[] = [];
    if (!this.cfg.secretKey && !this.stripe) missing.push('STRIPE_SECRET_KEY');
    if (!this.cfg.webhookSecret) missing.push('STRIPE_WEBHOOK_SECRET');
    for (const p of ['starter', 'pro', 'lifetime'] as const) if (!this.cfg.prices[p]) missing.push(`STRIPE_PRICE_${p.toUpperCase()}`);
    return {
      configured: missing.length === 0,
      missing,
      checkoutAvailable: { starter: !!(this.stripe && this.cfg.prices.starter), pro: !!(this.stripe && this.cfg.prices.pro), lifetime: !!(this.stripe && this.cfg.prices.lifetime) },
    };
  }

  private client(): Stripe {
    if (!this.stripe) throw new BillingError(503, 'Le paiement n’est pas encore configuré sur ce serveur (Stripe non connecté). Aucun paiement ne peut être effectué.', 'billing_not_configured');
    return this.stripe;
  }

  private priceFor(plan: PaidPlanId): string {
    const p = this.cfg.prices[plan];
    if (!p) throw new BillingError(503, `Le tarif ${PLANS[plan].name} n’est pas configuré (STRIPE_PRICE_${plan.toUpperCase()}).`, 'billing_not_configured');
    return p;
  }

  /**
   * Garde-fou : le prix Stripe configuré doit correspondre exactement au tarif affiché
   * (montant, devise, mensuel pour Starter/Pro, paiement unique pour Lifetime). Sinon le
   * paiement est bloqué : un client ne peut jamais être débité d'un autre montant que celui annoncé.
   */
  async verifyPrice(plan: PaidPlanId): Promise<void> {
    const id = this.priceFor(plan);
    const at = this.verifiedPrices.get(id);
    if (at && Date.now() - at < 10 * 60_000) return;
    const price = await this.client().prices.retrieve(id);
    const want = PLANS[plan];
    const problems: string[] = [];
    if (!price.active) problems.push('prix inactif');
    if (price.currency !== want.currency) problems.push(`devise ${price.currency} au lieu de ${want.currency}`);
    if (price.unit_amount !== want.priceCents) problems.push(`montant ${price.unit_amount ?? '?'} centimes au lieu de ${want.priceCents}`);
    if (plan === 'lifetime') {
      if (price.type !== 'one_time') problems.push('doit être un paiement unique');
    } else if (price.type !== 'recurring' || price.recurring?.interval !== 'month' || (price.recurring?.interval_count ?? 1) !== 1) problems.push('doit être un abonnement mensuel');
    if (problems.length) {
      this.verifiedPrices.delete(id);
      throw new BillingError(503, `Le tarif Stripe configuré pour ${want.name} ne correspond pas au prix affiché (${problems.join(', ')}). Paiement bloqué par sécurité.`, 'billing_price_mismatch');
    }
    this.verifiedPrices.set(id, Date.now());
  }

  /** Vérifie les trois tarifs (au démarrage du serveur) ; renvoie les anomalies sans lever d'exception. */
  async verifyAllPrices(): Promise<string[]> {
    const issues: string[] = [];
    for (const plan of ['starter', 'pro', 'lifetime'] as const) {
      try {
        await this.verifyPrice(plan);
      } catch (e) {
        issues.push(e instanceof Error ? e.message : String(e));
      }
    }
    return issues;
  }

  planForPrice(priceId: string | undefined, fallback?: string): 'starter' | 'pro' | null {
    if (priceId && priceId === this.cfg.prices.pro) return 'pro';
    if (priceId && priceId === this.cfg.prices.starter) return 'starter';
    if (fallback === 'pro' || fallback === 'starter') return fallback;
    return null;
  }

  private async ensureCustomer(user: User): Promise<string> {
    if (user.stripeCustomerId) return user.stripeCustomerId;
    const c = await this.client().customers.create({ email: user.email, name: user.name, metadata: { user_id: user.id } });
    this.db.prepare('UPDATE users SET stripe_customer_id = ? WHERE id = ?').run(c.id, user.id);
    return c.id;
  }

  private activeStripeSub(userId: string): Row | undefined {
    return this.db.prepare("SELECT * FROM subscriptions WHERE user_id = ? AND status IN ('active', 'trialing', 'past_due') ORDER BY updated_at DESC LIMIT 1").get(userId) as Row | undefined;
  }

  async checkout(user: User, plan: PaidPlanId, extraMetadata: Record<string, string> = {}): Promise<{ url: string; id: string }> {
    if (!['starter', 'pro', 'lifetime'].includes(plan)) throw new BillingError(400, 'Offre inconnue.');
    const stripe = this.client();
    const price = this.priceFor(plan);
    const info = this.access.planInfo(user.id);
    if (plan === 'lifetime' && info.lifetime) throw new BillingError(409, 'Vous disposez déjà de SportIQ Lifetime.');
    if (plan === 'starter' && info.plan === 'lifetime') throw new BillingError(409, 'Votre accès Lifetime inclut déjà tout Starter.');
    if (plan !== 'lifetime' && this.activeStripeSub(user.id)) throw new BillingError(409, 'Vous avez déjà un abonnement actif : utilisez « Changer de plan ».', 'use_change_plan');
    await this.verifyPrice(plan);
    const customer = await this.ensureCustomer(user);
    const meta = { ...extraMetadata, user_id: user.id, plan };
    const base = {
      customer,
      client_reference_id: user.id,
      line_items: [{ price, quantity: 1 }],
      metadata: meta,
      success_url: `${this.cfg.appUrl}/#/settings/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${this.cfg.appUrl}/#/pricing?checkout=cancelled`,
    };
    const session =
      plan === 'lifetime'
        ? await stripe.checkout.sessions.create({ ...base, mode: 'payment', payment_intent_data: { metadata: meta }, invoice_creation: { enabled: true } })
        : await stripe.checkout.sessions.create({ ...base, mode: 'subscription', subscription_data: { metadata: meta } });
    if (!session.url) throw new BillingError(502, 'Stripe n’a pas renvoyé d’URL de paiement.');
    return { url: session.url, id: session.id };
  }

  /** Vérifie une session Checkout au retour du paiement (complète la synchronisation si le webhook n'est pas encore arrivé). */
  async confirmCheckout(user: User, sessionId: string) {
    const stripe = this.client();
    const s = await stripe.checkout.sessions.retrieve(sessionId);
    if (s.client_reference_id !== user.id && s.metadata?.user_id !== user.id) throw new BillingError(403, 'Cette session de paiement ne vous appartient pas.');
    if (s.status !== 'complete') return { status: s.status ?? 'open', paymentStatus: s.payment_status, plan: this.access.planInfo(user.id).plan };
    await this.applyCheckoutSession(s);
    return { status: s.status, paymentStatus: s.payment_status, plan: this.access.planInfo(user.id).plan };
  }

  async changePlan(user: User, plan: 'starter' | 'pro') {
    const stripe = this.client();
    const price = this.priceFor(plan);
    const local = this.activeStripeSub(user.id);
    if (!local) throw new BillingError(409, 'Aucun abonnement actif à modifier : choisissez une offre sur la page Tarifs.');
    if (local.plan === plan) throw new BillingError(409, `Vous êtes déjà abonné à ${PLANS[plan].name}.`);
    await this.verifyPrice(plan);
    const sub = await stripe.subscriptions.retrieve(String(local.id));
    const item = sub.items.data[0];
    if (!item) throw new BillingError(502, 'Abonnement Stripe sans élément facturable.');
    const updated = await stripe.subscriptions.update(sub.id, {
      items: [{ id: item.id, price }],
      proration_behavior: 'create_prorations',
      cancel_at_period_end: false,
      metadata: { ...sub.metadata, user_id: user.id, plan },
    });
    this.upsertSubscription(updated, user.id);
    return this.access.planInfo(user.id);
  }

  async cancel(user: User) {
    const local = this.activeStripeSub(user.id);
    if (!local) throw new BillingError(409, 'Aucun abonnement actif à annuler.');
    const updated = await this.client().subscriptions.update(String(local.id), { cancel_at_period_end: true });
    this.upsertSubscription(updated, user.id);
    return this.access.planInfo(user.id);
  }

  async resume(user: User) {
    const local = this.activeStripeSub(user.id);
    if (!local || !local.cancel_at_period_end) throw new BillingError(409, 'Aucune annulation programmée à reprendre.');
    const updated = await this.client().subscriptions.update(String(local.id), { cancel_at_period_end: false });
    this.upsertSubscription(updated, user.id);
    return this.access.planInfo(user.id);
  }

  async portal(user: User): Promise<{ url: string }> {
    if (!user.stripeCustomerId) throw new BillingError(409, 'Aucun compte de facturation Stripe associé : souscrivez d’abord une offre.');
    const s = await this.client().billingPortal.sessions.create({ customer: user.stripeCustomerId, return_url: `${this.cfg.appUrl}/#/settings/billing` });
    return { url: s.url };
  }

  /** Historique : paiements enregistrés via webhooks + factures Stripe (si joignable). */
  async invoices(user: User) {
    type Item = { id: string; kind: string; description: string; amount: number; currency: string; status: string; invoiceUrl: string | null; invoicePdf: string | null; createdAt: string };
    const local: Item[] = (this.db.prepare('SELECT * FROM payments WHERE user_id = ? ORDER BY created_at DESC LIMIT 100').all(user.id) as Row[]).map((r) => ({
      id: String(r.id),
      kind: String(r.kind),
      description: String(r.description),
      amount: Number(r.amount),
      currency: String(r.currency),
      status: String(r.status),
      invoiceUrl: (r.invoice_url as string) ?? null,
      invoicePdf: (r.invoice_pdf as string) ?? null,
      createdAt: String(r.created_at),
    }));
    let stripeInvoices: Item[] = [];
    let warning: string | null = null;
    if (this.stripe && user.stripeCustomerId) {
      try {
        const list = await this.stripe.invoices.list({ customer: user.stripeCustomerId, limit: 24 });
        stripeInvoices = list.data.map((i) => ({
          id: i.id ?? '',
          kind: 'invoice',
          description: i.lines?.data?.[0]?.description ?? i.number ?? 'Facture',
          amount: i.amount_paid || i.amount_due,
          currency: i.currency,
          status: String(i.status ?? 'unknown'),
          invoiceUrl: i.hosted_invoice_url ?? null,
          invoicePdf: i.invoice_pdf ?? null,
          createdAt: iso(i.created)!,
        }));
      } catch (e) {
        warning = `Factures Stripe momentanément indisponibles : ${(e as Error).message}`;
      }
    }
    const seen = new Set(stripeInvoices.map((i) => i.id));
    return { items: [...stripeInvoices, ...local.filter((l) => !seen.has(l.id))].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), warning };
  }

  /* ------------------------------ webhooks ------------------------------ */

  async handleWebhook(raw: Buffer, signature: string | undefined): Promise<{ received: true; duplicate?: boolean; type: string }> {
    if (!this.cfg.webhookSecret) throw new BillingError(503, 'STRIPE_WEBHOOK_SECRET non configuré.', 'billing_not_configured');
    const stripe = this.client();
    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(raw, signature ?? '', this.cfg.webhookSecret);
    } catch (e) {
      throw new BillingError(400, `Signature de webhook invalide : ${(e as Error).message}`, 'invalid_signature');
    }
    const done = this.db.prepare('SELECT processed FROM stripe_events WHERE id = ?').get(event.id) as Row | undefined;
    if (done && Number(done.processed) === 1) return { received: true, duplicate: true, type: event.type };
    try {
      await this.dispatch(event);
      this.db
        .prepare('INSERT INTO stripe_events (id, type, received_at, processed) VALUES (?, ?, ?, 1) ON CONFLICT(id) DO UPDATE SET processed = 1, error = NULL')
        .run(event.id, event.type, new Date().toISOString());
    } catch (e) {
      this.db
        .prepare('INSERT INTO stripe_events (id, type, received_at, processed, error) VALUES (?, ?, ?, 0, ?) ON CONFLICT(id) DO UPDATE SET error = excluded.error')
        .run(event.id, event.type, new Date().toISOString(), (e as Error).message.slice(0, 500));
      throw e; // Stripe réessaiera la livraison
    }
    return { received: true, type: event.type };
  }

  private async dispatch(event: Stripe.Event): Promise<void> {
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        await this.applyCheckoutSession(event.data.object as Stripe.Checkout.Session);
        break;
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        this.upsertSubscription(event.data.object as Stripe.Subscription);
        break;
      case 'invoice.paid':
        this.recordInvoice(event.data.object as Stripe.Invoice, 'paid');
        break;
      case 'invoice.payment_failed': {
        const inv = event.data.object as Stripe.Invoice;
        this.recordInvoice(inv, 'failed');
        const uid = this.userIdForCustomer(String(inv.customer ?? ''));
        if (uid) this.userData.notify(uid, 'Échec du paiement', 'Le renouvellement de votre abonnement a échoué. Mettez à jour votre moyen de paiement pour conserver l’accès.', '#/settings/billing');
        break;
      }
      case 'charge.refunded': {
        const ch = event.data.object as Stripe.Charge;
        const pi = typeof ch.payment_intent === 'string' ? ch.payment_intent : ch.payment_intent?.id;
        if (pi && ch.refunded) {
          this.db.prepare("UPDATE lifetime_purchases SET status = 'refunded', updated_at = ? WHERE payment_intent_id = ?").run(new Date().toISOString(), pi);
        }
        break;
      }
      default:
        break; // événement non utilisé : accusé de réception
    }
  }

  private userIdForCustomer(customerId: string): string | null {
    const r = this.db.prepare('SELECT id FROM users WHERE stripe_customer_id = ?').get(customerId) as Row | undefined;
    return r ? String(r.id) : null;
  }

  private async applyCheckoutSession(s: Stripe.Checkout.Session): Promise<void> {
    const userId = s.client_reference_id ?? s.metadata?.user_id ?? this.userIdForCustomer(String(s.customer ?? ''));
    if (!userId) throw new Error(`Session ${s.id} : utilisateur introuvable`);
    if (s.customer && typeof s.customer === 'string') this.db.prepare('UPDATE users SET stripe_customer_id = COALESCE(stripe_customer_id, ?) WHERE id = ?').run(s.customer, userId);
    if (s.mode === 'payment' && s.metadata?.plan === 'lifetime') {
      if (s.payment_status !== 'paid') return; // paiement différé : attendre async_payment_succeeded
      const now = new Date().toISOString();
      const pi = typeof s.payment_intent === 'string' ? s.payment_intent : (s.payment_intent?.id ?? null);
      const res = this.db
        .prepare("INSERT OR IGNORE INTO lifetime_purchases (id, user_id, checkout_session_id, payment_intent_id, amount, currency, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'paid', ?, ?)")
        .run(`lt_${s.id}`, userId, s.id, pi, s.amount_total ?? 0, s.currency ?? 'eur', now, now);
      if (Number(res.changes) > 0) {
        this.db
          .prepare("INSERT OR IGNORE INTO payments (id, user_id, kind, description, amount, currency, status, created_at) VALUES (?, ?, 'lifetime', 'SportIQ Lifetime — paiement unique', ?, ?, 'paid', ?)")
          .run(`pay_${s.id}`, userId, s.amount_total ?? 0, s.currency ?? 'eur', now);
        this.userData.notify(userId, 'Bienvenue parmi les membres fondateurs', 'Votre accès SportIQ Lifetime est actif.', '#/settings/billing');
        await this.sendPurchaseConfirmation(s.id, userId, 'lifetime', s.amount_total ?? PLANS.lifetime.priceCents ?? 0, s.currency ?? 'eur');
        // Un abonnement en cours devient inutile : il est arrêté avec prorata.
        const sub = this.activeStripeSub(userId);
        if (sub && this.stripe) {
          const cancelled = await this.stripe.subscriptions.cancel(String(sub.id), { prorate: true });
          this.upsertSubscription(cancelled, userId);
        }
      }
      return;
    }
    if (s.mode === 'subscription' && s.subscription) {
      const sub = typeof s.subscription === 'string' ? await this.client().subscriptions.retrieve(s.subscription) : s.subscription;
      this.upsertSubscription(sub, userId);
      const plan = this.planForPrice(sub.items?.data?.[0]?.price?.id, sub.metadata?.plan);
      if (plan) await this.sendPurchaseConfirmation(s.id, userId, plan, s.amount_total ?? PLANS[plan].priceCents ?? 0, s.currency ?? 'eur');
    }
  }

  /**
   * Confirmation de commande sur support durable (e-mail), une seule fois par session de paiement :
   * offre, prix, et rappel de la demande d'accès immédiat avec renonciation au droit de rétractation.
   * Un échec d'envoi n'empêche jamais l'activation de l'accès.
   */
  private async sendPurchaseConfirmation(sessionId: string, userId: string, plan: PaidPlanId, amountCents: number, currency: string): Promise<void> {
    if (!this.mailer.configured) return;
    const inserted = this.db.prepare('INSERT OR IGNORE INTO purchase_confirmations (checkout_session_id, user_id, created_at) VALUES (?, ?, ?)').run(sessionId, userId, new Date().toISOString());
    if (Number(inserted.changes) === 0) return;
    const u = this.db.prepare('SELECT email, name FROM users WHERE id = ? AND deleted_at IS NULL').get(userId) as Row | undefined;
    if (!u) return;
    const amount = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: currency.toUpperCase() }).format(amountCents / 100);
    const p = PLANS[plan];
    const billing = p.billing === 'monthly' ? `${amount} par mois, sans engagement, résiliable à tout moment depuis votre compte` : `${amount}, paiement unique`;
    const date = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    const lines = [
      `Bonjour ${String(u.name)},`,
      `Merci pour votre commande du ${date}. Votre offre ${p.name} est active.`,
      `Offre : ${p.name} — ${billing}.`,
      `Vous avez déclaré : « ${CONSENT_TEXTS.withdrawal_waiver} »`,
      `Conditions générales de vente : ${this.cfg.appUrl}/#/legal/cgv`,
    ];
    try {
      await this.mailer.send({
        to: String(u.email),
        toName: String(u.name),
        subject: `Confirmation de votre commande SportIQ — ${p.name}`,
        text: `${lines.join('\n\n')}\n\nGérer mon abonnement : ${this.cfg.appUrl}/#/settings/billing\n\nSportIQ`,
        html: layoutHtml(`Votre offre ${p.name} est active`, lines.map(escapeHtml), { label: 'Gérer mon abonnement', url: `${this.cfg.appUrl}/#/settings/billing` }),
      });
    } catch (e) {
      console.error(`Confirmation de commande ${sessionId} non envoyée :`, e instanceof Error ? e.message : e);
    }
  }

  /**
   * Avant la suppression d'un compte : résilie immédiatement l'abonnement Stripe actif, pour
   * qu'aucun prélèvement ne survienne après la suppression. Refuse si la résiliation est impossible.
   */
  async cancelForAccountDeletion(user: User): Promise<boolean> {
    const local = this.activeStripeSub(user.id);
    if (!local) return false;
    if (!this.stripe) throw new BillingError(503, 'Impossible de résilier votre abonnement pour le moment (paiement non configuré). Contactez le support avant de supprimer votre compte.', 'billing_not_configured');
    const cancelled = await this.stripe.subscriptions.cancel(String(local.id));
    this.upsertSubscription(cancelled, user.id);
    return true;
  }

  upsertSubscription(sub: Stripe.Subscription, knownUserId?: string): void {
    const userId = knownUserId ?? sub.metadata?.user_id ?? this.userIdForCustomer(String(typeof sub.customer === 'string' ? sub.customer : sub.customer?.id));
    if (!userId) throw new Error(`Abonnement ${sub.id} : utilisateur introuvable`);
    const item = sub.items?.data?.[0];
    const plan = this.planForPrice(item?.price?.id, sub.metadata?.plan);
    if (!plan) throw new Error(`Abonnement ${sub.id} : tarif non reconnu (${item?.price?.id})`);
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO subscriptions (id, user_id, plan, status, price_id, current_period_end, cancel_at_period_end, canceled_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET plan = excluded.plan, status = excluded.status, price_id = excluded.price_id, current_period_end = excluded.current_period_end,
           cancel_at_period_end = excluded.cancel_at_period_end, canceled_at = excluded.canceled_at, updated_at = excluded.updated_at`,
      )
      .run(sub.id, userId, plan, sub.status, item?.price?.id ?? '', iso(item?.current_period_end), sub.cancel_at_period_end ? 1 : 0, iso(sub.canceled_at), iso(sub.created) ?? now, now);
  }

  private recordInvoice(inv: Stripe.Invoice, status: 'paid' | 'failed'): void {
    const userId = this.userIdForCustomer(String(typeof inv.customer === 'string' ? inv.customer : inv.customer?.id));
    if (!userId || !inv.id) return;
    this.db
      .prepare(
        `INSERT INTO payments (id, user_id, kind, description, amount, currency, status, invoice_url, invoice_pdf, created_at) VALUES (?, ?, 'invoice', ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET status = excluded.status, invoice_url = excluded.invoice_url, invoice_pdf = excluded.invoice_pdf`,
      )
      .run(
        inv.id,
        userId,
        inv.lines?.data?.[0]?.description ?? `Facture ${inv.number ?? ''}`.trim(),
        status === 'paid' ? inv.amount_paid : inv.amount_due,
        inv.currency,
        status,
        inv.hosted_invoice_url ?? null,
        inv.invoice_pdf ?? null,
        iso(inv.created) ?? new Date().toISOString(),
      );
  }
}
