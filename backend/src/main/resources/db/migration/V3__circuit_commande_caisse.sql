-- =====================================================================
-- V3 : circuit de vente en deux temps
--   VENDEUR        : prend la commande et la transmet à la caisse
--   ADMINISTRATEUR : tient la caisse — prend en charge la commande, encaisse, imprime le ticket
-- Les deux rôles initiaux sont conservés (pas de rôle supplémentaire).
-- La table "sales" porte désormais les commandes (une commande payée = une vente).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------
INSERT INTO permissions (code, libelle, description) VALUES
    ('COMMANDE_MODIFIER', 'Modifier une commande transmise',
     'Autorise le vendeur à modifier une commande déjà transmise à la caisse, tant qu''elle n''est pas prise en charge');

-- Le vendeur ne manipule plus la caisse : il ne confirme aucun paiement et n'imprime pas les tickets
DELETE FROM user_permissions up
USING user_roles ur, roles r, permissions p
WHERE up.user_id = ur.user_id AND ur.role_id = r.id AND r.code = 'VENDEUR'
  AND up.permission_id = p.id AND p.code IN ('CAISSE_ENCAISSER', 'FACTURE_IMPRIMER');

-- ---------------------------------------------------------------------
-- Réservation de stock : quantité réservée par les commandes transmises
-- (stock disponible = quantity - reserved_quantity)
-- ---------------------------------------------------------------------
ALTER TABLE products
    ADD COLUMN reserved_quantity NUMERIC(15, 3) NOT NULL DEFAULT 0,
    ADD CONSTRAINT chk_product_reserved CHECK (reserved_quantity >= 0);

-- ---------------------------------------------------------------------
-- Statuts des commandes
--   BROUILLON          : en préparation par le vendeur
--   EN_ATTENTE         : transmise à la caisse
--   EN_COURS_PAIEMENT  : prise en charge à la caisse (verrou anti double encaissement)
--   PAYEE              : paiement confirmé, stock décrémenté, vente terminée
--   ANNULEE            : annulée avant paiement
--   REMBOURSEE         : payée puis remboursée (stock réintégré, avoir émis)
-- ---------------------------------------------------------------------
ALTER TABLE sales DROP CONSTRAINT chk_sale_status;

-- Reprise des ventes existantes (elles étaient validées et encaissées directement)
UPDATE sales SET status = 'PAYEE' WHERE status = 'VALIDEE';
UPDATE sales SET status = 'REMBOURSEE' WHERE status = 'ANNULEE' AND amount_paid > 0;

ALTER TABLE sales ADD CONSTRAINT chk_sale_status
    CHECK (status IN ('BROUILLON', 'EN_ATTENTE', 'EN_COURS_PAIEMENT', 'PAYEE', 'ANNULEE', 'REMBOURSEE'));

-- cashier_id : administrateur ayant pris en charge / encaissé la commande (traçabilité)
ALTER TABLE sales
    ADD COLUMN cashier_id              BIGINT REFERENCES users (id),
    ADD COLUMN submitted_at            TIMESTAMP,
    ADD COLUMN taken_at                TIMESTAMP,
    ADD COLUMN paid_at                 TIMESTAMP,
    ADD COLUMN stock_reserved          BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN reservation_expires_at  TIMESTAMP;

UPDATE sales SET submitted_at = sale_date, paid_at = sale_date, cashier_id = seller_id
WHERE status IN ('PAYEE', 'REMBOURSEE');

CREATE INDEX idx_sales_queue ON sales (status, submitted_at);
CREATE INDEX idx_sales_cashier ON sales (cashier_id);
CREATE INDEX idx_sales_paid_at ON sales (paid_at);
CREATE INDEX idx_sales_reservation ON sales (reservation_expires_at) WHERE stock_reserved;

-- ---------------------------------------------------------------------
-- Durée de réservation du stock (minutes), réglable dans Paramètres
-- ---------------------------------------------------------------------
ALTER TABLE company_settings
    ADD COLUMN reservation_minutes INTEGER NOT NULL DEFAULT 30,
    ADD CONSTRAINT chk_reservation_minutes CHECK (reservation_minutes BETWEEN 5 AND 1440);
