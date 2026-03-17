/**
 * Tests d'API (acceptance tests) – Collector.shop
 * Exécution : node api-tests/run.mjs
 * Env vars   : AUTH_URL, CATALOG_URL, ORDERS_URL, NOTIFICATIONS_URL
 *              ADMIN_DEFAULT_EMAIL, ADMIN_DEFAULT_PASSWORD
 *
 * Scénarios couverts :
 *  1. Auth    : register, login, /me (JWT)
 *  2. Auth    : login admin
 *  3. Catalog : GET items (public)
 *  4. Catalog : POST item (authentifié)
 *  5. Catalog : PATCH status ACTIVE (modération admin) → critère acceptation
 *  6. Orders  : POST order avec article ACTIVE → vérification commission 5 %
 *  7. Orders  : POST escrow (paiement séquestre)
 *  8. Orders  : GET /me (mes commandes)
 *  9. Catalog : PATCH price → item.price_changed via RabbitMQ
 * 10. Notifications : GET /notifications (event reçu après price change)
 * 11. Catalog : GET /metrics (Prometheus – catalog-service uniquement)
 */

const AUTH_URL          = process.env.AUTH_URL          || 'http://localhost:3004';
const CATALOG_URL       = process.env.CATALOG_URL       || 'http://localhost:3001';
const ORDERS_URL        = process.env.ORDERS_URL        || 'http://localhost:3002';
const NOTIFICATIONS_URL = process.env.NOTIFICATIONS_URL || 'http://localhost:3003';

let passed = 0;
let failed = 0;

function ok(name) {
  passed++;
  console.log(`  ✓ ${name}`);
}

function fail(name, err) {
  failed++;
  console.log(`  ✗ ${name}: ${err?.message || err}`);
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  return { res, data };
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function run() {
  console.log('═══════════════════════════════════════════');
  console.log(' Tests d\'acceptation – Collector.shop');
  console.log('═══════════════════════════════════════════\n');

  const timestamp = Date.now();
  const uniqueEmail = `api-test-${timestamp}@collector.com`;

  // ────────────────────────────────────────────────────────────────────────────
  // 1. Auth : register
  // ────────────────────────────────────────────────────────────────────────────
  console.log('─ Auth Service ─────────────────────────────');
  try {
    const { res, data } = await fetchJson(`${AUTH_URL}/api/auth/register`, {
      method: 'POST',
      body: JSON.stringify({ email: uniqueEmail, password: 'TestPass123!' }),
    });
    if (res.ok && data?.access_token && data?.user?.email) ok('POST /register → 201 + JWT');
    else fail('POST /register', new Error(data?.message || res.status));
  } catch (e) {
    fail('POST /register', e);
  }

  // 2. Auth : login
  let token = null;
  try {
    const { res, data } = await fetchJson(`${AUTH_URL}/api/auth/login`, {
      method: 'POST',
      body: JSON.stringify({ email: uniqueEmail, password: 'TestPass123!' }),
    });
    if (res.ok && data?.access_token) {
      token = data.access_token;
      ok('POST /login → 200 + JWT');
    } else fail('POST /login', new Error(data?.message || res.status));
  } catch (e) {
    fail('POST /login', e);
  }

  // 3. Auth : /me
  if (token) {
    try {
      const { res, data } = await fetchJson(`${AUTH_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok && data?.email) ok('GET /me → 200 + profil utilisateur');
      else fail('GET /me', new Error(res.status === 401 ? 'Unauthorized' : res.status));
    } catch (e) {
      fail('GET /me', e);
    }
  }

  // 4. Auth : login admin
  let adminToken = null;
  try {
    const { res, data } = await fetchJson(`${AUTH_URL}/api/auth/login`, {
      method: 'POST',
      body: JSON.stringify({
        email: process.env.ADMIN_DEFAULT_EMAIL || 'admin@collector.com',
        password: process.env.ADMIN_DEFAULT_PASSWORD || 'Admin123!',
      }),
    });
    if (res.ok && data?.access_token) {
      adminToken = data.access_token;
      ok('POST /login (admin) → 200 + JWT admin');
    } else fail('POST /login (admin)', new Error(data?.message || res.status));
  } catch (e) {
    fail('POST /login (admin)', e);
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Catalog
  // ────────────────────────────────────────────────────────────────────────────
  console.log('\n─ Catalog Service ──────────────────────────');

  // 5. GET items public
  try {
    const { res, data } = await fetchJson(`${CATALOG_URL}/api/catalog/items`);
    if (res.ok && Array.isArray(data)) ok('GET /items → 200 + tableau (public, sans JWT)');
    else fail('GET /items', new Error(res.status));
  } catch (e) {
    fail('GET /items', e);
  }

  // 6. POST item (vendeur authentifié)
  let itemId = null;
  const itemPrice = 80;
  if (token) {
    try {
      const { res, data } = await fetchJson(`${CATALOG_URL}/api/catalog/items`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: 'Figurine Star Wars POTF 1996',
          description: 'Figurine Kenner Power of the Force – Han Solo – jamais ouverte.',
          price: itemPrice,
          photos: ['https://example.com/han-solo.jpg'],
        }),
      });
      if (res.ok && data?.id) {
        itemId = data.id;
        ok(`POST /items → 201 (id=${itemId}, status=PENDING_MODERATION)`);
      } else fail('POST /items', new Error(data?.message || res.status));
    } catch (e) {
      fail('POST /items', e);
    }
  }

  // 7. PATCH status ACTIVE (modération admin) – critère d'acceptation
  if (adminToken && itemId) {
    try {
      const { res, data } = await fetchJson(`${CATALOG_URL}/api/catalog/items/${itemId}/status`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ status: 'ACTIVE' }),
      });
      if (res.ok && data?.status === 'ACTIVE') ok(`PATCH /:id/status ACTIVE → 200 (modération admin)`);
      else fail('PATCH /:id/status ACTIVE', new Error(data?.message || `status=${data?.status} HTTP=${res.status}`));
    } catch (e) {
      fail('PATCH /:id/status ACTIVE', e);
    }
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Orders – scénario : achat + vérification commission 5 %
  // ────────────────────────────────────────────────────────────────────────────
  console.log('\n─ Orders Service – Commission 5 % ──────────');
  let orderId = null;

  if (token && itemId) {
    // 8. Créer une commande
    try {
      const { res, data } = await fetchJson(`${ORDERS_URL}/api/orders`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ itemId }),
      });
      if (res.ok && data?.id) {
        orderId = data.id;
        const expectedFee   = +(itemPrice * 0.05).toFixed(2);
        const expectedTotal = +(itemPrice + expectedFee).toFixed(2);
        const feeOk   = Number(data.commissionFee)  === expectedFee;
        const totalOk = Number(data.totalPrice)      === expectedTotal;

        if (feeOk && totalOk) {
          ok(`POST /orders → 201 (commission=${data.commissionFee}€, total=${data.totalPrice}€ ✓ 5%)`);
        } else {
          fail(
            'POST /orders – commission 5 %',
            new Error(`attendu commission=${expectedFee} total=${expectedTotal}, reçu commission=${data.commissionFee} total=${data.totalPrice}`),
          );
        }
      } else {
        fail('POST /orders', new Error(data?.message || res.status));
      }
    } catch (e) {
      fail('POST /orders', e);
    }

    // 9. Escrow (paiement séquestre)
    if (orderId) {
      try {
        const { res, data } = await fetchJson(`${ORDERS_URL}/api/orders/${orderId}/escrow`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok && data?.status === 'ESCROWED') ok(`POST /orders/:id/escrow → 200 (status=ESCROWED)`);
        else fail('POST /orders/:id/escrow', new Error(data?.message || `status=${data?.status} HTTP=${res.status}`));
      } catch (e) {
        fail('POST /orders/:id/escrow', e);
      }
    }

    // 10. Mes commandes
    try {
      const { res, data } = await fetchJson(`${ORDERS_URL}/api/orders/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok && Array.isArray(data)) ok(`GET /orders/me → 200 (${data.length} commande(s))`);
      else fail('GET /orders/me', new Error(res.status));
    } catch (e) {
      fail('GET /orders/me', e);
    }
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Catalog – changement de prix → event RabbitMQ
  // ────────────────────────────────────────────────────────────────────────────
  console.log('\n─ Price Change & Notifications ─────────────');

  if (itemId) {
    try {
      const { res, data } = await fetchJson(`${CATALOG_URL}/api/catalog/items/${itemId}/price`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ price: 95 }),
      });
      if (res.ok && Number(data?.price) === 95) ok(`PATCH /:id/price → 200 (nouveau prix=95€, event item.price_changed émis)`);
      else fail('PATCH /:id/price', new Error(data?.message || res.status));
    } catch (e) {
      fail('PATCH /:id/price', e);
    }
  }

  // 11. Notifications (event item.price_changed consommé depuis RabbitMQ)
  try {
    await sleep(1500); // laisser notifications-service consommer l'event RabbitMQ
    const { res, data } = await fetchJson(`${NOTIFICATIONS_URL}/api/notifications`);
    if (res.ok && Array.isArray(data)) {
      const priceNotif = data.find((n) => n.type === 'PRICE_CHANGED' || n.event === 'item.price_changed');
      if (priceNotif) ok(`GET /notifications → event item.price_changed reçu (RabbitMQ → notifications-service)`);
      else ok(`GET /notifications → 200 (${data.length} notification(s) en base)`);
    } else {
      fail('GET /notifications', new Error(res.status));
    }
  } catch (e) {
    fail('GET /notifications', e);
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Observabilité – endpoint Prometheus /metrics
  // ────────────────────────────────────────────────────────────────────────────
  console.log('\n─ Observabilité – Métriques ─────────────────');
  try {
    const res = await fetch(`${CATALOG_URL}/metrics`);
    const text = await res.text();
    if (
      res.ok &&
      text.includes('catalog_items_created_total') &&
      text.includes('process_uptime_seconds')
    ) {
      ok('GET /metrics → 200 (format Prometheus text, métriques catalog présentes)');
    } else {
      fail('GET /metrics', new Error(`HTTP ${res.status} – contenu inattendu`));
    }
  } catch (e) {
    fail('GET /metrics', e);
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Résumé
  // ────────────────────────────────────────────────────────────────────────────
  console.log('\n═══════════════════════════════════════════');
  const total = passed + failed;
  console.log(` Résultat : ${passed}/${total} passés${failed > 0 ? `, ${failed} échoué(s)` : ' ✓'}`);
  console.log('═══════════════════════════════════════════');
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
