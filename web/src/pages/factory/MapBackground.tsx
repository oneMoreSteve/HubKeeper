import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImageUp, RotateCcw, Save, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, describeError } from '../../api/client';
import { useToast } from '../../components/Toasts';
import { Button, Card, inputClass } from '../../components/ui';
import { useConfirm } from '../../hooks/useConfirm';

export interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}
export interface MapBackgroundMeta {
  source: 'upload' | 'frm' | null;
  bounds: Bounds;
  defaultBounds: Bounds;
  calibrated: boolean;
  url: string | null;
  frmAvailable: boolean;
  uploaded: boolean;
}

export function useMapBackground() {
  return useQuery({ queryKey: ['map-background'], queryFn: () => api<MapBackgroundMeta>('/api/factory/map-background/meta'), staleTime: 5 * 60_000 });
}

const SOURCE_LABEL = { upload: 'image importée', frm: 'carte fournie par le mod Ficsit Remote Monitoring installé sur le serveur' } as const;
const FIELDS: { key: keyof Bounds; label: string }[] = [
  { key: 'minX', label: 'Bord gauche (ouest), X' },
  { key: 'maxX', label: 'Bord droit (est), X' },
  { key: 'minY', label: 'Bord haut (nord), Y' },
  { key: 'maxY', label: 'Bord bas (sud), Y' },
];

/** Réglages du fond de carte (administrateur) : import d'une image et calibrage des bords. */
export function MapBackgroundSettings({ meta }: { meta: MapBackgroundMeta }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [form, setForm] = useState<Record<keyof Bounds, string>>({ minX: '', maxX: '', minY: '', maxY: '' });
  useEffect(() => {
    const b = meta.bounds;
    // Saisie en mètres (le jeu compte en centimètres).
    setForm({ minX: String(b.minX / 100), maxX: String(b.maxX / 100), minY: String(b.minY / 100), maxY: String(b.maxY / 100) });
  }, [meta.bounds]);
  const refresh = () => void qc.invalidateQueries({ queryKey: ['map-background'] });

  const upload = useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData();
      fd.append('file', file);
      return api('/api/factory/map-background', { method: 'POST', body: fd });
    },
    onSuccess: () => {
      toast.success('Fond de carte importé');
      refresh();
    },
    onError: (e) => toast.error(describeError(e)),
  });
  const setBounds = useMutation({
    mutationFn: (body: Bounds | { reset: true }) => api('/api/factory/map-background/bounds', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    onSuccess: () => {
      toast.success('Calibrage enregistré');
      refresh();
    },
    onError: (e) => toast.error(describeError(e)),
  });
  const remove = useMutation({
    mutationFn: () => api('/api/factory/map-background', { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Image importée supprimée');
      refresh();
    },
    onError: (e) => toast.error(describeError(e)),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const b = Object.fromEntries(FIELDS.map((f) => [f.key, Number(form[f.key].replace(',', '.')) * 100])) as unknown as Bounds;
    if (Object.values(b).some((n) => !Number.isFinite(n))) return toast.error('Valeurs invalides');
    setBounds.mutate(b);
  }

  return (
    <Card title={<span className="inline-flex items-center gap-2"><ImageUp className="size-4" /> Fond de carte</span>}>
      <p className="mb-3 text-sm text-zinc-400">
        {meta.source ? <>Source actuelle : {SOURCE_LABEL[meta.source]}.</> : <>Aucun fond pour l’instant.</>} Le portail ne contient aucune image du jeu :
        il utilise la carte que le mod Ficsit Remote Monitoring installe sur votre serveur, ou une image que vous importez
        (capture de votre carte en jeu, par exemple). Les bords de l’image doivent correspondre aux limites du monde ; ajustez-les
        ci-dessous si les repères sont décalés.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-zinc-700 px-3 text-sm hover:bg-zinc-800">
          <ImageUp className="size-4" /> {upload.isPending ? 'Import…' : 'Importer une image'}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/avif"
            className="sr-only"
            disabled={upload.isPending}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) upload.mutate(f);
              e.target.value = '';
            }}
          />
        </label>
        {meta.uploaded && (
          <Button
            variant="ghost"
            className="min-h-10"
            loading={remove.isPending}
            onClick={async () => {
              if (await confirm({ title: 'Supprimer l’image importée ?', message: meta.frmAvailable ? 'La carte du mod FRM reprendra sa place.' : 'La carte n’aura plus de fond.', confirmLabel: 'Supprimer', danger: true })) remove.mutate();
            }}
          >
            <Trash2 className="size-4" /> Supprimer l’import
          </Button>
        )}
      </div>
      <form onSubmit={submit} className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {FIELDS.map((f) => (
          <label key={f.key} className="block text-xs text-zinc-400">
            {f.label} (m)
            <input inputMode="decimal" className={`${inputClass} mt-1 w-full`} value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
          </label>
        ))}
        <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-4">
          <Button type="submit" variant="primary" loading={setBounds.isPending}>
            <Save className="size-4" /> Enregistrer le calibrage
          </Button>
          {meta.calibrated && (
            <Button type="button" variant="ghost" onClick={() => setBounds.mutate({ reset: true })}>
              <RotateCcw className="size-4" /> Valeurs par défaut
            </Button>
          )}
        </div>
      </form>
      {dialog}
    </Card>
  );
}
