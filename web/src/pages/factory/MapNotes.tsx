import { Navigation, Radio, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, describeError, postJson } from '../../api/client';
import type { MapNote, NoteKind } from '../../api/types';
import { useToast } from '../../components/Toasts';
import { useConfirm } from '../../hooks/useConfirm';
import { useMe } from '../../hooks/useMe';
import { useMyPlayer } from '../../hooks/useMyPlayer';
import { Bearing } from './actions';
import { LOCALE, tx } from '../../i18n';

/** Apparence des repères : la couleur est toujours accompagnée d'un pictogramme et d'un libellé. */
export const NOTE_STYLE: Record<NoteKind, { label: string; glyph: string; color: string }> = {
  deposit: { label: tx('Node to exploit'), glyph: '⛏', color: '#34d399' },
  build: { label: tx('To build'), glyph: '🏗', color: '#fa9549' },
  danger: { label: 'Danger', glyph: '⚠', color: '#f87171' },
  info: { label: 'Info', glyph: 'ℹ', color: '#38bdf8' },
};
const KINDS = Object.keys(NOTE_STYLE) as NoteKind[];

export function useMapNotes() {
  return useQuery({ queryKey: ['map-notes'], queryFn: () => api<{ notes: MapNote[] }>('/api/factory/notes'), refetchInterval: 30_000 });
}

const sheet =
  'max-h-[75vh] w-full space-y-4 overflow-y-auto rounded-t-3xl border-t border-zinc-800 bg-zinc-900 p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] md:max-h-[80vh] md:max-w-sm md:rounded-3xl md:border md:shadow-2xl';
const backdrop = 'fixed inset-0 z-[60] flex flex-col justify-end bg-black/50 md:items-end md:justify-start md:bg-transparent md:p-6 md:pt-24';

function useEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
}

/** Saisie d'un nouveau repère à une position déjà choisie. */
export function NoteForm({ at, onClose }: { at: { x: number; y: number; z: number | null } | null; onClose: () => void }) {
  const [kind, setKind] = useState<NoteKind>('deposit');
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const qc = useQueryClient();
  const add = useMutation({
    mutationFn: (b: { kind: NoteKind; text: string; x: number; y: number; z: number | null }) => postJson('/api/factory/notes', b),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['map-notes'] }),
  });
  useEscape(Boolean(at), onClose);
  useEffect(() => {
    if (at) {
      setText('');
      input.current?.focus();
    }
  }, [at]);
  if (!at) return null;
  const save = async () => {
    const t = text.trim() || NOTE_STYLE[kind].label;
    try {
      await add.mutateAsync({ kind, text: t, ...at });
      toast.success(tx('Marker added for all players'));
      onClose();
    } catch (err) {
      toast.error(describeError(err));
    }
  };
  return (
    <div className={backdrop} onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label={tx('New marker')}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className={sheet}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">{tx('New marker')}</h2>
          <button type="button" onClick={onClose} aria-label={tx('Close')} className="inline-flex size-10 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800">
            <X className="size-5" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={tx('Marker type')}>
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={`flex min-h-12 items-center gap-2 rounded-xl border px-3 text-left text-sm font-semibold ${kind === k ? 'border-accent bg-accent/10 text-zinc-100' : 'border-zinc-700 text-zinc-400'}`}
            >
              <span className="text-lg" aria-hidden>
                {NOTE_STYLE[k].glyph}
              </span>
              {NOTE_STYLE[k].label}
            </button>
          ))}
        </div>
        <label className="block space-y-1.5">
          <span className="text-sm text-zinc-400">{tx('Text (optional, 120 characters)')}</span>
          <input ref={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={120} placeholder={NOTE_STYLE[kind].label} className="min-h-12 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-base" />
        </label>
        <button type="submit" disabled={add.isPending} className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-accent font-semibold text-zinc-950">{tx('Place the marker')}</button>
        <p className="text-xs text-zinc-500">{tx('Visible to all portal accounts. You can delete it later.')}</p>
      </form>
    </div>
  );
}

const when = (t: number) => new Date(t).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Fiche d'un repère : guidage, ping en jeu, suppression (auteur ou admin). */
export function NoteSheet({ note, onClose, onGuide }: { note: MapNote | null; onClose: () => void; onGuide: (n: MapNote) => void }) {
  const me = useMe();
  const player = useMyPlayer();
  const toast = useToast();
  const qc = useQueryClient();
  const { confirm, dialog } = useConfirm();
  const ping = useMutation({ mutationFn: (id: string) => postJson(`/api/factory/notes/${id}/ping`, {}) });
  const del = useMutation({
    mutationFn: (id: string) => api(`/api/factory/notes/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['map-notes'] }),
  });
  useEscape(Boolean(note), onClose);
  if (!note) return null;
  const st = NOTE_STYLE[note.kind];
  const canDelete = me && (me.username === note.author || me.role === 'admin');
  const doPing = async () => {
    try {
      await ping.mutateAsync(note.id);
      toast.success(tx('Ping sent: it appears in game for all players'));
    } catch (err) {
      toast.error(describeError(err));
    }
  };
  const doDelete = async () => {
    const ok = await confirm({ title: tx('Delete this marker?'), message: note.text, confirmLabel: tx('Delete'), danger: true });
    if (!ok) return;
    try {
      await del.mutateAsync(note.id);
      toast.success(tx('Marker deleted'));
      onClose();
    } catch (err) {
      toast.error(describeError(err));
    }
  };
  return (
    <div className={backdrop} onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={note.text} onClick={(e) => e.stopPropagation()} className={sheet}>
        <div className="mx-auto h-1 w-10 rounded-full bg-zinc-700 md:hidden" aria-hidden />
        <div className="flex items-start gap-3">
          <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-xl text-2xl" style={{ background: `${st.color}26` }} aria-hidden>
            {st.glyph}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{st.label}</div>
            <h2 className="text-lg font-bold leading-snug">{note.text}</h2>
            <div className="mt-1 text-sm text-zinc-400">{tx('by {0} · {1}', note.authorName, when(note.at))}</div>
          </div>
          <button type="button" onClick={onClose} aria-label={tx('Close')} className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800">
            <X className="size-5" />
          </button>
        </div>
        {player && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-accent/10 px-3 py-2 text-sm">
            <span className="text-zinc-300">{tx('From {0}', player.name)}</span>
            <Bearing it={{ location: { x: note.x, y: note.y }, bearing: null, distanceM: null }} />
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => onGuide(note)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-accent font-semibold text-zinc-950">
            <Navigation className="size-5" aria-hidden />{' '}{tx('Go there')}</button>
          <button type="button" onClick={() => void doPing()} disabled={ping.isPending} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-zinc-700 font-semibold hover:bg-zinc-800">
            <Radio className="size-5" aria-hidden />{' '}{tx('In-game ping')}</button>
        </div>
        {canDelete && (
          <button type="button" onClick={() => void doDelete()} disabled={del.isPending} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-red-300 hover:bg-red-500/10">
            <Trash2 className="size-4" aria-hidden />{' '}{tx('Delete the marker')}</button>
        )}
        <div className="text-xs text-zinc-500">
          x {Math.round(note.x / 100)} m · y {Math.round(note.y / 100)} m
        </div>
      </div>
      {dialog}
    </div>
  );
}
