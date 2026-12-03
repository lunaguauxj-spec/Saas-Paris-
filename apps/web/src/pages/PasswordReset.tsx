import { useState } from 'react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { href, navigate } from '../lib/router';
import { Brand } from '../components/Shell';

/** Demande d'un lien de réinitialisation : même réponse que le compte existe ou non. */
export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setDone((await api.forgotPassword(email)).message);
    } catch (x) {
      setError(x instanceof ApiError ? x.message : 'Demande impossible pour le moment.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="auth-wrap">
      <form className="card auth-card stack fade-in" onSubmit={submit}>
        <Brand />
        <div>
          <h1 style={{ fontSize: 24 }}>Mot de passe oublié</h1>
          <p className="muted" style={{ marginTop: 6 }}>
            Indiquez l’adresse de votre compte : nous vous envoyons un lien pour choisir un nouveau mot de passe.
          </p>
        </div>
        {done ? (
          <div className="banner info" role="status" style={{ margin: 0 }}>
            <div>{done}</div>
          </div>
        ) : (
          <>
            <label className="field">
              E-mail
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
            </label>
            {error && (
              <div className="banner error" role="alert" style={{ margin: 0 }}>
                {error}
              </div>
            )}
            <button className="btn primary lg block" disabled={busy}>
              {busy ? <span className="spinner" /> : 'Recevoir le lien'}
            </button>
          </>
        )}
        <a className="small" href={href('login')} style={{ textAlign: 'center' }}>
          ← Retour à la connexion
        </a>
      </form>
    </div>
  );
}

/** Choix du nouveau mot de passe depuis le lien reçu par e-mail (valable 1 h, usage unique). */
export function ResetPasswordPage({ token }: { token: string | null }) {
  const { setMe } = useAuth();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setError('Les deux mots de passe ne sont pas identiques.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setMe(await api.resetPassword(token ?? '', password));
      navigate('dashboard');
    } catch (x) {
      setError(x instanceof ApiError ? x.message : 'Réinitialisation impossible pour le moment.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="auth-wrap">
      <form className="card auth-card stack fade-in" onSubmit={submit}>
        <Brand />
        <div>
          <h1 style={{ fontSize: 24 }}>Nouveau mot de passe</h1>
          <p className="muted" style={{ marginTop: 6 }}>
            Vos autres sessions seront fermées et vous serez connecté avec ce nouveau mot de passe.
          </p>
        </div>
        {!token ? (
          <div className="banner error" role="alert" style={{ margin: 0 }}>
            <div>
              Ce lien est incomplet. <a href={href('forgot-password')}>Demandez un nouveau lien</a>.
            </div>
          </div>
        ) : (
          <>
            <label className="field">
              Nouveau mot de passe
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={10} required />
              <span className="xs faint">10 caractères minimum.</span>
            </label>
            <label className="field">
              Confirmez le mot de passe
              <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" minLength={10} required />
            </label>
            {error && (
              <div className="banner error" role="alert" style={{ margin: 0 }}>
                <div>
                  {error} {/expiré|invalide/.test(error) && <a href={href('forgot-password')}>Demander un nouveau lien</a>}
                </div>
              </div>
            )}
            <button className="btn primary lg block" disabled={busy}>
              {busy ? <span className="spinner" /> : 'Enregistrer et me connecter'}
            </button>
          </>
        )}
      </form>
    </div>
  );
}
