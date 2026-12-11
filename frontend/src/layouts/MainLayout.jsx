import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { label } from '../utils/format';

/** Menus affichés automatiquement selon le rôle connecté (le backend applique les mêmes règles). */
const ADMIN_MENU = [
  ['/', '▦', 'Tableau de bord'],
  ['/sales/new', '＋', 'Nouvelle vente'],
  ['/products', '▤', 'Produits'],
  ['/categories', '◫', 'Catégories'],
  ['/purchases', '⇩', 'Achats'],
  ['/sales', '⇧', 'Ventes'],
  ['/stock', '▥', 'Stocks'],
  ['/customers', '☺', 'Clients'],
  ['/suppliers', '⚑', 'Fournisseurs'],
  ['/payments', '₳', 'Paiements'],
  ['/invoices', '≡', 'Factures'],
  ['/reports', '◔', 'Rapports'],
  ['/users', '♟', 'Utilisateurs'],
  ['/settings', '⚙', 'Paramètres'],
  ['/audit', '☰', "Journal d'activité"],
];

const SELLER_MENU = [
  ['/', '▦', 'Tableau de bord'],
  ['/sales/new', '＋', 'Nouvelle vente'],
  ['/products', '▤', 'Produits'],
  ['/customers', '☺', 'Clients'],
  ['/sales', '⇧', 'Historique de mes ventes'],
  ['/payments', '₳', 'Paiements et reçus'],
  ['/invoices', '≡', 'Mes factures'],
];

export default function MainLayout() {
  const { user, isAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const menu = isAdmin ? ADMIN_MENU : SELLER_MENU;

  return (
    <div className="app">
      <aside className="sidebar no-print">
        <div className="brand">Gestion commerciale<small>{isAdmin ? 'Espace administrateur' : 'Espace vendeur'}</small></div>
        <nav className="nav">
          {menu.map(([to, icon, text]) => (
            <NavLink key={to} to={to} end={to === '/' || to === '/sales'}>
              <span className="icon" aria-hidden>{icon}</span>{text}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="who">{user.fullName}</div>
          <div>{label(user.role)}</div>
          <div className="flex mt">
            <NavLink to="/profile" style={{ color: '#fff' }}>Mon compte</NavLink>
            <span className="spacer" />
            <button className="btn btn-secondary btn-sm" onClick={async () => { await logout(); navigate('/login'); }}>
              Déconnexion
            </button>
          </div>
        </div>
      </aside>
      <main className="main">
        <div className="content"><Outlet /></div>
      </main>
    </div>
  );
}
