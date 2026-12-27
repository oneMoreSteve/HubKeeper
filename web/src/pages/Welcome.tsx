import { ArrowRight, Eye, EyeOff, KeyRound, UserCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { postJson } from '../api/client';
import type { MeResponse, User } from '../api/types';
import { ErrorBanner } from '../components/ErrorBanner';
import { Button, Field, Spinner, inputClass } from '../components/ui';
import { tx } from '../i18n';
import { usernameFrom } from '../lib/guide';

function Shell({ title, text, children }: { title: string; text?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 shadow-xl">
        <div className="flex items-center gap-2 text-sm font-bold tracking-tight"><img src="/favicon.svg" alt="" className="size-8" /><span>Hub<span className="text-accent">Keeper</span></span></div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          {text && <p className="mt-1 text-sm text-zinc-400">{text}</p>}
        </div>
        {children}
      </div>
    </div>
  );
}

interface Account {
  displayName: string;
  username: string;
  password: string;
}
/** Name, username proposed from it, password: the same form for the administrator and for guests. */
function AccountForm({ name = '', submitLabel, onSubmit }: { name?: string; submitLabel: string; onSubmit: (a: Account) => Promise<void> }) {
  const [displayName, setDisplayName] = useState(name);
  const [typed, setTyped] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const username = typed ?? usernameFrom(displayName);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ displayName: displayName.trim(), username, password });
      localStorage.setItem('sfadmin.lastUsername', username);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label={tx('Your name')}>
        <input className={inputClass} autoFocus={!name} autoComplete="name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={40} required />
      </Field>
      <Field label={tx('Username')} hint={tx('To sign in. Lowercase letters, digits, . _ -')}>
        <input className={inputClass} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={username} onChange={(e) => setTyped(e.target.value.toLowerCase())} minLength={2} maxLength={32} required />
      </Field>
      <div>
        <Field label={tx('Password')} hint={tx('At least 8 characters, 12 or more is better.')}>
          <input type={visible ? 'text' : 'password'} className={inputClass} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required />
        </Field>
        <button type="button" onClick={() => setVisible(!visible)} className="mt-1 inline-flex min-h-9 items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-100">
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />} {visible ? tx('Hide the password') : tx('Show the password')}
        </button>
      </div>
      <ErrorBanner error={error} />
      <Button type="submit" variant="primary" className="w-full" loading={busy} disabled={!displayName.trim() || username.length < 2 || password.length < 8}>
        <UserCheck className="size-4" /> {submitLabel}
      </Button>
    </form>
  );
}

/** The secret after "#" in the address, taken once then removed from the address bar and the history. */
function takeHash(): string {
  const v = window.location.hash.slice(1);
  if (v) window.history.replaceState(window.history.state, '', window.location.pathname);
  return v;
}

/** Very first start: the code shown by the installation, then the administrator account. */
export function SetupPage({ onDone }: { onDone: (me: MeResponse) => void }) {
  const [code, setCode] = useState('');
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  async function check(value: string) {
    setBusy(true);
    setError(null);
    try {
      await postJson('/api/auth/setup/check', { code: value });
      setChecked(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    // Link given by the installation: the code is already in it.
    const given = /^setup=(.+)$/.exec(window.location.hash.slice(1))?.[1];
    if (!given) return;
    takeHash();
    setCode(given);
    void check(given);
  }, []);

  if (checked)
    return (
      <Shell title={tx('Your account')} text={tx('You will be the administrator: you run the server and invite the players.')}>
        <AccountForm submitLabel={tx('Create my account')} onSubmit={async (a) => onDone(await postJson<MeResponse>('/api/auth/setup', { ...a, code }))} />
      </Shell>
    );
  return (
    <Shell title={tx('Welcome')} text={tx('HubKeeper is installed. Enter the code shown at the end of the installation: it proves this server is yours.')}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void check(code);
        }}
        className="space-y-4"
      >
        <Field label={tx('Installation code')}>
          <input className={`${inputClass} text-center font-mono text-xl uppercase tracking-widest`} autoFocus autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="XXXX-XXXX" maxLength={12} value={code} onChange={(e) => setCode(e.target.value)} required />
        </Field>
        <ErrorBanner error={error} />
        <Button type="submit" variant="primary" className="w-full" loading={busy} disabled={code.replace(/[^a-z0-9]/gi, '').length < 8}>
          {tx('Continue')} <ArrowRight className="size-4" />
        </Button>
        <details className="text-xs text-zinc-500">
          <summary className="cursor-pointer">{tx('I cannot find the code')}</summary>
          <p className="mt-2">{tx('It is in the logs of the HubKeeper container, and in the file setup-code.txt of its data folder.')}</p>
        </details>
      </form>
    </Shell>
  );
}

/** Address of an invitation: the guest chooses a password and enters. */
export function InvitePage({ me, onDone }: { me: User | null; onDone: (me: MeResponse) => void }) {
  const navigate = useNavigate();
  const [token] = useState(() => window.location.hash.slice(1));
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (me) return;
    postJson<{ name: string }>('/api/auth/invites/check', { token }).then((r) => setName(r.name), setError);
  }, [me, token]);
  const leave = () => void navigate('/', { replace: true });

  if (me)
    return (
      <Shell title={tx('You already have an account')} text={tx('You are signed in as {0}. This invitation is for someone else: it has not been used.', me.displayName)}>
        <Button variant="primary" className="w-full" onClick={leave}>{tx('Open HubKeeper')}</Button>
      </Shell>
    );
  if (error)
    return (
      <Shell title={tx('Invitation unavailable')}>
        <ErrorBanner error={error} />
        <Button className="w-full" onClick={leave}><KeyRound className="size-4" />{' '}{tx('I already have an account')}</Button>
      </Shell>
    );
  if (name === null) return <div className="flex min-h-full items-center justify-center"><Spinner /></div>;
  return (
    <Shell title={tx('Welcome, {0}!', name)} text={tx('You are invited to follow the game: map, factory and players, live. Choose your password and you are in.')}>
      <AccountForm
        name={name}
        submitLabel={tx('Join')}
        onSubmit={async (a) => {
          const r = await postJson<MeResponse>('/api/auth/invites/accept', { ...a, token });
          leave();
          onDone(r);
        }}
      />
    </Shell>
  );
}
