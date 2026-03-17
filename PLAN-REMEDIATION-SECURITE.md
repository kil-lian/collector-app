# Plan de remédiation sécurité — Collector.shop

> **Contexte** : Analyse de la V1 du POC (4 microservices NestJS, Kubernetes/Minikube, GitHub Actions CI/CD).  
> **Méthode** : Scan automatisé Trivy (CI/CD), analyse OWASP Top 10, revue manuelle du code et de la configuration.

---

## 1. Bonnes pratiques déjà en place

| # | Pratique | Implémentation |
|---|---|---|
| ✅ 1 | **HTTPS / TLS** | Caddy reverse proxy (Docker Compose) + cert-manager ClusterIssuer (Minikube) avec HSTS sur l'Ingress |
| ✅ 2 | **Authentification JWT** | Tokens signés avec bcrypt (coût 10) pour les mots de passe, guard `JwtAuthGuard` sur toutes les routes sensibles |
| ✅ 3 | **Contrôle d'accès par rôle** | `RolesGuard` + décorateur `@Roles('ADMIN')` — modération catalogue réservée aux admins |
| ✅ 4 | **Scan de vulnérabilités en CI** | Trivy (fs scan, severity CRITICAL/HIGH) sur les 4 services à chaque push |
| ✅ 5 | **Secrets externalisés** | `.env` ignoré par Git, `.env.example` documenté ; secrets K8s : `01-secrets.local.yaml` = valeurs réelles gitignorées via `k8s/.gitignore` |
| ✅ 6 | **Images Alpine** | `node:22-alpine` → surface d'attaque réduite vs `node:22` Debian |
| ✅ 7 | **Scan de couverture de tests** | Seuil 80% de coverage enforced en CI/CD + hook pre-push |

---

## 2. Résultats du scan Trivy (CI/CD)

### 2.1 Vulnérabilités détectées dans les dépendances npm

Trivy scanne les `package-lock.json` de chaque service (mode `fs`, severity `CRITICAL` et `HIGH`).

| Catégorie | Origine typique | Exemples dans l'écosystème NestJS/Node |
|---|---|---|
| **CRITICAL** | Dépendances transitives (ex: `swagger-ui-express`, `amqplib`) | Prototype Pollution, RCE via désérialisation |
| **HIGH** | Dépendances directes obsolètes | ReDoS dans `class-validator`, SSRF dans `axios`, vulnérabilités cryptographiques |

> **Résultat actuel** : Le job CI `security-scan` passe sans bloquer (severity CRITICAL/HIGH remontée en table mais pas en exit code 1). Les images `node:22-alpine` sont récentes ce qui limite l'exposition.

**Action immédiate** : Configurer Trivy avec `--exit-code 1` pour bloquer la pipeline en cas de vulnérabilité CRITICAL non corrigée.

### 2.2 Problèmes de configuration identifiés par Trivy

| Fichier | Problème | Sévérité |
|---|---|---|
| Tous les `Dockerfile` | Pas de directive `USER` → conteneur s'exécute en **root** | HIGH |
| Tous les `Dockerfile` | `npm install` au lieu de `npm ci` → builds non déterministes | MEDIUM |
| Tous les `Dockerfile` | CMD `start:dev` → mode développement (watcher, source maps) en prod | HIGH |
| `k8s/01-secrets.yaml` | `stringData` en clair dans un fichier versionné sur Git | CRITICAL |

---

## 3. Analyse OWASP Top 10 (2021) — Collector.shop V1

### A01 — Broken Access Control (Contrôle d'accès défaillant)

**Constaté :**
- La route `PATCH /api/catalog/items/:id/price` (changement de prix) n'est **pas protégée par JWT** côté catalog-service. N'importe qui peut modifier un prix sans être authentifié.
- Les appels inter-services (orders → catalog via HTTP interne) ne portent pas de token : si un attaquant accède au réseau interne K8s, il peut appeler catalog directement sans authentification.
- Pas de **Network Policies** K8s : tous les pods peuvent se joindre librement.

**Risque** : Manipulation des prix, accès non autorisé aux données.

**Remédiation** :
```
Court terme  : Ajouter @UseGuards(JwtAuthGuard) sur PATCH :id/price
Moyen terme  : Network Policies K8s (deny-all par défaut, allow par namespace)
Long terme   : Service mesh (Istio/Linkerd) pour mTLS inter-services
```

---

### A02 — Cryptographic Failures (Défaillances cryptographiques)

**Constaté :**
- Le `JWT_SECRET` (`CollectorJwtS3cr3tK3y2026!`) est stocké en clair dans `k8s/01-secrets.yaml`, **commité sur Git**. Toute personne ayant accès au repo peut forger des tokens JWT valides.
- Pas de **rotation** du JWT_SECRET ni de mécanisme de révocation des tokens.
- Pas de **refresh token** : les tokens ont une durée de vie de 7 jours sans possibilité de les invalider avant expiration.
- Communication inter-services en HTTP plain (non TLS) dans K8s.

**Risque** : Compromission de l'ensemble de l'authentification, usurpation d'identité.

**Remédiation** :
```
Court terme  : Migrer vers Sealed Secrets (kubeseal) ou External Secrets Operator
               → le JWT_SECRET ne doit JAMAIS apparaître en clair dans Git
Moyen terme  : Implémenter un refresh token (Redis pour la liste noire)
               Passer les communications inter-services en HTTPS (mTLS)
Long terme   : Déléguer l'auth à Keycloak (OIDC) pour rotation automatique des clés
```

---

### A03 — Injection

**Constaté :**
- TypeORM avec `synchronize: true` en production → les migrations sont appliquées automatiquement au démarrage. Un changement d'entité peut corrompre la base de données.
- `class-validator` protège les DTOs d'entrée (injection SQL via ORM paramétré).
- Pas de **Content Security Policy** (CSP) ni de headers HTTP de sécurité (`helmet`).

**Risque** : Corruption de BDD, XSS via absence de CSP.

**Remédiation** :
```
Court terme  : Désactiver synchronize: true, utiliser TypeORM migrations explicites
               Ajouter helmet middleware dans chaque service NestJS
Moyen terme  : Activer CSP côté frontend + validation côté serveur renforcée
```

---

### A05 — Security Misconfiguration (Mauvaise configuration de sécurité)

**Constaté :**

| Problème | Détail |
|---|---|
| **Dockerfile — mode dev** | `CMD ["npm", "run", "start:dev"]` → hot-reload, source maps, variables de débogage exposées |
| **Dockerfile — root user** | Aucune directive `USER` → processus Node tourne en `root` dans le conteneur |
| **Dockerfile — npm install** | Builds non déterministes, risque de résolution de versions non vérifiées |
| **RabbitMQ UI exposée** | Port `31672` (NodePort K8s) et `15672` (Docker Compose) accessibles sans restriction réseau |
| **Adminer exposé** | Port `8080` sans authentification supplémentaire (accès direct à toutes les BDD) |
| **CORS** | CORS activé mais sans restriction d'origine (`origin: '*'`) |
| **TypeORM synchronize** | `synchronize: true` → risque de migration involontaire en production |

**Remédiation :**
```
Court terme  : Modifier les Dockerfiles (USER node, npm ci, start:prod)
               Restreindre le CORS aux origines légitimes (domaine Collector.shop)
               Supprimer Adminer de la stack de production
Moyen terme  : Désactiver l'UI RabbitMQ en production (ou la restreindre par IP)
               Ajouter un securityContext dans les manifests K8s (runAsNonRoot: true)
```

---

### A07 — Identification and Authentication Failures (Défaillances d'authentification)

**Constaté :**
- **Aucun rate limiting** sur les endpoints d'authentification (`POST /api/auth/login`, `POST /api/auth/register`). Risque de brute force.
- **Aucun verrouillage de compte** après N tentatives échouées.
- Le mot de passe admin par défaut (`Admin123!`) est documenté dans le `.env.example` et dans les commentaires du CI — risque si non changé en production.
- **Pas de refresh token** : impossible de révoquer une session avant expiration (7 jours).

**Risque** : Brute force sur les comptes, sessions non révocables.

**Remédiation :**
```
Court terme  : Ajouter @nestjs/throttler (rate limiting) : 5 tentatives / 15 min par IP
               sur /api/auth/login
Moyen terme  : Implémenter le verrouillage de compte temporaire
               Forcer le changement du mot de passe admin au premier démarrage
Long terme   : Intégrer Keycloak pour bénéficier de MFA, SSO, rotation de tokens
```

---

### A09 — Security Logging and Monitoring Failures (Défaillances de journalisation)

**Constaté :**
- Les logs JSON structurés sont en place (format Loki-compatible), c'est une bonne base.
- Mais **aucune alerte** n'est configurée sur les événements suspects (ex: 10 échecs de login en 1 min, accès admin hors horaires, appels à `seed-admin`).
- Les logs d'erreurs d'authentification (`UnauthorizedException`) sont loggés mais sans corrélation.
- Pas de **trace distribuée** (pas de correlation ID entre les appels orders → catalog).

**Remédiation :**
```
Court terme  : Ajouter un corrélation ID (X-Request-ID) propagé entre les services
               Alertes Grafana sur : taux d'erreur 401 > seuil, appels /seed-admin
Moyen terme  : Intégrer Tempo (traces distribuées) dans la stack Loki/Grafana
Long terme   : SIEM (ex: Grafana Cloud avec alerting avancé, ou OpenTelemetry complet)
```

---

## 4. Plan de remédiation priorisé

### Matrice de priorité

| Priorité | Vulnérabilité | Impact | Effort | Échéance |
|---|---|---|---|---|
| 🔴 **P1** | Aucun rate limiting sur /auth/login | CRITIQUE | Faible | Immédiat |
| 🔴 **P1** | PATCH :id/price sans authentification | CRITIQUE | Faible | Immédiat |
| 🔴 **P1** | Dockerfile en mode `start:dev` + root | ÉLEVÉ | Faible | Immédiat |
| 🟠 **P2** | `synchronize: true` TypeORM en prod | ÉLEVÉ | Moyen | Court terme |
| 🟠 **P2** | Pas de rotation / révocation JWT | ÉLEVÉ | Moyen | Court terme |
| 🟠 **P2** | Pas de Network Policies K8s | ÉLEVÉ | Moyen | Court terme |
| 🟠 **P2** | CORS sans restriction d'origine | MOYEN | Faible | Court terme |
| 🟠 **P2** | Helm/helmet middleware absent | MOYEN | Faible | Court terme |
| 🟡 **P3** | Communications inter-services HTTP | MOYEN | Élevé | Moyen terme |
| 🟡 **P3** | Pas de corrélation ID / traces distribuées | FAIBLE | Moyen | Moyen terme |
| 🟡 **P3** | RabbitMQ UI / Adminer exposés | MOYEN | Faible | Moyen terme |
| 🟢 **P4** | Délégation auth à Keycloak (OIDC) | ÉLEVÉ | Très élevé | Long terme |
| 🟢 **P4** | Service mesh mTLS (Istio/Linkerd) | ÉLEVÉ | Très élevé | Long terme |
| 🟢 **P4** | SIEM / OpenTelemetry complet | MOYEN | Élevé | Long terme |

---

### Détail des actions P1 — Immédiat (avant toute mise en production)

#### Action P1-A : Sécuriser les secrets K8s (Sealed Secrets)

```bash
# Installer kubeseal
helm install sealed-secrets \
  sealed-secrets/sealed-secrets \
  --namespace kube-system

# Chiffrer le secret JWT
kubectl create secret generic app-secrets \
  --from-literal=JWT_SECRET="$(openssl rand -hex 32)" \
  --dry-run=client -o yaml | \
  kubeseal --format yaml > k8s/01-secrets-sealed.yaml

# Le fichier sealed est safe à committer (chiffré avec la clé du cluster)
```

#### Action P1-B : Rate limiting sur l'authentification

```typescript
// auth-service/src/app.module.ts
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 900000, limit: 5 }]), // 5 req / 15 min
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
```

#### Action P1-C : Corriger les Dockerfiles

```dockerfile
FROM node:22-alpine
WORKDIR /usr/src/app
COPY package*.json ./
RUN npm ci --only=production        # déterministe + prod uniquement
COPY . .
RUN npm run build
USER node                           # ne plus tourner en root
EXPOSE 3004
CMD ["node", "dist/main"]           # start:prod, pas start:dev
```

#### Action P1-D : Protéger la route de changement de prix

```typescript
// catalog-service/src/catalog.controller.ts
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)            // Ajouter ce guard
@Patch(':id/price')
updatePrice(@Param('id') id: string, @Body('price') newPrice: number) {
  return this.catalogService.updatePrice(id, newPrice);
}
```

---

## 5. Résultats des tests de performance (k6 — scénario spike)

> Source : exécution manuelle `k6 run -e SCENARIO=spike load-tests/k6-collector.js`  
> Scénario spike : montée brutale jusqu'à **100 VUs**, 5 stages sur 2 min 20 s (simulation pic de trafic).

### 5.1 Résultats globaux

| Métrique | Résultat | Seuil k6 | Statut |
|---|---|---|---|
| **Requêtes totales** | 14 929 | — | Référence |
| **Itérations complètes** | 8 054 | — | Référence |
| **Taux d'erreur HTTP** | **0,00 %** | < 5 % | ✅ |
| **Checks passés** | **100,00 %** | — | ✅ |
| **Latence moyenne** | 18 ms | — | ✅ |
| **Latence p50** | 10 ms | — | ✅ |
| **Latence p90** | 41 ms | — | ✅ |
| **Latence p95** | **65 ms** | < 2 000 ms | ✅ |
| **Latence max** | 188 ms | — | ✅ |
| **Utilisateurs de test créés** | 20 / 20 | — | ✅ |

### 5.2 Analyse de sécurité des performances

**Points positifs :**
- **Zéro erreur HTTP sous 100 VUs simultanés** — la stack résiste au pic de charge (spike).
- Le p95 à 65 ms est excellent (seuil toléré à 2 000 ms), avec un max à 188 ms même au pic.
- L'architecture microservices absorbe la charge sans dégradation visible.

**Risque identifié — lien avec la sécurité :**
- L'**absence de rate limiting** sur `/api/auth/login` signifie que les 100 VUs du spike pourraient tous cibler l'authentification sans aucune limitation. Un attaquant peut lancer une attaque par brute force ou DoS applicatif à ce même niveau de charge — l'application répondra sans se protéger.
- À 14 929 requêtes en 2 min 20 s, le débit moyen est de **~106 req/s**. Sans throttle, une attaque ciblée sur `/auth/login` à ce débit consommerait autant de ressources BDD que le trafic légitime.

**Préconisation :** Relancer le scénario spike **après** l'implémentation du rate limiting (`@nestjs/throttler`) pour valider que les tentatives excessives par IP sont bloquées avec HTTP 429 sans impacter les utilisateurs légitimes.

---

## 6. Synthèse — Niveau de maturité sécurité V1

```
Domaine                      | V1 actuelle | Cible V2
─────────────────────────────────────────────────────
Transport (HTTPS/TLS)        | ████████░░  | ██████████
Authentification / JWT       | ██████░░░░  | █████████░
Gestion des secrets          | ████░░░░░░  | █████████░
Contrôle d'accès             | ██████░░░░  | █████████░
Sécurité des conteneurs      | ████░░░░░░  | ████████░░
Journalisation / Alertes     | ██████░░░░  | ████████░░
Scan de vulnérabilités       | ████████░░  | ██████████
Communication inter-services | ████░░░░░░  | ████████░░
```

**Score global V1 : 6/10** — Base solide (HTTPS, JWT, Trivy, tests), mais exposition critique sur la gestion des secrets et l'absence de rate limiting avant mise en production réelle.

---

*Analyse basée sur : Trivy CI scan, OWASP Top 10 (2021), revue de code source, résultats k6.*
