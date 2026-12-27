import {
  Activity,
  Boxes,
  CalendarClock,
  ChartLine,
  Factory as FactoryIcon,
  Gauge,
  GitMerge,
  LayoutGrid,
  ListChecks,
  Map as MapIcon,
  Pickaxe,
  Route,
  Target,
  Users,
  Warehouse,
  Zap,
  type LucideIcon,
} from 'lucide-react';

export type FactoryViewKey =
  | 'overview'
  | 'power'
  | 'production'
  | 'wall'
  | 'history'
  | 'journal'
  | 'objectives'
  | 'stocks'
  | 'resources'
  | 'logistics'
  | 'map'
  | 'chains'
  | 'todo'
  | 'players'
  | 'factories';

export type FactorySectionKey = 'now' | 'map' | 'machines' | 'progress';

export interface FactorySectionDef {
  key: FactorySectionKey;
  label: string;
  icon: LucideIcon;
}

/** Quatre sections, chacune répond à une question qu'on se pose en jeu. */
export const FACTORY_SECTIONS: FactorySectionDef[] = [
  { key: 'map', label: 'Carte', icon: MapIcon },
  { key: 'now', label: 'Maintenant', icon: Gauge },
  { key: 'machines', label: 'Machines', icon: FactoryIcon },
  { key: 'progress', label: 'Progrès', icon: Target },
];

export interface FactoryViewDef {
  key: FactoryViewKey;
  /** Segment d'URL (/factory/<slug>). */
  slug: string;
  label: string;
  icon: LucideIcon;
  section: FactorySectionKey;
  /** Vue qui dépend du mod Ficsit Remote Monitoring. */
  needsFrm: boolean;
}

/** Les adresses restent celles d'avant : seuls les regroupements changent. La première vue d'une section est sa vue par défaut. */
export const FACTORY_VIEWS: FactoryViewDef[] = [
  { key: 'map', slug: 'carte', label: 'Carte', icon: MapIcon, section: 'map', needsFrm: true },
  { key: 'factories', slug: 'usines', label: 'Usines', icon: Warehouse, section: 'map', needsFrm: true },
  { key: 'logistics', slug: 'logistique', label: 'Logistique', icon: Route, section: 'map', needsFrm: true },
  { key: 'resources', slug: 'ressources', label: 'Ressources', icon: Pickaxe, section: 'map', needsFrm: true },
  { key: 'overview', slug: 'maintenant', label: 'Résumé', icon: Activity, section: 'now', needsFrm: true },
  { key: 'todo', slug: 'a-faire', label: 'À faire', icon: ListChecks, section: 'now', needsFrm: true },
  { key: 'players', slug: 'joueurs', label: 'Joueurs', icon: Users, section: 'now', needsFrm: true },
  { key: 'wall', slug: 'mur', label: 'Mur', icon: LayoutGrid, section: 'machines', needsFrm: true },
  { key: 'production', slug: 'production', label: 'Production', icon: FactoryIcon, section: 'machines', needsFrm: true },
  { key: 'chains', slug: 'chaines', label: 'Chaînes', icon: GitMerge, section: 'machines', needsFrm: true },
  { key: 'power', slug: 'energie', label: 'Énergie', icon: Zap, section: 'machines', needsFrm: true },
  { key: 'stocks', slug: 'stocks', label: 'Stocks', icon: Boxes, section: 'machines', needsFrm: true },
  { key: 'objectives', slug: 'objectifs', label: 'Objectifs', icon: Target, section: 'progress', needsFrm: true },
  { key: 'history', slug: 'historique', label: 'Historique', icon: ChartLine, section: 'progress', needsFrm: false },
  { key: 'journal', slug: 'journal', label: 'Journal', icon: CalendarClock, section: 'progress', needsFrm: false },
];

/** La page Compagnon s'ouvre sur la carte (/factory) ; chaque vue garde son adresse. */
export function viewBySlug(slug: string | undefined): FactoryViewDef {
  return FACTORY_VIEWS.find((v) => v.slug === slug) ?? FACTORY_VIEWS[0]!;
}

export const factoryPath = (v: FactoryViewDef) => (v.slug ? `/factory/${v.slug}` : '/factory');
export const sectionViews = (k: FactorySectionKey) => FACTORY_VIEWS.filter((v) => v.section === k);
