import { AlertOctagon, AlertTriangle } from 'lucide-react';
import { Link } from 'react-router';
import type { FactoryAlert } from '../api/types';
import { isCalm, useHushed } from '../lib/guide';
import { tx } from '../i18n';

/** Bandeau global (toutes pages) des alertes usine critiques ou importantes. */
export function FactoryAlertsBanner({ alerts }: { alerts: FactoryAlert[] | undefined }) {
  const known = useHushed('alerts', alerts?.map((a) => a.key));
  const calm = isCalm();
  const shown = (alerts ?? []).filter((a) => (calm ? a.level === 'critical' : a.level !== 'info') && !known.has(a.key));
  if (shown.length === 0) return null;
  const critical = shown.some((a) => a.level === 'critical');
  const Icon = critical ? AlertOctagon : AlertTriangle;
  return (
    <Link
      to="/factory"
      className={`mb-4 flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${
        critical ? 'border-red-500/50 bg-red-950/50 text-red-100' : 'border-amber-500/50 bg-amber-950/40 text-amber-100'
      }`}
    >
      <Icon className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0">
        <div className="font-semibold">
          {shown.length === 1 ? shown[0]!.title : tx('{0} factory alerts', shown.length)}
        </div>
        <div className="truncate opacity-80">{shown.length === 1 ? shown[0]!.message : shown.map((a) => a.title).join(' · ')}</div>
      </div>
    </Link>
  );
}
