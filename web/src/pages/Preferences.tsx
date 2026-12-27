import { Bell, Compass, Map as MapIcon, Monitor, RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import { BellPrefs, FramePrefs, MapPrefs, PortalPrefs, ScopePref } from '../components/PrefSections';
import { useToast } from '../components/Toasts';
import { Button, Card } from '../components/ui';
import { useConfirm } from '../hooks/useConfirm';
import { usePrefs } from '../hooks/usePrefs';

const title = (icon: ReactNode, text: string) => <span className="inline-flex items-center gap-2">{icon} {text}</span>;

export function PreferencesPage() {
  const { own, reset } = usePrefs();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  async function onReset() {
    const ok = await confirm({
      title: 'Rétablir les réglages d’origine ?',
      message: own ? 'Cet écran reprendra les réglages de votre compte.' : 'Toutes vos préférences reviendront à leur valeur d’origine, sur tous vos appareils.',
      confirmLabel: 'Rétablir',
      danger: true,
    });
    if (!ok) return;
    reset();
    toast.success('Réglages rétablis');
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Mes préférences</h1>
          <p className="text-sm text-zinc-400">Elles ne changent que votre affichage : ni la partie, ni celui des autres.</p>
        </div>
        <Button variant="ghost" onClick={() => void onReset()}><RotateCcw className="size-4" /> Rétablir</Button>
      </div>
      <Card><ScopePref /></Card>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card title={title(<MapIcon className="size-4" aria-hidden />, 'Affichage de la carte')}><MapPrefs /></Card>
        <div className="space-y-4">
          <Card title={title(<Compass className="size-4" aria-hidden />, 'Flèches et cadrage')}><FramePrefs /></Card>
          <Card title={title(<Bell className="size-4" aria-hidden />, 'Notifications')}><BellPrefs /></Card>
          <Card title={title(<Monitor className="size-4" aria-hidden />, 'Portail')}><PortalPrefs /></Card>
        </div>
      </div>
      {dialog}
    </div>
  );
}
