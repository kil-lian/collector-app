# Tests d'API Collector.shop

Suite de tests HTTP contre les services (auth, catalog, notifications).

## En local

1. Démarrer la stack : `docker compose up -d` (à la racine du repo).
2. Attendre que les services soient prêts (~30 s).
3. Lancer les tests : `node run.mjs` ou `npm test` depuis ce dossier.

Variables optionnelles : `AUTH_URL`, `CATALOG_URL`, `NOTIFICATIONS_URL` (défaut localhost:3004, 3001, 3003).

## Dans le pipeline CI

Le job **API Tests** (`.github/workflows/ci.yml`) crée un `.env` de test, lance la stack avec Docker Compose, attend que les services répondent, exécute `node run.mjs`, puis arrête la stack.
