import { useId, type ReactNode } from 'react';
import { useFactoryOverview } from '../api/queries';
import { usePrefs } from '../hooks/usePrefs';
import { AUTO_KM_OPTS, BELL_OPTS, COLLECT_OPTS, DELAY_OPTS, HOME_OPTS, LANG_OPTS, JOURNAL_OPTS, LABELS, LAYER_OPTS, PLAN_OPTS, PURITY_OPTS, SCALES, START_OPTS, TEXT_OPTS, toggleIn } from '../lib/prefs';
import { useMe } from '../hooks/useMe';
import { tx } from '../i18n';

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
      <One label={tx('Icon size')} value={p.mapScale} options={SCALES} onPick={(mapScale) => set({ mapScale })} />
      <One label={tx('Labels under icons')} value={p.mapLabels} options={LABELS} onPick={(mapLabels) => set({ mapLabels })} />
      <Many label={tx('Layers')} hidden value={p.hideLayers} options={LAYER_OPTS} onChange={(hideLayers) => set({ hideLayers })} />
      <Many label={tx('Networks')} hint={tx('Pipes and rails are only visible when zoomed in.')} hidden value={p.hidePlan} options={PLAN_OPTS} onChange={(hidePlan) => set({ hidePlan })} />
      <Many label={tx('Free resource nodes')} hidden value={p.hidePurity} options={PURITY_OPTS} onChange={(hidePurity) => set({ hidePurity })} />
      <Many label={tx('Collectibles')} hidden value={p.hideCollect} options={COLLECT_OPTS} onChange={(hideCollect) => set({ hideCollect })} />
      <Toggle label={tx('Also show collected items')} on={p.mapTaken} onChange={(mapTaken) => set({ mapTaken })} />
      <Toggle label={tx('Group by zoom level')} hint={tx('From afar, one bubble per area instead of every machine.')} on={p.mapGroup} onChange={(mapGroup) => set({ mapGroup })} />
      <Toggle label={tx('Shared markers')} on={p.mapNotes} onChange={(mapNotes) => set({ mapNotes })} />
      <Toggle label={tx('Map background')} on={p.mapBg} onChange={(mapBg) => set({ mapBg })} />
      <Toggle label={tx('Legend expanded')} hint={tx('In full screen it always opens collapsed.')} on={p.mapLegend} onChange={(mapLegend) => set({ mapLegend })} />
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
      <Toggle label={tx('Arrows to players')} hint={tx('At the edge of the map when they are out of view.')} on={p.arrowPlayers} onChange={(arrowPlayers) => set({ arrowPlayers })} />
      <Toggle label={tx('Arrow to the HUB')} on={p.arrowHub} onChange={(arrowHub) => set({ arrowHub })} />
      <One label={tx('When the map opens')} value={p.mapStart} options={START_OPTS} onPick={(mapStart) => set({ mapStart })} />
      <One label={tx('Followed player')} value={p.player} options={[{ v: '', label: linked ? tx('My player ({0})', linked) : tx('Automatic') }, ...names.map((n) => ({ v: n, label: n }))]} onPick={(player) => set({ player })} />
      <One label={tx('Auto mode range')} hint={tx('Beyond that, a distant player is shown by an arrow.')} value={p.autoKm} options={AUTO_KM_OPTS} onPick={(autoKm) => set({ autoKm })} />
    </div>
  );
}

export function BellPrefs() {
  const { prefs: p, set } = usePrefs();
  return (
    <div className={list}>
      <Many label={tx('Faults reported in the bell')} hint={tx('All of them stay visible on the map.')} value={p.bellFaults} options={BELL_OPTS} onChange={(bellFaults) => set({ bellFaults })} />
      <One label={tx('Report a stop after')} hint={tx('A power cut, an empty generator or a derailed train is reported immediately.')} value={p.bellDelay} options={DELAY_OPTS} onPick={(bellDelay) => set({ bellDelay })} />
      <Many label={tx('Other events in the bell')} hidden value={p.hideJournal} options={JOURNAL_OPTS} onChange={(hideJournal) => set({ hideJournal })} />
      <Toggle label={tx('Blinking for stopped machines')} hint={tx('On the map. The color and badge remain.')} on={p.blink} onChange={(blink) => set({ blink })} />
    </div>
  );
}

export function PortalPrefs() {
  const { prefs: p, set } = usePrefs();
  return (
    <div className={list}>
      <One label={tx('Language')} hint={tx('Automatic follows your browser. The page reloads when the language changes.')} value={p.lang} options={LANG_OPTS} onPick={(lang) => set({ lang })} />
      <One label={tx('Text size')} value={p.textSize} options={TEXT_OPTS} onPick={(textSize) => set({ textSize })} />
      <One label={tx('Home page')} hint={tx('Shown when the portal opens.')} value={p.home} options={HOME_OPTS} onPick={(home) => set({ home })} />
      <Toggle label={tx('Menu collapsed')} hint={tx('On computers and tablets.')} on={p.navCollapsed} onChange={(navCollapsed) => set({ navCollapsed })} />
      <Toggle label={tx('Return to the map after a restart')} hint={tx('When the portal or the game restarts, the map reopens in full screen.')} on={p.relaunch} onChange={(relaunch) => set({ relaunch })} />
    </div>
  );
}

/** Les quelques réglages proposés par le guide de premier lancement. */
export function GuidePrefs() {
  const { prefs: p, set } = usePrefs();
  return (
    <div className={list}>
      <One label={tx('Language')} value={p.lang} options={LANG_OPTS} onPick={(lang) => set({ lang })} />
      <One label={tx('Text size')} value={p.textSize} options={TEXT_OPTS} onPick={(textSize) => set({ textSize })} />
      <One label={tx('Home page')} value={p.home} options={HOME_OPTS} onPick={(home) => set({ home })} />
      <Many label={tx('What the bell reports')} value={p.bellFaults} options={BELL_OPTS} onChange={(bellFaults) => set({ bellFaults })} />
    </div>
  );
}

/** Où s'enregistrent les changements : dans le compte, ou sur cet écran seulement. */
export function ScopePref() {
  const { own, setOwn } = usePrefs();
  return (
    <Toggle
      label={tx('Settings for this screen only')}
      hint={own ? tx('Your changes stay on this screen. Turning this off restores your account settings.') : tx('Your changes follow you on all your devices.')}
      on={own}
      onChange={setOwn}
    />
  );
}
