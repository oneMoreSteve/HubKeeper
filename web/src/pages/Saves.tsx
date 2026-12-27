import { Download, ExternalLink, FolderUp, Map as MapIcon, PlayCircle, Save, Star } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { describeError } from '../api/client';
import { useLoadGame, useSaveGame, useServerStatus, useSessions, useUploadSave } from '../api/queries';
import type { SaveHeader } from '../api/types';
import { ErrorBanner } from '../components/ErrorBanner';
import { useToast } from '../components/Toasts';
import { Button, Card, EmptyState, Field, Spinner, inputClass } from '../components/ui';
import { useConfirm } from '../hooks/useConfirm';
import { useIsAdmin } from '../hooks/useMe';
import { formatBytes, formatDate, formatDuration, parseSaveDateTime, suggestSaveName } from '../lib/format';
import { pl, tx } from '../i18n';

export function SavesPage() {
  const sessions = useSessions();
  const status = useServerStatus();
  const saveGame = useSaveGame();
  const loadGame = useLoadGame();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();

  const isAdmin = useIsAdmin();
  const activeSession = status.data?.state?.activeSessionName;
  const [saveName, setSaveName] = useState('');
  const loading = status.data?.status === 'loading';

  async function onSaveNow(e: FormEvent) {
    e.preventDefault();
    const name = saveName.trim() || suggestSaveName(activeSession);
    try {
      await saveGame.mutateAsync(name);
      toast.success(tx('Save “{0}” created', name));
      setSaveName('');
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  async function onLoad(save: SaveHeader) {
    const ok = await confirm({
      title: tx('Load this save?'),
      message: (
        <>{tx('The server will load')}{' '}<strong>{save.saveName}</strong>{' '}{tx('(session “{0}”). The current game is interrupted, connected players are disconnected and the API will be unavailable while loading.', save.sessionName)}{activeSession && activeSession !== save.sessionName && (
            <p className="mt-2 text-amber-300">{tx('Warning: the active session is “{0}”, you are switching sessions.', activeSession)}</p>
          )}
        </>
      ),
      confirmLabel: tx('Load'),
      danger: true,
    });
    if (!ok) return;
    try {
      await loadGame.mutateAsync({ saveName: save.saveName, enableAdvancedGameSettings: save.isCreativeModeEnabled });
      toast.info(tx('Loading of “{0}” requested', save.saveName));
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{tx('Saves')}</h1>

      {isAdmin && (
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={tx('Save now')}>
          <form onSubmit={onSaveNow} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Field label={tx('Save name')} hint={tx('Leave empty for a timestamped name. The server may adjust the name.')}>
                <input
                  className={inputClass}
                  value={saveName}
                  onChange={(e) => setSaveName(e.target.value)}
                  placeholder={suggestSaveName(activeSession)}
                  maxLength={120}
                  disabled={loading}
                />
              </Field>
            </div>
            <Button type="submit" variant="primary" loading={saveGame.isPending} disabled={loading || !status.data?.state?.isGameRunning}>
              <Save className="size-4" />{' '}{tx('Save#2')}</Button>
          </form>
        </Card>

        <UploadCard disabled={loading} />
      </div>
      )}

      {isAdmin && <CalculatorCard latest={latestSave(sessions.data?.sessions ?? [], activeSession)} />}

      <Card
        title={tx('Sessions and saves')}
        actions={<span className="text-xs text-zinc-500">{sessions.data ? tx('{0} file(s)', sessions.data.sessions.reduce((n, s) => n + s.saveHeaders.length, 0)) : ''}</span>}
      >
        {sessions.isLoading && <Spinner />}
        {sessions.error && <ErrorBanner error={sessions.error} />}
        {sessions.data && sessions.data.sessions.length === 0 && <EmptyState>{tx('No saves on the server.')}</EmptyState>}
        <div className="space-y-5">
          {sessions.data?.sessions
            .slice()
            .sort((a, b) => (a.sessionName === activeSession ? -1 : b.sessionName === activeSession ? 1 : a.sessionName.localeCompare(b.sessionName)))
            .map((session) => (
              <div key={session.sessionName}>
                <h3 className="mb-2 flex items-center gap-2 text-base font-semibold">
                  {session.sessionName === activeSession && <Star className="size-4 fill-accent text-accent" aria-label={tx('Active session')} />}
                  {session.sessionName}
                  <span className="text-xs font-normal text-zinc-500">{tx('{0} save{1}', session.saveHeaders.length, pl(session.saveHeaders.length))}</span>
                </h3>
                <ul className="divide-y divide-zinc-800 overflow-hidden rounded-lg border border-zinc-800">
                  {session.saveHeaders.map((save) => (
                    <li key={save.saveName} className="flex flex-col gap-2 bg-zinc-950/40 p-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="truncate font-medium">{save.saveName}</div>
                        <div className="text-xs text-zinc-500">{tx('{0} · {1} played', formatDate(parseSaveDateTime(save.saveDateTime)), formatDuration(save.playDurationSeconds))}{save.isModdedSave && <span className="ml-2 rounded bg-violet-500/20 px-1.5 py-0.5 text-violet-300">{tx('modded')}</span>}
                          {save.isCreativeModeEnabled && <span className="ml-2 rounded bg-sky-500/20 px-1.5 py-0.5 text-sky-300">{tx('advanced options')}</span>}
                          {save.isEditedSave && <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-300">{tx('edited')}</span>}
                        </div>
                      </div>
                      {isAdmin && (
                      <div className="flex shrink-0 gap-2">
                        <a
                          href={`/api/saves/download/${encodeURIComponent(save.saveName)}`}
                          download={`${save.saveName}.sav`}
                          className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-zinc-800 px-3 py-2 text-sm font-medium text-zinc-100 hover:bg-zinc-700"
                        >
                          <Download className="size-4" /> <span className="sm:hidden lg:inline">{tx('Download')}</span>
                        </a>
                        <Button onClick={() => void onLoad(save)} disabled={loading} loading={loadGame.isPending && loadGame.variables?.saveName === save.saveName}>
                          <PlayCircle className="size-4" />{' '}{tx('Load')}</Button>
                      </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
        </div>
      </Card>
      {dialog}
    </div>
  );
}

function UploadCard({ disabled }: { disabled: boolean }) {
  const upload = useUploadSave();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [load, setLoad] = useState(false);
  const [advanced, setAdvanced] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    const saveName = (name.trim() || file.name.replace(/\.sav$/i, '')).trim();
    if (load) {
      const ok = await confirm({
        title: tx('Import and load?'),
        message: (
          <>{tx('The save')}{' '}<strong>{saveName}</strong>{' '}{tx('will be imported then loaded immediately: the current game is interrupted and players are disconnected.')}</>
        ),
        confirmLabel: tx('Import and load'),
        danger: true,
      });
      if (!ok) return;
    }
    try {
      await upload.mutateAsync({ file, saveName, load, advanced });
      toast.success(load ? tx('“{0}” imported, loading', saveName) : tx('“{0}” imported', saveName));
      setFile(null);
      setName('');
      if (fileRef.current) fileRef.current.value = '';
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  return (
    <Card title={tx('Import a save')}>
      <form onSubmit={submit} className="space-y-3">
        <Field label={tx('.sav file')}>
          <input
            ref={fileRef}
            type="file"
            accept=".sav"
            className="block w-full text-sm text-zinc-300 file:mr-3 file:rounded-lg file:border-0 file:bg-zinc-800 file:px-3 file:py-2 file:text-sm file:font-medium file:text-zinc-100 hover:file:bg-zinc-700"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setFile(f);
              if (f && !name) setName(f.name.replace(/\.sav$/i, ''));
            }}
            disabled={disabled}
          />
        </Field>
        {file && <p className="text-xs text-zinc-500">{file.name} · {formatBytes(file.size)}</p>}
        <Field label={tx('Name on the server')}>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} disabled={disabled} />
        </Field>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={load} onChange={(e) => setLoad(e.target.checked)} className="size-4 accent-accent" />{' '}{tx('Load after import')}</label>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={advanced} onChange={(e) => setAdvanced(e.target.checked)} className="size-4 accent-accent" disabled={!load} />{' '}{tx('Advanced game options')}</label>
        </div>
        <Button type="submit" variant="primary" disabled={!file || disabled} loading={upload.isPending}>
          <FolderUp className="size-4" />{' '}{tx('Import')}</Button>
      </form>
      {dialog}
    </Card>
  );
}

/** Dernière sauvegarde de la session en cours (sinon de toutes les sessions). */
function latestSave(sessions: { sessionName: string; saveHeaders: SaveHeader[] }[], active: string | undefined): SaveHeader | null {
  const pool = sessions.filter((s) => !active || s.sessionName === active).flatMap((s) => s.saveHeaders);
  const all = pool.length ? pool : sessions.flatMap((s) => s.saveHeaders);
  return all.reduce<SaveHeader | null>((best, s) => {
    const t = parseSaveDateTime(s.saveDateTime)?.getTime() ?? 0;
    const b = best ? (parseSaveDateTime(best.saveDateTime)?.getTime() ?? 0) : -1;
    return t > b ? s : best;
  }, null);
}

/** Voir la partie en détail dans Satisfactory Calculator (outil communautaire), à partir de la dernière sauvegarde. Lecture seule. */
function CalculatorCard({ latest }: { latest: SaveHeader | null }) {
  return (
    <Card title={<span className="inline-flex items-center gap-2"><MapIcon className="size-4" />{' '}{tx('See the factory in detail')}</span>}>
      <div className="space-y-3 text-sm text-zinc-300">
        <p>{tx('Satisfactory Calculator (a community tool) shows the full layout of the game from a save: every building, belt and resource node. The portal never modifies the save.')}</p>
        <ol className="list-decimal space-y-1 pl-5 text-zinc-400">
          <li>{tx('Download the latest save below.')}</li>
          <li>{tx('Open the Satisfactory Calculator interactive map, then choose the downloaded file.')}</li>
        </ol>
        <div className="flex flex-wrap gap-2">
          {latest ? (
            <a
              href={`/api/saves/download/${encodeURIComponent(latest.saveName)}`}
              download={`${latest.saveName}.sav`}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 font-semibold text-zinc-950 hover:bg-accent-strong"
            >
              <Download className="size-4" />{' '}{tx('Download “{0}”', latest.saveName)}</a>
          ) : (
            <span className="text-zinc-500">{tx('No save on the server yet.')}</span>
          )}
          <a
            href="https://satisfactory-calculator.com/fr/interactive-map"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-zinc-700 px-4 font-semibold hover:bg-zinc-800"
          >
            <ExternalLink className="size-4" />{' '}{tx('Open Satisfactory Calculator')}</a>
        </div>
      </div>
    </Card>
  );
}
