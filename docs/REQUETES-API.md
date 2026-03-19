# Requêtes API – Collector.shop

Document de référence pour appeler les API via URL (navigateur, curl, Postman, etc.).

---

## Base URL

| Environnement        | URL                      | Note                                    |
|---------------------|--------------------------|-----------------------------------------|
| **Caddy (Docker)**  | `https://localhost`      | Reverse proxy vers tous les services    |
| **Services directs**| Voir tableau ci-dessous  | Pour tests ou endpoints non proxyfiés    |

### Ports des services (sans Caddy)

| Service           | Port | Base URL            |
|-------------------|------|---------------------|
| catalog-service   | 3001 | `http://localhost:3001` |
| orders-service    | 3002 | `http://localhost:3002` |
| notifications-service | 3003 | `http://localhost:3003` |
| auth-service      | 3004 | `http://localhost:3004` |

> **Important** : `/metrics` (Prometheus) n'est exposé que sur le catalog-service (port 3001), pas via Caddy.

---

## 1. Auth (`/api/auth`)

| Méthode | Endpoint | Auth | Description |
|---------|----------|------|-------------|
| POST | `/api/auth/register` | Non | Inscription utilisateur |
| POST | `/api/auth/login` | Non | Connexion (retourne JWT) |
| GET | `/api/auth/me` | Bearer JWT | Profil utilisateur connecté |
| POST | `/api/auth/seed-admin` | ADMIN_SECRET | Créer ou promouvoir un admin |

### Exemples

**Inscription**
```http
POST https://localhost/api/auth/register
Content-Type: application/json

{
  "email": "user@collector.com",
  "password": "SecurePwd123!"
}
```

**Connexion**
```http
POST https://localhost/api/auth/login
Content-Type: application/json

{
  "email": "user@collector.com",
  "password": "SecurePwd123!"
}
```
→ Réponse : `{ "access_token": "...", "user": { "id", "email", "role" } }`

**Profil (avec JWT)**
```http
GET https://localhost/api/auth/me
Authorization: Bearer <VOTRE_JWT>
```

**Seed admin** (créer un admin)
```http
POST https://localhost/api/auth/seed-admin
Content-Type: application/json

{
  "adminSecret": "CollectorAdminS33dK3y2026!",
  "email": "admin@collector.com",
  "password": "Admin123!"
}
```

---

## 2. Catalog (`/api/catalog/items`)

| Méthode | Endpoint | Auth | Description |
|---------|----------|------|-------------|
| GET | `/api/catalog/items` | Non | Lister les annonces |
| GET | `/api/catalog/items?status=ACTIVE` | Non | Filtrer par statut |
| GET | `/api/catalog/items/:id` | Non | Détail d'une annonce |
| POST | `/api/catalog/items` | Bearer JWT | Créer une annonce |
| PATCH | `/api/catalog/items/:id/status` | Bearer JWT (ADMIN) | Modérer le statut |
| PATCH | `/api/catalog/items/:id/price` | Non* | Modifier le prix |

\* Le PATCH price peut accepter un JWT selon l'implémentation ; les tests l'utilisent avec JWT.

### Query params pour GET /items

| Param | Valeurs | Défaut |
|-------|---------|--------|
| `status` | `ACTIVE`, `PENDING`, `REFUSED`, `SOLD`, `ALL` | `ACTIVE` |

### Exemples

**Lister les annonces actives**
```http
GET https://localhost/api/catalog/items
```
ou avec filtre :
```http
GET https://localhost/api/catalog/items?status=ALL
```

**Détail d'une annonce**
```http
GET https://localhost/api/catalog/items/<UUID>
```

**Créer une annonce**
```http
POST https://localhost/api/catalog/items
Authorization: Bearer <VOTRE_JWT>
Content-Type: application/json

{
  "title": "Figurine Star Wars édition limitée",
  "description": "État neuf, boîte d'origine, édition 1983. Minimum 10 caractères.",
  "price": 150.5,
  "photos": ["https://example.com/photo1.jpg"]
}
```

**Modérer le statut (admin)**
```http
PATCH https://localhost/api/catalog/items/<UUID>/status
Authorization: Bearer <JWT_ADMIN>
Content-Type: application/json

{
  "status": "ACTIVE"
}
```
Valeurs possibles : `ACTIVE`, `PENDING`, `REFUSED`, `SOLD`.

**Modifier le prix**
```http
PATCH https://localhost/api/catalog/items/<UUID>/price
Content-Type: application/json

{
  "price": 95
}
```

---

## 3. Orders (`/api/orders`)

| Méthode | Endpoint | Auth | Description |
|---------|----------|------|-------------|
| POST | `/api/orders` | Bearer JWT | Créer une commande |
| POST | `/api/orders/:id/escrow` | Bearer JWT | Paiement séquestre |
| GET | `/api/orders/me` | Bearer JWT | Mes commandes |

### Exemples

**Créer une commande**
```http
POST https://localhost/api/orders
Authorization: Bearer <VOTRE_JWT>
Content-Type: application/json

{
  "itemId": "<UUID_ARTICLE>"
}
```
→ Commission 5 % appliquée automatiquement.

**Paiement séquestre (escrow)**
```http
POST https://localhost/api/orders/<UUID_COMMANDE>/escrow
Authorization: Bearer <VOTRE_JWT>
```

**Mes commandes**
```http
GET https://localhost/api/orders/me
Authorization: Bearer <VOTRE_JWT>
```

---

## 4. Notifications (`/api/notifications`)

| Méthode | Endpoint | Auth | Description |
|---------|----------|------|-------------|
| GET | `/api/notifications` | Non | 50 dernières notifications |

### Exemple

```http
GET https://localhost/api/notifications
```

---

## 5. Observabilité (Prometheus)

| Méthode | Endpoint | Auth | Description |
|---------|----------|------|-------------|
| GET | `/metrics` | Non | Métriques Prometheus du catalog-service |

> **Attention** : Cet endpoint n'est pas exposé via Caddy. Utiliser l'accès direct au service :

```http
GET http://localhost:3001/metrics
```

---

## Exemples curl (PowerShell / CMD)

Les guillemets et échappements peuvent différer selon l'environnement. Exemples pour PowerShell :

```powershell
# Connexion
$body = '{"email":"user@collector.com","password":"SecurePwd123!"}'
$r = Invoke-RestMethod -Uri "https://localhost/api/auth/login" -Method POST -Body $body -ContentType "application/json"
$token = $r.access_token

# Lister les annonces
Invoke-RestMethod -Uri "https://localhost/api/catalog/items" -Headers @{Authorization="Bearer $token"}

# Mes commandes
Invoke-RestMethod -Uri "https://localhost/api/orders/me" -Headers @{Authorization="Bearer $token"}
```

### Avec curl (Git Bash / WSL)

```bash
# Connexion
TOKEN=$(curl -s -X POST https://localhost/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"user@collector.com","password":"SecurePwd123!"}' \
  | jq -r '.access_token')

# Lister les annonces
curl -s https://localhost/api/catalog/items | jq

# Avec JWT
curl -s -H "Authorization: Bearer $TOKEN" https://localhost/api/auth/me | jq
```

---

## Swagger (documentation interactive)

Chaque service expose sa doc Swagger sur `/api/docs` :

| Service | URL Swagger |
|---------|-------------|
| auth | `http://localhost:3004/api/docs` |
| catalog | `http://localhost:3001/api/docs` |
| orders | `http://localhost:3002/api/docs` |

> Via Caddy, seul le service ciblé par la route est atteignable ; Swagger n'est pas agrégé. Utiliser les URLs directes ci-dessus pour la doc.

---

## Variables d'environnement (pour api-tests)

```env
AUTH_URL=https://localhost
CATALOG_URL=https://localhost
ORDERS_URL=https://localhost
NOTIFICATIONS_URL=https://localhost
ADMIN_DEFAULT_EMAIL=admin@collector.com
ADMIN_DEFAULT_PASSWORD=Admin123!
```

Pour appeler les services en direct (sans Caddy) :
```env
AUTH_URL=http://localhost:3004
CATALOG_URL=http://localhost:3001
ORDERS_URL=http://localhost:3002
NOTIFICATIONS_URL=http://localhost:3003
```
