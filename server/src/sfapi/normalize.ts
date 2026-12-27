/**
 * La doc officielle écrit les clés en PascalCase (`ServerGameState`), le serveur
 * répond en lowerCamelCase (`serverGameState`). On normalise tout en lowerCamelCase,
 * sauf le contenu des maps « nom d'option → valeur » dont les clés sont des données.
 */
const PRESERVED_MAPS = new Set([
  'serverOptions',
  'pendingServerOptions',
  'updatedServerOptions',
  'advancedGameSettings',
  'appliedAdvancedGameSettings',
  'customOptionsOnlyForModding',
]);

export function lowerFirst(key: string): string {
  return key.length === 0 ? key : key.charAt(0).toLowerCase() + key.slice(1);
}

export function normalizeKeys<T = unknown>(value: unknown): T {
  if (Array.isArray(value)) {
    return value.map((v) => normalizeKeys(v)) as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const nk = lowerFirst(k);
      out[nk] = PRESERVED_MAPS.has(nk) ? v : normalizeKeys(v);
    }
    return out as T;
  }
  return value as T;
}
