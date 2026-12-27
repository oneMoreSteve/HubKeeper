import { Check, Copy, Send, Share2, UserPlus, X } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { describeError } from '../api/client';
import { useCancelInvite, useCreateInvite, useFactoryOverview, useInvites } from '../api/queries';
import { tx } from '../i18n';
import { formatDate } from '../lib/format';
import { inviteLink, isLocalOnly } from '../lib/guide';
import { QrCode } from './QrCode';
import { useToast } from './Toasts';
import { Button, Field, inputClass } from './ui';

/** Invite a player: a first name, then a link and a QR code to pass on. */
export function InvitePanel() {
  const create = useCreateInvite();
  const cancel = useCancelInvite();
  const pending = useInvites().data?.invites ?? [];
  const players = (useFactoryOverview().data?.players?.data ?? []).map((p) => p.name).sort((a, b) => a.localeCompare(b));
  const toast = useToast();
  const [name, setName] = useState('');
  const [player, setPlayer] = useState('');
  const [made, setMade] = useState<{ id: string; name: string; link: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const r = await create.mutateAsync({ name: name.trim(), playerName: player || null });
      setMade({ id: r.invite.id, name: r.invite.name, link: inviteLink(r.baseUrl ?? window.location.origin, r.token) });
      setName('');
      setPlayer('');
    } catch (err) {
      toast.error(describeError(err));
    }
  }
  async function onCancel(id: string) {
    try {
      await cancel.mutateAsync(id);
      if (made?.id === id) setMade(null);
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  return (
    <div className="space-y-4">
      {made ? (
        <InviteLink name={made.name} link={made.link} onAnother={() => setMade(null)} />
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={tx('First name')}>
              <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required />
            </Field>
            {players.length > 0 && (
              <Field label={tx('In-game player (optional)')}>
                <select className={inputClass} value={player} onChange={(e) => setPlayer(e.target.value)}>
                  <option value="">{tx('No linked player')}</option>
                  {players.map((p) => <option key={p}>{p}</option>)}
                </select>
              </Field>
            )}
          </div>
          <Button type="submit" variant="primary" loading={create.isPending} disabled={!name.trim()}>
            <Send className="size-4" />{' '}{tx('Create the invitation')}</Button>
          <p className="text-xs text-zinc-500">{tx('Guests can follow the game, not change it. They choose their own password.')}</p>
        </form>
      )}
      {pending.length > 0 && (
        <div>
          <h3 className="text-xs text-zinc-500">{tx('Waiting for an answer')}</h3>
          <ul className="divide-y divide-zinc-800">
            {pending.map((i) => (
              <li key={i.id} className="flex items-center gap-3 py-1.5 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{i.name}</span> <span className="text-xs text-zinc-500">{tx('until {0}', formatDate(i.expiresAt))}</span>
                </span>
                <Button variant="ghost" className="px-2 text-xs" onClick={() => void onCancel(i.id)} aria-label={tx('Cancel the invitation of {0}', i.name)}>
                  <X className="size-3.5" />{' '}{tx('Cancel')}</Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function InviteLink({ name, link, onAnother }: { name: string; link: string; onAnother: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator.share === 'function';
  async function copy() {
    let ok = false;
    try {
      await navigator.clipboard.writeText(link);
      ok = true;
    } catch {
      // Browsers reserve the clipboard for https: at home, over http, the selection is copied the old way.
      input.current?.select();
      ok = document.execCommand('copy');
    }
    if (!ok) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }
  return (
    <div className="flex flex-col items-center gap-4 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4 sm:flex-row sm:items-start">
      <QrCode text={link} label={tx('QR code of the invitation')} className="w-44 shrink-0" />
      <div className="w-full min-w-0 space-y-3">
        <div>
          <p className="font-semibold">{tx('The invitation for {0} is ready', name)}</p>
          <p className="text-sm text-zinc-400">{tx('Have the code scanned, or send the link. It works once, for 7 days, and will not be shown again.')}</p>
        </div>
        <input ref={input} readOnly value={link} onFocus={(e) => e.target.select()} aria-label={tx('Invitation link')} className={`${inputClass} font-mono text-xs`} />
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => void copy()}>{copied ? <Check className="size-4" /> : <Copy className="size-4" />}{copied ? tx('Copied') : tx('Copy the link')}</Button>
          {canShare && (
            <Button onClick={() => void navigator.share({ title: 'HubKeeper', text: tx('Join our Satisfactory game on HubKeeper'), url: link }).catch(() => {})}>
              <Share2 className="size-4" />{' '}{tx('Share')}</Button>
          )}
          <Button variant="ghost" onClick={onAnother}><UserPlus className="size-4" />{' '}{tx('Invite someone else')}</Button>
        </div>
        {isLocalOnly(link) ? (
          <p className="text-xs text-amber-300">{tx('This link only works on this computer. Open HubKeeper by the address of the machine that hosts it, then create the invitation again.')}</p>
        ) : (
          <p className="text-xs text-zinc-500">{tx('Your guest must be able to open {0}: same home network, or VPN.', new URL(link).host)}</p>
        )}
      </div>
    </div>
  );
}
