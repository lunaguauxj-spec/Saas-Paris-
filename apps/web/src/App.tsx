import type { ReactElement } from 'react';
import { useEffect, useState } from 'react';
import { api, type Meta } from './lib/api';
import { AuthProvider, useAuth } from './lib/auth';
import { useRoute, navigate, href } from './lib/router';
import { Shell } from './components/Shell';
import { Landing } from './pages/Landing';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/Dashboard';
import { MatchesPage } from './pages/Matches';
import { MatchPage } from './pages/MatchPage';
import { ProbabilityCenter } from './pages/ProbabilityCenter';
import { AIPage } from './pages/AIPage';
import { FavoritesPage } from './pages/Favorites';
import { HistoryPage } from './pages/History';
import { PricingPage } from './pages/Pricing';
import { ProfilePage, SettingsPage, applyTheme } from './pages/Account';
import { SupportPage } from './pages/Support';
import { MethodologyPage } from './pages/MethodologyPage';
import { ForgotPasswordPage, ResetPasswordPage } from './pages/PasswordReset';
import { LegalPage } from './pages/Legal';
import { LegalFooter } from './components/Legal';
import { ISpark } from './components/Icons';

const SPORTS = new Set(['football', 'tennis', 'basketball', 'hockey']);

function Router() {
  const { parts, query } = useRoute();
  const { me, loading } = useAuth();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [page = '', a, b] = parts;
  useEffect(() => {
    api.meta().then(setMeta, () => undefined);
  }, []);
  useEffect(() => {
    if (me?.user.prefs.theme) applyTheme(me.user.prefs.theme);
  }, [me?.user.prefs.theme]);
  if (loading)
    return (
      <div className="auth-wrap">
        <span className="spinner" aria-label="Chargement" />
      </div>
    );

  // Pages publiques
  if (page === 'forgot-password') return <ForgotPasswordPage />;
  if (page === 'reset-password') return <ResetPasswordPage token={query.get('token')} />;
  if (page === 'login' || page === 'signup') {
    if (me && !query.get('plan')) {
      navigate('dashboard');
      return null;
    }
    return <AuthPage mode={page} plan={query.get('plan')} />;
  }
  if (!me) {
    if (page === 'pricing')
      return (
        <div className="landing">
          <div className="landing-nav">
            <a className="brand" href="#/">
              SportIQ
            </a>
            <a className="btn primary" href={href('signup')}>
              Commencer
            </a>
          </div>
          <PricingPage />
        </div>
      );
    if (page === 'methodology')
      return (
        <div className="landing" style={{ paddingTop: 24 }}>
          <MethodologyPage meta={meta} />
        </div>
      );
    if (page === 'legal')
      return (
        <div className="landing" style={{ paddingTop: 24 }}>
          <div className="landing-nav">
            <a className="brand" href="#/">
              SportIQ
            </a>
            <a className="btn" href={href('login')}>
              Se connecter
            </a>
          </div>
          <LegalPage doc={a} />
          <LegalFooter />
        </div>
      );
    return <Landing />;
  }

  // Application (connecté)
  let active = page || 'dashboard';
  let content: ReactElement;
  if (!page || page === 'dashboard') content = <DashboardPage />;
  else if (page === 'matches') content = <MatchesPage initialQuery={query.get('q') ?? undefined} />;
  else if (SPORTS.has(page)) content = <MatchesPage key={page} sport={page} />;
  else if (page === 'match' && a) {
    active = 'matches';
    content = <MatchPage id={a} tab={b} />;
  } else if (page === 'probability-center') content = <ProbabilityCenter tab={a} />;
  else if (page === 'ai') content = <AIPage conversationId={a} question={query.get('q')} />;
  else if (page === 'favorites') content = <FavoritesPage />;
  else if (page === 'history') content = <HistoryPage />;
  else if (page === 'pricing') content = <PricingPage />;
  else if (page === 'profile') content = <ProfilePage />;
  else if (page === 'settings') content = <SettingsPage section={a} />;
  else if (page === 'support') content = <SupportPage />;
  else if (page === 'legal') {
    active = 'support';
    content = <LegalPage doc={a} />;
  } else if (page === 'methodology') {
    active = 'support';
    content = <MethodologyPage meta={meta} />;
  } else
    content = (
      <div className="card empty">
        <h3>Page introuvable</h3>
        <a className="btn" href={href('dashboard')}>
          Retour au dashboard
        </a>
      </div>
    );
  return (
    <Shell active={active}>
      {meta?.syntheticDataPresent && page !== 'match' && (
        <div className="banner warn">
          <div>
            <strong>Données synthétiques de test chargées</strong>
            Les matchs marqués « données synthétiques » ne sont pas réels. Importez des données réelles pour une utilisation en production.
          </div>
        </div>
      )}
      {content}
      {page !== 'ai' && <LegalFooter />}
      {page !== 'ai' && !(page === 'match' && b === 'ai') && (
        <a className="btn primary ai-fab" href={page === 'match' && a ? href('match', a, 'ai') : href('ai')} aria-label="Ouvrir SportIQ AI">
          <ISpark size={17} /> <span>SportIQ AI</span>
        </a>
      )}
    </Shell>
  );
}

export function App() {
  return (
    <AuthProvider>
      <Router />
    </AuthProvider>
  );
}
