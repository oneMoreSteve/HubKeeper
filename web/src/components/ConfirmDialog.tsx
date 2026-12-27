import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from './ui';
import { tx } from '../i18n';

export interface ConfirmOptions {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}

export function ConfirmDialog({
  open,
  options,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  options: ConfirmOptions | null;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
      className="m-auto w-[min(92vw,28rem)] rounded-xl border border-zinc-700 bg-zinc-900 p-0 text-zinc-100 shadow-2xl"
    >
      {options && (
        <div className="p-5">
          <h3 className="text-lg font-semibold">{options.title}</h3>
          <div className="mt-2 text-sm text-zinc-300">{options.message}</div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={onCancel} disabled={busy}>{tx('Cancel')}</Button>
            <Button variant={options.danger ? 'danger' : 'primary'} onClick={onConfirm} loading={busy} autoFocus>
              {options.confirmLabel ?? tx('Confirm')}
            </Button>
          </div>
        </div>
      )}
    </dialog>
  );
}
