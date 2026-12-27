import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Save } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, describeError } from '../api/client';
import { useToast } from './Toasts';
import { Button, Card, Field, inputClass } from './ui';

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
      toast.success(r.rememberDays ? `Connexion conservée ${r.rememberDays} jour(s)` : '« Rester connecté » désactivé');
    },
    onError: (e) => toast.error(describeError(e)),
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    const n = Number(days);
    if (!Number.isInteger(n) || n < 0 || n > 365) return toast.error('Entre 0 et 365 jours');
    save.mutate(n);
  }
  return (
    <Card title={<span className="inline-flex items-center gap-2"><KeyRound className="size-4" aria-hidden /> Connexion au portail</span>}>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <Field label="« Rester connecté » pendant (jours)">
          <input type="number" inputMode="numeric" min={0} max={365} className={`${inputClass} w-28`} value={days} onChange={(e) => setDays(e.target.value)} />
        </Field>
        <Button type="submit" variant="primary" loading={save.isPending} disabled={!q.data || Number(days) === q.data.rememberDays}>
          <Save className="size-4" /> Enregistrer
        </Button>
      </form>
      <p className="mt-3 text-sm text-zinc-400">
        Propose la case « Rester connecté » à l’écran de connexion. 0 la retire : la session s’arrête alors à la fermeture du navigateur.
        Les connexions restent valables après une mise à jour du portail.
      </p>
    </Card>
  );
}
