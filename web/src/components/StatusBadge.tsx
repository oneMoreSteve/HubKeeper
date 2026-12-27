import type { ServerStatus } from '../api/types';

const styles: Record<ServerStatus | 'unknown', { label: string; dot: string; text: string }> = {
  online: { label: 'En ligne', dot: 'bg-emerald-400', text: 'text-emerald-300' },
  slow: { label: 'Lent', dot: 'bg-amber-400', text: 'text-amber-300' },
  loading: { label: 'Chargement…', dot: 'bg-sky-400 animate-pulse', text: 'text-sky-300' },
  offline: { label: 'Hors ligne', dot: 'bg-red-500', text: 'text-red-300' },
  unknown: { label: 'Inconnu', dot: 'bg-zinc-500', text: 'text-zinc-400' },
};

export function StatusBadge({ status, size = 'sm' }: { status: ServerStatus | undefined; size?: 'sm' | 'lg' }) {
  const s = styles[status ?? 'unknown'];
  return (
    <span className={`inline-flex items-center gap-2 font-medium ${s.text} ${size === 'lg' ? 'text-lg' : 'text-sm'}`}>
      <span className={`inline-block rounded-full ${s.dot} ${size === 'lg' ? 'size-3' : 'size-2'}`} />
      {s.label}
    </span>
  );
}
