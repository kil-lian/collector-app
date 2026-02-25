# Contexte projet Collector.shop – À transmettre à une IA

## 1. Contexte métier et évaluation

- **Projet** : Collector.shop – marketplace d’objets de collection entre particuliers (cas d’entreprise fictif).
- **Rôle** : Lead Developer ; évaluation de bloc « Superviser et assurer le développement des applications logicielles ».
- **Livrable** : soutenance 20 min + 15 min d’échange. Il faut démontrer : processus qualité (ISO 25010), pipeline CI/CD avec tests, déploiement (orchestrateur / cloud), sécurité minimale (HTTPS, auth, scan vulnérabilités), au moins une fonctionnalité métier, puis analyse sécurité + plan de remédiation.

## 2. État actuel du projet (ce qui est fait)

### Architecture

- **Microservices** : 3 services NestJS indépendants, chacun avec **sa propre base PostgreSQL** (database per service).
- **Communication** :
  - **Synchrone (REST)** : `orders-service` appelle `catalog-service` pour récupérer le prix d’un item avant de créer une commande (commission 5 %).
  - **Asynchrone (RabbitMQ)** : `catalog-service` publie les events `item.created`, `item.price_changed`, `item.status_changed` ; `notifications-service` les consomme et persiste les notifications dans sa BDD.
- **Infra** : Docker Compose avec Postgres (1 instance, 3 bases : `catalog_db`, `orders_db`, `notifications_db`), RabbitMQ (management sur 15672), Adminer (8080). Healthchecks sur Postgres et RabbitMQ ; `depends_on: condition: service_healthy` pour les services applicatifs.
- **Frontend** : React (Vite) sur le port 5173 ; appelle directement les APIs des services (3001 catalog, 3003 notifications). Pas d’API Gateway pour l’instant.

### Services

| Service               | Port | BDD           | Rôle principal |
|-----------------------|------|---------------|-----------------|
| catalog-service       | 3001 | catalog_db    | CRUD items, statut, prix ; émet events RMQ |
| orders-service        | 3002 | orders_db     | Création commande (appel catalog pour prix), escrow, « mes commandes » |
| notifications-service | 3003 | notifications_db | Consomme events RMQ, stocke notifications, GET /api/notifications |
| auth-service          | 3004 | auth_db          | Inscription, connexion JWT, rôles USER/ADMIN, seed-admin (ADMIN_SECRET) |

### Sécurité et config

- **Secrets** : tout est dans `.env` (user/mot de passe Postgres, RabbitMQ). Fichier ignoré par Git ; `.env.example` documente les variables.
- **Auth** : auth-service (NestJS, port 3004) : POST /api/auth/register, POST /api/auth/login (JWT), GET /api/auth/me, POST /api/auth/seed-admin (création admin protégée par ADMIN_SECRET). Catalog et orders utilisent JwtAuthGuard + même JWT_SECRET ; modération (PATCH status) réservée aux rôles ADMIN.
- **CORS** : activé côté API. Pas de HTTPS dans le Compose (local dev).

### CI/CD (GitHub Actions)

- Jobs séparés : `catalog-quality`, `orders-quality`, `notifications-quality`, `frontend-quality` (lint + test + build pour chaque service).
- Job `docker-check` : build des images des 3 services + frontend.
- Job `security-scan` : Trivy sur les dossiers des 3 services (fs, severity CRITICAL,HIGH).

### Tests

- **catalog-service** : tests unitaires (Jest) sur `CatalogService` (create, findAll, findOne, updatePrice, émission RMQ).
- **orders-service** : tests unitaires sur `OrdersService` (create avec appel fetch vers catalog, commission 5 %, escrowPayment, findByUser).
- Pas de tests e2e ni de tests de charge (Siege/JMeter) dans le pipeline pour l’instant.

### Nettoyage

- L’ancien monolithe `backend/` a été supprimé. Il ne reste que les 3 microservices + frontend.

## 3. Ce qu’il reste à faire (priorités pour la suite)

1. **Minikube / orchestrateur**  
   Le sujet demande un déploiement via « orchestrateur ou fournisseur cloud ». Actuellement tout tourne en Docker Compose. À faire : décrire et/ou implémenter le déploiement sur **Minikube** (manifests K8s pour les 3 services, Postgres, RabbitMQ, Ingress, ConfigMap/Secret), ou documenter le déploiement sur un cloud (ex. AKS, EKS).

2. **HTTPS / TLS**  
   En local il n’y a pas de TLS. Pour la démo ou la preprod : configurer TLS (ex. Ingress + cert-manager avec Let’s Encrypt, ou reverse proxy avec certificats).

3. **Authentification réelle**  
   Remplacer le stub Keycloak par une vraie intégration (JWT validé, rôles buyer/seller/admin) ou au moins documenter le flux et sécuriser les routes sensibles (création annonce, commande, admin).

4. **Fonctionnalités métier manquantes (backlog sujet)**  
   - Modération admin des annonces (PENDING → ACTIVE/REFUSED) déjà partiellement en place côté API ; à brancher côté front si besoin.  
   - Suivi d’annonces par l’acheteur + notification de changement de prix (event `item.price_changed` existe ; à lier à des « followers » et à l’envoi email/notification).  
   - Point d’extension « détection fraude » (consumption d’events prix/statut) : soit un 4ᵉ microservice, soit un consumer dans un service existant.

5. **Observabilité**  
   Le sujet demande « au moins une composante » (logs centralisés, métriques ou traces). À ajouter : logs structurés (JSON) et/ou export de métriques (ex. Prometheus) + éventuellement Grafana ou équivalent.

6. **Tests**  
   - Intégrer au moins 2 types de tests dans le pipeline (ex. unitaires + e2e ou tests d’API). Les unitaires sont déjà là ; ajouter une suite e2e ou des tests d’acceptation (ex. Newman/Postman, ou Jest e2e avec une DB de test).  
   - Optionnel mais valorisé : tests de charge (Siege ou JMeter) pour la soutenance, éventuellement dans le pipeline.

7. **Plan de remédiation sécurité**  
   Rédiger le document d’analyse sécurité (résultats Trivy, OWASP Top 10, config) et le plan d’actions (court/moyen/long terme) pour la soutenance.

8. **Documentation processus qualité**  
   Pour la soutenance : 4 indicateurs/métriques qualité (ISO 25010), schéma du cycle de vie DevSecOps, schéma détaillé du pipeline CI/CD, cartographie des compétences + une action de formation.

## 4. Structure du repo (à jour)

```
collector-app/
├── .env                    # Secrets (ne pas commiter) – voir .env.example
├── .env.example
├── .github/workflows/ci.yml
├── docker-compose.yml      # Postgres, RabbitMQ, Adminer, catalog, orders, notifications, frontend
├── docker/
│   └── init-databases.sql # Création catalog_db, orders_db, notifications_db
├── catalog-service/       # NestJS, port 3001, RMQ publisher
├── orders-service/        # NestJS, port 3002, appelle catalog-service en REST
├── notifications-service/ # NestJS, port 3003, RMQ consumer + REST GET /api/notifications
├── auth-service/          # NestJS, port 3004, register/login JWT, rôles USER/ADMIN
├── frontend/              # React + Vite, port 5173 (login, register, token, modération si admin)
└── CONTEXTE-POUR-IA.md    # Ce fichier
```

## 5. Commandes utiles

- Démarrer la stack : `docker-compose up --build`
- Arrêter et supprimer les volumes : `docker-compose down -v`
- Tests unitaires : `npm test` dans chaque dossier `catalog-service`, `orders-service`, `notifications-service`
- URLs : Frontend 5173, Catalog API 3001, Orders API 3002, Notifications API 3003, RabbitMQ 15672, Adminer 8080

## 6. Instruction pour l’IA

En te basant sur ce contexte :
- Respecte l’architecture microservices (1 BDD par service, REST entre orders et catalog, RabbitMQ pour les events).
- Toute donnée sensible doit rester dans `.env` (ou secrets K8s en prod) ; ne pas hardcoder de mots de passe.
- Les prochaines étapes prioritaires sont : **Minikube (orchestrateur)**, **HTTPS/TLS**, **auth réelle ou documentée**, **observabilité**, **tests e2e/acceptation dans le pipeline**, et **documentation qualité + plan de remédiation** pour la soutenance.
- Continue en français sauf pour le code et les identifiants techniques.


#Commandes : 
docker compose down
docker compose build
docker compose up -d

autre terminal : npm run dev