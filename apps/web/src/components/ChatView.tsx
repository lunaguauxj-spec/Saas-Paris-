import { useEffect, useRef, useState } from 'react';
import { api, ApiError, type ChatAttachment, type ChatMessageMeta, type EventFixture } from '../lib/api';
import { useAuth } from '../lib/auth';
import { href } from '../lib/router';
import { pct } from '../lib/format';
import { Markdown } from './Markdown';
import { ProbabilityBar } from './ProbabilityCard';
import { ScoreRing } from './ui';
import { IArrowRight, ISend, ISpark } from './Icons';

export const GLOBAL_SUGGESTIONS = ['Analyse les matchs du jour', 'Quels matchs ont l’analyse la plus fiable ?', 'Comment fonctionne le Probability Engine ?'];
export const MATCH_SUGGESTIONS = [
  'Analyse ce match',
  'Compare ces deux équipes',
  'Analyse les confrontations historiques',
  'Analyse les performances des joueurs',
  'Explique les probabilités',
  'Quels sont les principaux facteurs de risque ?',
];

interface Msg {
  role: 'user' | 'assistant';
  content: string;
  meta?: ChatMessageMeta | null;
  error?: boolean;
}

function Attachment({ a }: { a: ChatAttachment }) {
  return (
    <div className="attach">
      <div className="upper" style={{ marginBottom: 10 }}>
        {a.title}
      </div>
      <div className="stack" style={{ gap: 12 }}>
        {a.items.map((it, i) =>
          a.type === 'matches' ? (
            <a key={i} className="row" href={it.eventId ? href('match', it.eventId) : undefined} style={{ flexWrap: 'nowrap', color: 'var(--text)' }}>
              <ScoreRing score={it.score ?? null} size="sm" />
              <span style={{ flex: 1, fontWeight: 600, fontSize: 13.5 }}>{it.label}</span>
              {it.probability !== null && <span className="num small muted">{pct(it.probability)}</span>}
              <IArrowRight size={14} className="faint" />
            </a>
          ) : (
            <div key={i} className="prob-row">
              <span className="small" style={{ fontWeight: 550 }}>
                {it.label}
              </span>
              <strong className="num small" style={{ textAlign: 'right' }}>
                {pct(it.probability)}
              </strong>
              {it.probability !== null && <ProbabilityBar p={it.probability} interval={it.low != null && it.high != null ? { low: it.low, high: it.high } : undefined} />}
            </div>
          ),
        )}
      </div>
    </div>
  );
}

export function ChatView({
  eventId,
  conversationId,
  onConversation,
  initialQuestion,
  compactHeader,
}: {
  eventId?: string;
  conversationId?: string;
  onConversation?: (id: string) => void;
  initialQuestion?: string;
  compactHeader?: boolean;
}) {
  const { me, refresh } = useAuth();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [conv, setConv] = useState<string | undefined>(conversationId);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<string | undefined>(eventId);
  const [events, setEvents] = useState<EventFixture[]>([]);
  const log = useRef<HTMLDivElement>(null);
  const asked = useRef(false);

  useEffect(() => {
    setConv(conversationId);
    if (!conversationId) {
      setMsgs([]);
      return;
    }
    api.conversation(conversationId).then(
      (c) => {
        setMsgs(c.messages.map((m) => ({ role: m.role, content: m.content, meta: m.meta })));
        if (c.eventId && !eventId) setSelectedEvent(c.eventId);
      },
      () => setMsgs([]),
    );
  }, [conversationId]);
  useEffect(() => {
    if (!eventId) api.events({ day: 'all' }).then((e) => setEvents(e.slice(0, 60)), () => undefined);
  }, [eventId]);
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: 'smooth' });
  }, [msgs, busy]);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setMsgs((m) => [...m, { role: 'user', content: q }]);
    setInput('');
    setBusy(true);
    try {
      const r = await api.chat(q, conv, selectedEvent);
      setConv(r.conversationId);
      if (r.conversationId !== conv) onConversation?.(r.conversationId);
      setMsgs((m) => [...m, { role: 'assistant', content: r.answer, meta: { mode: r.mode, grounded: r.grounded, unverified: r.unverified, attachments: r.attachments, followUps: r.followUps, toolCalls: r.toolCalls.map((t) => t.name), notice: r.notice, model: r.model } }]);
      refresh();
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'SportIQ AI est momentanément indisponible.';
      setMsgs((m) => [...m, { role: 'assistant', content: msg, error: true }]);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (initialQuestion && !asked.current) {
      asked.current = true;
      send(initialQuestion);
    }
  }, [initialQuestion]);

  const last = msgs[msgs.length - 1];
  const suggestions = last?.role === 'assistant' && last.meta?.followUps?.length ? last.meta.followUps : selectedEvent ? MATCH_SUGGESTIONS : GLOBAL_SUGGESTIONS;
  const ai = me?.usage.ai;
  const noAccess = me && me.entitlements.aiMessagesPerDay === 0;
  return (
    <div className="card chat">
      {!compactHeader && (
        <div className="spread chat-head" style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)' }}>
          <div className="row" style={{ gap: 10, flexWrap: 'nowrap', minWidth: 0 }}>
            <span className="brand-mark" style={{ width: 28, height: 28 }}>
              <ISpark size={14} color="#fff" />
            </span>
            <div>
              <strong>SportIQ AI</strong>
              <div className="xs faint">Interprète le Probability Engine — ne génère aucune probabilité elle-même</div>
            </div>
          </div>
          {ai && ai.limitPerDay > 0 && <span className="badge num">{ai.remainingToday} message{ai.remainingToday > 1 ? 's' : ''} restant{ai.remainingToday > 1 ? 's' : ''} aujourd’hui</span>}
        </div>
      )}
      {!eventId && (
        <div className="row" style={{ padding: '10px 18px', borderBottom: '1px solid var(--border)' }}>
          <label className="small muted" htmlFor="ai-event">
            Match :
          </label>
          <select id="ai-event" value={selectedEvent ?? ''} onChange={(e) => setSelectedEvent(e.target.value || undefined)} style={{ flex: 1, minWidth: 0, maxWidth: 460 }}>
            <option value="">Aucun match sélectionné</option>
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.home.name} – {e.away.name} · {e.competition}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="chat-log" ref={log} aria-live="polite">
        {!msgs.length && (
          <div className="empty" style={{ padding: '30px 10px' }}>
            <h3>{selectedEvent ? 'Que voulez-vous savoir sur ce match ?' : 'Posez votre question'}</h3>
            <p className="muted small">Chaque chiffre provient du Probability Engine et est vérifié automatiquement.</p>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`msg ${m.role}`} style={m.error ? { borderColor: 'color-mix(in srgb, var(--critical) 40%, transparent)' } : undefined}>
            {m.role === 'assistant' ? <Markdown text={m.content} /> : m.content}
            {m.meta?.attachments?.map((a, j) => <Attachment key={j} a={a} />)}
            {m.meta && m.role === 'assistant' && (
              <div className="row xs" style={{ marginTop: 10, gap: 6 }}>
                <span className="badge">{m.meta.mode === 'claude' ? 'Claude' : 'Mode déterministe'}</span>
                {!!m.meta.toolCalls?.length && <span className="badge">{m.meta.toolCalls.length} appel(s) au moteur</span>}
                {m.meta.grounded === false ? <span className="badge bad">Valeurs non vérifiées : {m.meta.unverified?.join(', ')}</span> : <span className="badge good">Chiffres vérifiés</span>}
              </div>
            )}
            {m.meta?.notice && (
              <div className="xs faint" style={{ marginTop: 6 }}>
                {m.meta.notice}
              </div>
            )}
          </div>
        ))}
        {busy && (
          <div className="msg assistant row" style={{ gap: 10 }}>
            <span className="spinner" /> <span className="muted small">Analyse en cours…</span>
          </div>
        )}
      </div>
      {noAccess ? (
        <div style={{ padding: 16, borderTop: '1px solid var(--border)' }} className="row">
          <span className="muted small" style={{ flex: 1 }}>
            SportIQ AI est inclus dans les offres Starter, Pro et Lifetime.
          </span>
          <a className="btn primary sm" href={href('pricing')}>
            Voir les offres
          </a>
        </div>
      ) : (
        <>
          <div className="suggestions">
            {suggestions.map((s) => (
              <button key={s} className="chip" onClick={() => send(s)} disabled={busy}>
                {s}
              </button>
            ))}
          </div>
          <form
            className="chat-input"
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
          >
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={selectedEvent ? 'Ex. « Quelle est la probabilité qu’il y ait plus de 2,5 buts ? »' : 'Ex. « Analyse les matchs du jour »'}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  send(input);
                }
              }}
              aria-label="Question pour SportIQ AI"
              rows={1}
            />
            <button className="btn primary" disabled={busy || !input.trim()} aria-label="Envoyer">
              <ISend size={16} />
            </button>
          </form>
        </>
      )}
    </div>
  );
}
