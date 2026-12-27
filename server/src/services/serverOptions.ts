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
    label: 'Auto pause',
    description: 'Pauses the game when no player is connected.',
    type: 'boolean',
  },
  {
    key: 'FG.DSAutoSaveOnDisconnect',
    label: 'Save on disconnect',
    description: 'Saves automatically when a player disconnects.',
    type: 'boolean',
  },
  {
    key: 'FG.AutosaveInterval',
    label: 'Autosave interval',
    description: 'Time between two automatic saves.',
    type: 'number',
    unit: 's',
    min: 60,
    max: 86_400,
    step: 30,
  },
  {
    key: 'FG.ServerRestartTimeSlot',
    label: 'Automatic restart',
    description: 'Value in minutes as stored by the server (1440 = 24 h, default). The game shows it in hours.',
    type: 'number',
    unit: 'min',
    min: 0,
    max: 10_080,
    step: 30,
  },
  {
    key: 'FG.SendGameplayData',
    label: 'Gameplay data',
    description: 'Sends anonymous gameplay statistics to Coffee Stain Studios.',
    type: 'boolean',
  },
  {
    key: 'FG.NetworkQuality',
    label: 'Network quality',
    description: 'Higher = faster client loading, at the cost of server load.',
    type: 'select',
    choices: [
      { value: '0', label: 'Low' },
      { value: '1', label: 'Medium' },
      { value: '2', label: 'High' },
      { value: '3', label: 'Ultra' },
    ],
    needsRestart: true,
  },
  {
    key: 'FG.EnableSeasonalEvents',
    label: 'Seasonal events',
    description: 'Enables FICSMAS and other seasonal events.',
    type: 'boolean',
  },
  {
    key: 'FG.AgreeToCrashUpload',
    label: 'Crash reports',
    description: 'Sends crash reports to Coffee Stain Studios.',
    type: 'boolean',
  },
  {
    key: 'FG.WeatherPreset',
    label: 'Weather preset',
    description: 'Numeric ID of the weather preset (0 = default). The values are not documented anywhere: change with care.',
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
      if (!Number.isFinite(n)) throw new Error(`Invalid numeric value for ${meta.label}`);
      if (meta.min !== undefined && n < meta.min) throw new Error(`${meta.label}: minimum ${meta.min}`);
      if (meta.max !== undefined && n > meta.max) throw new Error(`${meta.label}: maximum ${meta.max}`);
      return Number.isInteger(n) ? `${n}.0` : String(n);
    }
    case 'select': {
      const v = String(raw);
      if (!meta.choices?.some((c) => c.value === v)) throw new Error(`Unknown value for ${meta.label}`);
      return v;
    }
    default:
      return String(raw);
  }
}
