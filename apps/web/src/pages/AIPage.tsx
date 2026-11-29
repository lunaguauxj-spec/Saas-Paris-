import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { navigate } from '../lib/router';
import { relativeTime } from '../lib/format';
import { ChatView } from '../components/ChatView';
import { IClock, IPlus, ITrash, IX } from '../components/Icons';

export function AIPage({ conversationId, question }: { conversationId?: string; question?: string | null }) {
  const [convs, setConvs] = useState<Array<{ id: string; title: string; updatedAt: string }>>([]);
  const [panelOpen, setPanelOpen] = useState(false);
  const load = () => api.conversations().then(setConvs, () => undefined);
  useEffect(() => {
    load();
    setPanelOpen(false);
  }, [conversationId]);
  return (
    <div className="ai-layout">
      <div className="ai-mobile-bar mobile-only">
        <button className="btn sm" onClick={() => setPanelOpen(true)} aria-expanded={panelOpen}>
          <IClock size={15} /> Conversations{convs.length ? ` (${convs.length})` : ''}
        </button>
        <button className="btn sm" onClick={() => navigate('ai')}>
          <IPlus size={15} /> Nouvelle
        </button>
      </div>
      {panelOpen && <div className="scrim" onClick={() => setPanelOpen(false)} />}
      <aside className={`card conv-panel ${panelOpen ? 'open' : ''}`} aria-label="Historique des conversations">
        <div className="row" style={{ padding: 12, borderBottom: '1px solid var(--border)', flexWrap: 'nowrap' }}>
          <button className="btn block" onClick={() => navigate('ai')}>
            <IPlus size={16} /> Nouvelle conversation
          </button>
          <button className="icon-btn mobile-only" onClick={() => setPanelOpen(false)} aria-label="Fermer l’historique">
            <IX />
          </button>
        </div>
        <div className="conv-list">
          {!convs.length && <div className="small faint" style={{ padding: 10 }}>Vos conversations apparaîtront ici.</div>}
          {convs.map((c) => (
            <div key={c.id} className="row" style={{ flexWrap: 'nowrap', gap: 2 }}>
              <button className={`conv-item ${c.id === conversationId ? 'on' : ''}`} onClick={() => navigate(`ai/${c.id}`)} title={c.title}>
                {c.title}
                <div className="xs faint">{relativeTime(c.updatedAt)}</div>
              </button>
              <button
                className="star"
                aria-label={`Supprimer la conversation ${c.title}`}
                onClick={async () => {
                  await api.deleteConversation(c.id);
                  if (c.id === conversationId) navigate('ai');
                  load();
                }}
              >
                <ITrash size={15} />
              </button>
            </div>
          ))}
        </div>
      </aside>
      <ChatView key={conversationId ?? 'new'} conversationId={conversationId} initialQuestion={question ?? undefined} onConversation={(id) => (navigate(`ai/${id}`), load())} />
    </div>
  );
}
