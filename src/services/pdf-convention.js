// src/services/pdf-convention.js
// Dessine la convention de stage : ouvre le modèle officiel de l'école
// (ressources/modele-convention.pdf) et écrit les données PAR-DESSUS, aux bonnes positions.
// Le logo, la mise en page et les articles restent exactement ceux de l'école.
// Ce fichier ne contient aucun SQL, ne touche jamais à « res » et n'écrit aucun fichier :
// il renvoie les octets du PDF, c'est services/conventions.js qui les range dans uploads/.
//
// Les positions ont été mesurées une fois sur le modèle (page A4 : 595 x 842 points).
// Chaque position est donnée COMME ON LIT LA PAGE : « basDeLigne » = distance depuis le HAUT
// de la page jusqu'au bas de la ligne à remplir. pdf-lib, lui, compte depuis le BAS :
// c'est convertirY qui fait le passage. Si l'école change son modèle, on remesure.

const fs = require('fs');
const path = require('path');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const CHEMIN_MODELE = path.join(__dirname, '..', '..', 'ressources', 'modele-convention.pdf');

const HAUTEUR_PAGE = 841.92;
const TAILLE_TEXTE = 12;          // comme le texte imprimé du modèle (décidé le 21 décembre : 10 était trop petit)
const TAILLE_MINIMALE = 8;          // en dessous, un texte trop long deviendrait illisible
const REMONTEE_DU_TEXTE = 6;        // le texte se pose un peu AU-DESSUS des pointillés
const NOIR = rgb(0, 0, 0);

// ===================== POSITIONS MESURÉES SUR LE MODÈLE =====================

// Page 1 : le numéro, centré sous le titre « CONVENTION DE STAGE »
const NUMERO = { centreX: 297.6, y: HAUTEUR_PAGE - 252 };

// Page 2 : l'entreprise (x = début de l'écriture, basDeLigne = ligne à remplir)
const ENTREPRISE_NOM = { x: 62, basDeLigne: 281.3, largeurMax: 490 };
const ENTREPRISE_ADRESSE = { x: 78, basDeLigne: 296.5, largeurMax: 475 };
const ENTREPRISE_TELEPHONE = { x: 90, basDeLigne: 327.0, largeurMax: 460 };
const RESPONSABLE_NOM_QUALITE = { x: 303, basDeLigne: 357.4, largeurMax: 252 };
const RESPONSABLE_TELEPHONE = { x: 140, basDeLigne: 372.6, largeurMax: 410 };
const ENTREPRISE_SECTEUR = { x: 190, basDeLigne: 403.0, largeurMax: 295 };

// Page 2 : l'étudiant (article 1)
const ETUDIANT_NOM = { x: 110, basDeLigne: 471.9, largeurMax: 155 };
const ETUDIANT_DIPLOME = { x: 187, basDeLigne: 487.1, largeurMax: 365 };
const ETUDIANT_CODE_PERMANENT = { x: 118, basDeLigne: 532.7, largeurMax: 95 };
const ETUDIANT_TELEPHONE = { x: 246, basDeLigne: 532.7, largeurMax: 75 };

// Page 2 : le sujet (article 2, deux lignes pointillées) et la durée (article 3)
const SUJET = { x: 32, premiereLigne: 631.3, deuxiemeLigne: 646.4, largeurMax: 520 };
const DATE_DEBUT = { x: 188, basDeLigne: 676.0, largeurMax: 100 };
const DATE_FIN = { x: 335, basDeLigne: 676.0, largeurMax: 95 };
const DUREE_EN_MOIS = { x: 482, basDeLigne: 676.0, largeurMax: 40 };

// Page 3 : les deux cases « STAGE GRATIFIÉ » (centre de chaque case), et l'enseignant responsable
const CASE_NON = { centreX: 180.85, centreY: HAUTEUR_PAGE - 263.05 };
const CASE_OUI = { centreX: 329.25, centreY: HAUTEUR_PAGE - 263.05 };
const ENSEIGNANT_NOM = { x: 76, basDeLigne: 555.6, largeurMax: 205 };
const ENSEIGNANT_PRENOM = { x: 382, basDeLigne: 555.6, largeurMax: 170 };

// Page 4 : la fiche de renseignements. Ces trois lignes n'ont pas de pointillés :
// le texte s'écrit sur la même base que le libellé (d'où les 3,4 points ajoutés, qui annulent la remontée).
const FICHE_NOM = { x: 66, basDeLigne: 127.2, largeurMax: 300 };
const FICHE_PRENOMS = { x: 86, basDeLigne: 168.6, largeurMax: 300 };
const FICHE_CODE_PERMANENT = { x: 128, basDeLigne: 230.7, largeurMax: 300 };

// ===================== PETITES FONCTIONS =====================

// pdf-lib compte depuis le bas de la page, nous avons mesuré depuis le haut.
function convertirY(basDeLigne) {
  return HAUTEUR_PAGE - basDeLigne + REMONTEE_DU_TEXTE;
}

// Un texte vide ou absent n'écrit rien (la ligne reste vierge, à remplir à la main).
// Les caractères que la police ne sait pas dessiner (emoji, lettres rares) deviennent « ? » :
// sans cela, pdf-lib lèverait une erreur et la génération échouerait.
function preparerTexte(texte, police) {
  if (texte === null || texte === undefined) {
    return '';
  }
  const caracteresAcceptes = new Set(police.getCharacterSet());
  const texteSimple = String(texte).replace(/\s+/g, ' ').trim();
  let resultat = '';
  for (const caractere of texteSimple) {
    if (caracteresAcceptes.has(caractere.codePointAt(0))) {
      resultat = resultat + caractere;
    } else {
      resultat = resultat + '?';
    }
  }
  return resultat;
}

// Écrit une ligne de texte. Si elle est trop large pour sa place, on réduit la taille
// (jusqu'à TAILLE_MINIMALE) plutôt que de déborder sur la suite de la ligne.
function ecrireChamp(contexte, page, texte, position) {
  const texteSimple = preparerTexte(texte, contexte.police);
  if (texteSimple === '') {
    return;
  }
  let taille = TAILLE_TEXTE;
  while (taille > TAILLE_MINIMALE && contexte.police.widthOfTextAtSize(texteSimple, taille) > position.largeurMax) {
    taille = taille - 0.5;
  }
  page.drawText(texteSimple, {
    x: position.x,
    y: convertirY(position.basDeLigne),
    size: taille,
    font: contexte.police,
    color: NOIR,
  });
}

// Met une croix « X » au centre d'une case à cocher.
function cocherCase(contexte, page, laCase) {
  const taille = 11;
  const largeur = contexte.policeGras.widthOfTextAtSize('X', taille);
  page.drawText('X', {
    x: laCase.centreX - largeur / 2,
    y: laCase.centreY - 3.6,        // 3,6 = environ la moitié de la hauteur d'une majuscule
    size: taille,
    font: contexte.policeGras,
    color: NOIR,
  });
}

// '2027-01-10' devient '10/01/2027'
function formaterDate(dateIso) {
  if (typeof dateIso !== 'string' || dateIso.length !== 10) {
    return '';
  }
  const morceaux = dateIso.split('-');
  return morceaux[2] + '/' + morceaux[1] + '/' + morceaux[0];
}

// Durée arrondie au mois le plus proche, d'au moins 1 mois.
function calculerDureeEnMois(dateDebut, dateFin) {
  const debut = new Date(dateDebut + 'T00:00:00Z');
  const fin = new Date(dateFin + 'T00:00:00Z');
  const nombreDeJours = (fin - debut) / (24 * 60 * 60 * 1000);
  const nombreDeMois = Math.round(nombreDeJours / 30.4375);
  if (nombreDeMois < 1) {
    return 1;
  }
  return nombreDeMois;
}

// Assemble des morceaux de texte avec un séparateur, en ignorant ceux qui sont vides.
function joindreNonVides(morceaux, separateur) {
  let resultat = '';
  for (const morceau of morceaux) {
    if (morceau === null || morceau === undefined || String(morceau).trim() === '') {
      continue;
    }
    if (resultat !== '') {
      resultat = resultat + separateur;
    }
    resultat = resultat + String(morceau).trim();
  }
  return resultat;
}

// Coupe un texte en lignes de largeur maximale donnée, mot par mot.
function decouperEnLignes(texte, police, taille, largeurMax) {
  const mots = texte.split(' ');
  const lignes = [];
  let ligneEnCours = '';
  for (const mot of mots) {
    let essai = mot;
    if (ligneEnCours !== '') {
      essai = ligneEnCours + ' ' + mot;
    }
    if (ligneEnCours === '' || police.widthOfTextAtSize(essai, taille) <= largeurMax) {
      ligneEnCours = essai;
    } else {
      lignes.push(ligneEnCours);
      ligneEnCours = mot;
    }
  }
  lignes.push(ligneEnCours);
  return lignes;
}

// Le sujet doit tenir sur les deux lignes du modèle : au-delà, la deuxième ligne se termine par « ... ».
function ecrireSujet(contexte, page, sujet) {
  const texteSimple = preparerTexte(sujet, contexte.police);
  if (texteSimple === '') {
    return;
  }
  const lignes = decouperEnLignes(texteSimple, contexte.police, TAILLE_TEXTE, SUJET.largeurMax);

  let deuxiemeLigne = lignes[1];
  if (lignes.length > 2) {
    while (contexte.police.widthOfTextAtSize(deuxiemeLigne + '...', TAILLE_TEXTE) > SUJET.largeurMax) {
      deuxiemeLigne = deuxiemeLigne.slice(0, -1);
    }
    deuxiemeLigne = deuxiemeLigne + '...';
  }

  ecrireChamp(contexte, page, lignes[0], { x: SUJET.x, basDeLigne: SUJET.premiereLigne, largeurMax: SUJET.largeurMax });
  ecrireChamp(contexte, page, deuxiemeLigne, { x: SUJET.x, basDeLigne: SUJET.deuxiemeLigne, largeurMax: SUJET.largeurMax });
}

// ===================== UNE FONCTION PAR PAGE =====================

function remplirPage1(contexte, page, numero) {
  const texte = 'N° ' + preparerTexte(numero, contexte.policeGras);
  const largeur = contexte.policeGras.widthOfTextAtSize(texte, 12);
  page.drawText(texte, {
    x: NUMERO.centreX - largeur / 2,
    y: NUMERO.y,
    size: 12,
    font: contexte.policeGras,
    color: NOIR,
  });
}

function remplirEntreprise(contexte, page, donnees) {
  ecrireChamp(contexte, page, donnees.entreprise_raison_sociale, ENTREPRISE_NOM);
  ecrireChamp(contexte, page, joindreNonVides([donnees.entreprise_adresse, donnees.entreprise_ville, donnees.entreprise_pays], ', '), ENTREPRISE_ADRESSE);
  ecrireChamp(contexte, page, donnees.entreprise_telephone, ENTREPRISE_TELEPHONE);

  const nomDuResponsable = joindreNonVides([donnees.maitre_stage_prenom, donnees.maitre_stage_nom], ' ');
  const responsable = joindreNonVides([nomDuResponsable, donnees.maitre_stage_fonction], ', ');
  ecrireChamp(contexte, page, responsable, RESPONSABLE_NOM_QUALITE);
  ecrireChamp(contexte, page, donnees.maitre_stage_telephone, RESPONSABLE_TELEPHONE);
  ecrireChamp(contexte, page, donnees.entreprise_secteur, ENTREPRISE_SECTEUR);
}

function remplirEtudiant(contexte, page, donnees) {
  ecrireChamp(contexte, page, joindreNonVides([donnees.etudiant_prenom, donnees.etudiant_nom], ' '), ETUDIANT_NOM);
  ecrireChamp(contexte, page, joindreNonVides([donnees.etudiant_filiere, donnees.etudiant_niveau], ' - '), ETUDIANT_DIPLOME);
  ecrireChamp(contexte, page, donnees.etudiant_code_permanent, ETUDIANT_CODE_PERMANENT);
  ecrireChamp(contexte, page, donnees.etudiant_telephone, ETUDIANT_TELEPHONE);
}

function remplirSujetEtDuree(contexte, page, donnees) {
  ecrireSujet(contexte, page, donnees.sujet);

  ecrireChamp(contexte, page, formaterDate(donnees.date_debut), DATE_DEBUT);
  ecrireChamp(contexte, page, formaterDate(donnees.date_fin), DATE_FIN);
  // Sans les deux dates, la durée ne peut pas être calculée : la case reste vierge
  if (donnees.date_debut && donnees.date_fin) {
    const duree = calculerDureeEnMois(donnees.date_debut, donnees.date_fin);
    ecrireChamp(contexte, page, String(duree), DUREE_EN_MOIS);
  }
}

function remplirPage2(contexte, page, donnees) {
  remplirEntreprise(contexte, page, donnees);
  remplirEtudiant(contexte, page, donnees);
  remplirSujetEtDuree(contexte, page, donnees);
}

function remplirPage3(contexte, page, donnees) {
  // Une gratification de 0 veut dire « pas de gratification »
  if (Number(donnees.gratification) > 0) {
    cocherCase(contexte, page, CASE_OUI);
  } else {
    cocherCase(contexte, page, CASE_NON);
  }
  ecrireChamp(contexte, page, donnees.encadrant_nom, ENSEIGNANT_NOM);
  ecrireChamp(contexte, page, donnees.encadrant_prenom, ENSEIGNANT_PRENOM);
}

function remplirPage4(contexte, page, donnees) {
  ecrireChamp(contexte, page, donnees.etudiant_nom, FICHE_NOM);
  ecrireChamp(contexte, page, donnees.etudiant_prenom, FICHE_PRENOMS);
  ecrireChamp(contexte, page, donnees.etudiant_code_permanent, FICHE_CODE_PERMANENT);
}

// ===================== LA FONCTION PUBLIQUE =====================

// numero : 'CONV-2026-0006'.
// donnees : les valeurs lues en base (voir lireDonneesPourPdf dans services/conventions.js).
// Renvoie les octets du PDF. Les champs que la plateforme ne connaît pas
// (représentant de l'entreprise, adresse de l'étudiant, naissance…) restent en blanc :
// ils seront remplis à la main lors de la signature papier.
async function creerPdfConvention(numero, donnees) {
  const octetsDuModele = await fs.promises.readFile(CHEMIN_MODELE);
  const document = await PDFDocument.load(octetsDuModele);

  const contexte = {
    police: await document.embedFont(StandardFonts.TimesRoman),
    policeGras: await document.embedFont(StandardFonts.TimesRomanBold),
  };
  const pages = document.getPages();

  remplirPage1(contexte, pages[0], numero);
  remplirPage2(contexte, pages[1], donnees);
  remplirPage3(contexte, pages[2], donnees);
  remplirPage4(contexte, pages[3], donnees);

  return document.save();
}

module.exports = {
  creerPdfConvention,
};