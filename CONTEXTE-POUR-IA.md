# Contexte projet Collector.shop – À transmettre à une IA

## 1. Contexte métier et évaluation

- **Projet** : Collector.shop – marketplace d'objets de collection entre particuliers (cas d'entreprise fictif).
- **Rôle** : Lead Developer ; évaluation de bloc « Superviser et assurer le développement des applications logicielles ».
- **Livrable** : soutenance 20 min + 15 min d'échange. Il faut démontrer : processus qualité (ISO 25010), pipeline CI/CD avec tests, déploiement (orchestrateur / cloud), sécurité minimale (HTTPS, auth, scan vulnérabilités), au moins une fonctionnalité métier, puis analyse sécurité + plan de remédiation.

---

## 2. État actuel du projet (ce qui est fait)

### Architecture

- **Microservices** : 4 services NestJS indépendants, chacun avec **sa propre base PostgreSQL** (database per service).
- **Communication** :
  - **Synchrone (REST)** : `orders-service` appelle `catalog-service` pour récupérer le prix d'un item avant de créer une commande (commission 5 %).
  - **Asynchrone (RabbitMQ)** : `catalog-service` publie les events `item.created`, `item.price_changed`, `item.status_changed` ; `notifications-service` les consomme et persiste les notifications dans sa BDD.
- **Infra Docker Compose** : Postgres (1 instance, 4 bases), RabbitMQ (management sur 15672), Adminer (8080). Healthchecks sur Postgres et RabbitMQ ; `depends_on: condition: service_healthy`. Pas de bind mounts sur le code (code copié dans l'image au build).
- **Infra Minikube (K8s)** : manifests complets dans `k8s/` — namespace `collector`, Secrets, PVC Postgres + RabbitMQ, Deployments + Services pour les 4 microservices, Ingress NGINX (`collector.local`).
- **Frontend** : React (Vite) sur le port 5173. **Tourne en local** (`npm run dev`), proxy Vite pour `/api/*` vers les backends Docker ou Minikube. Interface complète : page d'accueil, login/register modal, dashboard catalogue + modération admin + notifications.

### Services

| Service               | Port | BDD               | Rôle principal |
|-----------------------|------|-------------------|-----------------|
| catalog-service       | 3001 | catalog_db        | CRUD items, statut, prix ; émet events RMQ |
| orders-service        | 3002 | orders_db         | Création commande (appel catalog pour prix), escrow, « mes commandes » |
| notifications-service | 3003 | notifications_db  | Consomme events RMQ, stocke notifications, GET /api/notifications |
| auth-service          | 3004 | auth_db           | Inscription, connexion JWT, rôles USER/ADMIN, seed-admin (ADMIN_SECRET) |

### Sécurité et config

- **Secrets Docker** : tout est dans `.env` (user/mot de passe Postgres, RabbitMQ, JWT). Fichier ignoré par Git ; `.env.example` documente les variables.
- **Secrets K8s** : `k8s/01-secrets.yaml` (stringData) — à remplacer par Sealed Secrets ou KMS en production.
- **Auth** : auth-service (NestJS, port 3004) : POST /api/auth/register, POST /api/auth/login (JWT), GET /api/auth/me, POST /api/auth/seed-admin. Catalog et orders utilisent JwtAuthGuard + même JWT_SECRET ; modération (PATCH status) réservée aux rôles ADMIN.
- **CORS** : activé côté API.
- **HTTPS Docker Compose** : Caddy reverse proxy (`caddy:2-alpine`) sur ports 443/80 avec `tls internal` (certificat auto-signé CA Caddy). Accès : `https://localhost/api/*`. Configuration dans `Caddyfile` à la racine.
- **HTTPS K8s (Minikube)** : cert-manager v1.15.3 + ClusterIssuer `collector-ca-issuer` (CA locale auto-signée) + Certificate `collector-tls` → Secret `collector-tls` référencé par l'Ingress NGINX. Tout est dans `k8s/09-cert-manager-issuer.yaml`. L'Ingress (`k8s/08-ingress.yaml`) force HTTPS avec HSTS.

### Observabilité

- **Logs JSON structurés** : les 4 microservices NestJS utilisent un `JsonLogger` custom (implémente `LoggerService`) qui écrit chaque log sous forme d'un objet JSON sur une ligne stdout → compatible Loki/Promtail. Format : `{ timestamp, level, service, context, message }`.
- **Métriques Prometheus** : `catalog-service` expose `/metrics` (endpoint Prometheus text format, sans dépendance externe). Métriques : `catalog_items_created_total`, `catalog_price_changes_total`, `catalog_status_changes_total`, `catalog_items_fetched_total`, `process_uptime_seconds`. Le pod K8s a les annotations `prometheus.io/scrape: "true"`, `prometheus.io/port: "3001"`.
- **Stack monitoring K8s** : Loki + Promtail + Grafana + Prometheus déployés via Helm (`monitoring-values.yaml`). Grafana sur NodePort 32000, login `admin`/`Grafana2024!`.

### CI/CD (GitHub Actions)

- Jobs séparés : `catalog-quality`, `orders-quality`, `notifications-quality`, `frontend-quality` (lint + test + build pour chaque service).
- Job `docker-check` : build des images des 4 services + frontend.
- Job `security-scan` : Trivy sur les dossiers des services (fs, severity CRITICAL,HIGH).

### Tests

- **auth-service** : tests unitaires (Jest) sur `AuthService` (register, login, validateUserById, ensureDefaultAdmin, seedAdmin), `AuthController`, `JwtStrategy`, `RolesGuard`, `JsonLogger`, `HttpLoggerInterceptor` — 6 fichiers spec, coverage **97%+**.
- **catalog-service** : tests unitaires (Jest) sur `CatalogService` (create, findAll, findOne, updatePrice, émission RMQ), `CatalogController`, `MetricsService`, `MetricsController`, `JsonLogger`, `HttpLoggerInterceptor` — 6 fichiers spec, coverage **90%+**.
- **orders-service** : tests unitaires sur `OrdersService` (create avec appel fetch vers catalog, commission 5 %, escrowPayment, findByUser), `OrdersController`, `JsonLogger`, `HttpLoggerInterceptor` — 4 fichiers spec, coverage **86%+**.
- **notifications-service** : tests unitaires sur `NotificationsService` (onItemCreated, onPriceChanged, onStatusChanged, findAll), `NotificationsController` (REST + RabbitMQ handlers), `JsonLogger`, `HttpLoggerInterceptor` — 4 fichiers spec, coverage **100%**.
- **Coverage enforcement** : seuil minimum **80%** (statements, branches, functions, lines) configuré via `coverageThreshold` Jest dans chaque service. Vérifié par `npm run test:cov`.
- **Hook pre-push** (husky) : bloque le `git push` si le coverage d'un service est inférieur à 80%.
- **Tests d'acceptation** (`api-tests/run.mjs`) : 11 scénarios couvrant auth, catalogue, **commande avec vérification de la commission 5 %**, escrow, changement de prix → événement RabbitMQ → notification, et endpoint `/metrics` Prometheus. Exécutés dans le CI sur la stack Docker Compose complète.
- **Tests de charge** : k6 (`load-tests/k6-collector.js`) — déclenchement manuel dans le CI via `workflow_dispatch`.

---

## 3. Ce qu'il reste à faire (priorités pour la soutenance)

1. **Plan de remédiation sécurité** *(pour la soutenance)*  
   Rédiger le document d'analyse sécurité (résultats Trivy, OWASP Top 10, config Secrets K8s) et le plan d'actions priorisé (court/moyen/long terme).

2. **Documentation processus qualité** *(pour la soutenance)*  
   4 indicateurs/métriques qualité (ISO 25010), schéma DevSecOps, schéma pipeline CI/CD, cartographie compétences + action de formation.

3. **Fonctionnalités métier optionnelles (backlog sujet)**  
   - Suivi d'annonces par l'acheteur + notification de changement de prix (event `item.price_changed` existe déjà).
   - Point d'extension « détection fraude » : consumer RabbitMQ dans un service existant.

4. **Amélioration HTTPS local (optionnel)**  
   Importer la CA Caddy dans le navigateur (`caddy trust`) pour éviter l'avertissement cert lors de la démo.

---

## 4. Structure du repo (à jour)

```
collector-app/
├── .env                        # Secrets Docker (ne pas commiter) – voir .env.example
├── .env.example
├── .github/workflows/ci.yml   # Pipeline GitHub Actions
├── Caddyfile                   # Reverse proxy HTTPS local (tls internal, port 443)
├── docker-compose.yml          # Stack locale : Postgres, RabbitMQ, Adminer, 4 microservices + Caddy HTTPS
├── monitoring-values.yaml      # Helm : Loki + Promtail + Grafana + Prometheus
├── grafana-dashboard.json      # Dashboard Grafana (import manuel)
├── docker/
│   └── init-databases.sql      # Création des 4 bases
├── k8s/
│   ├── 00-namespace.yaml
│   ├── 01-secrets.yaml
│   ├── 02-postgres.yaml
│   ├── 03-rabbitmq.yaml
│   ├── 04-auth-service.yaml
│   ├── 05-catalog-service.yaml # annotations prometheus.io/scrape
│   ├── 06-orders-service.yaml
│   ├── 07-notifications-service.yaml
│   ├── 08-ingress.yaml         # Ingress HTTPS TLS + HSTS + cert-manager annotations
│   ├── 09-cert-manager-issuer.yaml  # ClusterIssuer + CA + Certificate TLS collector.local
│   └── README.md
├── api-tests/
│   └── run.mjs                 # 11 tests d'acceptation (auth, catalog, orders, commission 5%, metrics)
├── load-tests/
│   └── k6-collector.js         # Tests de charge (smoke/load/stress/spike)
├── auth-service/               # NestJS port 3004 – JsonLogger JSON
├── catalog-service/            # NestJS port 3001 – JsonLogger + /metrics Prometheus
│   └── src/
│       ├── json-logger.ts      # Logger JSON structuré (Loki-compatible)
│       ├── metrics.service.ts  # Compteurs Prometheus in-process
│       └── metrics.controller.ts  # GET /metrics
├── orders-service/             # NestJS port 3002 – JsonLogger JSON
├── notifications-service/      # NestJS port 3003 – JsonLogger JSON
└── frontend/                   # React + Vite port 5173 (local uniquement)
```

---

## 5. Commandes utiles

### Développement local (Docker Compose)
```powershell
# Depuis la racine du projet
docker compose down
docker compose build
docker compose up -d

# Frontend dans un autre terminal
cd frontend
npm run dev
# → http://localhost:5173
```

### Minikube (K8s)
```powershell
# Démarrer le cluster
minikube start --cpus=4 --memory=4096 --driver=docker
minikube addons enable ingress

# Build des images dans le daemon Minikube
minikube image build -t collector/auth-service:latest          ./auth-service
minikube image build -t collector/catalog-service:latest       ./catalog-service
minikube image build -t collector/orders-service:latest        ./orders-service
minikube image build -t collector/notifications-service:latest ./notifications-service

# Déployer
kubectl apply -f k8s/

# Ajouter à C:\Windows\System32\drivers\etc\hosts (admin) :
# <minikube ip>   collector.local

# Logs d'un service
kubectl logs -n collector -l app=catalog-service --tail=50 -f

# Nettoyage
kubectl delete namespace collector
```

### Tests et divers
```powershell
npm test   # dans chaque dossier de service (catalog-service, orders-service, etc.)
```

### URLs
| Environnement | Service | URL |
|---|---|---|
| Docker Compose | Frontend | http://localhost:5173 |
| Docker Compose | **HTTPS (Caddy)** | **https://localhost/api/*** |
| Docker Compose | Catalog API (direct) | http://localhost:3001 |
| Docker Compose | Auth API (direct) | http://localhost:3004 |
| Docker Compose | Orders API (direct) | http://localhost:3002 |
| Docker Compose | RabbitMQ mgmt | http://localhost:15672 |
| Docker Compose | Adminer | http://localhost:8080 |
| Minikube | **Toutes les APIs HTTPS** | **https://collector.local/api/*** |
| Minikube | Métriques Prometheus | https://collector.local/metrics |
| Minikube | RabbitMQ mgmt | http://\<minikube ip\>:31672 |
| Minikube | Grafana | minikube service monitoring-grafana -n monitoring |

---

## 6. Instructions pour l'IA

- Respecte l'architecture microservices (1 BDD par service, REST entre orders et catalog, RabbitMQ pour les events).
- Toute donnée sensible doit rester dans `.env` (Docker) ou `k8s/01-secrets.yaml` (K8s) — ne jamais hardcoder.
- Le frontend tourne **en local** (`npm run dev`), pas dans Docker ni dans K8s.
- Les noms de services K8s sont identiques aux noms docker-compose (`postgres`, `rabbitmq`, `catalog-service`, etc.) pour éviter de changer les variables d'environnement.
- Prochaines étapes : **plan de remédiation sécurité** + **documentation processus qualité** pour la soutenance. L'implémentation technique est complète.
- Continue en français sauf pour le code et les identifiants techniques.



### lien schémas

# Architecture Technique & Sécurité (Microservices)
https://mermaid.live/edit#pako:eNqdVu1u4kYUfRXL0VZEImDMt9WNRAxp2SSUYHZblVTR2B6DG-OhM-N8LOYB-rtPkb4G6nv1jsfmI8FRFH7YM55zj--ce8-YpeoQF6uG6gXkwZkhypXx2U2owO_TJ6W7fvb80Oc-CRUXM4XxpwAzuewEiLEu9hSPkpDj0FU8PwiMo0bFRZ5dZJySO2wcVavVdHzy4Lt8ZuiLx6JDAkKNI03TXnBNEccP6Cml8rx2W9M-SMUwvfcdnFK16mal1_4glWunLOcVs6adf5DFFkCaMvWaNbNqvovJ87xXW3Mi6vNMJr1nms3K-7k25R3890_kpuX8CnoVCl-5H_gMihDR42O50FksJudZiUcYObz8zef4R5uWT4eEckOpV5rVPwzDyBpBxskri-wpRYuZcqOaQcQ4CHAR2ZiGmEM_Fa6gu-5grpSVzveIYqVzYR3fqDJW_PrhlGLGJoOf-oPfslnybthRgB1OaCkgDgpEAmn3bKPHl9bExJT7nu8gLqbln8fjoSXAmYhb9Ha0k_WV71CS9hIkPMCMf9lPMREp4rOJuCiWhO7IU9W0mnxhsrIfaCKOAjKdpPfD4ZXc8F-oiymbyNvhYD03eEBAGJCWpPqAy3M4qgc5NqXOFe8MMRDNxUqXhOH6WQg4JIxDEa3ry1cids9uEx0LCK63rn0s3urar0CZZgVHDt6ApvoUSHJ_A5hqUQh3xTiEz9n06Op6uRwh2_b51XUi3hU0Kppi5Syx_WoFPPIE2AZZ2KGYs8lFi2VjGUp4otoC_I6VH5Qvv45fd2ySyMbKIxzInLduVk5OTuMBuveniZ9j4eSNpZPFEf4rWv8rjNgZ9uPMXRKTTgB3Inyz6-nt0mlcRgu_LOoVJx7IAaSFirN2z4HJKsVpV-eA9ioUp028mx6oIfpOCOhu2q7PiBQoO9WEVwXnJZwhcPCU1387oC2M4qwPJTAzZj52b0-pE_PRu3uTub8BPrg5k8znUbgxrA9nLj3JTqj9LEqiyD1rrFhPoTOD41n6-tv6mYKG0GDUf4T-Ypw4dy-Kk-378-fTeBjZQfo-pcP2qHr3OIQzAj4I8xLjiEfsFv5FhFPsxsITkgsGCY8J-ULyL4lyimitn5N-Xz_LR6lD5K764Z-gmOABmYYdy3pRthwwOOnW6pmj3ni3X98BloqqRXVKfVc1OI1wUZ1jOkdiqi4F0Y3KZ3iOb1QDhi6id-KAW0HMAoW_EzLPwiiJpjPV8FDAYBYtXPBn10dwaM43TynYG1OTRCFXjbrWTkhUY6k-qoZebZZqmt7WdF3XGq1GDVaf4HGrVGvq8LGptJv1VqPSqq2K6vfkvZWSXq9XGi2tpVX1dqtdX_0PQJs1NA

# Pipeline CI/CD Détaillé (GitHub Actions)
https://mermaid.live/edit#pako:eNqVVO1u2jAUfRXLkzYqQQqB8BFNlWjoWja0Uej2Y2GajOMQi5BEjrOWtX2AvUl5jrzYbuwwYNNEmyj-vOfem3OufY9p7DFsYz-Mb2lAhESjySxC8NCQpOmA-UgKvlgwgXwehvYrr1m81VSKeMnsV83mdly75Z4MbDO5-xvPUlmC_R7r9PyXgOcZD70STZjX9hsvQaeMbiNb83rrRViPJWG83oaeszltH4FrB-MsDSqVSy7VCJ2i8eTtXJyenQsS0YChFeHRyYlt2yWvGqXbNJsvBEkCNMMNA11nJOQy3yAvQw7IhF6jG-AyRZUxESQM86eQncywhhbP9fd-JgO3aGw04pEsEd-KaNDvWzpEuvCRMF4ctf0kPBc-JtKjph9jyX1XtceN34k4kq5qWeT9MT8vND-0h-3_8GQawE0EYmRU8jjap2MQ0yUTypurx9o1cgJGl0qUy3wT5RtBCiiy0HBFFiwtQqu6Oxa7aaBpvqGZUCpVpk7_QI4bwX-sXdWiL1kYMUHmHBRdoyklkS6KMKYQEqUcOZPhzdDpj06vhpdXRQpQvMcSaBllRXhvhhHksCj_pHJhXhykMpWELjUTIyhDtmLAtFpE-a8kyDer_EkwlVLJlBOvkjhlKEv-Va6f8CKse3FX_L2K2B8PdSrKB_08GYGQUyp4Atm9nz5XTctAg3wDB4_rFCvO4OA_PnRT98AAFlTEZTZnVIaIJEm4RjW_CKhP8F7I3QFFtdpZeVwgT3UaVA9VrnpVwGqkqlMDn2-v3O-Vn8bvLSgDVRl6SxdJsbhTSu_s5mq7pF7vlZNi42GaUZo_pQ8FI7iKF4J7GK6YjFXxigm4dGCK7wvcDMsAyJthG4YeEcuC4EfAJCT6GserLUzE2SLAtk_CFGZZ4hHJBpyAVDsToJUJJ84iiW2rbikf2L7Hd9g2mx2jVTd7ddM06-1uu9Wr4jUsd41Wx6zDZdzrWN12o9t6rOKfKmzDMC2r0e7WWxb4gr77-BuWOB_o

# Cycle de vie DevSecOps
https://mermaid.live/edit#pako:eNplkdty2jAQhl9Fo1z0hjg-YDCeTmYSIK0bmlAbMtOaXii2jFWERSU5h4Y8QN6kPIdfrLJMSgie8YxW2v_f3W-fYMJSDH2YUXaf5IhLMApnBVBfQpEQA5yBVY4EBhmh1D_CSWZmVktIzhbYP7ITB7vmNjy-J6nMfXv18M5AMka3-ts0cZLuf73jOPtiqxY38jFFRWwZYDw6uwougmH40_d93Uvz3leNx7YB-teDg7fzktA0durHq2gSToNw-C5jgoWM2waYDKPJgTzEFKsgdg0QVS_9aRhEBzkDvKLsMe4YYFC9jEfX3w8yvrKCSMbjrnKZhjfDYDTay9mNCY6PT9eDapMRpSCsAJfjQHy85Sen30pEiaw2IIiuge2alrnWg-8QaO0FSXKCuQAGLu4AmReMV5vG4RORF2q34ASMS0rVaL9LNbpYN4ze4GqaYMkC8-biQeuvVA3jlwC2DSJKlmtNbsdQq77Uh6nqXV81dfUJpB_OxgGoXlZ5tVlWfzlWhbd091BrmyhRKCac3D1qhxAnOebqBzclLaoNR7dEw1AeDf23m9AOl54AEU443jYRCEaRJnpeF1G0UlYoq7qN7Xr2dqVNRmwuQIILyRV78crxM0ZU5qqbZCFAg-lElVvrBcIWnHOSQl_yErfgEvMlqkP4VNvPoMzxEs-gr44p4osZnBXPSrNCxQ_Glq8yzsp5Dv0MUaGicpUiiQcEzTnapeAixbzPykJC37Uc7QH9J_gAfdvpGm3T7pm2bZsdr9PuteCjuvaMdtc2zbbV67pex_Lazy34R5e1DNt1rY5neqZj97ye-_wPG75W4Q

# Diagramme de Séquence (Processus d'Achat & Commission)
https://mermaid.live/edit#pako:eNqFVO1u2jAUfZUrSxOgUUgC4SNaKwFhrBstHaBWmpAqk7hglcTMcdA6xJ89yf4i7S14kz3JrklC6ZfGD3Rt33PPucfXWRNP-Iw4JGLfYxZ6zOV0JmkwCQF_NFYijIMpk-naU0JCy5szxWIJNHqM8x-lCBUL_UKSuqRScY8vaahgIH0mI52eRiMmV9xjkK8YhvUKoEMVXYiZRmThMcR8BeK2j-q77ZcJw4uvOmNIp1OuMG5LcZ_1dZx3KRS_05n7gHtUcRE-lVxB_gSYtX9ydpZQO3A1GI2hTJe8LBIxa65YcO47YFqVDbyHMfKG8PlmnJRAGgZixSRkFa53W3lgBj_WuZBvxWrei6nMDE7-EwzSpz450Oum9F6yU9b0URnJIT_sorbRQ-ilNVLQyZH8NSwl9olqDePvrz9FiBRVMR7kWtet836r3e_mYHMs4WUDfTHjOE1wsdsqjvvOh6ksn3VEEPAo0j3Z7-AUbCy_PxgLVAG733gND5h9itT67FmDbtuBEY1XbIYeMNDVaIhBfqQFKjS-e-meX_Zuu6POcHBTeAJHfHZVDliGCR3JqGI-5A91VnTB_d2W_cfeq9a48-kNg8uJV7A-eDYa9N3c5k2zLcOAwZdjwiypgOOKZPF0wRkscrvtarcNWcBwQCdEE5YSjltvTsMZ8yckwSPspLCfXActCiPs7jk-34oeJ-D5FabQI6NxVtuuC0zt72opd1t8LbomXTCJsKXA179A__Dto72kSGaS-8RRMmZFEjAZUL0ka001IWqOKibEwdCn8l7r3iAGn943IYIMJkU8mxPnji4iXMVLHy8r_TIdUjSf7Ig4VMSxzfq-BnHW5AdxrEq9VDWspmFZllFr1KrNInnA7UapWkfPq2azbjdqZqO6KZKfe1qzZNm2WWsYDaNiNRtNe_MPk9yrRw