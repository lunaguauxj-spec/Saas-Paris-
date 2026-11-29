import { useEffect, useState } from 'react';
import { api, type PlansResponse } from '../lib/api';
import { href } from '../lib/router';
import { Brand } from '../components/Shell';
import { IChart, IShield, ISpark, SPORT_ICONS } from '../components/Icons';
import { ComparisonTable, PricingCards } from './Pricing';

export function Landing() {
  const [plans, setPlans] = useState<PlansResponse | null>(null);
  useEffect(() => {
    api.plans().then(setPlans, () => undefined);
  }, []);
  return (
    <div className="landing fade-in">
      <nav className="landing-nav">
        <Brand />
        <div className="row">
          <a className="btn ghost" href="#pricing" onClick={(e) => (e.preventDefault(), document.getElementById('pricing')?.scrollIntoView({ behavior: 'smooth' }))}>
            Tarifs
          </a>
          <a className="btn ghost" href={href('login')}>
            Connexion
          </a>
          <a className="btn primary" href={href('signup')}>
            Commencer
          </a>
        </div>
      </nav>
      <header className="hero">
        <span className="badge accent" style={{ marginBottom: 18 }}>
          <ISpark size={13} /> SportIQ Probability Engine
        </span>
        <h1>
          L’intelligence sportive,
          <br />
          <span className="gradient-text">en probabilités.</span>
        </h1>
        <p>Football, tennis, basketball et hockey : des probabilités calculées par des modèles statistiques, expliquées facteur par facteur et vérifiées dans le temps.</p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <a className="btn primary lg" href={href('signup')}>
            Créer mon compte
          </a>
          <a className="btn lg" href="#pricing" onClick={(e) => (e.preventDefault(), document.getElementById('pricing')?.scrollIntoView({ behavior: 'smooth' }))}>
            Voir les offres
          </a>
        </div>
        <div className="row" style={{ justifyContent: 'center', gap: 22, marginTop: 34, color: 'var(--text-3)' }}>
          {Object.entries(SPORT_ICONS).map(([k, I]) => (
            <span key={k} className="row small" style={{ gap: 6 }}>
              <I size={16} /> {k[0].toUpperCase() + k.slice(1)}
            </span>
          ))}
        </div>
      </header>
      <section className="grid g3" style={{ marginTop: 10 }}>
        {[
          [IChart, 'Des modèles, pas des opinions', 'GLM pénalisés, Dixon-Coles, chaînes de Markov exactes : chaque pourcentage provient d’un modèle statistique ajusté sur des données réelles.'],
          [ISpark, 'Chaque probabilité expliquée', '« Pourquoi 64 % ? » : facteurs favorables et défavorables mesurés, intervalle d’incertitude, qualité des données, risques.'],
          [IShield, 'Une calibration vérifiable', 'Les prévisions pré-match sont figées dans un registre immuable puis comparées aux résultats réels, erreurs comprises.'],
        ].map(([I, t, d]) => {
          const Icon = I as typeof IChart;
          return (
            <div key={t as string} className="card pad">
              <Icon size={22} style={{ color: 'var(--accent)' }} />
              <h3 style={{ margin: '12px 0 6px' }}>{t as string}</h3>
              <p className="muted" style={{ margin: 0 }}>{d as string}</p>
            </div>
          );
        })}
      </section>
      <section className="card pad" style={{ marginTop: 18 }}>
        <div className="upper">Comment ça marche</div>
        <div className="grid g4" style={{ marginTop: 14 }}>
          {[
            ['1', 'Données', 'Résultats, statistiques, joueurs, absences : contrôlées, datées, sans fuite temporelle.'],
            ['2', 'Modèles', 'Un modèle statistique par sport, pondéré dans le temps.'],
            ['3', 'Probabilités', 'Tous les scénarios avec leur intervalle d’incertitude.'],
            ['4', 'SportIQ AI', 'Une IA qui explique les résultats du moteur, sans rien inventer.'],
          ].map(([n, t, d]) => (
            <div key={n}>
              <span className="badge accent">{n}</span>
              <h3 style={{ margin: '10px 0 4px' }}>{t}</h3>
              <p className="muted small" style={{ margin: 0 }}>{d}</p>
            </div>
          ))}
        </div>
      </section>
      <section id="pricing" style={{ marginTop: 64 }}>
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div className="upper" style={{ color: 'var(--accent)' }}>Tarifs</div>
          <h2 style={{ fontSize: 32, marginTop: 8 }}>Simple et transparent</h2>
        </div>
        {plans && (
          <>
            <PricingCards data={plans} compact />
            <div style={{ marginTop: 28 }}>
              <ComparisonTable data={plans} />
            </div>
          </>
        )}
      </section>
      <footer className="small faint" style={{ marginTop: 56, textAlign: 'center' }}>
        SportIQ fournit des estimations statistiques, pas des certitudes. Aucune garantie de gain. Si vous pariez, faites-le de manière responsable.
      </footer>
    </div>
  );
}
