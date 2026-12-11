-- =====================================================================
-- V4 : répartition définitive des tâches
--   VENDEUR        : prend les commandes, calcule les totaux, transmet à la caisse
--   ADMINISTRATEUR : tout le reste (caisse, paiements, tickets, remboursements,
--                    produits, stocks, achats, utilisateurs, rapports...)
-- Les permissions qui donnaient au vendeur accès à l'argent ou aux tickets disparaissent.
-- =====================================================================

DELETE FROM user_permissions
WHERE permission_id IN (SELECT id FROM permissions
                        WHERE code IN ('CAISSE_ENCAISSER', 'FACTURE_IMPRIMER', 'VENTE_CREDIT', 'VENTE_ANNULER'));

DELETE FROM permissions
WHERE code IN ('CAISSE_ENCAISSER', 'FACTURE_IMPRIMER', 'VENTE_CREDIT', 'VENTE_ANNULER');

-- Libellés des permissions restantes, toutes liées à la prise de commande
UPDATE permissions SET description = 'Autorise les remises sur les lignes et sur le total d''une commande'
WHERE code = 'VENTE_REMISE';
UPDATE permissions SET description = 'Autorise la saisie d''un prix unitaire différent du prix catalogue dans une commande'
WHERE code = 'VENTE_MODIFIER_PRIX';
UPDATE permissions SET description = 'Autorise la création d''un client pendant la prise de commande'
WHERE code = 'CLIENT_CREER';
