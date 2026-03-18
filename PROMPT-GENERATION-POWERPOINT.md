# Prompt — Génération du support de présentation Collector.shop

---

## CONSIGNE POUR L'IA

Tu es un expert en communication technique et en création de supports de présentation professionnels. Tu vas créer un plan de présentation PowerPoint détaillé pour une soutenance orale de **20 minutes** (suivie de 15 minutes d'échange) dans le cadre d'une évaluation de bloc « Superviser et assurer le développement des applications logicielles ».

**Rôle du présentateur** : Tech Lead / Lead Developer d'une start-up (Collector.shop).  
**Auditoire** : Décideurs techniques spécialisés en développement logiciel. Pas de vulgarisation — le vocabulaire doit être précis et technique.  
**Ton** : Professionnel, factuel, confiant. Celui d'un Tech Lead qui présente ses choix d'architecture à un jury de pairs. Pas de jargon marketing. Des faits, des chiffres, des décisions argumentées.  
**Format** : Pour chaque diapositive, tu fournis : le titre, le contenu visuel (schéma, tableau, liste), et les **notes de présentation** (ce que le présentateur dit mot pour mot, avec le ton Tech Lead). N'utilise pas d'emoji.

---

## CONTEXTE DU PROJET

**Collector.shop** est une marketplace de vente d'objets de collection entre particuliers. Commission de 5 % sur chaque transaction. V1 développée en POC (proof of concept) pour valider la faisabilité technique.

**Stack technique :**
- 4 microservices NestJS indépendants (catalog, orders, notifications, auth), chacun avec sa propre base PostgreSQL (pattern *database per service*)
- Communication synchrone REST (orders → catalog pour le prix) + communication asynchrone RabbitMQ (events : `item.created`, `item.price_changed`, `item.status_changed`)
- Frontend React + Vite (local, proxy vers les APIs)
- Infrastructure : Docker Compose (local) + Kubernetes Minikube (orchestration)
- HTTPS : Caddy (Docker Compose, TLS interne) + cert-manager + Ingress NGINX (Minikube)
- Authentification : JWT (NestJS Passport), rôles USER/ADMIN, bcrypt coût 10
- Observabilité : logs JSON structurés (JsonLogger custom, format Loki-compatible), métriques Prometheus in-process (endpoint `/metrics`), stack Loki + Promtail + Grafana + Prometheus via Helm
- CI/CD : GitHub Actions (qualité en parallèle par service + frontend, build Docker, validation manifests K8s, scan Trivy, tests d'API sur stack Docker Compose éphémère)
- Tests : unitaires Jest (coverage 80 %+ enforced, hook pre-push Husky) + tests d'acceptation API (11 scénarios Node.js) en CI ; tests de charge k6 (smoke/load/stress/spike) **hors CI** (démo / exécution contrôlée)
- Sécurité : HSTS sur Ingress, CORS, scan Trivy CRITICAL/HIGH en CI, secrets K8s gitignorés

**Résultats tests de charge (scénario spike — 100 VUs, 14 929 requêtes) :**
- Taux d'erreur : 0,00 %
- Latence p95 : 65 ms (seuil : 2 000 ms)
- Latence max : 188 ms
- Checks passés : 100 %

---

## STRUCTURE IMPOSÉE DE LA PRÉSENTATION (20 MINUTES)

### ⏱ Timing global

| Phase | Durée | Contenu |
|---|---|---|
| Introduction + lancement CI/CD | 2 min | Contexte, lancer le pipeline en direct |
| Architecture technique | 4 min | Schéma microservices, choix techniques |
| Processus qualité (ISO 25010) | 3 min | 4 indicateurs, coverage, dette technique |
| CI/CD et pipeline DevSecOps | 3 min | Schéma pipeline, types de tests, Trivy |
| Sécurité + Plan de remédiation | 3 min | OWASP Top 10, matrice priorisée, correctifs appliqués |
| Démo montée en charge + résultats | 2 min | Résultats k6 spike, Grafana (ou capture) |
| Compétences + formation | 1 min | Cartographie équipe, action de formation |
| Conclusion | 1 min | Bilan V1, perspectives V2 |

---

## PLAN DÉTAILLÉ SLIDE PAR SLIDE

---

### SLIDE 1 — Titre
**Contenu visuel :** Logo Collector.shop (à créer), titre « Collector.shop — Supervision du développement d'une marketplace microservices », sous-titre « Lead Developer — Soutenance de bloc », date.

**Notes de présentation :**
> « Bonjour. Je suis Lead Developer de Collector.shop, une marketplace de vente d'objets de collection entre particuliers. Ma mission : concevoir et superviser le développement de la V1 de l'application en respectant les exigences de qualité logicielle, de sécurité et de déploiement continu. Je vais vous présenter les choix d'architecture, le processus qualité mis en place, et l'analyse de sécurité de cette première version. »

---

### SLIDE 2 — Sommaire
**Contenu visuel :** Liste courte (6–7 lignes max) des sections de la soutenance. Pas de phrases, uniquement des intitulés.

- Contexte & enjeux
- Architecture microservices
- Qualité (ISO 25010) & tests
- CI (DevSecOps) en direct
- Sécurité & plan de remédiation
- Observabilité
- Compétences & roadmap

**Notes de présentation :**
> « Voici le plan. Je lance la CI juste après, puis je déroule l’architecture, le process qualité ISO 25010, et le volet sécurité. Je termine par l’observabilité et la stratégie de montée en compétence. »

---

### SLIDE 3 — Lancement du pipeline CI/CD en direct ⚡
**Contenu visuel :** Capture d'écran de GitHub Actions avec le bouton "Run workflow" visible. Flèche indiquant "Je lance le pipeline maintenant — il tournera pendant ma présentation."

**Notes de présentation :**
> « Avant d'aller plus loin, je vais lancer le pipeline CI/CD en direct. *[action : déclencher le workflow sur GitHub]* Ce pipeline va builder les 4 services, exécuter les tests avec coverage, scanner les vulnérabilités avec Trivy, et valider les manifests Kubernetes. Je reviendrai sur les résultats en cours de présentation. »

---

### SLIDE 4 — Contexte métier et exigences clés
**Contenu visuel :** 3 blocs : (1) Fonctionnalité métier : catalogue + commande + commission 5 % + notifications ; (2) Exigences techniques : microservices, sécurité, observabilité, scalabilité ; (3) Contraintes : transactions financières = sécurité niveau 1.

**Notes de présentation :**
> « Collector.shop c'est une marketplace entre particuliers avec deux enjeux techniques majeurs : la commission de 5 % appliquée à chaque transaction, et la notification en temps réel des acheteurs lors de changements de prix. Ces deux cas d'usage ont directement influencé les choix d'architecture. Les transactions financières imposent un niveau de sécurité élevé dès la V1. »

---

### SLIDE 5 — Architecture technique (schéma microservices)
**Contenu visuel :** Schéma d'architecture avec les 4 microservices, les bases de données, RabbitMQ, l'Ingress NGINX, le frontend. Flèches différenciées : REST pointillé vs RabbitMQ double flèche. Mentionner le pattern *database per service*. Faire ressortir le bloc sécurité (TLS + Secrets K8s).

> Rendre le schéma Mermaid suivant sous forme d'image dans la slide :

```mermaid
flowchart TB
    classDef frontend fill:#61dafb,stroke:#333,stroke-width:2px,color:#000
    classDef gateway fill:#ff9900,stroke:#333,stroke-width:2px,color:#000
    classDef service fill:#85C1E9,stroke:#333,stroke-width:2px,color:#000
    classDef db fill:#F1C40F,stroke:#333,stroke-width:2px,color:#000
    classDef broker fill:#E74C3C,stroke:#333,stroke-width:2px,color:#fff
    classDef security fill:#2ECC71,stroke:#333,stroke-width:2px,color:#fff

    User((Utilisateur))
    App[Frontend React/Vite<br/>Port: 5173]:::frontend

    subgraph "Cluster Kubernetes (Minikube / Azure AKS)"
        Ingress[NGINX Ingress<br/>collector.local]:::gateway
        TLS[Certificat TLS/HTTPS]:::security

        subgraph "Microservices (NestJS)"
            Auth[Auth Service<br/>Port: 3004]:::service
            Catalog[Catalog Service<br/>Port: 3001]:::service
            Orders[Orders Service<br/>Port: 3002]:::service
            Notifs[Notifications Service<br/>Port: 3003]:::service
        end

        subgraph "Bases de Données (PostgreSQL)"
            DB_Auth[(auth_db)]:::db
            DB_Catalog[(catalog_db)]:::db
            DB_Orders[(orders_db)]:::db
            DB_Notifs[(notifications_db)]:::db
        end

        RMQ{{RabbitMQ<br/>Message Broker}}:::broker
        Secrets[K8s Secrets<br/>Mots de passe & JWT]:::security
    end

    User -->|Navigateur| App
    App -->|Requêtes API| Ingress
    Ingress --- TLS
    Ingress -->|/api/auth| Auth
    Ingress -->|/api/catalog| Catalog
    Ingress -->|/api/orders| Orders
    Ingress -->|/api/notifications| Notifs
    Auth -->|Lecture/Écriture| DB_Auth
    Catalog -->|Lecture/Écriture| DB_Catalog
    Orders -->|Lecture/Écriture| DB_Orders
    Notifs -->|Lecture/Écriture| DB_Notifs
    Orders -.->|REST Synchrone<br/>Vérifie prix & stock| Catalog
    Catalog ==>|Publication Asynchrone<br/>Event: item.status_changed| RMQ
    RMQ ==>|Consommation Asynchrone| Notifs
    Secrets -.->|Injection DB_PASS| DB_Auth
    Secrets -.->|Injection JWT_SECRET| Auth
    Secrets -.->|Injection JWT_SECRET| Orders
```

**Notes de présentation :**
> « L'architecture est orientée microservices avec le pattern *database per service* : chaque service possède sa propre base PostgreSQL — pas de base partagée, pas de couplage de données. La communication est hybride : REST synchrone entre orders-service et catalog-service pour récupérer le prix avant commission, et RabbitMQ pour tout ce qui est événementiel. Le cluster est compatible Minikube en local et Azure AKS en production, grâce aux mêmes manifests Kubernetes. Les secrets JWT et mots de passe sont injectés par K8s Secrets, jamais codés en dur. »

---

### SLIDE 6 — Diagramme de séquence : commande et commission 5 %
**Contenu visuel :** Diagramme de séquence de l'achat. Mettre en évidence le calcul `commissionFee = itemPrice × 0,05`.

> Intégrer le schéma Mermaid suivant :
> mermaid
sequenceDiagram
    autonumber
    actor Acheteur as Acheteur (Frontend)
    participant Orders as Orders Service (3002)
    participant Catalog as Catalog Service (3001)
    participant DB as Orders DB
    participant RMQ as RabbitMQ Broker
    participant Notif as Notifications Service (3003)

    Acheteur->>Orders: POST /api/orders {itemId: 123} + Token JWT
    Note over Orders: Vérification du JWT (AuthGuard)
    
    Orders->>Catalog: GET /api/catalog/items/123 (REST Sync)
    Catalog-->>Orders: { price: 100€, status: 'AVAILABLE' }
    
    Note over Orders: Logique Métier :<br/>Commission 5% = 5€<br/>Total à payer = 105€
    Orders->>DB: Sauvegarde Commande (Statut: PENDING_ESCROW)
    Orders-->>Acheteur: 201 Created (Commande validée)
    
    Orders->>Catalog: PATCH /api/catalog/items/123/status {status: 'SOLD'}
    Catalog-->>Orders: 200 OK
    
    Catalog-)RMQ: Publie l'événement "item.status_changed"
    RMQ-)Notif: Consomme l'événement (Async)
    
    Note over Notif: Sauvegarde en BDD et<br/>prépare l'alerte pour le vendeur

**Notes de présentation :**
> « La fonctionnalité métier centrale : la création de commande avec commission. Quand un acheteur passe commande, l'orders-service fait un appel REST synchrone vers le catalog-service pour récupérer le prix courant de l'article — pas le prix transmis par le client, pour éviter toute manipulation. La commission de 5 % est calculée côté serveur : `commissionFee = itemPrice × 0.05`. Les tests d'acceptation vérifient cette règle métier automatiquement. »

---

### SLIDE 7 — Protocole d'expérimentation (bac à sable)
**Contenu visuel :** Tableau des 5 expérimentations avec colonne "Technologie", "Difficulté principale", "Décision". Icônes ✅ ou ⏳.

| Technologie | Difficulté clé | Décision |
|---|---|---|
| RabbitMQ (pub/sub K8s) | Race condition démarrage + acks manquants | ✅ Adopté |
| Minikube + Ingress NGINX | Images non accessibles, rewrite-target | ✅ Adopté |
| cert-manager (TLS auto) | CRDs non validables kubeconform | ✅ Adopté |
| Loki + Grafana (Helm) | prom-client trop lourd → in-process | ✅ Adopté |
| GitHub Actions CI/CD | Services pas prêts au lancement des tests | ✅ Adopté |
| Keycloak (OIDC) | Complexité d'intégration élevée | ⏳ Reporté V2 |

**Notes de présentation :**
> « Avant de coder, j'ai expérimenté chaque technologie phare en isolation. Cinq expérimentations documentées, avec pour chacune les difficultés rencontrées et les décisions d'adoption. Exemple concret : pour les métriques Prometheus, j'ai testé `prom-client` mais la dépendance était disproportionnée pour seulement 5 compteurs. J'ai implémenté un MetricsService in-process qui génère le format texte Prometheus directement — zéro dépendance externe, même résultat. Keycloak a été testé mais reporté en V2 : la complexité d'intégration était trop élevée pour le POC. »

---

### SLIDE 8 — Pipeline CI/CD (schéma détaillé)
**Contenu visuel :** Schéma du pipeline GitHub Actions avec les 4 étapes CI, leurs dépendances, et les outils associés. Jobs en parallèle vs séquentiels clairement indiqués.

> Rendre le schéma Mermaid suivant sous forme d'image dans la slide :

```mermaid
flowchart LR
    classDef trigger fill:#d3d3d3,stroke:#333,stroke-width:2px,color:#000
    classDef test fill:#f9e79f,stroke:#333,stroke-width:2px,color:#000
    classDef build fill:#aed6f1,stroke:#333,stroke-width:2px,color:#000
    classDef sec fill:#f5b041,stroke:#333,stroke-width:2px,color:#000

    Push((Git Push / PR<br/>Branche main)):::trigger

    %% Rangée haute (gauche -> droite)
    subgraph Top[" "]
        direction LR
        subgraph Qualite["1. Qualité (Parallèle)"]
            direction LR
            Q_Auth[Auth<br/>Lint & Test]:::test
            Q_Cat[Catalog<br/>Lint & Test]:::test
            Q_Ord[Orders<br/>Lint & Test]:::test
            Q_Notif[Notifs<br/>Lint & Test]:::test
            Q_Front[Frontend<br/>Lint & Build]:::test
        end
        DockerBuild[2. Build Docker<br/>5 images]:::build
        Trivy[3. Trivy Scan<br/>Blocage CRITICAL/HIGH]:::sec
    end

    %% Rangée basse (gauche -> droite)
    subgraph Bottom[" "]
        direction LR
        StackBuild[4. Stack éphémère<br/>docker compose up]:::test
        ApiTest[4. API tests<br/>cURL & JS]:::test
    end

    %% Flux principal (enchaînement et “retour à la ligne”)
    Push --> Qualite --> DockerBuild --> Trivy
    Trivy --> StackBuild --> ApiTest
```

**Notes de présentation :**
> « Le pipeline CI est structuré en 4 étapes. Les 5 jobs de qualité sont en parallèle : pour chaque service et le frontend, on exécute lint et `npm run test:cov` avec un seuil de couverture à 80 % — si un service descend sous ce seuil, le pipeline échoue immédiatement. Ensuite le build des 5 images Docker, le scan Trivy qui bloque sur toute vulnérabilité CRITICAL ou HIGH, et enfin les tests d'acceptation sur une stack Docker Compose complète éphémère. *[vérifier l'avancement du pipeline lancé en début de présentation]* »

---

### SLIDE 9 — Résultats CI/CD en direct 🔴🟢
**Contenu visuel :** Capture d'écran du pipeline GitHub Actions en cours ou terminé. Mettre en évidence les jobs verts.

**Notes de présentation :**
> « Le pipeline est *[en cours / terminé]*. On voit ici les jobs qualité passent au vert avec le coverage enforcement : auth-service à 97 %, catalog-service à 90 %, orders-service à 87 %, notifications-service à 100 %. Le scan Trivy n'a remonté aucune vulnérabilité CRITICAL. Les 11 tests d'acceptation sont passés sur la stack complète. »

---

### SLIDE 10 — Processus qualité : 4 indicateurs ISO 25010
**Contenu visuel :** Tableau des 4 indicateurs avec colonnes : indicateur, caractéristique ISO 25010, outil, seuil, résultat V1.

| # | Indicateur | ISO 25010 | Outil | Seuil | V1 |
|---|---|---|---|---|---|
| 1 | Taux de couverture tests | Maintenabilité | Jest | ≥ 80 % | 90–97 % ✅ |
| 2 | Latence p95 APIs | Performance | k6 + Grafana | < 2 000 ms | 65 ms ✅ |
| 3 | Taux d'erreur HTTP 5xx | Fiabilité | Loki + LogQL | < 1 % | 0,00 % ✅ |
| 4 | Vulnérabilités CRITICAL | Sécurité | Trivy (CI) | 0 | 0 ✅ |

**Notes de présentation :**
> « Quatre indicateurs ancrés dans la norme ISO 25010. Chacun est outillé et mesuré automatiquement. Le coverage à 80 % est enforced : un push avec régression est bloqué en CI et localement via un hook pre-push Husky. La latence p95 à 65 ms sous 100 utilisateurs simultanés — je vais vous montrer ce résultat dans la slide suivante. Le taux d'erreur 5xx à zéro est tracé via les logs JSON structurés centralisés dans Loki. Le lien avec la dette technique : un indicateur qui se dégrade est un signal précoce — bien moins coûteux à corriger qu'un incident de production. »

---

### SLIDE 11 — Cycle de vie DevSecOps
**Contenu visuel :** Schéma du cycle DevSecOps en 7 phases avec les mesures de sécurité et outils associés à chaque étape.

> Rendre le schéma Mermaid suivant sous forme d'image dans la slide :

```mermaid
flowchart LR
    classDef phase fill:#ecf0f1,stroke:#2c3e50,stroke-width:2px
    classDef tool fill:#bdc3c7,stroke:#333,stroke-width:1px

    Plan[1. PLANIFIER]:::phase
    Code[2. CODER]:::phase
    Build[3. CONSTRUIRE]:::phase
    Test[4. TESTER]:::phase
    Release[5. SÉCURISER]:::phase
    Deploy[6. DÉPLOYER]:::phase
    Monitor[7. SURVEILLER]:::phase

    Plan -->|Définition KPIs<br/>Qualité ISO 25010| Code
    Code -->|Fichiers .env ignorés<br/>GitFlow / Pull Requests| Build
    Build -->|Docker Buildx<br/>Node.js 22 Slim| Test
    Test -->|Jest Unit Tests<br/>Tests d'API Éphémères| Release
    Release -->|Scan Trivy<br/>Recherche Vulnérabilités| Deploy
    Deploy -->|K8s Secrets<br/>Isolation Base de données| Monitor
    Monitor -->|Logs centralisés<br/>Healthchecks Docker/K8s| Plan
```

**Notes de présentation :**
> « La sécurité est intégrée à chaque étape du cycle, pas ajoutée en fin de projet — c'est la philosophie Shift Left. En phase de planification : on définit les indicateurs qualité ISO 25010 dès le début. En code : les fichiers `.env` et secrets K8s sont gitignorés, le GitFlow impose des Pull Requests. En build : Docker Buildx avec Node.js 22 Slim pour minimiser la surface d'attaque. En test : Jest avec coverage enforced et tests d'API sur stack éphémère. En sécurisation : Trivy bloque tout CRITICAL/HIGH avant le merge. En déploiement : K8s Secrets injecte les credentials, chaque service a sa propre base isolée. En surveillance : logs JSON centralisés dans Loki, healthchecks K8s redémarrent automatiquement les pods défaillants. »

---

### SLIDE 12 — Sécurité V1 : analyse OWASP Top 10
**Contenu visuel :** Tableau des vulnérabilités identifiées avec 3 colonnes : catégorie OWASP, problème constaté, statut (corrigé / plan de remédiation).

| OWASP | Problème identifié | Statut |
|---|---|---|
| A02 — Défaillances cryptographiques | JWT_SECRET commité en clair dans Git | ✅ Corrigé |
| A01 — Contrôle d'accès | `PATCH /price` sans authentification | 🟠 Plan P1 |
| A05 — Mauvaise configuration | Dockerfile `start:dev` + root | 🟠 Plan P1 |
| A07 — Authentification | Aucun rate limiting sur `/auth/login` | 🟠 Plan P1 |
| A09 — Journalisation | Logs présents, alertes absentes | 🟡 Plan P2 |

**Notes de présentation :**
> « L'analyse OWASP Top 10 sur la V1 a identifié cinq points. Une vulnérabilité critique a déjà été corrigée pendant cette évaluation : le JWT_SECRET était commité en clair dans le fichier de secrets Kubernetes. La correction : le fichier commité ne contient plus que des placeholders CHANGE_ME, le fichier avec les vraies valeurs est gitignored. Pour les quatre autres points, un plan de remédiation priorisé est défini. »

---

### SLIDE 13 — Plan de remédiation : matrice de priorité
**Contenu visuel :** Extrait de la matrice avec les 4 priorités P1→P4. Mettre en vert la ligne "corrigé". Code couleur 🔴🟠🟡🟢.

**Notes de présentation :**
> « La matrice de priorité classe 15 actions selon leur impact et leur effort. Les P1 — à traiter avant toute mise en production — sont tous à faible effort : ajouter le guard JWT sur la route de prix, configurer `@nestjs/throttler` pour le rate limiting, corriger les Dockerfiles pour ne plus tourner en root avec `start:dev`. Les P4 — Keycloak, service mesh mTLS — sont des évolutions V2 qui ne bloquent pas le lancement. »

---

### SLIDE 14 — Tests de charge : résultats spike (100 VUs)
**Contenu visuel :** Tableau des métriques k6 + graphique en courbe simulant la montée en charge (ramp-up jusqu'à 100 VUs puis redescente). Titre : "Scénario spike — simulation pic de trafic".

| Métrique | Résultat | Seuil | Statut |
|---|---|---|---|
| Requêtes totales | 14 929 | — | — |
| Taux d'erreur | **0,00 %** | < 5 % | ✅ |
| Checks passés | **100 %** | — | ✅ |
| Latence p50 | 10 ms | — | ✅ |
| Latence p95 | **65 ms** | < 2 000 ms | ✅ |
| Latence max | 188 ms | — | ✅ |

**Notes de présentation :**
> « Le scénario spike simule un pic brutal de trafic : montée à 100 utilisateurs simultanés en quelques secondes, maintien, puis redescente. 14 929 requêtes en 2 minutes 20. Zéro erreur. Le p95 à 65 millisecondes est 30 fois en dessous du seuil. L'architecture microservices absorbe la charge sans dégradation. Ce résultat valide aussi un risque identifié dans le plan de remédiation : sans rate limiting, ce même débit de 100 req/s peut être utilisé pour une attaque par brute force sur l'authentification — d'où la priorité P1 sur le throttling. »

---

### SLIDE 15 — Observabilité : logs + métriques Grafana
**Contenu visuel :** Capture d'écran du dashboard Grafana avec les métriques Prometheus (catalog_items_created_total, etc.) et les logs JSON dans Loki. Ou schéma du flux : NestJS → stdout JSON → Promtail → Loki → Grafana.

**Notes de présentation :**
> « L'observabilité repose sur deux axes. Les logs : chaque service NestJS émet des logs JSON structurés sur stdout — format `{ timestamp, level, service, context, message, duration_ms }` — collectés par Promtail et centralisés dans Loki. Les métriques : le catalog-service expose un endpoint `/metrics` au format Prometheus text, sans dépendance externe, avec 5 compteurs métier. Prometheus scrape ce pod via les annotations Kubernetes et alimente Grafana. »

---

### SLIDE 16 — Cartographie des compétences et formation
**Contenu visuel :** Radar ou tableau des compétences par domaine (développement, DevOps, sécurité) avec le niveau actuel vs niveau requis. Encadré "Action de formation" avec les 4 modules.

**Notes de présentation :**
> « L'équipe actuelle est forte sur le développement NestJS et Docker mais présente des lacunes critiques en sécurité applicative et Kubernetes avancé — directement corrélées aux vulnérabilités identifiées dans le plan de remédiation. L'action de formation prioritaire est une formation DevSecOps sur 4 jours : sécurité NestJS, gestion des secrets en production, Network Policies K8s, et Keycloak pour la V2. Deux modules animés en interne par le Lead Developer, deux modules en formation externe. »

---

### SLIDE 17 — Conclusion : bilan V1 et perspectives V2
**Contenu visuel :** Deux colonnes : "V1 — Acquis" et "V2 — Roadmap". Score de maturité sécurité (radar ou barre).

**V1 — Acquis :**
- Architecture microservices opérationnelle
- Pipeline CI/CD DevSecOps complet (qualité, build, sécurité, tests d'API)
- Coverage ≥ 80 % sur 4 services (127 tests)
- HTTPS, JWT, Trivy, tests d'acceptation
- Observabilité logs + métriques
- Orchestration K8s (Minikube)

**V2 — Roadmap :**
- Rate limiting + helmet (P1 remédiation)
- Keycloak OIDC (remplacement JWT custom)
- Sealed Secrets (remplacement gitignore)
- Service mesh mTLS (Istio/Linkerd)
- Frontend : tests E2E, accessibilité, i18n
- Chat temps réel, recommandations, paiement CB

**Notes de présentation :**
> « La V1 valide l'architecture et les choix techniques. Le pipeline tourne, les tests passent, l'application tient la charge. Le score de maturité sécurité est de 6 sur 10 : base solide mais trois actions P1 à traiter avant toute mise en production réelle. La V2 s'appuiera sur ces fondations avec Keycloak pour l'authentification, un service mesh pour le mTLS inter-services, et les fonctionnalités métier avancées — chat, recommandations, paiement par carte. Je suis disponible pour vos questions. »

---

## INSTRUCTIONS COMPLÉMENTAIRES POUR L'IA

1. **Charte graphique** : Palette sobre et professionnelle. Fond blanc ou gris très clair. Couleur principale : bleu foncé (#1a2e4a) ou bleu marine. Accents : orange (#e87722) pour les points critiques / alertes, vert (#2ecc71) pour les validations. Police : Inter ou Source Sans Pro. Pas d'animations complexes — transitions simples en fondu.

2. **Format des slides** : 16:9. Maximum 5 lignes de texte par slide hors tableaux. Les tableaux doivent tenir en une slide sans scroll.

3. **Numérotation** : Chaque slide porte un numéro et un chronomètre indicatif dans le coin inférieur droit (ex: "Slide 7 / 16 — ⏱ 12 min").

4. **Slides de transition** : Insérer une slide de transition (fond coloré, titre de section uniquement) avant chaque grande partie : Architecture, Qualité, CI/CD, Sécurité, Démo, Compétences.

5. **Notes de présentation** : Conserver toutes les notes de présentation fournies ci-dessus dans le champ "notes" de chaque slide PowerPoint. Ne pas les modifier — elles constituent le script du présentateur.

6. **Schémas Mermaid** : Pour les slides qui référencent un lien Mermaid, générer une image PNG du schéma ou indiquer clairement "INSÉRER CAPTURE SCHÉMA MERMAID [lien]" en placeholder sur la slide.

7. **Slide de lancement CI/CD** (slide 2) : Mettre un encadré rouge/orange très visible avec le texte "ACTION EN DIRECT — lancer le pipeline maintenant". C'est un rappel visuel pour le présentateur.
