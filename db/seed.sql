-- db/seed.sql
-- Données de démonstration : un stage à chaque étape du parcours 1, pour pouvoir tout tester.
-- Exécuté par db/seed.js (npm run db:seed), APRÈS db/schema.js.
--

-- l'ORDRE des lignes ne doit jamais changer : on ajoute toujours à la fin.
--
-- Les dates sont calculées à partir du jour où on lance le seed (CURRENT_DATE)
-- Un seul le stage clôturé (année 2025-2026) a des dates fixes.
--
-- Mot de passe de tous les comptes : password123
-- Les fichiers cités dans « documents » (uploads/demo/...) sont créés par db/fichiers-demo.js, après l'insertion.
--
-- Les 13 stages (id = numéro du stage ; la convention a le même id que son stage) :
--   1  Ousmane Diallo     convention en brouillon, pas encore d'encadrant
--   2  Mariama Fall       convention soumise           → au maître de stage de confirmer
--   3  Abdoulaye Gueye    convention à corriger        → motif donné par le maître de stage
--   4  Khady Mbaye        convention confirmée         → à l'encadrant de valider
--   5  Ibrahima Ba        convention validée encadrant → à l'admin Gestion de générer
--   6  Fatou Ndiaye       convention générée           → à l'étudiante de déposer le scan signé
--   7  Pape Diouf         convention signée            → à l'admin de valider le scan
--   8  Aminata Sow        convention refusée, stage annulé (preuve non valable)
--   9  Cheikh Faye        stage en cours, un jalon EN RETARD, un jalon à J-3, visites
--   10 Awa Diop           stage en cours, rapports validés, note de stage saisie, soutenance planifiée
--   11 Moussa Camara      stage clôturé (2025-2026) : soutenance réalisée, note de stage et note du jury
--   12 Aminata Sow        stage déclaré sans convention, entreprise à valider, maître de stage sans compte
--   13 Astou Mbodj        stage en cours, soutenance PASSÉE (hier) restée planifiée → à l'encadrant de la marquer
--                         réalisée, puis de saisir la note du jury (ajouté le 12 décembre)


--
-- Les campagnes (parcours 2 et 3, ajoutées le 14 décembre), toutes du département Informatique, année 2026-2027 :
--   1  offre d'entreprise OUVERTE   « Développeur web » chez Teranga Digital, filière « Ingénierie informatique », 3 places, date limite J+10
--   2  envoi de CV OUVERT           « Vivier développeurs », sans entreprise, sans filière, date limite J+20
--   3  offre FERMÉE                 « Analyste de données junior » chez Sahel Finance, date limite passée (J-5)
-- Deux candidatures de Moussa Camara (compte 5 : il n'a pas de stage en 2026-2027, il peut candidater) :
--   1  ENVOYÉE à la campagne 1       2  TRANSMISE à la campagne 2 (l'admin a envoyé le CV hors plateforme)
-- Les fichiers de CV (uploads/demo/cv_...) sont créés comme les documents ci-dessus.
-- acces_envoyes_le = created_at pour tous les comptes : ils ont déjà leur mot de passe, « Envoyer les accès
-- aux comptes importés » ne doit pas leur écrire.

-- ===================== DÉPARTEMENTS =====================

INSERT INTO departements (nom) VALUES
('ALL'),            -- 1 : administration de toute l'école
('Informatique'),   -- 2
('Gestion');        -- 3


-- ===================== UTILISATEURS =====================
-- Empreinte bcrypt de « password123 » (le même pour tous les comptes de démonstration)

INSERT INTO utilisateurs (nom, prenom, email, telephone, mot_de_passe, role, departement_id, premiere_connexion) VALUES
-- 1 : admin de toute l'école
('Sy', 'Mame Diarra', 'admin@ecole.test', '77 100 00 01', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'admin', 1, FALSE),
-- 2 : encadrant Informatique
('Diagne', 'Mamadou', 'mamadou.diagne@ecole.test', '77 100 00 02', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'encadrant', 2, FALSE),
-- 3 à 7 : étudiants (3 = Cheikh Faye ; 7 est en Gestion)
('Faye', 'Cheikh', 'cheikh.faye@ecole.test', '77 200 00 03', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'etudiant', 2, FALSE),
('Diop', 'Awa', 'awa.diop@ecole.test', '77 200 00 04', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'etudiant', 2, FALSE),
('Camara', 'Moussa', 'moussa.camara@ecole.test', '77 200 00 05', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'etudiant', 2, FALSE),
('Ndiaye', 'Fatou', 'fatou.ndiaye@ecole.test', '77 200 00 06', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'etudiant', 2, FALSE),
('Ba', 'Ibrahima', 'ibrahima.ba@ecole.test', '77 200 00 07', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'etudiant', 3, FALSE),
-- 8 à 10 : maîtres de stage (pas de département)
('Thiam', 'Lamine', 'lamine.thiam@teranga-digital.test', '77 300 00 08', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'maitre_stage', NULL, FALSE),
('Seck', 'Ndeye', 'ndeye.seck@teranga-digital.test', '77 300 00 09', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'maitre_stage', NULL, FALSE),
('Niang', 'Babacar', 'babacar.niang@sahel-finance.test', '77 300 00 10', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'maitre_stage', NULL, FALSE),
-- 11 : admin Informatique
('Mbengue', 'Rokhaya', 'admin.informatique@ecole.test', '77 100 00 11', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'admin', 2, FALSE),
-- 12 : encadrant Gestion
('Cissé', 'Seydou', 'seydou.cisse@ecole.test', '77 100 00 12', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'encadrant', 3, FALSE),
-- 13 : encadrant Informatique
('Kane', 'Aïssatou', 'aissatou.kane@ecole.test', '77 100 00 13', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'encadrant', 2, FALSE),
-- 14 à 19 : étudiants Informatique
('Sow', 'Aminata', 'aminata.sow@ecole.test', '77 200 00 14', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'etudiant', 2, FALSE),
('Diallo', 'Ousmane', 'ousmane.diallo@ecole.test', '77 200 00 15', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'etudiant', 2, FALSE),
('Fall', 'Mariama', 'mariama.fall@ecole.test', '77 200 00 16', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'etudiant', 2, FALSE),
('Gueye', 'Abdoulaye', 'abdoulaye.gueye@ecole.test', '77 200 00 17', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'etudiant', 2, FALSE),
('Mbaye', 'Khady', 'khady.mbaye@ecole.test', '77 200 00 18', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'etudiant', 2, FALSE),
('Diouf', 'Pape', 'pape.diouf@ecole.test', '77 200 00 19', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'etudiant', 2, FALSE),
-- 20 : admin Gestion
('Tall', 'Coumba', 'admin.gestion@ecole.test', '77 100 00 20', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'admin', 3, FALSE);

-- 21 et 22 : deux comptes pour tester l'authentification (aucun stage).
-- On précise ici la colonne statut, que les comptes ci-dessus laissent à sa valeur par défaut ('actif').
INSERT INTO utilisateurs (nom, prenom, email, telephone, mot_de_passe, role, departement_id, statut, premiere_connexion) VALUES
-- 21 : compte désactivé par l'admin donc la connexion doit être refusée
('Sarr', 'Modou', 'modou.sarr@ecole.test', '77 200 00 21', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'etudiant', 2, 'desactive', FALSE),
-- 22 : compte qui vient d'être créé donc on doit changer son mot de passe avant tout le reste
('Ndour', 'Binta', 'binta.ndour@ecole.test', '77 200 00 22', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'etudiant', 2, 'actif', TRUE),
-- 23 : étudiante du stage 13 (soutenance passée, à marquer réalisée par l'encadrant)
('Mbodj', 'Astou', 'astou.mbodj@ecole.test', '77 200 00 23', '$2a$10$g4Fj/6CHLOFH/mPxkSgJEu2mRwqpLXHCo58WtLFEs6VWdJACePxwC', 'etudiant', 2, 'actif', FALSE);


-- Les comptes du seed ont déjà leur mot de passe : on les compte comme « accès envoyés »
UPDATE utilisateurs SET acces_envoyes_le = created_at;


-- ===================== PROFILS =====================

INSERT INTO etudiants (utilisateur_id, code_permanent, filiere, niveau) VALUES
(3,  '501603', 'Ingénierie informatique', 'L3'),
(4,  '501604', 'Ingénierie informatique', 'L3'),
(5,  '401605', 'Ingénierie informatique', 'L3'),
(6,  '501606', 'Ingénierie informatique', 'L3'),
(7,  '501607', 'Gestion des entreprises', 'L3'),
(14, '501614', 'Ingénierie informatique', 'L3'),
(15, '501615', 'Ingénierie informatique', 'L3'),
(16, '501616', 'Ingénierie informatique', 'L3'),
(17, '501617', 'Ingénierie informatique', 'L3'),
(18, '501618', 'Ingénierie informatique', 'L3'),
(19, '501619', 'Ingénierie informatique', 'L3'),
(21, '501621', 'Ingénierie informatique', 'L3'),
(22, '501622', 'Ingénierie informatique', 'L3'),
(23, '501623', 'Ingénierie informatique', 'L3');

INSERT INTO encadrants (utilisateur_id, specialite) VALUES
(2,  'Génie logiciel'),
(12, 'Comptabilité et finance'),
(13, 'Réseaux et systèmes');


-- ===================== ENTREPRISES ET MAÎTRES DE STAGE =====================

INSERT INTO entreprises (raison_sociale, secteur_activite, adresse, ville, email, telephone, statut, proposee_par) VALUES
-- 1 : deux maîtres de stage (8 et 9)
('Teranga Digital', 'Informatique et télécoms', 'Rue 10, Point E', 'Dakar', 'contact@teranga-digital.test', '33 800 00 01', 'validee', NULL),
-- 2 : un maître de stage (10)
('Sahel Finance', 'Banque et assurance', 'Avenue Léopold Sédar Senghor', 'Dakar', 'contact@sahel-finance.test', '33 800 00 02', 'validee', NULL),
-- 3 : proposée par Aminata Sow (14), pas encore validée, aucun maître de stage inscrit
('Baobab BTP', 'Bâtiment et travaux publics', 'Route de Mbour', 'Thiès', 'contact@baobab-btp.test', '33 800 00 03', 'a_valider', 14);

INSERT INTO maitres_stage (utilisateur_id, entreprise_id, fonction) VALUES
(8,  1, 'Chef de projet'),
(9,  1, 'Responsable technique'),
(10, 2, 'Directeur des systèmes d''information');


-- ===================== STAGES =====================

-- departement_id : celui de l'étudiant au moment de la déclaration (2 = Informatique, 3 = Gestion)
INSERT INTO stages (etudiant_id, annee_universitaire, departement_id, entreprise_id, poste, date_acceptation,
                    maitre_stage_id, ms_nom, ms_email, ms_telephone, encadrant_id, statut, motif_annulation) VALUES
-- 1 : Ousmane, convention en brouillon, pas encore d'encadrant
(15, '2026-2027', 2, 1, 'Développeur web', CURRENT_DATE - 10, 9, NULL, NULL, NULL, NULL, 'declare', NULL),
-- 2 : Mariama, convention soumise
(16, '2026-2027', 2, 2, 'Analyste de données', CURRENT_DATE - 30, 10, NULL, NULL, NULL, 2, 'declare', NULL),
-- 3 : Abdoulaye, convention à corriger
(17, '2026-2027', 2, 1, 'Développeur mobile', CURRENT_DATE - 35, 8, NULL, NULL, NULL, 13, 'declare', NULL),
-- 4 : Khady, convention confirmée
(18, '2026-2027', 2, 1, 'Administratrice réseau', CURRENT_DATE - 40, 9, NULL, NULL, NULL, 2, 'declare', NULL),
-- 5 : Ibrahima (Gestion), convention validée par l'encadrant
(7,  '2026-2027', 3, 2, 'Assistant contrôle de gestion', CURRENT_DATE - 45, 10, NULL, NULL, NULL, 12, 'declare', NULL),
-- 6 : Fatou, convention générée
(6,  '2026-2027', 2, 1, 'Développeuse back-end', CURRENT_DATE - 50, 8, NULL, NULL, NULL, 13, 'declare', NULL),
-- 7 : Pape, convention signée
(19, '2026-2027', 2, 2, 'Développeur d''applications internes', CURRENT_DATE - 55, 10, NULL, NULL, NULL, 13, 'declare', NULL),
-- 8 : Aminata, stage annulé (preuve non valable)
(14, '2026-2027', 2, 2, 'Technicienne support', CURRENT_DATE - 70, 10, NULL, NULL, NULL, 13, 'annule',
     'Preuve d''acceptation non valable : simple capture d''écran d''une conversation, sans en-tête ni signature de l''entreprise.'),
-- 9 : Cheikh, stage en cours
(3,  '2026-2027', 2, 1, 'Développeur full-stack', CURRENT_DATE - 90, 8, NULL, NULL, NULL, 2, 'en_cours', NULL),
-- 10 : Awa, stage en cours, soutenance planifiée
(4,  '2025-2026', 2, 1, 'Développeuse front-end', CURRENT_DATE - 150, 9, NULL, NULL, NULL, 2, 'en_cours', NULL),
-- 11 : Moussa, stage clôturé (dates fixes, année passée)
(5,  '2025-2026', 2, 2, 'Développeur d''outils de reporting', '2026-01-10', 10, NULL, NULL, NULL, 2, 'cloture', NULL),
-- 12 : Aminata, nouveau stage après l'annulation du n° 8 (autorisé car le n° 8 est annulé)
--      Le maître de stage n'a pas de compte : ses coordonnées sont gardées en attendant que l'admin le crée
(14, '2026-2027', 2, 3, 'Assistante bureau d''études (outils numériques)', CURRENT_DATE - 3, NULL,
     'Alioune Dieng', 'alioune.dieng@baobab-btp.test', '77 456 12 34', NULL, 'declare', NULL),
-- 13 : Astou, stage en cours, soutenance passée hier, pas encore marquée réalisée
(23, '2025-2026', 2, 2, 'Développeuse data', CURRENT_DATE - 160, 10, NULL, NULL, NULL, 2, 'en_cours', NULL);


-- ===================== CONVENTIONS =====================
-- Même ordre que les stages : la convention n° X appartient au stage n° X (le stage 12 n'en a pas encore),
-- SAUF la dernière : la convention n° 12 appartient au stage 13 (ajouté le 12 décembre, après le stage 12 sans convention).
-- Numéros attribués dans l'ordre de génération : 0001 Moussa, 0002 Awa, 0003 Cheikh, 0004 Pape, 0005 Fatou, 0006 Astou.

INSERT INTO conventions (stage_id, sujet, missions, date_debut, date_fin, gratification, statut, motif, numero, chemin_pdf) VALUES
-- 1 : brouillon (les champs peuvent être incomplets)
(1, 'Refonte du site vitrine', NULL, NULL, NULL, NULL, 'brouillon', NULL, NULL, NULL),
-- 2 : soumise
(2, 'Tableau de bord des risques clients', 'Collecter les données, construire les indicateurs, présenter un tableau de bord.',
    CURRENT_DATE + 30, CURRENT_DATE + 120, 75000, 'soumise', NULL, NULL, NULL),
-- 3 : à corriger (demandé par le maître de stage)
(3, 'Application mobile de suivi des commandes', 'Concevoir et développer l''application, rédiger la documentation.',
    CURRENT_DATE + 25, CURRENT_DATE + 115, 100000, 'a_corriger',
    'La gratification convenue est de 60 000 FCFA par mois, pas 100 000.', NULL, NULL),
-- 4 : confirmée par le maître de stage
(4, 'Supervision du réseau interne', 'Inventorier les équipements, mettre en place un outil de supervision.',
    CURRENT_DATE + 20, CURRENT_DATE + 110, 60000, 'confirmee', NULL, NULL, NULL),
-- 5 : validée par l'encadrant
(5, 'Mise en place d''un suivi budgétaire', 'Analyser les écarts budgétaires mensuels, automatiser les rapports.',
    CURRENT_DATE + 15, CURRENT_DATE + 105, 75000, 'validee_encadrant', NULL, NULL, NULL),
-- 6 : générée (PDF numéroté)
(6, 'API de facturation', 'Concevoir l''API, écrire les tests, déployer en préproduction.',
    CURRENT_DATE + 14, CURRENT_DATE + 104, 80000, 'generee', NULL, 'CONV-2026-0005', 'uploads/demo/CONV-2026-0005.pdf'),
-- 7 : scan signé déposé
(7, 'Outil interne de gestion des congés', 'Recueillir les besoins, développer l''outil, former les utilisateurs.',
    CURRENT_DATE + 7, CURRENT_DATE + 97, 75000, 'signee', NULL, 'CONV-2026-0004', 'uploads/demo/CONV-2026-0004.pdf'),
-- 8 : refusée par l'admin (preuve non valable)
(8, 'Support informatique de niveau 1', 'Traiter les tickets, maintenir le parc informatique.',
    CURRENT_DATE - 30, CURRENT_DATE + 60, 50000, 'refusee',
    'Preuve d''acceptation non valable : simple capture d''écran d''une conversation, sans en-tête ni signature de l''entreprise.', NULL, NULL),
-- 9 : validée, stage de Cheikh en cours
(9, 'Plateforme de réservation en ligne', 'Développer le front-end et l''API, intégrer le paiement mobile.',
    CURRENT_DATE - 60, CURRENT_DATE + 30, 100000, 'validee', NULL, 'CONV-2026-0003', 'uploads/demo/CONV-2026-0003.pdf'),
-- 10 : validée, stage d'Awa (période terminée, soutenance à venir)
(10, 'Refonte de l''espace client', 'Maquetter, développer les écrans, tester l''accessibilité.',
    CURRENT_DATE - 120, CURRENT_DATE - 10, 100000, 'validee', NULL, 'CONV-2026-0002', 'uploads/demo/CONV-2026-0002.pdf'),
-- 11 : validée, stage clôturé de Moussa
(11, 'Automatisation des rapports mensuels', 'Extraire les données, générer les rapports, documenter les traitements.',
    '2026-02-02', '2026-05-29', 75000, 'validee', NULL, 'CONV-2026-0001', 'uploads/demo/CONV-2026-0001.pdf'),
-- convention n° 12, stage 13 : validée, stage d'Astou (période terminée, soutenance passée)
(13, 'Tableaux de bord de suivi des crédits', 'Modéliser les données, construire les tableaux de bord, former les analystes.',
    CURRENT_DATE - 130, CURRENT_DATE - 20, 90000, 'validee', NULL, 'CONV-2026-0006', 'uploads/demo/CONV-2026-0006.pdf');

-- Six numéros ont déjà été attribués : la prochaine génération donnera CONV-…-0007
SELECT setval('seq_numero_convention', 6);


-- ===================== JALONS =====================
-- Rapport intermédiaire : milieu de la période ; rapport final : fin + 7 jours ; attestation : fin + 14 jours

INSERT INTO jalons (stage_id, type, libelle, date_limite, statut, commentaire, rappel_envoye) VALUES
-- Stage 9 (Cheikh) : du jour -60 au jour +30
(9, 'rapport_intermediaire', 'Rapport intermédiaire', CURRENT_DATE - 15, 'a_faire', NULL, TRUE),          -- 1 : EN RETARD
(9, 'rapport_final', 'Rapport final', CURRENT_DATE + 37, 'a_faire', NULL, FALSE),                         -- 2
(9, 'attestation', 'Attestation de fin de stage', CURRENT_DATE + 44, 'a_faire', NULL, FALSE),             -- 3
(9, 'autre', 'Fiche de présence signée', CURRENT_DATE + 3, 'a_faire', NULL, FALSE),                       -- 4 : échéance à J-3
-- Stage 10 (Awa) : du jour -120 au jour -10
(10, 'rapport_intermediaire', 'Rapport intermédiaire', CURRENT_DATE - 65, 'valide',
     'Bon travail. Détailler davantage l''architecture dans le rapport final.', TRUE),                     -- 5
(10, 'rapport_final', 'Rapport final', CURRENT_DATE - 3, 'valide', 'Rapport clair et complet.', TRUE),    -- 6
(10, 'attestation', 'Attestation de fin de stage', CURRENT_DATE + 4, 'depose', NULL, FALSE),               -- 7 : à valider par l'admin
-- Stage 11 (Moussa) : du 2 février au 29 mai 2026
(11, 'rapport_intermediaire', 'Rapport intermédiaire', '2026-04-15', 'valide', NULL, TRUE),               -- 8
(11, 'rapport_final', 'Rapport final', '2026-06-05', 'valide', NULL, TRUE),                               -- 9
(11, 'attestation', 'Attestation de fin de stage', '2026-06-12', 'valide', NULL, TRUE),                   -- 10
-- Stage 13 (Astou) : du jour -130 au jour -20
(13, 'rapport_intermediaire', 'Rapport intermédiaire', CURRENT_DATE - 75, 'valide', NULL, TRUE),          -- 11
(13, 'rapport_final', 'Rapport final', CURRENT_DATE - 13, 'valide', 'Bon rapport.', TRUE),               -- 12
(13, 'attestation', 'Attestation de fin de stage', CURRENT_DATE - 6, 'valide', NULL, TRUE);               -- 13


-- ===================== DOCUMENTS =====================

INSERT INTO documents (stage_id, jalon_id, type, nom_original, chemin, mime_type, taille, depose_par) VALUES
-- 1 à 12 : preuve d'acceptation de chaque stage (obligatoire à la déclaration)
(1,  NULL, 'preuve_acceptation', 'lettre_acceptation.pdf', 'uploads/demo/preuve_stage_1.pdf', 'application/pdf', 182000, 15),
(2,  NULL, 'preuve_acceptation', 'lettre_acceptation.pdf', 'uploads/demo/preuve_stage_2.pdf', 'application/pdf', 175000, 16),
(3,  NULL, 'preuve_acceptation', 'mail_acceptation.pdf', 'uploads/demo/preuve_stage_3.pdf', 'application/pdf', 98000, 17),
(4,  NULL, 'preuve_acceptation', 'lettre_acceptation.png', 'uploads/demo/preuve_stage_4.png', 'image/png', 412000, 18),
(5,  NULL, 'preuve_acceptation', 'lettre_acceptation.pdf', 'uploads/demo/preuve_stage_5.pdf', 'application/pdf', 201000, 7),
(6,  NULL, 'preuve_acceptation', 'lettre_acceptation.pdf', 'uploads/demo/preuve_stage_6.pdf', 'application/pdf', 188000, 6),
(7,  NULL, 'preuve_acceptation', 'lettre_acceptation.pdf', 'uploads/demo/preuve_stage_7.pdf', 'application/pdf', 190000, 19),
(8,  NULL, 'preuve_acceptation', 'capture_conversation.jpg', 'uploads/demo/preuve_stage_8.jpg', 'image/jpeg', 356000, 14),
(9,  NULL, 'preuve_acceptation', 'lettre_acceptation.pdf', 'uploads/demo/preuve_stage_9.pdf', 'application/pdf', 230000, 3),
(10, NULL, 'preuve_acceptation', 'lettre_acceptation.pdf', 'uploads/demo/preuve_stage_10.pdf', 'application/pdf', 215000, 4),
(11, NULL, 'preuve_acceptation', 'lettre_acceptation.pdf', 'uploads/demo/preuve_stage_11.pdf', 'application/pdf', 205000, 5),
(12, NULL, 'preuve_acceptation', 'lettre_acceptation.pdf', 'uploads/demo/preuve_stage_12.pdf', 'application/pdf', 196000, 14),
-- 13 à 16 : scans signés des conventions
(7,  NULL, 'convention_signee', 'convention_signee.pdf', 'uploads/demo/convention_signee_7.pdf', 'application/pdf', 1250000, 19),
(9,  NULL, 'convention_signee', 'convention_signee.pdf', 'uploads/demo/convention_signee_9.pdf', 'application/pdf', 1310000, 3),
(10, NULL, 'convention_signee', 'convention_signee.pdf', 'uploads/demo/convention_signee_10.pdf', 'application/pdf', 1180000, 4),
(11, NULL, 'convention_signee', 'convention_signee.pdf', 'uploads/demo/convention_signee_11.pdf', 'application/pdf', 1220000, 5),
-- 17 à 19 : livrables d'Awa (l'attestation est déposée par son maître de stage)
(10, 5, 'rapport_intermediaire', 'rapport_intermediaire_awa_diop.pdf', 'uploads/demo/rapport_intermediaire_10.pdf', 'application/pdf', 890000, 4),
(10, 6, 'rapport_final', 'rapport_final_awa_diop.pdf', 'uploads/demo/rapport_final_10.pdf', 'application/pdf', 2450000, 4),
(10, 7, 'attestation', 'attestation_awa_diop.pdf', 'uploads/demo/attestation_10.pdf', 'application/pdf', 310000, 9),
-- 20 à 22 : livrables de Moussa
(11, 8, 'rapport_intermediaire', 'rapport_intermediaire_moussa_camara.pdf', 'uploads/demo/rapport_intermediaire_11.pdf', 'application/pdf', 760000, 5),
(11, 9, 'rapport_final', 'rapport_final_moussa_camara.pdf', 'uploads/demo/rapport_final_11.pdf', 'application/pdf', 2100000, 5),
(11, 10, 'attestation', 'attestation_moussa_camara.pdf', 'uploads/demo/attestation_11.pdf', 'application/pdf', 290000, 10),
-- 23 à 27 : stage 13 (Astou) : preuve, convention signée, puis ses trois livrables
(13, NULL, 'preuve_acceptation', 'lettre_acceptation.pdf', 'uploads/demo/preuve_stage_13.pdf', 'application/pdf', 199000, 23),
(13, NULL, 'convention_signee', 'convention_signee.pdf', 'uploads/demo/convention_signee_13.pdf', 'application/pdf', 1260000, 23),
(13, 11, 'rapport_intermediaire', 'rapport_intermediaire_astou_mbodj.pdf', 'uploads/demo/rapport_intermediaire_13.pdf', 'application/pdf', 810000, 23),
(13, 12, 'rapport_final', 'rapport_final_astou_mbodj.pdf', 'uploads/demo/rapport_final_13.pdf', 'application/pdf', 2300000, 23),
(13, 13, 'attestation', 'attestation_astou_mbodj.pdf', 'uploads/demo/attestation_13.pdf', 'application/pdf', 300000, 10);


-- ===================== VISITES =====================

INSERT INTO visites (stage_id, encadrant_id, date_visite, mode, statut, compte_rendu) VALUES
(9,  2, CURRENT_DATE - 20, 'sur_place', 'realisee',
     'Étudiant bien intégré à l''équipe. Retard sur le rapport intermédiaire : à rendre rapidement.'),     -- 1
(9,  2, CURRENT_DATE + 10, 'a_distance', 'planifiee', NULL),                                              -- 2
(10, 2, CURRENT_DATE - 70, 'sur_place', 'realisee', 'Missions conformes à la convention. RAS.'),          -- 3
(11, 2, '2026-04-10', 'a_distance', 'realisee', 'Bon avancement, maître de stage satisfait.');           -- 4


-- ===================== CRITÈRES D'ÉVALUATION =====================
-- Seul le département Informatique a des critères : Gestion n'en a aucun, pour montrer
-- que l'évaluation reste possible (note sur 20 + appréciation seulement).
-- La liste mélange nos critères de départ et ceux de la fiche du PV (décidé le 12 décembre).

INSERT INTO criteres (departement_id, libelle, ordre) VALUES
(2, 'Assiduité et ponctualité', 1),
(2, 'Comportement', 2),
(2, 'Intégration dans le milieu professionnel', 3),
(2, 'Relations avec les collègues', 4),
(2, 'Compétences techniques', 5),
(2, 'Autonomie et initiative', 6);


-- ===================== ÉVALUATIONS =====================
-- Deux notes par stage (décidé le 12 décembre) :
--   'stage' : la note du maître de stage, avec les missions réalisées ;
--   'jury'  : la note du jury, saisie par l'encadrant après la soutenance, avec le titre décerné.

INSERT INTO evaluations (stage_id, type, saisie_par, note, appreciation, missions_realisees, titre_decerne, saisie_le) VALUES
-- Awa : note de stage saisie ; la note du jury viendra après sa soutenance
(10, 'stage', 9, 16.00, 'Stagiaire sérieuse et rapide, à l''aise avec les outils de l''équipe.',
 'Développement de l''application mobile de suivi des commandes ; écriture des tests ; rédaction de la documentation technique.',
 NULL, CURRENT_TIMESTAMP - INTERVAL '8 days'),                                                                       -- 1
-- Moussa : stage clôturé, ses deux notes sont saisies
(11, 'stage', 10, 15.00, 'Travail fiable, bonne communication avec les équipes métier.',
 'Automatisation des tableaux de bord financiers ; migration des fichiers Excel vers une base de données.',
 NULL, '2026-06-02 10:00'),                                                                                          -- 2
(11, 'jury', 2, 14.50, 'Présentation claire, bonne maîtrise du sujet ; les réponses aux questions sur la sécurité étaient hésitantes.',
 NULL, 'Licence en informatique, parcours génie logiciel', '2026-07-08 12:00'),                                    -- 3 (mention : Bien)
-- Astou : note de stage saisie ; la note du jury attend que l'encadrant marque la soutenance réalisée
(13, 'stage', 10, 17.00, 'Très bonne stagiaire, autonome et rigoureuse.',
 'Modélisation des données de crédit ; tableaux de bord pour la direction ; formation de deux analystes.',
 NULL, CURRENT_TIMESTAMP - INTERVAL '15 days');                                                                      -- 4

-- Niveaux par critère (libellés RECOPIÉS depuis « criteres »).
-- La fiche d'Awa (1) a aussi un critère ajouté par son maître de stage pour elle seule : « Rigueur de la documentation ».
INSERT INTO evaluation_niveaux (evaluation_id, critere, ordre, niveau) VALUES
(1, 'Assiduité et ponctualité', 1, 'tres_bien'),
(1, 'Comportement', 2, 'tres_bien'),
(1, 'Intégration dans le milieu professionnel', 3, 'bien'),
(1, 'Relations avec les collègues', 4, 'bien'),
(1, 'Compétences techniques', 5, 'bien'),
(1, 'Autonomie et initiative', 6, 'tres_bien'),
(1, 'Rigueur de la documentation', 7, 'assez_bien'),
(2, 'Assiduité et ponctualité', 1, 'bien'),
(2, 'Comportement', 2, 'bien'),
(2, 'Intégration dans le milieu professionnel', 3, 'tres_bien'),
(2, 'Relations avec les collègues', 4, 'tres_bien'),
(2, 'Compétences techniques', 5, 'bien'),
(2, 'Autonomie et initiative', 6, 'assez_bien'),
(4, 'Assiduité et ponctualité', 1, 'tres_bien'),
(4, 'Comportement', 2, 'tres_bien'),
(4, 'Intégration dans le milieu professionnel', 3, 'bien'),
(4, 'Relations avec les collègues', 4, 'tres_bien'),
(4, 'Compétences techniques', 5, 'bien'),
(4, 'Autonomie et initiative', 6, 'tres_bien');


-- ===================== SALLES ET SOUTENANCES =====================

INSERT INTO salles (nom) VALUES
('Salle A101'),   -- 1
('Salle A102'),   -- 2
('Amphi B');      -- 3

-- la date, les horaires et la salle
INSERT INTO soutenances (stage_id, date, heure_debut, heure_fin, salle_id, statut) VALUES
(10, CURRENT_DATE + 7, '09:00', '10:00', 1, 'planifiee'),   -- 1 : Awa, à venir
(11, '2026-07-08', '10:00', '11:00', 1, 'realisee'),     -- 2 : Moussa, passée
(13, CURRENT_DATE - 1, '14:00', '15:00', 2, 'planifiee');  -- 3 : Astou, hier, à marquer réalisée

-- le jury : des noms sans compte ; celui d'Awa est plus grand, pour montrer les quatre qualités
INSERT INTO membres_jury (soutenance_id, nom, qualite) VALUES
(1, 'Pr Abdou Karim Ndoye', 'president'),
(1, 'Dr Coumba Sarr', 'rapporteur'),
(1, 'Dr Mame Diarra Bousso Gueye', 'examinateur'),
(1, 'M. Serigne Mbacké Lo', 'invite'),
(2, 'Pr Abdou Karim Ndoye', 'president'),
(2, 'Dr Ousseynou Fall', 'rapporteur'),
(3, 'Pr Fatou Bintou Diallo', 'president'),
(3, 'Dr Ousseynou Fall', 'rapporteur');


-- ===================== CAMPAGNES ET CANDIDATURES =====================
-- Ajoutées à la fin (aucun id existant ne change). Les dates partent de CURRENT_DATE comme le reste du seed.
-- 2 = Informatique ; entreprises 1 = Teranga Digital, 2 = Sahel Finance (toutes deux validées) ; 11 = admin Informatique

INSERT INTO campagnes (type, departement_id, entreprise_id, titre, description, niveau, places, date_limite,
                       annee_universitaire, statut, creee_par) VALUES
-- 1 : offre ouverte
('offre', 2, 1, 'Développeur web',
 'Stage de fin d''études : développement du site client et de son API, au sein de l''équipe produit.',
 NULL, 3, CURRENT_DATE + 10, '2026-2027', 'ouverte', 11),
-- 2 : envoi de CV ouvert, sans entreprise (l'école collecte les CV et les envoie elle-même aux entreprises)
('envoi_cv', 2, NULL, 'Vivier développeurs',
 'L''école collecte les CV des développeurs pour les proposer aux entreprises. Déposez votre CV : l''école le transmettra.',
 NULL, NULL, CURRENT_DATE + 20, '2026-2027', 'ouverte', 11),
-- 3 : offre fermée (date limite passée)
('offre', 2, 2, 'Analyste de données junior',
 'Analyse des données clients et production de tableaux de bord.',
 NULL, 2, CURRENT_DATE - 5, '2026-2027', 'fermee', 11);

-- Les filières visées : la campagne 2 n'en a aucune, donc elle vise toutes les filières du département
INSERT INTO campagne_filieres (campagne_id, filiere) VALUES
(1, 'Ingénierie informatique'),
(3, 'Ingénierie informatique');

-- Moussa Camara (5). Une candidature vivante par campagne, au plus.
INSERT INTO candidatures (campagne_id, etudiant_id, cv_nom_original, cv_chemin, cv_mime_type, cv_taille,
                          lettre_nom_original, lettre_chemin, lettre_mime_type, lettre_taille,
                          statut, transmise_le) VALUES
-- 1 : envoyée à l'offre « Développeur web », avec une lettre de motivation
(1, 5, 'cv_moussa_camara.pdf', 'uploads/demo/cv_candidature_1.pdf', 'application/pdf', 240000,
 'lettre_moussa_camara.pdf', 'uploads/demo/lettre_candidature_1.pdf', 'application/pdf', 120000,
 'envoyee', NULL),
-- 2 : transmise (vivier, CV envoyé par l'admin hors plateforme ; pas de lettre pour un envoi de CV)
(2, 5, 'cv_moussa_camara.pdf', 'uploads/demo/cv_candidature_2.pdf', 'application/pdf', 240000,
 NULL, NULL, NULL, NULL,
 'transmise', CURRENT_TIMESTAMP - INTERVAL '2 days');


-- ===================== HISTORIQUE =====================
-- objet_id : id de la ligne concernée (stage, convention, jalon, visite ou soutenance).
-- Une affectation d'encadrant ne change pas le statut du stage : ancien et nouveau statut sont identiques.

INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par, fait_le) VALUES
-- Stage 1 (Ousmane)
(1, 'stage', 1, NULL, 'declare', NULL, 15, CURRENT_TIMESTAMP - INTERVAL '10 days'),
-- Stage 2 (Mariama)
(2, 'stage', 2, NULL, 'declare', NULL, 16, CURRENT_TIMESTAMP - INTERVAL '30 days'),
(2, 'stage', 2, 'declare', 'declare', 'Encadrant affecté : Mamadou Diagne', 11, CURRENT_TIMESTAMP - INTERVAL '28 days'),
(2, 'convention', 2, 'brouillon', 'soumise', NULL, 16, CURRENT_TIMESTAMP - INTERVAL '2 days'),
-- Stage 3 (Abdoulaye)
(3, 'stage', 3, NULL, 'declare', NULL, 17, CURRENT_TIMESTAMP - INTERVAL '35 days'),
(3, 'stage', 3, 'declare', 'declare', 'Encadrant affecté : Aïssatou Kane', 11, CURRENT_TIMESTAMP - INTERVAL '33 days'),
(3, 'convention', 3, 'brouillon', 'soumise', NULL, 17, CURRENT_TIMESTAMP - INTERVAL '10 days'),
(3, 'convention', 3, 'soumise', 'a_corriger', 'La gratification convenue est de 60 000 FCFA par mois, pas 100 000.', 8, CURRENT_TIMESTAMP - INTERVAL '6 days'),
-- Stage 4 (Khady)
(4, 'stage', 4, NULL, 'declare', NULL, 18, CURRENT_TIMESTAMP - INTERVAL '40 days'),
(4, 'stage', 4, 'declare', 'declare', 'Encadrant affecté : Mamadou Diagne', 11, CURRENT_TIMESTAMP - INTERVAL '38 days'),
(4, 'convention', 4, 'brouillon', 'soumise', NULL, 18, CURRENT_TIMESTAMP - INTERVAL '15 days'),
(4, 'convention', 4, 'soumise', 'confirmee', NULL, 9, CURRENT_TIMESTAMP - INTERVAL '4 days'),
-- Stage 5 (Ibrahima, Gestion : c'est l'admin Gestion qui agit)
(5, 'stage', 5, NULL, 'declare', NULL, 7, CURRENT_TIMESTAMP - INTERVAL '45 days'),
(5, 'stage', 5, 'declare', 'declare', 'Encadrant affecté : Seydou Cissé', 20, CURRENT_TIMESTAMP - INTERVAL '43 days'),
(5, 'convention', 5, 'brouillon', 'soumise', NULL, 7, CURRENT_TIMESTAMP - INTERVAL '20 days'),
(5, 'convention', 5, 'soumise', 'confirmee', NULL, 10, CURRENT_TIMESTAMP - INTERVAL '12 days'),
(5, 'convention', 5, 'confirmee', 'validee_encadrant', NULL, 12, CURRENT_TIMESTAMP - INTERVAL '3 days'),
-- Stage 6 (Fatou)
(6, 'stage', 6, NULL, 'declare', NULL, 6, CURRENT_TIMESTAMP - INTERVAL '50 days'),
(6, 'stage', 6, 'declare', 'declare', 'Encadrant affecté : Aïssatou Kane', 11, CURRENT_TIMESTAMP - INTERVAL '48 days'),
(6, 'convention', 6, 'brouillon', 'soumise', NULL, 6, CURRENT_TIMESTAMP - INTERVAL '30 days'),
(6, 'convention', 6, 'soumise', 'confirmee', NULL, 8, CURRENT_TIMESTAMP - INTERVAL '25 days'),
(6, 'convention', 6, 'confirmee', 'validee_encadrant', NULL, 13, CURRENT_TIMESTAMP - INTERVAL '20 days'),
(6, 'convention', 6, 'validee_encadrant', 'generee', 'Convention CONV-2026-0005', 11, CURRENT_TIMESTAMP - INTERVAL '5 days'),
-- Stage 7 (Pape)
(7, 'stage', 7, NULL, 'declare', NULL, 19, CURRENT_TIMESTAMP - INTERVAL '55 days'),
(7, 'stage', 7, 'declare', 'declare', 'Encadrant affecté : Aïssatou Kane', 11, CURRENT_TIMESTAMP - INTERVAL '53 days'),
(7, 'convention', 7, 'brouillon', 'soumise', NULL, 19, CURRENT_TIMESTAMP - INTERVAL '40 days'),
(7, 'convention', 7, 'soumise', 'confirmee', NULL, 10, CURRENT_TIMESTAMP - INTERVAL '35 days'),
(7, 'convention', 7, 'confirmee', 'validee_encadrant', NULL, 13, CURRENT_TIMESTAMP - INTERVAL '30 days'),
(7, 'convention', 7, 'validee_encadrant', 'generee', 'Convention CONV-2026-0004', 11, CURRENT_TIMESTAMP - INTERVAL '20 days'),
(7, 'convention', 7, 'generee', 'signee', NULL, 19, CURRENT_TIMESTAMP - INTERVAL '2 days'),
-- Stage 8 (Aminata, annulé)
(8, 'stage', 8, NULL, 'declare', NULL, 14, CURRENT_TIMESTAMP - INTERVAL '70 days'),
(8, 'stage', 8, 'declare', 'declare', 'Encadrant affecté : Aïssatou Kane', 11, CURRENT_TIMESTAMP - INTERVAL '68 days'),
(8, 'convention', 8, 'brouillon', 'soumise', NULL, 14, CURRENT_TIMESTAMP - INTERVAL '60 days'),
(8, 'convention', 8, 'soumise', 'confirmee', NULL, 10, CURRENT_TIMESTAMP - INTERVAL '55 days'),
(8, 'convention', 8, 'confirmee', 'validee_encadrant', NULL, 13, CURRENT_TIMESTAMP - INTERVAL '50 days'),
(8, 'convention', 8, 'validee_encadrant', 'refusee', 'Preuve d''acceptation non valable : simple capture d''écran d''une conversation, sans en-tête ni signature de l''entreprise.', 11, CURRENT_TIMESTAMP - INTERVAL '45 days'),
(8, 'stage', 8, 'declare', 'annule', 'Preuve d''acceptation non valable : simple capture d''écran d''une conversation, sans en-tête ni signature de l''entreprise.', 11, CURRENT_TIMESTAMP - INTERVAL '45 days'),
-- Stage 9 (Cheikh)
(9, 'stage', 9, NULL, 'declare', NULL, 3, CURRENT_TIMESTAMP - INTERVAL '90 days'),
(9, 'stage', 9, 'declare', 'declare', 'Encadrant affecté : Mamadou Diagne', 11, CURRENT_TIMESTAMP - INTERVAL '88 days'),
(9, 'convention', 9, 'brouillon', 'soumise', NULL, 3, CURRENT_TIMESTAMP - INTERVAL '85 days'),
(9, 'convention', 9, 'soumise', 'confirmee', NULL, 8, CURRENT_TIMESTAMP - INTERVAL '82 days'),
(9, 'convention', 9, 'confirmee', 'validee_encadrant', NULL, 2, CURRENT_TIMESTAMP - INTERVAL '80 days'),
(9, 'convention', 9, 'validee_encadrant', 'generee', 'Convention CONV-2026-0003', 11, CURRENT_TIMESTAMP - INTERVAL '75 days'),
(9, 'convention', 9, 'generee', 'signee', NULL, 3, CURRENT_TIMESTAMP - INTERVAL '68 days'),
(9, 'convention', 9, 'signee', 'validee', NULL, 11, CURRENT_TIMESTAMP - INTERVAL '65 days'),
(9, 'stage', 9, 'declare', 'en_cours', NULL, 11, CURRENT_TIMESTAMP - INTERVAL '65 days'),
(9, 'visite', 1, 'planifiee', 'realisee', NULL, 2, CURRENT_TIMESTAMP - INTERVAL '20 days'),
-- Stage 10 (Awa)
(10, 'stage', 10, NULL, 'declare', NULL, 4, CURRENT_TIMESTAMP - INTERVAL '150 days'),
(10, 'stage', 10, 'declare', 'declare', 'Encadrant affecté : Mamadou Diagne', 11, CURRENT_TIMESTAMP - INTERVAL '148 days'),
(10, 'convention', 10, 'brouillon', 'soumise', NULL, 4, CURRENT_TIMESTAMP - INTERVAL '145 days'),
(10, 'convention', 10, 'soumise', 'confirmee', NULL, 9, CURRENT_TIMESTAMP - INTERVAL '142 days'),
(10, 'convention', 10, 'confirmee', 'validee_encadrant', NULL, 2, CURRENT_TIMESTAMP - INTERVAL '140 days'),
(10, 'convention', 10, 'validee_encadrant', 'generee', 'Convention CONV-2026-0002', 11, CURRENT_TIMESTAMP - INTERVAL '135 days'),
(10, 'convention', 10, 'generee', 'signee', NULL, 4, CURRENT_TIMESTAMP - INTERVAL '128 days'),
(10, 'convention', 10, 'signee', 'validee', NULL, 11, CURRENT_TIMESTAMP - INTERVAL '125 days'),
(10, 'stage', 10, 'declare', 'en_cours', NULL, 11, CURRENT_TIMESTAMP - INTERVAL '125 days'),
(10, 'visite', 3, 'planifiee', 'realisee', NULL, 2, CURRENT_TIMESTAMP - INTERVAL '70 days'),
(10, 'jalon', 5, 'a_faire', 'depose', NULL, 4, CURRENT_TIMESTAMP - INTERVAL '66 days'),
(10, 'jalon', 5, 'depose', 'valide', 'Bon travail. Détailler davantage l''architecture dans le rapport final.', 2, CURRENT_TIMESTAMP - INTERVAL '60 days'),
(10, 'jalon', 6, 'a_faire', 'depose', NULL, 4, CURRENT_TIMESTAMP - INTERVAL '5 days'),
(10, 'jalon', 6, 'depose', 'valide', 'Rapport clair et complet.', 2, CURRENT_TIMESTAMP - INTERVAL '2 days'),
(10, 'soutenance', 1, NULL, 'planifiee', NULL, 11, CURRENT_TIMESTAMP - INTERVAL '1 day'),
(10, 'jalon', 7, 'a_faire', 'depose', NULL, 9, CURRENT_TIMESTAMP - INTERVAL '1 day'),
-- Stage 11 (Moussa, clôturé)
(11, 'stage', 11, NULL, 'declare', NULL, 5, '2026-01-10 09:30'),
(11, 'stage', 11, 'declare', 'declare', 'Encadrant affecté : Mamadou Diagne', 11, '2026-01-12 11:00'),
(11, 'convention', 11, 'brouillon', 'soumise', NULL, 5, '2026-01-14 16:20'),
(11, 'convention', 11, 'soumise', 'confirmee', NULL, 10, '2026-01-16 10:05'),
(11, 'convention', 11, 'confirmee', 'validee_encadrant', NULL, 2, '2026-01-19 14:40'),
(11, 'convention', 11, 'validee_encadrant', 'generee', 'Convention CONV-2026-0001', 11, '2026-01-21 09:15'),
(11, 'convention', 11, 'generee', 'signee', NULL, 5, '2026-01-26 18:00'),
(11, 'convention', 11, 'signee', 'validee', NULL, 11, '2026-01-28 10:30'),
(11, 'stage', 11, 'declare', 'en_cours', NULL, 11, '2026-01-28 10:30'),
(11, 'visite', 4, 'planifiee', 'realisee', NULL, 2, '2026-04-10 15:00'),
(11, 'jalon', 8, 'depose', 'valide', NULL, 2, '2026-04-18 09:00'),
(11, 'jalon', 9, 'depose', 'valide', NULL, 2, '2026-06-08 11:00'),
(11, 'jalon', 10, 'depose', 'valide', NULL, 11, '2026-06-12 10:00'),
(11, 'soutenance', 2, 'planifiee', 'realisee', NULL, 11, '2026-07-08 11:10'),
(11, 'stage', 11, 'en_cours', 'cloture', NULL, 11, '2026-07-15 09:00'),
-- Stage 12 (Aminata, nouvelle déclaration)
(12, 'stage', 12, NULL, 'declare', NULL, 14, CURRENT_TIMESTAMP - INTERVAL '3 days'),
-- Stage 13 (Astou) : l'essentiel du parcours, jusqu'à la soutenance planifiée
(13, 'stage', 13, NULL, 'declare', NULL, 23, CURRENT_TIMESTAMP - INTERVAL '160 days'),
(13, 'stage', 13, 'declare', 'declare', 'Encadrant affecté : Mamadou Diagne', 11, CURRENT_TIMESTAMP - INTERVAL '158 days'),
(13, 'convention', 12, 'validee_encadrant', 'generee', 'Convention CONV-2026-0006', 11, CURRENT_TIMESTAMP - INTERVAL '140 days'),
(13, 'convention', 12, 'signee', 'validee', NULL, 11, CURRENT_TIMESTAMP - INTERVAL '132 days'),
(13, 'stage', 13, 'declare', 'en_cours', NULL, 11, CURRENT_TIMESTAMP - INTERVAL '132 days'),
(13, 'jalon', 12, 'depose', 'valide', 'Bon rapport.', 2, CURRENT_TIMESTAMP - INTERVAL '10 days'),
(13, 'soutenance', 3, NULL, 'planifiee', NULL, 11, CURRENT_TIMESTAMP - INTERVAL '8 days');


-- ===================== NOTIFICATIONS =====================
-- Chacune correspond à une action visible ailleurs (statut ou liste « à traiter »)

INSERT INTO notifications (utilisateur_id, message, lien, lu, created_at) VALUES
-- Admin Informatique (11)
(11, 'Aminata Sow a proposé une nouvelle entreprise : Baobab BTP (à valider).', 'admin.html#entreprises', FALSE, CURRENT_TIMESTAMP - INTERVAL '3 days'),
(11, 'Aminata Sow a déclaré un stage : un encadrant est à affecter.', 'admin.html#stages', FALSE, CURRENT_TIMESTAMP - INTERVAL '3 days'),
(11, 'Le maître de stage d''Aminata Sow (Alioune Dieng, Baobab BTP) n''a pas de compte : à créer.', 'admin.html#utilisateurs', FALSE, CURRENT_TIMESTAMP - INTERVAL '3 days'),
(11, 'Pape Diouf a déposé le scan signé de sa convention (à valider).', 'admin.html#conventions', FALSE, CURRENT_TIMESTAMP - INTERVAL '2 days'),
(11, 'Ndeye Seck a déposé l''attestation de fin de stage d''Awa Diop (à valider).', 'admin.html#stages', FALSE, CURRENT_TIMESTAMP - INTERVAL '1 day'),
-- Admin Gestion (20)
(20, 'Seydou Cissé a validé la convention d''Ibrahima Ba : elle est à générer.', 'admin.html#conventions', FALSE, CURRENT_TIMESTAMP - INTERVAL '3 days'),
-- Encadrants
(2, 'Ndeye Seck a confirmé la convention de Khady Mbaye : elle est à valider.', 'encadrant.html#conventions', FALSE, CURRENT_TIMESTAMP - INTERVAL '4 days'),
(2, 'La soutenance d''Awa Diop est planifiée : Salle A101, de 9 h à 10 h.', 'encadrant.html#soutenances', FALSE, CURRENT_TIMESTAMP - INTERVAL '1 day'),
-- Maître de stage
(10, 'Mariama Fall a soumis sa convention : elle est à confirmer.', 'maitre-stage.html#conventions', FALSE, CURRENT_TIMESTAMP - INTERVAL '2 days'),
-- Étudiants
(3, 'Échéance proche : « Rapport intermédiaire » est à déposer dans 3 jours.', 'etudiant.html#mon-stage', TRUE, CURRENT_TIMESTAMP - INTERVAL '18 days'),
(3, 'Mamadou Diagne a planifié une visite de suivi (à distance).', 'etudiant.html#mon-stage', FALSE, CURRENT_TIMESTAMP - INTERVAL '6 days'),
(4, 'Votre soutenance est planifiée : Salle A101, de 9 h à 10 h.', 'etudiant.html#fin-de-stage', FALSE, CURRENT_TIMESTAMP - INTERVAL '1 day'),
(5, 'Votre stage est clôturé.','etudiant.html#fin-de-stage', TRUE, '2026-07-15 09:00'),
(6, 'Votre convention CONV-2026-0005 est générée : téléchargez-la, faites-la signer, puis déposez le scan.', 'etudiant.html#convention', FALSE, CURRENT_TIMESTAMP - INTERVAL '5 days'),
(14, 'Convention refusée : preuve d''acceptation non valable.', 'etudiant.html#convention', TRUE, CURRENT_TIMESTAMP - INTERVAL '45 days'),
(17, 'Convention à corriger : la gratification convenue est de 60 000 FCFA par mois, pas 100 000.', 'etudiant.html#convention', FALSE, CURRENT_TIMESTAMP - INTERVAL '6 days');
