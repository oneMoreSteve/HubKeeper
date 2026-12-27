import { Factory, Moon, Save } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { describeError } from '../api/client';
import { useIdlePause, useSetIdlePause } from '../api/queries';
import { ErrorBanner } from './ErrorBanner';
import { useToast } from './Toasts';
import { Button, Card, Field, Spinner, inputClass } from './ui';
import { formatDate, formatRelative, formatSince } from '../lib/format';
import { pl, tx } from '../i18n';

/** Réglage et état de la pause automatique différée (gérée par le backend). */
export function IdlePauseCard() {
  const q = useIdlePause();
  const set = useSetIdlePause();
  const toast = useToast();
  const [days, setDays] = useState<string>('');

  useEffect(() => {
    if (q.data) setDays(String(q.data.effectiveDays));
  }, [q.data]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const n = Number(days);
    if (!Number.isFinite(n) || n < 0) return;
    try {
      const r = await set.mutateAsync({ days: n });
      toast.success(r.enabled ? tx('Auto pause after {0} day{1} without players', r.effectiveDays, pl(r.effectiveDays)) : tx('Delayed auto pause disabled'));
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  const s = q.data;
  return (
    <Card title={<span className="inline-flex items-center gap-2"><Moon className="size-4" />{' '}{tx('Delayed auto pause')}</span>}>
      <p className="mb-3 text-sm text-zinc-400">{tx('The game can only pause immediately. Here, the backend watches the server every minute: after the chosen time without any player, it enables the game’s auto pause; as soon as a player returns, it disables it so the factory keeps running while you are away.')}</p>
      {q.isLoading && <Spinner />}
      {q.error && <ErrorBanner error={q.error} />}
      {s && (
        <>
          <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
            <Field label={tx('Time without players (days, 0 = disabled)')}>
              <input type="number" inputMode="numeric" min={0} max={365} step={1} className={`${inputClass} w-32`} value={days} onChange={(e) => setDays(e.target.value)} />
            </Field>
            <Button type="submit" variant="primary" loading={set.isPending} disabled={days === '' || Number(days) === s.effectiveDays}>
              <Save className="size-4" />{' '}{tx('Save')}</Button>
          </form>
          <dl className="mt-4 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
            <div className="rounded-lg bg-zinc-950/60 p-3">
              <dt className="text-xs text-zinc-500">{tx('Last player seen')}</dt>
              <dd className="font-medium">{s.lastSeenPlayersAt ? `${formatRelative(s.lastSeenPlayersAt)} · ${formatDate(s.lastSeenPlayersAt)}` : tx('not observed yet')}</dd>
            </div>
            <div className="rounded-lg bg-zinc-950/60 p-3">
              <dt className="text-xs text-zinc-500">{tx('Status')}</dt>
              <dd className="font-medium">
                {!s.enabled && tx('Disabled')}
                {s.managedPause && s.pauseReason === 'inactivity' && <span className="text-amber-300">{tx('Game paused (factory stopped) {0} · will resume when a player returns', formatRelative(s.managedPauseAt))}</span>}
                {s.enabled && s.managedPause && s.pauseReason !== 'inactivity' && <span className="text-amber-300">{tx('Pause enabled {0} · will be lifted when a player returns', formatRelative(s.managedPauseAt))}</span>}
                {s.enabled && !s.managedPause && s.pauseAt && <span>{tx('Pause planned {0} if nobody returns', formatRelative(s.pauseAt))}</span>}
                {s.enabled && !s.managedPause && !s.pauseAt && tx('Waiting for the first observation')}
              </dd>
            </div>
          </dl>
          {s.lastError && <p className="mt-2 text-xs text-amber-300">{tx('Last monitoring error: {0}', s.lastError)}</p>}
          <p className="mt-2 text-xs text-zinc-600">{tx('Last check: {0}', formatDate(s.lastCheckAt))}</p>
        </>
      )}
    </Card>
  );
}

/** Pause « début de partie » : met la partie en pause quand l'usine s'arrête et que personne n'est connecté. */
export function InactivityPauseCard() {
  const q = useIdlePause();
  const set = useSetIdlePause();
  const toast = useToast();
  const [form, setForm] = useState({ enabled: false, minutes: '15', thresholdPct: '5' });

  useEffect(() => {
    if (q.data) setForm({ enabled: q.data.inactivity.enabled, minutes: String(q.data.inactivity.minutes), thresholdPct: String(q.data.inactivity.thresholdPct) });
  }, [q.data]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const r = await set.mutateAsync({ inactivity: { enabled: form.enabled, minutes: Number(form.minutes), thresholdPct: Number(form.thresholdPct) } });
      toast.success(r.inactivity.enabled ? tx('Pause if the factory stops for {0} min without players', r.inactivity.minutes) : tx('Pause on factory stop disabled'));
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  const s = q.data;
  const dirty =
    s && (form.enabled !== s.inactivity.enabled || Number(form.minutes) !== s.inactivity.minutes || Number(form.thresholdPct) !== s.inactivity.thresholdPct);
  return (
    <Card title={<span className="inline-flex items-center gap-2"><Factory className="size-4" />{' '}{tx('Pause if the factory stops (early game)')}</span>}>
      <p className="mb-3 text-sm text-zinc-400">{tx('While the factory is not self-sufficient, a breakdown freezes it without anyone noticing. If almost no machine produces for the chosen time and no player is connected, the game is paused; a player in game only gets an alert. The pause is lifted when a player returns. Requires the Ficsit Remote Monitoring mod. Turn it off once the factory runs on its own.')}</p>
      {q.isLoading && <Spinner />}
      {q.error && <ErrorBanner error={q.error} />}
      {s && (
        <>
          <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
            <label className="inline-flex min-h-10 items-center gap-2 text-sm">
              <input type="checkbox" className="size-5 accent-accent" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />{' '}{tx('Enabled')}</label>
            <Field label={tx('Delay (minutes)')}>
              <input type="number" inputMode="numeric" min={1} max={240} className={`${inputClass} w-24`} value={form.minutes} onChange={(e) => setForm({ ...form, minutes: e.target.value })} />
            </Field>
            <Field label={tx('Threshold (% of machines producing)')}>
              <input type="number" inputMode="decimal" min={0} max={100} step={1} className={`${inputClass} w-24`} value={form.thresholdPct} onChange={(e) => setForm({ ...form, thresholdPct: e.target.value })} />
            </Field>
            <Button type="submit" variant="primary" loading={set.isPending} disabled={!dirty}>
              <Save className="size-4" />{' '}{tx('Save')}</Button>
          </form>
          {s.inactivity.enabled && (
            <dl className="mt-4 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
              <div className="rounded-lg bg-zinc-950/60 p-3">
                <dt className="text-xs text-zinc-500">{tx('Factory')}</dt>
                <dd className="font-medium">
                  {s.activity
                    ? tx('{0} / {1} machines producing ({2} %)', s.activity.producing, s.activity.configured, s.activity.pct)
                    : tx('No data from the mod right now: no decision')}
                </dd>
              </div>
              <div className="rounded-lg bg-zinc-950/60 p-3">
                <dt className="text-xs text-zinc-500">{tx('Status')}</dt>
                <dd className="font-medium">
                  {s.managedPause && s.pauseReason === 'inactivity' && <span className="text-amber-300">{tx('Game paused for {0}', formatSince(s.managedPauseAt))}</span>}
                  {!s.managedPause && !s.inactiveSince && <span className="text-emerald-300">{tx('The factory is running')}</span>}
                  {!s.managedPause && s.inactiveSince && (s.players ?? 0) > 0 && (
                    <span className="text-amber-300">{tx('Stopped for {0} · player in game: alert only', formatSince(s.inactiveSince))}</span>
                  )}
                  {!s.managedPause && s.inactiveSince && !(s.players ?? 0) && s.inactivityPauseAt && (
                    <span className="text-amber-300">{tx('Stopped · pause {0} if nothing restarts', formatRelative(s.inactivityPauseAt))}</span>
                  )}
                </dd>
              </div>
            </dl>
          )}
        </>
      )}
    </Card>
  );
}
