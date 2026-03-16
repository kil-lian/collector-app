# Tests de charge — Collector.shop

Outil : **k6** (Grafana Labs) — scripts JavaScript, métriques natives Grafana.

## Prérequis

Installer k6 sur Windows :
```powershell
winget install k6 --source winget
```

Vérifier :
```powershell
k6 version
```

## Lancer un test (Minikube)

> Minikube doit tourner avec `minikube tunnel` actif dans un terminal admin.

```powershell
# Scénario smoke (1 VU, 1 min) — vérification rapide
k6 run -e SCENARIO=smoke load-tests/k6-collector.js

# Scénario load (20 VU, 5 min) — charge normale
k6 run -e SCENARIO=load load-tests/k6-collector.js

# Scénario stress (50 VU, 10 min) — charge élevée
k6 run -e SCENARIO=stress load-tests/k6-collector.js

# Scénario spike (pic à 100 VU) — résistance aux pics
k6 run -e SCENARIO=spike load-tests/k6-collector.js
```

## Scénarios disponibles

| Scénario | VUs max | Durée   | Objectif |
|---|---|---|---|
| `smoke`  | 1       | 1 min   | Vérifier que les endpoints répondent |
| `load`   | 20      | 5 min   | Simuler une charge normale |
| `stress` | 50      | 10 min  | Trouver les limites du système |
| `spike`  | 100     | ~2 min  | Simuler un pic de trafic brutal |

## Ce que le test couvre

| Étape | Endpoint | Vérifié |
|---|---|---|
| Inscription | `POST /api/auth/register` | Status 201, token présent |
| Connexion | `POST /api/auth/login` | Status 200, token présent |
| Profil | `GET /api/auth/me` | Status 200, email présent |
| Liste catalogue | `GET /api/catalog/items` | Status 200, tableau JSON |
| Créer un item | `POST /api/catalog/items` | Status 201 |
| Notifications | `GET /api/notifications` | Status 200 |

## Seuils (thresholds)

Le test échoue automatiquement si :
- `p(95)` des requêtes > **2 000 ms**
- Taux d'erreur > **5%**
- `p(95)` catalog > **1 000 ms**
- `p(95)` auth > **1 500 ms**

## Résultats

Le rapport JSON est sauvegardé dans `load-tests/results/summary.json` après chaque run.

## Voir les métriques dans Grafana

Lancer le test avec export vers Prometheus (si Pushgateway est activé) :
```powershell
k6 run \
  -e SCENARIO=load \
  --out experimental-prometheus-rw=http://$(minikube ip):9091 \
  load-tests/k6-collector.js
```

Ou simplement lire les résultats dans le terminal — k6 affiche un résumé complet à la fin.
