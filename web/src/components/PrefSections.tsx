import { useId, type ReactNode } from 'react';
import { useFactoryOverview } from '../api/queries';
import { usePrefs } from '../hooks/usePrefs';
import { AUTO_KM_OPTS, BELL_OPTS, COLLECT_OPTS, DELAY_OPTS, HOME_OPTS, JOURNAL_OPTS, LABELS, LAYER_OPTS, PLAN_OPTS, PURITY_OPTS, SCALES, START_OPTS, TEXT_OPTS, toggleIn } from '../lib/prefs';
import { useMe } from '../hooks/useMe';

const chip = (on: boolean) => `min-h-10 rounded-full border px-3.5 py-1.5 text-sm ${on ? 'border-accent bg-accent/10 font-semibold text-accent' : 'border-zinc-700 text-zinc-400 hover:bg-zinc-800'}`;

function Row({ label, hint, children }: { label: string; hint?: ReactNode; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-1.5 py-3">
      <div id={id} className="text-sm font-semibold text-zinc-200">{label}</div>
      {children(id)}
      {hint && <p className="text-xs text-zinc-500">{hint}</p>}
    </div>
  );
}
/** Un seul choix possible. */
function One<T extends string | number>({ label, hint, value, options, onPick }: { label: string; hint?: ReactNode; value: T; options: { v: T; label: string }[]; onPick: (v: T) => void }) {
  return (
    <Row label={label} hint={hint}>
      {(id) => (
        <div role="radiogroup" aria-labelledby={id} className="flex flex-wrap gap-1.5">
          {options.map((o) => (
            <button key={o.v} type="button" role="radio" aria-checked={o.v === value} onClick={() => onPick(o.v)} className={chip(o.v === value)}>{o.label}</button>
          ))}
        </div>
      )}
    </Row>
  );
}
/** Plusieurs choix ; `hidden` : la liste enregistrée est celle des éléments masqués. */
function Many({ label, hint, value, options, hidden = false, onChange }: { label: string; hint?: ReactNode; value: string[]; options: { v: string; label: string }[]; hidden?: boolean; onChange: (v: string[]) => void }) {
  return (
    <Row label={label} hint={hint}>
      {(id) => (
        <div role="group" aria-labelledby={id} className="flex flex-wrap gap-1.5">
          {options.map((o) => {
            const on = value.includes(o.v) !== hidden;
            return <button key={o.v} type="button" aria-pressed={on} onClick={() => onChange(toggleIn(value, o.v))} className={chip(on)}>{o.label}</button>;
          })}
        </div>
      )}
    </Row>
  );
}
function Toggle({ label, hint, on, onChange }: { label: string; hint?: ReactNode; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex min-h-12 w-full items-center gap-3 py-2 text-left">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-zinc-200">{label}</span>
        {hint && <span className="block text-xs text-zinc-500">{hint}</span>}
      </span>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? 'bg-accent' : 'bg-zinc-700'}`} aria-hidden>
        <span className={`absolute top-0.5 size-5 rounded-full bg-white transition-[left] ${on ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
    </button>
  );
}
const list = 'divide-y divide-zinc-800';

export function MapPrefs() {
  const { prefs: p, set } = usePrefs();
  return (
    <div className={list}>
      <One label="Taille des icônes" value={p.mapScale} options={SCALES} onPick={(mapScale) => set({ mapScale })} />
      <One label="Titres sous les icônes" value={p.mapLabels} options={LABELS} onPick={(mapLabels) => set({ mapLabels })} />
      <Many label="Calques" hidden value={p.hideLayers} options={LAYER_OPTS} onChange={(hideLayers) => set({ hideLayers })} />
      <Many label="Réseaux" hint="Les tuyaux et rails se voient seulement en zoomant." hidden value={p.hidePlan} options={PLAN_OPTS} onChange={(hidePlan) => set({ hidePlan })} />
      <Many label="Gisements libres" hidden value={p.hidePurity} options={PURITY_OPTS} onChange={(hidePurity) => set({ hidePurity })} />
      <Many label="Objets à collecter" hidden value={p.hideCollect} options={COLLECT_OPTS} onChange={(hideCollect) => set({ hideCollect })} />
      <Toggle label="Voir aussi les objets ramassés" on={p.mapTaken} onChange={(mapTaken) => set({ mapTaken })} />
      <Toggle label="Regrouper selon le zoom" hint="De loin, une bulle par zone au lieu de chaque machine." on={p.mapGroup} onChange={(mapGroup) => set({ mapGroup })} />
      <Toggle label="Repères partagés" on={p.mapNotes} onChange={(mapNotes) => set({ mapNotes })} />
      <Toggle label="Fond de carte" on={p.mapBg} onChange={(mapBg) => set({ mapBg })} />
      <Toggle label="Légende dépliée" hint="En plein écran, elle s’ouvre toujours repliée." on={p.mapLegend} onChange={(mapLegend) => set({ mapLegend })} />
    </div>
  );
}

export function FramePrefs() {
  const { prefs: p, set } = usePrefs();
  const linked = useMe()?.playerName;
  const known = (useFactoryOverview().data?.players?.data ?? []).map((x) => x.name);
  const names = [...new Set([...known, ...(p.player ? [p.player] : [])])].sort((a, b) => a.localeCompare(b));
  return (
    <div className={list}>
      <Toggle label="Flèches vers les joueurs" hint="Au bord de la carte quand ils sont hors champ." on={p.arrowPlayers} onChange={(arrowPlayers) => set({ arrowPlayers })} />
      <Toggle label="Flèche vers le HUB" on={p.arrowHub} onChange={(arrowHub) => set({ arrowHub })} />
      <One label="À l’ouverture de la carte" value={p.mapStart} options={START_OPTS} onPick={(mapStart) => set({ mapStart })} />
      <One label="Joueur suivi" value={p.player} options={[{ v: '', label: linked ? `Mon joueur (${linked})` : 'Automatique' }, ...names.map((n) => ({ v: n, label: n }))]} onPick={(player) => set({ player })} />
      <One label="Portée du mode Auto" hint="Au-delà, un joueur éloigné est indiqué par une flèche." value={p.autoKm} options={AUTO_KM_OPTS} onPick={(autoKm) => set({ autoKm })} />
    </div>
  );
}

export function BellPrefs() {
  const { prefs: p, set } = usePrefs();
  return (
    <div className={list}>
      <Many label="Défauts signalés dans la cloche" hint="Tous restent visibles sur la carte." value={p.bellFaults} options={BELL_OPTS} onChange={(bellFaults) => set({ bellFaults })} />
      <One label="Signaler un arrêt après" hint="Une coupure de courant, un générateur à sec ou un train déraillé sont signalés tout de suite." value={p.bellDelay} options={DELAY_OPTS} onPick={(bellDelay) => set({ bellDelay })} />
      <Many label="Autres événements dans la cloche" hidden value={p.hideJournal} options={JOURNAL_OPTS} onChange={(hideJournal) => set({ hideJournal })} />
      <Toggle label="Clignotement des arrêts" hint="Sur la carte. La couleur et la pastille restent." on={p.blink} onChange={(blink) => set({ blink })} />
    </div>
  );
}

export function PortalPrefs() {
  const { prefs: p, set } = usePrefs();
  return (
    <div className={list}>
      <One label="Taille du texte" value={p.textSize} options={TEXT_OPTS} onPick={(textSize) => set({ textSize })} />
      <One label="Page d’accueil" hint="Affichée à l’ouverture du portail." value={p.home} options={HOME_OPTS} onPick={(home) => set({ home })} />
      <Toggle label="Menu replié" hint="Sur ordinateur et tablette." on={p.navCollapsed} onChange={(navCollapsed) => set({ navCollapsed })} />
      <Toggle label="Revenir à la carte après un démarrage" hint="Quand le portail ou le jeu redémarre, la carte se relance en plein écran." on={p.relaunch} onChange={(relaunch) => set({ relaunch })} />
    </div>
  );
}

/** Où s'enregistrent les changements : dans le compte, ou sur cet écran seulement. */
export function ScopePref() {
  const { own, setOwn } = usePrefs();
  return (
    <Toggle
      label="Réglages propres à cet écran"
      hint={own ? 'Vos changements restent sur cet écran. Désactiver reprend les réglages du compte.' : 'Vos changements vous suivent sur tous vos appareils.'}
      on={own}
      onChange={setOwn}
    />
  );
}
