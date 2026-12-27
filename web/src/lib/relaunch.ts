/** Après un démarrage du portail ou du jeu, un écran ouvert revient sur la carte en plein écran. */
export const MAP_FULL_URL = '/factory/carte?plein=1';

export interface Hello {
  /** Change à chaque démarrage du portail. */
  boot: string;
  /** Démarrages du jeu vus par ce portail. */
  starts: number;
}

// Gardé en mémoire de la page : survit à une reconnexion, pas à un rechargement.
let last: Hello | null = null;

/** Vrai si le service a démarré depuis la dernière annonce reçue par cette page. */
export function isRestart(prev: Hello | null, h: Hello): boolean {
  return prev !== null && (prev.boot !== h.boot || prev.starts !== h.starts);
}
export function noteHello(h: Hello): boolean {
  const r = isRestart(last, h);
  last = h;
  return r;
}

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const touched = new Set<Field>();

/** Une saisie compte tant que le champ est affiché, non vide et non enregistré. Dans le Compagnon, cases et curseurs sont des filtres. */
export function isDraft(f: { tagName: string; type: string; value: string }, inCompanion: boolean): boolean {
  const text = f.tagName === 'TEXTAREA' || (f.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'color', 'search', 'file'].includes(f.type));
  if (text) return f.value.trim() !== '';
  return f.type !== 'search' && !inCompanion;
}
export function hasDraft(): boolean {
  for (const f of touched) if (!f.isConnected) touched.delete(f);
  return [...touched].some((f) => isDraft(f, location.pathname.startsWith('/factory')));
}
/** Enregistrement réussi : plus rien à perdre. */
export const clearDraft = () => touched.clear();

if (typeof document !== 'undefined')
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) touched.add(t);
  }, true);
