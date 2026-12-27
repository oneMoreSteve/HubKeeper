import { Bell, Compass, GraduationCap, Map as MapIcon, Monitor, RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import { BellPrefs, FramePrefs, MapPrefs, PortalPrefs, ScopePref } from '../components/PrefSections';
import { setWelcome } from '../lib/guide';
import { useQueryClient } from '@tanstack/react-query';
import { describeError } from '../api/client';
import { useToast } from '../components/Toasts';
import { Button, Card } from '../components/ui';
import { useConfirm } from '../hooks/useConfirm';
import { usePrefs } from '../hooks/usePrefs';
import { tx } from '../i18n';

const title = (icon: ReactNode, text: string) => <span className="inline-flex items-center gap-2">{icon} {text}</span>;

export function PreferencesPage() {
  const { own, reset } = usePrefs();
  const toast = useToast();
  const qc = useQueryClient();
  const { confirm, dialog } = useConfirm();
  async function onReset() {
    const ok = await confirm({
      title: tx('Restore the original settings?'),
      message: own ? tx('This screen will go back to your account settings.') : tx('All your preferences will return to their original values, on all your devices.'),
      confirmLabel: tx('Restore'),
      danger: true,
    });
    if (!ok) return;
    reset();
    toast.success(tx('Settings restored'));
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{tx('My preferences')}</h1>
          <p className="text-sm text-zinc-400">{tx('They only change what you see: not the game, nor what others see.')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
        <Button variant="ghost" onClick={() => void setWelcome(qc, true).catch((err: unknown) => toast.error(describeError(err)))}><GraduationCap className="size-4" />{' '}{tx('Show the guide again')}</Button>
        <Button variant="ghost" onClick={() => void onReset()}><RotateCcw className="size-4" />{' '}{tx('Restore')}</Button>
        </div>
      </div>
      <Card><ScopePref /></Card>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card title={title(<MapIcon className="size-4" aria-hidden />, tx('Map display'))}><MapPrefs /></Card>
        <div className="space-y-4">
          <Card title={title(<Compass className="size-4" aria-hidden />, tx('Arrows and view'))}><FramePrefs /></Card>
          <Card title={title(<Bell className="size-4" aria-hidden />, 'Notifications')}><BellPrefs /></Card>
          <Card title={title(<Monitor className="size-4" aria-hidden />, tx('Portal'))}><PortalPrefs /></Card>
        </div>
      </div>
      {dialog}
    </div>
  );
}
