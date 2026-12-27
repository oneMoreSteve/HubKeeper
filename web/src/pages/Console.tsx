import { ChevronRight, Eraser, Send } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { describeError } from '../api/client';
import { useRunCommand } from '../api/queries';
import type { ConsoleRunResponse } from '../api/types';
import { useToast } from '../components/Toasts';
import { Button, Card, inputClass } from '../components/ui';
import { useConfirm } from '../hooks/useConfirm';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { formatTime } from '../lib/format';
import { tx } from '../i18n';

interface Entry extends ConsoleRunResponse { error?: string }

const PRESETS: { label: string; command: string; hint: string; danger?: boolean }[] = [
  { label: tx('Autosave interval'), command: 'FG.AutosaveInterval', hint: tx('Shows the current value (seconds)') },
  { label: tx('Network quality'), command: 'FG.NetworkQuality', hint: tx('Shows the current value (0-3)') },
  { label: 'Auto-pause', command: 'FG.DSAutoPause', hint: tx('Auto pause without players') },
  { label: 'FICSMAS off', command: 'FG.DisableSeasonalEvents 1', hint: tx('Disables the seasonal event') },
  { label: 'FICSMAS on', command: 'FG.DisableSeasonalEvents 0', hint: tx('Re-enables the seasonal event') },
  { label: tx('New API token'), command: 'server.GenerateAPIToken', hint: tx('Generates an additional application token') },
  { label: tx('Revoke tokens'), command: 'server.InvalidateAPITokens', hint: tx('Revokes ALL tokens, including the one used by this portal'), danger: true },
];

const DANGEROUS = /^(quit|stop|exit|server\.InvalidateAPITokens)$/i;

export function ConsolePage() {
  const run = useRunCommand();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [history, setHistory] = useLocalStorage<string[]>('sfadmin.console.history', []);
  const [entries, setEntries] = useLocalStorage<Entry[]>('sfadmin.console.entries', []);
  const [command, setCommand] = useState('');
  const [histIndex, setHistIndex] = useState(-1);
  const outputRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    outputRef.current?.scrollTo({ top: outputRef.current.scrollHeight });
  }, [entries.length]);

  async function execute(cmd: string) {
    const trimmed = cmd.trim();
    if (!trimmed) return;
    if (DANGEROUS.test(trimmed)) {
      const ok = await confirm({
        title: tx('Sensitive command'),
        message: (
          <>
            <code className="rounded bg-zinc-800 px-1">{trimmed}</code>{' '}
            {/^server\.InvalidateAPITokens$/i.test(trimmed)
              ? tx('revokes all application tokens. This portal will stop working until you update SF_API_TOKEN.')
              : tx('stops the server process. Docker will restart it if the restart policy is active.')}
          </>
        ),
        confirmLabel: tx('Run'),
        danger: true,
      });
      if (!ok) return;
    }
    setHistory((h) => [trimmed, ...h.filter((x) => x !== trimmed)].slice(0, 50));
    setHistIndex(-1);
    setCommand('');
    try {
      const res = await run.mutateAsync(trimmed);
      setEntries((e) => [...e, res].slice(-100));
      if (/^server\.GenerateAPIToken$/i.test(trimmed)) toast.info(tx('Token generated: copy it from the output, it will not be shown again.'));
    } catch (err) {
      const message = describeError(err);
      setEntries((e) => [...e, { command: trimmed, output: '', ok: false, ranAt: new Date().toISOString(), error: message }].slice(-100));
      toast.error(message);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      const next = Math.min(histIndex + 1, history.length - 1);
      if (history[next] !== undefined) {
        setHistIndex(next);
        setCommand(history[next]);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = histIndex - 1;
      setHistIndex(next);
      setCommand(next >= 0 ? history[next] ?? '' : '');
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void execute(command);
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">{tx('Advanced')}</h1>
        <p className="text-sm text-zinc-500">{tx('Dedicated server console (RunCommand). Few commands have an effect on the server: common actions are in the other tabs.')}</p>
      </div>

      <Card title={tx('Useful commands')}>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.command}
              type="button"
              title={p.hint}
              onClick={() => void execute(p.command)}
              disabled={run.isPending}
              className={`rounded-lg border px-3 py-1.5 text-sm transition disabled:opacity-50 ${
                p.danger ? 'border-red-500/40 text-red-200 hover:bg-red-950/50' : 'border-zinc-700 text-zinc-200 hover:bg-zinc-800'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </Card>

      <Card
        title={tx('Output')}
        actions={
          <Button variant="ghost" onClick={() => setEntries([])} disabled={entries.length === 0} className="min-h-8 px-2 py-1 text-xs">
            <Eraser className="size-3.5" />{' '}{tx('Clear')}</Button>
        }
      >
        <div ref={outputRef} className="max-h-[50vh] min-h-40 overflow-auto rounded-lg bg-zinc-950 p-3 font-mono text-xs leading-relaxed">
          {entries.length === 0 && <span className="text-zinc-600">{tx('No command run.')}</span>}
          {entries.map((e, i) => (
            <div key={`${e.ranAt}-${i}`} className="mb-3">
              <div className="flex items-center gap-1 text-accent">
                <ChevronRight className="size-3" />
                <span>{e.command}</span>
                <span className="ml-auto text-zinc-600">{formatTime(e.ranAt)}</span>
              </div>
              {e.error ? (
                <pre className="whitespace-pre-wrap break-words text-red-300">{e.error}</pre>
              ) : (
                <pre className={`whitespace-pre-wrap break-words ${e.ok ? 'text-zinc-200' : 'text-amber-200'}`}>
                  {e.output || <span className="text-zinc-600">{tx('(no output{0})', e.ok ? '' : tx(', the command failed'))}</span>}
                </pre>
              )}
            </div>
          ))}
        </div>
        <form onSubmit={onSubmit} className="mt-3 flex gap-2">
          <input
            className={`${inputClass} font-mono`}
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={tx('Command… (↑/↓ for history)')}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
          />
          <Button type="submit" variant="primary" loading={run.isPending} disabled={!command.trim()}>
            <Send className="size-4" /> <span className="hidden sm:inline">{tx('Send')}</span>
          </Button>
        </form>
      </Card>

      {history.length > 0 && (
        <Card title={tx('History')}>
          <ul className="flex flex-wrap gap-2">
            {history.map((h) => (
              <li key={h}>
                <button type="button" onClick={() => setCommand(h)} className="rounded bg-zinc-800 px-2 py-1 font-mono text-xs text-zinc-300 hover:bg-zinc-700">
                  {h}
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {dialog}
    </div>
  );
}
