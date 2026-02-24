/**
 * Tests d'API – exécution contre les services (localhost ou URLs en env).
 * Usage: node run.mjs
 * Env: AUTH_URL, CATALOG_URL, NOTIFICATIONS_URL (défaut localhost:3004, 3001, 3003)
 */
const AUTH_URL = process.env.AUTH_URL || 'http://localhost:3004';
const CATALOG_URL = process.env.CATALOG_URL || 'http://localhost:3001';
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

async function run() {
  console.log('Tests API Collector.shop\n');
  const timestamp = Date.now();
  const uniqueEmail = `api-test-${timestamp}@collector.com`;

  // ─── Auth : register ───
  try {
    const { res, data } = await fetchJson(`${AUTH_URL}/api/auth/register`, {
      method: 'POST',
      body: JSON.stringify({ email: uniqueEmail, password: 'TestPass123!' }),
    });
    if (res.ok && data?.access_token && data?.user?.email) ok('Auth POST /register');
    else fail('Auth POST /register', new Error(data?.message || res.status));
  } catch (e) {
    fail('Auth POST /register', e);
  }

  // ─── Auth : login ───
  let token = null;
  try {
    const { res, data } = await fetchJson(`${AUTH_URL}/api/auth/login`, {
      method: 'POST',
      body: JSON.stringify({ email: uniqueEmail, password: 'TestPass123!' }),
    });
    if (res.ok && data?.access_token) {
      token = data.access_token;
      ok('Auth POST /login');
    } else fail('Auth POST /login', new Error(data?.message || res.status));
  } catch (e) {
    fail('Auth POST /login', e);
  }

  // ─── Auth : me (avec JWT) ───
  if (token) {
    try {
      const { res, data } = await fetchJson(`${AUTH_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok && data?.email) ok('Auth GET /me');
      else fail('Auth GET /me', new Error(res.status === 401 ? 'Unauthorized' : res.status));
    } catch (e) {
      fail('Auth GET /me', e);
    }
  }

  // ─── Auth : login admin par défaut ───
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
      ok('Auth POST /login (admin)');
    } else fail('Auth POST /login (admin)', new Error(data?.message || res.status));
  } catch (e) {
    fail('Auth POST /login (admin)', e);
  }

  // ─── Catalog : GET items (public) ───
  try {
    const { res, data } = await fetchJson(`${CATALOG_URL}/api/catalog/items`);
    if (res.ok && Array.isArray(data)) ok('Catalog GET /items');
    else fail('Catalog GET /items', new Error(res.status));
  } catch (e) {
    fail('Catalog GET /items', e);
  }

  // ─── Catalog : POST item (authentifié) ───
  if (token) {
    try {
      const { res, data } = await fetchJson(`${CATALOG_URL}/api/catalog/items`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: 'Objet test API',
          description: 'Description test pour le pipeline CI.',
          price: 9.99,
          photos: ['https://example.com/photo.jpg'],
        }),
      });
      if (res.ok && data?.id && data?.title) ok('Catalog POST /items');
      else fail('Catalog POST /items', new Error(data?.message || res.status));
    } catch (e) {
      fail('Catalog POST /items', e);
    }
  }

  // ─── Notifications : GET ───
  try {
    const { res, data } = await fetchJson(`${NOTIFICATIONS_URL}/api/notifications`);
    if (res.ok && Array.isArray(data)) ok('Notifications GET /notifications');
    else fail('Notifications GET /notifications', new Error(res.status));
  } catch (e) {
    fail('Notifications GET /notifications', e);
  }

  console.log(`\nRésultat: ${passed} passés, ${failed} échoués`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
