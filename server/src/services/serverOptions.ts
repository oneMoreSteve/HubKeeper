/**
 * Métadonnées d'affichage des options serveur connues. `GetServerOptions` renvoie une
 * map « clé → valeur chaîne » sans schéma : on habille les clés connues, le reste est brut.
 */
export type OptionType = 'boolean' | 'number' | 'select' | 'text';

export interface OptionMeta {
  key: string;
  label: string;
  description: string;
  type: OptionType;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  choices?: { value: string; label: string }[];
  /** Vrai si la valeur n'est appliquée qu'au redémarrage de la session / du serveur. */
  needsRestart?: boolean;
}

export const KNOWN_OPTIONS: OptionMeta[] = [
  {
    key: 'FG.DSAutoPause',
    label: 'Pause automatique',
    description: 'Met la partie en pause quand aucun joueur n’est connecté.',
    type: 'boolean',
  },
  {
    key: 'FG.DSAutoSaveOnDisconnect',
    label: 'Sauvegarde à la déconnexion',
    description: 'Sauvegarde automatiquement quand un joueur se déconnecte.',
    type: 'boolean',
  },
  {
    key: 'FG.AutosaveInterval',
    label: 'Intervalle d’autosave',
    description: 'Temps entre deux sauvegardes automatiques.',
    type: 'number',
    unit: 's',
    min: 60,
    max: 86_400,
    step: 30,
  },
  {
    key: 'FG.ServerRestartTimeSlot',
    label: 'Redémarrage automatique',
    description: 'Valeur en minutes telle que stockée par le serveur (1440 = 24 h, valeur par défaut). Le jeu l’affiche en heures.',
    type: 'number',
    unit: 'min',
    min: 0,
    max: 10_080,
    step: 30,
  },
  {
    key: 'FG.SendGameplayData',
    label: 'Envoi de données de jeu',
    description: 'Envoie des statistiques de jeu anonymes à Coffee Stain Studios.',
    type: 'boolean',
  },
  {
    key: 'FG.NetworkQuality',
    label: 'Qualité réseau',
    description: 'Plus élevée = chargements client plus rapides, au prix de la charge serveur.',
    type: 'select',
    choices: [
      { value: '0', label: 'Faible' },
      { value: '1', label: 'Moyenne' },
      { value: '2', label: 'Élevée' },
      { value: '3', label: 'Ultra' },
    ],
    needsRestart: true,
  },
  {
    key: 'FG.EnableSeasonalEvents',
    label: 'Événements saisonniers',
    description: 'Active FICSMAS et les autres événements saisonniers.',
    type: 'boolean',
  },
  {
    key: 'FG.AgreeToCrashUpload',
    label: 'Envoi des rapports de plantage',
    description: 'Transmet les rapports de plantage à Coffee Stain Studios.',
    type: 'boolean',
  },
  {
    key: 'FG.WeatherPreset',
    label: 'Préréglage météo',
    description: 'Identifiant numérique du préréglage météo (0 = par défaut). Valeurs documentées nulle part : à modifier avec prudence.',
    type: 'text',
  },
];

const KNOWN_BY_KEY = new Map(KNOWN_OPTIONS.map((o) => [o.key, o]));

export interface OptionView extends OptionMeta {
  value: string;
  /** Valeur en attente d'application (redémarrage), sinon null. */
  pendingValue: string | null;
  known: boolean;
}

/** Fusionne valeurs courantes, valeurs en attente et métadonnées en une liste ordonnée. */
export function buildOptionViews(current: Record<string, string>, pending: Record<string, string>): OptionView[] {
  const keys = new Set<string>([...KNOWN_OPTIONS.map((o) => o.key), ...Object.keys(current), ...Object.keys(pending)]);
  const views: OptionView[] = [];
  for (const key of keys) {
    const value = current[key];
    const pendingValue = pending[key];
    if (value === undefined && pendingValue === undefined) continue; // option connue mais absente sur ce serveur
    const meta = KNOWN_BY_KEY.get(key);
    views.push({
      ...(meta ?? { key, label: key, description: '', type: 'text' as const }),
      value: value ?? '',
      pendingValue: pendingValue !== undefined && pendingValue !== value ? pendingValue : null,
      known: meta !== undefined,
    });
  }
  const order = (k: string) => {
    const i = KNOWN_OPTIONS.findIndex((o) => o.key === k);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  return views.sort((a, b) => order(a.key) - order(b.key) || a.key.localeCompare(b.key));
}

/** Valide et normalise les valeurs envoyées par l'UI au format attendu par le serveur. */
export function normalizeOptionValue(key: string, raw: string | number | boolean): string {
  const meta = KNOWN_BY_KEY.get(key);
  if (!meta) return String(raw);
  switch (meta.type) {
    case 'boolean': {
      const v = typeof raw === 'boolean' ? raw : ['true', '1', 'on', 'yes'].includes(String(raw).toLowerCase());
      return v ? 'True' : 'False';
    }
    case 'number': {
      const n = typeof raw === 'number' ? raw : Number(String(raw).replace(',', '.'));
      if (!Number.isFinite(n)) throw new Error(`Valeur numérique invalide pour ${meta.label}`);
      if (meta.min !== undefined && n < meta.min) throw new Error(`${meta.label} : minimum ${meta.min}`);
      if (meta.max !== undefined && n > meta.max) throw new Error(`${meta.label} : maximum ${meta.max}`);
      return Number.isInteger(n) ? `${n}.0` : String(n);
    }
    case 'select': {
      const v = String(raw);
      if (!meta.choices?.some((c) => c.value === v)) throw new Error(`Valeur inconnue pour ${meta.label}`);
      return v;
    }
    default:
      return String(raw);
  }
}
