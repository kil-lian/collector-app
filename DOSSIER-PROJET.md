## Dossier projet — Collector.shop (POC)

### Objectif du POC
**Collector.shop** est une marketplace d’objets de collection entre particuliers.

Le POC vise à démontrer la faisabilité technique des points clés suivants :
- **Architecture microservices** avec découpage clair et évolutif
- **Règle métier centrale** : commission de **5 %** sur chaque commande (calcul côté serveur)
- **Communication hybride** : REST synchrone + évènementiel asynchrone
- **Exécution containerisée** et **orchestration Kubernetes**
- **Qualité logicielle** (tests + seuil de couverture) et **DevSecOps** (scan de vulnérabilités)
- **Observabilité** : logs centralisés + métriques

---

### Architecture applicative (vue d’ensemble)
Le système est composé de :
- **Frontend** : React + Vite
- **4 microservices NestJS** :
  - **`catalog-service`** : gestion des items (prix, stock/statut) + exposition de métriques
  - **`orders-service`** : création de commandes, calcul commission, orchestration du flux d’achat
  - **`auth-service`** : authentification JWT, gestion des rôles (USER/ADMIN)
  - **`notifications-service`** : consommation d’évènements et génération de notifications
- **RabbitMQ** : broker de messages pour la communication asynchrone
- **PostgreSQL** : **database-per-service** (une base par microservice)

**Communication**
- **REST synchrone** : `orders-service` appelle `catalog-service` pour récupérer le **prix courant** (anti-tampering).
- **Asynchrone (RabbitMQ)** : `catalog-service` publie des évènements (ex. `item.status_changed`) consommés par `notifications-service`.

---

### Sécurité (V1)
Bonnes pratiques intégrées au POC :
- **JWT** (NestJS Passport) et **RBAC** (rôles USER/ADMIN)
- **bcrypt** pour le hash des mots de passe (coût 10)
- **Secrets** : secrets Kubernetes **non committés** (fichier local gitignoré) + `.env` ignorés
- **TLS/HTTPS** :
  - en local (Docker Compose) : reverse proxy TLS interne
  - en Kubernetes : **Ingress NGINX** + **cert-manager**
- **Scan SCA** : **Trivy** en CI (blocage CRITICAL/HIGH)

Pour la vision complète “risques + actions prioritaires” :
- `PLAN-REMEDIATION-SECURITE.md`

---

### Qualité logicielle et tests
**Objectifs**
- Garantir un socle de non-régression sur les règles métier et l’architecture
- Empêcher une régression de couverture de tests (seuil **≥ 80 %**) sur chaque service

**Types de tests appliqués**
- **Unitaires / composant** : Jest sur chaque microservice (service/controller/guard/strategy/logging)
- **Tests d’intégration API** : exécution sur une **stack éphémère Docker Compose** avec scénarios Node.js

**Garde-fous**
- **Seuil de couverture Jest** configuré (statements/branches/functions/lines ≥ 80 %)
- **CI** : exécution `test:cov` dans GitHub Actions
- **Local** : hook **pre-push Husky** (blocage du `git push` si coverage insuffisant)

Pour les indicateurs qualité et leur lien à la dette technique :
- `INDICATEURS-QUALITE-ISO25010.md`

---

### CI/CD (GitHub Actions) — processus de livraison continue
Le pipeline est conçu pour être **conforme à un flux de livraison continue** :
- **Qualité en parallèle** : lint/test/coverage/build par service + frontend
- **Build Docker** : validation de la build des images
- **Validation K8s** : contrôle des manifests (lint/validation)
- **Sécurité** : scan Trivy (blocage CRITICAL/HIGH)
- **Tests d’API** : stack éphémère Docker Compose + scénarios d’acceptation

Important :
- Les **tests de charge k6 ne sont pas exécutés dans GitHub Actions** (démo contrôlée hors CI).

---

### Observabilité
**Logs**
- Logs **JSON structurés** par service (format compatible centralisation Loki)
- Collecte via l’agent de collecte et visualisation dans Grafana (stack logs)

**Métriques**
- Endpoint `/metrics` (format Prometheus text)
- Scraping Prometheus + dashboard Grafana

---

### Environnements et exécution
#### Local (développement)
- **Docker Compose** pour lancer l’ensemble de la stack (services + DB + RabbitMQ + observabilité si activée)
- **Frontend** : React/Vite (dev server) et/ou conteneurisé selon les besoins

#### Kubernetes (Minikube / cible managée type AKS)
- Déploiement via manifests Kubernetes + Ingress NGINX
- TLS géré via cert-manager
- Secrets fournis via un fichier local **gitignoré** et injectés au cluster

---

### Outils et technologies (inventaire)
**Backend**
- Node.js, TypeScript
- NestJS (controllers, services, guards, interceptors)
- Jest (tests + coverage)

**Frontend**
- React
- Vite

**Données & messaging**
- PostgreSQL
- RabbitMQ

**Containerisation & orchestration**
- Docker / Docker Compose
- Kubernetes (Minikube ; cible possible AKS)
- Ingress NGINX
- cert-manager

**Sécurité**
- JWT / Passport
- Trivy (SCA)

**Observabilité**
- Loki / Promtail
- Prometheus
- Grafana

**Industrialisation**
- GitHub Actions
- Husky (hooks git)

---

### Glossaire (termes et acronymes)
- **JWT (JSON Web Token)** : jeton signé (souvent en `Bearer`) utilisé pour **authentifier** un utilisateur sans session serveur. Il contient des *claims* (ex. `sub`, rôles) et est vérifié avec un secret (ou une clé) côté API.
- **RBAC (Role-Based Access Control)** : contrôle d’accès basé sur des **rôles** (ex. USER/ADMIN). On autorise/refuse des routes selon le rôle.
- **bcrypt** : algorithme de hash pour mots de passe, conçu pour être lent (paramètre “coût”) afin de résister au brute-force.
- **SCA (Software Composition Analysis)** : analyse des dépendances (librairies) pour détecter des vulnérabilités connues.
- **Trivy** : outil de sécurité qui scanne images, dépendances et fichiers pour remonter des vulnérabilités (CVE). Dans ce projet il sert au **SCA en CI** et bloque si le niveau est **CRITICAL/HIGH**.
- **CI (Intégration Continue)** : exécution automatique (à chaque push/PR) de tâches de qualité (lint, tests, build, scans) pour détecter les régressions tôt.
- **CD (Déploiement Continu)** : automatisation du déploiement après validation (selon règles/branches). Dans le POC, la chaîne de déploiement est matérialisée et compatible K8s.
- **Coverage (couverture de test)** : pourcentage de code exécuté par les tests. Ici un seuil **≥ 80 %** est imposé pour éviter les régressions.
- **Hook Git (Husky pre-push)** : script déclenché avant `git push` qui **bloque** le push si une règle n’est pas respectée (ex. tests/coverage KO).
- **Docker** : outil de conteneurisation (packager une app + dépendances).
- **Docker Compose** : orchestration locale multi-conteneurs (décrit des services, réseaux, volumes).
- **Stack éphémère Docker Compose** : stack démarrée **uniquement le temps des tests**, puis détruite (ex. `docker compose up` → tests → `docker compose down -v`). Permet de faire des tests d’intégration réalistes sans conserver d’état.
- **Tests d’acceptation API** : scénarios qui appellent l’API comme un client (HTTP) pour valider un parcours (auth, création item, commande, etc.). Ici exécutés sur la stack éphémère.
- **RabbitMQ** : broker de messages (AMQP). Sert à publier/consommer des évènements pour découpler les services.
- **Évènement (event-driven)** : message métier (ex. `item.status_changed`) publié par un service et consommé par un autre, de manière asynchrone.
- **Database-per-service** : pattern où **chaque microservice possède sa base** (meilleure isolation et indépendance de déploiement).
- **Kubernetes (K8s)** : orchestrateur de conteneurs (déploiement, scaling, self-healing).
- **Minikube** : cluster Kubernetes local (PC dev) pour tester les manifests.
- **AKS (Azure Kubernetes Service)** : Kubernetes managé sur Azure (exemple de cible “environnement managé”).
- **Ingress NGINX** : composant K8s qui expose des routes HTTP(S) vers des services internes (reverse proxy / gateway L7).
- **TLS/HTTPS** : chiffrement des échanges réseau. TLS est le protocole, HTTPS est HTTP sur TLS.
- **cert-manager** : contrôleur Kubernetes qui automatise l’obtention/renouvellement de certificats TLS (ACME/Let’s Encrypt ou CA interne).
- **Secrets Kubernetes** : objets K8s pour stocker des valeurs sensibles (mots de passe, clés). Objectif : ne pas committer les secrets dans Git et les injecter au runtime.
- **CORS (Cross-Origin Resource Sharing)** : règles navigateur qui contrôlent quels domaines peuvent appeler l’API.
- **HSTS (HTTP Strict Transport Security)** : en-tête qui force le navigateur à utiliser HTTPS pour un domaine.
- **Observabilité** : capacité à comprendre le système en production via **logs**, **métriques** et **traces** (ici logs + métriques).
- **Loki** : stockage/agrégation de logs (requêtage via LogQL), souvent couplé à Grafana.
- **Promtail** : agent qui collecte les logs (stdout/containers) et les envoie vers Loki.
- **Prometheus** : collecte de métriques (scrape) et stockage time-series.
- **Grafana** : visualisation (dashboards) pour logs et métriques.

---

### Documentation du projet (références)
- **Contexte global** : `CONTEXTE-POUR-IA.md`
- **Protocole d’expérimentation** (bac à sable) : `PROTOCOLE-EXPERIMENTATION.md`
- **Plan de remédiation sécurité** : `PLAN-REMEDIATION-SECURITE.md`
- **Indicateurs ISO 25010** : `INDICATEURS-QUALITE-ISO25010.md`
- **Compétences & formation** : `COMPETENCES-FORMATION.md`
- **Prompt pour générer les slides** : `PROMPT-GENERATION-POWERPOINT.md`

---

### Points clés à défendre à l’oral (synthèse)
- **Découpage microservices** + *database-per-service* (réduction du couplage, évolutivité)
- **Règle métier sécurisée** : prix récupéré côté serveur, commission calculée côté serveur
- **Asynchrone maîtrisé** : RabbitMQ pour notifications/évènements (découplage)
- **Qualité industrialisée** : coverage enforced (CI + pre-push), tests API sur stack éphémère
- **DevSecOps pragmatique** : Trivy + secrets non committés + TLS
- **Observabilité prête** : logs centralisés + métriques + dashboards

