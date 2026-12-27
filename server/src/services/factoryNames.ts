import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FactoryName } from '../frm/factories.js';

/**
 * Noms des usines donnés par l'admin, mémorisés avec une position (STATE_DIR/factory-names.json) :
 * une usine reprend le nom du repère le plus proche, même si ses bâtiments changent.
 */
export class FactoryNamesStore {
  private names: FactoryName[] = [];
  private writing: Promise<void> = Promise.resolve();
  private seq = 0;

  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    try {
      const raw = JSON.parse(await readFile(this.file, 'utf8')) as { names?: FactoryName[] };
      this.names = (raw.names ?? []).filter((n) => n && typeof n.name === 'string' && Number.isFinite(n.x) && Number.isFinite(n.y));
    } catch {
      /* premier démarrage */
    }
  }

  list(): FactoryName[] {
    return [...this.names];
  }

  /** Nomme l'usine située en (x, y) ; un nom vide retire le nom donné (retour au nom automatique). */
  set(x: number, y: number, name: string): void {
    // Un nom déjà donné tout près (moins de 250 m) est remplacé.
    this.names = this.names.filter((n) => Math.hypot(n.x - x, n.y - y) >= 25_000);
    if (name) this.names.push({ x: Math.round(x), y: Math.round(y), name });
    void this.save();
  }

  save(): Promise<void> {
    this.writing = this.writing
      .then(async () => {
        await mkdir(path.dirname(this.file), { recursive: true });
        const tmp = `${this.file}.${process.pid}.${++this.seq}.tmp`;
        await writeFile(tmp, JSON.stringify({ names: this.names }), 'utf8');
        await rename(tmp, this.file);
      })
      .catch(() => {});
    return this.writing;
  }
}
