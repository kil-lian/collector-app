# Cartographie des compétences et plan de formation — Collector.shop

> **Contexte** : Équipe IT constituée à la suite de la levée de fonds. 1 Lead Developer + 2 développeurs confirmés (5 ans d'expérience). Nouvelles embauches envisagées.

---

## 1. Composition de l'équipe et profils

| Rôle | Profil | Nb |
|---|---|---|
| **Lead Developer** | Architecture microservices, CI/CD, DevSecOps, référent technique | 1 |
| **Développeur confirmé** | Développement backend (NestJS, TypeORM, API REST) | 2 |
| **Développeur frontend** | React, intégration API, UX | *(recrutement prévu)* |
| **DevOps / SRE** | Kubernetes, monitoring, sécurité infra | *(recrutement prévu)* |

---

## 2. Cartographie des compétences nécessaires au projet

### 2.1 Développement applicatif

| Compétence | Lead Dev | Dev confirmé | Niveau requis |
|---|---|---|---|
| NestJS (modules, guards, interceptors) | ✅ Maîtrise | ✅ Opérationnel | Élevé |
| TypeORM + PostgreSQL | ✅ Maîtrise | ✅ Opérationnel | Élevé |
| Architecture microservices | ✅ Maîtrise | ⚠️ Notions | Élevé |
| Communication asynchrone (RabbitMQ) | ✅ Maîtrise | ⚠️ Notions | Élevé |
| React + Vite (frontend) | ⚠️ Notions | ⚠️ Notions | Moyen |
| Tests unitaires / intégration (Jest) | ✅ Maîtrise | ⚠️ Notions | Élevé |
| Tests de charge (k6) | ✅ Maîtrise | ❌ Absent | Moyen |

### 2.2 DevOps et déploiement

| Compétence | Lead Dev | Dev confirmé | Niveau requis |
|---|---|---|---|
| Docker / Docker Compose | ✅ Maîtrise | ✅ Opérationnel | Élevé |
| Kubernetes (manifests, Ingress, PVC) | ✅ Maîtrise | ⚠️ Notions | Élevé |
| GitHub Actions (CI/CD) | ✅ Maîtrise | ⚠️ Notions | Élevé |
| Helm (déploiement de charts) | ✅ Maîtrise | ❌ Absent | Moyen |
| Monitoring (Grafana, Loki, Prometheus) | ✅ Maîtrise | ❌ Absent | Moyen |

### 2.3 Sécurité

| Compétence | Lead Dev | Dev confirmé | Niveau requis |
|---|---|---|---|
| Authentification JWT / OAuth2 | ✅ Maîtrise | ⚠️ Notions | Élevé |
| Gestion des secrets (K8s, Sealed Secrets) | ✅ Maîtrise | ❌ Absent | Élevé |
| Scan de vulnérabilités (Trivy, OWASP) | ✅ Maîtrise | ❌ Absent | Moyen |
| HTTPS / TLS / cert-manager | ✅ Maîtrise | ❌ Absent | Élevé |
| Sécurité applicative (rate limiting, CORS, headers) | ⚠️ Notions | ❌ Absent | Élevé |
| Keycloak / OIDC | ❌ Absent | ❌ Absent | Moyen (V2) |

**Légende** : ✅ Maîtrise — ⚠️ Notions — ❌ Absent

---

## 3. Expertises techniques à acquérir (gaps identifiés)

| Domaine | Gap | Criticité | Concerne |
|---|---|---|---|
| **Sécurité applicative** | Rate limiting, headers de sécurité (helmet), gestion des secrets en production (Sealed Secrets / Vault) | 🔴 Critique | Toute l'équipe |
| **Kubernetes avancé** | Network Policies, RBAC K8s, Security Context (non-root), Resource Limits | 🔴 Critique | Dev confirmés |
| **Tests** | Tests d'intégration, tests de charge (k6), coverage enforcement | 🟠 Élevé | Dev confirmés |
| **Keycloak / OIDC** | Délégation de l'authentification, gestion des tokens, SSO | 🟠 Élevé | Lead Dev + Dev |
| **Observabilité** | LogQL (Grafana), alerting, traces distribuées (OpenTelemetry) | 🟡 Moyen | Lead Dev + futur SRE |
| **Frontend** | React avancé, tests E2E (Playwright/Cypress) | 🟡 Moyen | Futur Dev frontend |

---

## 4. Action de formation proposée

### Formation : Sécurité des applications cloud-native (DevSecOps)

**Justification**  
La sécurité est l'exigence de premier plan sur Collector.shop (transactions financières, données personnelles). L'analyse de la V1 révèle des lacunes critiques communes à toute l'équipe : absence de rate limiting, gestion des secrets insuffisante en production, méconnaissance des Network Policies K8s. Ces lacunes figurent parmi les risques P1 du plan de remédiation.

**Contenu**

| Module | Thèmes | Durée |
|---|---|---|
| **1 — Sécurité applicative NestJS** | Helmet, rate limiting (`@nestjs/throttler`), validation des entrées, CORS restreint, gestion des erreurs sans fuite d'information | 1 jour |
| **2 — Gestion des secrets en production** | Sealed Secrets (kubeseal), HashiCorp Vault basics, External Secrets Operator, rotation des credentials | 1 jour |
| **3 — Sécurité Kubernetes** | Network Policies (deny-all par défaut), Security Context (runAsNonRoot, readOnlyRootFilesystem), RBAC K8s, Resource Limits | 1 jour |
| **4 — Identité et authentification avancée** | Keycloak (OIDC, OAuth2), refresh tokens, révocation de sessions, MFA | 1 jour |

**Format** : Formation interne animée par le Lead Developer (modules 1 et 2) + formation externe certifiante (modules 3 et 4)  
**Durée totale** : 4 jours  
**Public cible** : 2 développeurs confirmés + Lead Developer (modules 3 et 4)  
**Période recommandée** : Avant le démarrage du développement de la V2

**Résultats attendus**

| Avant formation | Après formation |
|---|---|
| Secrets K8s en clair dans Git | Sealed Secrets opérationnels sur le cluster |
| Aucun rate limiting sur les APIs | Throttling configuré sur tous les endpoints sensibles |
| Network Policies absentes | Politique deny-all + allow explicite par service |
| JWT sans révocation possible | Keycloak avec refresh tokens et sessions révocables |

---

## 5. Plan de recrutement (compléments d'équipe)

| Profil | Priorité | Compétences clés attendues | Justification |
|---|---|---|---|
| **Développeur frontend** | 🟠 Court terme | React avancé, accessibilité (WCAG), tests E2E Playwright | Le frontend est actuellement sans tests, sans internationalisation ni accessibilité (exigences du sujet) |
| **DevOps / SRE** | 🟠 Court terme | Kubernetes production, CI/CD avancé, monitoring (Prometheus/Grafana), sécurité infra | Le Lead Developer ne peut pas assurer seul l'architecture, le développement et l'ops en V2 |
| **Développeur backend (spécialité paiement)** | 🟡 Moyen terme | PCI-DSS, intégration PSP (Stripe/Mangopay), conformité RGPD | Les transactions financières (carte bancaire, escrow) nécessitent une expertise réglementaire spécifique |

---
