import { Puzzle, RefreshCw } from 'lucide-react';
import { useMods } from '../api/queries';
import { ErrorBanner } from '../components/ErrorBanner';
import { Button, Card, EmptyState, Spinner } from '../components/ui';
import { pl, tx } from '../i18n';

export function ModsPage() {
  const mods = useMods();
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Mods</h1>
          <p className="text-sm text-zinc-500">{tx('Read-only, from the server’s .uplugin files.')}</p>
        </div>
        <Button variant="ghost" onClick={() => void mods.refetch()} loading={mods.isFetching}>
          <RefreshCw className="size-4" /> <span className="hidden sm:inline">{tx('Refresh')}</span>
        </Button>
      </div>

      {mods.isLoading && <Spinner />}
      {mods.error && <ErrorBanner error={mods.error} />}
      {mods.data && !mods.data.available && (
        <EmptyState>{tx('{0}. Check the mount', mods.data.reason)}{' '}<code className="rounded bg-zinc-800 px-1">{mods.data.dir}</code>{' '}{tx('in docker-compose.yml.')}</EmptyState>
      )}
      {mods.data?.available && mods.data.mods.length === 0 && <EmptyState>{tx('No mod installed (vanilla server).')}</EmptyState>}
      {mods.data?.available && mods.data.mods.length > 0 && (
        <Card title={tx('{0} mod{1} installed', mods.data.mods.length, pl(mods.data.mods.length), pl(mods.data.mods.length))}>
          <ul className="divide-y divide-zinc-800">
            {mods.data.mods.map((m) => (
              <li key={m.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-medium">
                    <Puzzle className="size-4 text-accent" /> {m.name}
                    {m.requiredOnRemote === true && <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-xs font-normal text-sky-300">{tx('required for players')}</span>}
                    {m.requiredOnRemote === false && <span className="rounded bg-zinc-700/60 px-1.5 py-0.5 text-xs font-normal text-zinc-300">{tx('server only')}</span>}
                  </div>
                  {m.description && <p className="text-sm text-zinc-400">{m.description}</p>}
                  <p className="font-mono text-xs text-zinc-600">{m.id}{m.author ? ` · ${m.author}` : ''}</p>
                </div>
                <span className="shrink-0 rounded bg-zinc-800 px-2 py-0.5 font-mono text-sm">{m.version}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
