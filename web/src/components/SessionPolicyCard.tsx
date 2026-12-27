import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Save } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, describeError } from '../api/client';
import { useToast } from './Toasts';
import { Button, Card, Field, inputClass } from './ui';
import { tx } from '../i18n';

/** Durée de « Rester connecté » (administrateur). */
export function SessionPolicyCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['auth-policy'], queryFn: () => api<{ rememberDays: number }>('/api/auth/policy') });
  const [days, setDays] = useState('');
  useEffect(() => {
    if (q.data) setDays(String(q.data.rememberDays));
  }, [q.data]);
  const save = useMutation({
    mutationFn: (rememberDays: number) => api<{ rememberDays: number }>('/api/auth/policy', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rememberDays }) }),
    onSuccess: (r) => {
      qc.setQueryData(['auth-policy'], r);
      toast.success(r.rememberDays ? tx('Stay signed in for {0} day(s)', r.rememberDays) : tx('“Stay signed in” disabled'));
    },
    onError: (e) => toast.error(describeError(e)),
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    const n = Number(days);
    if (!Number.isInteger(n) || n < 0 || n > 365) return toast.error(tx('Between 0 and 365 days'));
    save.mutate(n);
  }
  return (
    <Card title={<span className="inline-flex items-center gap-2"><KeyRound className="size-4" aria-hidden />{' '}{tx('Portal sign-in')}</span>}>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <Field label={tx('“Stay signed in” for (days)')}>
          <input type="number" inputMode="numeric" min={0} max={365} className={`${inputClass} w-28`} value={days} onChange={(e) => setDays(e.target.value)} />
        </Field>
        <Button type="submit" variant="primary" loading={save.isPending} disabled={!q.data || Number(days) === q.data.rememberDays}>
          <Save className="size-4" />{' '}{tx('Save')}</Button>
      </form>
      <p className="mt-3 text-sm text-zinc-400">{tx('Offers the “Stay signed in” box on the sign-in screen. 0 removes it: the session then ends when the browser closes. Sign-ins remain valid after a portal update.')}</p>
    </Card>
  );
}
