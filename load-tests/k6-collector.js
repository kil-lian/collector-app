/**
 * Tests de charge Collector.shop — k6
 *
 * Usage local (Minikube) :
 *   k6 run load-tests/k6-collector.js
 *
 * Usage avec URL personnalisée :
 *   k6 run -e BASE_URL=http://collector.local load-tests/k6-collector.js
 *
 * Scénarios :
 *   smoke    — 1 VU, 1 min  : vérifie que tout répond
 *   load     — montée à 20 VU, 5 min : charge normale
 *   stress   — montée à 50 VU, 10 min : charge élevée
 *   spike    — pic brutal à 100 VU : résistance aux pics
 *
 * Sélectionner un scénario :
 *   k6 run -e SCENARIO=smoke   load-tests/k6-collector.js
 *   k6 run -e SCENARIO=load    load-tests/k6-collector.js
 *   k6 run -e SCENARIO=stress  load-tests/k6-collector.js
 *   k6 run -e SCENARIO=spike   load-tests/k6-collector.js
 */

import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

// ─── Configuration ────────────────────────────────────────────────────────────

const BASE_URL = __ENV.BASE_URL || 'http://collector.local';
const SCENARIO = __ENV.SCENARIO || 'load';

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
      { duration: '1m', target: 10 },  // montée progressive
      { duration: '3m', target: 20 },  // charge stable
      { duration: '1m', target: 0  },  // descente
    ],
  },
  stress: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '2m', target: 20  },
      { duration: '5m', target: 50  },
      { duration: '2m', target: 50  },
      { duration: '1m', target: 0   },
    ],
  },
  spike: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '30s', target: 5   },  // charge de base
      { duration: '30s', target: 100 },  // pic brutal
      { duration: '1m',  target: 100 },  // maintien du pic
      { duration: '30s', target: 5   },  // retour normal
      { duration: '30s', target: 0   },
    ],
  },
};

export const options = {
  scenarios: {
    collector: SCENARIOS[SCENARIO] || SCENARIOS.load,
  },
  thresholds: {
    // 95% des requêtes en moins de 2s
    http_req_duration: ['p(95)<2000'],
    // Moins de 5% d'erreurs
    http_req_failed: ['rate<0.05'],
    // Catalog doit répondre en moins de 1s (p95)
    'catalog_duration': ['p(95)<1000'],
    // Auth doit répondre en moins de 1.5s (p95)
    'auth_duration': ['p(95)<1500'],
  },
};

// ─── Métriques custom ─────────────────────────────────────────────────────────

const catalogDuration     = new Trend('catalog_duration',       true);
const authDuration        = new Trend('auth_duration',          true);
const errorRate           = new Rate('errors');
const registrationSuccess = new Counter('registration_success');
const loginSuccess        = new Counter('login_success');

// ─── Helpers ──────────────────────────────────────────────────────────────────

function jsonHeaders(token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return { headers };
}

function randomEmail() {
  return `load-test-${Date.now()}-${Math.random().toString(36).slice(2)}@collector.com`;
}

// ─── Scénario principal ───────────────────────────────────────────────────────

export default function () {
  const email    = randomEmail();
  const password = 'LoadTest123!';
  let   token    = null;

  // ── 1. Inscription ──────────────────────────────────────────────────────────
  group('Auth - Register', () => {
    const res = http.post(
      `${BASE_URL}/api/auth/register`,
      JSON.stringify({ email, password }),
      jsonHeaders()
    );
    authDuration.add(res.timings.duration);

    const ok = check(res, {
      'register: status 2xx': (r) => r.status === 200 || r.status === 201,
      'register: a un token':  (r) => {
        try { return !!JSON.parse(r.body).access_token; } catch { return false; }
      },
    });

    if (!ok) {
      errorRate.add(1);
    } else {
      registrationSuccess.add(1);
      try { token = JSON.parse(res.body).access_token; } catch { /* */ }
    }
  });

  sleep(0.5);

  // ── 2. Connexion ────────────────────────────────────────────────────────────
  group('Auth - Login', () => {
    const res = http.post(
      `${BASE_URL}/api/auth/login`,
      JSON.stringify({ email, password }),
      jsonHeaders()
    );
    authDuration.add(res.timings.duration);

    const ok = check(res, {
      'login: status 200':   (r) => r.status === 200,
      'login: a un token':   (r) => {
        try { return !!JSON.parse(r.body).access_token; } catch { return false; }
      },
    });

    if (!ok) {
      errorRate.add(1);
    } else {
      loginSuccess.add(1);
      try { token = JSON.parse(res.body).access_token; } catch { /* */ }
    }
  });

  sleep(0.5);

  // ── 3. Profil utilisateur ───────────────────────────────────────────────────
  if (token) {
    group('Auth - Me', () => {
      const res = http.get(`${BASE_URL}/api/auth/me`, jsonHeaders(token));
      authDuration.add(res.timings.duration);

      const ok = check(res, {
        'me: status 200':   (r) => r.status === 200,
        'me: a un email':   (r) => {
          try { return !!JSON.parse(r.body).email; } catch { return false; }
        },
      });
      if (!ok) errorRate.add(1);
    });

    sleep(0.3);
  }

  // ── 4. Catalogue — lecture ──────────────────────────────────────────────────
  group('Catalog - List items', () => {
    const res = http.get(`${BASE_URL}/api/catalog/items?status=ACTIVE`);
    catalogDuration.add(res.timings.duration);

    const ok = check(res, {
      'catalog: status 200':      (r) => r.status === 200,
      'catalog: réponse tableau':  (r) => {
        try { return Array.isArray(JSON.parse(r.body)); } catch { return false; }
      },
    });
    if (!ok) errorRate.add(1);
  });

  sleep(0.5);

  // ── 5. Catalogue — création d'un item ───────────────────────────────────────
  if (token) {
    group('Catalog - Create item', () => {
      const res = http.post(
        `${BASE_URL}/api/catalog/items`,
        JSON.stringify({
          title:       `Item de charge ${Date.now()}`,
          description: 'Article créé par le test de charge k6',
          price:       Math.floor(Math.random() * 500) + 10,
          photos:      ['https://example.com/photo.jpg'],
        }),
        jsonHeaders(token)
      );
      catalogDuration.add(res.timings.duration);

      const ok = check(res, {
        'create item: status 201': (r) => r.status === 201,
      });
      if (!ok) errorRate.add(1);
    });

    sleep(0.5);
  }

  // ── 6. Notifications ────────────────────────────────────────────────────────
  group('Notifications - List', () => {
    const res = http.get(`${BASE_URL}/api/notifications`);

    check(res, {
      'notifications: status 200': (r) => r.status === 200,
    });
  });

  sleep(1);
}

// ─── Rapport final ────────────────────────────────────────────────────────────

export function handleSummary(data) {
  const duration = data.metrics.http_req_duration?.values   ?? {};
  const failed   = data.metrics.http_req_failed?.values     ?? {};
  const reqs     = data.metrics.http_reqs?.values           ?? {};
  const checks   = data.metrics.checks?.values              ?? {};

  const fmt = (v) => (v !== undefined && v !== null ? Math.round(v) + ' ms' : 'N/A');
  const pct = (v) => (v !== undefined && v !== null ? (v * 100).toFixed(2) + '%' : 'N/A');

  console.log('\n========================================');
  console.log('  RÉSULTATS — Collector.shop Load Test');
  console.log('========================================');
  console.log(`  Scénario         : ${SCENARIO}`);
  console.log(`  Requêtes totales : ${reqs.count ?? 'N/A'}`);
  console.log(`  Taux d'erreur    : ${pct(failed.rate)}`);
  console.log(`  Checks passés    : ${pct(checks.rate)}`);
  console.log(`  Durée moyenne    : ${fmt(duration.avg)}`);
  console.log(`  Durée p50        : ${fmt(duration.med)}`);
  console.log(`  Durée p90        : ${fmt(duration['p(90)'])}`);
  console.log(`  Durée p95        : ${fmt(duration['p(95)'])}`);
  console.log(`  Durée p99        : ${fmt(duration['p(99)'])}`);
  console.log(`  Durée max        : ${fmt(duration.max)}`);
  console.log('========================================\n');

  return {
    'load-tests/results/summary.json': JSON.stringify(data, null, 2),
  };
}
