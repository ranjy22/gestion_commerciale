# Gestion commerciale : achats, ventes, stocks et finances

Application web (monolithe modulaire) pour une seule entreprise, avec deux rôles : **Vendeur** (prise de commandes) et **Administrateur** (gestion complète, et c'est lui qui tient la caisse).

## Circuit de vente

```
CLIENT ──► VENDEUR ──────────────► CAISSE (administrateur) ────────► TICKET
           sélectionne les          l'administrateur prend en charge    imprimé
           produits, transmet       la commande, encaisse, confirme
           (EN_ATTENTE,             (EN_COURS_PAIEMENT ──► PAYEE,
            stock réservé)           stock décrémenté)
```

| Statut | Signification |
|---|---|
| `BROUILLON` | Commande en préparation par le vendeur |
| `EN_ATTENTE` | Transmise à la caisse ; le stock est réservé (30 min par défaut, réglable dans Paramètres) |
| `EN_COURS_PAIEMENT` | Prise en charge à la caisse ; personne d'autre ne peut l'encaisser |
| `PAYEE` | Paiement confirmé : vente terminée, stock décrémenté, ticket généré |
| `ANNULEE` | Annulée avant paiement (réservation libérée) |
| `REMBOURSEE` | Payée puis remboursée : stock réintégré, avoir émis ; jamais supprimée |

- **Caisse tenue par l'administrateur.** Le vendeur ne confirme jamais de paiement (refusé par le serveur). Si plusieurs comptes administrateurs encaissent en même temps, la prise en charge et l'encaissement verrouillent la commande en base (`SELECT … FOR UPDATE`) : une seule prise en charge réussit, et une commande ne peut pas être encaissée deux fois.
- **Réservation du stock.** Une réservation expirée est libérée automatiquement (tâche planifiée chaque minute). La commande reste dans la file ; à l'encaissement, le stock disponible est revérifié.
- **Traçabilité.** Chaque vente enregistre le vendeur qui a créé la commande et l'administrateur qui a reçu le paiement ; ce dernier est consultable dans l'application mais n'est pas imprimé sur le ticket.
- **Imprimante indisponible.** Le paiement est enregistré avant l'impression ; le ticket se réimprime depuis « Factures et tickets » (mention DUPLICATA), sans créer de nouvelle vente.
- **Détail et gros.** Le stock est toujours compté dans l'unité de base du produit (la pièce). Chaque produit peut avoir des conditionnements (« Carton de 24 », « Paquet de 6 »…), chacun avec son prix de vente, qui est le prix de gros, et son propre code-barres. À la vente, chaque ligne est à la pièce ou au carton : le stock baisse de quantité × coefficient. À l'achat, on commande et on réceptionne en cartons : le stock reçoit cartons × coefficient, et le coût d'une pièce vaut prix du carton / coefficient. Le ticket affiche ce qui a été vendu (« 2 Carton de 24 »).
- **Correspondance avec les tables proposées.** `orders` = `sales`, `order_items` = `sale_items`, `receipts` = `invoices` (tickets) ; le stock disponible est `products.quantity - products.reserved_quantity`.

| Couche | Technologie |
|---|---|
| Frontend | React 18 + JavaScript (Vite), React Router, Axios |
| Backend | Java 21, Spring Boot 3.5 (Web, Data JPA, Security, Validation) |
| Sécurité | Spring Security, JWT (jjwt), BCrypt |
| Base de données | PostgreSQL 16 |
| Migrations | Flyway (`backend/src/main/resources/db/migration`) |
| Documentation API | Swagger / OpenAPI (springdoc) |
| Factures | Tickets de caisse pour imprimante thermique 58 / 80 mm |

---

## 1. Base de données et migrations

### Création de la base (une seule fois)

```bash
psql -U postgres -h localhost -f backend/database/01_creer_base.sql
```

Le script crée le rôle `gestion_vente` (mot de passe `gestion_vente`) et la base `gestion_vente`.

### Application des migrations

Les migrations **Flyway** s'exécutent automatiquement au démarrage du backend :

| Version | Fichier | Contenu |
|---|---|---|
| V1 | `V1__schema_initial.sql` | Les 18 tables (users, roles, permissions, user_roles, user_permissions, login_history, company_settings, document_sequences, categories, products, customers, suppliers, payment_methods, purchases, purchase_items, sales, sale_items, stock_movements, payments, invoices, audit_logs), les contraintes et les index |
| V2 | `V2__donnees_initiales.sql` | Rôles, permissions du vendeur, modes de paiement (Espèces, MVola, Orange Money, Airtel Money, virement, chèque), paramètres de l'entreprise, compte administrateur |
| V3 | `V3__circuit_commande_caisse.sql` | Statuts des commandes, encaisseur et horodatages sur les ventes, réservation de stock (`products.reserved_quantity`), durée de réservation ; reprise des ventes existantes (`VALIDEE` → `PAYEE`) |
| V4 | `V4__repartition_vendeur_administrateur.sql` | Suppression des permissions qui donnaient au vendeur accès à l'argent ou aux tickets (encaisser, imprimer, crédit, annuler ses ventes) |
| V5 | `V5__modification_commande_avant_paiement.sql` | Le vendeur modifie sa commande sans permission spéciale tant qu'elle n'est pas prise en charge (suppression de `COMMANDE_MODIFIER`) |
| V6 | `V6__conditionnements_produits.sql` | Vente et achat en gros : table `product_packagings` (carton, paquet… avec coefficient, code-barres et prix), conditionnement mémorisé sur `sale_items` et `purchase_items` |

Hibernate est en `ddl-auto: validate` : il vérifie le schéma au démarrage mais ne le modifie jamais.
**Pour faire évoluer la base**, ajoutez un nouveau fichier `V7__description.sql`, sans jamais modifier une migration déjà appliquée.

L'historique des migrations appliquées se consulte dans la table `flyway_schema_history`.

### Compte initial

| Identifiant | Mot de passe |
|---|---|
| `admin` | `Admin@123` |

> **Changez ce mot de passe dès la première connexion** (menu *Mon compte*).

---

## 2. Lancer le backend

```bash
cd backend
./mvnw spring-boot:run          # Windows : mvnw.cmd spring-boot:run
```

- API : http://localhost:8080/api
- Swagger : http://localhost:8080/swagger-ui.html

Variables d'environnement (valeurs par défaut entre parenthèses) :

| Variable | Rôle |
|---|---|
| `DB_URL` (`jdbc:postgresql://localhost:5432/gestion_vente`) | URL JDBC |
| `DB_USERNAME` / `DB_PASSWORD` (`gestion_vente`) | Identifiants PostgreSQL |
| `JWT_SECRET` | Clé de signature JWT (**obligatoire en production**, au moins 32 caractères) |
| `JWT_EXPIRATION_MINUTES` (`720`) | Durée de validité du jeton |
| `CORS_ORIGINS` (`http://localhost:5173`) | Origines autorisées pour le frontend |

> `backend/.mvn/maven.config` force l'usage de `backend/.mvn/settings.xml` (Maven Central uniquement).
> Sans ce fichier, le dépôt Bonita déclaré dans `~/.m2/settings.xml` renvoie des pages HTML au lieu des POM et fait échouer le build.

## 3. Lancer le frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173 (le proxy Vite redirige /api vers le port 8080)
npm run build      # version de production dans frontend/dist
```

---

## 4. Impression des factures sur ticket

- À la validation d'une vente, la facture est générée automatiquement (`FAC-AAAA-NNNNNN`) et l'aperçu du ticket s'ouvre avec l'impression.
- L'imprimante thermique doit être **installée comme imprimante Windows**. Dans la boîte d'impression du navigateur, choisissez-la, avec des marges à « Aucune » et l'échelle à 100 %.
- La largeur du papier (**58 mm** ou **80 mm**), l'en-tête, le pied de ticket et les informations légales (NIF, STAT, RCS) se règlent dans **Paramètres**, avec un aperçu en direct.
- La longueur de la page est calculée selon le contenu : le ticket sort sur une seule bande continue.
- Le ticket comporte : informations de l'entreprise, numéro de facture, date, référence de commande, vendeur, client, produits, quantités, prix, remises, montant total, mode de paiement, montant donné, monnaie rendue et reste à payer. L'administrateur qui a encaissé n'y figure pas.
- Après chaque impression, le caissier confirme que le ticket est bien sorti. Si l'impression a échoué ou a été annulée, « Non, réimprimer » relance le même ticket sans le transformer en duplicata. Fermer la fenêtre sans répondre vaut confirmation. À la caisse, « Oui » ferme aussi la fenêtre pour passer au client suivant.
- Une fois l'original confirmé, toute nouvelle impression porte la mention **DUPLICATA**. Chaque impression confirmée est enregistrée dans le journal d'activité.
- Une vente annulée produit un **avoir** (`AV-…`), lui aussi imprimable. Chaque paiement dispose de son **reçu** sur ticket.

---

## 5. Règles de gestion appliquées côté backend

| Règle | Mise en œuvre |
|---|---|
| RG01 | `/api/users` est réservé au rôle ADMIN (`@PreAuthorize`) |
| RG02 | Un prix différent du catalogue exige la permission `VENTE_MODIFIER_PRIX` |
| RG03 / RG04 | La vente crée des mouvements `SORTIE_VENTE` ; le stock est contrôlé sur des lignes verrouillées |
| RG05 | Le stock n'augmente qu'à la réception d'un achat (`ENTREE_ACHAT`), qui peut être partielle |
| RG06 | Ajustements et inventaires exigent une justification obligatoire |
| RG07 | `sales.seller_id` reçoit l'utilisateur authentifié, jamais une valeur envoyée par le client |
| RG08 | Tous les montants sont recalculés par le serveur |
| RG09 | Les paiements partiels mettent à jour le solde et le statut (`NON_PAYEE` / `PARTIELLE` / `PAYEE`) |
| RG10 | Annulations (motif, auteur, date), avoir et remboursement sont historisés dans `audit_logs` |
| RG11 / RG12 | Le vendeur ne voit que ses propres opérations ; les rapports globaux sont réservés à l'ADMIN |

**Ventes simultanées.** `SaleService.create` est `@Transactional` et verrouille les produits avec `SELECT … FOR UPDATE`, dans l'ordre des identifiants pour éviter les interblocages. Si deux vendeurs vendent le dernier article en même temps, la seconde transaction attend la fin de la première, relit le stock et échoue avec « Stock insuffisant ». La contrainte `CHECK (quantity >= 0)` sert de garde-fou ultime.

**Répartition des tâches.**

| Vendeur | Administrateur |
|---|---|
| Consulter le catalogue et la disponibilité | Tout ce que fait le vendeur |
| Composer la commande, calculer le total | Caisse : prise en charge, encaissement, monnaie, tickets et reçus |
| Transmettre la commande à la caisse | Remboursements, avoirs, encaissement des soldes à crédit |
| Suivre ses commandes, annuler celles non payées | Produits, catégories, stocks, inventaires, achats, fournisseurs |
| Demander l'annulation d'une vente payée | Utilisateurs, paramètres, rapports, journal d'activité |

**Interface du vendeur** (menu : Tableau de bord, Nouvelle commande, Mes commandes, Catalogue des produits, Mon profil) :
tableau de bord limité à ses commandes (du jour, en attente, payées, annulées, dernières commandes) ; prise de commande avec
recherche, filtre par catégorie, disponibilité, boutons + / −, récapitulatif et bouton unique « Enregistrer la commande »
(référence générée, transmission automatique à la caisse) ; il peut modifier ou annuler sa commande tant que la caisse ne l'a
pas prise en charge, puis plus du tout.

**Permissions configurables du vendeur** (écran *Utilisateurs*), toutes liées à la prise de commande : remises, modification du prix, création et modification de clients. Le vendeur ne touche jamais à l'argent : pour une vente payée, il envoie une *demande d'annulation* que l'administrateur accepte (remboursement) ou refuse.

---

## 6. Structure

```
backend/src/main/java/com/gestion/
  config/ security/ common/ auth/ user/ product/ category/ customer/ supplier/
  purchase/ sale/ inventory/ payment/ invoice/ reporting/ audit/ settings/
frontend/src/
  assets/ components/ layouts/ pages/{auth,dashboard,products,categories,sales,purchases,
  inventory,customers,suppliers,payments,invoices,reports,users,settings,audit}/
  services/ hooks/ contexts/ routes/ utils/
```

## 7. Sauvegarde PostgreSQL

```bash
pg_dump -U gestion_vente -h localhost -F c -f sauvegarde_$(date +%F).dump gestion_vente
pg_restore -U gestion_vente -h localhost -d gestion_vente --clean sauvegarde_AAAA-MM-JJ.dump
```
