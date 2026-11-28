import { useEffect, useRef, useState } from 'react';
import { api, type ChatResponse } from '../lib/api';
import { Markdown } from './Markdown';

export const EVENT_SUGGESTIONS = [
  'Analyse toutes les probabilités de ce match.',
  'Donne-moi les scénarios avec leurs pourcentages.',
  'Pourquoi cette probabilité de victoire ?',
  'Quelles statistiques ont le plus influencé le modèle ?',
  'Compare les probabilités de victoire et de nul.',
  'Analyse les probabilités de buts.',
  'Analyse les probabilités individuelles des joueurs.',
  'Quel joueur possède la plus forte probabilité de marquer ?',
  'Montre-moi les scénarios les plus probables.',
  'Quelles sont les données qui manquent ?',
  'Quels facteurs pourraient faire évoluer ces probabilités ?',
];

interface Msg {
  role: 'user' | 'assistant';
  content: string;
  meta?: ChatResponse;
}

export function ChatPanel({ eventId, title }: { eventId?: string; title?: string }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: 'smooth' });
  }, [msgs, busy]);
  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    const next: Msg[] = [...msgs, { role: 'user', content: q }];
    setMsgs(next);
    setInput('');
    setBusy(true);
    try {
      const r = await api.chat(
        next.map((m) => ({ role: m.role, content: m.content })),
        eventId,
      );
      setMsgs([...next, { role: 'assistant', content: r.answer, meta: r }]);
    } catch (e) {
      setMsgs([...next, { role: 'assistant', content: `Erreur : ${(e as Error).message}` }]);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card chat">
      <div className="spread" style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
        <div>
          <strong>SportIQ AI</strong>
          <div className="small muted">{title ?? 'Interprète les résultats du Probability Engine — ne génère aucune probabilité elle-même.'}</div>
        </div>
      </div>
      <div className="chat-log" ref={log}>
        {!msgs.length && (
          <div className="empty" style={{ padding: 12 }}>
            Posez une question sur {eventId ? 'ce match' : 'un match suivi'}. Chaque chiffre de la réponse provient du moteur et est vérifié automatiquement.
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.role === 'assistant' ? <Markdown text={m.content} /> : m.content}
            {m.meta && (
              <div className="row small" style={{ marginTop: 6, gap: 6 }}>
                <span className="badge">{m.meta.mode === 'claude' ? `Claude${m.meta.model ? ` · ${m.meta.model}` : ''}` : 'Mode déterministe'}</span>
                {m.meta.toolCalls.length > 0 && <span className="badge">{m.meta.toolCalls.length} appel(s) au moteur</span>}
                {m.meta.grounded ? <span className="badge good">Chiffres vérifiés</span> : <span className="badge bad">Valeurs non vérifiées : {m.meta.unverified.join(', ')}</span>}
              </div>
            )}
            {m.meta?.notice && <div className="small faint" style={{ marginTop: 4 }}>{m.meta.notice}</div>}
          </div>
        ))}
        {busy && <div className="msg assistant muted">Analyse en cours…</div>}
      </div>
      {eventId && (
        <div className="suggestions">
          {EVENT_SUGGESTIONS.slice(0, msgs.length ? 4 : 11).map((s) => (
            <button key={s} className="chip" onClick={() => send(s)} disabled={busy}>
              {s}
            </button>
          ))}
        </div>
      )}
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
          placeholder="Ex. « Quelle est la probabilité qu’il y ait plus de 2,5 buts ? »"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
          aria-label="Question pour SportIQ AI"
        />
        <button className="btn primary" disabled={busy || !input.trim()}>
          Envoyer
        </button>
      </form>
    </div>
  );
}
