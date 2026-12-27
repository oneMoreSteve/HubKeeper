import { Pause, Power, RefreshCw } from 'lucide-react';
import { useServerStatus, useShutdown } from '../api/queries';
import { ErrorBanner } from '../components/ErrorBanner';
import { StatusBadge } from '../components/StatusBadge';
import { useToast } from '../components/Toasts';
import { Button, Card, Stat } from '../components/ui';
import { useConfirm } from '../hooks/useConfirm';
import { useMe } from '../hooks/useMe';
import { formatDuration, formatGamePhase, formatRelative, formatSchematic, formatTime } from '../lib/format';
import { describeError } from '../api/client';
import { TodoSummaryCard } from './factory/TodoView';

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
      title: 'Arrêter le serveur ?',
      message: (
        <>
          Le processus du jeu va s'arrêter. Avec <code>restart: unless-stopped</code>, Docker relance le conteneur et la session
          configurée en chargement automatique sera rechargée. Les joueurs connectés seront déconnectés.
        </>
      ),
      confirmLabel: 'Arrêter',
      danger: true,
    });
    if (!ok) return;
    try {
      await shutdown.mutateAsync();
      toast.info('Arrêt demandé. Le serveur devrait redémarrer dans quelques instants.');
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{me ? `Bonjour ${me.displayName}` : 'Tableau de bord'}</h1>
          <p className="text-sm text-zinc-500">
            Dernier contrôle : {formatTime(data?.checkedAt ?? null)} · rafraîchi toutes les 10 s
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={() => void status.refetch()} loading={status.isFetching} aria-label="Rafraîchir">
            <RefreshCw className="size-4" /> <span className="hidden sm:inline">Rafraîchir</span>
          </Button>
          {isAdmin && (
            <Button variant="danger" onClick={onShutdown} disabled={!data || data.status === 'offline'}>
              <Power className="size-4" /> Arrêter
            </Button>
          )}
        </div>
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <StatusBadge status={data?.status} size="lg" />
          {data?.status === 'loading' && (
            <span className="text-sm text-sky-300">
              {data.loadingTarget ? `Chargement de « ${data.loadingTarget} »…` : 'Le serveur redémarre ou change de session…'}
            </span>
          )}
          {state?.isGamePaused && (
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-1 text-xs font-medium text-amber-300">
              <Pause className="size-3" /> Partie en pause
            </span>
          )}
          {(data?.idlePause?.enabled || data?.idlePause?.managedPause) && (
            <span className="text-xs text-zinc-500" title="Pause automatique différée, réglable dans Réglages">
              {data.idlePause.managedPause
                ? data.idlePause.pauseReason === 'inactivity'
                  ? `Partie mise en pause ${formatRelative(data.idlePause.managedPauseAt)} : usine à l’arrêt sans joueur`
                  : `Pause auto activée ${formatRelative(data.idlePause.managedPauseAt)} (aucun joueur depuis ${data.idlePause.effectiveDays} j)`
                : data.idlePause.pauseAt
                  ? `Pause auto ${formatRelative(data.idlePause.pauseAt)} sans joueur`
                  : null}
            </span>
          )}
        </div>
        {status.error && <div className="mt-3"><ErrorBanner error={status.error} /></div>}
        {data?.error && data.status !== 'loading' && (
          <p className="mt-3 text-sm text-zinc-400">{data.error.message}</p>
        )}
      </Card>

      <TodoSummaryCard />

      {state && (
        <>
          <Card title="Session">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Stat label="Session active" value={state.isGameRunning ? state.activeSessionName || '—' : 'Aucune partie chargée'} />
              <Stat label="Joueurs" value={`${state.numConnectedPlayers} / ${state.playerLimit}`} hint="L'API ne donne pas les noms" />
              <Stat label="Temps de jeu" value={formatDuration(state.totalGameDuration)} hint="depuis la création de la session" />
            </div>
          </Card>
          <Card title="Progression">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Stat label="Tier technologique" value={state.techTier} />
              <Stat label="Phase du projet" value={formatGamePhase(state.gamePhase)} />
              <Stat label="Palier actif" value={formatSchematic(state.activeSchematic)} />
            </div>
          </Card>
          <Card title="Serveur">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Stat
                label="Tick rate"
                value={`${state.averageTickRate.toFixed(1)} /s`}
                hint={data?.health?.health === 'slow' ? 'Serveur lent (< 10 ticks/s)' : 'Nominal : 30 ticks/s'}
              />
              <Stat label="Santé" value={data?.health?.health === 'healthy' ? 'Saine' : data?.health?.health ?? '—'} />
              <Stat label="Chargement auto" value={state.autoLoadSessionName || '—'} hint="session chargée au démarrage" />
            </div>
          </Card>
        </>
      )}
      {dialog}
    </div>
  );
}
