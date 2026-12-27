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

interface Entry extends ConsoleRunResponse { error?: string }

const PRESETS: { label: string; command: string; hint: string; danger?: boolean }[] = [
  { label: 'Intervalle autosave', command: 'FG.AutosaveInterval', hint: 'Affiche la valeur courante (secondes)' },
  { label: 'Qualité réseau', command: 'FG.NetworkQuality', hint: 'Affiche la valeur courante (0-3)' },
  { label: 'Auto-pause', command: 'FG.DSAutoPause', hint: 'Pause automatique sans joueur' },
  { label: 'FICSMAS off', command: 'FG.DisableSeasonalEvents 1', hint: 'Désactive l’événement saisonnier' },
  { label: 'FICSMAS on', command: 'FG.DisableSeasonalEvents 0', hint: 'Réactive l’événement saisonnier' },
  { label: 'Nouveau token API', command: 'server.GenerateAPIToken', hint: 'Génère un token applicatif supplémentaire' },
  { label: 'Révoquer les tokens', command: 'server.InvalidateAPITokens', hint: 'Révoque TOUS les tokens, y compris celui de cette interface', danger: true },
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
        title: 'Commande sensible',
        message: (
          <>
            <code className="rounded bg-zinc-800 px-1">{trimmed}</code>{' '}
            {/^server\.InvalidateAPITokens$/i.test(trimmed)
              ? 'révoque tous les tokens applicatifs. Cette interface cessera de fonctionner jusqu’à ce que vous mettiez SF_API_TOKEN à jour.'
              : 'arrête le processus du serveur. Docker le relancera si la politique de redémarrage est active.'}
          </>
        ),
        confirmLabel: 'Exécuter',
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
      if (/^server\.GenerateAPIToken$/i.test(trimmed)) toast.info('Token généré : copiez-le depuis la sortie, il ne sera plus affiché.');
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
        <h1 className="text-2xl font-bold">Avancé</h1>
        <p className="text-sm text-zinc-500">
          Console du serveur dédié (RunCommand). Peu de commandes ont un effet côté serveur : les actions courantes sont dans les autres
          onglets.
        </p>
      </div>

      <Card title="Commandes utiles">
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
        title="Sortie"
        actions={
          <Button variant="ghost" onClick={() => setEntries([])} disabled={entries.length === 0} className="min-h-8 px-2 py-1 text-xs">
            <Eraser className="size-3.5" /> Effacer
          </Button>
        }
      >
        <div ref={outputRef} className="max-h-[50vh] min-h-40 overflow-auto rounded-lg bg-zinc-950 p-3 font-mono text-xs leading-relaxed">
          {entries.length === 0 && <span className="text-zinc-600">Aucune commande exécutée.</span>}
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
                  {e.output || <span className="text-zinc-600">(aucune sortie{e.ok ? '' : ', la commande a échoué'})</span>}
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
            placeholder="Commande… (↑/↓ pour l'historique)"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
          />
          <Button type="submit" variant="primary" loading={run.isPending} disabled={!command.trim()}>
            <Send className="size-4" /> <span className="hidden sm:inline">Envoyer</span>
          </Button>
        </form>
      </Card>

      {history.length > 0 && (
        <Card title="Historique">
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
