// @ts-check
// Mise en forme des rubriques d'un rapport (APP § 11, 2026-11-29) : le texte est saisi en Markdown (gras, italique,
// puces, formules $…$ rendues par KaTeX), rendu à l'aperçu et à l'impression par commun/texte.js (sûr : tout est
// échappé). Une ligne « (P1) … » (code de compétence entre parenthèses en début de ligne) devient un élément de liste
// à pastille cerclée « P1 ». Les rapports d'avant (rubriques « une ligne = une puce ») sont convertis : chaque ligne
// d'une rubrique à puces devient « - … », ou « (P1) … » si elle commence par le libellé d'une compétence de la grille.
// Logique pure, testée avec Node (tests/mise-en-forme.test.js).
import { rendreTexte } from '../commun/texte.js';
import { norm } from '../commun/donnees.js';

const RE_CODE = /^(\s*)(?:[-*+]\s+)?\(([A-Z]{1,3}\d{1,2})\)\s*/;
const MARQUE = c => `⟦${c}⟧ `;
const RE_LISTE = /^\s*(?:[-*+•]|\d{1,3}[.)])\s+/;

// Mots significatifs (≥ 4 lettres, tronqués à 6 : « maîtriser » et « maîtrise » se rejoignent).
/** @param {any} t */
const mots = t => new Set(norm(t).split(/[^a-z0-9]+/).filter(m => m.length >= 4).map(m => m.slice(0, 6)));
// Code de la compétence dont le libellé ouvre la ligne (mots communs ≥ 60 % du libellé), sinon ''.
/** @param {string} ligne @param {{ Code?: any, Libelle?: any }[]} grille */
export function competenceDeLigne(ligne, grille) {
  const debut = ligne.split(/\s:\s|:\s*$/)[0];
  const l = mots(debut);
  let best = '', score = 0;
  for (const k of grille || []) {
    const m = mots(k.Libelle);
    if (!m.size) continue;
    const s = [...m].filter(x => l.has(x)).length / m.size;
    if (s > score) { score = s; best = String(k.Code || ''); }
  }
  return score >= 0.6 ? best : '';
}

// Texte d'avant (rubrique « Puces » : une ligne = une puce) → Markdown. Rubrique « Texte » : inchangé.
/** @param {any} texte @param {string} [forme] @param {{ Code?: any, Libelle?: any }[]} [grille] */
export function versMarkdown(texte, forme, grille = []) {
  const t = String(texte ?? '');
  if (forme !== 'Puces') return t;
  return t.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
    if (RE_CODE.test(l)) return l.replace(/^[-*+•]\s+/, '');
    const sans = l.replace(/^[-*+•]\s*/, '');
    const code = competenceDeLigne(sans, grille);
    return code ? `(${code}) ${sans}` : RE_LISTE.test(l) && !/^[•]/.test(l) ? l : `- ${sans}`;
  }).join('\n');
}

// Source Markdown d'une rubrique figée : telle quelle (rubrique « md »), sinon convertie.
/** @param {{ forme?: string, md?: boolean }} x @param {any} texte @param {{ Code?: any, Libelle?: any }[]} [grille] */
export const sourceRubrique = (x, texte, grille = []) => (x.md ? String(texte ?? '') : versMarkdown(texte, x.forme, grille));

// Markdown d'une rubrique → HTML (o.katex : KaTeX ; par défaut window.katex). Lignes « (P1) … » : pastilles.
/** @param {any} texte @param {{ katex?: any, impression?: boolean }} [o] */
export function rendreRubrique(texte, o = {}) {
  const src = String(texte ?? '').split(/\r?\n/).map(l => {
    const m = l.match(RE_CODE);
    return m ? `${m[1]}- ${MARQUE(m[2])}${l.slice(m[0].length)}` : l;
  }).filter(l => !/^\s*[-*+]\s*$/.test(l)).join('\n');   // puce restée vide : rien d'imprimé
  if (!src.trim()) return '';
  return rendreTexte(src, o).replace(/<li>⟦([A-Z]{1,3}\d{1,2})⟧ ?/g, '<li class="li-code"><span class="code-comp">$1</span>');
}

// Styles du rendu (aperçu, impression et rendu de la rédaction) : listes régulières, pastilles cerclées.
export const CSS_RENDU = `
  .rendu p { margin: 0; } .rendu p + p, .rendu p + ul, .rendu ul + p, .rendu p + ol, .rendu ol + p { margin-top: 1mm; }
  .rendu ul, .rendu ol { margin: 0; padding-left: 6mm; } .rendu li { margin: 0; } .rendu li > ul, .rendu li > ol { padding-left: 5mm; }
  .rendu li.li-code { list-style: none; padding-left: 9mm; text-indent: -9mm; margin-left: -6mm; }
  .rendu li.li-code > * { text-indent: 0; }
  .rendu .code-comp { display: inline-block; box-sizing: border-box; min-width: 8mm; margin-right: 1mm; padding: 0 1mm; text-indent: 0;
    text-align: center; border: 1px solid currentColor; border-radius: 1em; font-size: 0.78em; font-weight: 700; line-height: 1.35; vertical-align: 0.05em; }
  .rendu h1, .rendu h2, .rendu h3, .rendu h4 { font-size: 1em; margin: 1mm 0 0; }
  .rendu table { border-collapse: collapse; } .rendu td, .rendu th { border: 1px solid #999; padding: 0.5mm 1.5mm; }
  .rendu code.tex { color: #b91c1c; }`;

// --- Aides à la saisie (barre B, I, puce) ---
// Entoure la sélection [a, b) de « m » (** gras, * italique) ; sans sélection, insère « m‸m ».
/** @param {string} texte @param {number} a @param {number} b @param {string} m */
export function entourer(texte, a, b, m) {
  const sel = texte.slice(a, b);
  // déjà entouré : on retire la marque
  if (sel && texte.slice(a - m.length, a) === m && texte.slice(b, b + m.length) === m && !(m === '*' && texte.slice(a - 2, a) === '**'))
    return { texte: texte.slice(0, a - m.length) + sel + texte.slice(b + m.length), debut: a - m.length, fin: b - m.length };
  return { texte: texte.slice(0, a) + m + sel + m + texte.slice(b), debut: a + m.length, fin: b + m.length };
}
// Ajoute (ou retire, si toutes en ont) « - » au début des lignes touchées par la sélection [a, b).
/** @param {string} texte @param {number} a @param {number} b */
export function basculerPuces(texte, a, b) {
  const d = texte.lastIndexOf('\n', a - 1) + 1;
  let f = texte.indexOf('\n', Math.max(b - (b > a && texte[b - 1] === '\n' ? 1 : 0), a));
  if (f < 0) f = texte.length;
  const lignes = texte.slice(d, f).split('\n');
  const toutes = lignes.every(l => !l.trim() || /^\s*[-*+]\s/.test(l));
  const neuves = lignes.map(l => (!l.trim() ? l : toutes ? l.replace(/^(\s*)[-*+]\s/, '$1') : /^\s*[-*+]\s/.test(l) ? l : `- ${l}`));
  const bloc = neuves.join('\n');
  return { texte: texte.slice(0, d) + bloc + texte.slice(f), debut: d, fin: d + bloc.length };
}

// --- Guillemets français (2026-12-09) : la touche " donne « (ouvrant, suivi d'une espace insécable) ou » (fermant,
// précédé d'une espace insécable) selon ce qui précède le curseur ; dans une formule $…$, le " reste tel quel.
export const NBSP = ' ';
/** @param {string} texte @param {number} pos @returns {string} le texte à insérer à la place du " tapé */
export function guillemet(texte, pos) {
  const avant = String(texte || '').slice(0, pos);
  const ligne = avant.slice(avant.lastIndexOf('\n') + 1);
  if (((ligne.match(/(?<!\\)\$/g) || []).length) % 2 === 1) return '"';   // dans une formule
  const c = avant.slice(-1);
  return !c || /[\s(\[{'’« \-–—/]/.test(c) ? `«${NBSP}` : `${NBSP}»`;
}
// Bouton « » : entoure la sélection [a, b) de guillemets (espaces insécables) ; sans sélection, insère « ‸ ».
/** @param {string} texte @param {number} a @param {number} b */
export function entourerGuillemets(texte, a, b) {
  const sel = texte.slice(a, b).trim();
  const o = `«${NBSP}`, f = `${NBSP}»`;
  return { texte: texte.slice(0, a) + o + sel + f + texte.slice(b), debut: a + o.length, fin: a + o.length + sel.length };
}
// Fins de page de l'aperçu (A4, marges 12 / 16 mm : 269 mm de hauteur utile ; en-tête des pages suivantes : 18 mm,
// absent de l'aperçu à l'écran). Positions en mm depuis le haut du contenu ; un saut de page forcé (rubrique à la
// position donnée) commence une nouvelle page.
/** @param {number} hauteur hauteur totale du contenu (mm) @param {number[]} sauts positions des sauts forcés (mm) */
export function finsDePage(hauteur, sauts = [], o = { page: 269, entete: 18 }) {
  const fins = [];
  let fin = o.page;
  const s = [...sauts].sort((x, y) => x - y);
  for (let i = 0; fin < hauteur + 0.01 || i < s.length; ) {
    if (i < s.length && s[i] <= fin) { if (s[i] > 0) fins.push({ y: s[i], force: true }); fin = s[i] + o.page - o.entete; i++; continue; }
    if (fin >= hauteur) break;
    fins.push({ y: fin, force: false }); fin += o.page - o.entete;
  }
  return fins;
}
