import { randomBytes, randomUUID, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { sha256, type Db } from '../db.ts';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: { N: number; r: number; p: number; maxmem: number }) => Promise<Buffer>;

/**
 * Authentification par e-mail + mot de passe.
 *  - Mots de passe : scrypt (N = 2^15, r = 8, p = 1), sel aléatoire de 16 octets.
 *  - Sessions : jeton aléatoire de 32 octets dans un cookie HttpOnly ; seule son empreinte
 *    SHA-256 est stockée (une fuite de la base ne permet pas de réutiliser une session).
 *  - Limitation des tentatives de connexion par e-mail et par adresse IP.
 */

export interface User {
  id: string;
  email: string;
  name: string;
  createdAt: string;
  stripeCustomerId: string | null;
  prefs: UserPrefs;
}

export interface UserPrefs {
  favoriteSports?: string[];
  notifyInApp?: boolean;
  notifyEmail?: boolean;
  theme?: 'dark' | 'light' | 'system';
}

export class AuthError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const SESSION_DAYS = 30;
const MAX_FAILURES = 8;
const WINDOW_MIN = 15;
/** Réinitialisation du mot de passe : lien valable 1 h, 3 demandes par adresse et 10 par IP par heure. */
export const RESET_MINUTES = 60;
const RESET_MAX_PER_EMAIL = 3;
const RESET_MAX_PER_IP = 10;

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 64, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [algo, n, r, p, saltB64, keyB64] = stored.split('$');
  if (algo !== 'scrypt') return false;
  const key = Buffer.from(keyB64, 'base64');
  const got = await scrypt(pw, Buffer.from(saltB64, 'base64'), key.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: SCRYPT.maxmem });
  return got.length === key.length && timingSafeEqual(got, key);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type Row = Record<string, unknown>;

export function rowToUser(r: Row): User {
  let prefs: UserPrefs = {};
  try {
    prefs = JSON.parse(String(r.prefs ?? '{}'));
  } catch {
    prefs = {};
  }
  return {
    id: String(r.id),
    email: String(r.email),
    name: String(r.name),
    createdAt: String(r.created_at),
    stripeCustomerId: (r.stripe_customer_id as string) ?? null,
    prefs,
  };
}

export class AuthService {
  constructor(
    private readonly db: Db,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async signup(email: string, password: string, name: string): Promise<User> {
    const e = String(email ?? '').trim().toLowerCase();
    const n = String(name ?? '').trim().slice(0, 80);
    if (!EMAIL_RE.test(e) || e.length > 200) throw new AuthError(400, 'Adresse e-mail invalide.');
    if (typeof password !== 'string' || password.length < 10 || password.length > 200)
      throw new AuthError(400, 'Le mot de passe doit contenir au moins 10 caractères.');
    if (!n) throw new AuthError(400, 'Nom requis.');
    if (this.db.prepare('SELECT 1 FROM users WHERE email = ?').get(e)) throw new AuthError(409, 'Un compte existe déjà avec cette adresse.');
    const id = randomUUID();
    const hash = await hashPassword(password);
    this.db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(id, e, n, hash, this.now().toISOString());
    return this.userById(id)!;
  }

  async login(email: string, password: string, ip: string): Promise<User> {
    const e = String(email ?? '').trim().toLowerCase();
    const since = new Date(this.now().getTime() - WINDOW_MIN * 60_000).toISOString();
    const failures = (key: string) =>
      Number((this.db.prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE key = ? AND success = 0 AND created_at >= ?').get(key, since) as Row).n);
    if (failures(`email:${e}`) >= MAX_FAILURES || failures(`ip:${ip}`) >= MAX_FAILURES * 3)
      throw new AuthError(429, `Trop de tentatives. Réessayez dans ${WINDOW_MIN} minutes.`);
    const r = this.db.prepare('SELECT * FROM users WHERE email = ?').get(e) as Row | undefined;
    const ok = r ? await verifyPassword(String(password ?? ''), String(r.password_hash)) : (await hashPassword('timing-equalizer'), false);
    const at = this.now().toISOString();
    for (const key of [`email:${e}`, `ip:${ip}`]) this.db.prepare('INSERT INTO login_attempts (key, success, created_at) VALUES (?, ?, ?)').run(key, ok ? 1 : 0, at);
    if (!ok || !r) throw new AuthError(401, 'E-mail ou mot de passe incorrect.');
    return rowToUser(r);
  }

  createSession(userId: string, userAgent?: string): { token: string; expiresAt: string } {
    const token = randomBytes(32).toString('base64url');
    const now = this.now();
    const expiresAt = new Date(now.getTime() + SESSION_DAYS * 86_400_000).toISOString();
    this.db
      .prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at, user_agent) VALUES (?, ?, ?, ?, ?, ?)')
      .run(sha256(token), userId, now.toISOString(), expiresAt, now.toISOString(), (userAgent ?? '').slice(0, 200));
    return { token, expiresAt };
  }

  /** Résout un jeton de session en utilisateur (null si absent, inconnu ou expiré). */
  sessionUser(token: string | undefined): User | null {
    if (!token || token.length > 100) return null;
    const h = sha256(token);
    const r = this.db.prepare('SELECT s.expires_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?').get(h) as Row | undefined;
    if (!r) return null;
    if (Date.parse(String(r.expires_at)) <= this.now().getTime()) {
      this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(h);
      return null;
    }
    this.db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?').run(this.now().toISOString(), h);
    return rowToUser(r);
  }

  logout(token: string | undefined): void {
    if (token) this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
  }

  userById(id: string): User | null {
    const r = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Row | undefined;
    return r ? rowToUser(r) : null;
  }

  userByEmail(email: string): User | null {
    const r = this.db.prepare('SELECT * FROM users WHERE email = ?').get(String(email).trim().toLowerCase()) as Row | undefined;
    return r ? rowToUser(r) : null;
  }

  updateProfile(userId: string, patch: { name?: string; prefs?: UserPrefs }): User {
    const u = this.userById(userId);
    if (!u) throw new AuthError(404, 'Utilisateur introuvable.');
    const name = patch.name !== undefined ? String(patch.name).trim().slice(0, 80) : u.name;
    if (!name) throw new AuthError(400, 'Nom requis.');
    const allowedSports = ['football', 'tennis', 'basketball', 'hockey'];
    const p = patch.prefs ?? {};
    const prefs: UserPrefs = {
      ...u.prefs,
      ...(p.favoriteSports ? { favoriteSports: p.favoriteSports.filter((s) => allowedSports.includes(s)) } : {}),
      ...(p.notifyInApp !== undefined ? { notifyInApp: !!p.notifyInApp } : {}),
      ...(p.notifyEmail !== undefined ? { notifyEmail: !!p.notifyEmail } : {}),
      ...(p.theme && ['dark', 'light', 'system'].includes(p.theme) ? { theme: p.theme } : {}),
    };
    this.db.prepare('UPDATE users SET name = ?, prefs = ? WHERE id = ?').run(name, JSON.stringify(prefs), userId);
    return this.userById(userId)!;
  }

  async verifyUserPassword(userId: string, password: string): Promise<boolean> {
    const r = this.db.prepare('SELECT password_hash FROM users WHERE id = ? AND deleted_at IS NULL').get(userId) as Row | undefined;
    return !!r && (await verifyPassword(String(password ?? ''), String(r.password_hash)));
  }

  /** Limite les demandes de réinitialisation (par adresse e-mail et par IP) et enregistre la demande. */
  allowResetRequest(email: string, ip: string): boolean {
    const e = String(email ?? '').trim().toLowerCase();
    const since = new Date(this.now().getTime() - 60 * 60_000).toISOString();
    const count = (key: string) => Number((this.db.prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE key = ? AND created_at >= ?').get(key, since) as Row).n);
    if (count(`reset:email:${e}`) >= RESET_MAX_PER_EMAIL || count(`reset:ip:${ip}`) >= RESET_MAX_PER_IP) return false;
    const at = this.now().toISOString();
    for (const key of [`reset:email:${e}`, `reset:ip:${ip}`]) this.db.prepare('INSERT INTO login_attempts (key, success, created_at) VALUES (?, 0, ?)').run(key, at);
    return true;
  }

  /** Crée un jeton de réinitialisation à usage unique (les jetons précédents sont annulés). Seule son empreinte est stockée. */
  createPasswordReset(userId: string): { token: string; expiresAt: string } {
    const token = randomBytes(32).toString('base64url');
    const now = this.now();
    const expiresAt = new Date(now.getTime() + RESET_MINUTES * 60_000).toISOString();
    this.db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(userId);
    this.db.prepare('INSERT INTO password_resets (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(sha256(token), userId, now.toISOString(), expiresAt);
    return { token, expiresAt };
  }

  /** Définit un nouveau mot de passe à partir d'un jeton valide ; toutes les sessions existantes sont fermées. */
  async resetPassword(token: string, next: string): Promise<User> {
    if (typeof next !== 'string' || next.length < 10 || next.length > 200) throw new AuthError(400, 'Le mot de passe doit contenir entre 10 et 200 caractères.');
    if (!token || token.length > 100) throw new AuthError(400, 'Lien invalide ou expiré. Demandez un nouveau lien.');
    const r = this.db.prepare('SELECT user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?').get(sha256(token)) as Row | undefined;
    if (!r || r.used_at || Date.parse(String(r.expires_at)) <= this.now().getTime()) throw new AuthError(400, 'Lien invalide ou expiré. Demandez un nouveau lien.');
    const userId = String(r.user_id);
    const user = this.db.prepare('SELECT id FROM users WHERE id = ? AND deleted_at IS NULL').get(userId);
    if (!user) throw new AuthError(400, 'Lien invalide ou expiré. Demandez un nouveau lien.');
    const hash = await hashPassword(next);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const claimed = this.db.prepare('UPDATE password_resets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL').run(this.now().toISOString(), sha256(token));
      if (Number(claimed.changes) !== 1) throw new AuthError(400, 'Lien invalide ou expiré. Demandez un nouveau lien.');
      this.db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, userId);
      this.db.prepare('DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL').run(userId);
      this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    return this.userById(userId)!;
  }

  async changePassword(userId: string, current: string, next: string): Promise<void> {
    const r = this.db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as Row | undefined;
    if (!r || !(await verifyPassword(current, String(r.password_hash)))) throw new AuthError(401, 'Mot de passe actuel incorrect.');
    if (typeof next !== 'string' || next.length < 10) throw new AuthError(400, 'Le nouveau mot de passe doit contenir au moins 10 caractères.');
    this.db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(next), userId);
    this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  }
}
