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

/**
 * Le vendeur prend les commandes : interface réduite à l'essentiel, sans caisse, administration
 * ni tableau de bord. Il arrive directement sur « Nouvelle commande ».
 */
const SELLER_MENU = [
  ['/sales/new', '＋', 'Nouvelle commande'],
  ['/sales', '☰', 'Mes commandes'],
  ['/products', '▤', 'Catalogue des produits'],
  ['/profile', '☺', 'Mon profil'],
];

/** Icône de déconnexion : porte ouverte et flèche de sortie. */
function LogoutIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="M16 17l5-5-5-5" />
      <path d="M21 12H9" />
    </svg>
  );
}

const SPACE = { ADMIN: 'Espace administrateur et caisse', VENDEUR: 'Espace vendeur' };

/** Initiales affichées dans l'avatar : première lettre des deux premiers mots, ou deux lettres d'un mot seul. */
function initials(name) {
  const words = (name || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const letters = words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[1][0];
  return letters.toUpperCase();
}

export default function MainLayout() {
  const { user, isAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const menu = isAdmin ? ADMIN_MENU : SELLER_MENU;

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
          <div className="user-box">
            <span className="avatar" aria-hidden="true">{initials(user.fullName)}</span>
            <div className="user-info">
              <NavLink to="/profile" className="who" title="Mon compte">{user.fullName}</NavLink>
              <div className="user-role">{label(user.role)}</div>
            </div>
            <button type="button" className="icon-btn logout-btn" aria-label="Déconnexion" title="Déconnexion"
              onClick={async () => { await logout(); navigate('/login'); }}>
              <LogoutIcon />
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
