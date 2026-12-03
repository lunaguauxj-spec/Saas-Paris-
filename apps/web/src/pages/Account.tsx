import { useEffect, useState } from 'react';
import { api, ApiError, type Alert, type Favorite } from '../lib/api';
import { useAuth } from '../lib/auth';
import { href, navigate } from '../lib/router';
import { PLAN_LABEL, SPORT_LABEL, dateShort, relativeTime } from '../lib/format';
import { Avatar } from '../components/Shell';
import { ErrorBanner, PageHead } from '../components/ui';
import { ITrash } from '../components/Icons';
import { BillingPage } from './Billing';

export function applyTheme(theme: 'dark' | 'light' | 'system' | undefined) {
  document.documentElement.dataset.theme = theme ?? 'dark';
  try {
    localStorage.setItem('sportiq-theme', theme ?? 'dark');
  } catch {
    /* stockage indisponible */
  }
}

export function ProfilePage() {
  const { me } = useAuth();
  const [favs, setFavs] = useState<Favorite[]>([]);
  useEffect(() => {
    api.favorites().then(setFavs, () => undefined);
  }, []);
  if (!me) return null;
  const teams = favs.filter((f) => f.kind === 'team');
  const players = favs.filter((f) => f.kind === 'player');
  const sports = me.user.prefs.favoriteSports ?? [];
  return (
    <>
      <PageHead title="Profil" actions={<a className="btn" href={href('settings')}>Modifier</a>} />
      <section className="card pad row" style={{ gap: 18 }}>
        <Avatar name={me.user.name} size="xl" />
        <div style={{ flex: 1, minWidth: 200 }}>
          <h2>{me.user.name}</h2>
          <div className="muted">{me.user.email}</div>
          <div className="xs faint" style={{ marginTop: 4 }}>Membre depuis le {dateShort(me.user.createdAt)}</div>
        </div>
        <a className="btn" href={href('settings', 'billing')}>
          <span className={`badge ${me.plan === 'none' ? '' : 'accent'}`}>{PLAN_LABEL[me.plan]}</span> Mon abonnement
        </a>
      </section>
      <div className="grid g3" style={{ marginTop: 16 }}>
        <section className="card pad">
          <div className="upper">Sports favoris</div>
          <div className="row" style={{ marginTop: 10 }}>
            {sports.length ? sports.map((s) => <span key={s} className="chip">{SPORT_LABEL[s]}</span>) : <span className="small muted">Aucun — à choisir dans les paramètres.</span>}
          </div>
        </section>
        <section className="card pad">
          <div className="upper">Équipes favorites</div>
          <div className="stack" style={{ gap: 6, marginTop: 10 }}>
            {teams.length ? teams.map((t) => <span key={t.id}>{t.label}</span>) : <span className="small muted">Aucune pour l’instant.</span>}
          </div>
        </section>
        <section className="card pad">
          <div className="upper">Joueurs favoris</div>
          <div className="stack" style={{ gap: 6, marginTop: 10 }}>
            {players.length ? players.map((t) => <span key={t.id}>{t.label}</span>) : <span className="small muted">Aucun pour l’instant.</span>}
          </div>
        </section>
      </div>
      <section className="card pad" style={{ marginTop: 16 }}>
        <div className="upper">Notifications</div>
        <div className="kv small" style={{ marginTop: 10 }}>
          <div>Dans l’application</div>
          <div>{me.user.prefs.notifyInApp === false ? 'Désactivées' : 'Activées'}</div>
          <div>Par e-mail</div>
          <div>{me.user.prefs.notifyEmail ? 'Demandées (envoi non configuré sur ce serveur)' : 'Désactivées'}</div>
        </div>
      </section>
    </>
  );
}

const SECTIONS = [
  ['account', 'Compte'],
  ['billing', 'Abonnement'],
  ['alerts', 'Alertes'],
  ['notifications', 'Notifications'],
  ['appearance', 'Apparence'],
  ['security', 'Sécurité'],
] as const;

export function SettingsPage({ section }: { section?: string }) {
  const current = (SECTIONS.find(([k]) => k === section)?.[0] ?? 'account') as (typeof SECTIONS)[number][0];
  return (
    <>
      <PageHead title="Paramètres" />
      <nav className="tabs" style={{ marginTop: 0 }}>
        {SECTIONS.map(([k, l]) => (
          <button key={k} className={current === k ? 'active' : ''} onClick={() => (window.location.hash = href('settings', k))}>
            {l}
          </button>
        ))}
      </nav>
      {current === 'account' && <AccountSection />}
      {current === 'billing' && <BillingPage />}
      {current === 'alerts' && <AlertsSection />}
      {current === 'notifications' && <NotificationsSection />}
      {current === 'appearance' && <AppearanceSection />}
      {current === 'security' && <SecuritySection />}
    </>
  );
}

function useSave() {
  const { setMe } = useAuth();
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const save = async (patch: Parameters<typeof api.updateMe>[0]) => {
    setErr(null);
    try {
      setMe(await api.updateMe(patch));
      setMsg('Enregistré.');
      setTimeout(() => setMsg(null), 2000);
    } catch (e) {
      setErr(e);
    }
  };
  return { msg, err, save };
}

function AccountSection() {
  const { me } = useAuth();
  const [name, setName] = useState(me?.user.name ?? '');
  const [sports, setSports] = useState<string[]>(me?.user.prefs.favoriteSports ?? []);
  const { msg, err, save } = useSave();
  if (!me) return null;
  return (
    <section className="card pad stack" style={{ maxWidth: 620 }}>
      <ErrorBanner error={err} />
      <label className="field">
        Nom
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        E-mail
        <input value={me.user.email} disabled />
      </label>
      <div className="field">
        Sports favoris
        <div className="row">
          {['football', 'tennis', 'basketball', 'hockey'].map((s) => (
            <button key={s} type="button" className={`chip ${sports.includes(s) ? 'on' : ''}`} onClick={() => setSports((x) => (x.includes(s) ? x.filter((y) => y !== s) : [...x, s]))} aria-pressed={sports.includes(s)}>
              {SPORT_LABEL[s]}
            </button>
          ))}
        </div>
      </div>
      <div className="row">
        <button className="btn primary" onClick={() => save({ name, prefs: { favoriteSports: sports } })}>
          Enregistrer
        </button>
        {msg && <span className="small muted">{msg}</span>}
      </div>
    </section>
  );
}

function NotificationsSection() {
  const { me } = useAuth();
  const { msg, err, save } = useSave();
  if (!me) return null;
  const p = me.user.prefs;
  return (
    <section className="card pad stack" style={{ maxWidth: 620 }}>
      <ErrorBanner error={err} />
      <label className="check" style={{ fontSize: 14 }}>
        <input type="checkbox" checked={p.notifyInApp !== false} onChange={(e) => save({ prefs: { notifyInApp: e.target.checked } })} /> Notifications dans l’application (alertes, paiements)
      </label>
      <label className="check" style={{ fontSize: 14 }}>
        <input type="checkbox" checked={!!p.notifyEmail} onChange={(e) => save({ prefs: { notifyEmail: e.target.checked } })} /> Notifications par e-mail
      </label>
      <p className="xs faint" style={{ margin: 0 }}>
        L’envoi d’e-mails nécessite un fournisseur d’e-mails, non configuré sur ce serveur : votre préférence est enregistrée et sera appliquée dès son activation.
      </p>
      {msg && <span className="small muted">{msg}</span>}
    </section>
  );
}

function AppearanceSection() {
  const { me } = useAuth();
  const { save } = useSave();
  const theme = me?.user.prefs.theme ?? 'dark';
  return (
    <section className="card pad" style={{ maxWidth: 620 }}>
      <div className="field">
        Thème
        <div className="segmented" style={{ alignSelf: 'flex-start' }}>
          {(
            [
              ['dark', 'Sombre'],
              ['light', 'Clair'],
              ['system', 'Système'],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              className={theme === k ? 'on' : ''}
              onClick={() => {
                applyTheme(k);
                save({ prefs: { theme: k } });
              }}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function PasswordCard() {
  const { setMe } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      const r = await api.changePassword(current, next);
      setMsg(r.message);
      setMe(null);
      window.location.hash = href('login');
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : x);
    }
  };
  return (
    <form className="card pad stack" onSubmit={submit}>
      <h3>Mot de passe</h3>
      <ErrorBanner error={err} />
      <label className="field">
        Mot de passe actuel
        <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
      </label>
      <label className="field">
        Nouveau mot de passe
        <input type="password" value={next} onChange={(e) => setNext(e.target.value)} minLength={10} autoComplete="new-password" required />
      </label>
      <button className="btn primary" style={{ alignSelf: 'flex-start' }}>
        Changer le mot de passe
      </button>
      <p className="xs faint" style={{ margin: 0 }}>
        Toutes vos sessions seront déconnectées.
      </p>
      {msg && <span className="small muted">{msg}</span>}
    </form>
  );
}

function SecuritySection() {
  return (
    <div className="stack" style={{ maxWidth: 620 }}>
      <PasswordCard />
      <ExportCard />
      <DeleteAccountCard />
    </div>
  );
}

function ExportCard() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const download = async () => {
    setBusy(true);
    setErr(null);
    try {
      const data = await api.exportData();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `sportiq-mes-donnees-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : x);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card pad stack">
      <h3>Télécharger mes données</h3>
      <p className="small muted" style={{ margin: 0 }}>
        Un fichier JSON avec votre compte, vos favoris, alertes, conversations, consommation, paiements et consentements.
      </p>
      <ErrorBanner error={err} />
      <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={download} disabled={busy}>
        {busy ? <span className="spinner" /> : 'Télécharger mes données'}
      </button>
    </section>
  );
}

function DeleteAccountCard() {
  const { me, setMe } = useAuth();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  if (!me) return null;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api.deleteAccount(password, confirm);
      setMe(null);
      navigate('');
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : x);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card pad stack danger-zone">
      <h3>Supprimer mon compte</h3>
      <ul className="small muted" style={{ margin: 0, paddingLeft: 18 }}>
        {me.subscription && ['active', 'trialing', 'past_due'].includes(me.subscription.status) && (
          <li>Votre abonnement est résilié immédiatement, sans remboursement de la période en cours.</li>
        )}
        {me.plan === 'lifetime' && <li>Votre accès Lifetime prend fin définitivement.</li>}
        <li>Vos favoris, alertes, notifications, conversations et préférences sont effacés.</li>
        <li>Les factures et les preuves de consentement sont conservées sans votre nom ni votre adresse e-mail, pour les obligations légales.</li>
        <li>Cette action est irréversible. Pensez à télécharger vos données avant.</li>
      </ul>
      {!open ? (
        <button className="btn danger" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(true)}>
          Supprimer mon compte…
        </button>
      ) : (
        <form className="stack" onSubmit={submit}>
          <label className="field">
            Mot de passe
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </label>
          <label className="field">
            Tapez SUPPRIMER pour confirmer
            <input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" required />
          </label>
          <ErrorBanner error={err} />
          <div className="row">
            <button className="btn danger" disabled={busy || confirm.trim().toUpperCase() !== 'SUPPRIMER'}>
              {busy ? <span className="spinner" /> : 'Supprimer définitivement'}
            </button>
            <button type="button" className="btn ghost" onClick={() => setOpen(false)}>
              Annuler
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function AlertsSection() {
  const { me } = useAuth();
  const [data, setData] = useState<{ items: Alert[]; limit: number; kinds: string[] } | null>(null);
  const [favs, setFavs] = useState<Favorite[]>([]);
  const [team, setTeam] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const load = () => api.alerts().then(setData, setErr);
  useEffect(() => {
    load();
    api.favorites().then(setFavs, () => undefined);
  }, []);
  if (!me) return null;
  const teamOptions = favs.filter((f) => f.kind === 'team' || f.kind === 'event');
  const add = async () => {
    setErr(null);
    const f = teamOptions.find((x) => x.ref === team);
    if (!f) return;
    try {
      if (f.kind === 'team') await api.addAlert({ kind: 'favorite_team_match', teamId: f.ref, label: `Nouveaux matchs : ${f.label}` });
      await load();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : e);
    }
  };
  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <ErrorBanner error={err} />
      <section className="card pad">
        <div className="spread">
          <h3>Vos alertes</h3>
          <span className="badge">
            {data?.items.filter((a) => a.active).length ?? 0} / {data?.limit ?? 0}
          </span>
        </div>
        {data && !data.items.length && <p className="muted small" style={{ marginTop: 10 }}>Aucune alerte.</p>}
        {data?.items.map((a) => (
          <div key={a.id} className="spread" style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
            <div>
              <strong className="small">{a.label}</strong>
              <div className="xs faint">
                {a.kind === 'probability_threshold' ? `Seuil ${Math.round((a.threshold ?? 0) * 100)} % (${a.direction === 'above' ? 'hausse' : 'baisse'})` : 'Nouveaux matchs'} · dernier déclenchement {a.lastTriggeredAt ? relativeTime(a.lastTriggeredAt) : 'jamais'}
              </div>
            </div>
            <button className="btn ghost sm danger" onClick={async () => setData({ ...data, items: await api.removeAlert(a.id) })} aria-label={`Supprimer l’alerte ${a.label}`}>
              <ITrash size={15} />
            </button>
          </div>
        ))}
      </section>
      {me.entitlements.alertsMax > 0 ? (
        <section className="card pad stack">
          <h3>Nouvelle alerte : matchs d’une équipe favorite</h3>
          <div className="row">
            <select value={team} onChange={(e) => setTeam(e.target.value)} style={{ flex: 1 }} aria-label="Équipe favorite">
              <option value="">Choisir une équipe favorite…</option>
              {favs
                .filter((f) => f.kind === 'team')
                .map((f) => (
                  <option key={f.id} value={f.ref}>
                    {f.label}
                  </option>
                ))}
            </select>
            <button className="btn primary" onClick={add} disabled={!team}>
              Créer
            </button>
          </div>
          {!favs.some((f) => f.kind === 'team') && <p className="xs faint" style={{ margin: 0 }}>Ajoutez d’abord une équipe en favori depuis un match (onglet Statistics).</p>}
          <p className="xs faint" style={{ margin: 0 }}>
            {me.entitlements.alertKinds.includes('probability_threshold')
              ? 'Alertes de probabilité : depuis l’explication d’une probabilité (« Pourquoi X % ? »), créez une alerte de seuil.'
              : 'Les alertes de seuil de probabilité personnalisées sont incluses dans SportIQ Pro et Lifetime.'}
          </p>
        </section>
      ) : (
        <section className="card pad">
          <p className="muted" style={{ margin: 0 }}>Les alertes sont incluses dans les offres SportIQ.</p>
        </section>
      )}
    </div>
  );
}
