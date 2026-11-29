import { useEffect, useState } from 'react';
import { api, type HistoryItem } from '../lib/api';
import { useAuth } from '../lib/auth';
import { href } from '../lib/router';
import { SPORT_LABEL, dateTime, pct, relativeTime } from '../lib/format';
import { Empty, ErrorBanner, PageHead, ScoreRing, Skeleton, UpgradePrompt } from '../components/ui';
import { SPORT_ICONS } from '../components/Icons';

export function HistoryPage() {
  const { me } = useAuth();
  const [data, setData] = useState<{ items: HistoryItem[]; windowDays: number | null; hiddenOlder: number } | null>(null);
  const [err, setErr] = useState<unknown>(null);
  useEffect(() => {
    api.history().then(setData, setErr);
  }, []);
  if (!me) return null;
  if (me.plan === 'none') return (<><PageHead title="Historique" /><UpgradePrompt title="L’historique des analyses est inclus dans les offres SportIQ" cta="Voir les offres" /></>);
  return (
    <>
      <PageHead title="Historique" subtitle={data?.windowDays ? `Vos analyses des ${data.windowDays} derniers jours.` : 'Toutes vos analyses.'} />
      <ErrorBanner error={err} />
      {data && data.hiddenOlder > 0 && (
        <div className="banner info">
          <div style={{ flex: 1 }}>
            {data.hiddenOlder} analyse(s) plus ancienne(s) disponible(s) avec l’historique complet (Pro et Lifetime).
          </div>
          <a className="btn sm" href={href('pricing')}>
            Voir les offres
          </a>
        </div>
      )}
      {!data && !err && <Skeleton h={70} n={4} />}
      {data && !data.items.length && <Empty title="Aucune analyse pour l’instant" action={<a className="btn" href={href('matches')}>Parcourir les matchs</a>} />}
      {data && data.items.length > 0 && (
        <div className="card">
          {data.items.map((h) => {
            const Icon = SPORT_ICONS[h.summary.sport];
            const best = [...h.summary.main].sort((a, b) => (b.probability ?? 0) - (a.probability ?? 0))[0];
            return (
              <a key={h.eventId + h.viewedAt} className="list-row" href={href('match', h.eventId)} style={{ gridTemplateColumns: '44px 1fr auto' }}>
                <ScoreRing score={h.summary.intelligenceScore} size="sm" />
                <span>
                  <strong>
                    {h.summary.home} – {h.summary.away}
                  </strong>
                  <span className="small faint row" style={{ gap: 6 }}>
                    <Icon size={13} /> {SPORT_LABEL[h.summary.sport]} · {h.summary.competition} · match {dateTime(h.summary.startTime)}
                  </span>
                </span>
                <span style={{ textAlign: 'right' }}>
                  {best && (
                    <span className="small" style={{ display: 'block' }}>
                      {best.label} <strong className="num">{pct(best.probability)}</strong>
                    </span>
                  )}
                  <span className="xs faint">consulté {relativeTime(h.viewedAt)}</span>
                </span>
              </a>
            );
          })}
        </div>
      )}
    </>
  );
}
