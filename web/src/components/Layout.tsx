import { Archive, CircleUserRound, Container, Database, Factory, LayoutDashboard, LogOut, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Puzzle, Settings2, ShieldAlert, SlidersHorizontal, TerminalSquare, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useServerStatus } from '../api/queries';
import { ROLE_LABEL, portalName, useMe } from '../hooks/useMe';
import { FactoryAlertsBanner } from './FactoryAlertsBanner';
import { StatusBadge } from './StatusBadge';
import { LiveProvider } from '../hooks/useLive';
import { usePrefs } from '../hooks/usePrefs';
import { tx } from '../i18n';

const NAV = [
  { to: '/', label: tx('Dashboard'), short: tx('Home'), icon: LayoutDashboard, end: true },
  { to: '/factory', label: tx('Companion'), icon: Factory },
  { to: '/saves', label: tx('Saves'), icon: Database },
  { to: '/settings', label: tx('Settings'), icon: Settings2, adminOnly: true },
  { to: '/mods', label: 'Mods', icon: Puzzle },
  { to: '/backups', label: 'Backups', icon: Archive },
  { to: '/docker', label: 'Docker', icon: Container, adminOnly: true },
  { to: '/console', label: tx('Advanced'), icon: TerminalSquare, adminOnly: true },
  { to: '/preferences', label: tx('Preferences'), icon: SlidersHorizontal },
  { to: '/account', label: tx('Account'), icon: CircleUserRound },
];
const MOBILE_PRIMARY = 4;

export function Layout({ onLogout }: { onLogout: () => void }) {
  const status = useServerStatus();
  const me = useMe();
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const [hideWeak, setHideWeak] = useState(() => {
    try {
      return sessionStorage.getItem('sfadmin.hideWeak') === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => setMoreOpen(false), [location.pathname]);

  const isAdmin = me?.role === 'admin';
  const nav = NAV.filter((n) => !n.adminOnly || isAdmin);
  const brand = (
    <>
      HubKeeper <span className="text-accent">{portalName(me?.role)}</span>
    </>
  );

  // Colonne de menu repliable par un bouton (écrans tactiles : pas de geste de glissement), choix mémorisé.
  const { prefs, set } = usePrefs();
  const collapsed = prefs.navCollapsed;
  const toggleNav = () => set({ navCollapsed: !collapsed });
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-11 items-center gap-3 rounded-lg py-2 text-sm font-medium transition ${collapsed ? 'justify-center px-0' : 'px-3'} ${
      isActive ? 'bg-zinc-800 text-accent' : 'text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-100'
    }`;
  const primary = nav.slice(0, MOBILE_PRIMARY);
  const secondary = nav.slice(MOBILE_PRIMARY);
  const moreActive = secondary.some((n) => location.pathname.startsWith(n.to));

  return (
    <LiveProvider>
    <div className="flex min-h-full flex-col md:flex-row">
      <aside className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-zinc-800 bg-zinc-950 transition-[width] md:flex ${collapsed ? 'w-[4.5rem] p-2' : 'w-60 p-4'}`}>
        <div className={`mb-6 flex items-start gap-2 ${collapsed ? 'flex-col items-center' : 'justify-between px-2'}`}>
          {!collapsed && (
            <div className="flex min-w-0 items-start gap-2">
              <img src="/favicon.svg" alt="" className="mt-0.5 size-9 shrink-0" />
              <div className="min-w-0">
                <div className="font-bold leading-tight tracking-tight">{brand}</div>
                <div className="mt-1"><StatusBadge status={status.data?.status} /></div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={toggleNav}
            aria-expanded={!collapsed}
            aria-label={collapsed ? tx('Expand menu') : tx('Collapse menu')}
            title={collapsed ? tx('Expand menu') : tx('Collapse menu')}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-zinc-800 text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100"
          >
            {collapsed ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}
          </button>
        </div>
        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto" aria-label="Menu">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={linkClass} title={collapsed ? n.label : undefined} aria-label={collapsed ? n.label : undefined}>
              <n.icon className={collapsed ? 'size-5' : 'size-4'} aria-hidden /> {!collapsed && n.label}
            </NavLink>
          ))}
        </nav>
        {me && (
          <Link to="/account" title={collapsed ? tx('{0}’s account', me.displayName) : undefined} aria-label={collapsed ? tx('{0}’s account', me.displayName) : undefined} className={`mb-1 flex min-h-11 items-center gap-3 rounded-lg py-2 hover:bg-zinc-800/60 ${collapsed ? 'justify-center' : 'px-3'}`}>
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-sm font-semibold text-accent">
              {me.displayName.slice(0, 1).toUpperCase()}
            </span>
            {!collapsed && (
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-zinc-100">{me.displayName}</span>
                <span className="block text-xs text-zinc-500">{ROLE_LABEL[me.role]}</span>
              </span>
            )}
          </Link>
        )}
        <button onClick={onLogout} aria-label={collapsed ? tx('Sign out') : undefined} title={collapsed ? tx('Sign out') : undefined} className={`flex min-h-11 items-center gap-3 rounded-lg py-2 text-sm text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-100 ${collapsed ? 'justify-center' : 'px-3'}`}>
          <LogOut className={collapsed ? 'size-5' : 'size-4'} aria-hidden /> {!collapsed && tx('Sign out')}
        </button>
      </aside>

      <header className="flex items-center justify-between border-b border-zinc-800 bg-zinc-950 px-4 py-3 safe-top md:hidden">
        <div className="flex items-center gap-2 font-bold"><img src="/favicon.svg" alt="" className="size-7" /><span>{brand}</span></div>
        <div className="flex items-center gap-2">
          <StatusBadge status={status.data?.status} />
          {me && (
            <Link to="/account" aria-label={tx('{0}’s account', me.displayName)} className="flex size-8 items-center justify-center rounded-full bg-zinc-800 text-sm font-semibold text-accent">
              {me.displayName.slice(0, 1).toUpperCase()}
            </Link>
          )}
          <button onClick={onLogout} aria-label={tx('Sign out')} className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800">
            <LogOut className="size-4" />
          </button>
        </div>
      </header>

      <main className="min-w-0 flex-1 overflow-x-hidden p-4 pb-[calc(6rem+env(safe-area-inset-bottom))] md:p-6 md:pb-6">
        <div className={`mx-auto ${collapsed ? 'max-w-7xl' : 'max-w-5xl'}`}>
          {me?.weakPassword && !hideWeak && (
            <div role="alert" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-amber-500/40 bg-amber-950/40 p-3 text-sm text-amber-100">
              <ShieldAlert className="size-5 shrink-0 text-amber-300" aria-hidden />
              <span className="min-w-0 flex-1">
                <strong>{tx('Weak password.')}</strong>{' '}{tx('It is too simple to protect {0}.', me.role === 'admin' ? tx('the server administration') : tx('your account'))}</span>
              <Link to="/account" className="inline-flex min-h-10 items-center rounded-lg bg-amber-500/20 px-3 font-medium text-amber-100 hover:bg-amber-500/30">{tx('Change it')}</Link>
              <button
                type="button"
                onClick={() => {
                  setHideWeak(true);
                  try {
                    sessionStorage.setItem('sfadmin.hideWeak', '1');
                  } catch {
                    /* pour cette visite */
                  }
                }}
                className="inline-flex min-h-10 items-center rounded-lg px-3 font-medium text-amber-200/80 hover:bg-amber-500/10"
              >{tx('Later')}</button>
            </div>
          )}
          {/* Sur le Compagnon, les alertes sont déjà dans « À faire » : pas de bandeau en double. */}
          {!location.pathname.startsWith('/factory') && <FactoryAlertsBanner alerts={status.data?.factoryAlerts} />}
          <Outlet />
        </div>
      </main>

      {moreOpen && (
        <div className="fixed inset-0 z-40 bg-black/60 md:hidden" onClick={() => setMoreOpen(false)}>
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-zinc-800 bg-zinc-950 p-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="text-sm font-semibold text-zinc-400">{tx('More')}</span>
              <button onClick={() => setMoreOpen(false)} aria-label={tx('Close')} className="rounded-lg p-1 text-zinc-400">
                <X className="size-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {secondary.map((n) => (
                <NavLink key={n.to} to={n.to} className={({ isActive }) => `flex items-center gap-3 rounded-xl border border-zinc-800 px-3 py-3 text-sm font-medium ${isActive ? 'text-accent' : 'text-zinc-200'}`}>
                  <n.icon className="size-5" /> {n.label}
                </NavLink>
              ))}
            </div>
          </div>
        </div>
      )}

      <nav className="fixed inset-x-0 bottom-0 z-50 flex border-t border-zinc-800 bg-zinc-950/95 backdrop-blur safe-bottom md:hidden">
        {primary.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className={({ isActive }) => `flex min-w-0 flex-1 flex-col items-center gap-1 py-2 text-[0.6875rem] font-medium ${isActive && !moreOpen ? 'text-accent' : 'text-zinc-500'}`}
          >
            <n.icon className="size-5" /> <span className="max-w-full truncate px-0.5">{'short' in n ? n.short : n.label}</span>
          </NavLink>
        ))}
        {secondary.length > 0 && (
          <button
            type="button"
            onClick={() => setMoreOpen((o) => !o)}
            className={`flex flex-1 flex-col items-center gap-1 py-2 text-[0.6875rem] font-medium ${moreOpen || moreActive ? 'text-accent' : 'text-zinc-500'}`}
            aria-expanded={moreOpen}
          >
            <MoreHorizontal className="size-5" />{' '}{tx('More')}</button>
        )}
      </nav>
    </div>
    </LiveProvider>
  );
}
