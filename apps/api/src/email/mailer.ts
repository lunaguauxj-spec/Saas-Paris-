/**
 * Envoi d'e-mails transactionnels (réinitialisation du mot de passe, confirmation de commande…).
 *
 * Fournisseur : Brevo (API HTTP v3). Sans clé configurée, aucun e-mail n'est envoyé et les
 * fonctions qui en dépendent répondent par une erreur explicite : on ne prétend jamais avoir
 * envoyé un message qui ne l'a pas été.
 */

export interface MailMessage {
  to: string;
  toName?: string;
  subject: string;
  text: string;
  html: string;
}

export interface Mailer {
  readonly configured: boolean;
  send(msg: MailMessage): Promise<void>;
}

export class MailError extends Error {
  constructor(
    message: string,
    readonly code = 'email_failed',
  ) {
    super(message);
  }
}

export class NullMailer implements Mailer {
  readonly configured = false;
  async send(): Promise<void> {
    throw new MailError('L’envoi d’e-mails n’est pas configuré sur ce serveur.', 'email_not_configured');
  }
}

export interface BrevoConfig {
  apiKey: string;
  fromEmail: string;
  fromName: string;
}

export class BrevoMailer implements Mailer {
  readonly configured = true;
  constructor(
    private readonly cfg: BrevoConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async send(msg: MailMessage): Promise<void> {
    const res = await this.fetchImpl('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': this.cfg.apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: this.cfg.fromEmail, name: this.cfg.fromName },
        to: [{ email: msg.to, ...(msg.toName ? { name: msg.toName } : {}) }],
        subject: msg.subject,
        htmlContent: msg.html,
        textContent: msg.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 300);
      throw new MailError(`Brevo a refusé l’envoi (HTTP ${res.status}) ${detail}`.trim());
    }
  }
}

/** Mailer de test : conserve les messages au lieu de les envoyer. */
export class MemoryMailer implements Mailer {
  readonly configured = true;
  readonly sent: MailMessage[] = [];
  async send(msg: MailMessage): Promise<void> {
    this.sent.push(msg);
  }
}

export function mailerFromEnv(env: NodeJS.ProcessEnv = process.env): Mailer {
  const apiKey = env.BREVO_API_KEY?.trim();
  const fromEmail = env.MAIL_FROM?.trim();
  if (!apiKey || !fromEmail) return new NullMailer();
  return new BrevoMailer({ apiKey, fromEmail, fromName: env.MAIL_FROM_NAME?.trim() || 'SportIQ' });
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Gabarit HTML sobre, lisible dans tous les clients de messagerie. */
export function layoutHtml(title: string, paragraphs: string[], button?: { label: string; url: string }): string {
  const body = paragraphs.map((p) => `<p style="margin:0 0 14px;line-height:1.55">${p}</p>`).join('');
  const cta = button
    ? `<p style="margin:22px 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;background:#2f80ff;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">${escapeHtml(button.label)}</a></p>`
    : '';
  return `<!doctype html><html lang="fr"><body style="margin:0;background:#f4f6f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#111827">
<div style="max-width:560px;margin:0 auto;padding:28px 20px">
<p style="font-weight:700;font-size:18px;margin:0 0 20px">SportIQ</p>
<div style="background:#ffffff;border-radius:14px;padding:26px">
<h1 style="font-size:20px;margin:0 0 16px">${escapeHtml(title)}</h1>${body}${cta}
</div>
<p style="font-size:12px;color:#6b7280;margin:16px 4px 0">SportIQ publie des estimations statistiques, pas des conseils de paris.</p>
</div></body></html>`;
}
