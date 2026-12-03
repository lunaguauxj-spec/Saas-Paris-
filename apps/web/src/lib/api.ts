import type {
  CalibrationReport,
  DataSourceInfo,
  EventAnalysis,
  EventFixture,
  OddsComparison,
  ProbabilityEstimate,
  ProbabilityExplanation,
  ScenarioSpec,
} from '@sportiq/engine';

export type { CalibrationReport, EventAnalysis, EventFixture, OddsComparison, ProbabilityEstimate, ProbabilityExplanation, ScenarioSpec };

export type PlanId = 'none' | 'starter' | 'pro' | 'lifetime';

export interface Entitlements {
  analysesPerDay: number | null;
  analysesFairUsePerDay: number;
  aiMessagesPerDay: number;
  aiMessagesPerMonth: number;
  probabilities: 'none' | 'core' | 'all';
  customScenarios: boolean;
  compareProbabilities: boolean;
  advancedFilters: boolean;
  oddsComparison: boolean;
  h2h: 'none' | 'basic' | 'full';
  players: 'none' | 'basic' | 'advanced';
  matchups: boolean;
  statistics: 'none' | 'essential' | 'advanced';
  probabilityCenter: 'none' | 'essential' | 'full';
  historyDays: number | null;
  favoritesMax: number;
  alertsMax: number;
  alertKinds: string[];
}

export interface Usage {
  timezone: string;
  dayKey: string;
  resetAt: string;
  analyses: { used: number; limit: number | null; fairUse: number; remaining: number | null; unlockedToday: string[] };
  ai: { usedToday: number; limitPerDay: number; usedMonth: number; limitPerMonth: number; remainingToday: number };
}

export interface BillingStatus {
  configured: boolean;
  missing: string[];
  checkoutAvailable: { starter: boolean; pro: boolean; lifetime: boolean };
}

export interface Me {
  user: { id: string; email: string; name: string; createdAt: string; prefs: { favoriteSports?: string[]; notifyInApp?: boolean; notifyEmail?: boolean; theme?: 'dark' | 'light' | 'system' } };
  plan: PlanId;
  planSource: 'subscription' | 'lifetime' | 'grant' | 'none';
  entitlements: Entitlements;
  subscription: null | { id: string; plan: string; status: string; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean };
  lifetime: null | { id: string; purchasedAt: string; amount: number; currency: string };
  grant: null | { plan: string; reason: string; expiresAt: string | null };
  usage: Usage;
  billing: BillingStatus;
  notificationsUnread: number;
}

export interface PublicPlan {
  id: 'starter' | 'pro' | 'lifetime';
  name: string;
  tagline: string;
  priceCents: number;
  currency: string;
  billing: 'monthly' | 'one_time';
  badge?: string;
  cta?: string;
  highlights: string[];
  limitsNote?: string;
  entitlements: Entitlements;
}

export interface PlansResponse {
  plans: PublicPlan[];
  comparison: Array<{ feature: string; starter: string; pro: string; lifetime: string }>;
  comparisonNote: string;
  quotaTimezone: string;
  billing: BillingStatus;
}

export interface Meta {
  engine: { name: string; version: string };
  counts: Record<string, number>;
  sources: Array<DataSourceInfo & { lastFetchAt: string | null; lastStatus: string | null }>;
  syntheticDataPresent: boolean;
  ai: { available: boolean; model: string | null; mode: 'claude' | 'deterministic' };
  odds: { provider: string | null };
  billing: BillingStatus;
  supportEmail: string | null;
  ledger: { ok: boolean; checked: number; firstBrokenId: number | null };
  now: string;
}

export interface IntelligenceScore {
  score: number;
  label: string;
  components: { dataQuality: number; confidence: number; precision: number };
  formula: string;
}

export interface MatchupRow {
  title: string;
  left: { label: string; value: number; percentile?: number; unit?: string };
  right: { label: string; value: number; percentile?: number; unit?: string };
  edge: 'left' | 'right' | 'balanced';
  note: string;
}

export interface ShapedAnalysis extends EventAnalysis {
  h2hMeetings: Array<{ date: string; competition: string; home: string; away: string; score: string; winner: string; surface?: string }> | null;
  matchups: null | { rows: MatchupRow[]; stats: Array<{ stat: string; home: number; awayConceded: number; away: number; homeConceded: number; window: number }>; players: Array<{ name: string; side: string; matchupIndex: number }> };
  intelligenceScore: IntelligenceScore | null;
  access: {
    plan: PlanId;
    probabilities: 'none' | 'core' | 'all';
    lockedEstimates: number;
    lockedByCategory: Record<string, number>;
    statistics: string;
    h2h: string;
    players: string;
    matchups: boolean;
    customScenarios: boolean;
    compareProbabilities: boolean;
    advancedFilters: boolean;
    oddsComparison: boolean;
  };
}

export interface AnalysisResult {
  analysis: ShapedAnalysis;
  charged: boolean;
  usage: Usage;
  ledger: { recorded: number; snapshotId: string | null; reason?: string };
}

export interface EventPreview {
  event: EventFixture;
  unlockedToday: boolean;
  requiresCredit: boolean;
  canAnalyze: boolean;
  usage: Usage;
  favorite: boolean;
}

export interface EventSummary {
  event: EventFixture;
  intelligenceScore: IntelligenceScore | null;
  main: Array<{ id: string; label: string; probability?: number; interval?: { low: number; high: number; level: number }; dataQuality: number; category: string; spec: ScenarioSpec }>;
  status: 'ok' | 'insufficient_data';
}

export interface Dashboard {
  now: string;
  today: string;
  timezone: string;
  counts: { today: Record<string, number>; tomorrow: Record<string, number>; live: Record<string, number> };
  upcoming: EventFixture[];
  live: EventFixture[];
  favoriteEvents: EventFixture[];
  recent: HistoryItem[];
  highlights: EventSummary[];
  usage: Usage;
}

export interface HistoryItem {
  eventId: string;
  viewedAt: string;
  summary: { sport: string; competition: string; startTime: string; home: string; away: string; intelligenceScore: number | null; main: Array<{ label: string; probability?: number }> };
}

export interface Favorite {
  id: number;
  kind: 'event' | 'team' | 'player' | 'sport';
  ref: string;
  label: string;
  sport: string | null;
  createdAt: string;
}

export interface Alert {
  id: number;
  kind: string;
  eventId: string | null;
  teamId: string | null;
  label: string;
  threshold: number | null;
  direction: string | null;
  active: boolean;
  lastValue: number | null;
  lastTriggeredAt: string | null;
  createdAt: string;
}

export interface Notification {
  id: number;
  title: string;
  body: string;
  link: string | null;
  createdAt: string;
  read: boolean;
}

export interface ChatAttachment {
  type: 'probabilities' | 'matches';
  title: string;
  eventId?: string;
  items: Array<{ label: string; probability: number | null; low?: number | null; high?: number | null; eventId?: string; score?: number | null }>;
}

export interface ChatMessageMeta {
  mode?: 'claude' | 'deterministic';
  grounded?: boolean;
  unverified?: string[];
  attachments?: ChatAttachment[];
  followUps?: string[];
  toolCalls?: string[];
  notice?: string;
  model?: string;
}

export interface ChatResponse {
  answer: string;
  mode: 'claude' | 'deterministic';
  grounded: boolean;
  unverified: string[];
  toolCalls: Array<{ name: string; input: unknown }>;
  attachments?: ChatAttachment[];
  followUps?: string[];
  model?: string;
  notice?: string;
  conversationId: string;
  usage: Usage['ai'];
}

export interface CalibrationResponse {
  kind: 'prematch' | 'backtest';
  synthetic: boolean;
  runs: Array<{ id: string; sport: string; competition: string; createdAt: string; n: number; synthetic: boolean; modelId: string }>;
  overall: CalibrationReport;
  bySport: Record<string, CalibrationReport>;
  byCategory: Record<string, CalibrationReport>;
  byMarket: Record<string, CalibrationReport>;
  byModel: Record<string, CalibrationReport>;
  marketBenchmark: { n: number; model: CalibrationReport; market: CalibrationReport } | null;
  recent: Array<{ probability: number; outcome: 0 | 1; label?: string; eventStart?: string; error?: number; sport?: string; market?: string }>;
  pendingResolution: number;
}

export interface Invoice {
  id: string;
  kind: string;
  description: string;
  amount: number;
  currency: string;
  status: string;
  invoiceUrl: string | null;
  invoicePdf: string | null;
  createdAt: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export interface LegalInfo {
  version: string;
  publisher: {
    name: string | null;
    legalForm: string | null;
    capital: string | null;
    address: string | null;
    registration: string | null;
    vat: string | null;
    vatNote: string | null;
    director: string | null;
    email: string | null;
    phone: string | null;
  };
  host: { name: string | null; address: string | null; contact: string | null };
  mediator: { name: string | null; url: string | null };
  missing: string[];
  consentTexts: { terms: string; withdrawal_waiver: string };
  responsibleGambling: string;
  supportEmail: string | null;
  emailAvailable: boolean;
}

async function req<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(path, {
    credentials: 'same-origin',
    ...rest,
    headers: { ...(json !== undefined || (rest.method && rest.method !== 'GET') ? { 'content-type': 'application/json' } : {}), ...(rest.headers ?? {}) },
    body: json !== undefined ? JSON.stringify(json) : rest.method && rest.method !== 'GET' ? '{}' : undefined,
  });
  const body = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok) {
    const b = body as { error?: string; code?: string; details?: Record<string, unknown> };
    if (res.status === 401 && b.code === 'auth_required') window.dispatchEvent(new CustomEvent('sportiq:unauthorized'));
    throw new ApiError(res.status, b.error ?? `HTTP ${res.status}`, b.code ?? 'error', b.details ?? {});
  }
  return body as T;
}

const enc = encodeURIComponent;
const qs = (q: Record<string, string | undefined>) => new URLSearchParams(Object.entries(q).filter(([, v]) => v) as Array<[string, string]>).toString();

export const api = {
  meta: () => req<Meta>('/api/meta'),
  plans: () => req<PlansResponse>('/api/plans'),
  me: () => req<Me>('/api/me'),
  signup: (email: string, password: string, name: string, acceptTerms: boolean) => req<Me>('/api/auth/signup', { method: 'POST', json: { email, password, name, acceptTerms } }),
  forgotPassword: (email: string) => req<{ ok: true; message: string }>('/api/auth/forgot', { method: 'POST', json: { email } }),
  resetPassword: (token: string, password: string) => req<Me>('/api/auth/reset', { method: 'POST', json: { token, password } }),
  legal: () => req<LegalInfo>('/api/legal'),
  exportData: () => req<Record<string, unknown>>('/api/me/export'),
  deleteAccount: (password: string, confirm: string) => req<{ ok: true; subscriptionCancelled: boolean }>('/api/me/delete', { method: 'POST', json: { password, confirm } }),
  login: (email: string, password: string) => req<Me>('/api/auth/login', { method: 'POST', json: { email, password } }),
  logout: () => req<{ ok: true }>('/api/auth/logout', { method: 'POST' }),
  updateMe: (patch: { name?: string; prefs?: Me['user']['prefs'] }) => req<Me>('/api/me', { method: 'PATCH', json: patch }),
  changePassword: (current: string, next: string) => req<{ ok: true; message: string }>('/api/me/password', { method: 'POST', json: { current, next } }),
  usageLog: () => req<Array<{ kind: string; ref: string; day_key: string; outcome: string; plan: string; created_at: string }>>('/api/usage/log'),
  dashboard: () => req<Dashboard>('/api/dashboard'),
  events: (q: { sport?: string; day?: string; q?: string } = {}) => req<EventFixture[]>(`/api/events?${qs(q)}`),
  event: (id: string) => req<EventPreview>(`/api/events/${enc(id)}`),
  analysis: (id: string, refresh = false) => req<AnalysisResult>(`/api/events/${enc(id)}/analysis`, { method: 'POST', json: { refresh } }),
  scenarios: (id: string, specs: ScenarioSpec[]) => req<ProbabilityEstimate[]>(`/api/events/${enc(id)}/scenarios`, { method: 'POST', json: { specs } }),
  explain: (id: string, spec: ScenarioSpec) => req<ProbabilityExplanation>(`/api/events/${enc(id)}/explain`, { method: 'POST', json: { spec } }),
  odds: (id: string) => req<OddsComparison>(`/api/events/${enc(id)}/odds`),
  ledger: (id: string) => req<{ snapshots: Array<{ snapshot_id: string; computed_at: string; n: number; model_version: string }>; result: unknown }>(`/api/events/${enc(id)}/history`),
  probabilityCenter: (sport?: string) => req<{ mode: 'essential' | 'full'; items: EventSummary[]; generatedAt: string }>(`/api/probability-center?${qs({ sport })}`),
  calibration: (q: { sport?: string; kind?: string } = {}) => req<CalibrationResponse>(`/api/calibration?${qs(q)}`),
  favorites: () => req<Favorite[]>('/api/favorites'),
  addFavorite: (f: { kind: Favorite['kind']; ref: string; label: string; sport?: string }) => req<Favorite[]>('/api/favorites', { method: 'POST', json: f }),
  removeFavorite: (id: number) => req<Favorite[]>(`/api/favorites/${id}`, { method: 'DELETE' }),
  history: () => req<{ items: HistoryItem[]; windowDays: number | null; hiddenOlder: number }>('/api/history'),
  alerts: () => req<{ items: Alert[]; limit: number; kinds: string[] }>('/api/alerts'),
  addAlert: (a: Record<string, unknown>) => req<Alert[]>('/api/alerts', { method: 'POST', json: a }),
  removeAlert: (id: number) => req<Alert[]>(`/api/alerts/${id}`, { method: 'DELETE' }),
  notifications: () => req<{ items: Notification[]; unread: number }>('/api/notifications'),
  readNotifications: () => req<{ ok: true }>('/api/notifications/read', { method: 'POST' }),
  conversations: () => req<Array<{ id: string; title: string; eventId: string | null; updatedAt: string }>>('/api/conversations'),
  conversation: (id: string) => req<{ id: string; title: string; eventId: string | null; messages: Array<{ role: 'user' | 'assistant'; content: string; meta: ChatMessageMeta | null; createdAt: string }> }>(`/api/conversations/${enc(id)}`),
  deleteConversation: (id: string) => req<{ ok: true }>(`/api/conversations/${enc(id)}`, { method: 'DELETE' }),
  chat: (message: string, conversationId?: string, eventId?: string) => req<ChatResponse>('/api/chat', { method: 'POST', json: { message, conversationId, eventId } }),
  billing: () => req<Me & { invoices: { items: Invoice[]; warning: string | null } }>('/api/billing'),
  checkout: (plan: 'starter' | 'pro' | 'lifetime', withdrawalWaiver: boolean) => req<{ url: string; id: string }>('/api/billing/checkout', { method: 'POST', json: { plan, withdrawalWaiver } }),
  confirmCheckout: (sessionId: string) => req<{ status: string; paymentStatus: string; plan: PlanId }>('/api/billing/confirm', { method: 'POST', json: { sessionId } }),
  changePlan: (plan: 'starter' | 'pro') => req<Me>('/api/billing/change-plan', { method: 'POST', json: { plan } }),
  cancel: () => req<Me>('/api/billing/cancel', { method: 'POST' }),
  resume: () => req<Me>('/api/billing/resume', { method: 'POST' }),
  portal: () => req<{ url: string }>('/api/billing/portal', { method: 'POST' }),
};
