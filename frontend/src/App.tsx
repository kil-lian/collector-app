import './App.css'

import { useEffect, useState, useCallback } from 'react';
import type { FormEvent } from 'react';

type Item = {
  id: string;
  title: string;
  description: string;
  price: number | string;
  photos: string[];
  status: 'PENDING' | 'ACTIVE' | 'REFUSED' | 'SOLD';
};

type Notification = {
  id: string;
  type: string;
  message: string;
  createdAt: string;
};

type User = { id: string; email: string; role: string };

const AUTH_API = 'http://localhost:3004';
const CATALOG_API = 'http://localhost:3001';
const NOTIFICATIONS_API = 'http://localhost:3003';

const TOKEN_KEY = 'collector_token';

type ListFilter = 'ACTIVE' | 'ALL' | 'PENDING';

function App() {
  const [token, setTokenState] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(!!token);
  const [items, setItems] = useState<Item[]>([]);
  const [pendingItems, setPendingItems] = useState<Item[]>([]);
  const [listFilter, setListFilter] = useState<ListFilter>('ACTIVE');
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showAuth, setShowAuth] = useState<'login' | 'register' | null>(null);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState<number | ''>('');
  const [photos, setPhotos] = useState('');

  const setToken = useCallback((t: string | null) => {
    setTokenState(t);
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  }, []);

  useEffect(() => {
    if (!token) {
      setUser(null);
      setAuthLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${AUTH_API}/api/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          setToken(null);
          return;
        }
        const data = await res.json();
        if (!cancelled) setUser(data);
      } catch {
        if (!cancelled) setToken(null);
      } finally {
        if (!cancelled) setAuthLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [token, setToken]);

  function authHeaders(): Record<string, string> {
    if (!token) return {};
    return { Authorization: `Bearer ${token}` };
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await fetch(`${AUTH_API}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: authEmail, password: authPassword }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.message || 'Connexion impossible');
      }
      const { access_token, user: u } = await res.json();
      setToken(access_token);
      setUser(u);
      setShowAuth(null);
      setAuthEmail('');
      setAuthPassword('');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erreur connexion');
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await fetch(`${AUTH_API}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: authEmail, password: authPassword }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.message || 'Inscription impossible');
      }
      const { access_token, user: u } = await res.json();
      setToken(access_token);
      setUser(u);
      setShowAuth(null);
      setAuthEmail('');
      setAuthPassword('');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erreur inscription');
    }
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
  }

  async function fetchItems(status?: ListFilter | 'REFUSED') {
    try {
      setLoading(true);
      setError(null);
      const q = status ? `?status=${status}` : '?status=ACTIVE';
      const res = await fetch(`${CATALOG_API}/api/catalog/items${q}`);
      if (!res.ok) throw new Error(`Erreur API ${res.status}`);
      setItems(await res.json());
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erreur chargement catalogue');
    } finally {
      setLoading(false);
    }
  }

  async function fetchPendingItems() {
    try {
      const res = await fetch(`${CATALOG_API}/api/catalog/items?status=PENDING`);
      if (!res.ok) return;
      setPendingItems(await res.json());
    } catch {
      /* silencieux */
    }
  }

  async function fetchNotifications() {
    try {
      const res = await fetch(`${NOTIFICATIONS_API}/api/notifications`);
      if (!res.ok) return;
      setNotifications(await res.json());
    } catch {
      /* silencieux */
    }
  }

  useEffect(() => {
    void fetchItems(listFilter);
    void fetchNotifications();
    void fetchPendingItems();
    const interval = setInterval(fetchNotifications, 5000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    void fetchItems(listFilter);
  }, [listFilter]);

  async function updateItemStatus(itemId: string, newStatus: 'ACTIVE' | 'REFUSED') {
    try {
      const res = await fetch(`${CATALOG_API}/api/catalog/items/${itemId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) throw new Error('Erreur mise à jour statut');
      await fetchPendingItems();
      await fetchItems(listFilter);
      setTimeout(fetchNotifications, 500);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erreur modération');
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      setError('Connectez-vous pour publier une annonce.');
      setShowAuth('login');
      return;
    }
    if (!title || !description || !price) {
      setError('Merci de remplir tous les champs obligatoires.');
      return;
    }

    const photoList = photos.split(',').map((p) => p.trim()).filter((p) => p.length > 0);
    if (photoList.length === 0) {
      setError('Indiquez au moins une URL de photo.');
      return;
    }

    try {
      setError(null);
      const payload = {
        title,
        description,
        price: Number(price),
        photos: photoList,
      };

      const res = await fetch(`${CATALOG_API}/api/catalog/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => null);
        const message = body?.message ?? `Erreur API ${res.status}`;
        throw new Error(Array.isArray(message) ? message.join(', ') : message);
      }

      setTitle('');
      setDescription('');
      setPrice('');
      setPhotos('');
      await fetchItems(listFilter);
      await fetchPendingItems();
      setTimeout(fetchNotifications, 1500);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Erreur lors de la création de l'annonce");
    }
  }

  const isAdmin = user?.role === 'ADMIN';

  return (
    <div className="app">
      <header className="app-header">
        <h1>Collector.shop</h1>
        <p className="subtitle">
          Marketplace d&apos;objets de collection entre particuliers – Prototype V1 (microservices)
        </p>
        <div className="header-auth">
          {authLoading && <span className="muted">Chargement…</span>}
          {!authLoading && !user && (
            <>
              <button type="button" onClick={() => setShowAuth(showAuth === 'login' ? null : 'login')}>
                Connexion
              </button>
              <button type="button" onClick={() => setShowAuth(showAuth === 'register' ? null : 'register')}>
                Inscription
              </button>
            </>
          )}
          {!authLoading && user && (
            <>
              <span className="user-info">
                {user.email} {isAdmin && <span className="role-badge">Admin</span>}
              </span>
              <button type="button" onClick={handleLogout}>Déconnexion</button>
            </>
          )}
        </div>
      </header>

      {(showAuth === 'login' || showAuth === 'register') && (
        <section className="panel auth-panel">
          <h2>{showAuth === 'login' ? 'Connexion' : 'Inscription'}</h2>
          <form onSubmit={showAuth === 'login' ? handleLogin : handleRegister} className="form">
            <label>
              Email
              <input
                type="email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                required
                autoComplete="email"
              />
            </label>
            <label>
              Mot de passe
              <input
                type="password"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                required
                minLength={showAuth === 'register' ? 8 : undefined}
                autoComplete={showAuth === 'login' ? 'current-password' : 'new-password'}
              />
            </label>
            {showAuth === 'register' && (
              <p className="form-hint">Minimum 8 caractères.</p>
            )}
            <button type="submit">{showAuth === 'login' ? 'Se connecter' : 'Créer un compte'}</button>
            <button type="button" className="btn-secondary" onClick={() => setShowAuth(null)}>
              Annuler
            </button>
          </form>
        </section>
      )}

      <main className="layout">
        <div className="left-col">
          <section className="panel">
            <h2>Publier une annonce</h2>
            {!user ? (
              <p className="muted">Connectez-vous pour publier une annonce.</p>
            ) : (
              <>
                <form onSubmit={handleSubmit} className="form">
                  <label>
                    Titre
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Figurine Star Wars édition limitée"
                      required
                    />
                  </label>
                  <label>
                    Description
                    <textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="État neuf, boîte d'origine..."
                      required
                    />
                  </label>
                  <label>
                    Prix (€)
                    <input
                      type="number"
                      min={0.5}
                      step={0.01}
                      value={price}
                      onChange={(e) => setPrice(e.target.value === '' ? '' : Number(e.target.value))}
                      required
                    />
                  </label>
                  <label>
                    Photos (URLs séparées par des virgules, au moins une)
                    <input
                      type="text"
                      value={photos}
                      onChange={(e) => setPhotos(e.target.value)}
                      placeholder="https://exemple.com/photo1.jpg"
                    />
                  </label>
                  <button type="submit">Publier l&apos;annonce</button>
                </form>
                <p className="form-hint">Les nouvelles annonces sont en attente de modération.</p>
              </>
            )}
            {error && <p className="error">{error}</p>}
          </section>

          <section className="panel notifications-panel">
            <h2>Notifications <span className="badge">{notifications.length}</span></h2>
            {notifications.length === 0 && <p className="muted">Aucune notification.</p>}
            <ul className="notif-list">
              {notifications.map((n) => (
                <li key={n.id} className="notif-item">
                  <span className={`notif-type notif-${n.type.toLowerCase()}`}>{n.type}</span>
                  <span className="notif-msg">{n.message}</span>
                  <span className="notif-date">
                    {new Date(n.createdAt).toLocaleTimeString('fr-FR')}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {isAdmin && (
          <section className="panel">
            <h2>Modération (annonces en attente)</h2>
            {pendingItems.length === 0 && <p className="muted">Aucune annonce en attente.</p>}
            <ul className="moderation-list">
              {pendingItems.map((item) => (
                <li key={item.id} className="moderation-item">
                  <span className="moderation-title">{item.title}</span>
                  <span className="moderation-price">{Number(item.price || 0).toFixed(2)} €</span>
                  <div className="moderation-actions">
                    <button type="button" onClick={() => updateItemStatus(item.id, 'ACTIVE')}>
                      Approuver
                    </button>
                    <button type="button" onClick={() => updateItemStatus(item.id, 'REFUSED')} className="btn-refuse">
                      Refuser
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="panel">
          <h2>Catalogue</h2>
          <div className="filter-tabs">
            <button type="button" className={listFilter === 'ACTIVE' ? 'active' : ''} onClick={() => setListFilter('ACTIVE')}>
              Actives
            </button>
            <button type="button" className={listFilter === 'PENDING' ? 'active' : ''} onClick={() => setListFilter('PENDING')}>
              En attente
            </button>
            <button type="button" className={listFilter === 'ALL' ? 'active' : ''} onClick={() => setListFilter('ALL')}>
              Toutes
            </button>
          </div>
          {loading && <p>Chargement…</p>}
          {!loading && items.length === 0 && (
            <p className="muted">
              {listFilter === 'ACTIVE' && 'Aucune annonce active pour le moment.'}
              {listFilter === 'PENDING' && 'Aucune annonce en attente.'}
              {listFilter === 'ALL' && 'Aucune annonce.'}
            </p>
          )}
          <ul className="items-grid">
            {items.map((item) => (
              <li key={item.id} className="item-card">
                {item.photos?.[0] && (
                  <img src={item.photos[0]} alt={item.title} className="item-photo" />
                )}
                <div className="item-body">
                  <h3 className="item-title">{item.title}</h3>
                  <p className="item-price">{Number(item.price || 0).toFixed(2)} €</p>
                  <p className="item-description">{item.description}</p>
                  <span className={`status status-${item.status.toLowerCase()}`}>
                    {item.status}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="app-footer">
        <p>
          Services : Auth <code>:3004</code> · Catalog <code>:3001</code> · Orders <code>:3002</code> · Notifications <code>:3003</code> · RabbitMQ <code>:15672</code> · Adminer <code>:8080</code>
        </p>
      </footer>
    </div>
  );
}

export default App;
