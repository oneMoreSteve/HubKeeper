import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, CircleDashed, RefreshCw, XCircle } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { api, describeError, describeStatusError } from '../api/client';
import { useDockerState, useFactoryOverview, useServerStatus, useUpdateMe, useUpdateUser } from '../api/queries';
import type { StatusResponse, TodoResponse } from '../api/types';
import { InvitePanel } from '../components/InvitePanel';
import { GuidePrefs } from '../components/PrefSections';
import { useToast } from '../components/Toasts';
import { Button, Field, inputClass } from '../components/ui';
import { useMe } from '../hooks/useMe';
import { usePrefs } from '../hooks/usePrefs';
import { tx } from '../i18n';
import { hush, setWelcome, startCalm } from '../lib/guide';
import { notifs } from '../lib/notifications';

type Step = 'account' | 'game' | 'invite' | 'prefs';
const TITLES: Record<Step, [string, string]> = {
  account: [tx('Your account'), tx('The name others see, and your character in the game.')],
  game: [tx('Connection to the game'), tx('What HubKeeper can already read.')],
  invite: [tx('Invite the players'), tx('One link per person. You can also do it later, from the Account page.')],
  prefs: [tx('Your preferences'), tx('Only for you. Everything can be changed later.')],
};
/** Changing the language reloads the page: the guide resumes where it was. */
const AT = 'sfadmin.guideStep';
const saveStep = (n: number | null) => {
  try {
    if (n === null) sessionStorage.removeItem(AT);
    else sessionStorage.setItem(AT, String(n));
  } catch {
    /* starts again from the beginning */
  }
};

export function GuidePage() {
  const me = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const { prefs } = usePrefs();
  const steps: Step[] = me?.role === 'admin' ? ['account', 'game', 'invite', 'prefs'] : ['prefs'];
  const [at, setAt] = useState(() => {
    const n = Number(sessionStorage.getItem(AT) ?? -1);
    return Number.isInteger(n) && n >= -1 && n < steps.length ? n : -1;
  });
  const [closing, setClosing] = useState(false);
  const [name, setName] = useState(me?.displayName ?? '');
  const [player, setPlayer] = useState(me?.playerName ?? '');
  const updateMe = useUpdateMe();
  const updateUser = useUpdateUser();
  useEffect(() => saveStep(at), [at]);
  useEffect(() => {
    // Braces matter: recent browsers return a promise here, which React would take for a cleanup function.
    void window.scrollTo(0, 0);
  }, [at]);
  if (!me) return null;

  async function next() {
    if (steps[at] === 'account') {
      try {
        if (name.trim() && name.trim() !== me!.displayName) await updateMe.mutateAsync(name.trim());
        if ((player || null) !== (me!.playerName ?? null)) await updateUser.mutateAsync({ id: me!.id, playerName: player || null });
      } catch (err) {
        return toast.error(describeError(err));
      }
    }
    if (at + 1 < steps.length) setAt(at + 1);
    else await finish();
  }

  async function finish() {
    setClosing(true);
    // What is already wrong goes quietly to the bell: only what happens from now on will be announced.
    const [status, todo] = await Promise.all([
      api<StatusResponse>('/api/server/status').catch(() => null),
      api<TodoResponse>('/api/factory/todo').catch(() => null),
    ]);
    const alerts = (status?.factoryAlerts ?? []).filter((a) => a.level !== 'info');
    startCalm();
    hush('alerts', alerts.map((a) => a.key));
    hush('todo', (todo?.items ?? []).map((i) => i.id));
    for (const a of alerts) if (!/^(fuse|fuel)/.test(a.key)) notifs.add({ at: Date.parse(a.since) || Date.now(), level: a.level, title: a.title, detail: a.message });
    notifs.readAll();
    try {
      sessionStorage.setItem('sfadmin.hideWeak', '1');
    } catch {
      /* for this visit */
    }
    try {
      await setWelcome(qc, false);
      saveStep(null);
      void navigate(prefs.home, { replace: true });
    } catch (err) {
      setClosing(false);
      toast.error(describeError(err));
    }
  }

  const step = steps[at];
  return (
    <div className="flex min-h-full items-center justify-center p-4 safe-top">
      <main className={`w-full rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 shadow-xl ${step ? 'max-w-xl' : 'max-w-sm'}`}>
        {!step ? (
          <div className="space-y-5 text-center">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{tx('Welcome, {0}!', me.displayName)}</h1>
              <p className="mt-2 text-sm text-zinc-400">
                {steps.length > 1 ? tx('Your account is ready. Shall we set up the rest together? {0} short steps, two minutes.', steps.length) : tx('Your account is ready. A few preferences to choose, if you like.')}
              </p>
            </div>
            <div className="space-y-2">
              <Button variant="primary" className="w-full" onClick={() => setAt(0)}>{tx('Guide me')} <ArrowRight className="size-4" /></Button>
              <Button variant="ghost" className="w-full" loading={closing} onClick={() => void finish()}>{tx('Skip')}</Button>
            </div>
            <p className="text-xs text-zinc-500">{tx('The guide stays available in Preferences.')}</p>
          </div>
        ) : (
          <>
            <div className="mb-4 flex items-center gap-3">
              <div className="flex flex-1 gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={at + 1} aria-label={tx('Step {0} of {1}', at + 1, steps.length)}>
                {steps.map((s, i) => <span key={s} className={`h-1.5 flex-1 rounded-full ${i <= at ? 'bg-accent' : 'bg-zinc-800'}`} />)}
              </div>
              <button type="button" disabled={closing} onClick={() => void finish()} className="min-h-10 px-2 text-sm text-zinc-400 hover:text-zinc-100">{tx('Skip')}</button>
            </div>
            <h1 className="text-xl font-bold">{TITLES[step][0]}</h1>
            <p className="mb-4 mt-1 text-sm text-zinc-400">{TITLES[step][1]}</p>
            {step === 'account' && <AccountStep name={name} setName={setName} player={player} setPlayer={setPlayer} />}
            {step === 'game' && <GameStep />}
            {step === 'invite' && <InvitePanel />}
            {step === 'prefs' && <GuidePrefs />}
            <div className="mt-6 flex items-center justify-between gap-2">
              <Button variant="ghost" onClick={() => setAt(at - 1)}><ArrowLeft className="size-4" />{' '}{tx('Back')}</Button>
              <Button variant="primary" loading={closing || updateMe.isPending || updateUser.isPending} disabled={step === 'account' && !name.trim()} onClick={() => void next()}>
                {at + 1 < steps.length ? tx('Next#2') : tx('Finish')} {at + 1 < steps.length ? <ArrowRight className="size-4" /> : <Check className="size-4" />}
              </Button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function AccountStep({ name, setName, player, setPlayer }: { name: string; setName: (v: string) => void; player: string; setPlayer: (v: string) => void }) {
  const overview = useFactoryOverview();
  const players = (overview.data?.players?.data ?? []).map((p) => p.name).sort((a, b) => a.localeCompare(b));
  return (
    <div className="space-y-4">
      <Field label={tx('Display name')}>
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required />
      </Field>
      <Field label={tx('My character in the game')} hint={players.length ? tx('The map will show distances from your position.') : tx('No player seen yet. You can choose it later, from the Account page.')}>
        <select className={inputClass} value={player} onChange={(e) => setPlayer(e.target.value)} disabled={!players.length && !player}>
          <option value="">{tx('No linked player')}</option>
          {[...new Set([...players, ...(player ? [player] : [])])].map((p) => <option key={p}>{p}</option>)}
        </select>
      </Field>
    </div>
  );
}

type Mark = 'ok' | 'bad' | 'off' | 'wait';
function Line({ mark, title, children }: { mark: Mark; title: string; children: ReactNode }) {
  const Icon = mark === 'ok' ? CheckCircle2 : mark === 'bad' ? XCircle : mark === 'wait' ? RefreshCw : CircleDashed;
  const color = mark === 'ok' ? 'text-emerald-400' : mark === 'bad' ? 'text-red-400' : 'text-zinc-500';
  return (
    <li className="flex gap-3 py-3">
      <Icon className={`mt-0.5 size-5 shrink-0 ${color} ${mark === 'wait' ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden />
      <div className="min-w-0">
        <div className="text-sm font-semibold">{title}</div>
        <div className="break-words text-sm text-zinc-400">{children}</div>
      </div>
    </li>
  );
}

function GameStep() {
  const status = useServerStatus();
  const overview = useFactoryOverview();
  const docker = useDockerState();
  const s = status.data;
  const reachable = Boolean(s?.health);
  const frm = overview.data?.availability;
  const again = () => void Promise.all([status.refetch(), overview.refetch(), docker.refetch()]);
  return (
    <>
      <ul className="divide-y divide-zinc-800">
        <Line mark={!s ? 'wait' : reachable ? 'ok' : 'bad'} title={tx('Game server')}>
          {!s ? tx('Checking…') : reachable ? tx('It answers.') : tx('No answer. Is it running? Otherwise check SF_HOST and SF_PORT in the .env file.')}
        </Line>
        {reachable && (
          <Line mark={s?.state ? 'ok' : 'bad'} title={tx('Access token')}>
            {s?.state ? tx('Accepted. Current game: {0}', s.state.activeSessionName || '—') : s?.error?.code === 'game_token_refused' ? describeStatusError(s.error) : tx('The game state cannot be read: {0}', s?.error?.message ?? '—')}
          </Line>
        )}
        <Line mark={frm === 'available' ? 'ok' : !overview.data || frm === 'unknown' ? 'wait' : 'off'} title={tx('Live map and factory (optional)')}>
          {frm === 'available'
            ? tx('The Ficsit Remote Monitoring mod answers.')
            : frm === 'disabled'
              ? tx('Needs the Ficsit Remote Monitoring mod on the server, then FRM_ENABLED=true in the .env file.')
              : !overview.data || frm === 'unknown'
                ? tx('Checking…')
                : tx('The Ficsit Remote Monitoring mod does not answer for now.')}
        </Line>
        <Line mark={docker.data?.state ? 'ok' : docker.isLoading ? 'wait' : 'off'} title={tx('Restarting the game from here (optional)')}>
          {docker.data?.state ? tx('Ready: container {0}.', docker.data.container) : docker.isLoading ? tx('Checking…') : tx('Not set up. The README explains how, if your game runs in Docker.')}
        </Line>
      </ul>
      <Button className="mt-2" loading={status.isFetching} onClick={again}><RefreshCw className="size-4" />{' '}{tx('Check again')}</Button>
    </>
  );
}
