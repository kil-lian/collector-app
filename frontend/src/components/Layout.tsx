import { useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { AuthModal } from './AuthModal';
import './Layout.css';

export function Layout() {
  const { user, loading, logout } = useAuth();
  const [authModal, setAuthModal] = useState<'login' | 'register' | null>(null);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const location = useLocation();
  const isAdmin = user?.role === 'ADMIN';

  const isActive = (path: string) => location.pathname === path;

  return (
    <div className="layout-wrapper">
      <header className={`site-header ${isAdmin ? 'site-header--admin' : ''}`}>
        <div className="header-inner">
          <Link to="/" className="logo">
            <span className="logo-text">Collector.shop</span>
          </Link>
          <nav className="main-nav">
            <Link to="/" className={isActive('/') ? 'active' : ''}>Accueil</Link>
            <Link to="/app" className={isActive('/app') ? 'active' : ''}>Catalogue</Link>
          </nav>
          <div className="header-actions">
            {loading && <span className="header-loading">Chargement…</span>}
            {!loading && !user && (
              <>
                <button type="button" className="btn-ghost" onClick={() => setAuthModal('login')}>
                  Connexion
                </button>
                <button type="button" className="btn-primary" onClick={() => setAuthModal('register')}>
                  Inscription
                </button>
              </>
            )}
            {!loading && user && (
              <div className="user-menu-wrap">
                <button
                  type="button"
                  className="user-trigger"
                  onClick={() => setUserMenuOpen((o) => !o)}
                  aria-expanded={userMenuOpen}
                >
                  <span className="user-email">{user.email}</span>
                  {user.role === 'ADMIN' && <span className="role-badge">Admin</span>}
                  <span className="user-chevron">▾</span>
                </button>
                {userMenuOpen && (
                  <>
                    <div className="user-menu-backdrop" onClick={() => setUserMenuOpen(false)} />
                    <div className="user-menu">
                      <Link to="/app" className="user-menu-item" onClick={() => setUserMenuOpen(false)}>
                        Mon espace
                      </Link>
                      <button type="button" className="user-menu-item" onClick={() => { logout(); setUserMenuOpen(false); }}>
                        Déconnexion
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="site-main">
        <Outlet />
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <p className="footer-brand">Collector.shop</p>
          <p className="footer-tagline">Marketplace d&apos;objets de collection entre particuliers – Prototype</p>
          <nav className="footer-links">
            <a href="#aide">Aide</a>
            <a href="#mentions">Mentions légales</a>
            <a href="#contact">Contact</a>
          </nav>
        </div>
      </footer>

      {authModal && (
        <AuthModal
          initialMode={authModal}
          onClose={() => setAuthModal(null)}
        />
      )}
    </div>
  );
}
