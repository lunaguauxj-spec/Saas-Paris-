import type Stripe from 'stripe';
import type { Db } from './db.ts';
import { Repository } from './repository.ts';
import { SportIQService } from './service.ts';
import { AuthService, type User } from './accounts/auth.ts';
import { AccessService } from './accounts/access.ts';
import { UserDataService } from './accounts/userdata.ts';
import { BillingService, billingConfigFromEnv, type BillingConfig } from './billing/stripe.ts';
import { UserGateway } from './gateway.ts';
import { ConsentService } from './accounts/consents.ts';
import { PrivacyService } from './accounts/privacy.ts';
import { mailerFromEnv, type Mailer } from './email/mailer.ts';
import { legalInfoFromEnv, type LegalInfo } from './legal/legal.ts';

/** Racine de composition : instancie tous les services partagés. */
export interface AppContext {
  db: Db;
  repo: Repository;
  svc: SportIQService;
  auth: AuthService;
  access: AccessService;
  userData: UserDataService;
  billing: BillingService;
  billingConfig: BillingConfig;
  gateway: (user: User) => UserGateway;
  now: () => Date;
  adminToken?: string;
  supportEmail?: string;
  allowedOrigins: string[];
  /** Nombre de proxys de confiance devant le serveur (hébergeur) : 0 = connexion directe. */
  trustProxy: number;
  mailer: Mailer;
  consents: ConsentService;
  privacy: PrivacyService;
  legal: LegalInfo;
}

export function createContext(
  db: Db,
  opts: {
    now?: () => Date;
    stripe?: Stripe;
    billing?: BillingConfig;
    adminToken?: string;
    supportEmail?: string;
    allowedOrigins?: string[];
    trustProxy?: number;
    mailer?: Mailer;
    legal?: LegalInfo;
  } = {},
): AppContext {
  const now = opts.now ?? (() => new Date());
  const repo = new Repository(db);
  const svc = new SportIQService(repo, { now: () => now().toISOString() });
  const auth = new AuthService(db, now);
  const access = new AccessService(db, now);
  const userData = new UserDataService(db, now);
  const billingConfig = opts.billing ?? billingConfigFromEnv();
  const mailer = opts.mailer ?? mailerFromEnv();
  const billing = new BillingService(db, billingConfig, access, userData, opts.stripe, mailer);
  const consents = new ConsentService(db, now);
  const privacy = new PrivacyService(db, auth, access, consents, billing, now);
  const supportEmail = opts.supportEmail ?? process.env.SUPPORT_EMAIL;
  const allowedOrigins = [new URL(billingConfig.appUrl).origin, ...(opts.allowedOrigins ?? (process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean))];
  return {
    db,
    repo,
    svc,
    auth,
    access,
    userData,
    billing,
    billingConfig,
    gateway: (user) => new UserGateway(svc, access, userData, user),
    now,
    adminToken: opts.adminToken ?? process.env.SPORTIQ_ADMIN_TOKEN,
    supportEmail,
    allowedOrigins,
    trustProxy: opts.trustProxy ?? Math.max(0, Math.floor(Number(process.env.TRUST_PROXY ?? 0)) || 0),
    mailer,
    consents,
    privacy,
    legal: opts.legal ?? legalInfoFromEnv(process.env, supportEmail),
  };
}
