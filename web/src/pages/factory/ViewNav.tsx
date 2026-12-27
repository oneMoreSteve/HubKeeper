import { NavLink } from 'react-router';
import { FACTORY_SECTIONS, factoryPath, sectionViews, viewBySlug, type FactoryViewDef } from './registry';
import { tx } from '../../i18n';

/**
 * Navigation de l'onglet Compagnon : quatre grandes sections (Maintenant, Carte, Machines, Progrès),
 * puis, si la section en a plusieurs, ses vues en onglets compacts.
 */
export function ViewNav({ current, below = false }: { current: FactoryViewDef; below?: boolean }) {
  const subs = sectionViews(current.section);
  // Sous la carte : seulement les trois autres sections (la carte est déjà affichée au-dessus).
  const sections = below ? FACTORY_SECTIONS.filter((s) => s.key !== current.section) : FACTORY_SECTIONS;
  const subsRow = subs.length > 1 && (
        <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <div className="flex w-max gap-1">
            {subs.map((v) => (
              <NavLink
                key={v.key}
                to={factoryPath(v)}
                end
                aria-current={v.key === current.key ? 'page' : undefined}
                className={`whitespace-nowrap rounded-full border px-3.5 py-2 text-sm font-medium ${
                  v.key === current.key ? 'border-accent bg-accent/10 text-accent' : 'border-zinc-800 text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {v.label}
              </NavLink>
            ))}
          </div>
        </div>
      );
  if (below) {
    // Sous la carte : une seule rangée — les autres vues de la section puis les trois autres sections.
    const items = [
      ...subs.filter((v) => v.key !== current.key).map((v) => ({ key: v.key, to: factoryPath(v), label: v.label, icon: v.icon })),
      ...sections.map((sec) => ({ key: sec.key, to: factoryPath(sectionViews(sec.key)[0]!), label: sec.label, icon: sec.icon })),
    ];
    return (
      <nav aria-label={tx('Other companion views')} className="grid gap-1 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-1" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map((it) => (
          <NavLink key={it.key} to={it.to} className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[0.6875rem] font-semibold text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 sm:flex-row sm:gap-2 sm:text-sm">
            <it.icon className="size-5 shrink-0" aria-hidden /> <span className="max-w-full truncate">{it.label}</span>
          </NavLink>
        ))}
      </nav>
    );
  }
  return (
    <nav aria-label={tx('Factory sections')} className="space-y-2">
      {below && subsRow}
      <div className={`grid ${below ? 'grid-cols-3' : 'grid-cols-4'} gap-1 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-1`}>
        {sections.map((s) => {
          const active = s.key === current.section;
          const first = sectionViews(s.key)[0]!;
          return (
            <NavLink
              key={s.key}
              to={factoryPath(first)}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-1 text-xs font-semibold transition sm:flex-row sm:gap-2 sm:text-sm ${
                active ? 'bg-zinc-800 text-accent' : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <s.icon className="size-5" aria-hidden /> {s.label}
            </NavLink>
          );
        })}
      </div>
      {!below && subsRow}
    </nav>
  );
}

export { viewBySlug };
