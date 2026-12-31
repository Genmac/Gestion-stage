-- db/schema.sql
-- Structure complète de la base (parcours 1).
-- Complétée le 14 décembre par les e-mails (accès, mot de passe oublié) et les campagnes (parcours 2 et 3).
-- Exécuté par db/schema.js (npm run db:schema). Les DROP du début effacent tout :

-- Nettoyage des anciennes tables si elles existent
-- dans l'ordre inverse de la création
DROP TABLE IF EXISTS envois_cv_candidatures CASCADE;
DROP TABLE IF EXISTS envois_cv CASCADE;
DROP TABLE IF EXISTS candidatures CASCADE;
DROP TABLE IF EXISTS reinitialisations_mot_de_passe CASCADE;
DROP TABLE IF EXISTS notifications CASCADE;
DROP TABLE IF EXISTS historique CASCADE;
DROP TABLE IF EXISTS membres_jury CASCADE;
DROP TABLE IF EXISTS soutenances CASCADE;
DROP TABLE IF EXISTS salles CASCADE;
DROP TABLE IF EXISTS evaluation_niveaux CASCADE;
DROP TABLE IF EXISTS evaluations CASCADE;
DROP TABLE IF EXISTS criteres CASCADE;
DROP TABLE IF EXISTS visites CASCADE;
DROP TABLE IF EXISTS documents CASCADE;
DROP TABLE IF EXISTS jalons CASCADE;
DROP TABLE IF EXISTS conventions CASCADE;
DROP TABLE IF EXISTS stages CASCADE;
DROP TABLE IF EXISTS campagne_filieres CASCADE;
DROP TABLE IF EXISTS campagnes CASCADE;
DROP TABLE IF EXISTS maitres_stage CASCADE;
DROP TABLE IF EXISTS entreprises CASCADE;
DROP TABLE IF EXISTS encadrants CASCADE;
DROP TABLE IF EXISTS etudiants CASCADE;
DROP TABLE IF EXISTS utilisateurs CASCADE;
DROP TABLE IF EXISTS departements CASCADE;
DROP SEQUENCE IF EXISTS seq_numero_convention;


-- ===================== COMPTES ET PROFILS =====================

-- 1. Table Departements ('ALL' désigne l'administration de toute l'école)
CREATE TABLE departements (
    id SERIAL PRIMARY KEY,
    nom VARCHAR(100) UNIQUE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Table Utilisateurs (Authentification et Rôles)
CREATE TABLE utilisateurs (
    id SERIAL PRIMARY KEY,
    nom VARCHAR(100) NOT NULL,
    prenom VARCHAR(100) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    telephone VARCHAR(30),
    mot_de_passe VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'encadrant', 'maitre_stage', 'etudiant')),
    departement_id INT REFERENCES departements(id) ON DELETE RESTRICT,
    statut VARCHAR(20) NOT NULL DEFAULT 'actif' CHECK (statut IN ('actif', 'desactive')),
    premiere_connexion BOOLEAN NOT NULL DEFAULT TRUE,   -- oblige à changer le mot de passe donné par l'admin
    derniere_connexion TIMESTAMP,
    acces_envoyes_le TIMESTAMP,                         -- quand ses accès ont été envoyés par e-mail ; vide = jamais
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    -- Le maître de stage est le seul sans département
    CHECK ((role = 'maitre_stage') = (departement_id IS NULL))
);

CREATE INDEX idx_utilisateurs_role ON utilisateurs(role);
CREATE INDEX idx_utilisateurs_departement_id ON utilisateurs(departement_id);

-- 2 bis. Table Reinitialisations de mot de passe (lien « mot de passe oublié », valable 1 heure)
CREATE TABLE reinitialisations_mot_de_passe (
    id SERIAL PRIMARY KEY,
    utilisateur_id INT NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
    empreinte_jeton VARCHAR(64) UNIQUE NOT NULL,        -- SHA-256 du jeton : le jeton lui-même n'est jamais stocké
    expire_le TIMESTAMP NOT NULL,
    utilise_le TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_reinitialisations_utilisateur_id ON reinitialisations_mot_de_passe(utilisateur_id);

-- 3. Table Etudiants (profil : l'étudiant est un utilisateur, même numéro)
CREATE TABLE etudiants (
    utilisateur_id INT PRIMARY KEY REFERENCES utilisateurs(id) ON DELETE CASCADE,
    -- Code permanent de Polytech : 6 chiffres, le premier est la promo (jamais 0), ex. 501699 (décidé le 21 décembre)
    code_permanent VARCHAR(6) UNIQUE NOT NULL CHECK (code_permanent ~ '^[1-9][0-9]{5}$'),
    filiere VARCHAR(100),
    niveau VARCHAR(50),                                 -- L1, L2, L3, M1 ou M2 (vérifié par le serveur) ; vide = non précisé
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 4. Table Encadrants (enseignants de l'école)
CREATE TABLE encadrants (
    utilisateur_id INT PRIMARY KEY REFERENCES utilisateurs(id) ON DELETE CASCADE,
    specialite VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 5. Table Entreprises (fiche sans compte : ce sont les maîtres de stage qui ont un compte)
CREATE TABLE entreprises (
    id SERIAL PRIMARY KEY,
    raison_sociale VARCHAR(255) NOT NULL,               -- pas UNIQUE : on alerte sur un doublon, on ne bloque pas
    secteur_activite VARCHAR(100),                      -- sert à l'indicateur « secteurs d'accueil »
    adresse VARCHAR(255),
    ville VARCHAR(255),
    pays VARCHAR(100) NOT NULL DEFAULT 'Sénégal',       -- stages à l'étranger (décidé le 12 décembre)
    email VARCHAR(255),
    telephone VARCHAR(30),
    statut VARCHAR(20) NOT NULL DEFAULT 'validee' CHECK (statut IN ('a_valider', 'validee', 'rejetee')),
    proposee_par INT REFERENCES utilisateurs(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_entreprises_statut ON entreprises(statut);
CREATE INDEX idx_entreprises_raison_sociale ON entreprises(raison_sociale);

-- 6. Table Maitres de stage (personne de l'entreprise qui suit l'étudiant)
CREATE TABLE maitres_stage (
    utilisateur_id INT PRIMARY KEY REFERENCES utilisateurs(id) ON DELETE CASCADE,
    entreprise_id INT NOT NULL REFERENCES entreprises(id) ON DELETE RESTRICT,
    fonction VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_maitres_stage_entreprise_id ON maitres_stage(entreprise_id);


-- ===================== LES CAMPAGNES (parcours 2 et 3) =====================
-- Créées AVANT « stages » : stages.campagne_id les référence.

-- 6 bis. Table Campagnes : une offre d'une entreprise (parcours 2) ou un envoi de CV (parcours 3)
-- Envoi de CV (décidé le 20 décembre) : une collecte des CV d'une filière, SANS entreprise ; l'admin envoie
-- les CV hors plateforme, à des entreprises inscrites ou non, et choisit l'entreprise du stage en retenant.
CREATE TABLE campagnes (
    id SERIAL PRIMARY KEY,
    type VARCHAR(20) NOT NULL CHECK (type IN ('offre', 'envoi_cv')),
    departement_id INT NOT NULL REFERENCES departements(id) ON DELETE RESTRICT,   -- celui de l'admin qui la crée
    entreprise_id INT REFERENCES entreprises(id) ON DELETE RESTRICT,              -- une entreprise validée (offre seulement)
    titre VARCHAR(150) NOT NULL,          -- le poste (offre) ou le nom du vivier (envoi de CV)
    description TEXT,
    niveau VARCHAR(50),                   -- L1, L2, L3, M1 ou M2 ; vide = tous les niveaux
    places INT CHECK (places > 0),        -- indicatif seulement ; vide = non précisé
    date_limite DATE NOT NULL,            -- dernier jour pour candidater
    annee_universitaire VARCHAR(9) NOT NULL,
    -- Pas de statut « annulée » : annuler une campagne la SUPPRIME, avec ses candidatures (décidé le 20 décembre)
    statut VARCHAR(20) NOT NULL DEFAULT 'ouverte' CHECK (statut IN ('ouverte', 'fermee')),
    creee_par INT REFERENCES utilisateurs(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    -- Une offre a toujours une entreprise, un envoi de CV n'en a jamais
    CHECK ((type = 'offre') = (entreprise_id IS NOT NULL))
);

CREATE INDEX idx_campagnes_departement_id ON campagnes(departement_id);
CREATE INDEX idx_campagnes_statut ON campagnes(statut);

-- 6 ter. Table Campagne filieres : les filières visées. Aucune ligne = toutes les filières du département.
CREATE TABLE campagne_filieres (
    campagne_id INT NOT NULL REFERENCES campagnes(id) ON DELETE CASCADE,
    filiere VARCHAR(100) NOT NULL,
    PRIMARY KEY (campagne_id, filiere)
);


-- ===================== LE DOSSIER DE STAGE =====================

-- 7. Table Stages (un stage = un dossier)
CREATE TABLE stages (
    id SERIAL PRIMARY KEY,
    etudiant_id INT NOT NULL REFERENCES etudiants(utilisateur_id) ON DELETE CASCADE,
    annee_universitaire VARCHAR(9) NOT NULL,            -- '2025-2026', pour les indicateurs
    -- Le département du STAGE : recopié depuis l'étudiant à la déclaration, puis figé.
    -- Si l'étudiant change de département, ses anciens stages restent chez l'ancien admin
    -- et dans les indicateurs de l'ancien département. C'est lui qui décide l'accès des admins.
    departement_id INT NOT NULL REFERENCES departements(id) ON DELETE RESTRICT,
    -- Déclaration (étape 1)
    entreprise_id INT NOT NULL REFERENCES entreprises(id) ON DELETE RESTRICT,
    poste VARCHAR(150) NOT NULL,
    date_acceptation DATE NOT NULL,
    -- Maître de stage : un compte existant, OU les coordonnées données par l'étudiant
    maitre_stage_id INT REFERENCES maitres_stage(utilisateur_id) ON DELETE SET NULL,
    ms_nom VARCHAR(150),
    ms_email VARCHAR(255),
    ms_telephone VARCHAR(30),
    -- Encadrement (étape 2)
    encadrant_id INT REFERENCES encadrants(utilisateur_id) ON DELETE SET NULL,
    -- Origine du stage : comment l'étudiant l'a obtenu (individuelle = il l'a trouvé seul, parcours 1)
    origine VARCHAR(20) NOT NULL DEFAULT 'individuelle' CHECK (origine IN ('individuelle', 'offre', 'envoi_cv')),
    campagne_id INT REFERENCES campagnes(id) ON DELETE SET NULL,
    -- Cycle de vie
    statut VARCHAR(20) NOT NULL DEFAULT 'declare' CHECK (statut IN ('declare', 'en_cours', 'cloture', 'annule')),
    motif_annulation TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Un seul stage non annulé par étudiant et par année
CREATE UNIQUE INDEX uq_stage_par_annee ON stages(etudiant_id, annee_universitaire) WHERE statut <> 'annule';

CREATE INDEX idx_stages_etudiant_id ON stages(etudiant_id);
CREATE INDEX idx_stages_departement_id ON stages(departement_id);
CREATE INDEX idx_stages_maitre_stage_id ON stages(maitre_stage_id);
CREATE INDEX idx_stages_encadrant_id ON stages(encadrant_id);
CREATE INDEX idx_stages_entreprise_id ON stages(entreprise_id);
CREATE INDEX idx_stages_statut ON stages(statut);
CREATE INDEX idx_stages_annee ON stages(annee_universitaire);

-- 7 bis. Table Candidatures : une candidature, avec le CV déposé POUR elle (pas de CV dans le profil)
-- Créée APRÈS « stages » : candidatures.stage_id le référence (le stage créé quand l'étudiant est retenu).
CREATE TABLE candidatures (
    id SERIAL PRIMARY KEY,
    campagne_id INT NOT NULL REFERENCES campagnes(id) ON DELETE CASCADE,
    etudiant_id INT NOT NULL REFERENCES etudiants(utilisateur_id) ON DELETE CASCADE,
    cv_nom_original VARCHAR(255) NOT NULL,
    cv_chemin VARCHAR(500) NOT NULL,      -- dans uploads/
    cv_mime_type VARCHAR(100) NOT NULL,
    cv_taille INT NOT NULL CHECK (cv_taille > 0),
    -- La lettre de motivation (PDF), facultative, seulement pour une offre (décidé le 21 décembre) :
    -- elle part à l'entreprise avec le CV. Les quatre colonnes sont vides ensemble.
    lettre_nom_original VARCHAR(255),
    lettre_chemin VARCHAR(500),
    lettre_mime_type VARCHAR(100),
    lettre_taille INT CHECK (lettre_taille > 0),
    statut VARCHAR(20) NOT NULL DEFAULT 'envoyee'
        CHECK (statut IN ('envoyee', 'transmise', 'retenue', 'non_retenue', 'retiree')),
    stage_id INT REFERENCES stages(id) ON DELETE SET NULL,   -- le stage créé quand elle est retenue
    transmise_le TIMESTAMP,
    decidee_par INT REFERENCES utilisateurs(id) ON DELETE SET NULL,
    decidee_le TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Une seule candidature « vivante » par étudiant et par campagne (il peut recandidater après un retrait)
CREATE UNIQUE INDEX uq_candidature_active ON candidatures (campagne_id, etudiant_id)
    WHERE statut <> 'retiree';

CREATE INDEX idx_candidatures_campagne_id ON candidatures(campagne_id);
CREATE INDEX idx_candidatures_etudiant_id ON candidatures(etudiant_id);

-- 7 ter. Table Envois CV : un e-mail envoyé à une entreprise, avec des CV en pièces jointes (décidé le 27 décembre).
-- Seulement les e-mails vraiment partis : l'admin voit à qui il a déjà écrit.
CREATE TABLE envois_cv (
    id SERIAL PRIMARY KEY,
    campagne_id INT NOT NULL REFERENCES campagnes(id) ON DELETE CASCADE,
    destinataire VARCHAR(255) NOT NULL,   -- une seule adresse, saisie par l'admin (pas forcément une entreprise inscrite)
    objet VARCHAR(150) NOT NULL,
    texte TEXT NOT NULL,
    envoye_par INT REFERENCES utilisateurs(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_envois_cv_campagne_id ON envois_cv(campagne_id);

-- 7 quater. Table Envois CV candidatures : les CV joints à chaque e-mail (un CV peut partir à plusieurs entreprises)
CREATE TABLE envois_cv_candidatures (
    envoi_id INT NOT NULL REFERENCES envois_cv(id) ON DELETE CASCADE,
    candidature_id INT NOT NULL REFERENCES candidatures(id) ON DELETE CASCADE,
    PRIMARY KEY (envoi_id, candidature_id)
);

-- 8. Table Conventions (une par stage)
CREATE TABLE conventions (
    id SERIAL PRIMARY KEY,
    stage_id INT NOT NULL UNIQUE REFERENCES stages(id) ON DELETE CASCADE,
    sujet VARCHAR(255),                                 -- champs vides autorisés tant que c'est un brouillon
    missions TEXT,
    date_debut DATE,
    date_fin DATE,
    gratification NUMERIC(12, 2) CHECK (gratification IS NULL OR gratification >= 0),
    statut VARCHAR(20) NOT NULL DEFAULT 'brouillon'
        CHECK (statut IN ('brouillon', 'soumise', 'confirmee', 'validee_encadrant',
                          'generee', 'signee', 'validee', 'a_corriger', 'refusee')),
    motif TEXT,
    numero VARCHAR(20) UNIQUE,                          -- 'CONV-2026-0001', attribué à la première génération
    chemin_pdf VARCHAR(500),                            -- PDF généré, rangé dans uploads/
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CHECK (date_debut IS NULL OR date_fin IS NULL OR date_fin > date_debut)
);

CREATE INDEX idx_conventions_statut ON conventions(statut);

-- Compteur des numéros de convention : PostgreSQL garantit que deux générations
-- en même temps n'obtiennent jamais le même numéro
CREATE SEQUENCE seq_numero_convention START 1;


-- ===================== SUIVI ET DOCUMENTS =====================

-- 9. Table Jalons (rapports, attestation, échéances)
CREATE TABLE jalons (
    id SERIAL PRIMARY KEY,
    stage_id INT NOT NULL REFERENCES stages(id) ON DELETE CASCADE,
    type VARCHAR(30) NOT NULL CHECK (type IN ('rapport_intermediaire', 'rapport_final', 'attestation', 'autre')),
    libelle VARCHAR(150) NOT NULL,
    date_limite DATE NOT NULL,
    statut VARCHAR(20) NOT NULL DEFAULT 'a_faire' CHECK (statut IN ('a_faire', 'depose', 'valide', 'a_revoir')),
    commentaire TEXT,                                   -- remarque de l'encadrant (ou de l'admin pour l'attestation)
    rappel_envoye BOOLEAN NOT NULL DEFAULT FALSE,       -- pour ne notifier « échéance proche » qu'une fois
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_jalons_stage_id ON jalons(stage_id);
CREATE INDEX idx_jalons_date_limite ON jalons(date_limite);

-- 10. Table Documents (fichiers déposés par l'étudiant ou l'encadrant, liés à un jalon ou non)
CREATE TABLE documents (
    id SERIAL PRIMARY KEY,
    stage_id INT NOT NULL REFERENCES stages(id) ON DELETE CASCADE,
    jalon_id INT REFERENCES jalons(id) ON DELETE SET NULL,
    type VARCHAR(30) NOT NULL
        CHECK (type IN ('preuve_acceptation', 'convention_signee', 'rapport_intermediaire',
                        'rapport_final', 'attestation', 'autre')),
    nom_original VARCHAR(255) NOT NULL,
    chemin VARCHAR(500) NOT NULL,                       -- dans uploads/
    mime_type VARCHAR(100) NOT NULL,
    taille INT NOT NULL CHECK (taille > 0),
    depose_par INT REFERENCES utilisateurs(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_documents_stage_id ON documents(stage_id);
CREATE INDEX idx_documents_jalon_id ON documents(jalon_id);

-- 11. Table Visites (visites de suivi de l'encadrant)
CREATE TABLE visites (
    id SERIAL PRIMARY KEY,
    stage_id INT NOT NULL REFERENCES stages(id) ON DELETE CASCADE,
    encadrant_id INT NOT NULL REFERENCES encadrants(utilisateur_id) ON DELETE RESTRICT,
    date_visite DATE NOT NULL,
    mode VARCHAR(20) NOT NULL CHECK (mode IN ('sur_place', 'a_distance')),
    statut VARCHAR(20) NOT NULL DEFAULT 'planifiee' CHECK (statut IN ('planifiee', 'realisee', 'annulee')),
    compte_rendu TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_visites_stage_id ON visites(stage_id);
CREATE INDEX idx_visites_encadrant_id ON visites(encadrant_id);


-- ===================== ÉVALUATIONS ET SOUTENANCE =====================

-- 12. Table Criteres (grille du maître de stage, gérée par l'admin du département)
CREATE TABLE criteres (
    id SERIAL PRIMARY KEY,
    departement_id INT NOT NULL REFERENCES departements(id) ON DELETE RESTRICT,
    libelle VARCHAR(100) NOT NULL,                      -- ex. « Assiduité »
    ordre INT NOT NULL DEFAULT 0,                       -- ordre d'affichage dans le formulaire
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (departement_id, libelle)
);

-- 13. Table Evaluations (deux notes par stage : stage et rapport final)
CREATE TABLE evaluations (
    id SERIAL PRIMARY KEY,
    stage_id INT NOT NULL REFERENCES stages(id) ON DELETE CASCADE,
    -- 'stage' : note du maître de stage ; 'jury' : note du jury, saisie par l'encadrant après la soutenance.
    -- La note de rapport a été supprimée le 12 décembre (la note du jury la remplace).
    type VARCHAR(20) NOT NULL CHECK (type IN ('stage', 'jury')),
    saisie_par INT NOT NULL REFERENCES utilisateurs(id) ON DELETE RESTRICT,
    note NUMERIC(4, 2) NOT NULL CHECK (note BETWEEN 0 AND 20),   -- note globale, saisie à la main
    appreciation TEXT,
    missions_realisees TEXT,       -- note de stage seulement : les missions décrites par le maître de stage
    titre_decerne TEXT,            -- note du jury seulement : texte libre. La mention n'est pas enregistrée : elle se calcule à partir de la note
    saisie_le TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,       -- mise à jour à chaque modification ; « saisie par … le … » vaut signature
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (stage_id, type)
);

-- 14. Table Evaluation niveaux (une ligne par critère rempli par le maître de stage)
-- Le libellé est recopié : il vient de la liste du département, ou d'un critère que le maître de stage
-- a ajouté pour cette fiche seulement (décidé le 12 décembre). Pas besoin d'une autre table.
CREATE TABLE evaluation_niveaux (
    evaluation_id INT NOT NULL REFERENCES evaluations(id) ON DELETE CASCADE,
    critere VARCHAR(100) NOT NULL,
    ordre INT NOT NULL,            -- la place du critère sur la fiche (1, 2, 3…) : la fiche signée ne change plus d'ordre
    niveau VARCHAR(20) NOT NULL
        CHECK (niveau IN ('insuffisant', 'passable', 'assez_bien', 'bien', 'tres_bien')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (evaluation_id, critere)
);

-- 15. Table Salles (pour éviter les conflits de salle)
CREATE TABLE salles (
    id SERIAL PRIMARY KEY,
    nom VARCHAR(50) UNIQUE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 16. Table Soutenances (une par stage : date, horaires et salle seulement)
CREATE TABLE soutenances (
    id SERIAL PRIMARY KEY,
    stage_id INT NOT NULL UNIQUE REFERENCES stages(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    heure_debut TIME NOT NULL,
    heure_fin TIME NOT NULL CHECK (heure_fin > heure_debut),
    salle_id INT NOT NULL REFERENCES salles(id) ON DELETE RESTRICT,
    statut VARCHAR(20) NOT NULL DEFAULT 'planifiee' CHECK (statut IN ('planifiee', 'realisee', 'annulee')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Sert à la recherche de conflits : « même jour, même salle »
CREATE INDEX idx_soutenances_date_salle ON soutenances(date, salle_id);

-- 16 bis. Table Membres du jury (27 décembre) : leur nombre n'est pas fixe, donc une ligne par personne.
-- Des noms saisis par l'admin, sans compte sur la plateforme. L'encadrant et le maître de stage font aussi
-- partie du jury, mais on les connaît déjà par le stage : ils ne sont pas dans cette table.
-- « Exactement un président, au moins un rapporteur » est vérifié par le serveur (controllers/soutenances.js).
CREATE TABLE membres_jury (
    id SERIAL PRIMARY KEY,                              -- donne aussi l'ordre de saisie
    soutenance_id INT NOT NULL REFERENCES soutenances(id) ON DELETE CASCADE,
    nom VARCHAR(150) NOT NULL,
    qualite VARCHAR(20) NOT NULL CHECK (qualite IN ('president', 'rapporteur', 'examinateur', 'superviseur', 'invite'))
);

-- La base refuse un deuxième président pour la même soutenance
CREATE UNIQUE INDEX idx_membres_jury_un_president ON membres_jury(soutenance_id) WHERE qualite = 'president';
CREATE INDEX idx_membres_jury_soutenance ON membres_jury(soutenance_id);

-- ===================== TRAÇABILITÉ ET NOTIFICATIONS =====================

-- 17. Table Historique (toutes les décisions d'un dossier, dans l'ordre)
CREATE TABLE historique (
    id SERIAL PRIMARY KEY,
    stage_id INT NOT NULL REFERENCES stages(id) ON DELETE CASCADE,
    objet VARCHAR(20) NOT NULL
        CHECK (objet IN ('stage', 'convention', 'jalon', 'visite', 'soutenance', 'evaluation')),
    objet_id INT NOT NULL,                              -- id de la ligne concernée dans la table « objet »
    ancien_statut VARCHAR(30),
    nouveau_statut VARCHAR(30) NOT NULL,
    commentaire TEXT,                                   -- motif, remarque
    fait_par INT REFERENCES utilisateurs(id) ON DELETE SET NULL,
    fait_le TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_historique_stage_fait_le ON historique(stage_id, fait_le);

-- 18. Table Notifications (alertes internes)
CREATE TABLE notifications (
    id SERIAL PRIMARY KEY,
    utilisateur_id INT NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
    message TEXT NOT NULL,                              -- contient le nom de l'auteur si utile
    lien VARCHAR(255),                                  -- page à ouvrir, ex. 'etudiant.html#convention'
    lu BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_notifications_utilisateur_lu ON notifications(utilisateur_id, lu);


