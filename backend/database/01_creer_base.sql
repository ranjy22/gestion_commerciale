-- À exécuter une seule fois avec un compte superutilisateur (ex. postgres) :
--   psql -U postgres -f database/01_creer_base.sql
-- Les tables sont ensuite créées automatiquement par Flyway au démarrage de l'application.

CREATE ROLE gestion_vente WITH LOGIN PASSWORD 'gestion_vente';
CREATE DATABASE gestion_vente OWNER gestion_vente ENCODING 'UTF8' TEMPLATE template0;
