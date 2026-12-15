-- =====================================================================
-- V6 : vente et achat en gros (cartons, paquets…) et au détail (pièce)
--
-- Le stock reste toujours compté dans l'unité de base du produit (products.unit).
-- Un conditionnement regroupe un nombre fixe d'unités de base (coefficient) et
-- possède son propre prix de vente : c'est le prix de gros.
-- =====================================================================

CREATE TABLE product_packagings (
    id          BIGSERIAL PRIMARY KEY,
    product_id  BIGINT         NOT NULL REFERENCES products (id) ON DELETE CASCADE,
    name        VARCHAR(30)    NOT NULL,                 -- ex. « Carton », « Paquet »
    factor      NUMERIC(15, 3) NOT NULL,                 -- nombre d'unités de base (ex. 24 pièces)
    barcode     VARCHAR(64)    UNIQUE,                   -- code-barres du carton, distinct de celui de la pièce
    sale_price  NUMERIC(15, 2) NOT NULL DEFAULT 0,       -- prix de vente du conditionnement entier
    active      BOOLEAN        NOT NULL DEFAULT TRUE,
    CONSTRAINT chk_packaging_factor CHECK (factor > 0),
    CONSTRAINT chk_packaging_sale_price CHECK (sale_price >= 0)
);
CREATE UNIQUE INDEX ux_packaging_product_name ON product_packagings (product_id, lower(name));
CREATE INDEX idx_packaging_product ON product_packagings (product_id);

-- Lignes de vente : sale_items.quantity reste en unités de base (stock, réservations, marge,
-- rapports inchangés). Pour une vente au conditionnement, on mémorise ce qui a été vendu :
-- unit_price est alors le prix d'UN conditionnement et packaging_quantity le nombre vendu.
ALTER TABLE sale_items
    ADD COLUMN packaging_id       BIGINT REFERENCES product_packagings (id) ON DELETE SET NULL,
    ADD COLUMN packaging_name     VARCHAR(30),
    ADD COLUMN packaging_factor   NUMERIC(15, 3) NOT NULL DEFAULT 1,
    ADD COLUMN packaging_quantity NUMERIC(15, 3),
    ADD CONSTRAINT chk_sale_item_packaging CHECK (packaging_factor > 0
        AND (packaging_quantity IS NULL OR packaging_quantity > 0));

-- Lignes d'achat : quantités commandées / reçues et prix exprimés dans l'unité d'achat
-- (le conditionnement s'il y en a un). À la réception, le stock reçoit quantité × coefficient.
ALTER TABLE purchase_items
    ADD COLUMN packaging_id     BIGINT REFERENCES product_packagings (id) ON DELETE SET NULL,
    ADD COLUMN packaging_name   VARCHAR(30),
    ADD COLUMN packaging_factor NUMERIC(15, 3) NOT NULL DEFAULT 1,
    ADD CONSTRAINT chk_purchase_item_packaging CHECK (packaging_factor > 0);
