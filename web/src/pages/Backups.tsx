import { Archive, Download, FileArchive, Folder, RefreshCw } from 'lucide-react';
import { useBackups } from '../api/queries';
import { ErrorBanner } from '../components/ErrorBanner';
import { Button, Card, EmptyState, Spinner } from '../components/ui';
import { useIsAdmin } from '../hooks/useMe';
import { formatBytes, formatDate } from '../lib/format';
import { pl, tx } from '../i18n';

export function BackupsPage() {
  const backups = useBackups();
  const isAdmin = useIsAdmin();
  const total = backups.data?.backups.reduce((n, b) => n + b.size, 0) ?? 0;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Backups</h1>
          <p className="text-sm text-zinc-500">{tx('Automatic backups made by the server image at each start. Read-only.')}</p>
        </div>
        <Button variant="ghost" onClick={() => void backups.refetch()} loading={backups.isFetching}>
          <RefreshCw className="size-4" /> <span className="hidden sm:inline">{tx('Refresh')}</span>
        </Button>
      </div>

      {backups.isLoading && <Spinner />}
      {backups.error && <ErrorBanner error={backups.error} />}
      {backups.data && !backups.data.available && (
        <EmptyState>{tx('{0}. Check the mount', backups.data.reason)}{' '}<code className="rounded bg-zinc-800 px-1">{backups.data.dir}</code>{' '}{tx('in docker-compose.yml.')}</EmptyState>
      )}
      {backups.data?.available && backups.data.backups.length === 0 && (
        <EmptyState>{tx('No backup. The image creates one at each server start if BACKUPLIMIT > 0.')}</EmptyState>
      )}
      {backups.data?.available && backups.data.backups.length > 0 && (
        <Card title={`${backups.data.backups.length} backup${backups.data.backups.length > 1 ? 's' : ''}`} actions={<span className="text-xs text-zinc-500">{tx('{0} in total', formatBytes(total))}</span>}>
          <ul className="divide-y divide-zinc-800">
            {backups.data.backups.map((b) => (
              <li key={b.name} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  {b.kind === 'dir' ? <Folder className="mt-0.5 size-5 shrink-0 text-accent" /> : <FileArchive className="mt-0.5 size-5 shrink-0 text-accent" />}
                  <div className="min-w-0">
                    <div className="truncate font-medium">{b.name}</div>
                    <div className="text-xs text-zinc-500">
                      {formatDate(b.mtime)} · {formatBytes(b.size)}
                      {b.kind === 'dir' && tx(' · {0} file{1}', b.files, pl(b.files))}
                    </div>
                  </div>
                </div>
                {isAdmin && (
                <a
                  href={`/api/backups/${encodeURIComponent(b.name)}/download`}
                  download={b.kind === 'dir' ? `${b.name}.tar.gz` : b.name}
                  className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg bg-zinc-800 px-3 py-2 text-sm font-medium text-zinc-100 hover:bg-zinc-700"
                  title={b.kind === 'dir' ? tx('.tar.gz archive generated on the fly') : undefined}
                >
                  {b.kind === 'dir' ? <Archive className="size-4" /> : <Download className="size-4" />}
                  {b.kind === 'dir' ? tx('Download (.tar.gz)') : tx('Download')}
                </a>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
