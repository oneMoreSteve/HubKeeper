import { useCallback, useRef, useState } from 'react';
import { ConfirmDialog, type ConfirmOptions } from '../components/ConfirmDialog';

/** `const { confirm, dialog } = useConfirm(); if (await confirm({...})) {...}` */
export function useConfirm() {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const [busy, setBusy] = useState(false);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const confirm = useCallback((opts: ConfirmOptions) => {
    setOptions(opts);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const finish = useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOptions(null);
    setBusy(false);
  }, []);

  const dialog = (
    <ConfirmDialog open={options !== null} options={options} busy={busy} onConfirm={() => finish(true)} onCancel={() => finish(false)} />
  );
  return { confirm, dialog, setBusy };
}
