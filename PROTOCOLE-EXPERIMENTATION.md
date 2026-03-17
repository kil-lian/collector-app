# Protocole d'expérimentation en bac à sable — Collector.shop

> **Objectif** : Valider la faisabilité des technologies phares de l'architecture avant le développement.  
> **Environnement** : Machine locale Windows 11, Docker Desktop, Minikube (driver Docker), Node.js 22.  
> **Approche** : Chaque technologie a été isolée et testée indépendamment avant intégration dans le POC.

---

## Expérimentation 1 — Broker de messages RabbitMQ (communication asynchrone inter-services)

### Contexte et objectif
L'architecture impose une communication événementielle entre le `catalog-service` et le `notifications-service` (events `item.created`, `item.price_changed`, `item.status_changed`). L'enjeu est de valider qu'un broker de messages peut être déployé dans Kubernetes et que la publication/consommation de messages fonctionne de façon fiable entre deux microservices NestJS.

### Environnement de test
- RabbitMQ 3 (image `rabbitmq:3-management-alpine`) déployé via Docker Compose
- Deux services NestJS : publisher (`@nestjs/microservices`, `ClientProxy.emit`) et consumer (`@EventPattern`)
- Queue durable `collector_events`, exchange direct

### Étapes clés
1. Déploiement RabbitMQ avec healthcheck (`rabbitmq-diagnostics ping`) dans Docker Compose
2. Configuration du `ClientsModule` NestJS avec `Transport.RMQ` côté publisher
3. Configuration du `createMicroservice` NestJS côté consumer avec `@EventPattern`
4. Test de publication d'un event `item.created` depuis le catalog-service
5. Vérification de la réception et persistance dans le notifications-service
6. Test de résilience : redémarrage du consumer — vérification que les messages en attente sont bien retraités (queue durable)

### Difficultés rencontrées
| Difficulté | Solution |
|---|---|
| Race condition au démarrage : le service NestJS démarrait avant que RabbitMQ soit prêt | `depends_on: condition: service_healthy` + `retryAttempts: 30, retryDelay: 3000` dans TypeORM et le client RMQ |
| Les messages étaient perdus si le consumer crashait (pas d'ack explicite) | Ajout de `channel.ack(msg)` explicite dans chaque `@EventPattern` du NotificationsController |
| Connexion RabbitMQ instable avec `amqplib` seul | Utilisation de `amqp-connection-manager` pour la reconnexion automatique |

### Résultats et décision d'adoption
- ✅ Publication et consommation fiables, messages durables entre redémarrages
- ✅ Découplage total : le catalog-service n'a aucune connaissance du notifications-service
- ✅ Extensible : n'importe quel futur service (détection de fraude, analytics) peut s'abonner aux mêmes events sans modifier le publisher
- **Adoption validée** : RabbitMQ retenu comme broker d'événements pour l'architecture asynchrone

---

## Expérimentation 2 — Orchestration Kubernetes avec Minikube + Ingress NGINX

### Contexte et objectif
Valider que les 4 microservices peuvent être orchestrés sur Kubernetes (Minikube) avec routage HTTPS via Ingress, gestion des secrets, volumes persistants pour PostgreSQL et RabbitMQ, et communication inter-services par DNS interne.

### Environnement de test
- Minikube v1.33+ (driver Docker), 4 CPU, 4 Go RAM
- kubectl + addon `ingress` (NGINX Ingress Controller)
- 10 manifests K8s : namespace, secrets, PVC PostgreSQL, PVC RabbitMQ, 4 Deployments + Services, Ingress

### Étapes clés
1. Déploiement du namespace `collector` et des secrets
2. Déploiement PostgreSQL avec PVC (persistance entre redémarrages de pod)
3. Déploiement RabbitMQ avec PVC et Erlang cookie
4. Build des images dans le daemon Minikube (`minikube image build`)
5. Déploiement des 4 services avec `imagePullPolicy: Never`
6. Configuration Ingress NGINX avec routage par préfixe (`/api/auth`, `/api/catalog`, etc.)
7. Vérification de la résolution DNS interne (ex: `http://catalog-service:3001` depuis orders-service)

### Difficultés rencontrées
| Difficulté | Solution |
|---|---|
| Les pods NestJS démarraient avant que PostgreSQL accepte des connexions | `initContainers` + `retryAttempts: 30` dans TypeORM |
| Les images Docker buildées localement n'étaient pas accessibles dans Minikube | Build directement dans le daemon Minikube (`minikube image build`) + `imagePullPolicy: Never` |
| L'Ingress NGINX ne routait pas correctement les sous-chemins `/api/auth` | Ajout de l'annotation `nginx.ingress.kubernetes.io/rewrite-target` sur chaque règle |
| Minikube tunnel nécessaire pour accéder à l'Ingress depuis Windows | `minikube tunnel` en tâche de fond + entrée dans `C:\Windows\System32\drivers\etc\hosts` |

### Résultats et décision d'adoption
- ✅ Les 4 services communiquent par DNS interne K8s sans modification des variables d'environnement
- ✅ La persistance des données est assurée par les PVC (redémarrage de pod sans perte de données)
- ✅ Le routage Ingress centralise tous les appels API sur un seul point d'entrée
- ✅ Script `deploy-minikube.ps1` (709 lignes) automatise l'ensemble du cycle de vie
- **Adoption validée** : Minikube retenu comme environnement d'orchestration de démonstration

---

## Expérimentation 3 — Provisionnement de certificats TLS avec cert-manager

### Contexte et objectif
Valider la mise en place du HTTPS sur Kubernetes sans certificat auto-signé manuel. L'objectif est d'automatiser le provisionnement TLS via cert-manager (ClusterIssuer CA locale) sur l'Ingress, avec HSTS.

### Environnement de test
- cert-manager v1.15.3 (installé via Helm dans le namespace `cert-manager`)
- ClusterIssuer de type CA auto-signée (`collector-ca-issuer`)
- Certificate `collector-tls` → Secret `collector-tls` référencé par l'Ingress NGINX

### Étapes clés
1. Installation de cert-manager : `helm install cert-manager jetstack/cert-manager --set crds.enabled=true`
2. Création d'un ClusterIssuer CA auto-signé (`k8s/09-cert-manager-issuer.yaml`)
3. Déclaration d'un Certificate ciblant `collector.local`
4. Référencement du Secret TLS dans l'Ingress (`tls.secretName: collector-tls`)
5. Ajout des annotations HSTS sur l'Ingress NGINX
6. Vérification du certificat avec `kubectl describe certificate collector-tls`

### Difficultés rencontrées
| Difficulté | Solution |
|---|---|
| cert-manager installe des CRDs custom non validables par kubeconform | Exclusion du fichier `09-cert-manager-issuer.yaml` du job kubeconform dans la CI avec `grep -v '09-cert-manager'` |
| Le certificat CA auto-signé déclenchait des avertissements navigateur | Documenté comme limitation connue (acceptable en démo) ; solution long terme : importer la CA dans le store du navigateur |
| Race condition : l'Ingress démarrait avant que le Secret TLS soit prêt | Le ClusterIssuer et le Certificate sont appliqués avant les autres manifests dans le script de déploiement |

### Résultats et décision d'adoption
- ✅ HTTPS fonctionnel sur `https://collector.local` avec certificat automatiquement provisionné
- ✅ HSTS actif (Strict-Transport-Security sur l'Ingress)
- ✅ Renouvellement automatique pris en charge par cert-manager (autonome)
- **Adoption validée** : cert-manager retenu pour la gestion TLS K8s ; en production, remplacer le ClusterIssuer CA par Let's Encrypt (ClusterIssuer ACME)

---

## Expérimentation 4 — Stack d'observabilité : Loki + Promtail + Grafana + Prometheus

### Contexte et objectif
Valider la mise en place d'une stack d'observabilité complète (logs centralisés + métriques) sur Kubernetes, intégrée avec les logs JSON structurés des microservices NestJS.

### Environnement de test
- Helm chart `grafana/loki-stack` (Loki + Promtail + Grafana)
- Prometheus configuré pour scraper le catalog-service via annotations de pod
- `JsonLogger` custom NestJS (implémente `LoggerService`) — émission de logs JSON sur stdout
- `MetricsService` custom NestJS — endpoint `/metrics` au format Prometheus text (sans `prom-client`)

### Étapes clés
1. Ajout du repo Helm Grafana et déploiement de `loki-stack` (namespace `monitoring`)
2. Configuration de Promtail pour collecter les logs stdout des pods K8s
3. Implémentation du `JsonLogger` NestJS : chaque ligne de log = un objet JSON `{ timestamp, level, service, context, message }`
4. Implémentation de `HttpLoggerInterceptor` : log structuré de chaque requête HTTP avec `method`, `path`, `status`, `duration_ms`
5. Implémentation du `MetricsService` : compteurs Prometheus in-process (`catalog_items_created_total`, etc.)
6. Annotations Prometheus sur le pod catalog-service (`prometheus.io/scrape: "true"`)
7. Import du dashboard Grafana (`grafana-dashboard.json`) et vérification des métriques

### Difficultés rencontrées
| Difficulté | Solution |
|---|---|
| `prom-client` ajoutait une dépendance lourde pour seulement 5 compteurs | Implémentation d'un `MetricsService` léger in-process (format Prometheus text, zéro dépendance) |
| Les logs NestJS par défaut ne sont pas parsables par Loki (format texte coloré) | Remplacement du logger par défaut par `JsonLogger` dans le `main.ts` de chaque service |
| Grafana inaccessible directement via Ingress | Exposition via NodePort 32000 + `minikube service monitoring-grafana -n monitoring` |

### Résultats et décision d'adoption
- ✅ Logs JSON de tous les services centralisés dans Loki, requêtables en LogQL depuis Grafana
- ✅ Métriques Prometheus collectées et visualisées (items créés, changements de prix, uptime)
- ✅ Corrélation possible entre les métriques et les logs dans Grafana
- **Adoption validée** : Loki + Promtail + Grafana retenu comme stack d'observabilité ; Prometheus in-process validé pour les métriques métier

---

## Expérimentation 5 — Pipeline CI/CD GitHub Actions avec qualité et sécurité

### Contexte et objectif
Valider la mise en place d'un pipeline CI/CD automatisé intégrant : build, tests avec couverture de code, validation des manifests K8s, scan de sécurité (Trivy), et tests d'acceptation sur stack Docker complète.

### Environnement de test
- GitHub Actions (ubuntu-latest, Node.js 22)
- Jest + ts-jest (tests unitaires, coverage), k6 (tests de charge), kubeconform (validation K8s)
- Trivy (scan de vulnérabilités fs), Docker Compose (stack complète pour les tests d'acceptation)

### Étapes clés
1. Définition de 8 jobs parallèles / séquentiels dans `.github/workflows/ci.yml`
2. Jobs `*-quality` : `npm ci` → `npm run test:cov` (seuil 80%) → `npm run build`
3. Job `docker-check` : build des 5 images Docker (sans push)
4. Job `k8s-validate` : kubeconform sur les manifests + helm lint
5. Job `security-scan` : Trivy fs sur chaque service (severity CRITICAL/HIGH)
6. Job `api-tests` : démarrage Docker Compose → attente des services → 11 tests d'acceptation Node.js
7. Job `load-test` (workflow_dispatch) : k6 scénarios smoke/load/stress/spike

### Difficultés rencontrées
| Difficulté | Solution |
|---|---|
| Les services Docker Compose n'étaient pas prêts quand les tests d'acceptation démarraient | Boucle d'attente avec `curl` (40 tentatives × 3 s) sur les endpoints `/api/auth/login` et `/api/catalog/items` |
| kubeconform rejette les CRDs cert-manager (schémas non disponibles) | Exclusion avec `grep -v '09-cert-manager'` + flag `-ignore-missing-schemas` |
| Le coverage Jest de l'auth-service ne s'exécutait pas en CI (pas de script `test:cov`) | Ajout du script + config Jest complète (seuils, collectCoverageFrom) dans `package.json` |

### Résultats et décision d'adoption
- ✅ Pipeline complet en ~4 min sur chaque push
- ✅ Coverage enforced à 80% : un push avec régression de tests est bloqué (CI + hook pre-push husky)
- ✅ Tests d'acceptation validant les fonctionnalités métier sur stack réelle
- ✅ Scan Trivy automatisé à chaque push
- **Adoption validée** : GitHub Actions retenu comme plateforme CI/CD ; pipeline DevSecOps complet opérationnel

---

## Synthèse — Décisions d'architecture issues des expérimentations

| Technologie | Décision | Justification issue du bac à sable |
|---|---|---|
| **RabbitMQ** | ✅ Adopté | Découplage fiable, messages durables, extensible sans modifier les publishers |
| **Minikube + NGINX Ingress** | ✅ Adopté | Orchestration K8s reproductible localement, DNS interne transparent |
| **cert-manager** | ✅ Adopté | TLS automatisé et renouvelable, extensible vers Let's Encrypt en production |
| **Loki + Promtail + Grafana** | ✅ Adopté | Stack complète logs + métriques opérationnelle via Helm |
| **Prometheus in-process** | ✅ Adopté | Zéro dépendance externe, suffisant pour les métriques métier du POC |
| **GitHub Actions** | ✅ Adopté | Intégration native Git, jobs parallèles, gratuit pour repos publics |
| **Keycloak (OIDC)** | ⏳ Reporté en V2 | Complexité d'intégration élevée ; JWT custom suffisant pour le POC |
| **Service mesh (Istio)** | ⏳ Reporté en V2 | Overhead trop important pour Minikube (4 Go RAM) ; mTLS prévu en V2 |

---

*Document produit dans le cadre de l'évaluation de bloc — Superviser et assurer le développement des applications logicielles.*
