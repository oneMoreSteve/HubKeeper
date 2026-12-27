import { Response as UndiciResponse } from 'undici';
import { describe, expect, it, vi } from 'vitest';
import { classifyMachine, toGeneratorView } from '../src/frm/normalize.js';
import { frmFactorySchema, frmGeneratorSchema } from '../src/frm/types.js';
import { AlertEngine, evaluateAlerts } from '../src/services/factoryAlerts.js';
import { FrmService } from '../src/services/frm.js';
import { Notifier, detectFormat } from '../src/services/notifier.js';
import { SatisfactoryApiError } from '../src/sfapi/errors.js';

const baseMachine = {
  ID: 'Build_ConstructorMk1_C_1',
  Name: 'Constructeur',
  ClassName: 'Build_ConstructorMk1_C',
  Recipe: 'Plaque de fer',
  production: [{ Name: 'Plaque de fer', ClassName: 'Desc_IronPlate_C', Amount: 20, CurrentProd: 20, MaxProd: 20, ProdPercent: 100 }],
  ingredients: [{ Name: 'Lingot de fer', ClassName: 'Desc_IronIngot_C', Amount: 30, CurrentConsumed: 30, MaxConsumed: 30, ConsPercent: 100 }],
  InputInventory: [{ Name: 'Lingot de fer', ClassName: 'Desc_IronIngot_C', Amount: 60, MaxAmount: 100 }],
  OutputInventory: [{ Name: 'Plaque de fer', ClassName: 'Desc_IronPlate_C', Amount: 10, MaxAmount: 200 }],
  IsConfigured: true,
  IsProducing: true,
  IsPaused: false,
  PowerInfo: { CircuitGroupID: 0, CircuitID: 0, FuseTriggered: false, PowerConsumed: 4, MaxPowerConsumed: 4 },
};
const machine = (over: Record<string, unknown>) => frmFactorySchema.parse({ ...baseMachine, ...over });

describe('classifyMachine', () => {
  it('machine saine : aucun problème, efficacité 100', () => {
    expect(classifyMachine(machine({}))).toEqual({ problems: [], efficiency: 100 });
  });
  it('détecte l’ingrédient manquant', () => {
    const m = machine({ IsProducing: false, InputInventory: [{ Name: 'Lingot de fer', ClassName: 'Desc_IronIngot_C', Amount: 0, MaxAmount: 100 }], production: [{ ...baseMachine.production[0], CurrentProd: 0, ProdPercent: 0 }] });
    expect(classifyMachine(m).problems).toEqual(['no_input']);
  });
  it('détecte la sortie pleine', () => {
    const m = machine({ IsProducing: false, OutputInventory: [{ Name: 'Plaque de fer', ClassName: 'Desc_IronPlate_C', Amount: 200, MaxAmount: 200 }], production: [{ ...baseMachine.production[0], ProdPercent: 0 }] });
    expect(classifyMachine(m).problems).toEqual(['output_full']);
  });
  it('détecte pause, fusible, non configurée et sous-régime', () => {
    expect(classifyMachine(machine({ IsPaused: true, IsProducing: false })).problems).toEqual(['paused']);
    expect(classifyMachine(machine({ IsProducing: false, PowerInfo: { ...baseMachine.PowerInfo, FuseTriggered: true } })).problems).toContain('no_power');
    expect(classifyMachine(machine({ IsConfigured: false, production: [], ingredients: [] })).problems).toEqual(['unconfigured']);
    expect(classifyMachine(machine({ production: [{ ...baseMachine.production[0], ProdPercent: 35 }] })).problems).toEqual(['slow']);
  });
  it('tolère des champs manquants ou mal typés', () => {
    const m = frmFactorySchema.parse({ ID: 'x', IsProducing: 'true', ManuSpeed: '150' });
    expect(m.IsProducing).toBe(true);
    expect(m.ManuSpeed).toBe(150);
    expect(classifyMachine(m).problems).toEqual([]);
  });
});

describe('evaluateAlerts / AlertEngine', () => {
  const gen = (over: Record<string, unknown>) =>
    toGeneratorView(frmGeneratorSchema.parse({ ID: 'g1', Name: 'Générateur à charbon', ClassName: 'Build_GeneratorCoal_C', CircuitID: 0, FuelAmount: 50, ...over }));
  const circuit = (over: Record<string, unknown>) => ({ groupId: 0, circuits: [0], production: 100, consumed: 100, capacity: 150, maxConsumed: 120, fuseTriggered: false, battery: null, ...over });

  it('lève fusible, batterie faible, déficit et carburant vide', () => {
    const alerts = evaluateAlerts(
      {
        circuits: [circuit({ fuseTriggered: true }), circuit({ groupId: 1, battery: { percent: 10, capacity: 100, differential: -5, timeEmpty: '00:20:00', timeFull: '00:00:00' } }), circuit({ groupId: 2, capacity: 100, maxConsumed: 130 })],
        generators: [gen({ FuelAmount: 0 }), gen({ ID: 'geo', ClassName: 'Build_GeneratorGeoThermal_C', FuelAmount: 0 })],
        machines: null,
      },
      '2026-12-12T20:00:00.000Z',
    );
    expect(alerts.map((a) => a.key).sort()).toEqual(['battery:1', 'deficit:2', 'fuel:g1', 'fuse:0']);
    expect(alerts.find((a) => a.key === 'fuse:0')!.level).toBe('critical');
  });

  it('produit les transitions levée / rétablie une seule fois et conserve la date d’apparition', () => {
    const e = new AlertEngine();
    const t1 = e.update({ circuits: [circuit({ fuseTriggered: true })], generators: [], machines: null }, '2026-12-12T20:00:00.000Z');
    expect(t1.map((t) => t.kind)).toEqual(['raised']);
    const t2 = e.update({ circuits: [circuit({ fuseTriggered: true })], generators: [], machines: null }, '2026-12-12T20:01:00.000Z');
    expect(t2).toEqual([]);
    expect(e.current()[0]!.since).toBe('2026-12-12T20:00:00.000Z');
    const t3 = e.update({ circuits: [circuit({})], generators: [], machines: null }, '2026-12-12T20:02:00.000Z');
    expect(t3.map((t) => t.kind)).toEqual(['resolved']);
    expect(e.current()).toEqual([]);
    expect(e.history()).toHaveLength(2);
  });
});

describe('Notifier', () => {
  it('détecte le format et construit les requêtes Discord / ntfy / JSON', () => {
    expect(detectFormat('https://discord.com/api/webhooks/1/abc')).toBe('discord');
    expect(detectFormat('https://ntfy.sh/mon-usine')).toBe('ntfy');
    expect(detectFormat('https://exemple.local/hook')).toBe('json');
    const n = { title: 'T', message: 'M', level: 'critical' as const, at: 'now' };
    const d = new Notifier({ webhookUrl: 'https://discord.com/api/webhooks/1/abc' }).buildRequest(n);
    expect(JSON.parse(d.body).content).toContain('**T**');
    const t = new Notifier({ webhookUrl: 'https://ntfy.sh/x' }).buildRequest(n);
    expect(t.headers.Priority).toBe('5');
    expect(t.body).toBe('M');
  });
  it('envoie via fetch et tolère les échecs', async () => {
    const calls: string[] = [];
    const ok = new Notifier({ webhookUrl: 'https://exemple.local/hook', fetchImpl: (async (u: string) => { calls.push(u); return new UndiciResponse(null, { status: 204 }); }) as never });
    expect(await ok.send({ title: 'a', message: 'b', level: 'info', at: 'now' })).toBe(true);
    expect(calls).toEqual(['https://exemple.local/hook']);
    const ko = new Notifier({ webhookUrl: 'https://exemple.local/hook', fetchImpl: (async () => { throw new Error('down'); }) as never });
    expect(await ko.send({ title: 'a', message: 'b', level: 'info', at: 'now' })).toBe(false);
    expect(new Notifier({}).enabled).toBe(false);
  });
});

describe('FrmService', () => {
  function fakeClient(responses: Record<string, unknown | (() => unknown)>) {
    const calls: { endpoint: string; data?: unknown; token?: string }[] = [];
    return {
      calls,
      client: {
        frm: async (endpoint: string, data?: Record<string, unknown>, token?: string) => {
          calls.push({ endpoint, data, token });
          const r = responses[endpoint];
          if (r === undefined) throw new SatisfactoryApiError('unknown_function', 'Unknown function', 404);
          return typeof r === 'function' ? (r as () => unknown)() : r;
        },
      },
    };
  }

  it('agrège les instantanés et expose les alertes', async () => {
    const sent: string[] = [];
    const notifier = new Notifier({ webhookUrl: 'https://exemple.local/hook', fetchImpl: (async (_u: string, init: { body: string }) => { sent.push(JSON.parse(init.body).title); return new UndiciResponse(null, { status: 200 }); }) as never });
    const f = fakeClient({
      getPower: [{ CircuitGroupID: 0, FuseTriggered: true, PowerCapacity: 10 }],
      getGenerators: [],
      getFactory: [baseMachine],
      getProdStats: [{ Name: 'Plaque', CurrentProd: 10, CurrentConsumed: 4 }],
      getSwitches: [{ ID: 's1', Name: 'Ligne', ClassName: 'Build_PowerSwitch_C', IsOn: true }],
      getSessionInfo: [{ SessionName: 'Usine', PassedDays: 3 }],
      getPlayer: [{ ID: 'p1', Name: 'Alex', Online: true, PlayerHP: 100 }],
      setEnabled: () => [{ ID: 'Build_ConstructorMk1_C_1', Status: false }],
    });
    const svc = new FrmService({ client: f.client, enabled: true, token: 'frm-token', notifier });
    await svc.pollAll();
    const o = svc.overview();
    expect(o.availability).toBe('available');
    expect(o.power!.data[0]!.fuseTriggered).toBe(true);
    expect(o.machines!.data.total).toBe(1);
    expect(o.production!.data[0]!.net).toBe(6);
    expect(o.players!.data[0]!.name).toBe('Alex');
    expect(o.session!.data.SessionName).toBe('Usine');
    expect(o.alerts.map((a) => a.key)).toEqual(['fuse:0']);
    await new Promise((r) => setTimeout(r, 5));
    expect(sent).toEqual(['Fusible grillé — réseau 0']);
    await svc.setMachineEnabled('Build_ConstructorMk1_C_1', false);
    const call = f.calls.find((c) => c.endpoint === 'setEnabled')!;
    expect(call.data).toEqual({ ID: 'Build_ConstructorMk1_C_1', status: false });
    expect(call.token).toBe('frm-token');
  });

  it('signale un mod absent sans planter', async () => {
    const f = fakeClient({});
    const svc = new FrmService({ client: f.client, enabled: true });
    await svc.pollAll();
    const o = svc.overview();
    expect(o.availability).toBe('unavailable');
    expect(o.reason).toMatch(/pas installé/);
  });

  it('passe en direct quand un joueur est en ligne, puis revient au rythme lent', async () => {
    vi.useFakeTimers();
    try {
      let online = false;
      const f = fakeClient({
        getPower: [],
        getGenerators: [],
        getFactory: [baseMachine],
        getPlayer: () => [{ ID: 'p1', Name: 'Alex', Online: online, PlayerHP: 100 }],
      });
      const svc = new FrmService({ client: f.client, enabled: true, powerPollMs: 15_000, factoryPollMs: 60_000, playersPollMs: 30_000, livePowerPollMs: 3_000, liveFactoryPollMs: 5_000, livePlayersPollMs: 5_000 });
      const topics: string[] = [];
      svc.subscribe((t) => topics.push(t));
      svc.start();
      await vi.advanceTimersByTimeAsync(10);
      expect(svc.overview().live).toMatchObject({ active: false, powerS: 15, factoryS: 60 });
      const factoryCalls = () => f.calls.filter((c) => c.endpoint === 'getFactory').length;
      const before = factoryCalls();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(factoryCalls()).toBe(before); // rythme lent : pas de nouveau relevé usine en 20 s
      online = true;
      await vi.advanceTimersByTimeAsync(10_000 + 10); // le relevé joueurs (30 s) détecte le joueur
      expect(svc.isLive).toBe(true);
      const atLive = factoryCalls();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(factoryCalls() - atLive).toBeGreaterThanOrEqual(2); // toutes les 5 s
      expect(topics).toContain('factory');
      online = false;
      await vi.advanceTimersByTimeAsync(5_000 + 10);
      expect(svc.isLive).toBe(false);
      const atSlow = factoryCalls();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(factoryCalls()).toBe(atSlow);
      svc.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('lit les positions des joueurs pour la carte en direct sans diffusion générale', async () => {
    const f = fakeClient({ getPlayer: [{ ID: 'p1', Name: 'Alex', Online: true, PlayerHP: 100, location: { x: 10, y: 20, z: 0 } }] });
    const svc = new FrmService({ client: f.client, enabled: true });
    const topics: string[] = [];
    svc.subscribe((t) => topics.push(t));
    const r = await svc.readPlayersLive();
    expect(r!.data[0]).toMatchObject({ name: 'Alex', online: true, location: { x: 10, y: 20 } });
    expect(topics).toEqual([]);
    expect(svc.overview().players!.data[0]!.name).toBe('Alex');
  });

  it('reste désactivé sans FRM_ENABLED', () => {
    const svc = new FrmService({ client: fakeClient({}).client, enabled: false });
    expect(svc.overview().availability).toBe('disabled');
  });
});
