import { useEffect, useState } from 'react';
import { api, ApiError, type Invoice, type Me } from '../lib/api';
import { useAuth } from '../lib/auth';
import { href } from '../lib/router';
import { PLAN_LABEL, dateShort, money, relativeTime } from '../lib/format';
import { ErrorBanner, Skeleton } from '../components/ui';
import { IExternal } from '../components/Icons';

const PRICE: Record<string, number> = { starter: 1000, pro: 1900, lifetime: 9900 };
const STATUS: Record<string, [string, 'good' | 'warn' | 'bad' | '']> = {
  active: ['Actif', 'good'],
  trialing: ['Essai', 'good'],
  past_due: ['Paiement en retard', 'warn'],
  canceled: ['Résilié', ''],
  unpaid: ['Impayé', 'bad'],
  incomplete: ['Incomplet', 'warn'],
  incomplete_expired: ['Expiré', ''],
};

export function BillingPage() {
  const { setMe } = useAuth();
  const [data, setData] = useState<(Me & { invoices: { items: Invoice[]; warning: string | null } }) | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const load = () => api.billing().then((d) => (setData(d), setMe(d)), setErr);
  useEffect(() => {
    const q = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
    const sid = q.get('session_id');
    if (q.get('checkout') === 'success' && sid) {
      setConfirm('Vérification du paiement auprès de Stripe…');
      let tries = 0;
      const poll = async () => {
        try {
          const r = await api.confirmCheckout(sid);
          if (r.plan !== 'none') {
            setConfirm(`Paiement confirmé : votre offre ${PLAN_LABEL[r.plan]} est active.`);
            load();
            return;
          }
          if (r.status === 'open' || r.paymentStatus === 'unpaid') {
            if (++tries < 8) return void setTimeout(poll, 2500);
            setConfirm('Le paiement est en cours de traitement par Stripe. Votre accès sera activé dès sa confirmation.');
          }
        } catch (e) {
          setConfirm(e instanceof ApiError ? e.message : 'Impossible de vérifier le paiement pour le moment.');
        }
      };
      poll();
    }
    load();
  }, []);
  const act = async (key: string, fn: () => Promise<Me | { url: string }>, ask?: string) => {
    if (ask && !window.confirm(ask)) return;
    setBusy(key);
    setErr(null);
    try {
      const r = await fn();
      if ('url' in r) window.location.assign(r.url);
      else {
        setMe(r);
        load();
      }
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : e);
    } finally {
      setBusy(null);
    }
  };
  if (!data) return err ? <ErrorBanner error={err} /> : <Skeleton h={180} n={2} />;
  const sub = data.subscription;
  const activeSub = sub && ['active', 'trialing', 'past_due'].includes(sub.status) ? sub : null;
  const [statusLabel, statusCls] = data.plan === 'lifetime' ? ['À vie', 'good' as const] : data.planSource === 'grant' ? ['Attribué', 'good' as const] : sub ? STATUS[sub.status] ?? [sub.status, ''] : ['Aucun abonnement', ''];
  return (
    <div className="stack" style={{ gap: 16 }}>
      {confirm && (
        <div className="banner info">
          <div>{confirm}</div>
        </div>
      )}
      <ErrorBanner error={err} />
      {!data.billing.configured && (
        <div className="banner warn">
          <div>
            <strong>Paiement en ligne non configuré</strong>
            Stripe n’est pas encore connecté sur ce serveur : souscription, changement d’offre et factures en ligne seront disponibles après configuration.
          </div>
        </div>
      )}
      <section className="card pad">
        <div className="spread" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div>
            <div className="upper">Offre actuelle</div>
            <h2 style={{ fontSize: 24, marginTop: 6 }}>{data.plan === 'none' ? 'Aucune offre active' : `SportIQ ${PLAN_LABEL[data.plan]}`}</h2>
            <div className="row" style={{ marginTop: 8 }}>
              <span className={`badge ${statusCls}`}>{statusLabel}</span>
              {data.plan !== 'none' && <span className="muted small">{data.plan === 'lifetime' ? `${money(data.lifetime?.amount ?? PRICE.lifetime)} · paiement unique` : `${money(PRICE[data.plan] ?? 0)} / mois`}</span>}
            </div>
          </div>
          <div className="row">
            <a className="btn" href={href('pricing')}>
              {data.plan === 'none' ? 'Choisir une offre' : 'Changer d’offre'}
            </a>
            {data.billing.configured && (
              <button className="btn" onClick={() => act('portal', api.portal)} disabled={busy !== null}>
                {busy === 'portal' ? <span className="spinner" /> : <IExternal size={15} />} Gérer le paiement
              </button>
            )}
          </div>
        </div>
        <div className="divider" />
        <div className="kv small">
          {activeSub && (
            <>
              <div>{activeSub.cancelAtPeriodEnd ? 'Accès jusqu’au' : 'Prochain renouvellement'}</div>
              <div>{dateShort(activeSub.currentPeriodEnd)}</div>
            </>
          )}
          {data.lifetime && (
            <>
              <div>Acheté le</div>
              <div>{dateShort(data.lifetime.purchasedAt)}</div>
            </>
          )}
          {data.grant && (
            <>
              <div>Attribution</div>
              <div>
                {data.grant.reason}
                {data.grant.expiresAt ? ` · jusqu’au ${dateShort(data.grant.expiresAt)}` : ''}
              </div>
            </>
          )}
          <div>Analyses utilisées aujourd’hui</div>
          <div>
            {data.usage.analyses.used}
            {data.usage.analyses.limit !== null ? ` / ${data.usage.analyses.limit}` : ` (usage raisonnable : ${data.usage.analyses.fairUse} / jour)`}
          </div>
          <div>Messages SportIQ AI utilisés</div>
          <div>
            {data.usage.ai.usedToday} / {data.usage.ai.limitPerDay} aujourd’hui · {data.usage.ai.usedMonth} / {data.usage.ai.limitPerMonth} ce mois
          </div>
        </div>
        {activeSub && (
          <div className="row" style={{ marginTop: 16 }}>
            {activeSub.cancelAtPeriodEnd ? (
              <button className="btn primary sm" onClick={() => act('resume', api.resume)} disabled={busy !== null}>
                Reprendre l’abonnement
              </button>
            ) : (
              <button className="btn ghost sm danger" onClick={() => act('cancel', api.cancel, 'Annuler votre abonnement ? Vous conserverez l’accès jusqu’à la fin de la période déjà payée.')} disabled={busy !== null}>
                Annuler l’abonnement
              </button>
            )}
            {activeSub.status === 'past_due' && <span className="small" style={{ color: 'var(--warning-ink)' }}>Mettez à jour votre moyen de paiement via « Gérer le paiement ».</span>}
          </div>
        )}
      </section>
      <section className="card table-wrap">
        <div className="spread" style={{ padding: '16px 16px 4px' }}>
          <h3>Historique de paiement</h3>
        </div>
        {data.invoices.warning && <div className="small muted" style={{ padding: '0 16px' }}>{data.invoices.warning}</div>}
        {!data.invoices.items.length ? (
          <div className="empty small">Aucun paiement pour l’instant.</div>
        ) : (
          <table className="data small">
            <thead>
              <tr>
                <th>Date</th>
                <th>Description</th>
                <th className="r">Montant</th>
                <th>Statut</th>
                <th className="r">Facture</th>
              </tr>
            </thead>
            <tbody>
              {data.invoices.items.map((i) => (
                <tr key={i.id}>
                  <td>{dateShort(i.createdAt)}</td>
                  <td>{i.description}</td>
                  <td className="r">{money(i.amount, i.currency)}</td>
                  <td>
                    <span className={`badge ${i.status === 'paid' ? 'good' : i.status === 'failed' ? 'bad' : ''}`}>{i.status === 'paid' ? 'Payé' : i.status === 'failed' ? 'Échec' : i.status}</span>
                  </td>
                  <td className="r">
                    {i.invoicePdf ? (
                      <a href={i.invoicePdf} target="_blank" rel="noreferrer">
                        PDF
                      </a>
                    ) : i.invoiceUrl ? (
                      <a href={i.invoiceUrl} target="_blank" rel="noreferrer">
                        Voir
                      </a>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <p className="xs faint">Paiements sécurisés par Stripe. Dernière vérification {relativeTime(new Date().toISOString())}.</p>
    </div>
  );
}
