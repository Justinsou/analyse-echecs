type Enfant = Node | string | null | undefined | false;
type Attributs = Record<string, unknown>;

/** Crée un élément. Les textes passent toujours par des nœuds texte, jamais par du HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(
  nom: K,
  attributs: Attributs = {},
  ...enfants: Enfant[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(nom);
  for (const [cle, valeur] of Object.entries(attributs)) {
    if (valeur === undefined || valeur === null || valeur === false) continue;
    if (cle.startsWith('on')) el.addEventListener(cle.slice(2), valeur as EventListener);
    else if (cle === 'class') el.className = String(valeur);
    else if (cle in el && !cle.startsWith('aria')) (el as unknown as Attributs)[cle] = valeur;
    else el.setAttribute(cle, valeur === true ? '' : String(valeur));
  }
  el.append(...enfants.filter((e): e is Node | string => e !== null && e !== undefined && e !== false));
  return el;
}

export function svg(nom: string, attributs: Record<string, string | number> = {}, ...enfants: Node[]): SVGElement {
  const el = document.createElementNS('http://www.w3.org/2000/svg', nom);
  for (const [cle, valeur] of Object.entries(attributs)) el.setAttribute(cle, String(valeur));
  el.append(...enfants);
  return el;
}

const pourcent = new Intl.NumberFormat('fr-CA', { maximumFractionDigits: 0 });
export const texteChances = (n: number) => `${pourcent.format(n)}\u00a0%`;

/** « Parties de Paul », « Parties d'Erik ». Le h reste avec « de », on ne sait pas s'il est aspiré. */
export const partiesDe = (nom: string) => `Parties ${/^[aeiouy]/i.test(nom) ? "d'" : 'de '}${nom}`;

export const pluriel = (n: number, un: string, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;
