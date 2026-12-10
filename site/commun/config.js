// @ts-check
// Réglages communs à toute l'application : un seul endroit à adapter (SPEC § 3.1).
// La couleur d'accent et l'icône de l'onglet sont dans style.css et favicon.svg (même dossier).

// À ADAPTER : préfixe des préférences personnelles (localStorage), propre à l'application, sans espace ni accent.
export const PREFIXE = 'rapports';
// Version datée de l'application, affichée discrètement sur le bandeau de l'accueil : à changer à chaque mise en ligne.
export const VERSION_APP = '10/12/26';

// À ADAPTER : chiffrement de certains champs dans le navigateur (SPEC § 5.8, commun/chiffrement.js) ; null = aucun.
// champs : { Table: { Colonne: 'texte' | 'nombre' | 'liste' } } ; codes : { Table: colonne du pseudonyme « C-0417 » }
// (facultatif : désigne une ligne tant que ses champs sont masqués ; colonne affichée des références vers la table).
// Exemple : { champs: { Personnes: { Email: 'texte', Telephone: 'texte' } }, codes: { Personnes: 'Code' } }
// Rapports et suivis (2026-11-07, APP § 11) : texte des rubriques, commentaires de relecture, positionnement MD et
// signatures recopiées dans les rapports. Le nom du ou de la professeur·e reste lisible (liste des rapports sans la clé).
/** @type {import('./chiffrement.js').DeclarationChiffrement | null} */
export const CHIFFREMENT = {
  champs: {
    Rapports: { Contenu: 'texte', Contexte: 'texte', Commentaires: 'texte', Positionnement: 'texte', Signature_cmi: 'texte', Signature_ipr: 'texte' },
    Bilans_MD: { Positionnement: 'texte' },
    Retours_PSTG: { Positionnement: 'texte', Commentaire: 'texte' },
    EDT: { Nom: 'texte' },                 // noms des professeur·es dans les emplois du temps (APP § 11, 2026-11-10)
    EdT_memo: { Professeur: 'texte' },
  },
  codes: {},
};
