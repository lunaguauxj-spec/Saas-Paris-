import { randomUUID } from 'node:crypto';
import type { Db } from '../db.ts';
import { QuotaError, quotaDayKey } from './access.ts';
import type { Entitlements } from '../billing/plans.ts';

/** Données personnelles : favoris, historique, conversations SportIQ AI, alertes, notifications. */

type Row = Record<string, unknown>;

export interface Favorite {
  id: number;
  kind: 'event' | 'team' | 'player' | 'sport';
  ref: string;
  label: string;
  sport: string | null;
  createdAt: string;
}

export class UserDataService {
  constructor(
    private readonly db: Db,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /* ------------------------------ favoris ------------------------------ */

  favorites(userId: string): Favorite[] {
    return (this.db.prepare('SELECT * FROM favorites WHERE user_id = ? ORDER BY created_at DESC').all(userId) as Row[]).map((r) => ({
      id: Number(r.id),
      kind: String(r.kind) as Favorite['kind'],
      ref: String(r.ref),
      label: String(r.label),
      sport: (r.sport as string) ?? null,
      createdAt: String(r.created_at),
    }));
  }

  addFavorite(userId: string, ent: Entitlements, f: { kind: Favorite['kind']; ref: string; label: string; sport?: string }): Favorite[] {
    if (!['event', 'team', 'player', 'sport'].includes(f.kind) || !f.ref || !f.label) throw new QuotaError('feature_locked', 'Favori invalide.');
    if (ent.favoritesMax <= 0) throw new QuotaError('plan_required', 'Les favoris sont inclus dans les offres Starter, Pro et Lifetime.');
    const exists = this.db.prepare('SELECT 1 FROM favorites WHERE user_id = ? AND kind = ? AND ref = ?').get(userId, f.kind, f.ref);
    if (!exists) {
      const n = Number((this.db.prepare('SELECT COUNT(*) AS n FROM favorites WHERE user_id = ?').get(userId) as Row).n);
      if (n >= ent.favoritesMax) throw new QuotaError('limit_reached', `Limite de ${ent.favoritesMax} favoris atteinte pour votre offre.`, { limit: ent.favoritesMax });
      this.db
        .prepare('INSERT INTO favorites (user_id, kind, ref, label, sport, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(userId, f.kind, String(f.ref).slice(0, 200), String(f.label).slice(0, 200), f.sport ?? null, this.now().toISOString());
    }
    return this.favorites(userId);
  }

  removeFavorite(userId: string, id: number): Favorite[] {
    this.db.prepare('DELETE FROM favorites WHERE user_id = ? AND id = ?').run(userId, id);
    return this.favorites(userId);
  }

  /* ------------------------------ historique ------------------------------ */

  recordView(userId: string, eventId: string, summary: unknown): void {
    const d = this.now();
    this.db
      .prepare(
        `INSERT INTO user_history (user_id, event_id, day_key, viewed_at, summary) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(user_id, event_id, day_key) DO UPDATE SET viewed_at = excluded.viewed_at, summary = excluded.summary`,
      )
      .run(userId, eventId, quotaDayKey(d), d.toISOString(), JSON.stringify(summary));
  }

  history(userId: string, ent: Entitlements, limit = 200) {
    const since = ent.historyDays === null ? '0000' : new Date(this.now().getTime() - ent.historyDays * 86_400_000).toISOString();
    const rows = this.db.prepare('SELECT * FROM user_history WHERE user_id = ? AND viewed_at >= ? ORDER BY viewed_at DESC LIMIT ?').all(userId, since, limit) as Row[];
    const hidden = Number((this.db.prepare('SELECT COUNT(*) AS n FROM user_history WHERE user_id = ? AND viewed_at < ?').get(userId, since) as Row).n);
    return {
      items: rows.map((r) => ({ eventId: String(r.event_id), viewedAt: String(r.viewed_at), summary: JSON.parse(String(r.summary)) })),
      windowDays: ent.historyDays,
      hiddenOlder: hidden,
    };
  }

  /* ------------------------------ conversations ------------------------------ */

  conversations(userId: string) {
    return (this.db.prepare('SELECT * FROM conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 100').all(userId) as Row[]).map((r) => ({
      id: String(r.id),
      title: String(r.title),
      eventId: (r.event_id as string) ?? null,
      updatedAt: String(r.updated_at),
    }));
  }

  conversation(userId: string, id: string) {
    const c = this.db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?').get(id, userId) as Row | undefined;
    if (!c) return null;
    const messages = (this.db.prepare('SELECT * FROM conversation_messages WHERE conversation_id = ? ORDER BY id').all(id) as Row[]).map((m) => ({
      role: String(m.role) as 'user' | 'assistant',
      content: String(m.content),
      meta: m.meta ? JSON.parse(String(m.meta)) : null,
      createdAt: String(m.created_at),
    }));
    return { id: String(c.id), title: String(c.title), eventId: (c.event_id as string) ?? null, messages };
  }

  ensureConversation(userId: string, id: string | undefined, firstQuestion: string, eventId?: string): string {
    if (id && this.db.prepare('SELECT 1 FROM conversations WHERE id = ? AND user_id = ?').get(id, userId)) return id;
    const nid = randomUUID();
    const at = this.now().toISOString();
    this.db.prepare('INSERT INTO conversations (id, user_id, title, event_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(nid, userId, firstQuestion.slice(0, 80), eventId ?? null, at, at);
    return nid;
  }

  addMessage(conversationId: string, role: 'user' | 'assistant', content: string, meta?: unknown): void {
    const at = this.now().toISOString();
    this.db.prepare('INSERT INTO conversation_messages (conversation_id, role, content, meta, created_at) VALUES (?, ?, ?, ?, ?)').run(conversationId, role, content, meta ? JSON.stringify(meta) : null, at);
    this.db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(at, conversationId);
  }

  deleteConversation(userId: string, id: string): void {
    this.db.prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?').run(id, userId);
  }

  /* ------------------------------ alertes & notifications ------------------------------ */

  alerts(userId: string) {
    return (this.db.prepare('SELECT * FROM alerts WHERE user_id = ? ORDER BY created_at DESC').all(userId) as Row[]).map((r) => ({
      id: Number(r.id),
      kind: String(r.kind),
      eventId: (r.event_id as string) ?? null,
      teamId: (r.team_id as string) ?? null,
      spec: r.spec_json ? JSON.parse(String(r.spec_json)) : null,
      label: String(r.label),
      threshold: r.threshold === null ? null : Number(r.threshold),
      direction: (r.direction as string) ?? null,
      active: !!r.active,
      lastValue: r.last_value === null ? null : Number(r.last_value),
      lastTriggeredAt: (r.last_triggered_at as string) ?? null,
      createdAt: String(r.created_at),
    }));
  }

  addAlert(
    userId: string,
    ent: Entitlements,
    a: { kind: 'probability_threshold' | 'favorite_team_match'; eventId?: string; teamId?: string; spec?: unknown; label: string; threshold?: number; direction?: 'above' | 'below' },
  ) {
    if (ent.alertsMax <= 0) throw new QuotaError('plan_required', 'Les alertes sont incluses dans les offres Starter, Pro et Lifetime.');
    if (!ent.alertKinds.includes(a.kind))
      throw new QuotaError('feature_locked', 'Les alertes de probabilité personnalisées sont incluses dans SportIQ Pro et Lifetime.', { required: 'pro' });
    const n = Number((this.db.prepare('SELECT COUNT(*) AS n FROM alerts WHERE user_id = ? AND active = 1').get(userId) as Row).n);
    if (n >= ent.alertsMax) throw new QuotaError('limit_reached', `Limite de ${ent.alertsMax} alerte(s) active(s) atteinte pour votre offre.`, { limit: ent.alertsMax });
    if (a.kind === 'probability_threshold') {
      if (!a.eventId || !a.spec || typeof a.threshold !== 'number' || a.threshold <= 0 || a.threshold >= 1 || !['above', 'below'].includes(a.direction ?? ''))
        throw new QuotaError('feature_locked', 'Alerte invalide : événement, scénario, seuil (0–1) et sens requis.');
    } else if (!a.teamId) throw new QuotaError('feature_locked', 'Alerte invalide : équipe requise.');
    this.db
      .prepare('INSERT INTO alerts (user_id, kind, event_id, team_id, spec_json, label, threshold, direction, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(userId, a.kind, a.eventId ?? null, a.teamId ?? null, a.spec ? JSON.stringify(a.spec) : null, String(a.label).slice(0, 200), a.threshold ?? null, a.direction ?? null, this.now().toISOString());
    return this.alerts(userId);
  }

  removeAlert(userId: string, id: number) {
    this.db.prepare('DELETE FROM alerts WHERE user_id = ? AND id = ?').run(userId, id);
    return this.alerts(userId);
  }

  notify(userId: string, title: string, body: string, link?: string): void {
    this.db.prepare('INSERT INTO notifications (user_id, title, body, link, created_at) VALUES (?, ?, ?, ?, ?)').run(userId, title, body, link ?? null, this.now().toISOString());
  }

  notifications(userId: string) {
    const items = (this.db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50').all(userId) as Row[]).map((r) => ({
      id: Number(r.id),
      title: String(r.title),
      body: String(r.body),
      link: (r.link as string) ?? null,
      createdAt: String(r.created_at),
      read: !!r.read_at,
    }));
    return { items, unread: items.filter((i) => !i.read).length };
  }

  markNotificationsRead(userId: string): void {
    this.db.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').run(this.now().toISOString(), userId);
  }
}
