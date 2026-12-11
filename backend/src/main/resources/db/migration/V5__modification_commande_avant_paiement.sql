-- =====================================================================
-- V5 : le vendeur peut modifier sa commande tant qu'elle n'est pas prise
-- en charge à la caisse (règle par défaut) : la permission dédiée disparaît.
-- Après la prise en charge, plus aucune modification n'est possible.
-- =====================================================================

DELETE FROM user_permissions
WHERE permission_id IN (SELECT id FROM permissions WHERE code = 'COMMANDE_MODIFIER');

DELETE FROM permissions WHERE code = 'COMMANDE_MODIFIER';
