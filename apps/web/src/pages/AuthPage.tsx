import { useState } from 'react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { href, navigate } from '../lib/router';
import { Brand } from '../components/Shell';

export function AuthPage({ mode, plan }: { mode: 'login' | 'signup'; plan?: string | null }) {
  const { setMe } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const me = mode === 'signup' ? await api.signup(email, password, name) : await api.login(email, password);
      setMe(me);
      if (plan && ['starter', 'pro', 'lifetime'].includes(plan) && me.plan === 'none') {
        if (me.billing.checkoutAvailable[plan as 'pro']) {
          try {
            const { url } = await api.checkout(plan as 'pro');
            window.location.assign(url);
            return;
          } catch {
            navigate('pricing');
            return;
          }
        }
        navigate('pricing');
        return;
      }
      navigate('dashboard');
    } catch (x) {
      setError(x instanceof ApiError ? x.message : 'Connexion impossible.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="auth-wrap">
      <form className="card auth-card stack fade-in" onSubmit={submit}>
        <Brand />
        <div>
          <h1 style={{ fontSize: 24 }}>{mode === 'signup' ? 'Créer votre compte' : 'Bon retour'}</h1>
          <p className="muted" style={{ marginTop: 6 }}>
            {mode === 'signup' ? (plan ? 'Votre compte d’abord, puis le paiement sécurisé.' : 'Accédez au Probability Engine en quelques secondes.') : 'Connectez-vous à SportIQ.'}
          </p>
        </div>
        {mode === 'signup' && (
          <label className="field">
            Nom
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
          </label>
        )}
        <label className="field">
          E-mail
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </label>
        <label className="field">
          Mot de passe
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength={mode === 'signup' ? 10 : undefined} required />
          {mode === 'signup' && <span className="xs faint">10 caractères minimum.</span>}
        </label>
        {error && (
          <div className="banner error" role="alert" style={{ margin: 0 }}>
            {error}
          </div>
        )}
        <button className="btn primary lg block" disabled={busy}>
          {busy ? <span className="spinner" /> : mode === 'signup' ? 'Créer mon compte' : 'Se connecter'}
        </button>
        <div className="small muted" style={{ textAlign: 'center' }}>
          {mode === 'signup' ? (
            <>
              Déjà inscrit ? <a href={href('login')}>Se connecter</a>
            </>
          ) : (
            <>
              Pas encore de compte ? <a href={href('signup')}>Créer un compte</a>
            </>
          )}
        </div>
        <a className="xs faint" href="#/" style={{ textAlign: 'center' }}>
          ← Retour à l’accueil
        </a>
      </form>
    </div>
  );
}
