import { Link } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import './HomePage.css';

const COMING_SOON_ITEMS = [
  { id: 'favoris', icon: '♥', title: 'Mes favoris', desc: 'Retrouvez vos annonces sauvegardées.' },
  { id: 'historique', icon: '📦', title: 'Historique des achats', desc: 'Suivez vos commandes et livraisons.' },
  { id: 'parametres', icon: '⚙', title: 'Paramètres du compte', desc: 'Gérez votre profil et vos préférences.' },
  { id: 'aide', icon: '❓', title: 'Centre d\'aide', desc: 'FAQ et support pour les vendeurs et acheteurs.' },
];

export function HomePage() {
  const { user } = useAuth();

  return (
    <div className="home-page">
      <section className="hero">
        <h1 className="hero-title">
          Bienvenue sur <span className="hero-brand">Collector.shop - CI-CD</span>
        </h1>
        <p className="hero-subtitle">
          La marketplace d&apos;objets de collection entre particuliers. Achetez et vendez en toute confiance.
        </p>
        <div className="hero-actions">
          <Link to="/app" className="btn-hero btn-hero-primary">
            {user ? 'Accéder au catalogue' : 'Découvrir le catalogue'}
          </Link>
          {!user && (
            <p className="hero-hint">Connectez-vous pour publier des annonces et gérer vos ventes.</p>
          )}
        </div>
      </section>

      <section className="features-preview">
        <h2 className="section-title">Fonctionnalités</h2>
        <div className="features-grid">
          <div className="feature-card feature-done">
            <span className="feature-icon">🛒</span>
            <h3>Catalogue</h3>
            <p>Parcourez les annonces et publiez les vôtres après modération.</p>
            <Link to="/app" className="feature-link">Accéder →</Link>
          </div>
          <div className="feature-card feature-done">
            <span className="feature-icon">🔔</span>
            <h3>Notifications</h3>
            <p>Restez informé des changements de statut et des mises à jour.</p>
            <Link to="/app" className="feature-link">Voir dans l&apos;app →</Link>
          </div>
          {COMING_SOON_ITEMS.map((item) => (
            <div key={item.id} className="feature-card feature-soon">
              <span className="feature-icon">{item.icon}</span>
              <h3>{item.title}</h3>
              <p>{item.desc}</p>
              <span className="coming-badge">Bientôt</span>
            </div>
          ))}
        </div>
      </section>

      <section className="cta-section">
        <div className="cta-box">
          <h2>Prêt à vendre ou acheter ?</h2>
          <p>Rejoignez la communauté Collector.shop et accédez au catalogue.</p>
          <Link to="/app" className="btn-cta">Aller au catalogue</Link>
        </div>
      </section>
    </div>
  );
}
