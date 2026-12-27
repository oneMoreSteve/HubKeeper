import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { errorBody } from '../errors.js';
import type { FrmService } from '../services/frm.js';
import type { HistoryService } from '../services/history.js';
import { buildObjectives } from '../frm/objectives.js';
import { cloudItemSchema, elevatorSchema, hubSchema, itemAmountSchema, schematicSchema, storageSchema, extractorSchema, resourceNodeSchema, trainSchema, trainStationSchema, droneSchema, droneStationSchema, vehicleSchema, truckStationSchema , locOf } from '../frm/schemas.js';
import { buildLogistics } from '../frm/logistics.js';
import { WORLD, buildMapPoints } from '../frm/map.js';
import { buildPlan, planSchema } from '../frm/plan.js';
import { buildChains } from '../frm/chains.js';
import { buildResources } from '../frm/resources.js';
import { buildStocks } from '../frm/stocks.js';
import { buildTodo } from '../frm/todo.js';
import { buildPlayerCards } from '../frm/players.js';
import { buildFactories, findBottlenecks } from '../frm/factories.js';
import type { FactoryNamesStore } from '../services/factoryNames.js';
import { KIND_ICON, KIND_LABEL, collectibleSchema, dropPodSchema, podVerdict, type CollectiblesStore } from '../services/collectibles.js';

const enabledBody = z.object({ enabled: z.boolean() });
const switchBody = z.object({ status: z.boolean().optional(), priority: z.number().int().min(0).max(8).optional(), name: z.string().max(64).optional() }).refine((b) => b.status !== undefined || b.priority !== undefined || b.name !== undefined, 'Rien à modifier');
const chatBody = z.object({ message: z.string().trim().min(1).max(200) });
const idParam = z.string().min(1).max(200);

export default async function factoryRoutes(app: FastifyInstance, opts: { frm: FrmService; history?: HistoryService; collectibles?: CollectiblesStore; factoryNames?: FactoryNamesStore }) {
  const { frm, history, collectibles, factoryNames } = opts;
  app.addHook('preHandler', app.requireAuth);

  const disabled = () => errorBody('frm_disabled', 'Intégration Ficsit Remote Monitoring désactivée (FRM_ENABLED)', 503, 'backend');

  app.get('/overview', async () => frm.overview());

  /** Vues à la demande : rien n'est lu dans le jeu tant que personne ne les ouvre. */
  const onDemand = <T>(handler: (req: FastifyRequest) => Promise<T>) => async (req: FastifyRequest, reply: import('fastify').FastifyReply) => {
    if (!frm.enabled) return reply.code(503).send(disabled());
    return handler(req);
  };

  app.get(
    '/objectives',
    onDemand(async () => {
      const [hub, schematics, elevator, depot, world] = await Promise.all([
        frm.fetchCached('getHUBTerminal', hubSchema, 30_000),
        frm.fetchCached('getSchematics', schematicSchema, 5 * 60_000),
        frm.fetchCached('getSpaceElevator', elevatorSchema, 60_000),
        frm.fetchCached('getCloudInv', cloudItemSchema, 30_000),
        frm.fetchCached('getWorldInv', itemAmountSchema, 60_000),
      ]);
      return { at: hub.at, ...buildObjectives({ hub: hub.data, schematics: schematics.data, elevator: elevator.data, depot: depot.data, world: world.data }) };
    }),
  );

  app.get(
    '/stocks',
    onDemand(async () => {
      const [storage, depot] = await Promise.all([frm.fetchCached('getStorageInv', storageSchema, 60_000), frm.fetchCached('getCloudInv', cloudItemSchema, 30_000)]);
      return { at: storage.at, ...buildStocks(storage.data, depot.data) };
    }),
  );

  app.get(
    '/resources',
    onDemand(async () => {
      const [ex, nodes] = await Promise.all([frm.fetchCached('getExtractor', extractorSchema, 60_000), frm.fetchCached('getResourceNode', resourceNodeSchema, 60 * 60_000)]);
      return { at: ex.at, ...buildResources(ex.data, nodes.data) };
    }),
  );

  app.get(
    '/logistics',
    onDemand(async () => {
      const opt = <T>(p: Promise<{ data: T[]; at: string }>) => p.catch(() => ({ data: [] as T[], at: '' }));
      const [trains, trainStations, drones, droneStations, vehicles, truckStations] = await Promise.all([
        frm.fetchCached('getTrains', trainSchema, 20_000),
        opt(frm.fetchCached('getTrainStation', trainStationSchema, 60_000)),
        opt(frm.fetchCached('getDrone', droneSchema, 20_000)),
        opt(frm.fetchCached('getDroneStation', droneStationSchema, 30_000)),
        opt(frm.fetchCached('getVehicles', vehicleSchema, 20_000)),
        opt(frm.fetchCached('getTruckStation', truckStationSchema, 60_000)),
      ]);
      return { at: trains.at, ...buildLogistics({ trains: trains.data, trainStations: trainStations.data, drones: drones.data, droneStations: droneStations.data, vehicles: vehicles.data, truckStations: truckStations.data }) };
    }),
  );

  app.get(
    '/map',
    onDemand(async () => {
      const opt = <T>(p: Promise<{ data: T[]; at: string }>) => p.then((r) => r.data).catch(() => [] as T[]);
      const [ex, nodes, storage, trains, trainStations, droneStations, vehicles, truckStations, hub, elevator, drones] = await Promise.all([
        opt(frm.fetchCached('getExtractor', extractorSchema, 60_000)),
        opt(frm.fetchCached('getResourceNode', resourceNodeSchema, 60 * 60_000)),
        opt(frm.fetchCached('getStorageInv', storageSchema, 60_000)),
        opt(frm.fetchCached('getTrains', trainSchema, 20_000)),
        opt(frm.fetchCached('getTrainStation', trainStationSchema, 60_000)),
        opt(frm.fetchCached('getDroneStation', droneStationSchema, 30_000)),
        opt(frm.fetchCached('getVehicles', vehicleSchema, 20_000)),
        opt(frm.fetchCached('getTruckStation', truckStationSchema, 60_000)),
        opt(frm.fetchCached('getHUBTerminal', hubSchema, 30_000)),
        opt(frm.fetchCached('getSpaceElevator', elevatorSchema, 60_000)),
        opt(frm.fetchCached('getDrone', droneSchema, 20_000)),
      ]);
      const points = buildMapPoints({
        machines: frm.latestMachines()?.data ?? [],
        generators: frm.latestGenerators()?.data ?? [],
        players: frm.latestPlayers()?.data ?? [],
        resources: buildResources(ex, nodes),
        stocks: buildStocks(storage, []),
        logistics: buildLogistics({ trains, trainStations, drones, droneStations, vehicles, truckStations }),
        hub,
        elevator,
        nodes,
      });
      return { at: new Date().toISOString(), world: WORLD, points };
    }),
  );

  /** Plan au sol (vue rapprochée de la carte) : emprises, convoyeurs, câbles, tuyaux, rails. */
  app.get(
    '/plan',
    onDemand(async (req) => {
      // Vue de loin (`far=1`) : le tracé des réseaux change peu, on ne le redemande au jeu que toutes les 5 minutes.
      const ttl = (req.query as { far?: string }).far ? 300_000 : 60_000;
      // Clé de cache = endpoint : ceux que d'autres vues lisent avec leur schéma sont relus ici à travers le même cache.
      const plan = (list: unknown[]) => list.flatMap((o) => { const p = planSchema.safeParse(o); return p.success ? [p.data] : []; });
      const opt = <T>(p: Promise<{ data: T[]; at: string }>) => p.then((r) => plan(r.data)).catch(() => []);
      const raw = (endpoint: string) => opt(frm.fetchCached(endpoint, planSchema, ttl));
      const [machines, generators, extractors, storage, trains, trucks, drones, joints, lifts, belts, cables, pipes, rails, tubes] = await Promise.all([
        raw('getFactory'),
        raw('getGenerators'),
        opt(frm.fetchCached('getExtractor', extractorSchema, ttl)),
        opt(frm.fetchCached('getStorageInv', storageSchema, ttl)),
        opt(frm.fetchCached('getTrainStation', trainStationSchema, ttl)),
        opt(frm.fetchCached('getTruckStation', truckStationSchema, ttl)),
        opt(frm.fetchCached('getDroneStation', droneStationSchema, ttl)),
        raw('getSplitterMerger'),
        raw('getLifts'),
        raw('getBelts'),
        raw('getCables'),
        raw('getPipes'),
        raw('getTrainRails'),
        raw('getHypertube'),
      ]);
      return { at: new Date().toISOString(), ...buildPlan({ buildings: [...machines, ...generators, ...extractors, ...storage, ...trains, ...trucks, ...drones], joints, lifts, belts, cables, pipes: [...pipes, ...tubes], rails }) };
    }),
  );

  /** Modules de largage repérés, non ouverts, ouvrables avec les stocks actuels (ou sans coût, hors courant). */
  const readyPods = (storage: Parameters<typeof buildStocks>[0], depot: Parameters<typeof buildStocks>[1]) => {
    if (!collectibles) return [];
    const stock = new Map(buildStocks(storage, depot).items.map((i) => [i.className, i.total] as const));
    return collectibles
      .list()
      .filter((c) => c.kind === 'pod' && !c.collected && c.pod && !c.pod.opened && !c.pod.power)
      .filter((c) => !c.pod!.item || podVerdict(c.pod, stock)?.ready)
      .map((c) => ({ id: c.id, x: c.x, y: c.y, need: c.pod!.item ? `${c.pod!.item.amount} × ${c.pod!.item.name}` : null }));
  };

  /** « À faire » : relevés en direct (énergie, machines) + stockage et logistique en cache. */
  app.get(
    '/todo',
    onDemand(async () => {
      const opt = <T>(p: Promise<{ data: T[]; at: string }>) => p.then((r) => r.data).catch(() => [] as T[]);
      const [storage, trains, droneStations, vehicles, hub, depot] = await Promise.all([
        opt(frm.fetchCached('getStorageInv', storageSchema, 60_000)),
        opt(frm.fetchCached('getTrains', trainSchema, 20_000)),
        opt(frm.fetchCached('getDroneStation', droneStationSchema, 30_000)),
        opt(frm.fetchCached('getVehicles', vehicleSchema, 20_000)),
        opt(frm.fetchCached('getHUBTerminal', hubSchema, 5 * 60_000)),
        opt(frm.fetchCached('getCloudInv', cloudItemSchema, 30_000)),
      ]);
      const machines = frm.latestMachines();
      const items = buildTodo({
        circuits: frm.latestPower()?.data ?? [],
        generators: frm.latestGenerators()?.data ?? [],
        machines: machines?.data ?? null,
        containers: buildStocks(storage, []).containers,
        logistics: buildLogistics({ trains, trainStations: [], drones: [], droneStations, vehicles, truckStations: [] }).issues,
        hub: hub[0] ? locOf(hub[0]) : null,
        pods: readyPods(storage, depot),
        bottlenecks: await factories().then((f) => findBottlenecks(f.zones, f.global)).catch(() => []),
      });
      return { at: machines?.at ?? null, live: frm.isLive, items };
    }),
  );

  app.get(
    '/chains',
    onDemand(async () => {
      const [ex, nodes] = await Promise.all([
        frm.fetchCached('getExtractor', extractorSchema, 60_000).then((r) => r.data).catch(() => []),
        frm.fetchCached('getResourceNode', resourceNodeSchema, 60 * 60_000).then((r) => r.data).catch(() => []),
      ]);
      const machines = frm.latestMachines();
      return { at: machines?.at ?? null, ...buildChains(machines?.data ?? [], buildResources(ex, nodes).extractors) };
    }),
  );

  /** Objets à collecter : catalogue appris (voir services/collectibles.ts), complété par le relevé du moment. */
  app.get(
    '/collectibles',
    onDemand(async () => {
      if (!collectibles) return { items: [], counts: {} };
      await refreshCollectibles(frm, collectibles);
      const [storage, depot] = await Promise.all([
        frm.fetchCached('getStorageInv', storageSchema, 60_000).then((r) => r.data).catch(() => []),
        frm.fetchCached('getCloudInv', cloudItemSchema, 30_000).then((r) => r.data).catch(() => []),
      ]);
      const stock = new Map(buildStocks(storage, depot).items.map((i) => [i.className, i.total] as const));
      const items = collectibles.list().map((c) => ({
        id: c.id,
        kind: c.kind,
        label: KIND_LABEL[c.kind],
        icon: KIND_ICON[c.kind] ?? null,
        x: c.x,
        y: c.y,
        lastSeen: c.lastSeen,
        collected: c.collected ?? null,
        pod: c.pod ? { ...c.pod, verdict: podVerdict(c.pod, stock) } : null,
      }));
      const counts: Record<string, { known: number; collected: number }> = {};
      for (const i of items) {
        const k = (counts[i.kind] ??= { known: 0, collected: 0 });
        k.known++;
        if (i.collected) k.collected++;
      }
      return { at: new Date().toISOString(), items, counts };
    }),
  );

  app.post<{ Params: { id: string } }>('/collectibles/:id', async (req, reply) => {
    if (!collectibles) return reply.code(503).send(disabled());
    const id = idParam.safeParse(req.params.id);
    const body = z.object({ collected: z.boolean() }).safeParse(req.body);
    if (!id.success || !body.success) return reply.code(400).send(errorBody('bad_request', 'Requête invalide', 400, 'backend'));
    const c = collectibles.setCollected(id.data, body.data.collected, req.user?.username ?? '?');
    if (!c) return reply.code(404).send(errorBody('not_found', 'Objet inconnu', 404, 'backend'));
    return { ok: true, collected: c.collected ?? null };
  });

  /** Usines : découpage par proximité et bilan de chacune (logistique entre usines). */
  const factories = async () => {
    const [ex, nodes] = await Promise.all([
      frm.fetchCached('getExtractor', extractorSchema, 60_000).then((r) => r.data).catch(() => []),
      frm.fetchCached('getResourceNode', resourceNodeSchema, 60 * 60_000).then((r) => r.data).catch(() => []),
    ]);
    return buildFactories({ machines: frm.latestMachines()?.data ?? [], extractors: buildResources(ex, nodes).extractors, names: factoryNames?.list() ?? [] });
  };
  app.get(
    '/factories',
    onDemand(async () => {
      const [r, hub] = await Promise.all([factories(), frm.fetchCached('getHUBTerminal', hubSchema, 5 * 60_000).then((x) => x.data).catch(() => [])]);
      return { at: frm.latestMachines()?.at ?? null, hub: hub[0] ? locOf(hub[0]) : null, ...r };
    }),
  );
  app.put('/factories/name', { preHandler: app.requireAdmin }, async (req, reply) => {
    if (!factoryNames) return reply.code(503).send(disabled());
    const coord = z.number().finite().min(-1_000_000).max(1_000_000);
    const body = z.object({ x: coord, y: coord, name: z.string().trim().max(40) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send(errorBody('bad_request', 'Nom invalide', 400, 'backend'));
    factoryNames.set(body.data.x, body.data.y, body.data.name);
    return { ok: true };
  });

  /** Joueurs : santé, session en cours, temps de jeu et dernières sessions (depuis le journal). */
  app.get('/players', async (_req, reply) => {
    if (!frm.enabled) return reply.code(503).send(disabled());
    const players = frm.latestPlayers();
    return { at: players?.at ?? null, players: buildPlayerCards(players?.data ?? [], app.journal.list({ limit: 2000, kinds: ['player'] })) };
  });

  app.get<{ Querystring: { range?: string } }>('/history', async (req, reply) => {
    if (!history) return reply.code(503).send(errorBody('history_disabled', 'Historique indisponible', 503, 'backend'));
    const range = req.query.range === '7d' ? '7d' : '24h';
    return history.series(range);
  });

  app.get('/machines', async (_req, reply) => {
    if (!frm.enabled) return reply.code(503).send(disabled());
    const m = frm.machineList();
    return { at: m?.at ?? null, machines: m?.data ?? [] };
  });

  app.get('/switches', async (_req, reply) => {
    if (!frm.enabled) return reply.code(503).send(disabled());
    const s = frm.switchList();
    return { at: s?.at ?? null, switches: s?.data ?? [] };
  });

  app.post('/refresh', async (_req, reply) => {
    if (!frm.enabled) return reply.code(503).send(disabled());
    await frm.pollAll();
    return frm.overview();
  });

  app.post<{ Params: { id: string } }>('/machines/:id/enabled', { preHandler: app.requireAdmin }, async (req, reply) => {
    if (!frm.enabled) return reply.code(503).send(disabled());
    const id = idParam.safeParse(req.params.id);
    const body = enabledBody.safeParse(req.body);
    if (!id.success || !body.success) return reply.code(400).send(errorBody('bad_request', 'Requête invalide', 400, 'backend'));
    const result = await frm.setMachineEnabled(id.data, body.data.enabled);
    req.log.info({ id: id.data, enabled: body.data.enabled }, 'Machine (dés)activée via FRM');
    return { ok: true, result };
  });

  app.post<{ Params: { id: string } }>('/switches/:id', { preHandler: app.requireAdmin }, async (req, reply) => {
    if (!frm.enabled) return reply.code(503).send(disabled());
    const id = idParam.safeParse(req.params.id);
    const body = switchBody.safeParse(req.body);
    if (!id.success || !body.success) return reply.code(400).send(errorBody('bad_request', 'Requête invalide', 400, 'backend'));
    const result = await frm.setSwitch(id.data, body.data);
    req.log.info({ id: id.data, ...body.data }, 'Interrupteur modifié via FRM');
    return { ok: true, result };
  });

  app.post('/chat', { preHandler: app.requireAdmin }, async (req, reply) => {
    if (!frm.enabled) return reply.code(503).send(disabled());
    const body = chatBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send(errorBody('bad_request', 'Message invalide', 400, 'backend'));
    const result = await frm.sendChat(body.data.message);
    return { ok: true, result };
  });
}

/** Lit limaces, artefacts et modules de largage (en cache 20 s) et les intègre au catalogue. */
export async function refreshCollectibles(frm: FrmService, store: CollectiblesStore): Promise<void> {
  const read = <T>(ep: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>) => frm.fetchCached(ep, schema, 20_000).then((r) => r.data).catch(() => null);
  const [slugs, artifacts, pods] = await Promise.all([read('getPowerSlug', collectibleSchema), read('getArtifacts', collectibleSchema), read('getDropPod', dropPodSchema)]);
  store.observe({ slugs, artifacts, pods, players: frm.latestPlayers()?.data ?? [] });
}
