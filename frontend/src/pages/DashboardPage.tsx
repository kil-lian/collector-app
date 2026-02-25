import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import './DashboardPage.css';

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

const CATALOG_BASE = '/api/catalog';
const NOTIFICATIONS_BASE = '/api/notifications';

type ListFilter = 'ACTIVE' | 'ALL' | 'PENDING';

export function DashboardPage() {
  const { user, authHeaders } = useAuth();
  const [items, setItems] = useState<Item[]>([]);
  const [pendingItems, setPendingItems] = useState<Item[]>([]);
  const [listFilter, setListFilter] = useState<ListFilter>('ACTIVE');
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [apiUnavailable, setApiUnavailable] = useState<string | null>(null);
  const [notifFailCount, setNotifFailCount] = useState(0);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState<number | ''>('');
  const [photos, setPhotos] = useState('');

  async function fetchItems(status?: ListFilter | 'REFUSED') {
    try {
      setLoading(true);
      setApiUnavailable(null);
      const q = status ? `?status=${status}` : '?status=ACTIVE';
      const res = await fetch(`${CATALOG_BASE}/items${q}`);
      if (!res.ok) throw new Error(`Erreur ${res.status}`);
      setItems(await res.json());
    } catch (e: unknown) {
      setApiUnavailable('Catalogue temporairement indisponible. Vérifiez que les services Docker sont démarrés.');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }

  async function fetchPendingItems() {
    try {
      const res = await fetch(`${CATALOG_BASE}/items?status=PENDING`);
      if (!res.ok) return;
      setPendingItems(await res.json());
    } catch {
      /* silencieux */
    }
  }

  async function fetchNotifications() {
    try {
      const res = await fetch(NOTIFICATIONS_BASE);
      if (!res.ok) {
        setNotifFailCount((c) => c + 1);
        return;
      }
      setNotifications(await res.json());
      setNotifFailCount(0);
    } catch {
      setNotifFailCount((c) => c + 1);
    }
  }

  useEffect(() => {
    void fetchItems(listFilter);
    void fetchNotifications();
    void fetchPendingItems();
  }, [listFilter]);

  useEffect(() => {
    const intervalMs = notifFailCount >= 2 ? 30000 : 5000;
    const interval = setInterval(fetchNotifications, intervalMs);
    return () => clearInterval(interval);
  }, [notifFailCount]);

  async function updateItemStatus(itemId: string, newStatus: 'ACTIVE' | 'REFUSED') {
    try {
      const res = await fetch(`${CATALOG_BASE}/items/${itemId}/status`, {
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
      const res = await fetch(`${CATALOG_BASE}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          title,
          description,
          price: Number(price),
          photos: photoList,
        }),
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
    <div className="dashboard-page">
      {apiUnavailable && (
        <div className="api-unavailable" role="alert">
          {apiUnavailable} <code>docker compose ps</code>
        </div>
      )}
      <div className="dashboard-inner">
        <div className="dashboard-left">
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
                    Photos (URLs séparées par des virgules)
                    <input
                      type="text"
                      value={photos}
                      onChange={(e) => setPhotos(e.target.value)}
                      placeholder="https://exemple.com/photo1.jpg"
                    />
                  </label>
                  <button type="submit" className="btn-submit">Publier l&apos;annonce</button>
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
          <section className="panel moderation-panel">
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

        <section className="panel catalog-panel">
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
          {loading && <p className="muted">Chargement…</p>}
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
      </div>
    </div>
  );
}
