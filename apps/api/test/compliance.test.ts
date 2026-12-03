/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, startEnv, type TestEnv } from './helpers.ts';
import { MemoryMailer } from '../src/email/mailer.ts';
import { CONSENT_TEXTS, LEGAL_VERSION } from '../src/legal/legal.ts';

const tokenFrom = (text: string) => decodeURIComponent(/reset-password\?token=([^\s&]+)/.exec(text)![1]);

describe('Mot de passe oublié — envoi d’e-mails non configuré', () => {
  let env: TestEnv;
  beforeAll(async () => {
    env = await startEnv();
  });
  afterAll(() => env.close());
  it('réponse explicite (503) avec l’adresse du support, aucun e-mail prétendu envoyé', async () => {
    const r = await new Client(env.base).post('/api/auth/forgot', { email: 'qui@example.test' });
    expect(r.status).toBe(503);
    expect(r.body.code).toBe('email_not_configured');
    expect(r.body.error).toContain('support@sportiq.test');
  });
});

describe('Mot de passe oublié — e-mails configurés', () => {
  let env: TestEnv;
  const mailer = new MemoryMailer();
  beforeAll(async () => {
    env = await startEnv({ mailer });
  });
  afterAll(() => env.close());

  it('même réponse que le compte existe ou non ; un seul e-mail, pour le compte existant', async () => {
    await new Client(env.base).signup('oubli@example.test');
    const anon = new Client(env.base);
    const a = await anon.post('/api/auth/forgot', { email: 'OUBLI@example.test' });
    const b = await anon.post('/api/auth/forgot', { email: 'inconnu@example.test' });
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(a.body.message).toBe(b.body.message);
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0].to).toBe('oubli@example.test');
    expect(mailer.sent[0].text).toContain('http://127.0.0.1/#/reset-password?token=');
    // seule l'empreinte du jeton est stockée
    const token = tokenFrom(mailer.sent[0].text);
    expect((env.ctx.db.prepare('SELECT COUNT(*) AS n FROM password_resets WHERE token_hash = ?').get(token) as any).n).toBe(0);
  });

  it('le lien fonctionne une seule fois, ferme les autres sessions et connecte avec le nouveau mot de passe', async () => {
    const other = new Client(env.base);
    await other.post('/api/auth/login', { email: 'oubli@example.test', password: 'motdepasse-solide-42' });
    expect((await other.get('/api/me')).status).toBe(200);
    const token = tokenFrom(mailer.sent[0].text);
    const c = new Client(env.base);
    expect((await c.post('/api/auth/reset', { token, password: 'court' })).status).toBe(400);
    const r = await c.post('/api/auth/reset', { token, password: 'nouveau-mot-de-passe-99' });
    expect(r.status).toBe(200);
    expect(r.body.user.email).toBe('oubli@example.test');
    expect((await c.get('/api/me')).status).toBe(200);
    expect((await other.get('/api/me')).status).toBe(401);
    expect((await new Client(env.base).post('/api/auth/reset', { token, password: 'encore-un-autre-55' })).status).toBe(400);
    expect((await new Client(env.base).post('/api/auth/login', { email: 'oubli@example.test', password: 'motdepasse-solide-42' })).status).toBe(401);
    expect((await new Client(env.base).post('/api/auth/login', { email: 'oubli@example.test', password: 'nouveau-mot-de-passe-99' })).status).toBe(200);
    expect(mailer.sent.at(-1)!.subject).toBe('Votre mot de passe SportIQ a été modifié');
  });

  it('lien expiré après 1 heure', async () => {
    await new Client(env.base).signup('expire@example.test');
    await new Client(env.base).post('/api/auth/forgot', { email: 'expire@example.test' });
    const token = tokenFrom(mailer.sent.at(-1)!.text);
    env.clock.t += 61 * 60_000;
    const r = await new Client(env.base).post('/api/auth/reset', { token, password: 'nouveau-mot-de-passe-99' });
    expect(r.status).toBe(400);
    expect(r.body.error).toContain('expiré');
  });

  it('au plus 3 demandes par heure pour une même adresse', async () => {
    await new Client(env.base).signup('limite@example.test');
    const c = new Client(env.base);
    for (let i = 0; i < 3; i++) expect((await c.post('/api/auth/forgot', { email: 'limite@example.test' })).status).toBe(200);
    const r = await c.post('/api/auth/forgot', { email: 'limite@example.test' });
    expect(r.status).toBe(429);
  });
});

describe('Consentements et informations légales', () => {
  let env: TestEnv;
  beforeAll(async () => {
    env = await startEnv();
  });
  afterAll(() => env.close());

  it('inscription refusée sans acceptation des conditions (18 ans, CGU, CGV, confidentialité)', async () => {
    const r = await new Client(env.base).post('/api/auth/signup', { email: 'sans@example.test', password: 'motdepasse-solide-42', name: 'Sans' });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('terms_required');
    expect(env.ctx.auth.userByEmail('sans@example.test')).toBeNull();
  });

  it('acceptation enregistrée avec le texte exact et la version des documents', async () => {
    const id = (await new Client(env.base).signup('avec@example.test')).user.id;
    const row = env.ctx.db.prepare("SELECT * FROM consents WHERE user_id = ? AND kind = 'terms'").get(id) as any;
    expect(row).toMatchObject({ version: LEGAL_VERSION, text: CONSENT_TEXTS.terms, context: 'signup' });
  });

  it('informations légales publiques : champs manquants signalés, message de jeu responsable', async () => {
    const r = await new Client(env.base).get('/api/legal');
    expect(r.status).toBe(200);
    expect(r.body.version).toBe(LEGAL_VERSION);
    expect(Array.isArray(r.body.missing)).toBe(true);
    expect(r.body.responsibleGambling).toContain('09 74 75 13 13');
    expect(r.body.consentTexts.withdrawal_waiver).toBe(CONSENT_TEXTS.withdrawal_waiver);
  });
});

describe('Export et suppression du compte (RGPD)', () => {
  let env: TestEnv;
  let c: Client;
  let id: string;
  beforeAll(async () => {
    env = await startEnv();
    c = new Client(env.base);
    id = (await c.signup('rgpd@example.test', 'motdepasse-solide-42', 'Camille')).user.id;
    env.ctx.access.grant(id, 'starter', 'test', 'test');
    await c.post('/api/favorites', { kind: 'event', ref: env.fixtures[0].id, label: 'Match test', sport: 'football' });
    expect((await c.post(`/api/events/${encodeURIComponent(env.fixtures[0].id)}/analysis`, {})).status).toBe(200);
  });
  afterAll(() => env.close());

  it('export : compte, favoris, consommation et consentements', async () => {
    const r = await c.get('/api/me/export');
    expect(r.status).toBe(200);
    expect(r.body.account).toMatchObject({ id, email: 'rgpd@example.test', name: 'Camille' });
    expect(r.body.favorites).toHaveLength(1);
    expect(r.body.usage.some((u: any) => u.kind === 'analysis' && u.outcome === 'consumed')).toBe(true);
    expect(r.body.consents[0].kind).toBe('terms');
  });

  it('suppression : confirmation et mot de passe exigés', async () => {
    expect((await c.post('/api/me/delete', { password: 'motdepasse-solide-42' })).body.code).toBe('confirmation_required');
    expect((await c.post('/api/me/delete', { password: 'mauvais-mot-de-passe', confirm: 'SUPPRIMER' })).status).toBe(401);
    expect((await c.get('/api/me')).status).toBe(200);
  });

  it('suppression : données personnelles effacées, compte pseudonymisé, journaux et preuves conservés', async () => {
    const r = await c.post('/api/me/delete', { password: 'motdepasse-solide-42', confirm: 'supprimer' });
    expect(r.status).toBe(200);
    expect(r.body.subscriptionCancelled).toBe(false);
    expect((await c.get('/api/me')).status).toBe(401);
    expect((await new Client(env.base).post('/api/auth/login', { email: 'rgpd@example.test', password: 'motdepasse-solide-42' })).status).toBe(401);
    const row = env.ctx.db.prepare('SELECT email, name, password_hash, deleted_at FROM users WHERE id = ?').get(id) as any;
    expect(row.email).not.toContain('rgpd');
    expect(row.name).toBe('Compte supprimé');
    expect(row.deleted_at).toBeTruthy();
    const count = (sql: string) => (env.ctx.db.prepare(sql).get(id) as any).n;
    expect(count('SELECT COUNT(*) AS n FROM favorites WHERE user_id = ?')).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?')).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM user_history WHERE user_id = ?')).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM usage_events WHERE user_id = ?')).toBeGreaterThan(0);
    expect(count('SELECT COUNT(*) AS n FROM consents WHERE user_id = ?')).toBe(1);
    expect(env.ctx.access.planInfo(id).plan).toBe('none');
  });

  it('l’adresse e-mail est libérée : une nouvelle inscription repart de zéro', async () => {
    const fresh = await new Client(env.base).signup('rgpd@example.test');
    expect(fresh.user.id).not.toBe(id);
    expect(fresh.plan).toBe('none');
  });
});
