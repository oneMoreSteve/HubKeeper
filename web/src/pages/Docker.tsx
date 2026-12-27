import { ArrowDownToLine, Container, Eraser, Pause, Play, RefreshCw, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { describeError } from '../api/client';
import { useDockerRestart, useDockerState } from '../api/queries';
import { ErrorBanner } from '../components/ErrorBanner';
import { useToast } from '../components/Toasts';
import { Button, Card, EmptyState, Spinner, Stat } from '../components/ui';
import { useConfirm } from '../hooks/useConfirm';
import { useDockerLogs } from '../hooks/useDockerLogs';
import { formatDate, formatDuration } from '../lib/format';
import { pl, tx } from '../i18n';

const STATUS_LABEL: Record<string, string> = {
  running: tx('Running'),
  restarting: tx('Restarting'),
  exited: tx('Stopped#2'),
  created: tx('Created'),
  paused: tx('Paused'),
  dead: tx('Dead'),
};

export function DockerPage() {
  const state = useDockerState();
  const restart = useDockerRestart();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const enabled = state.data?.enabled ?? false;
  const logs = useDockerLogs(enabled);
  const [autoScroll, setAutoScroll] = useState(true);
  const [filter, setFilter] = useState('');
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (autoScroll && !logs.paused) box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [logs.lines, autoScroll, logs.paused]);

  async function onRestart() {
    const name = state.data?.container ?? 'satisfactory-server';
    const ok = await confirm({
      title: tx('Restart the container?'),
      message: (
        <>{tx('The container')}{' '}<strong>{name}</strong>{' '}{tx('will be stopped (10 s grace period) then restarted. Connected players will be disconnected and the server will reload the configured session. Allow one to two minutes, longer if the image checks for updates at startup.')}</>
      ),
      confirmLabel: tx('Restart'),
      danger: true,
    });
    if (!ok) return;
    try {
      await restart.mutateAsync();
      toast.info(tx('Restart requested. The dashboard will show “Loading” then “Online”.'));
      logs.reconnect();
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  const c = state.data?.state;
  const uptime = c?.running && c.startedAt ? formatDuration((Date.now() - new Date(c.startedAt).getTime()) / 1000) : null;
  const visible = filter ? logs.lines.filter((l) => l.text.toLowerCase().includes(filter.toLowerCase())) : logs.lines;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Docker</h1>
          <p className="text-sm text-zinc-500">{tx('Game server container, through the Docker guard (status, logs and restart only).')}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => void state.refetch()} loading={state.isFetching} aria-label={tx('Refresh')}>
            <RefreshCw className="size-4" />
          </Button>
          <Button variant="danger" onClick={onRestart} disabled={!enabled || !!state.error} loading={restart.isPending}>
            <RotateCcw className="size-4" />{' '}{tx('Restart')}</Button>
        </div>
      </div>

      {state.isLoading && <Spinner />}
      {state.error && <ErrorBanner error={state.error} title={tx('Docker access unavailable')} />}
      {state.data && !state.data.enabled && (
        <EmptyState>{tx('Docker access not configured. Set')}{' '}<code className="rounded bg-zinc-800 px-1">DOCKER_PROXY_URL</code>{' '}{tx('and start the docker-proxy service from docker-compose.yml.')}</EmptyState>
      )}

      {c && (
        <Card title={<span className="inline-flex items-center gap-2"><Container className="size-4" /> {c.name}</span>}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat
              label={tx('Status')}
              value={<span className={c.running ? 'text-emerald-300' : 'text-red-300'}>{STATUS_LABEL[c.status] ?? c.status}</span>}
              hint={c.health ? tx('health: {0}', c.health) : undefined}
            />
            <Stat label={tx('Started')} value={uptime ? tx('{0} ago', uptime) : '—'} hint={formatDate(c.startedAt)} />
            <Stat label={tx('Restarts')} value={c.restartCount} hint={tx('by the Docker policy')} />
            <Stat label="Image" value={<span className="break-all text-sm font-normal">{c.image}</span>} />
          </div>
        </Card>
      )}

      {enabled && (
        <Card
          title={
            <span className="inline-flex items-center gap-2">
              Logs
              <span
                className={`inline-block size-2 rounded-full ${
                  logs.connection === 'live' ? 'bg-emerald-400' : logs.connection === 'paused' ? 'bg-amber-400' : logs.connection === 'connecting' ? 'animate-pulse bg-sky-400' : 'bg-red-500'
                }`}
                title={logs.connection}
              />
            </span>
          }
          actions={
            <div className="flex items-center gap-1">
              <input
                className="w-32 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-accent focus:outline-none sm:w-44"
                placeholder={tx('Filter…')}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
              <Button variant="ghost" className="min-h-8 px-2 py-1 text-xs" onClick={() => logs.setPaused(!logs.paused)} title={logs.paused ? tx('Resume') : 'Pause'}>
                {logs.paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
              </Button>
              <Button variant="ghost" className={`min-h-8 px-2 py-1 text-xs ${autoScroll ? 'text-accent' : ''}`} onClick={() => setAutoScroll(!autoScroll)} title={tx('Auto-scroll')}>
                <ArrowDownToLine className="size-3.5" />
              </Button>
              <Button variant="ghost" className="min-h-8 px-2 py-1 text-xs" onClick={logs.clear} title={tx('Clear the display')}>
                <Eraser className="size-3.5" />
              </Button>
              {(logs.connection === 'error' || logs.connection === 'ended') && (
                <Button variant="secondary" className="min-h-8 px-2 py-1 text-xs" onClick={logs.reconnect}>{tx('Reconnect')}</Button>
              )}
            </div>
          }
        >
          {logs.error && <div className="mb-2"><ErrorBanner error={new Error(logs.error)} /></div>}
          <div ref={box} className="h-[55vh] overflow-auto rounded-lg bg-zinc-950 p-3 font-mono text-[0.6875rem] leading-relaxed sm:text-xs">
            {visible.length === 0 && <span className="text-zinc-600">{logs.connection === 'connecting' ? tx('Connecting…') : tx('No lines.')}</span>}
            {visible.map((l, i) => (
              <div key={i} className={`whitespace-pre-wrap break-all ${l.stream === 'stderr' ? 'text-amber-200' : 'text-zinc-300'}`}>
                {l.text}
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-zinc-600">{tx('{0} line{1} in memory (max 2000) · stderr lines in amber', logs.lines.length, pl(logs.lines.length))}</p>
        </Card>
      )}
      {dialog}
    </div>
  );
}
