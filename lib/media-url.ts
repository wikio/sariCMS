/**
 * Les URLs importées depuis des tableaux Markdown se retrouvent parfois
 * stockées sous la forme `[URL](URL)`. Les navigateurs ne peuvent pas utiliser
 * cette syntaxe directement comme source d'image : extraire le lien cible au
 * moment de l'affichage, sans réécrire la valeur en base.
 */
export function normalizeMediaUrl(value: unknown): string {
  const raw = String(value ?? '').trim();
  const markdownLink = raw.match(/^\[[^\]]*\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)$/i);
  return markdownLink ? markdownLink[1] : raw;
}
