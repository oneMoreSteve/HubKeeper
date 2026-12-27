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

const STATUS_LABEL: Record<string, string> = {
  running: 'En cours',
  restarting: 'Redémarrage',
  exited: 'Arrêté',
  created: 'Créé',
  paused: 'En pause',
  dead: 'Mort',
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
      title: 'Redémarrer le conteneur ?',
      message: (
        <>
          Le conteneur <strong>{name}</strong> sera arrêté (10 s de grâce) puis relancé. Les joueurs connectés seront déconnectés et le
          serveur rechargera la session configurée. Comptez une à deux minutes, davantage si l'image vérifie une mise à jour au démarrage.
        </>
      ),
      confirmLabel: 'Redémarrer',
      danger: true,
    });
    if (!ok) return;
    try {
      await restart.mutateAsync();
      toast.info('Redémarrage demandé. Le tableau de bord passera en « Chargement » puis « En ligne ».');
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
          <p className="text-sm text-zinc-500">Conteneur du serveur de jeu, via la garde Docker (état, journaux et redémarrage uniquement).</p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => void state.refetch()} loading={state.isFetching} aria-label="Rafraîchir">
            <RefreshCw className="size-4" />
          </Button>
          <Button variant="danger" onClick={onRestart} disabled={!enabled || !!state.error} loading={restart.isPending}>
            <RotateCcw className="size-4" /> Redémarrer
          </Button>
        </div>
      </div>

      {state.isLoading && <Spinner />}
      {state.error && <ErrorBanner error={state.error} title="Accès Docker indisponible" />}
      {state.data && !state.data.enabled && (
        <EmptyState>
          Accès Docker non configuré. Renseignez <code className="rounded bg-zinc-800 px-1">DOCKER_PROXY_URL</code> et lancez le service
          docker-proxy de docker-compose.yml.
        </EmptyState>
      )}

      {c && (
        <Card title={<span className="inline-flex items-center gap-2"><Container className="size-4" /> {c.name}</span>}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat
              label="État"
              value={<span className={c.running ? 'text-emerald-300' : 'text-red-300'}>{STATUS_LABEL[c.status] ?? c.status}</span>}
              hint={c.health ? `santé : ${c.health}` : undefined}
            />
            <Stat label="Démarré" value={uptime ? `il y a ${uptime}` : '—'} hint={formatDate(c.startedAt)} />
            <Stat label="Redémarrages" value={c.restartCount} hint="par la politique Docker" />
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
                placeholder="Filtrer…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
              <Button variant="ghost" className="min-h-8 px-2 py-1 text-xs" onClick={() => logs.setPaused(!logs.paused)} title={logs.paused ? 'Reprendre' : 'Pause'}>
                {logs.paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
              </Button>
              <Button variant="ghost" className={`min-h-8 px-2 py-1 text-xs ${autoScroll ? 'text-accent' : ''}`} onClick={() => setAutoScroll(!autoScroll)} title="Défilement automatique">
                <ArrowDownToLine className="size-3.5" />
              </Button>
              <Button variant="ghost" className="min-h-8 px-2 py-1 text-xs" onClick={logs.clear} title="Effacer l'affichage">
                <Eraser className="size-3.5" />
              </Button>
              {(logs.connection === 'error' || logs.connection === 'ended') && (
                <Button variant="secondary" className="min-h-8 px-2 py-1 text-xs" onClick={logs.reconnect}>
                  Reconnecter
                </Button>
              )}
            </div>
          }
        >
          {logs.error && <div className="mb-2"><ErrorBanner error={new Error(logs.error)} /></div>}
          <div ref={box} className="h-[55vh] overflow-auto rounded-lg bg-zinc-950 p-3 font-mono text-[0.6875rem] leading-relaxed sm:text-xs">
            {visible.length === 0 && <span className="text-zinc-600">{logs.connection === 'connecting' ? 'Connexion…' : 'Aucune ligne.'}</span>}
            {visible.map((l, i) => (
              <div key={i} className={`whitespace-pre-wrap break-all ${l.stream === 'stderr' ? 'text-amber-200' : 'text-zinc-300'}`}>
                {l.text}
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-zinc-600">
            {logs.lines.length} ligne{logs.lines.length > 1 ? 's' : ''} en mémoire (max 2000) · lignes stderr en ambre
          </p>
        </Card>
      )}
      {dialog}
    </div>
  );
}
