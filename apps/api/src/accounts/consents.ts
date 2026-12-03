import type { Db } from '../db.ts';
import { CONSENT_TEXTS, LEGAL_VERSION, type ConsentKind } from '../legal/legal.ts';

/**
 * Preuves de consentement : chaque acceptation enregistre le texte exact présenté, la version des
 * documents légaux et la date. Les lignes sont immuables (déclencheurs SQLite).
 */
export class ConsentService {
  constructor(
    private readonly db: Db,
    private readonly now: () => Date = () => new Date(),
  ) {}

  record(userId: string, kind: ConsentKind, context?: string, ip?: string): number {
    const r = this.db
      .prepare('INSERT INTO consents (user_id, kind, version, text, context, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(userId, kind, LEGAL_VERSION, CONSENT_TEXTS[kind], context ?? null, ip ?? null, this.now().toISOString());
    return Number(r.lastInsertRowid);
  }

  list(userId: string) {
    return this.db.prepare('SELECT kind, version, text, context, created_at FROM consents WHERE user_id = ? ORDER BY id').all(userId);
  }
}
