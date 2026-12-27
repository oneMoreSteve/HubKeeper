import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Repères partagés sur la carte (« gisement à exploiter », « construire ici »…), visibles par tous les comptes.
 * Persistés dans STATE_DIR/notes.json. Supprimables par leur auteur ou un admin.
 */

export type NoteKind = 'deposit' | 'build' | 'danger' | 'info';
export const NOTE_KINDS: NoteKind[] = ['deposit', 'build', 'danger', 'info'];

export interface MapNote {
  id: string;
  kind: NoteKind;
  text: string;
  x: number;
  y: number;
  /** Altitude, connue quand la note est posée à la position d'un joueur (utile pour le ping en jeu). */
  z: number | null;
  author: string;
  authorName: string;
  at: number;
}

export const MAX_NOTES = 500;

export class NotesStore {
  private notes: MapNote[] = [];
  private writing: Promise<void> = Promise.resolve();
  private seq = 0;

  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    try {
      const raw = JSON.parse(await readFile(this.file, 'utf8')) as { notes?: MapNote[] };
      this.notes = (raw.notes ?? []).filter((n) => n && typeof n.id === 'string');
    } catch {
      /* premier démarrage */
    }
  }

  list(): MapNote[] {
    return [...this.notes];
  }

  get(id: string): MapNote | undefined {
    return this.notes.find((n) => n.id === id);
  }

  add(n: Omit<MapNote, 'id' | 'at'>, now = Date.now()): MapNote {
    const note: MapNote = { ...n, id: randomUUID(), at: now };
    this.notes.push(note);
    // Au-delà du plafond, les plus anciennes partent.
    if (this.notes.length > MAX_NOTES) this.notes.splice(0, this.notes.length - MAX_NOTES);
    void this.save();
    return note;
  }

  remove(id: string): boolean {
    const before = this.notes.length;
    this.notes = this.notes.filter((n) => n.id !== id);
    if (this.notes.length === before) return false;
    void this.save();
    return true;
  }

  save(): Promise<void> {
    this.writing = this.writing
      .then(async () => {
        await mkdir(path.dirname(this.file), { recursive: true });
        const tmp = `${this.file}.${process.pid}.${++this.seq}.tmp`;
        await writeFile(tmp, JSON.stringify({ notes: this.notes }), 'utf8');
        await rename(tmp, this.file);
      })
      .catch(() => {});
    return this.writing;
  }
}
