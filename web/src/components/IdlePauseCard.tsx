import { Factory, Moon, Save } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { describeError } from '../api/client';
import { useIdlePause, useSetIdlePause } from '../api/queries';
import { ErrorBanner } from './ErrorBanner';
import { useToast } from './Toasts';
import { Button, Card, Field, Spinner, inputClass } from './ui';
import { formatDate, formatRelative } from '../lib/format';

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
      toast.success(r.enabled ? `Pause automatique après ${r.effectiveDays} jour${r.effectiveDays > 1 ? 's' : ''} sans joueur` : 'Pause automatique différée désactivée');
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  const s = q.data;
  return (
    <Card title={<span className="inline-flex items-center gap-2"><Moon className="size-4" /> Pause automatique différée</span>}>
      <p className="mb-3 text-sm text-zinc-400">
        Le jeu ne sait mettre en pause qu’immédiatement. Ici, le backend surveille le serveur chaque minute : après le délai
        sans aucun joueur, il active la pause automatique du jeu ; dès qu’un joueur revient, il la désactive pour que
        l’usine continue de tourner en votre absence.
      </p>
      {q.isLoading && <Spinner />}
      {q.error && <ErrorBanner error={q.error} />}
      {s && (
        <>
          <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
            <Field label="Délai sans joueur (jours, 0 = désactivé)">
              <input type="number" inputMode="numeric" min={0} max={365} step={1} className={`${inputClass} w-32`} value={days} onChange={(e) => setDays(e.target.value)} />
            </Field>
            <Button type="submit" variant="primary" loading={set.isPending} disabled={days === '' || Number(days) === s.effectiveDays}>
              <Save className="size-4" /> Enregistrer
            </Button>
          </form>
          <dl className="mt-4 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
            <div className="rounded-lg bg-zinc-950/60 p-3">
              <dt className="text-xs text-zinc-500">Dernier joueur vu</dt>
              <dd className="font-medium">{s.lastSeenPlayersAt ? `${formatRelative(s.lastSeenPlayersAt)} · ${formatDate(s.lastSeenPlayersAt)}` : 'pas encore observé'}</dd>
            </div>
            <div className="rounded-lg bg-zinc-950/60 p-3">
              <dt className="text-xs text-zinc-500">État</dt>
              <dd className="font-medium">
                {!s.enabled && 'Désactivée'}
                {s.managedPause && s.pauseReason === 'inactivity' && <span className="text-amber-300">Partie en pause (usine à l’arrêt) {formatRelative(s.managedPauseAt)} · se lèvera au retour d’un joueur</span>}
                {s.enabled && s.managedPause && s.pauseReason !== 'inactivity' && <span className="text-amber-300">Pause activée {formatRelative(s.managedPauseAt)} · se lèvera au retour d’un joueur</span>}
                {s.enabled && !s.managedPause && s.pauseAt && <span>Pause prévue {formatRelative(s.pauseAt)} si personne ne revient</span>}
                {s.enabled && !s.managedPause && !s.pauseAt && 'En attente de la première observation'}
              </dd>
            </div>
          </dl>
          {s.lastError && <p className="mt-2 text-xs text-amber-300">Dernière erreur de surveillance : {s.lastError}</p>}
          <p className="mt-2 text-xs text-zinc-600">Dernier contrôle : {formatDate(s.lastCheckAt)}</p>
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
      toast.success(r.inactivity.enabled ? `Pause si l’usine s’arrête ${r.inactivity.minutes} min sans joueur` : 'Pause sur arrêt de l’usine désactivée');
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  const s = q.data;
  const dirty =
    s && (form.enabled !== s.inactivity.enabled || Number(form.minutes) !== s.inactivity.minutes || Number(form.thresholdPct) !== s.inactivity.thresholdPct);
  return (
    <Card title={<span className="inline-flex items-center gap-2"><Factory className="size-4" /> Pause si l’usine s’arrête (début de partie)</span>}>
      <p className="mb-3 text-sm text-zinc-400">
        Tant que l’usine n’est pas autonome, une panne la fige sans que personne ne s’en aperçoive. Si quasiment plus aucune machine
        ne produit pendant le délai choisi et qu’aucun joueur n’est connecté, la partie est mise en pause ; un joueur en jeu reçoit
        seulement une alerte. La pause se lève au retour d’un joueur. Nécessite le mod Ficsit Remote Monitoring. À couper quand
        l’usine tourne seule.
      </p>
      {q.isLoading && <Spinner />}
      {q.error && <ErrorBanner error={q.error} />}
      {s && (
        <>
          <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
            <label className="inline-flex min-h-10 items-center gap-2 text-sm">
              <input type="checkbox" className="size-5 accent-accent" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} /> Activée
            </label>
            <Field label="Délai (minutes)">
              <input type="number" inputMode="numeric" min={1} max={240} className={`${inputClass} w-24`} value={form.minutes} onChange={(e) => setForm({ ...form, minutes: e.target.value })} />
            </Field>
            <Field label="Seuil (% de machines en production)">
              <input type="number" inputMode="decimal" min={0} max={100} step={1} className={`${inputClass} w-24`} value={form.thresholdPct} onChange={(e) => setForm({ ...form, thresholdPct: e.target.value })} />
            </Field>
            <Button type="submit" variant="primary" loading={set.isPending} disabled={!dirty}>
              <Save className="size-4" /> Enregistrer
            </Button>
          </form>
          {s.inactivity.enabled && (
            <dl className="mt-4 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
              <div className="rounded-lg bg-zinc-950/60 p-3">
                <dt className="text-xs text-zinc-500">Usine</dt>
                <dd className="font-medium">
                  {s.activity
                    ? `${s.activity.producing} / ${s.activity.configured} machines en production (${s.activity.pct} %)`
                    : 'Pas de relevé du mod pour l’instant : aucune décision'}
                </dd>
              </div>
              <div className="rounded-lg bg-zinc-950/60 p-3">
                <dt className="text-xs text-zinc-500">État</dt>
                <dd className="font-medium">
                  {s.managedPause && s.pauseReason === 'inactivity' && <span className="text-amber-300">Partie en pause depuis {formatRelative(s.managedPauseAt).replace('il y a ', '')}</span>}
                  {!s.managedPause && !s.inactiveSince && <span className="text-emerald-300">L’usine tourne</span>}
                  {!s.managedPause && s.inactiveSince && (s.players ?? 0) > 0 && (
                    <span className="text-amber-300">À l’arrêt depuis {formatRelative(s.inactiveSince).replace('il y a ', '')} · joueur en jeu : alerte seulement</span>
                  )}
                  {!s.managedPause && s.inactiveSince && !(s.players ?? 0) && s.inactivityPauseAt && (
                    <span className="text-amber-300">À l’arrêt · pause {formatRelative(s.inactivityPauseAt)} si rien ne repart</span>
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
