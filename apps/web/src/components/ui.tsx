import { useState, type ReactNode } from 'react';
import type { EventFixture, IntelligenceScore, Usage } from '../lib/api';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { href } from '../lib/router';
import { SPORT_LABEL, dateTime, initials, parisDateTime, timeOf } from '../lib/format';
import { IArrowRight, ILock, ISpark, IStar, SPORT_ICONS } from './Icons';

export function PageHead({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}

export function Skeleton({ h = 120, n = 1 }: { h?: number; n?: number }) {
  return (
    <div className="grid g3">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="skeleton" style={{ height: h }} />
      ))}
    </div>
  );
}

export function ErrorBanner({ error }: { error: unknown }) {
  if (!error) return null;
  const msg = error instanceof Error ? error.message : String(error);
  return (
    <div className="banner error" role="alert">
      <div>
        <strong>Une erreur est survenue</strong>
        {msg}
      </div>
    </div>
  );
}

export function ScoreRing({ score, size }: { score: number | null | undefined; size?: 'sm' }) {
  return (
    <span className={`score-ring ${size ?? ''}`} style={{ ['--v' as string]: score ?? 0 }} role="img" aria-label={`Match Intelligence Score ${score ?? 'indisponible'} sur 100`}>
      <span className="num">{score ?? '—'}</span>
    </span>
  );
}

export function IntelligenceBlock({ s }: { s: IntelligenceScore | null }) {
  return (
    <div className="row" style={{ gap: 14, flexWrap: 'nowrap' }}>
      <ScoreRing score={s?.score} />
      <div>
        <div className="upper">Match Intelligence Score</div>
        <div style={{ fontWeight: 650 }}>{s ? s.label : 'Indisponible'}</div>
        <div className="xs faint">{s ? `Données ${s.components.dataQuality} · confiance ${s.components.confidence} · précision ${s.components.precision}` : 'Données insuffisantes'}</div>
      </div>
    </div>
  );
}

export function TeamBadge({ name }: { name: string }) {
  return <span className="team-badge">{initials(name)}</span>;
}

export function FavoriteStar({ kind, refId, label, sport, initial }: { kind: 'event' | 'team' | 'player'; refId: string; label: string; sport?: string; initial?: boolean }) {
  const { me } = useAuth();
  const [on, setOn] = useState(!!initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!me || me.entitlements.favoritesMax <= 0) return null;
  const toggle = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      if (on) {
        const favs = await api.favorites();
        const f = favs.find((x) => x.kind === kind && x.ref === refId);
        if (f) await api.removeFavorite(f.id);
        setOn(false);
      } else {
        await api.addFavorite({ kind, ref: refId, label, sport });
        setOn(true);
      }
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  };
  return (
    <button className={`star ${on ? 'on' : ''}`} onClick={toggle} aria-pressed={on} aria-label={on ? `Retirer ${label} des favoris` : `Ajouter ${label} aux favoris`} title={err ?? (on ? 'Retirer des favoris' : 'Ajouter aux favoris')}>
      <IStar size={17} fill={on ? 'currentColor' : 'none'} />
    </button>
  );
}

export function MatchCard({ e, score, favorite }: { e: EventFixture; score?: number | null; favorite?: boolean }) {
  const Icon = SPORT_ICONS[e.sport];
  return (
    <a className="card match-card" href={href('match', e.id)}>
      <div className="match-meta">
        <Icon size={15} />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.competition}</span>
        <span style={{ marginLeft: 'auto' }} className="row">
          {e.status === 'live' ? <span className="badge live">Live</span> : e.status === 'finished' ? <span className="badge">Terminé</span> : <span className="num">{dateTime(e.startTime)}</span>}
          <FavoriteStar kind="event" refId={e.id} label={`${e.home.name} – ${e.away.name}`} sport={e.sport} initial={favorite} />
        </span>
      </div>
      <div className="spread" style={{ alignItems: 'flex-end' }}>
        <div className="teams">
          <div className="team">
            <TeamBadge name={e.home.name} /> {e.home.name}
            {e.status === 'live' && e.live?.homeScore !== undefined && <span className="num" style={{ marginLeft: 6 }}>{e.live.homeScore}</span>}
          </div>
          <div className="team">
            <TeamBadge name={e.away.name} /> {e.away.name}
            {e.status === 'live' && e.live?.awayScore !== undefined && <span className="num" style={{ marginLeft: 6 }}>{e.live.awayScore}</span>}
          </div>
        </div>
        {score !== undefined && score !== null && <ScoreRing score={score} size="sm" />}
      </div>
      {e.sourceId === 'synthetic' && <span className="xs faint">Données synthétiques de test</span>}
    </a>
  );
}

export function MatchRow({ e }: { e: EventFixture }) {
  const Icon = SPORT_ICONS[e.sport];
  return (
    <a className="list-row" href={href('match', e.id)}>
      <span className="num muted when">{e.status === 'live' ? <span className="badge live">Live</span> : timeOf(e.startTime)}</span>
      <span>
        <span style={{ fontWeight: 600 }}>
          {e.home.name} <span className="faint">–</span> {e.away.name}
        </span>
        <span className="small faint row" style={{ gap: 6 }}>
          <Icon size={13} /> {SPORT_LABEL[e.sport]} · {e.competition}
        </span>
      </span>
      <IArrowRight size={16} className="faint" />
    </a>
  );
}

/** Carte « Analyses quotidiennes » (Starter uniquement). */
export function QuotaCard({ usage, compact }: { usage: Usage; compact?: boolean }) {
  const lim = usage.analyses.limit;
  if (lim === null) return null;
  const remaining = usage.analyses.remaining ?? 0;
  const msg = remaining === 0 ? `Vous avez utilisé vos ${lim} analyses aujourd’hui` : `${remaining} analyse${remaining > 1 ? 's' : ''} restante${remaining > 1 ? 's' : ''} aujourd’hui`;
  const meter = (
    <div className="meter" style={{ marginTop: 12 }} role="progressbar" aria-valuemin={0} aria-valuemax={lim} aria-valuenow={remaining} aria-label="Analyses restantes">
      <div style={{ width: `${(100 * remaining) / lim}%` }} />
    </div>
  );
  if (compact)
    return (
      <div className="card pad" style={{ display: 'flex', flexDirection: 'column' }}>
        <div className="upper">Analyses quotidiennes</div>
        <div style={{ fontSize: 28, fontWeight: 700, marginTop: 4 }} className="num">
          {remaining} <span className="faint" style={{ fontSize: 18, fontWeight: 600 }}>/ {lim}</span>
        </div>
        <div className="small muted">analyses disponibles</div>
        {meter}
        <div className="spread" style={{ marginTop: 'auto', paddingTop: 10, flexWrap: 'wrap', gap: 6 }}>
          <span className="xs faint">{msg}</span>
          <a className="small" href={href('pricing')} style={{ fontWeight: 600 }}>
            Passer à Pro
          </a>
        </div>
      </div>
    );
  return (
    <div className="card pad">
      <div className="spread" style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <div className="upper">Analyses quotidiennes</div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 2 }} className="num">
            {remaining} <span className="faint" style={{ fontSize: 15 }}>/ {lim} analyses disponibles</span>
          </div>
        </div>
        <a className="btn sm" href={href('pricing')}>
          Passer à Pro
        </a>
      </div>
      {meter}
      <div className="xs faint" style={{ marginTop: 8 }}>
        {msg} · réinitialisation à minuit, heure de Paris ({parisDateTime(usage.resetAt)})
      </div>
    </div>
  );
}

export function UpgradePrompt({ title, reason, cta = 'Découvrir SportIQ Pro — 19 €/mois' }: { title?: string; reason?: string; cta?: string }) {
  return (
    <div className="card pad fade-in" style={{ borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)' }}>
      <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', gap: 14 }}>
        <span className="brand-mark" style={{ flex: 'none' }}>
          <ISpark size={16} color="#fff" />
        </span>
        <div style={{ flex: 1 }}>
          {reason && <p className="muted" style={{ marginBottom: 6 }}>{reason}</p>}
          <h3 style={{ marginBottom: 10 }}>{title ?? 'Passez à SportIQ Pro'}</h3>
          <ul className="features" style={{ marginBottom: 16 }}>
            {['Plus d’analyses (usage raisonnable : 150 par jour)', 'Plus de profondeur : toutes les probabilités', 'Toutes les statistiques avancées, H2H et matchups', 'SportIQ AI étendu'].map((f) => (
              <li key={f}>
                <IArrowRight size={14} /> {f}
              </li>
            ))}
          </ul>
          <a className="btn primary" href={href('pricing')}>
            {cta}
          </a>
        </div>
      </div>
    </div>
  );
}

export function Locked({ title, children, plan = 'Pro' }: { title: string; children?: ReactNode; plan?: string }) {
  return (
    <div className="card pad" style={{ textAlign: 'center' }}>
      <div style={{ display: 'inline-grid', placeItems: 'center', width: 44, height: 44, borderRadius: 12, background: 'var(--accent-soft)', color: 'var(--accent)', marginBottom: 10 }}>
        <ILock size={20} />
      </div>
      <h3 style={{ marginBottom: 6 }}>{title}</h3>
      <p className="muted" style={{ maxWidth: 460, margin: '0 auto 14px' }}>
        {children ?? `Cette section est incluse dans SportIQ ${plan} et Lifetime.`}
      </p>
      <a className="btn primary" href={href('pricing')}>
        Voir les offres
      </a>
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card empty">
      <h3>{title}</h3>
      {children && <p className="muted">{children}</p>}
      {action}
    </div>
  );
}

export function SyntheticNotice() {
  return (
    <div className="banner warn">
      <div>
        <strong>Données synthétiques de test</strong>
        Ces matchs ont été générés pour tester l’application : leurs probabilités ne décrivent aucun événement réel et ne sont jamais enregistrées dans l’historique de calibration.
      </div>
    </div>
  );
}
