import { describe, expect, it } from 'vitest';
import type { MapPoint } from '../src/api/types';
import { faultGroups, worstFault } from '../src/lib/faults';
import { addNotif, dismiss, syncFaults, type Notif } from '../src/lib/notifModel';

let n = 0;
const pt = (o: Partial<MapPoint>): MapPoint => ({ id: `m${++n}`, k: 'machine', x: 1, y: 2, s: 'bad', n: 'Fonderie', ...o });

describe('regroupement des défauts', () => {
  it('un réseau coupé donne une seule ligne, avec le générateur à sec comme cause', () => {
    const g = faultGroups([pt({ pr: ['no_power'], g: 3 }), pt({ pr: ['no_power'], g: 3 }), pt({ pr: ['no_power'], g: 3, n: 'Foreuse' }), pt({ k: 'generator', n: 'Brûleur', pr: ['no_fuel'], g: 3 })]);
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ key: 'power:3', level: 'critical', title: 'Réseau 3 sans courant', detail: 'Brûleur sans carburant. 3 machines arrêtées : 2 × Fonderie, Foreuse' });
    expect(g[0]!.spots).toHaveLength(4);
  });
  it('un ingrédient manquant = une ligne ; sous-alimentation et sortie pleine n’en font pas', () => {
    const g = faultGroups([pt({ pr: ['no_input'], q: ['Fer'] }), pt({ pr: ['no_input'], q: ['Fer'] }), pt({ pr: ['slow'], q: ['Vis'] }), pt({ pr: ['output_full'] }), pt({})]);
    expect(g.map((x) => [x.title, x.detail])).toEqual([['Arrêt : plus de Fer', '2 × Fonderie']]);
  });
  it('défaut le plus grave d’un groupe', () => {
    expect(worstFault([pt({ pr: ['output_full'] }), pt({ pr: ['slow'] }), pt({})])).toBe('slow');
    expect(worstFault([pt({ pr: ['slow'] }), pt({ pr: ['no_power'] })])).toBe('no_power');
    expect(worstFault([pt({})])).toBeNull();
  });
});

describe('cloche', () => {
  const cut = (k: number) => faultGroups(Array.from({ length: k }, () => pt({ pr: ['no_power'], g: 3 })));
  it('suit un défaut sur une seule ligne : silencieux tant qu’il dure, réglé, puis rouvert', () => {
    let l: Notif[] = syncFaults([], cut(2), 1, false);
    expect(l).toMatchObject([{ key: 'power:3', read: false, count: 1 }]);
    l = l.map((x) => ({ ...x, read: true }));
    expect(syncFaults(l, cut(2), 2, false)).toBe(l);
    l = syncFaults(l, cut(5), 3, false);
    expect(l).toMatchObject([{ read: true, count: 1, detail: '5 machines arrêtées : 5 × Fonderie' }]);
    l = syncFaults(l, [], 4, false);
    expect(l).toMatchObject([{ settled: true }]);
    l = syncFaults(l, cut(1), 5, false);
    expect(l).toMatchObject([{ settled: false, read: false, count: 2, at: 5 }]);
  });
  it('défauts déjà présents à l’ouverture : listés mais déjà lus', () => {
    expect(syncFaults([], cut(1), 1, true)).toMatchObject([{ read: true }]);
  });
  it('un défaut effacé ne revient pas tant qu’il dure', () => {
    let l = dismiss(syncFaults([], cut(1), 1, false));
    expect(l).toMatchObject([{ hidden: true }]);
    l = syncFaults(l, cut(3), 2, false);
    expect(l).toMatchObject([{ hidden: true }]);
    l = syncFaults(l, [], 3, false);
    expect(l).toEqual([]);
    expect(syncFaults(l, cut(1), 4, false)[0]).toMatchObject({ read: false });
  });
  it('alertes du journal : répétitions regroupées, « Rétabli » clôt la ligne', () => {
    let l = addNotif([], { level: 'warning', title: 'Batteries à 19 % — réseau 2' }, 'a', 1);
    l = addNotif(l, { level: 'warning', title: 'Batteries à 12 % — réseau 2' }, 'b', 2);
    expect(l).toMatchObject([{ id: 'a', count: 2, title: 'Batteries à 12 % — réseau 2' }]);
    l = addNotif(l, { level: 'success', title: 'Rétabli : Batteries à 19 % — réseau 2' }, 'c', 3);
    expect(l).toMatchObject([{ settled: true }]);
    expect(addNotif([], { level: 'success', title: 'Rétabli : inconnu' }, 'd', 4)).toEqual([]);
  });
});
