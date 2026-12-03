/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Stripe from 'stripe';
import { Client, startEnv, type TestEnv } from './helpers.ts';
import { MemoryMailer } from '../src/email/mailer.ts';
import { CONSENT_TEXTS, LEGAL_VERSION } from '../src/legal/legal.ts';

/**
 * Stripe n'est pas joignable depuis l'environnement de test et aucune clé n'est configurée :
 *  - les signatures de webhooks sont générées et vérifiées par le SDK officiel (hors ligne) ;
 *  - les appels à l'API Stripe sont remplacés par un double de test qui enregistre les paramètres.
 * Ces tests vérifient NOTRE logique (accès accordé/retiré, idempotence, sécurité), pas Stripe.
 */

const WHSEC = 'whsec_test_secret_for_signatures';
const PRICES = { starter: 'price_starter_test', pro: 'price_pro_test', lifetime: 'price_lifetime_test' };
const real = new Stripe('sk_test_offline_only');

function fakeStripe() {
  const calls: Record<string, any[]> = {};
  const rec = (k: string, v: any) => (calls[k] ??= []).push(v);
  const subs = new Map<string, any>();
  const fake: any = {
    customers: { create: async (p: any) => (rec('customers.create', p), { id: `cus_${Object.keys(calls).length}_${Date.now()}` }) },
    checkout: {
      sessions: {
        create: async (p: any) => (rec('checkout.create', p), { id: 'cs_test_1', url: 'https://checkout.stripe.test/cs_test_1' }),
        retrieve: async (id: string) => (rec('checkout.retrieve', id), fake._sessions[id]),
      },
    },
    subscriptions: {
      retrieve: async (id: string) => (rec('subs.retrieve', id), subs.get(id)),
      update: async (id: string, p: any) => {
        rec('subs.update', { id, ...p });
        const s = subs.get(id);
        if (p.items) s.items.data[0].price.id = p.items[0].price;
        if (p.cancel_at_period_end !== undefined) s.cancel_at_period_end = p.cancel_at_period_end;
        if (p.metadata) s.metadata = p.metadata;
        return s;
      },
      cancel: async (id: string, p: any) => {
        rec('subs.cancel', { id, ...p });
        const s = subs.get(id);
        s.status = 'canceled';
        return s;
      },
    },
    prices: {
      retrieve: async (id: string) => {
        rec('prices.retrieve', id);
        const spec: Record<string, any> = {
          price_starter_test: { unit_amount: 1000, type: 'recurring', recurring: { interval: 'month', interval_count: 1 } },
          price_pro_test: { unit_amount: 1900, type: 'recurring', recurring: { interval: 'month', interval_count: 1 } },
          price_lifetime_test: { unit_amount: 9900, type: 'one_time', recurring: null },
          price_wrong_amount: { unit_amount: 1500, type: 'recurring', recurring: { interval: 'month', interval_count: 1 } },
        };
        return { id, active: true, currency: 'eur', ...spec[id] };
      },
    },
    billingPortal: { sessions: { create: async (p: any) => (rec('portal.create', p), { url: 'https://billing.stripe.test/session' }) } },
    invoices: { list: async (p: any) => (rec('invoices.list', p), { data: [] }) },
    webhooks: real.webhooks,
    _sessions: {} as Record<string, any>,
  };
  return { fake: fake as Stripe, calls, subs, raw: fake };
}

function subObject(id: string, userId: string, customer: string, price: string, status = 'active', extra: any = {}) {
  return {
    id,
    object: 'subscription',
    customer,
    status,
    cancel_at_period_end: false,
    canceled_at: null,
    created: Math.floor(Date.now() / 1000),
    metadata: { user_id: userId },
    items: { data: [{ id: `si_${id}`, price: { id: price }, current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400 }] },
    ...extra,
  };
}

async function sendWebhook(base: string, event: any, secret = WHSEC) {
  const payload = JSON.stringify(event);
  const header = real.webhooks.generateTestHeaderString({ payload, secret });
  const res = await fetch(`${base}/api/billing/webhook`, { method: 'POST', headers: { 'stripe-signature': header, 'content-type': 'application/json' }, body: payload });
  return { status: res.status, body: (await res.json()) as any };
}

describe('Stripe non configuré : aucun paiement simulé', () => {
  let env: TestEnv;
  beforeAll(async () => {
    env = await startEnv();
  });
  afterAll(() => env.close());
  it('checkout, portail et webhooks renvoient une erreur explicite', async () => {
    const c = new Client(env.base);
    await c.signup('nopay@example.test');
    const r = await c.post('/api/billing/checkout', { plan: 'pro', withdrawalWaiver: true });
    expect(r.status).toBe(503);
    expect(r.body.code).toBe('billing_not_configured');
    expect((await c.get('/api/me')).body.plan).toBe('none');
    const plans = (await c.get('/api/plans')).body;
    expect(plans.billing.configured).toBe(false);
    expect(plans.plans.map((p: any) => p.priceCents)).toEqual([1000, 1900, 9900]);
    expect((await fetch(`${env.base}/api/billing/webhook`, { method: 'POST', body: '{}' })).status).toBe(503);
  });
});

describe('Stripe configuré (double de test + vraies signatures)', () => {
  let env: TestEnv;
  let s: ReturnType<typeof fakeStripe>;
  let c: Client;
  let userId: string;
  beforeAll(async () => {
    s = fakeStripe();
    env = await startEnv({ stripe: s.fake, billing: { secretKey: 'sk_test_x', webhookSecret: WHSEC, prices: PRICES, appUrl: 'http://127.0.0.1' } });
    c = new Client(env.base);
    userId = (await c.signup('payer@example.test')).user.id;
  });
  afterAll(() => env.close());

  it('checkout Starter : client Stripe créé, session d’abonnement avec métadonnées', async () => {
    const r = await c.post('/api/billing/checkout', { plan: 'starter', withdrawalWaiver: true });
    expect(r.status).toBe(200);
    expect(r.body.url).toContain('checkout.stripe.test');
    const p = s.calls['checkout.create'][0];
    expect(p).toMatchObject({ mode: 'subscription', client_reference_id: userId, line_items: [{ price: PRICES.starter, quantity: 1 }], metadata: { user_id: userId, plan: 'starter' } });
    expect(p.success_url).toContain('{CHECKOUT_SESSION_ID}');
    expect((await c.get('/api/me')).body.plan).toBe('none'); // pas d'accès avant confirmation par Stripe
  });

  it('webhook à signature invalide refusé', async () => {
    const r = await sendWebhook(env.base, { id: 'evt_bad', type: 'customer.subscription.created', data: { object: {} } }, 'whsec_wrong');
    expect(r.status).toBe(400);
  });

  it('abonnement créé (webhook signé) → accès Starter ; doublon ignoré', async () => {
    const cus = env.ctx.auth.userById(userId)!.stripeCustomerId!;
    const sub = subObject('sub_1', userId, cus, PRICES.starter);
    s.subs.set('sub_1', sub);
    const ev = { id: 'evt_1', object: 'event', type: 'customer.subscription.created', data: { object: sub } };
    expect((await sendWebhook(env.base, ev)).status).toBe(200);
    const me = (await c.get('/api/me')).body;
    expect(me.plan).toBe('starter');
    expect(me.subscription).toMatchObject({ id: 'sub_1', status: 'active', cancelAtPeriodEnd: false });
    expect(me.usage.analyses.remaining).toBe(2);
    expect((await sendWebhook(env.base, ev)).body.duplicate).toBe(true);
  });

  it('facture payée enregistrée dans l’historique', async () => {
    const cus = env.ctx.auth.userById(userId)!.stripeCustomerId!;
    const inv = { id: 'in_1', object: 'invoice', customer: cus, amount_paid: 1000, amount_due: 1000, currency: 'eur', number: 'SIQ-0001', created: Math.floor(Date.now() / 1000), hosted_invoice_url: 'https://invoice.stripe.test/in_1', invoice_pdf: 'https://invoice.stripe.test/in_1.pdf', lines: { data: [{ description: '1 × SportIQ Starter' }] } };
    expect((await sendWebhook(env.base, { id: 'evt_inv', object: 'event', type: 'invoice.paid', data: { object: inv } })).status).toBe(200);
    const b = (await c.get('/api/billing')).body;
    expect(b.invoices.items[0]).toMatchObject({ id: 'in_1', amount: 1000, status: 'paid', invoicePdf: 'https://invoice.stripe.test/in_1.pdf' });
  });

  it('second checkout d’abonnement refusé : il faut changer de plan', async () => {
    const r = await c.post('/api/billing/checkout', { plan: 'pro', withdrawalWaiver: true });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe('use_change_plan');
  });

  it('upgrade Starter → Pro avec prorata', async () => {
    const r = await c.post('/api/billing/change-plan', { plan: 'pro' });
    expect(r.status).toBe(200);
    expect(r.body.plan).toBe('pro');
    expect(s.calls['subs.update'].at(-1)).toMatchObject({ id: 'sub_1', proration_behavior: 'create_prorations', items: [{ id: 'si_sub_1', price: PRICES.pro }] });
  });

  it('downgrade Pro → Starter', async () => {
    expect((await c.post('/api/billing/change-plan', { plan: 'starter' })).body.plan).toBe('starter');
  });

  it('annulation en fin de période puis reprise ; accès conservé jusqu’à la fin', async () => {
    let me = (await c.post('/api/billing/cancel')).body;
    expect(me.subscription.cancelAtPeriodEnd).toBe(true);
    expect(me.plan).toBe('starter');
    me = (await c.post('/api/billing/resume')).body;
    expect(me.subscription.cancelAtPeriodEnd).toBe(false);
  });

  it('échec de paiement : notification ; impayé définitif → accès retiré', async () => {
    const cus = env.ctx.auth.userById(userId)!.stripeCustomerId!;
    const inv = { id: 'in_2', object: 'invoice', customer: cus, amount_paid: 0, amount_due: 1000, currency: 'eur', created: Math.floor(Date.now() / 1000), lines: { data: [] } };
    await sendWebhook(env.base, { id: 'evt_fail', object: 'event', type: 'invoice.payment_failed', data: { object: inv } });
    expect((await c.get('/api/notifications')).body.items[0].title).toBe('Échec du paiement');
    const sub = { ...s.subs.get('sub_1'), status: 'past_due' };
    await sendWebhook(env.base, { id: 'evt_pd', object: 'event', type: 'customer.subscription.updated', data: { object: sub } });
    expect((await c.get('/api/me')).body.plan).toBe('starter'); // délai de grâce Stripe
    await sendWebhook(env.base, { id: 'evt_del', object: 'event', type: 'customer.subscription.deleted', data: { object: { ...sub, status: 'canceled' } } });
    expect((await c.get('/api/me')).body.plan).toBe('none');
  });

  it('portail client Stripe', async () => {
    const r = await c.post('/api/billing/portal');
    expect(r.body.url).toContain('billing.stripe.test');
  });

  it('Lifetime : paiement unique confirmé par webhook → accès à vie ; remboursement → accès retiré', async () => {
    const r = await c.post('/api/billing/checkout', { plan: 'lifetime', withdrawalWaiver: true });
    expect(s.calls['checkout.create'].at(-1)).toMatchObject({ mode: 'payment', invoice_creation: { enabled: true }, metadata: { plan: 'lifetime' } });
    expect(r.status).toBe(200);
    const session = { id: 'cs_life', object: 'checkout.session', mode: 'payment', status: 'complete', payment_status: 'paid', client_reference_id: userId, customer: env.ctx.auth.userById(userId)!.stripeCustomerId, metadata: { user_id: userId, plan: 'lifetime' }, amount_total: 9900, currency: 'eur', payment_intent: 'pi_life' };
    expect((await sendWebhook(env.base, { id: 'evt_life', object: 'event', type: 'checkout.session.completed', data: { object: session } })).status).toBe(200);
    let me = (await c.get('/api/me')).body;
    expect(me.plan).toBe('lifetime');
    expect(me.lifetime.amount).toBe(9900);
    expect((await c.post('/api/billing/checkout', { plan: 'lifetime', withdrawalWaiver: true })).status).toBe(409);
    await sendWebhook(env.base, { id: 'evt_refund', object: 'event', type: 'charge.refunded', data: { object: { id: 'ch_1', object: 'charge', payment_intent: 'pi_life', refunded: true } } });
    me = (await c.get('/api/me')).body;
    expect(me.plan).toBe('none');
  });

  it('confirmation de checkout : session d’un autre utilisateur refusée', async () => {
    s.raw._sessions.cs_other = { id: 'cs_other', status: 'complete', payment_status: 'paid', client_reference_id: 'quelquun-d-autre', metadata: { user_id: 'quelquun-d-autre' } };
    expect((await c.post('/api/billing/confirm', { sessionId: 'cs_other' })).status).toBe(403);
  });
});

describe('Tarif Stripe mal configuré : paiement bloqué', () => {
  let env: TestEnv;
  let s: ReturnType<typeof fakeStripe>;
  beforeAll(async () => {
    s = fakeStripe();
    env = await startEnv({ stripe: s.fake, billing: { secretKey: 'sk_test_x', webhookSecret: WHSEC, prices: { ...PRICES, pro: 'price_wrong_amount', lifetime: 'price_starter_test' }, appUrl: 'http://127.0.0.1' } });
  });
  afterAll(() => env.close());
  it('montant ou type différent du prix affiché → 503 billing_price_mismatch, aucune session créée', async () => {
    const c = new Client(env.base);
    await c.signup('mismatch@example.test');
    const pro = await c.post('/api/billing/checkout', { plan: 'pro', withdrawalWaiver: true });
    expect(pro.status).toBe(503);
    expect(pro.body.code).toBe('billing_price_mismatch');
    expect(pro.body.error).toContain('1500 centimes au lieu de 1900');
    const life = await c.post('/api/billing/checkout', { plan: 'lifetime', withdrawalWaiver: true });
    expect(life.body.code).toBe('billing_price_mismatch');
    expect(life.body.error).toContain('paiement unique');
    expect(s.calls['checkout.create']).toBeUndefined();
    expect((await c.get('/api/me')).body.plan).toBe('none');
    // Le tarif correct reste utilisable
    const ok = await c.post('/api/billing/checkout', { plan: 'starter', withdrawalWaiver: true });
    expect(ok.status).toBe(200);
  });
});

describe('Paiement : renonciation au droit de rétractation, confirmation par e-mail, suppression de compte', () => {
  let env: TestEnv;
  let s: ReturnType<typeof fakeStripe>;
  const mailer = new MemoryMailer();
  beforeAll(async () => {
    s = fakeStripe();
    env = await startEnv({ stripe: s.fake, mailer, billing: { secretKey: 'sk_test_x', webhookSecret: WHSEC, prices: PRICES, appUrl: 'http://127.0.0.1' } });
  });
  afterAll(() => env.close());

  it('sans la case cochée : 400, aucune session Stripe, aucun consentement', async () => {
    const c = new Client(env.base);
    const id = (await c.signup('renonce@example.test')).user.id;
    const r = await c.post('/api/billing/checkout', { plan: 'pro' });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('withdrawal_consent_required');
    expect(s.calls['checkout.create']).toBeUndefined();
    expect((env.ctx.db.prepare("SELECT COUNT(*) AS n FROM consents WHERE user_id = ? AND kind = 'withdrawal_waiver'").get(id) as any).n).toBe(0);
  });

  it('case cochée : consentement enregistré (texte exact, version, session) et transmis à Stripe', async () => {
    const c = new Client(env.base);
    const id = (await c.signup('consent@example.test')).user.id;
    const r = await c.post('/api/billing/checkout', { plan: 'lifetime', withdrawalWaiver: true });
    expect(r.status).toBe(200);
    expect(s.calls['checkout.create'].at(-1).metadata).toMatchObject({ withdrawal_waiver: LEGAL_VERSION, plan: 'lifetime', user_id: id });
    const row = env.ctx.db.prepare("SELECT * FROM consents WHERE user_id = ? AND kind = 'withdrawal_waiver'").get(id) as any;
    expect(row).toMatchObject({ version: LEGAL_VERSION, text: CONSENT_TEXTS.withdrawal_waiver, context: `checkout:lifetime:${r.body.id}` });
    expect(() => env.ctx.db.prepare('DELETE FROM consents WHERE id = ?').run(row.id)).toThrow(/immutable/);
  });

  it('paiement confirmé : un seul e-mail de confirmation (rappel de la renonciation), même en cas de doublon', async () => {
    const id = env.ctx.auth.userByEmail('consent@example.test')!.id;
    const session = { id: 'cs_confirm', object: 'checkout.session', mode: 'payment', status: 'complete', payment_status: 'paid', client_reference_id: id, customer: env.ctx.auth.userById(id)!.stripeCustomerId, metadata: { user_id: id, plan: 'lifetime' }, amount_total: 9900, currency: 'eur', payment_intent: 'pi_confirm' };
    await sendWebhook(env.base, { id: 'evt_c1', object: 'event', type: 'checkout.session.completed', data: { object: session } });
    await sendWebhook(env.base, { id: 'evt_c2', object: 'event', type: 'checkout.session.async_payment_succeeded', data: { object: session } });
    const mails = mailer.sent.filter((m) => m.subject.startsWith('Confirmation de votre commande'));
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe('consent@example.test');
    expect(mails[0].subject).toContain('Lifetime');
    expect(mails[0].text).toContain(CONSENT_TEXTS.withdrawal_waiver);
    expect(mails[0].text).toContain('/#/legal/cgv');
  });

  it('suppression du compte : l’abonnement Stripe actif est résilié immédiatement avant l’effacement', async () => {
    const c = new Client(env.base);
    const id = (await c.signup('abonne-supprime@example.test')).user.id;
    await c.post('/api/billing/checkout', { plan: 'starter', withdrawalWaiver: true });
    const cus = env.ctx.auth.userById(id)!.stripeCustomerId!;
    const sub = subObject('sub_del', id, cus, PRICES.starter);
    s.subs.set('sub_del', sub);
    await sendWebhook(env.base, { id: 'evt_sd', object: 'event', type: 'customer.subscription.created', data: { object: sub } });
    expect((await c.get('/api/me')).body.plan).toBe('starter');
    const r = await c.post('/api/me/delete', { password: 'motdepasse-solide-42', confirm: 'SUPPRIMER' });
    expect(r.status).toBe(200);
    expect(r.body.subscriptionCancelled).toBe(true);
    expect(s.calls['subs.cancel'].at(-1).id).toBe('sub_del');
    expect((env.ctx.db.prepare('SELECT status FROM subscriptions WHERE id = ?').get('sub_del') as any).status).toBe('canceled');
    expect((await c.get('/api/me')).status).toBe(401);
  });
});
