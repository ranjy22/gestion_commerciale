-- =====================================================================
-- V2 : Données de référence et compte administrateur initial
-- =====================================================================

-- pgcrypto est une extension "trusted" depuis PostgreSQL 13 : le propriétaire
-- de la base peut l'activer. Elle sert uniquement à hacher (BCrypt) le mot de
-- passe de l'administrateur initial.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Deux rôles uniquement
INSERT INTO roles (code, libelle) VALUES
    ('ADMIN',   'Administrateur'),
    ('VENDEUR', 'Vendeur');

-- Permissions configurables du vendeur (l'administrateur possède implicitement toutes les permissions)
INSERT INTO permissions (code, libelle, description) VALUES
    ('VENTE_REMISE',        'Appliquer des remises',          'Autorise les remises sur les lignes et sur le total d''une vente'),
    ('VENTE_CREDIT',        'Ventes à crédit',                'Autorise une vente non soldée (paiement partiel ou nul)'),
    ('VENTE_MODIFIER_PRIX', 'Modifier le prix de vente',      'Autorise la saisie d''un prix unitaire différent du prix catalogue'),
    ('VENTE_ANNULER',       'Annuler ses ventes',             'Autorise l''annulation directe de ses propres ventes'),
    ('CAISSE_ENCAISSER',    'Encaisser des paiements',        'Autorise l''enregistrement des paiements clients'),
    ('FACTURE_IMPRIMER',    'Imprimer factures et reçus',     'Autorise l''impression des tickets de facture et des reçus'),
    ('CLIENT_CREER',        'Créer des clients',              'Autorise la création de nouveaux clients'),
    ('CLIENT_MODIFIER',     'Modifier des clients',           'Autorise la modification des fiches clients');

-- Paramètres de l'entreprise (à personnaliser dans l'écran Paramètres)
INSERT INTO company_settings (id, name, address, phone, currency_code, currency_symbol, ticket_width_mm,
                              ticket_header, ticket_footer)
VALUES (1, 'Mon Entreprise', 'Antananarivo, Madagascar', '+261 34 00 000 00', 'MGA', 'Ar', 80,
        NULL, 'Merci de votre visite !');

-- Modes de paiement par défaut
INSERT INTO payment_methods (code, name, type) VALUES
    ('ESPECES',      'Espèces',       'ESPECES'),
    ('MVOLA',        'MVola',         'MOBILE_MONEY'),
    ('ORANGE_MONEY', 'Orange Money',  'MOBILE_MONEY'),
    ('AIRTEL_MONEY', 'Airtel Money',  'MOBILE_MONEY'),
    ('VIREMENT',     'Virement bancaire', 'BANQUE'),
    ('CHEQUE',       'Chèque',        'BANQUE');

-- Administrateur initial : identifiant "admin" / mot de passe "Admin@123"
-- (à changer dès la première connexion)
INSERT INTO users (username, password_hash, full_name, email, active)
VALUES ('admin', crypt('Admin@123', gen_salt('bf', 10)), 'Administrateur', NULL, TRUE);

INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u, roles r WHERE u.username = 'admin' AND r.code = 'ADMIN';

-- Catégorie par défaut
INSERT INTO categories (name, description) VALUES ('Divers', 'Catégorie par défaut');
