import { Pause, Power, RefreshCw } from 'lucide-react';
import { useServerStatus, useShutdown } from '../api/queries';
import { ErrorBanner } from '../components/ErrorBanner';
import { StatusBadge } from '../components/StatusBadge';
import { useToast } from '../components/Toasts';
import { Button, Card, Stat } from '../components/ui';
import { useConfirm } from '../hooks/useConfirm';
import { useMe } from '../hooks/useMe';
import { formatDuration, formatGamePhase, formatRelative, formatSchematic, formatTime } from '../lib/format';
import { describeError, describeStatusError } from '../api/client';
import { TodoSummaryCard } from './factory/TodoView';
import { tx } from '../i18n';

export function DashboardPage() {
  const status = useServerStatus();
  const shutdown = useShutdown();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const me = useMe();
  const isAdmin = me?.role === 'admin';
  const data = status.data;
  const state = data?.state;

  async function onShutdown() {
    const ok = await confirm({
      title: tx('Stop the server?'),
      message: (
        <>{tx('The game process will stop. With')}{' '}<code>restart: unless-stopped</code>{tx(', Docker restarts the container and the session set to auto-load will be loaded again. Connected players will be disconnected.')}</>
      ),
      confirmLabel: tx('Stop'),
      danger: true,
    });
    if (!ok) return;
    try {
      await shutdown.mutateAsync();
      toast.info(tx('Stop requested. The server should restart in a few moments.'));
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{me ? tx('Hello {0}', me.displayName) : tx('Dashboard')}</h1>
          <p className="text-sm text-zinc-500">{tx('Last check: {0} · refreshed every 10 s', formatTime(data?.checkedAt ?? null))}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={() => void status.refetch()} loading={status.isFetching} aria-label={tx('Refresh')}>
            <RefreshCw className="size-4" /> <span className="hidden sm:inline">{tx('Refresh')}</span>
          </Button>
          {isAdmin && (
            <Button variant="danger" onClick={onShutdown} disabled={!data || data.status === 'offline'}>
              <Power className="size-4" />{' '}{tx('Stop')}</Button>
          )}
        </div>
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <StatusBadge status={data?.status} size="lg" />
          {data?.status === 'loading' && (
            <span className="text-sm text-sky-300">
              {data.loadingTarget ? tx('Loading “{0}”…', data.loadingTarget) : tx('The server is restarting or switching sessions…')}
            </span>
          )}
          {state?.isGamePaused && (
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-1 text-xs font-medium text-amber-300">
              <Pause className="size-3" />{' '}{tx('Game paused')}</span>
          )}
          {(data?.idlePause?.enabled || data?.idlePause?.managedPause) && (
            <span className="text-xs text-zinc-500" title={tx('Delayed auto pause, configurable in Settings')}>
              {data.idlePause.managedPause
                ? data.idlePause.pauseReason === 'inactivity'
                  ? tx('Game paused {0}: factory stopped with no player', formatRelative(data.idlePause.managedPauseAt))
                  : tx('Auto pause enabled {0} (no player for {1} d)', formatRelative(data.idlePause.managedPauseAt), data.idlePause.effectiveDays)
                : data.idlePause.pauseAt
                  ? tx('Auto pause {0} without players', formatRelative(data.idlePause.pauseAt))
                  : null}
            </span>
          )}
        </div>
        {status.error && <div className="mt-3"><ErrorBanner error={status.error} /></div>}
        {data?.error && data.status !== 'loading' && (
          <p className="mt-3 text-sm text-zinc-400">{describeStatusError(data.error)}</p>
        )}
      </Card>

      <TodoSummaryCard />

      {state && (
        <>
          <Card title="Session">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Stat label={tx('Active session')} value={state.isGameRunning ? state.activeSessionName || '—' : tx('No game loaded')} />
              <Stat label={tx('Players')} value={`${state.numConnectedPlayers} / ${state.playerLimit}`} hint={tx('The API does not provide names')} />
              <Stat label={tx('Play time')} value={formatDuration(state.totalGameDuration)} hint={tx('since the session was created')} />
            </div>
          </Card>
          <Card title={tx('Progress')}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Stat label={tx('Tech tier')} value={state.techTier} />
              <Stat label={tx('Project phase')} value={formatGamePhase(state.gamePhase)} />
              <Stat label={tx('Active milestone')} value={formatSchematic(state.activeSchematic)} />
            </div>
          </Card>
          <Card title={tx('Server')}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Stat
                label="Tick rate"
                value={`${state.averageTickRate.toFixed(1)} /s`}
                hint={data?.health?.health === 'slow' ? tx('Slow server (< 10 ticks/s)') : tx('Nominal: 30 ticks/s')}
              />
              <Stat label={tx('Health')} value={data?.health?.health === 'healthy' ? tx('Healthy') : data?.health?.health ?? '—'} />
              <Stat label={tx('Auto-load')} value={state.autoLoadSessionName || '—'} hint={tx('session loaded at startup')} />
            </div>
          </Card>
        </>
      )}
      {dialog}
    </div>
  );
}
