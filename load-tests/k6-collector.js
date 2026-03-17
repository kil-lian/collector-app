/**
 * Tests de charge Collector.shop — k6
 *
 * Usage local (Minikube) :
 *   k6 run -e SCENARIO=smoke   load-tests/k6-collector.js
 *   k6 run -e SCENARIO=load    load-tests/k6-collector.js
 *   k6 run -e SCENARIO=stress  load-tests/k6-collector.js
 *   k6 run -e SCENARIO=spike   load-tests/k6-collector.js
 *
 * Stratégie réaliste :
 *   - setup() crée un pool d'utilisateurs et récupère leurs tokens UNE seule fois
 *   - chaque VU réutilise un token du pool → auth n'est plus surchargé
 *   - auth est testé séparément avec un taux de re-login réaliste (1/10 itérations)
 */

import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';
import { SharedArray } from 'k6/data';

// ─── Configuration ─────────────────────────────────────────────────────────

const BASE_URL  = __ENV.BASE_URL  || 'https://collector.local';
const SCENARIO  = __ENV.SCENARIO  || 'load';
const POOL_SIZE = parseInt(__ENV.POOL_SIZE || '20');  // nb d'utilisateurs pré-créés

const SCENARIOS = {
  smoke: {
    executor: 'constant-vus',
    vus: 1,
    duration: '1m',
  },
  load: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '30s', target: 10 },
      { duration: '2m',  target: 20 },
      { duration: '30s', target: 0  },
    ],
  },
  stress: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '1m',  target: 20 },
      { duration: '2m',  target: 50 },
      { duration: '30s', target: 0  },
    ],
  },
  spike: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '20s', target: 5   },
      { duration: '20s', target: 100 },
      { duration: '1m',  target: 100 },
      { duration: '20s', target: 5   },
      { duration: '20s', target: 0   },
    ],
  },
};

export const options = {
  scenarios: {
    collector: SCENARIOS[SCENARIO] || SCENARIOS.load,
  },
  // Certificat auto-signé (Minikube) — désactive la vérification TLS
  insecureSkipTLSVerify: true,
  thresholds: {
    http_req_duration:  ['p(95)<3000'],
    http_req_failed:    ['rate<0.05'],
    catalog_duration:   ['p(95)<2000'],
    auth_duration:      ['p(95)<2000'],
  },
};

// ─── Métriques custom ────────────────────────────────────────────────────────

const catalogDuration = new Trend('catalog_duration', true);
const authDuration    = new Trend('auth_duration',    true);
const errorRate       = new Rate('errors');

// ─── Helpers ─────────────────────────────────────────────────────────────────

function jsonHeaders(token = null) {
  const h = { 'Content-Type': 'application/json' };
  if (token) h['Authorization'] = `Bearer ${token}`;
  return { headers: h };
}

// ─── Setup : crée le pool d'utilisateurs UNE SEULE FOIS ─────────────────────
// Tourne avant le scénario, le résultat est partagé entre tous les VUs.

export function setup() {
  const users = [];
  const ts    = Date.now();

  console.log(`[setup] Création de ${POOL_SIZE} utilisateurs test...`);

  for (let i = 0; i < POOL_SIZE; i++) {
    const email    = `load-${ts}-${i}@collector.com`;
    const password = 'LoadTest123!';

    // Inscription
    const reg = http.post(
      `${BASE_URL}/api/auth/register`,
      JSON.stringify({ email, password }),
      jsonHeaders()
    );

    if (reg.status !== 200 && reg.status !== 201) {
      console.warn(`[setup] Échec inscription user ${i}: ${reg.status}`);
      continue;
    }

    let token = null;
    try { token = JSON.parse(reg.body).access_token; } catch { /* */ }

    if (token) {
      users.push({ email, password, token });
    }

    sleep(0.05); // petit délai pour ne pas saturer auth au setup
  }

  console.log(`[setup] ${users.length}/${POOL_SIZE} utilisateurs créés avec token.`);
  return { users };
}

// ─── Scénario principal ───────────────────────────────────────────────────────

export default function (data) {
  const users = data.users;
  if (!users || users.length === 0) {
    console.error('Aucun utilisateur disponible dans le pool.');
    return;
  }

  // Chaque VU prend un utilisateur du pool (rotation par index)
  const user  = users[__VU % users.length];
  let   token = user.token;

  // ── 1. Re-login simulé (1 itération sur 10 — usage réaliste) ───────────────
  if (__ITER % 10 === 0) {
    group('Auth - Re-login', () => {
      const res = http.post(
        `${BASE_URL}/api/auth/login`,
        JSON.stringify({ email: user.email, password: user.password }),
        jsonHeaders()
      );
      authDuration.add(res.timings.duration);

      const ok = check(res, {
        'login: status 2xx': (r) => r.status === 200 || r.status === 201,
        'login: token':      (r) => { try { return !!JSON.parse(r.body).access_token; } catch { return false; } },
      });

      if (ok) {
        try { token = JSON.parse(res.body).access_token || token; } catch { /* */ }
      } else {
        errorRate.add(1);
      }
    });
    sleep(0.2);
  }

  // ── 2. Profil utilisateur ────────────────────────────────────────────────────
  if (__ITER % 5 === 0) {
    group('Auth - Me', () => {
      const res = http.get(`${BASE_URL}/api/auth/me`, jsonHeaders(token));
      authDuration.add(res.timings.duration);
      const ok = check(res, { 'me: status 200': (r) => r.status === 200 });
      if (!ok) errorRate.add(1);
    });
    sleep(0.2);
  }

  // ── 3. Lecture catalogue (toutes les itérations — trafic principal) ──────────
  group('Catalog - List', () => {
    const res = http.get(`${BASE_URL}/api/catalog/items?status=ACTIVE`);
    catalogDuration.add(res.timings.duration);
    const ok = check(res, {
      'catalog: 200':    (r) => r.status === 200,
      'catalog: tableau': (r) => { try { return Array.isArray(JSON.parse(r.body)); } catch { return false; } },
    });
    if (!ok) errorRate.add(1);
  });

  sleep(0.3);

  // ── 4. Création d'un item (1 itération sur 5) ────────────────────────────────
  if (__ITER % 5 === 1 && token) {
    group('Catalog - Create', () => {
      const res = http.post(
        `${BASE_URL}/api/catalog/items`,
        JSON.stringify({
          title:       `Item ${__VU}-${__ITER}`,
          description: 'Article de test charge',
          price:       Math.floor(Math.random() * 500) + 10,
          photos:      ['https://example.com/photo.jpg'],
        }),
        jsonHeaders(token)
      );
      catalogDuration.add(res.timings.duration);
      const ok = check(res, { 'create: 201': (r) => r.status === 201 });
      if (!ok) errorRate.add(1);
    });
    sleep(0.3);
  }

  // ── 5. Notifications (1 itération sur 3) ────────────────────────────────────
  if (__ITER % 3 === 0) {
    group('Notifications - List', () => {
      const res = http.get(`${BASE_URL}/api/notifications`);
      check(res, { 'notifications: 200': (r) => r.status === 200 });
    });
    sleep(0.2);
  }

  sleep(0.5);
}

// ─── Teardown : nettoyage (optionnel) ─────────────────────────────────────────

export function teardown(data) {
  console.log(`[teardown] Test terminé. Pool de ${data.users?.length ?? 0} utilisateurs utilisé.`);
}

// ─── Rapport final ────────────────────────────────────────────────────────────

export function handleSummary(data) {
  const duration = data.metrics.http_req_duration?.values   ?? {};
  const failed   = data.metrics.http_req_failed?.values     ?? {};
  const reqs     = data.metrics.http_reqs?.values           ?? {};
  const checks   = data.metrics.checks?.values              ?? {};

  const fmt = (v) => (v != null ? Math.round(v) + ' ms' : 'N/A');
  const pct = (v) => (v != null ? (v * 100).toFixed(2) + '%' : 'N/A');

  console.log('\n========================================');
  console.log('  RÉSULTATS — Collector.shop Load Test');
  console.log('========================================');
  console.log(`  Scénario         : ${SCENARIO}`);
  console.log(`  Requêtes totales : ${reqs.count        ?? 'N/A'}`);
  console.log(`  Taux d'erreur    : ${pct(failed.rate)}`);
  console.log(`  Checks passés    : ${pct(checks.rate)}`);
  console.log(`  Durée moyenne    : ${fmt(duration.avg)}`);
  console.log(`  Durée p50        : ${fmt(duration.med)}`);
  console.log(`  Durée p90        : ${fmt(duration['p(90)'])}`);
  console.log(`  Durée p95        : ${fmt(duration['p(95)'])}`);
  console.log(`  Durée max        : ${fmt(duration.max)}`);
  console.log('========================================\n');

  return {
    'load-tests/results/summary.json': JSON.stringify(data, null, 2),
  };
}
