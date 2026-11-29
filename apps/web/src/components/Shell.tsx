import type { ReactElement } from 'react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, type Notification } from '../lib/api';
import { useAuth } from '../lib/auth';
import { href, navigate } from '../lib/router';
import { PLAN_LABEL, relativeTime } from '../lib/format';
import {
  IBell,
  ICalendar,
  ICard,
  IChart,
  IClock,
  IHelp,
  IHome,
  ILogout,
  IMenu,
  ISearch,
  ISettings,
  ISpark,
  IStar,
  IUser,
  IX,
  SPORT_ICONS,
} from './Icons';

const NAV: Array<{ key: string; label: string; icon: (p: { size?: number }) => ReactElement }> = [
  { key: 'dashboard', label: 'Dashboard', icon: IHome },
  { key: 'matches', label: 'Matchs', icon: ICalendar },
];
const SPORTS_NAV = [
  { key: 'football', label: 'Football' },
  { key: 'tennis', label: 'Tennis' },
  { key: 'basketball', label: 'Basketball' },
  { key: 'hockey', label: 'Hockey' },
];
const TOOLS_NAV = [
  { key: 'probability-center', label: 'Probability Center', icon: IChart },
  { key: 'ai', label: 'SportIQ AI', icon: ISpark },
  { key: 'favorites', label: 'Favoris', icon: IStar },
  { key: 'history', label: 'Historique', icon: IClock },
];

export function Brand() {
  return (
    <a className="brand" href={href('dashboard')}>
      <span className="brand-mark" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 32 32">
          <path d="M6 23l6-8 5 5 9-12" stroke="white" strokeWidth="3.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      SportIQ
    </a>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function Avatar({ name, size }: { name: string; size?: 'xl' }) {
  return (
    <span className={`avatar ${size ?? ''}`} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

function useClickOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const on = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', on);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', on);
      document.removeEventListener('keydown', key);
    };
  }, [open, close]);
  return ref;
}

function Notifications() {
  const { me, refresh } = useAuth();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notification[] | null>(null);
  const ref = useClickOutside(open, () => setOpen(false));
  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) {
      const r = await api.notifications().catch(() => ({ items: [], unread: 0 }));
      setItems(r.items);
      if (r.unread) {
        await api.readNotifications().catch(() => undefined);
        refresh();
      }
    }
  };
  return (
    <div className="menu-wrap" ref={ref}>
      <button className="icon-btn" onClick={toggle} aria-label="Notifications" aria-expanded={open}>
        <IBell />
        {!!me?.notificationsUnread && <span className="dot-badge" />}
      </button>
      {open && (
        <div className="menu fade-in" style={{ width: 340, maxHeight: 420, overflowY: 'auto' }}>
          <div className="menu-head spread">
            <strong>Notifications</strong>
            <a className="small" href={href('settings', 'alerts')} onClick={() => setOpen(false)}>
              Gérer les alertes
            </a>
          </div>
          {items === null && <div className="empty small">Chargement…</div>}
          {items?.length === 0 && <div className="empty small">Aucune notification. Créez des alertes pour être prévenu.</div>}
          {items?.map((n) => (
            <a key={n.id} className={`notif ${n.read ? '' : 'unread'}`} href={n.link ?? '#/'} onClick={() => setOpen(false)}>
              <div style={{ fontWeight: 600, fontSize: 13.5 }}>{n.title}</div>
              <div className="small muted">{n.body}</div>
              <div className="xs faint">{relativeTime(n.createdAt)}</div>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { me, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useClickOutside(open, () => setOpen(false));
  if (!me) return null;
  const items: Array<[string, string, (p: { size?: number }) => ReactElement]> = [
    ['profile', 'Profil', IUser],
    ['settings/billing', 'Mon abonnement', ICard],
    ['settings', 'Paramètres', ISettings],
    ['support', 'Support', IHelp],
  ];
  return (
    <div className="menu-wrap" ref={ref}>
      <button className="btn ghost" style={{ padding: '4px 6px' }} onClick={() => setOpen(!open)} aria-label="Menu utilisateur" aria-expanded={open}>
        <Avatar name={me.user.name} />
      </button>
      {open && (
        <div className="menu fade-in">
          <div className="menu-head">
            <div style={{ fontWeight: 600 }}>{me.user.name}</div>
            <div className="small muted">{me.user.email}</div>
            <span className={`badge ${me.plan === 'none' ? '' : 'accent'}`} style={{ marginTop: 6 }}>
              {PLAN_LABEL[me.plan]}
            </span>
          </div>
          {items.map(([k, l, Icon]) => (
            <a key={k} href={`#/${k}`} onClick={() => setOpen(false)}>
              <Icon size={16} /> {l}
            </a>
          ))}
          {me.plan !== 'pro' && me.plan !== 'lifetime' && (
            <a href={href('pricing')} onClick={() => setOpen(false)} style={{ color: 'var(--accent)' }}>
              <ISpark size={16} /> Voir les offres
            </a>
          )}
          <div className="divider" style={{ margin: '6px 0' }} />
          <button className="mi" onClick={logout}>
            <ILogout size={16} /> Déconnexion
          </button>
        </div>
      )}
    </div>
  );
}

export function Shell({ active, children }: { active: string; children: ReactNode }) {
  const { me } = useAuth();
  const [drawer, setDrawer] = useState(false);
  const [q, setQ] = useState('');
  useEffect(() => setDrawer(false), [active]);
  const navLink = (key: string, label: string, Icon: (p: { size?: number }) => ReactElement) => (
    <a key={key} className={`nav-item ${active === key ? 'active' : ''}`} href={href(key)}>
      <Icon size={18} /> {label}
    </a>
  );
  return (
    <div className="app">
      {drawer && <div className="scrim" onClick={() => setDrawer(false)} />}
      <aside className={`sidebar ${drawer ? 'open' : ''}`} aria-label="Navigation principale">
        <div className="spread">
          <Brand />
          <button className="icon-btn mobile-only" onClick={() => setDrawer(false)} aria-label="Fermer le menu">
            <IX />
          </button>
        </div>
        <nav>
          {NAV.map((n) => navLink(n.key, n.label, n.icon))}
          <div className="nav-section">
            <span className="upper">Sports</span>
            {SPORTS_NAV.map((s) => navLink(s.key, s.label, SPORT_ICONS[s.key]))}
          </div>
          <div className="nav-section">
            <span className="upper">Intelligence</span>
            {TOOLS_NAV.map((n) => navLink(n.key, n.label, n.icon))}
          </div>
        </nav>
        <div className="sidebar-foot">
          {me && me.plan === 'none' && (
            <a className="btn primary block sm" href={href('pricing')} style={{ marginBottom: 10 }}>
              Choisir une offre
            </a>
          )}
          {me && me.plan === 'starter' && (
            <a className="btn block sm" href={href('pricing')} style={{ marginBottom: 10 }}>
              Passer à Pro
            </a>
          )}
          {navLink('settings', 'Paramètres', ISettings)}
          {navLink('support', 'Support', IHelp)}
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <button className="icon-btn mobile-only" onClick={() => setDrawer(true)} aria-label="Ouvrir le menu">
            <IMenu />
          </button>
          <form
            className="search"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              navigate(`matches?q=${encodeURIComponent(q)}`);
            }}
          >
            <ISearch size={16} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une équipe, un joueur, une compétition…" aria-label="Rechercher" />
          </form>
          <div className="topbar-actions">
            <a className="btn primary sm" href={href('ai')} style={{ display: active === 'ai' ? 'none' : undefined }}>
              <ISpark size={16} /> SportIQ AI
            </a>
            <Notifications />
            <UserMenu />
          </div>
        </header>
        <main className="content fade-in" key={active}>
          {children}
        </main>
      </div>
      <nav className="tabbar" aria-label="Navigation mobile">
        {[
          ['dashboard', 'Accueil', IHome],
          ['matches', 'Matchs', ICalendar],
          ['ai', 'IA', ISpark],
          ['probability-center', 'Probabilités', IChart],
        ].map(([k, l, Icon]) => {
          const I = Icon as (p: { size?: number }) => ReactElement;
          return (
            <a key={k as string} href={href(k as string)} className={active === k ? 'active' : ''}>
              <I size={21} />
              {l as string}
            </a>
          );
        })}
        <button onClick={() => setDrawer(true)} aria-label="Plus de sections">
          <IMenu size={21} />
          Menu
        </button>
      </nav>
    </div>
  );
}
