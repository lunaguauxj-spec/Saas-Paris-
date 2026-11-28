import { useEffect, useState } from 'react';
import { api, type Meta } from './lib/api';
import { useRoute } from './lib/router';
import { EventsPage } from './pages/EventsPage';
import { EventPage } from './pages/EventPage';
import { CalibrationPage } from './pages/CalibrationPage';
import { MethodologyPage } from './pages/MethodologyPage';
import { ChatPanel } from './components/ChatPanel';

function useTheme() {
  const [theme, setTheme] = useState<'light' | 'dark' | null>(() => {
    try {
      return (localStorage.getItem('sportiq-theme') as 'light' | 'dark' | null) ?? null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    if (theme) document.documentElement.dataset.theme = theme;
    else delete document.documentElement.dataset.theme;
    try {
      if (theme) localStorage.setItem('sportiq-theme', theme);
      else localStorage.removeItem('sportiq-theme');
    } catch {
      /* stockage indisponible : préférence non mémorisée */
    }
  }, [theme]);
  const isDark = theme ? theme === 'dark' : window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  return { isDark, toggle: () => setTheme(isDark ? 'light' : 'dark') };
}

export function App() {
  const route = useRoute();
  const [meta, setMeta] = useState<Meta | null>(null);
  const { isDark, toggle } = useTheme();
  useEffect(() => {
    api.meta().then(setMeta, () => setMeta(null));
  }, []);
  const [page, ...rest] = route;
  const nav = [
    ['', 'Événements'],
    ['calibration', 'Calibration'],
    ['ai', 'SportIQ AI'],
    ['methodology', 'Méthodologie'],
  ];
  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#/">
            <span className="brand-mark" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 32 32">
                <path d="M6 23l6-8 5 5 9-12" stroke="white" strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            SportIQ <small>Probability Engine</small>
          </a>
          <nav className="nav">
            {nav.map(([k, l]) => (
              <a key={k} href={`#/${k}`} className={(page ?? '') === k || (k === '' && page === 'event') ? 'active' : ''}>
                {l}
              </a>
            ))}
          </nav>
          <button className="icon-btn" onClick={toggle} aria-label={isDark ? 'Passer en thème clair' : 'Passer en thème sombre'}>
            {isDark ? '☀️' : '🌙'}
          </button>
        </div>
      </header>
      <main>
        {meta?.syntheticDataPresent && page !== 'event' && (
          <div className="banner synthetic">
            <span aria-hidden="true">⚠️</span>
            <div>
              <strong>Des données synthétiques de test sont chargées</strong>
              <span className="small">Les événements marqués « données synthétiques » ne sont pas réels. Importez des données réelles pour une utilisation en production.</span>
            </div>
          </div>
        )}
        {(!page || page === '') && <EventsPage meta={meta} />}
        {page === 'event' && rest[0] && <EventPage id={rest[0]} tab={rest[1]} />}
        {page === 'calibration' && <CalibrationPage />}
        {page === 'methodology' && <MethodologyPage meta={meta} />}
        {page === 'ai' && (
          <div style={{ maxWidth: 900, margin: '0 auto' }}>
            <h1 style={{ marginBottom: 12 }}>SportIQ AI</h1>
            <ChatPanel />
          </div>
        )}
      </main>
      <footer className="footer">
        SportIQ — les probabilités sont des estimations statistiques, pas des certitudes. Aucune garantie de gain. Jouez de manière responsable · moteur v{meta?.engine.version ?? '—'}
      </footer>
    </div>
  );
}
