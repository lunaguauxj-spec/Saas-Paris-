import { useEffect, useState } from 'react';
import { api, ApiError, type PlansResponse, type PublicPlan } from '../lib/api';
import { useAuth } from '../lib/auth';
import { href, navigate } from '../lib/router';
import { money } from '../lib/format';
import { ICheck, IInfo, IShield } from '../components/Icons';
import { ErrorBanner, Skeleton } from '../components/ui';
import { ConsentCheck, LegalLinks } from '../components/Legal';
import { useLegal } from '../lib/legal';

/**
 * Offres et tarifs. Les boutons déclenchent un vrai Checkout Stripe (ou un changement de plan) ;
 * si Stripe n'est pas configuré sur le serveur, ils l'indiquent clairement au lieu de simuler.
 */
export function PricingCards({ data, compact }: { data: PlansResponse; compact?: boolean }) {
  const { me, setMe } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [waiver, setWaiver] = useState(false);
  const legal = useLegal();
  const sub = me?.subscription && ['active', 'trialing', 'past_due'].includes(me.subscription.status) ? me.subscription : null;

  const action = (p: PublicPlan): { label: string; disabled: boolean; hint?: string; run?: () => Promise<void> } => {
    if (!me) return { label: p.cta ?? 'Choisir', disabled: false, run: async () => navigate(`signup?plan=${p.id}`) };
    if (me.plan === p.id) return { label: 'Votre offre actuelle', disabled: true };
    if (me.plan === 'lifetime' && p.id !== 'pro') return { label: 'Inclus dans Lifetime', disabled: true };
    if (!data.billing.checkoutAvailable[p.id]) return { label: p.cta ?? 'Choisir', disabled: true, hint: 'Paiement indisponible : Stripe n’est pas encore configuré sur ce serveur.' };
    if (sub && p.id !== 'lifetime')
      return {
        label: p.id === 'pro' ? 'Upgrade to Pro' : 'Passer à Starter',
        disabled: false,
        hint: 'Changement immédiat, ajusté au prorata par Stripe.',
        run: async () => {
          if (!window.confirm(`Confirmer le passage à ${p.name} (${money(p.priceCents)}/mois, prorata appliqué) ?`)) return;
          const m = await api.changePlan(p.id as 'starter' | 'pro');
          setMe(m);
          setNotice(`Votre offre est maintenant ${p.name}.`);
        },
      };
    return {
      label: p.cta ?? 'Choisir',
      disabled: false,
      run: async () => {
        if (!waiver) {
          document.getElementById('pricing-waiver')?.focus();
          throw new Error('Cochez la case de demande d’accès immédiat, au-dessus des offres, pour passer au paiement.');
        }
        const { url } = await api.checkout(p.id, true);
        window.location.assign(url);
      },
    };
  };

  const click = async (p: PublicPlan) => {
    const a = action(p);
    if (!a.run || a.disabled) return;
    setBusy(p.id);
    setError(null);
    try {
      await a.run();
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : 'Impossible de lancer le paiement.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      {error && <ErrorBanner error={error} />}
      {notice && (
        <div className="banner info">
          <div>{notice}</div>
        </div>
      )}
      {me && legal && Object.values(data.billing.checkoutAvailable).some(Boolean) && me.plan !== 'lifetime' && (
        <div className="card pad" style={{ marginBottom: 16 }}>
          <ConsentCheck id="pricing-waiver" checked={waiver} onChange={setWaiver} text={legal.consentTexts.withdrawal_waiver}>
            <LegalLinks docs={['cgv']} />
          </ConsentCheck>
        </div>
      )}
      <div className="pricing-grid">
        {data.plans.map((p) => {
          const a = action(p);
          const featured = p.id === 'pro';
          return (
            <section key={p.id} className={`card plan-card ${featured ? 'featured' : ''}`} aria-label={p.name}>
              {p.badge && <span className={`plan-badge ${featured ? '' : 'alt'}`}>{p.badge}</span>}
              <div>
                <h3 style={{ fontSize: 18 }}>{p.name}</h3>
                <p className="muted small" style={{ margin: '6px 0 0', minHeight: 40 }}>
                  {p.tagline}
                </p>
              </div>
              <div>
                <div className="price">
                  <strong className="num">{money(p.priceCents, p.currency)}</strong>
                  <span>{p.billing === 'monthly' ? '/ mois' : 'paiement unique'}</span>
                </div>
                {p.id === 'lifetime' && <div className="upper" style={{ color: 'var(--accent)', marginTop: 8 }}>Pay once — access for life</div>}
                {p.id !== 'lifetime' && <div className="xs faint" style={{ marginTop: 8 }}>Sans engagement · résiliable à tout moment</div>}
              </div>
              <button className={`btn lg block ${featured ? 'primary' : ''}`} disabled={a.disabled || busy !== null} onClick={() => click(p)}>
                {busy === p.id ? <span className="spinner" /> : a.label}
              </button>
              {a.hint && <div className="xs faint" style={{ marginTop: -8 }}>{a.hint}</div>}
              <ul className="features">
                {p.highlights.map((h) => (
                  <li key={h}>
                    <ICheck size={15} /> <span>{h}</span>
                  </li>
                ))}
              </ul>
              {p.limitsNote && (
                <div className="xs faint row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', gap: 8, marginTop: 'auto' }}>
                  <IInfo size={14} style={{ flex: 'none', marginTop: 2 }} /> <span>{p.limitsNote}</span>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}

export function ComparisonTable({ data }: { data: PlansResponse }) {
  return (
    <div className="card table-wrap">
      <table className="data compare">
        <thead>
          <tr>
            <th>Fonctionnalité</th>
            <th>Starter</th>
            <th className="hl">Pro</th>
            <th>Lifetime</th>
          </tr>
        </thead>
        <tbody>
          {data.comparison.map((r) => (
            <tr key={r.feature}>
              <td>{r.feature}</td>
              <td>{r.starter}</td>
              <td className="hl">{r.pro}</td>
              <td>{r.lifetime}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="xs faint" style={{ padding: '10px 12px' }}>
        {data.comparisonNote} Quotas quotidiens réinitialisés à minuit ({data.quotaTimezone}).
      </div>
    </div>
  );
}

export function PricingPage() {
  const [data, setData] = useState<PlansResponse | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const cancelled = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('checkout') === 'cancelled';
  useEffect(() => {
    api.plans().then(setData, setErr);
  }, []);
  return (
    <div>
      <div style={{ textAlign: 'center', maxWidth: 680, margin: '8px auto 36px' }}>
        <div className="upper" style={{ color: 'var(--accent)' }}>Offres SportIQ</div>
        <h1 style={{ fontSize: 'clamp(28px, 4vw, 40px)', marginTop: 8 }}>Une intelligence sportive à votre mesure</h1>
        <p className="muted" style={{ marginTop: 12 }}>
          Des probabilités calculées par des modèles statistiques, expliquées et calibrées. Changez d’offre ou résiliez quand vous le souhaitez.
        </p>
      </div>
      {cancelled && (
        <div className="banner info">
          <div>Paiement annulé : aucun montant n’a été débité.</div>
        </div>
      )}
      <ErrorBanner error={err} />
      {!data && !err && <Skeleton h={480} n={3} />}
      {data && (
        <>
          {!data.billing.configured && (
            <div className="banner warn">
              <div>
                <strong>Paiement en ligne non configuré sur ce serveur</strong>
                Les boutons de souscription seront actifs dès que Stripe sera connecté. Aucun paiement n’est simulé.
              </div>
            </div>
          )}
          <PricingCards data={data} />
          <div className="section-title" style={{ marginTop: 48 }}>
            <h2>Comparer les offres</h2>
          </div>
          <ComparisonTable data={data} />
          <div className="grid g3" style={{ marginTop: 28 }}>
            {[
              ['Paiement sécurisé', 'Les paiements sont traités par Stripe. SportIQ ne stocke aucune donnée de carte.'],
              ['Transparence', 'Chaque limite d’usage est affichée. Aucun compteur artificiel, aucune fausse promotion.'],
              ['Pas de promesse de gain', 'SportIQ fournit des probabilités et leur incertitude, jamais une garantie de résultat.'],
            ].map(([t, d]) => (
              <div key={t} className="card pad">
                <IShield size={20} style={{ color: 'var(--accent)' }} />
                <h3 style={{ margin: '10px 0 6px' }}>{t}</h3>
                <p className="muted small" style={{ margin: 0 }}>{d}</p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function pricingHref() {
  return href('pricing');
}
