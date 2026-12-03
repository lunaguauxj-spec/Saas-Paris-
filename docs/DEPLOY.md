# Mettre SportIQ en ligne

SportIQ se déploie comme **une seule image Docker** (API + interface) avec une base SQLite sur un **disque persistant**. Le dépôt contient tout le nécessaire : `Dockerfile`, `docker-entrypoint.sh` et `render.yaml`.

> Une seule instance à la fois : la base SQLite et le quota Starter reposent sur un seul serveur. N'augmentez pas le nombre d'instances (pour plusieurs serveurs, il faudra passer à PostgreSQL).

## Option recommandée : Render

### 1. Créer le service

1. Créez un compte sur [render.com](https://render.com) et connectez votre compte GitHub ; autorisez l'accès au dépôt `Saas-Paris-`.
2. Dans le tableau de bord : **New → Blueprint**, choisissez le dépôt puis la branche qui contient ces fichiers (la branche de développement, ou `main` après fusion).
3. Render lit `render.yaml` et propose :
   - un service web Docker nommé `sportiq`, région Francfort ;
   - un disque persistant de 1 Go monté sur `/data` (la base y est stockée) ;
   - les variables `SPORTIQ_DB`, `TRUST_PROXY`, `SPORTIQ_DEMO_DATA` et un `SPORTIQ_ADMIN_TOKEN` généré automatiquement.
4. Validez. Le premier déploiement prend quelques minutes. L'adresse publique s'affiche en haut de la page du service (`https://sportiq-….onrender.com`).

Le disque persistant demande une offre payante de Render (offre « Starter » minimum) : consultez [render.com/pricing](https://render.com/pricing) pour le tarif en vigueur.

L'adresse publique est détectée automatiquement (variable `RENDER_EXTERNAL_URL` fournie par Render) : inutile de définir `APP_URL`, sauf avec un domaine personnalisé.

### 2. Se donner une offre (sans paiement)

1. Ouvrez l'adresse du site et créez votre compte (page **Commencer**).
2. Dans Render : service `sportiq` → **Environment** → **Add Environment Variable** :
   - clé `SPORTIQ_GRANT_PLANS`
   - valeur `votre@email.fr:pro` (plusieurs comptes : `a@x.fr:pro,b@x.fr:lifetime`)
3. Enregistrez : Render redémarre le service et l'offre est appliquée au démarrage. Un compte créé plus tard est traité dans les 5 minutes.

Chaque attribution est tracée en base (`plan_grants`, source `env`). Pour la retirer, supprimez la variable puis utilisez la route d'administration ci-dessous avec `"plan": "none"`.

Variante en ligne de commande, avec le jeton visible dans **Environment → SPORTIQ_ADMIN_TOKEN** :

```bash
curl -X POST https://VOTRE-ADRESSE/api/admin/grant-plan \
  -H "content-type: application/json" -H "x-admin-token: VOTRE_JETON" \
  -d '{"email":"votre@email.fr","plan":"pro","days":30,"reason":"démo"}'
```

### 3. Mode démo ou production réelle

`SPORTIQ_DEMO_DATA=synthetic` (activé par `render.yaml`) charge des matchs **synthétiques**, signalés dans toute l'interface et jamais enregistrés dans l'historique de calibration. Ils sont rechargés automatiquement pour qu'il reste toujours des matchs à venir, et un premier backtest alimente la page « Performance du modèle ».

Pour la production réelle :

1. supprimez la variable `SPORTIQ_DEMO_DATA` ;
2. importez des données réelles avec les routes d'administration (jeton requis), par exemple le lot JSON canonique décrit dans [`DATA_FORMAT.md`](DATA_FORMAT.md) :

   ```bash
   curl -X POST https://VOTRE-ADRESSE/api/admin/import/json \
     -H "x-admin-token: VOTRE_JETON" -H "content-type: application/json" --data-binary @lot.json
   ```

   Formats disponibles : `json`, `football-data` (CSV Football-Data.co.uk), `sackmann` (CSV tennis, licence non commerciale).

Les matchs synthétiques déjà chargés ne disparaissent pas d'eux-mêmes. Pour repartir d'une base vide (comptes compris), lancez `rm /data/sportiq.db*` depuis l'onglet **Shell** de Render, puis redémarrez le service depuis le tableau de bord Render.

### 4. Paiement, IA et domaine

Dans **Environment**, ajoutez au besoin :

| Variable | Rôle |
|---|---|
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_STARTER`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_LIFETIME` | Paiement (voir la section Stripe du README). Webhook : `https://VOTRE-ADRESSE/api/billing/webhook` |
| `ANTHROPIC_API_KEY` | SportIQ AI avec Claude (sinon mode automatique à partir du moteur) |
| `ODDS_API_KEY` | Cotes réelles (The Odds API) |
| `SUPPORT_EMAIL` | Adresse affichée sur la page Support |
| `BREVO_API_KEY`, `MAIL_FROM`, `MAIL_FROM_NAME` | E-mails : mot de passe oublié et confirmation de commande (adresse d'expédition validée dans Brevo) |
| `LEGAL_COMPANY_NAME`, `LEGAL_FORM`, `LEGAL_ADDRESS`, `LEGAL_REGISTRATION`, `LEGAL_DIRECTOR`, `LEGAL_EMAIL`, `LEGAL_HOST_NAME`, `LEGAL_HOST_ADDRESS`, `LEGAL_MEDIATOR_NAME` (+ `LEGAL_CAPITAL`, `LEGAL_VAT`, `LEGAL_VAT_NOTE`, `LEGAL_PHONE`, `LEGAL_HOST_CONTACT`, `LEGAL_MEDIATOR_URL`) | Mentions légales, CGV et confidentialité ; obligatoires avant toute vente |
| `APP_URL` | Uniquement avec un domaine personnalisé, ex. `https://sportiq.fr` |

Domaine personnalisé : **Settings → Custom Domains** dans Render, puis `APP_URL` avec ce domaine (et mise à jour de l'URL du webhook Stripe).

### Sauvegardes

La base est le fichier `/data/sportiq.db`. Depuis l'onglet **Shell** de Render, une copie cohérente se fait sans arrêter le service :

```bash
node --disable-warning=ExperimentalWarning -e "new (require('node:sqlite').DatabaseSync)('/data/sportiq.db').exec(\"VACUUM INTO '/data/sauvegarde.db'\")"
```

Téléchargez-la ensuite, ou appuyez-vous sur les instantanés de disque proposés par Render.

## Autres hébergeurs (Docker)

L'image fonctionne partout où Docker tourne avec un volume persistant :

```bash
docker build -t sportiq .
docker run -d --name sportiq --restart unless-stopped \
  -p 8787:8787 -v sportiq-data:/data \
  -e APP_URL=https://votre-domaine.fr \
  -e TRUST_PROXY=1 \
  -e SPORTIQ_ADMIN_TOKEN="$(openssl rand -hex 24)" \
  sportiq
```

- **Railway** et **Fly.io** détectent le `Dockerfile` ; ajoutez un volume monté sur `/data`. L'adresse publique est détectée automatiquement (`RAILWAY_PUBLIC_DOMAIN`, `FLY_APP_NAME`).
- `TRUST_PROXY` : nombre de proxys de l'hébergeur devant l'application (1 dans la plupart des cas, 0 si le serveur est exposé directement). Il sert à identifier l'adresse IP réelle pour limiter les tentatives de connexion.
- L'application s'exécute sous un utilisateur non privilégié ; le script d'entrée donne à cet utilisateur les droits sur le volume.

## Ce qui a été vérifié

L'image a été construite et lancée avec un volume appartenant à root, comme chez un hébergeur :

- démarrage, contrôle de santé `/api/health`, interface servie ;
- chargement des données de démo et backtest initial ;
- inscription, attribution d'offre (route d'administration et `SPORTIQ_GRANT_PLANS`), analyse d'un match ;
- arrêt propre sur `SIGTERM`, redémarrage avec conservation des comptes et des offres ;
- processus exécuté sous l'utilisateur `node`, fichiers de base sur le volume.

Le déploiement sur Render lui-même n'a pas pu être exécuté depuis l'environnement de développement (pas de compte ni d'accès réseau) ; `render.yaml` suit le format Blueprint de Render.
