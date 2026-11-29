import { useEffect, useState } from 'react';
import { api, ApiError, type Favorite } from '../lib/api';
import { useAuth } from '../lib/auth';
import { href } from '../lib/router';
import { SPORT_LABEL, dateLong, relativeTime } from '../lib/format';
import { Empty, ErrorBanner, PageHead, Skeleton, UpgradePrompt } from '../components/ui';
import { IArrowRight, ITrash } from '../components/Icons';

export function FavoritesPage() {
  const { me } = useAuth();
  const [favs, setFavs] = useState<Favorite[] | null>(null);
  const [err, setErr] = useState<unknown>(null);
  useEffect(() => {
    api.favorites().then(setFavs, setErr);
  }, []);
  if (!me) return null;
  if (me.entitlements.favoritesMax <= 0) return (<><PageHead title="Favoris" /><UpgradePrompt title="Les favoris sont inclus dans les offres SportIQ" cta="Voir les offres" /></>);
  const remove = async (id: number) => {
    try {
      setFavs(await api.removeFavorite(id));
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : e);
    }
  };
  const groups: Array<[Favorite['kind'], string]> = [
    ['event', 'Matchs'],
    ['team', 'Équipes et joueurs de tennis'],
    ['player', 'Joueurs'],
    ['sport', 'Sports'],
  ];
  return (
    <>
      <PageHead
        title="Favoris"
        subtitle={`${favs?.length ?? 0} / ${me.entitlements.favoritesMax >= 1000 ? 'illimités' : me.entitlements.favoritesMax} favoris · ajoutez-en avec l’étoile sur les matchs.`}
      />
      <ErrorBanner error={err} />
      {!favs && <Skeleton h={80} n={3} />}
      {favs && !favs.length && (
        <Empty title="Aucun favori" action={<a className="btn" href={href('matches')}>Parcourir les matchs</a>}>
          Ajoutez des matchs en favoris pour les retrouver sur le dashboard.
        </Empty>
      )}
      {favs &&
        groups.map(([k, label]) => {
          const list = favs.filter((f) => f.kind === k);
          if (!list.length) return null;
          return (
            <section key={k} style={{ marginBottom: 22 }}>
              <h3 className="upper" style={{ marginBottom: 10 }}>{label}</h3>
              <div className="card">
                {list.map((f) => (
                  <div key={f.id} className="list-row" style={{ gridTemplateColumns: '1fr auto auto' }}>
                    <a href={f.kind === 'event' ? href('match', f.ref) : href('matches') + `?q=${encodeURIComponent(f.label)}`} style={{ color: 'var(--text)' }}>
                      <strong>{f.label}</strong>
                      <span className="small faint" style={{ display: 'block' }}>
                        {f.sport ? SPORT_LABEL[f.sport] : ''} · ajouté {relativeTime(f.createdAt)}
                      </span>
                    </a>
                    {f.kind === 'event' && (
                      <a className="btn ghost sm" href={href('match', f.ref)} aria-label={`Ouvrir ${f.label}`}>
                        <IArrowRight size={15} />
                      </a>
                    )}
                    <button className="btn ghost sm danger" onClick={() => remove(f.id)} aria-label={`Retirer ${f.label}`}>
                      <ITrash size={15} />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      <p className="xs faint">Dernière mise à jour : {dateLong(new Date().toISOString())}</p>
    </>
  );
}
