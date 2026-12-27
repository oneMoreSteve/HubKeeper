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
import { tx } from '../../i18n';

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
  { key: 'map', label: tx('Map'), icon: MapIcon },
  { key: 'now', label: tx('Now'), icon: Gauge },
  { key: 'machines', label: 'Machines', icon: FactoryIcon },
  { key: 'progress', label: tx('Progress#2'), icon: Target },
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
  { key: 'map', slug: 'map', label: tx('Map'), icon: MapIcon, section: 'map', needsFrm: true },
  { key: 'factories', slug: 'factories', label: tx('Factories'), icon: Warehouse, section: 'map', needsFrm: true },
  { key: 'logistics', slug: 'logistics', label: tx('Logistics'), icon: Route, section: 'map', needsFrm: true },
  { key: 'resources', slug: 'resources', label: tx('Resources'), icon: Pickaxe, section: 'map', needsFrm: true },
  { key: 'overview', slug: 'now', label: tx('Summary'), icon: Activity, section: 'now', needsFrm: true },
  { key: 'todo', slug: 'todo', label: tx('To do'), icon: ListChecks, section: 'now', needsFrm: true },
  { key: 'players', slug: 'players', label: tx('Players'), icon: Users, section: 'now', needsFrm: true },
  { key: 'wall', slug: 'wall', label: tx('Wall'), icon: LayoutGrid, section: 'machines', needsFrm: true },
  { key: 'production', slug: 'production', label: 'Production', icon: FactoryIcon, section: 'machines', needsFrm: true },
  { key: 'chains', slug: 'chains', label: tx('Chains'), icon: GitMerge, section: 'machines', needsFrm: true },
  { key: 'power', slug: 'power', label: tx('Power'), icon: Zap, section: 'machines', needsFrm: true },
  { key: 'stocks', slug: 'stocks', label: tx('Stocks'), icon: Boxes, section: 'machines', needsFrm: true },
  { key: 'objectives', slug: 'goals', label: tx('Goals'), icon: Target, section: 'progress', needsFrm: true },
  { key: 'history', slug: 'history', label: tx('History'), icon: ChartLine, section: 'progress', needsFrm: false },
  { key: 'journal', slug: 'log', label: tx('Log'), icon: CalendarClock, section: 'progress', needsFrm: false },
];

/** La page Compagnon s'ouvre sur la carte (/factory) ; chaque vue garde son adresse. */
/** Adresses des premières versions, encore dans des favoris. */
const OLD_SLUGS: Record<string, string> = { carte: 'map', usines: 'factories', logistique: 'logistics', ressources: 'resources', maintenant: 'now', 'a-faire': 'todo', joueurs: 'players', mur: 'wall', chaines: 'chains', energie: 'power', objectifs: 'goals', historique: 'history', journal: 'log' };
export function viewBySlug(slug: string | undefined): FactoryViewDef {
  return FACTORY_VIEWS.find((v) => v.slug === (OLD_SLUGS[slug ?? ''] ?? slug)) ?? FACTORY_VIEWS[0]!;
}

export const factoryPath = (v: FactoryViewDef) => (v.slug ? `/factory/${v.slug}` : '/factory');
export const sectionViews = (k: FactorySectionKey) => FACTORY_VIEWS.filter((v) => v.section === k);
