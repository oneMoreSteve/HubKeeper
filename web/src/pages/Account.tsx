import { Gamepad2, KeyRound, Save, Shield, Send, Trash2, UserPlus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { describeError } from '../api/client';
import { useChangePassword, useCreateUser, useDeleteUser, useFactoryOverview, useUpdateMe, useUpdateUser, useUsers } from '../api/queries';
import type { Role, User } from '../api/types';
import { ErrorBanner } from '../components/ErrorBanner';
import { InvitePanel } from '../components/InvitePanel';
import { useToast } from '../components/Toasts';
import { Button, Card, Field, Spinner, inputClass } from '../components/ui';
import { useConfirm } from '../hooks/useConfirm';
import { ROLE_LABEL, useIsAdmin, useMe } from '../hooks/useMe';
import { formatDate } from '../lib/format';
import { COLON, tx } from '../i18n';

export function AccountPage() {
  const isAdmin = useIsAdmin();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{tx('Account')}</h1>
      <div className="grid gap-4 lg:grid-cols-2">
        <ProfileCard />
        <PasswordCard />
      </div>
      {isAdmin && (
        <Card title={<span className="inline-flex items-center gap-2"><Send className="size-4" />{' '}{tx('Invite a player')}</span>}>
          <InvitePanel />
        </Card>
      )}
      {isAdmin && <UsersCard />}
    </div>
  );
}

function RoleBadge({ role }: { role: Role }) {
  return (
    <span className={`rounded px-1.5 py-0.5 text-xs ${role === 'admin' ? 'bg-accent/20 text-accent' : 'bg-sky-500/20 text-sky-300'}`}>{ROLE_LABEL[role]}</span>
  );
}

function ProfileCard() {
  const me = useMe();
  const update = useUpdateMe();
  const toast = useToast();
  const [name, setName] = useState(me?.displayName ?? '');
  useEffect(() => setName(me?.displayName ?? ''), [me?.displayName]);
  if (!me) return null;
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await update.mutateAsync(name.trim());
      toast.success(tx('Name updated'));
    } catch (err) {
      toast.error(describeError(err));
    }
  }
  return (
    <Card title={tx('My profile')}>
      <form onSubmit={submit} className="space-y-3">
        <div className="flex items-center gap-2 text-sm text-zinc-400">{tx('Username')}{' '}<span className="font-mono text-zinc-200">{me.username}</span> <RoleBadge role={me.role} />
        </div>
        <Field label={tx('Display name')} hint={tx('Shown in the header and used to greet you.')}>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required />
        </Field>
        <Button type="submit" variant="primary" loading={update.isPending} disabled={!name.trim() || name.trim() === me.displayName}>
          <Save className="size-4" />{' '}{tx('Save')}</Button>
      </form>
    </Card>
  );
}

function PasswordCard() {
  const change = useChangePassword();
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const mismatch = confirm.length > 0 && next !== confirm;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (mismatch) return;
    try {
      await change.mutateAsync({ currentPassword: current, newPassword: next });
      toast.success(tx('Password changed. Your other devices will have to sign in again.'));
      setCurrent('');
      setNext('');
      setConfirm('');
    } catch (err) {
      toast.error(describeError(err));
    }
  }
  return (
    <Card title={tx('Password')}>
      <form onSubmit={submit} className="space-y-3">
        <Field label={tx('Current password')}>
          <input type="password" autoComplete="current-password" className={inputClass} value={current} onChange={(e) => setCurrent(e.target.value)} required />
        </Field>
        <Field label={tx('New password')} hint={tx('At least 8 characters.')}>
          <input type="password" autoComplete="new-password" minLength={8} className={inputClass} value={next} onChange={(e) => setNext(e.target.value)} required />
        </Field>
        <Field label={tx('Confirmation')}>
          <input type="password" autoComplete="new-password" className={inputClass} value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        </Field>
        {mismatch && <p className="text-xs text-red-300">{tx('The two passwords do not match.')}</p>}
        <Button type="submit" variant="primary" loading={change.isPending} disabled={!current || next.length < 8 || mismatch}>
          <KeyRound className="size-4" />{' '}{tx('Change')}</Button>
      </form>
    </Card>
  );
}

function UsersCard() {
  const me = useMe();
  const users = useUsers(true);
  const create = useCreateUser();
  const update = useUpdateUser();
  const del = useDeleteUser();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [form, setForm] = useState({ username: '', displayName: '', role: 'viewer' as Role, password: '' });
  const [resetFor, setResetFor] = useState<string | null>(null);
  const [resetPw, setResetPw] = useState('');

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    try {
      const r = await create.mutateAsync({ ...form, displayName: form.displayName.trim() || undefined });
      toast.success(tx('Account “{0}” created ({1})', r.user.displayName, ROLE_LABEL[r.user.role].toLowerCase()));
      setForm({ username: '', displayName: '', role: 'viewer', password: '' });
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  const overview = useFactoryOverview();
  const knownPlayers = (overview.data?.players?.data ?? []).map((p) => p.name).sort((a, b) => a.localeCompare(b));

  async function onPlayer(u: User, playerName: string | null) {
    try {
      await update.mutateAsync({ id: u.id, playerName });
      toast.success(playerName ? tx('{0} plays as {1}', u.displayName, playerName) : tx('{0}: no linked player', u.displayName));
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  async function onRole(u: User, role: Role) {
    if (role === u.role) return;
    const ok = await confirm({
      title: role === 'admin' ? tx('Grant administrator rights?') : tx('Switch to viewer?'),
      message:
        role === 'admin'
          ? tx('{0} will be able to load saves, stop the server, change settings and manage accounts.', u.displayName)
          : tx('{0} will only be able to view. The change is immediate.', u.displayName),
      confirmLabel: tx('Confirm'),
      danger: role === 'admin',
    });
    if (!ok) return;
    try {
      await update.mutateAsync({ id: u.id, role });
      toast.success(`${u.displayName}${COLON}${ROLE_LABEL[role].toLowerCase()}`);
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  async function onReset(u: User) {
    try {
      await update.mutateAsync({ id: u.id, password: resetPw });
      toast.success(tx('{0}’s password has been reset. Their sessions have been closed.', u.displayName));
      setResetFor(null);
      setResetPw('');
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  async function onDelete(u: User) {
    const ok = await confirm({ title: tx('Delete this account?'), message: tx('{0} ({1}) will no longer be able to sign in.', u.displayName, u.username), confirmLabel: tx('Delete'), danger: true });
    if (!ok) return;
    try {
      await del.mutateAsync(u.id);
      toast.success(tx('Account deleted'));
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  return (
    <Card title={<span className="inline-flex items-center gap-2"><Shield className="size-4" />{' '}{tx('Portal accounts')}</span>}>
      {users.isLoading && <Spinner />}
      {users.error && <ErrorBanner error={users.error} />}
      <ul className="divide-y divide-zinc-800">
        {users.data?.users.map((u) => (
          <li key={u.id} className="py-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 font-medium">
                  {u.displayName} <RoleBadge role={u.role} />
                  {u.id === me?.id && <span className="text-xs text-zinc-500">{tx('(you)')}</span>}
                </div>
                <div className="font-mono text-xs text-zinc-500">{tx('{0} · created {1}', u.username, formatDate(u.createdAt))}</div>
                {u.playerName && (
                  <div className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-accent">
                    <Gamepad2 className="size-3.5" aria-hidden />{' '}{tx('plays as {0}', u.playerName)}</div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  className={`${inputClass} w-auto py-1 text-xs`}
                  value={u.playerName ?? ''}
                  onChange={(e) => void onPlayer(u, e.target.value || null)}
                  aria-label={tx('In-game player of {0}', u.displayName)}
                  title={tx('In-game player: distances and guidance on the map')}
                >
                  <option value="">{tx('No linked player')}</option>
                  {[...new Set([...knownPlayers, ...(u.playerName ? [u.playerName] : [])])].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <select
                  className={`${inputClass} w-auto py-1 text-xs`}
                  value={u.role}
                  onChange={(e) => void onRole(u, e.target.value as Role)}
                  disabled={u.id === me?.id}
                  title={u.id === me?.id ? tx('You cannot change your own role') : undefined}
                >
                  <option value="admin">{tx('Administrator')}</option>
                  <option value="viewer">{tx('Viewer')}</option>
                </select>
                <Button variant="ghost" className="min-h-8 px-2 py-1 text-xs" onClick={() => setResetFor(resetFor === u.id ? null : u.id)}>
                  <KeyRound className="size-3.5" />{' '}{tx('Password')}</Button>
                {u.id !== me?.id && (
                  <Button variant="ghost" className="min-h-8 px-2 py-1 text-xs text-red-300" onClick={() => void onDelete(u)} aria-label={tx('Delete {0}', u.displayName)}>
                    <Trash2 className="size-3.5" />
                  </Button>
                )}
              </div>
            </div>
            {resetFor === u.id && (
              <form
                className="mt-2 flex flex-wrap items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void onReset(u);
                }}
              >
                <Field label={tx('New password for {0}', u.displayName)}>
                  <input type="password" autoComplete="new-password" minLength={8} className={`${inputClass} w-56`} value={resetPw} onChange={(e) => setResetPw(e.target.value)} required />
                </Field>
                <Button type="submit" variant="primary" loading={update.isPending} disabled={resetPw.length < 8}>{tx('Reset')}</Button>
              </form>
            )}
          </li>
        ))}
      </ul>

      <details className="mt-4 rounded-lg border border-zinc-800 p-3">
      <summary className="cursor-pointer text-sm font-semibold">{tx('Create an account yourself')}</summary>
      <form onSubmit={onCreate} className="mt-3 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tx('Username')} hint={tx('Lowercase letters, digits, . _ -')}>
            <input className={inputClass} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })} required maxLength={32} />
          </Field>
          <Field label={tx('Display name')}>
            <input className={inputClass} value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} maxLength={40} placeholder={form.username} />
          </Field>
          <Field label={tx('Role')}>
            <select className={inputClass} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
              <option value="viewer">{tx('Viewer — follows the game')}</option>
              <option value="admin">{tx('Administrator — runs the server')}</option>
            </select>
          </Field>
          <Field label={tx('Password')} hint={tx('At least 8 characters.')}>
            <input type="password" autoComplete="new-password" minLength={8} className={inputClass} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
          </Field>
        </div>
        <Button type="submit" variant="primary" loading={create.isPending} disabled={!form.username || form.password.length < 8}>
          <UserPlus className="size-4" />{' '}{tx('Create')}</Button>
      </form>
      </details>
      {dialog}
    </Card>
  );
}
