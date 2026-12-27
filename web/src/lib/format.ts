
import { LANG, LOCALE, tx } from '../i18n';

/** Durée en secondes → « 12 h 05 » ou « 7 min ». */
export function formatDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '0 min';
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, '0')}`;
}

/** « 2026.12.12-20.15.00 » (format du jeu) → Date locale, ou null. */
export function parseSaveDateTime(raw: string): Date | null {
  const m = raw.match(/^(\d{4})\.(\d{2})\.(\d{2})-(\d{2})\.(\d{2})\.(\d{2})$/);
  if (!m) {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const [, y, mo, d, h, mi, s] = m;
  // Le serveur écrit l'heure UTC.
  return new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)));
}

const dateFmt = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeStyle: 'short' });
const timeFmt = new Intl.DateTimeFormat(LOCALE, { timeStyle: 'medium' });

export function formatDate(d: Date | string | null): string {
  if (!d) return '—';
  const date = typeof d === 'string' ? new Date(d) : d;
  return Number.isNaN(date.getTime()) ? '—' : dateFmt.format(date);
}

export function formatTime(d: Date | string | null): string {
  if (!d) return '—';
  const date = typeof d === 'string' ? new Date(d) : d;
  return Number.isNaN(date.getTime()) ? '—' : timeFmt.format(date);
}

/** Chemin de phase du jeu → « Phase 2 ». */
export function formatGamePhase(path: string): string {
  if (!path || path === 'None') return tx('None');
  const m = path.match(/Phase_(\d+)/i);
  return m ? `Phase ${m[1]}` : path.split('.').pop()?.replace(/'$/, '') ?? path;
}

/** Chemin de palier actif → « Palier 6-7 ». */
export function formatSchematic(path: string): string {
  if (!path || path === 'None') return tx('None#2');
  const m = path.match(/Schematic_(\d+)-(\d+)/i);
  if (m) return tx('Milestone {0}-{1}', m[1], m[2]);
  const tail = path.split('/').pop() ?? path;
  return tail.replace(/^Schematic_/, '').replace(/_C'?$/, '').replace(/'$/, '');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} ${LANG === 'fr' ? 'o' : 'B'}`;
  const units = LANG === 'fr' ? ['Ko', 'Mo', 'Go'] : ['KB', 'MB', 'GB'];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`;
}

/** Nom proposé pour une sauvegarde manuelle. */
export function suggestSaveName(sessionName: string | undefined, now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}h${pad(now.getMinutes())}`;
  const base = (sessionName ?? tx('Manual')).replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
  return `${base}_${stamp}`;
}

const DAY = LANG === 'fr' ? 'j' : 'd';
function elapsed(abs: number): string | null {
  const d = Math.floor(abs / 86_400_000);
  const h = Math.floor((abs % 86_400_000) / 3_600_000);
  const m = Math.floor((abs % 3_600_000) / 60_000);
  return d > 0 ? `${d} ${DAY}${h > 0 ? ` ${h} h` : ''}` : h > 0 ? `${h} h${m > 0 ? ` ${m} min` : ''}` : m > 0 ? `${m} min` : null;
}

/** « il y a 3 j 4 h », « dans 6 j », « à l'instant ». */
export function formatRelative(iso: string | null, now = Date.now()): string {
  if (!iso) return '—';
  const diff = new Date(iso).getTime() - now;
  const txt = elapsed(Math.abs(diff));
  if (!txt) return diff <= 0 ? tx('just now') : tx('any moment now');
  return diff < 0 ? tx('{0} ago', txt) : tx('in {0}', txt);
}

/** Durée écoulée seule : « 3 j 4 h ». */
export function formatSince(iso: string | null, now = Date.now()): string {
  return iso ? (elapsed(Math.abs(new Date(iso).getTime() - now)) ?? '< 1 min') : '—';
}
