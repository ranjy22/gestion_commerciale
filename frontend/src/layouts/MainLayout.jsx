import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { label } from '../utils/format';

/** Menus affichés automatiquement selon le rôle connecté (le backend applique les mêmes règles). */
const ADMIN_MENU = [
  ['/', '▦', 'Tableau de bord'],
  ['/caisse', '₳', 'Caisse'],
  ['/sales/new', '＋', 'Nouvelle commande'],
  ['/products', '▤', 'Produits'],
  ['/categories', '◫', 'Catégories'],
  ['/purchases', '⇩', 'Achats'],
  ['/sales', '⇧', 'Commandes et ventes'],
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

/** Le vendeur prend les commandes : il ne manipule pas la caisse. */
const SELLER_MENU = [
  ['/', '▦', 'Tableau de bord'],
  ['/sales/new', '＋', 'Nouvelle commande'],
  ['/products', '▤', 'Produits'],
  ['/customers', '☺', 'Clients'],
  ['/sales', '⇧', 'Mes commandes'],
];

/** Le caissier encaisse les commandes transmises et imprime les tickets. */
const CASHIER_MENU = [
  ['/', '▦', 'Tableau de bord'],
  ['/caisse', '₳', 'Caisse'],
  ['/sales', '⇧', 'Commandes et ventes'],
  ['/payments', '≋', 'Mes encaissements'],
  ['/invoices', '≡', 'Factures et tickets'],
  ['/customers', '☺', 'Clients'],
  ['/products', '▤', 'Produits'],
];

const SPACE = { ADMIN: 'Espace administrateur', CAISSIER: 'Espace caisse', VENDEUR: 'Espace vendeur' };

export default function MainLayout() {
  const { user, isAdmin, isCashier, logout } = useAuth();
  const navigate = useNavigate();
  const menu = isAdmin ? ADMIN_MENU : isCashier ? CASHIER_MENU : SELLER_MENU;

  return (
    <div className="app">
      <aside className="sidebar no-print">
        <div className="brand">Gestion commerciale<small>{SPACE[user.role]}</small></div>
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
