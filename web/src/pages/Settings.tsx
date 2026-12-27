import { KeyRound, Save, Tag } from 'lucide-react';
import { SessionPolicyCard } from '../components/SessionPolicyCard';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { describeError } from '../api/client';
import { useApplyOptions, useRenameServer, useServerOptions, useSetClientPassword } from '../api/queries';
import type { OptionView } from '../api/types';
import { ErrorBanner } from '../components/ErrorBanner';
import { IdlePauseCard, InactivityPauseCard } from '../components/IdlePauseCard';
import { useToast } from '../components/Toasts';
import { Button, Card, Field, Spinner, inputClass } from '../components/ui';
import { useConfirm } from '../hooks/useConfirm';
import { tx } from '../i18n';

type Draft = Record<string, string | boolean | number>;

function initialDraft(options: OptionView[]): Draft {
  const d: Draft = {};
  for (const o of options) {
    const v = o.pendingValue ?? o.value;
    if (o.type === 'boolean') d[o.key] = v.toLowerCase() === 'true';
    else if (o.type === 'number') d[o.key] = Number(v);
    else d[o.key] = v;
  }
  return d;
}

function isSame(o: OptionView, v: string | boolean | number): boolean {
  const ref = o.pendingValue ?? o.value;
  if (o.type === 'boolean') return (ref.toLowerCase() === 'true') === v;
  if (o.type === 'number') return Number(ref) === Number(v);
  return ref === String(v);
}

export function SettingsPage() {
  const toast = useToast();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{tx('Settings')}</h1>
      <SessionPolicyCard />
      <OptionsCard />
      <InactivityPauseCard />
      <IdlePauseCard />
      <div className="grid gap-4 lg:grid-cols-2">
        <RenameCard onDone={(n) => toast.success(tx('Server renamed “{0}”', n))} />
        <ClientPasswordCard />
      </div>
    </div>
  );
}

function OptionsCard() {
  const query = useServerOptions();
  const apply = useApplyOptions();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>({});
  const options = useMemo(() => query.data?.options ?? [], [query.data]);

  useEffect(() => {
    if (query.data) setDraft(initialDraft(query.data.options));
  }, [query.data]);

  const changed = options.filter((o) => draft[o.key] !== undefined && !isSame(o, draft[o.key]!));
  const known = options.filter((o) => o.known);
  const unknown = options.filter((o) => !o.known);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (changed.length === 0) return;
    const payload: Draft = {};
    for (const o of changed) payload[o.key] = draft[o.key]!;
    try {
      const res = await apply.mutateAsync(payload);
      const pending = res.options.filter((o) => o.pendingValue !== null && payload[o.key] !== undefined);
      toast.success(
        pending.length > 0
          ? tx('Options applied. {0}: waiting for a restart.', pending.map((p) => p.label).join(', '))
          : tx('Options applied'),
      );
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  const renderInput = (o: OptionView) => {
    const v = draft[o.key];
    if (o.type === 'boolean') {
      return (
        <input
          type="checkbox"
          className="size-5 accent-accent"
          checked={Boolean(v)}
          onChange={(e) => setDraft({ ...draft, [o.key]: e.target.checked })}
        />
      );
    }
    if (o.type === 'select') {
      return (
        <select className={`${inputClass} w-auto`} value={String(v ?? '')} onChange={(e) => setDraft({ ...draft, [o.key]: e.target.value })}>
          {o.choices?.map((c) => (
            <option key={c.value} value={c.value}>{c.label}</option>
          ))}
        </select>
      );
    }
    if (o.type === 'number') {
      return (
        <span className="inline-flex items-center gap-2">
          <input
            type="number"
            inputMode="decimal"
            className={`${inputClass} w-32`}
            value={Number.isFinite(Number(v)) ? String(v) : ''}
            min={o.min}
            max={o.max}
            step={o.step}
            onChange={(e) => setDraft({ ...draft, [o.key]: e.target.value === '' ? '' : Number(e.target.value) })}
          />
          {o.unit && <span className="text-sm text-zinc-500">{o.unit}</span>}
        </span>
      );
    }
    return <input className={`${inputClass} font-mono`} value={String(v ?? '')} onChange={(e) => setDraft({ ...draft, [o.key]: e.target.value })} />;
  };

  const row = (o: OptionView) => (
    <div key={o.key} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 sm:pr-6">
        <div className="flex flex-wrap items-center gap-2 font-medium">
          {o.label}
          {o.pendingValue !== null && (
            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-xs font-normal text-amber-300" title={tx('Current value: {0}', o.value)}>{tx('waiting for restart')}</span>
          )}
          {o.needsRestart && o.pendingValue === null && <span className="text-xs font-normal text-zinc-500">{tx('(applied on restart)')}</span>}
        </div>
        {o.description && <p className="text-sm text-zinc-500">{o.description}</p>}
        {!o.known && <p className="font-mono text-xs text-zinc-600">{o.key}</p>}
      </div>
      <div className="shrink-0">{renderInput(o)}</div>
    </div>
  );

  return (
    <Card
      title={tx('Server options')}
      actions={
        <Button variant="primary" onClick={(e) => void submit(e)} disabled={changed.length === 0} loading={apply.isPending} className="min-h-9">
          <Save className="size-4" />{' '}{tx('Apply{0}', changed.length > 0 ? ` (${changed.length})` : '')}</Button>
      }
    >
      {query.isLoading && <Spinner />}
      {query.error && <ErrorBanner error={query.error} />}
      {query.data && (
        <form onSubmit={(e) => void submit(e)} className="divide-y divide-zinc-800">
          {known.map(row)}
          {unknown.length > 0 && (
            <details className="pt-3">
              <summary className="cursor-pointer text-sm text-zinc-400">{tx('Other options ({0})', unknown.length)}</summary>
              <div className="divide-y divide-zinc-800">{unknown.map(row)}</div>
            </details>
          )}
          <button type="submit" className="hidden" />
        </form>
      )}
    </Card>
  );
}

function RenameCard({ onDone }: { onDone: (name: string) => void }) {
  const rename = useRenameServer();
  const toast = useToast();
  const [name, setName] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await rename.mutateAsync(name.trim());
      onDone(name.trim());
      setName('');
    } catch (err) {
      toast.error(describeError(err));
    }
  }
  return (
    <Card title={tx('Server name')}>
      <form onSubmit={submit} className="space-y-3">
        <Field label={tx('New name')} hint={tx('Shown in the game’s Server Manager. The API does not allow reading the current name.')}>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={64} required />
        </Field>
        <Button type="submit" variant="primary" loading={rename.isPending} disabled={!name.trim()}>
          <Tag className="size-4" />{' '}{tx('Rename')}</Button>
      </form>
    </Card>
  );
}

function ClientPasswordCard() {
  const set = useSetClientPassword();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [password, setPassword] = useState('');
  const [remove, setRemove] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = await confirm({
      title: remove ? tx('Remove the player password?') : tx('Change the player password?'),
      message: remove
        ? tx('Anyone who can reach the server will be able to join the game. Existing client sessions are invalidated.')
        : tx('Players will have to enter the new password to join. Existing client sessions are invalidated.'),
      confirmLabel: remove ? tx('Remove') : tx('Change'),
      danger: remove,
    });
    if (!ok) return;
    try {
      await set.mutateAsync(remove ? '' : password);
      toast.success(remove ? tx('Client password removed') : tx('Client password changed'));
      setPassword('');
      setRemove(false);
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  return (
    <Card title={tx('Player password')}>
      <form onSubmit={submit} className="space-y-3">
        <Field label={tx('New password')} hint={tx('Different from the server’s administrator password.')}>
          <input type="password" autoComplete="new-password" className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} disabled={remove} maxLength={128} />
        </Field>
        <label className="inline-flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-accent" checked={remove} onChange={(e) => setRemove(e.target.checked)} />{' '}{tx('Remove the password (open access)')}</label>
        <div>
          <Button type="submit" variant={remove ? 'danger' : 'primary'} loading={set.isPending} disabled={!remove && password.length === 0}>
            <KeyRound className="size-4" /> {remove ? tx('Remove') : tx('Change')}
          </Button>
        </div>
      </form>
      {dialog}
    </Card>
  );
}
