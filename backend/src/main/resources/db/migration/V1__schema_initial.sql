-- =====================================================================
-- V1 : Schéma initial de l'application de gestion commerciale
-- SGBD : PostgreSQL
-- =====================================================================

-- ---------------------------------------------------------------------
-- Utilisateurs, rôles et permissions
-- ---------------------------------------------------------------------
CREATE TABLE roles (
    id          BIGSERIAL PRIMARY KEY,
    code        VARCHAR(30)  NOT NULL UNIQUE,
    libelle     VARCHAR(100) NOT NULL
);

CREATE TABLE permissions (
    id          BIGSERIAL PRIMARY KEY,
    code        VARCHAR(60)  NOT NULL UNIQUE,
    libelle     VARCHAR(150) NOT NULL,
    description VARCHAR(255)
);

CREATE TABLE users (
    id              BIGSERIAL PRIMARY KEY,
    username        VARCHAR(50)  NOT NULL UNIQUE,
    password_hash   VARCHAR(100) NOT NULL,
    full_name       VARCHAR(150) NOT NULL,
    email           VARCHAR(150),
    phone           VARCHAR(30),
    active          BOOLEAN      NOT NULL DEFAULT TRUE,
    deleted         BOOLEAN      NOT NULL DEFAULT FALSE,
    last_login_at   TIMESTAMP,
    created_at      TIMESTAMP    NOT NULL DEFAULT now(),
    updated_at      TIMESTAMP    NOT NULL DEFAULT now()
);

CREATE TABLE user_roles (
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    role_id BIGINT NOT NULL REFERENCES roles (id),
    PRIMARY KEY (user_id, role_id)
);

-- Permissions détaillées accordées individuellement (configurables par l'administrateur)
CREATE TABLE user_permissions (
    user_id       BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    permission_id BIGINT NOT NULL REFERENCES permissions (id),
    PRIMARY KEY (user_id, permission_id)
);

CREATE TABLE login_history (
    id          BIGSERIAL PRIMARY KEY,
    user_id     BIGINT REFERENCES users (id),
    username    VARCHAR(50)  NOT NULL,
    success     BOOLEAN      NOT NULL,
    message     VARCHAR(255),
    ip_address  VARCHAR(64),
    user_agent  VARCHAR(255),
    created_at  TIMESTAMP    NOT NULL DEFAULT now()
);
CREATE INDEX idx_login_history_user ON login_history (user_id);
CREATE INDEX idx_login_history_date ON login_history (created_at);

-- ---------------------------------------------------------------------
-- Paramètres de l'entreprise (une seule entreprise)
-- ---------------------------------------------------------------------
CREATE TABLE company_settings (
    id               BIGINT PRIMARY KEY,
    name             VARCHAR(150) NOT NULL,
    address          VARCHAR(255),
    phone            VARCHAR(50),
    email            VARCHAR(150),
    nif              VARCHAR(50),
    stat             VARCHAR(50),
    rcs              VARCHAR(50),
    currency_code    VARCHAR(10)  NOT NULL DEFAULT 'MGA',
    currency_symbol  VARCHAR(10)  NOT NULL DEFAULT 'Ar',
    ticket_width_mm  INTEGER      NOT NULL DEFAULT 80,
    ticket_header    VARCHAR(255),
    ticket_footer    VARCHAR(255),
    updated_at       TIMESTAMP    NOT NULL DEFAULT now(),
    CONSTRAINT chk_company_single_row CHECK (id = 1),
    CONSTRAINT chk_ticket_width CHECK (ticket_width_mm IN (58, 80))
);

-- Numérotation des documents (factures, ventes, achats, reçus...)
CREATE TABLE document_sequences (
    prefix      VARCHAR(10) NOT NULL,
    year        INTEGER     NOT NULL,
    last_value  BIGINT      NOT NULL,
    PRIMARY KEY (prefix, year)
);

-- ---------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------
CREATE TABLE categories (
    id          BIGSERIAL PRIMARY KEY,
    name        VARCHAR(100) NOT NULL UNIQUE,
    description VARCHAR(255),
    active      BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMP    NOT NULL DEFAULT now(),
    updated_at  TIMESTAMP    NOT NULL DEFAULT now()
);

CREATE TABLE products (
    id              BIGSERIAL PRIMARY KEY,
    sku             VARCHAR(50)    NOT NULL UNIQUE,
    barcode         VARCHAR(64)    UNIQUE,
    name            VARCHAR(150)   NOT NULL,
    description     TEXT,
    category_id     BIGINT         REFERENCES categories (id),
    purchase_price  NUMERIC(15, 2) NOT NULL DEFAULT 0,
    sale_price      NUMERIC(15, 2) NOT NULL DEFAULT 0,
    quantity        NUMERIC(15, 3) NOT NULL DEFAULT 0,
    min_stock       NUMERIC(15, 3) NOT NULL DEFAULT 0,
    unit            VARCHAR(20)    NOT NULL DEFAULT 'pièce',
    active          BOOLEAN        NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMP      NOT NULL DEFAULT now(),
    updated_at      TIMESTAMP      NOT NULL DEFAULT now(),
    CONSTRAINT chk_product_purchase_price CHECK (purchase_price >= 0),
    CONSTRAINT chk_product_sale_price CHECK (sale_price >= 0),
    -- Garde-fou ultime : le stock ne peut jamais devenir négatif
    CONSTRAINT chk_product_quantity CHECK (quantity >= 0),
    CONSTRAINT chk_product_min_stock CHECK (min_stock >= 0)
);
CREATE INDEX idx_products_category ON products (category_id);
CREATE INDEX idx_products_name ON products (lower(name));

-- ---------------------------------------------------------------------
-- Tiers
-- ---------------------------------------------------------------------
CREATE TABLE customers (
    id          BIGSERIAL PRIMARY KEY,
    name        VARCHAR(150) NOT NULL,
    phone       VARCHAR(50),
    email       VARCHAR(150),
    address     VARCHAR(255),
    nif         VARCHAR(50),
    stat        VARCHAR(50),
    notes       TEXT,
    active      BOOLEAN      NOT NULL DEFAULT TRUE,
    created_by  BIGINT       REFERENCES users (id),
    created_at  TIMESTAMP    NOT NULL DEFAULT now(),
    updated_at  TIMESTAMP    NOT NULL DEFAULT now()
);
CREATE INDEX idx_customers_name ON customers (lower(name));
CREATE INDEX idx_customers_phone ON customers (phone);

CREATE TABLE suppliers (
    id            BIGSERIAL PRIMARY KEY,
    name          VARCHAR(150) NOT NULL,
    contact_name  VARCHAR(150),
    phone         VARCHAR(50),
    email         VARCHAR(150),
    address       VARCHAR(255),
    nif           VARCHAR(50),
    stat          VARCHAR(50),
    notes         TEXT,
    active        BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMP    NOT NULL DEFAULT now(),
    updated_at    TIMESTAMP    NOT NULL DEFAULT now()
);
CREATE INDEX idx_suppliers_name ON suppliers (lower(name));

-- ---------------------------------------------------------------------
-- Modes de paiement (configurables)
-- ---------------------------------------------------------------------
CREATE TABLE payment_methods (
    id          BIGSERIAL PRIMARY KEY,
    code        VARCHAR(30)  NOT NULL UNIQUE,
    name        VARCHAR(100) NOT NULL,
    type        VARCHAR(20)  NOT NULL,
    active      BOOLEAN      NOT NULL DEFAULT TRUE,
    CONSTRAINT chk_payment_method_type CHECK (type IN ('ESPECES', 'MOBILE_MONEY', 'BANQUE', 'AUTRE'))
);

-- ---------------------------------------------------------------------
-- Achats
-- ---------------------------------------------------------------------
CREATE TABLE purchases (
    id              BIGSERIAL PRIMARY KEY,
    reference       VARCHAR(30)    NOT NULL UNIQUE,
    supplier_id     BIGINT         NOT NULL REFERENCES suppliers (id),
    status          VARCHAR(30)    NOT NULL,
    order_date      DATE           NOT NULL,
    expected_date   DATE,
    total_amount    NUMERIC(15, 2) NOT NULL DEFAULT 0,
    amount_paid     NUMERIC(15, 2) NOT NULL DEFAULT 0,
    notes           TEXT,
    created_by      BIGINT         NOT NULL REFERENCES users (id),
    validated_by    BIGINT         REFERENCES users (id),
    validated_at    TIMESTAMP,
    cancelled_by    BIGINT         REFERENCES users (id),
    cancelled_at    TIMESTAMP,
    cancel_reason   VARCHAR(255),
    created_at      TIMESTAMP      NOT NULL DEFAULT now(),
    updated_at      TIMESTAMP      NOT NULL DEFAULT now(),
    CONSTRAINT chk_purchase_status CHECK (status IN ('BROUILLON', 'EN_ATTENTE_VALIDATION', 'COMMANDE',
                                                     'PARTIELLEMENT_RECEPTIONNE', 'RECEPTIONNE', 'ANNULE')),
    CONSTRAINT chk_purchase_amounts CHECK (total_amount >= 0 AND amount_paid >= 0)
);
CREATE INDEX idx_purchases_supplier ON purchases (supplier_id);
CREATE INDEX idx_purchases_status ON purchases (status);
CREATE INDEX idx_purchases_date ON purchases (order_date);

CREATE TABLE purchase_items (
    id                 BIGSERIAL PRIMARY KEY,
    purchase_id        BIGINT         NOT NULL REFERENCES purchases (id) ON DELETE CASCADE,
    product_id         BIGINT         NOT NULL REFERENCES products (id),
    quantity_ordered   NUMERIC(15, 3) NOT NULL,
    quantity_received  NUMERIC(15, 3) NOT NULL DEFAULT 0,
    -- prix historique : non impacté par une modification ultérieure du produit
    unit_price         NUMERIC(15, 2) NOT NULL,
    line_total         NUMERIC(15, 2) NOT NULL,
    CONSTRAINT chk_purchase_item_qty CHECK (quantity_ordered > 0 AND quantity_received >= 0
                                            AND quantity_received <= quantity_ordered),
    CONSTRAINT chk_purchase_item_price CHECK (unit_price >= 0)
);
CREATE INDEX idx_purchase_items_purchase ON purchase_items (purchase_id);
CREATE INDEX idx_purchase_items_product ON purchase_items (product_id);

-- ---------------------------------------------------------------------
-- Ventes
-- ---------------------------------------------------------------------
CREATE TABLE sales (
    id                      BIGSERIAL PRIMARY KEY,
    reference               VARCHAR(30)    NOT NULL UNIQUE,
    customer_id             BIGINT         REFERENCES customers (id),
    seller_id               BIGINT         NOT NULL REFERENCES users (id),
    sale_date               TIMESTAMP      NOT NULL DEFAULT now(),
    status                  VARCHAR(20)    NOT NULL,
    payment_status          VARCHAR(20)    NOT NULL,
    subtotal                NUMERIC(15, 2) NOT NULL,
    discount_amount         NUMERIC(15, 2) NOT NULL DEFAULT 0,
    total_amount            NUMERIC(15, 2) NOT NULL,
    amount_paid             NUMERIC(15, 2) NOT NULL DEFAULT 0,
    amount_tendered         NUMERIC(15, 2),
    change_due              NUMERIC(15, 2),
    notes                   TEXT,
    cancel_requested        BOOLEAN        NOT NULL DEFAULT FALSE,
    cancel_request_reason   VARCHAR(255),
    cancel_requested_by     BIGINT         REFERENCES users (id),
    cancel_requested_at     TIMESTAMP,
    cancelled_by            BIGINT         REFERENCES users (id),
    cancelled_at            TIMESTAMP,
    cancel_reason           VARCHAR(255),
    created_at              TIMESTAMP      NOT NULL DEFAULT now(),
    updated_at              TIMESTAMP      NOT NULL DEFAULT now(),
    CONSTRAINT chk_sale_status CHECK (status IN ('VALIDEE', 'ANNULEE')),
    CONSTRAINT chk_sale_payment_status CHECK (payment_status IN ('NON_PAYEE', 'PARTIELLE', 'PAYEE')),
    CONSTRAINT chk_sale_amounts CHECK (subtotal >= 0 AND discount_amount >= 0 AND total_amount >= 0
                                       AND amount_paid >= 0)
);
CREATE INDEX idx_sales_seller ON sales (seller_id);
CREATE INDEX idx_sales_customer ON sales (customer_id);
CREATE INDEX idx_sales_date ON sales (sale_date);
CREATE INDEX idx_sales_status ON sales (status);

CREATE TABLE sale_items (
    id               BIGSERIAL PRIMARY KEY,
    sale_id          BIGINT         NOT NULL REFERENCES sales (id) ON DELETE CASCADE,
    product_id       BIGINT         NOT NULL REFERENCES products (id),
    -- instantané du produit au moment de la vente (prix historiques)
    product_name     VARCHAR(150)   NOT NULL,
    product_sku      VARCHAR(50)    NOT NULL,
    unit             VARCHAR(20)    NOT NULL,
    quantity         NUMERIC(15, 3) NOT NULL,
    unit_price       NUMERIC(15, 2) NOT NULL,
    unit_cost        NUMERIC(15, 2) NOT NULL DEFAULT 0,
    discount_amount  NUMERIC(15, 2) NOT NULL DEFAULT 0,
    line_total       NUMERIC(15, 2) NOT NULL,
    CONSTRAINT chk_sale_item_qty CHECK (quantity > 0),
    CONSTRAINT chk_sale_item_amounts CHECK (unit_price >= 0 AND discount_amount >= 0 AND line_total >= 0)
);
CREATE INDEX idx_sale_items_sale ON sale_items (sale_id);
CREATE INDEX idx_sale_items_product ON sale_items (product_id);

-- ---------------------------------------------------------------------
-- Mouvements de stock
-- ---------------------------------------------------------------------
CREATE TABLE stock_movements (
    id               BIGSERIAL PRIMARY KEY,
    product_id       BIGINT         NOT NULL REFERENCES products (id),
    type             VARCHAR(30)    NOT NULL,
    quantity         NUMERIC(15, 3) NOT NULL,   -- signée : + entrée / - sortie
    stock_before     NUMERIC(15, 3) NOT NULL,
    stock_after      NUMERIC(15, 3) NOT NULL,
    reason           VARCHAR(255),
    reference_type   VARCHAR(20),
    reference_id     BIGINT,
    reference_label  VARCHAR(50),
    user_id          BIGINT         NOT NULL REFERENCES users (id),
    created_at       TIMESTAMP      NOT NULL DEFAULT now(),
    CONSTRAINT chk_stock_movement_type CHECK (type IN ('STOCK_INITIAL', 'ENTREE_ACHAT', 'SORTIE_VENTE',
                                                       'ANNULATION_VENTE', 'RETOUR_CLIENT', 'RETOUR_FOURNISSEUR',
                                                       'AJUSTEMENT_ENTREE', 'AJUSTEMENT_SORTIE', 'INVENTAIRE')),
    CONSTRAINT chk_stock_after CHECK (stock_after >= 0)
);
CREATE INDEX idx_stock_movements_product ON stock_movements (product_id);
CREATE INDEX idx_stock_movements_date ON stock_movements (created_at);
CREATE INDEX idx_stock_movements_ref ON stock_movements (reference_type, reference_id);

-- ---------------------------------------------------------------------
-- Paiements (encaissements clients / décaissements fournisseurs)
-- ---------------------------------------------------------------------
CREATE TABLE payments (
    id                 BIGSERIAL PRIMARY KEY,
    reference          VARCHAR(30)    NOT NULL UNIQUE,
    direction          VARCHAR(20)    NOT NULL,
    status             VARCHAR(20)    NOT NULL DEFAULT 'VALIDE',
    sale_id            BIGINT         REFERENCES sales (id),
    purchase_id        BIGINT         REFERENCES purchases (id),
    customer_id        BIGINT         REFERENCES customers (id),
    supplier_id        BIGINT         REFERENCES suppliers (id),
    payment_method_id  BIGINT         NOT NULL REFERENCES payment_methods (id),
    amount             NUMERIC(15, 2) NOT NULL,
    payment_date       TIMESTAMP      NOT NULL DEFAULT now(),
    transaction_ref    VARCHAR(100),
    notes              VARCHAR(255),
    created_by         BIGINT         NOT NULL REFERENCES users (id),
    cancelled_by       BIGINT         REFERENCES users (id),
    cancelled_at       TIMESTAMP,
    cancel_reason      VARCHAR(255),
    created_at         TIMESTAMP      NOT NULL DEFAULT now(),
    CONSTRAINT chk_payment_direction CHECK (direction IN ('ENCAISSEMENT', 'DECAISSEMENT')),
    CONSTRAINT chk_payment_status CHECK (status IN ('VALIDE', 'ANNULE')),
    CONSTRAINT chk_payment_amount CHECK (amount > 0)
);
CREATE INDEX idx_payments_sale ON payments (sale_id);
CREATE INDEX idx_payments_purchase ON payments (purchase_id);
CREATE INDEX idx_payments_date ON payments (payment_date);

-- ---------------------------------------------------------------------
-- Factures et avoirs
-- ---------------------------------------------------------------------
CREATE TABLE invoices (
    id                   BIGSERIAL PRIMARY KEY,
    number               VARCHAR(30)    NOT NULL UNIQUE,
    type                 VARCHAR(10)    NOT NULL,
    status               VARCHAR(10)    NOT NULL DEFAULT 'EMISE',
    sale_id              BIGINT         NOT NULL REFERENCES sales (id),
    original_invoice_id  BIGINT         REFERENCES invoices (id),
    issue_date           TIMESTAMP      NOT NULL DEFAULT now(),
    total_amount         NUMERIC(15, 2) NOT NULL,
    print_count          INTEGER        NOT NULL DEFAULT 0,
    last_printed_at      TIMESTAMP,
    created_by           BIGINT         NOT NULL REFERENCES users (id),
    created_at           TIMESTAMP      NOT NULL DEFAULT now(),
    CONSTRAINT chk_invoice_type CHECK (type IN ('FACTURE', 'AVOIR')),
    CONSTRAINT chk_invoice_status CHECK (status IN ('EMISE', 'ANNULEE'))
);
CREATE INDEX idx_invoices_sale ON invoices (sale_id);
CREATE INDEX idx_invoices_date ON invoices (issue_date);

-- ---------------------------------------------------------------------
-- Journal d'audit
-- ---------------------------------------------------------------------
CREATE TABLE audit_logs (
    id           BIGSERIAL PRIMARY KEY,
    user_id      BIGINT       REFERENCES users (id),
    username     VARCHAR(50),
    action       VARCHAR(50)  NOT NULL,
    entity_type  VARCHAR(50),
    entity_id    BIGINT,
    details      TEXT,
    ip_address   VARCHAR(64),
    created_at   TIMESTAMP    NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_logs_user ON audit_logs (user_id);
CREATE INDEX idx_audit_logs_date ON audit_logs (created_at);
CREATE INDEX idx_audit_logs_entity ON audit_logs (entity_type, entity_id);
