import { useState } from 'react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { href, navigate } from '../lib/router';
import { Brand } from '../components/Shell';
import { ConsentCheck, LegalLinks } from '../components/Legal';
import { useLegal } from '../lib/legal';

export function AuthPage({ mode, plan }: { mode: 'login' | 'signup'; plan?: string | null }) {
  const { setMe } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [waiver, setWaiver] = useState(false);
  const legal = useLegal();
  const paidPlan = plan && ['starter', 'pro', 'lifetime'].includes(plan) ? plan : null;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'signup' && !acceptTerms) {
      setError('Cochez la case d’acceptation des conditions pour créer votre compte.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const me = mode === 'signup' ? await api.signup(email, password, name, acceptTerms) : await api.login(email, password);
      setMe(me);
      if (paidPlan && me.plan === 'none') {
        // Sans la déclaration d'accès immédiat, pas de paiement : la page Tarifs la redemande.
        if (me.billing.checkoutAvailable[paidPlan as 'pro'] && waiver) {
          try {
            const { url } = await api.checkout(paidPlan as 'pro', true);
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
          {mode === 'login' && (
            <a className="xs" href={href('forgot-password')} style={{ alignSelf: 'flex-end' }}>
              Mot de passe oublié ?
            </a>
          )}
        </label>
        {mode === 'signup' && legal && (
          <ConsentCheck id="accept-terms" checked={acceptTerms} onChange={setAcceptTerms} text={legal.consentTexts.terms}>
            <LegalLinks docs={['cgu', 'cgv', 'confidentialite']} />
          </ConsentCheck>
        )}
        {paidPlan && legal && (
          <ConsentCheck id="withdrawal-waiver" checked={waiver} onChange={setWaiver} text={legal.consentTexts.withdrawal_waiver}>
            <span className="faint">Sans cette case, vous choisirez votre offre après la connexion.</span>
          </ConsentCheck>
        )}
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
