import { Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { useIsAdmin } from '../hooks/useMe';
import { Card } from './ui';
import { tx } from '../i18n';

/** Garde d'écran : le backend refuse de toute façon (403), ceci évite une page d'erreurs. */
export function AdminOnly({ children }: { children: ReactNode }) {
  if (useIsAdmin()) return <>{children}</>;
  return (
    <Card>
      <div className="flex items-center gap-3 text-sm text-zinc-300">
        <Lock className="size-5 text-zinc-500" />{' '}{tx('This screen is for administrators only.')}</div>
    </Card>
  );
}
