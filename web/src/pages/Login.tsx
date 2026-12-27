import { LogIn } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, postJson } from '../api/client';
import type { MeResponse } from '../api/types';
import { ErrorBanner } from '../components/ErrorBanner';
import { Button, Field, inputClass } from '../components/ui';
import { pl, tx } from '../i18n';

export function LoginPage({ onLoggedIn }: { onLoggedIn: (me: MeResponse) => void }) {
  const [username, setUsername] = useState(() => localStorage.getItem('sfadmin.lastUsername') ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [rememberDays, setRememberDays] = useState(0);
  const [remember, setRemember] = useState(() => localStorage.getItem('sfadmin.remember') !== 'false');
  useEffect(() => {
    api<{ rememberDays: number }>('/api/auth/policy')
      .then((p) => setRememberDays(p.rememberDays))
      .catch(() => setRememberDays(0));
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const me = await postJson<MeResponse>('/api/auth/login', { username: username.trim(), password, remember: rememberDays > 0 && remember });
      localStorage.setItem('sfadmin.lastUsername', username.trim());
      localStorage.setItem('sfadmin.remember', String(remember));
      onLoggedIn(me);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 shadow-xl">
        <div>
          <img src="/favicon.svg" alt="" className="mb-4 size-14" />
          <h1 className="text-2xl font-bold tracking-tight">
            Hub<span className="text-accent">Keeper</span>
          </h1>
          <p className="mt-1 text-sm text-zinc-400">{tx('Sign in to follow or manage the game')}</p>
        </div>
        <Field label={tx('Username')}>
          <input
            className={inputClass}
            autoFocus={!username}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />
        </Field>
        <Field label={tx('Password')}>
          <input
            type="password"
            autoFocus={!!username}
            autoComplete="current-password"
            className={inputClass}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        {rememberDays > 0 && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-zinc-300">
            <input type="checkbox" className="size-5 accent-accent" checked={remember} onChange={(e) => setRemember(e.target.checked)} />{tx('Stay signed in for {0} day{1} on this device', rememberDays, pl(rememberDays))}</label>
        )}
        <ErrorBanner error={error} />
        <Button type="submit" variant="primary" className="w-full" loading={busy}>
          <LogIn className="size-4" />{' '}{tx('Sign in')}</Button>
      </form>
    </div>
  );
}
