// @ts-check
// Page imprimable d'un rapport (onglet ouvert par « Imprimer / PDF », puis Ctrl/Cmd + P → Enregistrer en PDF), mise en
// page comme le modèle Word : logo et en-tête, titre, tableau d'identification, thème, rubriques, signatures,
// « Page n sur N ». Les consignes et le positionnement MD n'y figurent jamais. Logique pure (tests/rapports.test.js).
import { LOGO } from './logo.js';
import { rendreRubrique, sourceRubrique, CSS_RENDU } from './mise-en-forme.js';
import { dateFr, anneeScolaire, remettreEnForme, lireStructure, lireObjet, titreImprime, lirePositionnement, couleurNiveau } from './logique.js';

// Police Marianne (Système de design de l'État, paquet @gouvfr/dsfr) : celle installée sur le poste, sinon le CDN ;
// Arial si aucune n'est disponible.
// Formules : rendues par l'écran (KaTeX), seule la feuille de style est chargée par la page imprimée.
export const KATEX_CSS = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css';
const DSFR = 'https://cdn.jsdelivr.net/npm/@gouvfr/dsfr@1.12.1/dist/fonts/';
const POLICE = ['Regular:400:normal', 'Regular_Italic:400:italic', 'Bold:700:normal', 'Bold_Italic:700:italic'].map(x => {
  const [f, poids, style] = x.split(':');
  return `@font-face { font-family: "Marianne"; font-weight: ${poids}; font-style: ${style}; font-display: swap;
    src: local("Marianne ${f.replace('_', ' ')}"), local("Marianne-${f}"), url("${DSFR}Marianne-${f}.woff2") format("woff2"); }`;
}).join('\n');

/** @param {any} s */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Image de signature : seulement une image en data URL (jamais une adresse externe ni du HTML).
/** @param {any} s */
const imageSure = s => /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(String(s || '')) ? String(s) : '';
// Texte d'une rubrique : un seul bloc ; chaque retour à la ligne est un simple saut de ligne, sans espace en plus (les
// lignes vides sont ignorées). L'espace entre blocs n'existe qu'entre rubriques (APP § 11, 2026-11-08).
/** @param {string} t */
export const paragraphes = t => { const l = String(t || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean); return l.length ? `<p>${l.map(esc).join('<br>')}</p>` : ''; };

/**
 * @typedef {object} ContexteImpression
 * @property {string} titreDocument      Types_rapport.Titre
 * @property {string[]} entete           lignes de l'en-tête (Parametres.entete)
 * @property {string} discipline
 * @property {string} cmi                nom du ou de la CMi
 * @property {string} titreCmi           « La chargée de mission »…
 * @property {string} ipr                nom de l'IA-IPR
 * @property {string} titreIpr           « L'IA-IPR »
 * @property {string} nomFichier         titre de la page = nom proposé pour le PDF
 * @property {boolean} [sansCmi]         rapport rédigé par un·e IA-IPR seul·e : ni case ni signature CMi
 * @property {string} [pied]             début du bas de page (Parametres.pied), suivi de « p n/N. NOM Prénom »
 * @property {number | string} [tailleSignature]  hauteur maximale des signatures imprimées, en mm (Parametres.taille_signature)
 * @property {{ Code?: any, Libelle?: any }[]} [grille]  compétences du type (conversion des anciennes puces en « (P1) … »)
 * @property {any} [katex]               KaTeX pour les formules (par défaut window.katex)
 * @property {boolean} [justifie]        texte justifié (Parametres.texte_justifie = « oui ») ; sinon aligné à gauche
 */
// « CERT. CL N · Titulaire · échelon 7 » (Rapports.Prof_statut) → grade et échelon séparés.
/** @param {any} statut */
export function gradeEchelon(statut) {
  const parts = String(statut || '').split('·').map(x => x.trim()).filter(Boolean);
  const e = parts.find(x => /^échelon\s/i.test(x));
  return { grade: parts[0] && !/^échelon/i.test(parts[0]) ? parts[0] : '', echelon: e ? e.replace(/^échelon\s*/i, '') : '' };
}
// « L'intéressé », « L'intéressée » selon la civilité du ou de la professeur·e (APP § 11) ; sinon forme inclusive.
/** @param {any} civilite */
export const interesse = civilite => /^m(?:me|lle|m)\b/i.test(String(civilite || '').trim()) ? "L'intéressée"
  : /^m\.?$|^monsieur$/i.test(String(civilite || '').trim()) ? "L'intéressé" : "L'intéressé·e";

// « Enseignant », « Enseignante » selon la civilité (APP § 11, même exception que `interesse`) ; sinon inclusif.
/** @param {any} civilite */
export const enseignant = civilite => (/^m(?:me|lle|m)\b/i.test(String(civilite || '').trim()) ? 'Enseignante'
  : /^m\.?$|^monsieur$/i.test(String(civilite || '').trim()) ? 'Enseignant' : 'Enseignant·e');
// Prénom en minuscules capitalisées (« JEAN-MARC » → « Jean-Marc »), nom en capitales.
/** @param {any} t */
export const prenomCapitalise = t => String(t || '').trim().toLocaleLowerCase('fr').replace(/(^|[\s'’-])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase('fr'));
// « M. Évariste GALOIS » : civilité, prénom, NOM.
/** @param {Record<string, any>} r */
export const identite = r => [String(r.Prof_civilite || '').trim(), prenomCapitalise(r.Prof_prenom), String(r.Prof_nom || '').trim().toLocaleUpperCase('fr')]
  .filter(Boolean).join(' ');

// o.editable : aperçu modifiable (onglet « Aperçu » de l'écran) : mêmes page et police, chaque rubrique et le thème
// modifiables sur place (contenteditable, texte brut, data-texte = code de la rubrique), rubriques vides comprises.
// o.apercu : onglet « Aperçu » (relecture) : rubriques vides comprises, chacune dans un bloc data-rub suivi d'une zone
// .notes (suggestions, commentaires) ; l'écran remplit ces blocs (texte relu, passages commentés) — rien n'est imprimé.
/** @param {Record<string, any>} r ligne de Rapports (déchiffrée) @param {ContexteImpression} c @param {{ editable?: boolean, apercu?: boolean }} [o] @returns {string} */
export function htmlImpression(r, c, o = {}) {
  const ap = !!o.apercu;
  // Texte aligné à gauche par défaut ; justifié si Parametres.texte_justifie = « oui » (2026-11-29).
  const aligne = c.justifie ? 'justify' : 'left';
  const ed = !!o.editable || ap;
  const contenu = lireObjet(r.Contenu);
  const rubriques = lireStructure(r.Structure).filter(x => x.imprimee !== false && (ed || String(contenu[x.code] || '').trim()));
  // Rubrique : Markdown rendu (2026-11-29). Aperçu : bloc data-texte que l'écran remplit (rendu, ou source à corriger).
  const rendu = (/** @type {import('./logique.js').RubriqueFigee} */ x) => rendreRubrique(sourceRubrique(x, contenu[x.code], c.grille || []), c.katex !== undefined ? { katex: c.katex } : {});
  const bloc = (/** @type {import('./logique.js').RubriqueFigee} */ x) => (ed
    ? `<div class="ed rendu" ${o.editable ? 'contenteditable="plaintext-only" ' : ''}spellcheck="true" data-texte="${esc(x.code)}" title="${esc(x.titre)}" data-vide="${esc(x.titre)}…">${rendu(x)}</div>`
    : `<div class="rendu">${rendu(x)}</div>`);
  const prof = [r.Prof_nom, r.Prof_prenom].filter(Boolean).join(' ');
  // Bas de page : « RAPPORT DE VISITE - inspection de mathématiques   p 1/2.   NOM Prénom » (chaîne CSS échappée).
  const css = (/** @type {string} */ t) => `"${String(t).replace(/["\\\n\r]/g, ' ')}"`;
  const pied = `${css(`${c.pied || 'RAPPORT DE VISITE'}      p `)} counter(page) "/" counter(pages) ${css(`.      ${prof}`)}`;
  const hSig = Math.min(40, Math.max(6, Number(c.tailleSignature) || 15));
  const sig = (/** @type {string} */ titre, /** @type {any} */ img) => `<div class="s"><div class="t">${esc(titre)}</div>
    ${imageSure(img) ? `<img src="${imageSure(img)}" alt="Signature">` : '<div class="vide"></div>'}</div>`;
  // En-têtes du modèle Word : la page 1 a le sien (grand logo, lignes en gras, année scolaire, pas de titre) ; les
  // pages suivantes reprennent un en-tête réduit avec le titre au centre (thead, répété par le navigateur à chaque
  // page). Sur la page 1, l'en-tête de première page recouvre ce thead (marge négative, fond blanc).
  const lignes = c.entete.map(esc).join('<br>');
  // Logo de l'académie (Administration → Académie) : c.logo ; absent du contexte = celui d'Orléans-Tours (anciens appels) ;
  // vide = pas de logo, le nom de l'académie à la place.
  const logo = c.logo === undefined ? LOGO : c.logo;
  const imgLogo = logo ? `<img src="${esc(logo)}" alt="${esc(c.academie || 'Logo de l\'académie')}">` : `<div class="sans-logo">${esc(c.academie || '')}</div>`;
  const enteteSuite = `<div class="entete suite">${imgLogo}
    <div class="centre">${esc(String(c.titreDocument || '').replace(/,\s*/, ' '))}</div>
    <div class="droite"><div class="lignes">${lignes}</div></div></div>`;
  const enteteUne = `<div class="entete une">${imgLogo}
    <div class="droite"><div class="lignes">${lignes}</div><div class="annee">Année scolaire ${esc(anneeScolaire(r.Date_visite))}</div></div></div>`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(c.nomFichier)}</title>
<link rel="stylesheet" href="${KATEX_CSS}">
<style>
  ${POLICE}
  @page { size: A4; margin: 12mm 15mm 16mm; @bottom-left { content: ${pied}; font: 7.5pt Marianne, Arial, sans-serif; white-space: pre; } }
  body { font: 10pt/1.25 Marianne, Arial, Helvetica, sans-serif; color: #000; margin: 0; background: #fff; }
  .outil { position: sticky; top: 0; z-index: 2; background: #f5f6f7; padding: 8px; border-bottom: 1px solid #ccc; font: 13px sans-serif; }
  .page { max-width: 180mm; margin: 0 auto; padding: 6mm 0; }
  table.mise { width: 100%; border-collapse: collapse; } table.mise > thead > tr > td, table.mise > tbody > tr > td { padding: 0; }
  .entete { display: flex; justify-content: space-between; align-items: center; gap: 4mm; background: #fff; }
  .entete .droite { text-align: right; flex: none; }
  .entete.suite { height: 18mm; box-sizing: border-box; padding-bottom: 3mm; }
  .entete.suite img { width: 21mm; flex: none; }
  .entete.suite .centre { flex: 1; text-align: center; font-size: 8pt; font-weight: 700; text-transform: uppercase; }
  .entete.suite .lignes { font-size: 8pt; line-height: 1.25; }
  .entete.une { position: relative; z-index: 1; margin-top: -18mm; padding-bottom: 4mm; align-items: flex-start; }
  /* Logo de 54 mm, son blanc gauche (4 mm) caché dans la marge : le dessin commence au bord de la marge ; le texte de
     droite descend jusqu'à la ligne « ACADÉMIE » du logo (82 px sur 255 de haut dans l'image, soit 10,7 mm à cette taille). */
  .entete.une img { width: 54mm; flex: none; margin-left: -4mm; }
  .entete .sans-logo { flex: none; width: 54mm; font-weight: 700; font-size: 11pt; }
  .entete.suite .sans-logo { width: 21mm; font-size: 7pt; }
  .entete.une .droite { margin-top: 9.4mm; }
  .entete.une .lignes { font-size: 11pt; font-weight: 700; line-height: 1.25; }
  .entete.une .annee { font-size: 10pt; margin-top: 2mm; }
  table.id { width: 100%; border-collapse: collapse; margin-bottom: 3mm; font-size: 9.5pt; }
  table.id td { border: 1px solid #000; padding: 1mm 2mm; vertical-align: top; }
  table.id td.titre { text-align: center; font-weight: 700; font-size: 14pt; text-transform: uppercase; border: 0; border-bottom: 1px solid #000; padding: 0 0 2mm; }
  .theme { text-align: right; font-weight: 700; margin: 2mm 0 4mm; }
  /* Saut de page avant une rubrique (Structure : saut, 2026-12-01) ; à l'écran (aperçu), un filet pointillé. */
  .rub.saut { break-before: page; page-break-before: always; }
  @media screen { .rub.saut { border-top: 2px dashed #a78bdb; padding-top: 2mm; margin-top: 4mm; position: relative; }
    .rub.saut::before { content: 'saut de page'; position: absolute; top: -2.6mm; right: 0; font-size: 7pt; color: #7c4dcc; background: #fff; padding: 0 1mm; } }
  .rub { position: relative; } .bt-saut { position: absolute; left: -22mm; top: 0; font: 7pt sans-serif; color: #7c4dcc; background: #f5f0ff;
    border: 1px solid #d8c8f5; border-radius: 3px; padding: 0 1mm; cursor: pointer; opacity: .25; } .rub:hover > .bt-saut { opacity: 1; }
  @media print { .bt-saut { display: none; } }
  .contexte { font-style: italic; white-space: pre-wrap; text-align: ${aligne}; margin: 2mm 0 0; }
  .contexte .ed { font-style: italic; display: block; }
  h2 { font-size: 10pt; margin: 4mm 0 1mm; }
  .rub { margin-top: 3mm; }
  .ed { white-space: pre-wrap; text-align: ${aligne}; outline: 1px dashed #c9c9d1; outline-offset: 2px; border-radius: 2px; min-height: 1.4em; font-weight: normal; }
  .ed:hover { outline-color: #7a7a8c; } .ed:focus { outline: 2px solid #2563eb; background: #f5f8ff; }
  .ed:empty::before { content: attr(data-vide); color: #999; font-style: italic; }
  .ed.source { white-space: pre-wrap; background: #fafafa; }
  .ed.rendu { white-space: normal; cursor: text; }
  .rendu { text-align: ${aligne}; }${CSS_RENDU}
  p { margin: 0; text-align: ${aligne}; }
  ul { margin: 0; padding-left: 6mm; } li { margin: 0; }
  .signatures { display: flex; justify-content: space-between; gap: 6mm; margin-top: 8mm; padding-top: 2mm; border-top: 1px solid #000;
    page-break-inside: avoid; font-size: 9.5pt; }
  .signatures .s { flex: 1; } .signatures .s:not(:first-child) { text-align: center; }
  .signatures .t { font-weight: 700; } .signatures img { max-height: ${hSig}mm; max-width: 55mm; display: inline-block; margin-top: 1mm; }
  .signatures .vide { height: ${hSig}mm; }
  @media print { .outil { display: none; } .page { padding: 0; } }
  .ed:not([contenteditable]) { outline: none; }
  .ed[contenteditable]:not(:focus) { outline: 1px dashed #c9c9d1; }
  ins { background: #dbeafe; color: inherit; text-decoration: underline; text-decoration-color: #2563eb; text-underline-offset: 2px; }
  del { background: #fde2e2; color: #b91c1c; text-decoration: line-through; }
  mark { background: #fde68a; color: inherit; border-bottom: 2px solid #d97706; cursor: pointer; }
  mark.ok { background: #e5e7eb; border-bottom-color: #9ca3af; }
  mark.actif, .note.actif { box-shadow: 0 0 0 2px #d97706; }
  .notes { font: 12px/1.35 system-ui, sans-serif; margin: 1mm 0 0; }
  .notes:empty { display: none; }
  .notes > div { margin-top: 1mm; padding: 1.5mm 2mm; border-radius: 3px; }
  .notes .sugg { border-left: 3px solid #2563eb; background: #eff6ff; }
  .notes .note, .notes .glob { border-left: 3px solid #d97706; background: #fff7ed; }
  .notes .note.ok, .notes .glob.ok { border-left-color: #9ca3af; background: #f3f4f6; color: #6b7280; }
  .notes .q { font-style: italic; color: #92400e; } .notes .note.ok .q { color: inherit; }
  .notes .perdu { color: #b91c1c; font-size: 11px; }
  .notes button { font: 11px system-ui, sans-serif; padding: 1px 7px; margin-left: 4px; border: 1px solid #c9c9d1; border-radius: 4px; background: #fff; cursor: pointer; }
  .notes button.ok { background: #5b21a3; border-color: #5b21a3; color: #fff; }
  #commenter { position: absolute; z-index: 5; font: 12px system-ui, sans-serif; padding: 3px 9px; border: 1px solid #d97706; background: #fff7ed;
    color: #92400e; border-radius: 12px; cursor: pointer; box-shadow: 0 2px 6px rgba(0,0,0,.15); }
</style></head><body>
${ed ? '' : `<div class="outil">Ctrl / Cmd + P → « Enregistrer au format PDF ». Nom proposé : <strong>${esc(c.nomFichier)}.pdf</strong></div>`}
<div class="page"><table class="mise"><thead><tr><td>${enteteSuite}</td></tr></thead><tbody><tr><td>
${enteteUne}
<table class="id">
  <tr><td colspan="3" class="titre">${esc(c.titreDocument)}</td></tr>
  <tr><td colspan="3">${esc(enseignant(r.Prof_civilite))} : <strong>${esc(identite(r))}</strong></td></tr>
  <tr><td colspan="2">Statut : ${esc(remettreEnForme(r.Prof_statut, r.Prof_civilite))}</td><td>Discipline : ${esc(c.discipline)}</td></tr>
  <tr><td colspan="3">Coordonnées établissement : ${esc([r.Etab_nom, r.Etab_commune].filter(Boolean).join(', '))}${r.UAI ? ` – UAI ${esc(r.UAI)}` : ''}</td></tr>
  <tr><td>Date de la visite : ${esc(dateFr(r.Date_visite))}</td>${c.sansCmi ? `<td colspan="2">${esc(c.titreIpr)} : ${esc(c.ipr)}</td>`
    : `<td>${esc(c.titreCmi)} : ${esc(c.cmi)}</td><td>${esc(c.titreIpr)} : ${esc(c.ipr)}</td>`}</tr>
  <tr><td>Classe : ${esc(r.Classe)}</td><td>Effectif : ${esc(r.Effectif ?? '')}</td><td>Heure : ${esc(r.Heure)}</td></tr>
</table>
${ed && (o.editable || String(r.Contexte || '').trim()) ? `<div class="contexte"><span class="ed" ${o.editable ? 'contenteditable="plaintext-only" ' : ''}data-champ="Contexte" data-vide="contexte de la visite (facultatif : renouvellement, visite demandée…)">${esc(r.Contexte || '')}</span></div>`
  : String(r.Contexte || '').trim() ? `<div class="contexte">${esc(String(r.Contexte).trim())}</div>` : ''}
${ed ? `<div class="theme"><span class="l">Thème :</span> <span class="ed" ${o.editable ? 'contenteditable="plaintext-only" ' : ''}data-champ="Theme" data-vide="thème de la séance">${esc(r.Theme || '')}</span></div>`
  : String(r.Theme || '').trim() ? `<div class="theme"><span class="l">Thème :</span> ${esc(r.Theme)}</div>` : ''}
${rubriques.map((x, i) => `<div class="rub${x.saut && i ? ' saut' : ''}"${ap ? ` data-rub="${esc(x.code)}"` : ''}>${ap && i && o.sauts ? `<button class="bt-saut" data-saut="${esc(x.code)}" title="${x.saut ? 'Retirer le saut de page avant cette rubrique' : 'Commencer cette rubrique sur une nouvelle page'}">${x.saut ? '✕ saut de page' : '↧ saut de page'}</button>` : ''}${titreImprime(x) ? `<h2>${esc(x.titre)}</h2>` : ''}${bloc(x)}${ap ? '<div class="notes"></div>' : ''}</div>`).join('\n')}
<div class="signatures">
  <div class="s"><div class="t">Pris connaissance le,</div><div class="t">${esc(interesse(r.Prof_civilite))} :</div></div>
  ${c.sansCmi ? '' : sig(c.titreCmi, r.Signature_cmi)}
  ${sig(c.titreIpr, r.Signature_ipr)}
</div>
</td></tr></tbody></table></div></body></html>`;
}

// Positionnement MD ou PSTG (imprimé à part, jamais dans le rapport).
/** @param {Record<string, any>} r @param {{ Code: any, Libelle: any }[]} competences @param {string[]} niveaux @param {string} titre */
export function htmlPositionnement(r, competences, niveaux, titre) {
  const p = lirePositionnement(r.Positionnement);
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(titre)}</title><style>
  body { font: 11pt Arial, sans-serif; margin: 15mm; } table { border-collapse: collapse; width: 100%; }
  td, th { border: 1px solid #000; padding: 2mm; font-size: 10pt; vertical-align: top; } th { background: #eee; } td.x { text-align: center; font-weight: bold; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  td.phrase { font-size: 9.5pt; }
</style></head><body><h1 style="font-size:14pt">${esc(titre)}</h1>
<p>${esc([r.Prof_civilite, r.Prof_nom, r.Prof_prenom].filter(Boolean).join(' '))} — ${esc(r.Etab_nom)} — visite du ${esc(dateFr(r.Date_visite))}</p>
<table><tr><th>Compétence</th>${niveaux.map(n => `<th>${esc(n)}</th>`).join('')}</tr>
${competences.map(k => { const x = p[String(k.Code)] || { niveau: '', phrase: '' }; return `<tr><td>${esc(k.Libelle)}</td>${niveaux.map((n, i) => `<td class="x"${x.niveau === n ? ` style="background:${couleurNiveau(i + 1, niveaux.length)}"` : ''}>${x.niveau === n ? '×' : ''}</td>`).join('')}</tr>
${x.phrase ? `<tr><td class="phrase" colspan="${niveaux.length + 1}">${esc(x.phrase)}</td></tr>` : ''}`; }).join('')}
</table></body></html>`;
}
