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

export interface Meta {
  engine: { name: string; version: string };
  sports: string[];
  counts: Record<string, number>;
  sources: Array<DataSourceInfo & { lastFetchAt: string | null; lastStatus: string | null }>;
  syntheticDataPresent: boolean;
  ai: { available: boolean; model: string | null; mode: 'claude' | 'deterministic' };
  odds: { connected: boolean; provider: string | null };
  ledger: { ok: boolean; checked: number; firstBrokenId: number | null };
  now: string;
}

export type AnalysisResponse = EventAnalysis & { ledger: { recorded: number; snapshotId: string | null; reason?: string }; fromCache: boolean };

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

export interface ChatResponse {
  answer: string;
  mode: 'claude' | 'deterministic';
  grounded: boolean;
  unverified: string[];
  toolCalls: Array<{ name: string; input: unknown }>;
  model?: string;
  notice?: string;
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) } });
  const body = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
  return body as T;
}

const enc = encodeURIComponent;

export const api = {
  meta: () => req<Meta>('/api/meta'),
  events: (q: { sport?: string; status?: string; q?: string } = {}) => {
    const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v) as Array<[string, string]>);
    return req<EventFixture[]>(`/api/events?${p}`);
  },
  analysis: (id: string, refresh = false) => req<AnalysisResponse>(`/api/events/${enc(id)}/analysis${refresh ? '?refresh=1' : ''}`),
  scenarios: (id: string, specs: ScenarioSpec[]) => req<ProbabilityEstimate[]>(`/api/events/${enc(id)}/scenarios`, { method: 'POST', body: JSON.stringify({ specs }) }),
  explain: (id: string, spec: ScenarioSpec) => req<ProbabilityExplanation>(`/api/events/${enc(id)}/explain`, { method: 'POST', body: JSON.stringify({ spec }) }),
  odds: (id: string) => req<OddsComparison>(`/api/events/${enc(id)}/odds`),
  history: (id: string) =>
    req<{ snapshots: Array<{ snapshot_id: string; computed_at: string; n: number; model_version: string; kind: string }>; latest: Array<{ label: string; probability: number; computedAt: string; spec: ScenarioSpec }>; result: unknown }>(
      `/api/events/${enc(id)}/history`,
    ),
  calibration: (q: { sport?: string; market?: string; kind?: string } = {}) => {
    const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v) as Array<[string, string]>);
    return req<CalibrationResponse>(`/api/calibration?${p}`);
  },
  chat: (messages: Array<{ role: 'user' | 'assistant'; content: string }>, eventId?: string) => req<ChatResponse>('/api/chat', { method: 'POST', body: JSON.stringify({ messages, eventId }) }),
};
