import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface PortalSettings {
  /** Durée de « Rester connecté » en jours ; 0 = option désactivée. */
  rememberDays: number;
}

export const DEFAULT_PORTAL_SETTINGS: PortalSettings = { rememberDays: 30 };

/** Réglages du portail modifiables par l'administrateur (persistés dans STATE_DIR). */
export class PortalSettingsStore {
  private value: PortalSettings = { ...DEFAULT_PORTAL_SETTINGS };

  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    try {
      const raw = JSON.parse(await readFile(this.file, 'utf8')) as Partial<PortalSettings>;
      if (typeof raw.rememberDays === 'number' && raw.rememberDays >= 0 && raw.rememberDays <= 365) this.value.rememberDays = Math.round(raw.rememberDays);
    } catch {
      /* valeurs par défaut */
    }
  }

  get(): PortalSettings {
    return { ...this.value };
  }

  async set(patch: Partial<PortalSettings>): Promise<PortalSettings> {
    this.value = { ...this.value, ...patch };
    await mkdir(path.dirname(this.file), { recursive: true });
    await writeFile(`${this.file}.tmp`, JSON.stringify(this.value, null, 2));
    await rename(`${this.file}.tmp`, this.file);
    return this.get();
  }
}
