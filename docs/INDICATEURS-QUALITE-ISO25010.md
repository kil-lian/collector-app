# Indicateurs qualité logicielle — Collector.shop (ISO 25010)

> **Référentiel** : ISO 25010 — Modèle de qualité du produit logiciel.  
> **Objectif** : Définir 4 indicateurs mesurables permettant d'évaluer la conformité aux exigences de qualité et de prévenir l'accumulation de dette technique.

---

## Indicateur 1 — Taux de couverture de tests (Maintenabilité / Testabilité)

**Caractéristique ISO 25010** : Maintenabilité → Testabilité

**Définition**  
Pourcentage de lignes, branches et fonctions du code source couvertes par les tests automatisés (unitaires + intégration).

**Mesure**
```
Couverture = (lignes testées / lignes totales) × 100
```

| Seuil | Statut |
|---|---|
| ≥ 80 % | ✅ Conforme — pipeline CI/CD passe |
| 60–79 % | ⚠️ Avertissement — dette technique en hausse |
| < 60 % | 🔴 Bloquant — push rejeté (hook pre-push husky) |

**Outil de mesure** : Jest (`--coverage`) + `coverageThreshold` dans `package.json`  
**Fréquence** : À chaque commit (CI/CD) et à chaque `git push` (hook pre-push)

**Résultats actuels sur Collector.shop V1**

| Service | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| auth-service | 97 % | 94 % | 97 % | 98 % |
| catalog-service | 90 % | 90 % | 88 % | 91 % |
| orders-service | 87 % | 90 % | 88 % | 89 % |
| notifications-service | 100 % | 88 % | 100 % | 100 % |

**Lien dette technique**  
Un taux de couverture en baisse signale que le code évolue sans tests associés. Sans ce garde-fou, les régressions s'accumulent silencieusement : chaque nouvelle fonctionnalité fragilise les existantes. Le seuil à 80 % avec blocage CI force l'équipe à maintenir un filet de sécurité minimum, rendant les refactorings futurs plus sûrs et moins coûteux.

---

## Indicateur 2 — Latence p95 des APIs (Performance / Efficacité temporelle)

**Caractéristique ISO 25010** : Efficacité de la performance → Comportement temporel

**Définition**  
95e percentile du temps de réponse des endpoints critiques sous charge représentative. Signifie que 95 % des utilisateurs obtiennent une réponse en moins de ce délai.

**Mesure**  
Collectée via k6 (tests de charge) et Prometheus / Grafana (en production).

| Endpoint | Seuil p95 acceptable | Résultat V1 (spike 100 VUs) |
|---|---|---|
| `POST /api/auth/login` | < 500 ms | **93 ms** ✅ |
| `GET /api/catalog/items` | < 300 ms | **65 ms** ✅ |
| `POST /api/orders` | < 800 ms | **65 ms** ✅ |
| Global toutes routes | < 2 000 ms | **65 ms** ✅ |

**Outil de mesure** : k6 (CI/CD `workflow_dispatch`) + métriques Prometheus scraped par Grafana  
**Fréquence** : Tests de charge manuels (avant chaque release) + monitoring continu Grafana

**Lien dette technique**  
Une dégradation du p95 au fil des releases révèle l'accumulation de requêtes N+1, d'index manquants, ou d'algorithmes inefficaces. Suivre ce KPI release par release permet de détecter une régression de performance avant qu'elle n'atteigne les utilisateurs. Sans ce suivi, la dette de performance s'installe progressivement et devient coûteuse à corriger.

---

## Indicateur 3 — Taux d'erreur HTTP en production (Fiabilité / Tolérance aux pannes)

**Caractéristique ISO 25010** : Fiabilité → Maturité + Tolérance aux pannes

**Définition**  
Proportion de requêtes HTTP retournant une erreur 5xx (erreur serveur non maîtrisée) sur le total des requêtes, mesurée sur une fenêtre glissante de 5 minutes.

**Mesure**
```
Taux d'erreur = (requêtes 5xx / total requêtes) × 100
```

| Seuil | Statut |
|---|---|
| < 0,1 % | ✅ Nominal |
| 0,1–1 % | ⚠️ Investigation requise |
| > 1 % | 🔴 Incident — alerte Grafana déclenchée |

**Outil de mesure** : `HttpLoggerInterceptor` (log `status` de chaque requête) → Loki → Grafana  
**Requête LogQL de référence** :
```logql
rate({service="catalog-service"} | json | status >= 500 [5m])
/ rate({service="catalog-service"} | json [5m]) * 100
```
**Fréquence** : Monitoring continu en production

**Résultats V1** : 0,00 % lors du test spike (14 929 requêtes, 100 VUs, zéro erreur 5xx)

**Lien dette technique**  
Un taux d'erreur croissant traduit une instabilité applicative : exceptions non gérées, timeouts inter-services, saturation de base de données. Ignorer cet indicateur conduit à l'accumulation de bugs masqués et à une perte de confiance des utilisateurs. Un seuil d'alerte à 1 % force une correction immédiate avant que la dette de qualité ne se transforme en incident de production.

---

## Indicateur 4 — Nombre de vulnérabilités CRITICAL/HIGH non corrigées (Sécurité / Confidentialité)

**Caractéristique ISO 25010** : Sécurité → Confidentialité + Intégrité

**Définition**  
Nombre de vulnérabilités de sévérité CRITICAL ou HIGH identifiées par le scan Trivy dans les dépendances des services, non corrigées depuis plus de 30 jours.

**Mesure**  
Résultats du job `security-scan` dans la CI GitHub Actions (Trivy fs scan sur chaque service).

| Seuil | Statut |
|---|---|
| 0 CRITICAL | ✅ Conforme |
| 1+ CRITICAL non corrigée > 7 jours | 🔴 Bloquant — non déployable |
| HIGH non corrigée > 30 jours | ⚠️ Plan de remédiation obligatoire |

**Outil de mesure** : Trivy (job `security-scan` en CI, à chaque push sur `main` et `feature/*`)  
**Fréquence** : À chaque push CI/CD

**Axes d'amélioration identifiés**  
- Configurer Trivy avec `--exit-code 1` pour bloquer la pipeline automatiquement (actuellement en mode rapport uniquement)
- Planifier des mises à jour hebdomadaires des dépendances (`npm audit fix`)
- Activer `dependabot` sur le dépôt GitHub pour les correctifs automatiques

**Lien dette technique**  
Chaque vulnérabilité non corrigée est une dette de sécurité dont le coût augmente avec le temps : les correctifs deviennent plus complexes si les versions évoluent, et l'exposition au risque s'étend. En forçant la correction dans un délai défini, on évite l'effet « fenêtre brisée » où une vulnérabilité non traitée en invite d'autres.

---

## Tableau de bord synthèse

| # | Indicateur | Caractéristique ISO 25010 | Outil | Seuil critique | Valeur V1 |
|---|---|---|---|---|---|
| 1 | Taux de couverture de tests | Maintenabilité / Testabilité | Jest `--coverage` | ≥ 80 % | **90–97 %** ✅ |
| 2 | Latence p95 des APIs | Performance / Efficacité temporelle | k6 + Prometheus/Grafana | < 2 000 ms | **65 ms** ✅ |
| 3 | Taux d'erreur HTTP 5xx | Fiabilité / Tolérance aux pannes | Loki + Grafana (LogQL) | < 1 % | **0,00 %** ✅ |
| 4 | Vulnérabilités CRITICAL non corrigées | Sécurité / Confidentialité | Trivy (CI/CD) | 0 CRITICAL | **0** ✅ |

---

*Référentiel : ISO/IEC 25010:2011 — Systems and software Quality Requirements and Evaluation (SQuaRE).*
