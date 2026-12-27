import { ArrowUp, ChevronLeft, ChevronRight, Crosshair, Globe, Image as ImageIcon, Info, Layers, LocateFixed, MapPin, Maximize, Minimize2, Minus, Navigation, Plus, SlidersHorizontal, StickyNote, Users, X, Waypoints, Zap } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import { useFactoryOverview, useFactoryView } from '../../api/queries';
import type { MapKind, MapPoint, MapResponse, MapState, PlanBelt, PlanBox, PlanResponse } from '../../api/types';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Button, Card, Spinner } from '../../components/ui';
import { formatTime } from '../../lib/format';
import { useIsAdmin, useMe } from '../../hooks/useMe';
import { MapBackgroundSettings, useMapBackground } from './MapBackground';
import { DeviceSheet } from './DeviceSheet';
import { type Track, displayPos, isMoving, updateTracks } from '../../lib/track';
import { autoFrame, edgePoint, framedPlayers } from '../../lib/autoView';
import { CollectibleSheet } from './CollectibleSheet';
import { FAULT_COLOR, FAULT_LABEL, STOPS, faultGroups, faultOf, ripeFaults, worstFault } from '../../lib/faults';
import { type Notif, notifs } from '../../lib/notifications';
import { usePrefs } from '../../hooks/usePrefs';
import { SCALES, toggleIn } from '../../lib/prefs';
import { BellButton, NotifPanel } from './NotifPanel';
import { MapPrefsPanel } from './MapPrefsPanel';
import { BeltSheet, CableLayer, FarBelts, NET_DEAD, PlanLayer, netColor } from './PlanLayer';
import { BuildingGlyph, CollectGlyph, FaultBadge, Glyph, MapLegend, NodeGlyph, letterOf, resourceCode, shapeOf } from './mapGlyphs';
import { NOTE_STYLE, NoteForm, NoteSheet, useMapNotes } from './MapNotes';
import { ActionIcon, ActionSheet, Bearing, PRIO, mapLink } from './actions';
import type { CollectibleItem, CollectibleKind, CollectiblesResponse, MapNote, TodoItem, TodoResponse } from '../../api/types';
import { LOCALE, tx } from '../../i18n';

const LAYERS: { key: MapKind[]; label: string; id: string }[] = [
  { id: 'machines', key: ['machine'], label: 'Machines' },
  { id: 'power', key: ['generator'], label: tx('Generators') },
  { id: 'extract', key: ['extractor'], label: 'Extraction' },
  { id: 'storage', key: ['storage'], label: tx('Storage') },
  { id: 'logistics', key: ['train', 'station', 'vehicle', 'drone'], label: tx('Logistics') },
  { id: 'players', key: ['player', 'hub'], label: tx('Players and HUB') },
  { id: 'nodes', key: ['node'], label: tx('Free resource nodes') },
];
/** Groupes d'objets à collecter affichables sur la carte. */
const COLLECT: { id: string; kinds: CollectibleKind[]; label: string; icon: string }[] = [
  { id: 'slugs', kinds: ['slug1', 'slug2', 'slug3'], label: tx('Power slugs'), icon: 'BP_Crystal_C' },
  { id: 'somersloop', kinds: ['somersloop'], label: 'Somersloops', icon: 'BP_WAT1_C' },
  { id: 'mercer', kinds: ['mercer'], label: tx('Mercer Spheres'), icon: 'BP_WAT2_C' },
  { id: 'pod', kinds: ['pod'], label: tx('Drop pods'), icon: 'drop_pod' },
];
const STATE_FILL: Record<MapState, string> = { ok: '#10b981', warn: '#fbbf24', bad: '#ef4444', idle: '#71717a', info: '#38bdf8' };
const STATE_LABEL: Record<MapState, string> = { ok: tx('running'), warn: tx('needs attention'), bad: tx('stopped or faulty'), idle: tx('idle'), info: '' };

type View = { x: number; y: number; w: number; h: number };
type Focus = { x: number; y: number; label: string; spots: { x: number; y: number }[] };

/** Repère « intervenir ici » passé dans l'URL : ?focus=x,y&label=…&spots=x:y;x:y */
function parseFocus(params: URLSearchParams): Focus | null {
  const f = params.get('focus')?.split(',').map(Number);
  if (!f || f.length !== 2 || f.some((n) => !Number.isFinite(n))) return null;
  const spots = (params.get('spots') ?? '')
    .split(';')
    .map((s) => s.split(':').map(Number))
    .filter((p) => p.length === 2 && p.every(Number.isFinite))
    .map(([x, y]) => ({ x: x!, y: y! }));
  return { x: f[0]!, y: f[1]!, label: params.get('label') ?? tx('Marker'), spots };
}

function viewAround(focus: Focus, aspect: number): View {
  const xs = [focus.x, ...focus.spots.map((s) => s.x)];
  const ys = [focus.y, ...focus.spots.map((s) => s.y)];
  const spanX = Math.max(...xs) - Math.min(...xs);
  const spanY = Math.max(...ys) - Math.min(...ys);
  let w = Math.max(15_000, spanX * 1.8);
  let h = Math.max(15_000 / aspect, spanY * 1.8);
  if (w / h > aspect) h = w / aspect;
  else w = h * aspect;
  return { x: focus.x - w / 2, y: focus.y - h / 2, w, h };
}

function fit(points: MapPoint[], world: MapResponse['world'], aspect: number): View {
  // Cadrage sur le cœur de l'usine (production, énergie, extraction, HUB) ; la logistique lointaine reste accessible en dézoomant.
  const factory = points.filter((p) => ['machine', 'generator', 'extractor', 'hub', 'storage'].includes(p.k));
  const core = points.filter((p) => p.k !== 'node');
  const src = factory.length ? factory : core.length ? core : points;
  if (!src.length) return { x: world.minX, y: world.minY, w: world.maxX - world.minX, h: world.maxY - world.minY };
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of src) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  let w = Math.max(20_000, (maxX - minX) * 1.25);
  let h = Math.max(20_000, (maxY - minY) * 1.25);
  if (w / h > aspect) h = w / aspect;
  else w = h * aspect;
  return { x: (minX + maxX) / 2 - w / 2, y: (minY + maxY) / 2 - h / 2, w, h };
}

const MIN_W = 2_000;
type LabelMode = 'off' | 'type' | 'product' | 'both';
/** Au-delà de cette échelle (cm du monde par pixel d'écran : ≈ 300 m sur une tablette), titres masqués et machines identiques regroupées. */
const DETAIL_PX = 50;
/** Largeur de vue quand on zoome sur un groupe. */
const DETAIL_W = 24_000;
/** Au-delà de cette échelle, une bulle par zone d'usine. */
const ZONE_PX = 220;
/** Bâtiments regroupables (les joueurs, trains et véhicules restent toujours visibles un par un). */
const GROUPABLE = new Set<MapKind>(['machine', 'generator', 'extractor', 'storage']);
const STATE_RANK: Record<MapState, number> = { bad: 4, warn: 3, idle: 2, ok: 1, info: 0 };
/** Repère dessiné : un point, ou plusieurs bâtiments identiques regroupés au dézoom. */
type Drawn = MapPoint & { count: number; members: MapPoint[]; zone?: boolean; kinds?: string[] };
/** Vrai après le premier affichage de la carte dans cette page : sert à ignorer un repère resté dans l'URL lors d'un rafraîchissement. */
let mapMountedOnce = false;
const MAX_W = 900_000;
const AUTO_KEY = 'sfadmin.mapAuto';
/** Cadrage en cours (auto, suivi ou libre), retrouvé quand la carte se relance après un démarrage. */
const FRAME_KEY = 'sfadmin.mapFrame';

/** Zoom de facteur `factor` autour du point monde (cx, cy), qui reste sous le doigt ou la souris. */
function zoomView(cur: View, factor: number, cx: number, cy: number, aspect: number): View {
  const w = Math.min(MAX_W, Math.max(MIN_W, cur.w * factor));
  const h = w / aspect;
  return { x: cx - ((cx - cur.x) / cur.w) * w, y: cy - ((cy - cur.y) / cur.h) * h, w, h };
}

/** Guidage : cadre le joueur et la cible ensemble ; plus il s'approche, plus la carte zoome. */
function guideView(me: { x: number; y: number }, target: { x: number; y: number }, aspect: number): View {
  const cx = (me.x + target.x) / 2;
  const cy = (me.y + target.y) / 2;
  let w = Math.max(6_000, Math.abs(me.x - target.x) * 1.6);
  let h = Math.max(6_000 / aspect, Math.abs(me.y - target.y) * 1.6);
  if (w / h > aspect) h = w / aspect;
  else w = h * aspect;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

interface LivePlayer {
  id: string;
  name: string;
  online: boolean;
  hp: number;
  x: number | null;
  y: number | null;
  heading?: number | null;
}

/** Coin le plus haut (puis le plus à gauche) d'un rectangle orienté. */
function topCorner(b: { x: number; y: number; w: number; h: number; a: number }): { x: number; y: number } {
  const t = (b.a * Math.PI) / 180;
  const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
    const dx = (i! * b.w) / 2;
    const dy = (j! * b.h) / 2;
    return { x: b.x + dx * Math.cos(t) - dy * Math.sin(t), y: b.y + dx * Math.sin(t) + dy * Math.cos(t) };
  });
  return pts.reduce((m, q) => (q.y < m.y - 1 || (q.y < m.y + 1 && q.x < m.x) ? q : m));
}

/** Durée pendant laquelle une nouvelle panne est entourée. */
const FRESH_MS = 3 * 60_000;
type Fresh = MapPoint & { at: number };

/** Pureté des gisements (anneau autour de l'icône), distinguée aussi par la luminosité. */
const PURITY_COLOR: Record<'Pure' | 'Normal' | 'Impure', string> = { Pure: '#34d399', Normal: '#fbbf24', Impure: '#f87171' };
const PURITY_LABEL: Record<'Pure' | 'Normal' | 'Impure', string> = { Pure: tx('pure'), Normal: tx('normal'), Impure: tx('impure') };

/** Couleurs des joueurs (le joueur lié au compte est toujours orange). */
const PLAYER_COLORS = ['#38bdf8', '#c084fc', '#f472b6', '#facc15', '#4ade80'];

/**
 * Repère de joueur : flèche orientée comme sa caméra (lacet FRM), halo coloré et nom en étiquette,
 * taille constante à l'écran ; glisse et pivote en douceur d'un relevé au suivant.
 * Sans orientation connue, un disque avec l'initiale.
 */
function PlayerMarker({ name, x, y, heading, unit, color, mine, onSelect }: { name: string; x: number; y: number; heading?: number | null; unit: number; color: string; mine: boolean; onSelect: () => void }) {
  const u = unit;
  // Angle « déroulé » : de 359° à 1°, la flèche tourne de 2° et non d'un tour complet.
  const angle = useRef<number | null>(null);
  if (heading !== null && heading !== undefined) {
    const target = heading; // FRM donne un cap de boussole : 0 = nord, 90 = est ; la flèche est dessinée vers le nord
    if (angle.current === null) angle.current = target;
    else angle.current += ((((target - angle.current) % 360) + 540) % 360) - 180;
  }
  return (
    <g transform={`translate(${x} ${y})`} className="cursor-pointer" onClick={onSelect}>
      <title>{`${name}${mine ? ` ${tx('(you)')}` : ''}`}</title>
      <circle r={u * 2.2} fill="transparent" />
      <circle r={u * 1.6} fill={color} opacity={0.22} />
      {angle.current !== null ? (
        <g style={{ transform: `rotate(${angle.current}deg)`, transition: 'transform 0.6s ease-out' }}>
          <path d={`M0 ${-u * 1.9} L${u * 1.15} ${u * 1.1} L0 ${u * 0.45} L${-u * 1.15} ${u * 1.1} Z`} fill={color} stroke="#fafafa" strokeWidth={u * 0.2} strokeLinejoin="round" />
        </g>
      ) : (
        <>
          <circle r={u * 0.95} fill={color} stroke="#fafafa" strokeWidth={u * 0.2} />
          <text y={u * 0.4} textAnchor="middle" fontSize={u * 1.1} fontWeight={800} fill="#09090b" className="pointer-events-none select-none">
            {name.slice(0, 1).toUpperCase()}
          </text>
        </>
      )}
      <text x={u * 2} y={u * 0.5} fontSize={u * 1.6} fontWeight={700} fill="#fafafa" stroke="#09090b" strokeWidth={u * 0.3} paintOrder="stroke" className="pointer-events-none select-none">
        {name}
        {mine ? ` ${tx('(you)')}` : ''}
      </text>
    </g>
  );
}

export function MapView() {
  const q = useFactoryView<MapResponse>('map', 20_000);
  const { prefs, set } = usePrefs();
  const bellFaults = useMemo(() => new Set(prefs.bellFaults), [prefs.bellFaults]);
  const seenFaults = useRef(new Map<string, number>());
  // Nouvelles pannes : comparées au relevé précédent, mises en évidence 3 min ou jusqu'à leur résolution.
  const prevBroken = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Fresh[]>([]);
  useEffect(() => {
    if (!q.data) return;
    // Seuls les arrêts complets comptent comme pannes : sous-alimentation et sortie pleine se lisent sur la carte.
    const broken = q.data.points.filter((p) => {
      const f = faultOf(p);
      return f !== null && STOPS.has(f);
    });
    const ids = new Set(broken.map((p) => `${p.k}:${p.id}`));
    const prev = prevBroken.current;
    prevBroken.current = ids;
    const now = Date.now();
    // Premier relevé : l'existant est listé, déjà lu.
    notifs.sync(faultGroups(ripeFaults(q.data.points, seenFaults.current, now, prefs.bellDelay, !prev), bellFaults), bellFaults, !prev);
    if (!prev) return;
    const added = broken.filter((p) => !prev.has(`${p.k}:${p.id}`)).map((p) => ({ ...p, at: now }));
    setFresh((cur) => [...added, ...cur.filter((x) => ids.has(`${x.k}:${x.id}`) && now - x.at < FRESH_MS && !added.some((a) => a.id === x.id))].slice(0, 6));
  }, [q.data, bellFaults, prefs.bellDelay]);
  // Tant que la carte est affichée, les alertes vont dans la cloche au lieu de la couvrir.
  useEffect(() => notifs.hush(), []);
  const [bellOpen, setBellOpen] = useState(false);
  const [bigLegend, setBigLegend] = useState(false);
  const closeBell = useCallback(() => setBellOpen(false), []);
  useEffect(() => {
    if (!fresh.length) return;
    const t = setInterval(() => setFresh((cur) => cur.filter((x) => Date.now() - x.at < FRESH_MS)), 10_000);
    return () => clearInterval(t);
  }, [fresh.length]);
  const layers = useMemo(() => new Set(LAYERS.map((l) => l.id).filter((id) => !prefs.hideLayers.includes(id))), [prefs.hideLayers]);
  // Filtres des gisements libres : pureté et type de ressource (null = toutes).
  const purities = useMemo(() => new Set(['Pure', 'Normal', 'Impure'].filter((x) => !prefs.hidePurity.includes(x))), [prefs.hidePurity]);
  const nodeRes = prefs.nodeRes || null;
  const setNodeRes = (c: string | null) => set({ nodeRes: c ?? '' });
  // Plan au sol (vue rapprochée) : convoyeurs, câbles, tuyaux et rails ; convoyeur ouvert dans la fiche.
  const planOn = useMemo(() => new Set(['belts', 'pipes', 'cables'].filter((x) => !prefs.hidePlan.includes(x))), [prefs.hidePlan]);
  const [beltSel, setBeltSel] = useState<PlanBelt | null>(null);
  // Objets à collecter : groupes affichés, ramassés visibles ou non, objet ouvert dans la fiche.
  const collect = useMemo(() => new Set(COLLECT.map((c) => c.id).filter((id) => !prefs.hideCollect.includes(id))), [prefs.hideCollect]);
  const showTaken = prefs.mapTaken;
  const [collectSel, setCollectSel] = useState<CollectibleItem | null>(null);
  const collectQ = useFactoryView<CollectiblesResponse>('collectibles', 30_000);
  // Repères partagés : affichage, pose (toucher la carte ou « à ma position »), fiche.
  const notesQ = useMapNotes();
  const showNotes = prefs.mapNotes;
  const [placing, setPlacing] = useState(false);
  const [draft, setDraft] = useState<{ x: number; y: number; z: number | null } | null>(null);
  const [noteSel, setNoteSel] = useState<MapNote | null>(null);
  const [params, setParams] = useSearchParams();
  const bg = useMapBackground();
  const isAdmin = useIsAdmin();
  const showBg = prefs.mapBg;
  const focus = useMemo(() => parseFocus(params), [params]);
  const [view, setView] = useState<View | null>(null);
  const [selected, setSelected] = useState<MapPoint | null>(null);
  const vRef = useRef<View | null>(null);
  // Largeur réelle de la carte en pixels : les repères gardent une taille fixe à l'écran, quelle que soit la largeur.
  const [svgW, setSvgW] = useState(600);
  const [svgH, setSvgH] = useState(0);
  const mapScale = prefs.mapScale;
  // Titres sous les repères : aucun, type (« Constructeur »), produit (« Plaque de fer ») ou les deux.
  const labelMode = prefs.mapLabels as LabelMode;
  const groupOn = prefs.mapGroup;
  const legendOpen = prefs.mapLegend;
  const toggleLegend = () => set({ mapLegend: !legendOpen });
  // Carte agrandie : grande fenêtre par-dessus la page (et non zoom sur le monde entier).
  // `?plein=1` : carte relancée après un démarrage du service, ou rechargée en plein écran.
  const [expanded, setExpandedState] = useState(() => params.get('plein') === '1');
  const setExpanded = useCallback(
    (on: boolean) => {
      setExpandedState(on);
      if (on) return;
      setParams(
        (cur) => {
          const next = new URLSearchParams(cur);
          next.delete('plein');
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );
  // Un seul panneau secondaire ouvert à la fois (calques, légende, fond de carte), au clic : pas de défilement.
  const [panel, setPanel] = useState<'layers' | 'legend' | 'bg' | 'prefs' | null>(null);
  const togglePanel = (p: 'layers' | 'legend' | 'bg' | 'prefs') => {
    if (p === 'prefs') setBellOpen(false);
    setPanel((cur) => (cur === p ? null : p));
  };
  const closePrefs = useCallback(() => setPanel(null), []);
  const icons = useQuery({ queryKey: ['game-icons'], queryFn: () => api<{ available: boolean; icons: string[] }>('/api/factory/icons'), staleTime: Infinity });
  const iconSet = useMemo(() => new Set(icons.data?.icons ?? []), [icons.data]);
  const anim = useRef<number | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d0: number; mid0: { x: number; y: number }; v0: View } | null>(null);
  // Guidage : la carte suit le joueur jusqu'à la cible tant qu'on ne la manipule pas soi-même.
  const [follow, setFollow] = useState(true);
  // Carte verrouillée sur le joueur suivi : recentrée à chaque position, zoom libre.
  // Cadrage automatique : garde tous les joueurs en ligne à l'écran (exclusif du suivi d'un seul joueur).
  const [frame0] = useState((): 'auto' | 'lock' | 'free' => {
    if (params.get('focus')) return 'free';
    try {
      // Relance après un démarrage : le cadrage en cours avant la coupure, quel que soit le choix d'ouverture.
      const kept = params.get('plein') === '1' ? sessionStorage.getItem(FRAME_KEY) : null;
      if (kept === 'auto' || kept === 'lock' || kept === 'free') return kept;
      if (prefs.mapStart === 'last') return localStorage.getItem(AUTO_KEY) === 'on' ? 'auto' : 'lock';
    } catch {
      /* sans stockage : choix d'ouverture */
    }
    return prefs.mapStart === 'auto' ? 'auto' : prefs.mapStart === 'factory' ? 'free' : 'lock';
  });
  const [auto, setAuto] = useState(frame0 === 'auto');
  const framed = useRef<ReadonlySet<string>>(new Set());
  const [lock, setLock] = useState(frame0 === 'lock');
  useEffect(() => {
    try {
      sessionStorage.setItem(FRAME_KEY, auto ? 'auto' : lock ? 'lock' : 'free');
    } catch {
      /* pour cette visite */
    }
  }, [auto, lock]);
  // Largeur de vue voulue pendant le suivi (indépendante des transitions en cours) ; mise à jour par le zoom.
  const lockW = useRef<number | null>(params.get('focus') ? null : 25_000);
  const overview = useFactoryOverview();
  // Positions en direct (≈ 1 s) pendant que la carte est ouverte ; sinon celles de la vue d'ensemble (5 s).
  const [live, setLive] = useState<LivePlayer[] | null>(null);
  const online = useMemo(
    () =>
      live
        ? live.filter((p) => p.online && p.x !== null && p.y !== null).map((p) => ({ id: p.id, name: p.name, hp: p.hp, online: true, heading: p.heading ?? null, location: { x: p.x!, y: p.y!, z: 0 } }))
        : (overview.data?.players?.data ?? []).filter((p) => p.online && p.location).map((p) => ({ id: p.id, name: p.name, hp: p.hp, online: true, heading: p.heading ?? null, location: { x: p.location!.x, y: p.location!.y, z: 0 } })),
    [live, overview.data],
  );
  const meName = prefs.player;
  const setMeName = (player: string) => set({ player });
  // Joueur suivi : choix fait ici, sinon joueur lié au compte, sinon le seul joueur en ligne.
  const linked = useMe()?.playerName ?? null;
  const me = online.find((p) => p.name === meName) ?? online.find((p) => p.name === linked) ?? (online.length === 1 ? online[0] : undefined);
  const meX = me?.location?.x;
  const meY = me?.location?.y;
  const tracks = useRef(new Map<string, Track>());
  const [, setFrame] = useState(0);
  // Chaque relevé (horodaté à son arrivée) s'ajoute à la trajectoire du joueur.
  useEffect(() => {
    tracks.current = updateTracks(tracks.current, online.map((p) => ({ id: p.id, x: p.location.x, y: p.location.y })), performance.now());
  }, [online]);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ px: number; py: number; v: View; moved: boolean; id: number } | null>(null);
  const todo = useFactoryView<TodoResponse>('todo', 15_000);
  const actions = useMemo(() => (todo.data?.items ?? []).filter((i) => i.location), [todo.data]);
  const [pi, setPi] = useState(0);
  const [sheet, setSheet] = useState<TodoItem | null>(null);
  // Portrait sur téléphone (plus de carte à l'écran), paysage au-delà.
  const [baseAspect] = useState(() => (typeof window !== 'undefined' && window.innerWidth < 640 ? 4 / 5 : 16 / 10));
  // La carte prend la forme de sa boîte (hauteur calée sur l'écran, ou grande fenêtre).
  const aspect = svgH > 50 ? svgW / svgH : baseAspect;

  const world = q.data?.world;
  const points = useMemo(() => q.data?.points ?? [], [q.data]);
  const visibleKinds = useMemo(() => new Set(LAYERS.filter((l) => layers.has(l.id)).flatMap((l) => l.key)), [layers]);
  const nodeTypes = useMemo(() => {
    const m = new Map<string, { c: string; n: string; count: number }>();
    for (const p of points) if (p.k === 'node' && p.c) { const e = m.get(p.c); if (e) e.count++; else m.set(p.c, { c: p.c, n: p.n, count: 1 }); }
    return [...m.values()].sort((a, b) => a.n.localeCompare(b.n));
  }, [points]);
  const collectShown = useMemo(() => {
    const kinds = new Set(COLLECT.filter((c) => collect.has(c.id)).flatMap((c) => c.kinds));
    return (collectQ.data?.items ?? []).filter((c) => kinds.has(c.kind) && (showTaken || !c.collected));
  }, [collectQ.data, collect, showTaken]);
  const nodeOk = useCallback((p: MapPoint) => p.k !== 'node' || (purities.has(p.pu ?? 'Normal') && (!nodeRes || p.c === nodeRes)), [purities, nodeRes]);
  const shown = useMemo(() => points.filter((p) => p.k !== 'player' && visibleKinds.has(p.k) && nodeOk(p)).sort((a, b) => (a.k === 'node' ? -1 : 0) - (b.k === 'node' ? -1 : 0) || (a.k === 'player' ? 1 : 0) - (b.k === 'player' ? 1 : 0)), [points, visibleKinds, nodeOk]);

  /** Transition douce vers une vue (guidage), interrompue par tout geste de l'utilisateur. */
  const animateTo = useCallback((target: View) => {
    if (anim.current) cancelAnimationFrame(anim.current);
    const from = vRef.current;
    if (!from) {
      setView(target);
      return;
    }
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 450);
      const e = 1 - Math.pow(1 - k, 3);
      setView({ x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e, w: from.w + (target.w - from.w) * e, h: from.h + (target.h - from.h) * e });
      anim.current = k < 1 ? requestAnimationFrame(step) : null;
    };
    anim.current = requestAnimationFrame(step);
  }, []);
  const stopFollow = () => {
    if (anim.current) cancelAnimationFrame(anim.current);
    anim.current = null;
    setFollow(false);
    setAuto(false); // un geste sur la carte rend la main
  };
  // Nouveau repère : on reprend le guidage.
  useEffect(() => {
    if (!focus) return;
    setFollow(true);
    setAuto(false);
    setLock(false); // un repère à rejoindre : le guidage (joueur + cible) prend le pas sur le suivi
    lockW.current = null;
  }, [focus]);
  // Rafraîchissement de la page : on n'affiche pas un ancien repère resté dans l'adresse.
  useEffect(() => {
    if (mapMountedOnce) return;
    mapMountedOnce = true;
    const nav = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (nav?.type === 'reload' && params.get('focus')) {
      setParams({}, { replace: true });
      setLock(true);
      lockW.current = 25_000;
    }
  }, [params, setParams]);
  // Changement de forme (carte agrandie ou réduite) : même centre et même largeur, hauteur adaptée.
  useEffect(() => {
    setView((cur) => (cur ? { ...cur, y: cur.y + cur.h / 2 - cur.w / aspect / 2, h: cur.w / aspect } : cur));
  }, [aspect]);
  useEffect(() => {
    if (!expanded) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setExpanded(false);
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [expanded, setExpanded]);
  // Guidage dynamique : recadre à chaque nouvelle position du joueur (toutes les 5 s en direct).
  // Sans joueur à suivre, le guidage cadre simplement la cible.
  const hasMe = meX !== undefined && meY !== undefined;
  useEffect(() => {
    if (!focus || !follow || lock || hasMe) return;
    animateTo(viewAround(focus, aspect));
  }, [focus, follow, lock, hasMe, aspect, animateTo]);
  // Repère venu d'« À faire » : le sélecteur d'actions se place sur cette action.
  useEffect(() => {
    if (!focus) return;
    const i = actions.findIndex((a) => a.short === focus.label || a.title === focus.label);
    if (i >= 0) setPi(i);
  }, [focus, actions]);
  useEffect(() => {
    if (!view && !focus && world && points.length) setView(fit(points, world, aspect));
  }, [view, focus, world, points, aspect]);

  // Molette, pincement du pavé tactile (ctrl + molette) et gestes Safari : zoom de la carte, jamais de la page.
  const hasMap = Boolean(q.data);
  // Boucle d'affichage continue (une image par rafraîchissement d'écran) : joueurs lissés et caméra qui les suit
  // sans à-coup. Suivi : la caméra reste centrée sur la position affichée du joueur, le zoom glisse vers sa cible.
  // Guidage : la caméra glisse vers le cadre joueur + cible.
  const meId = me?.id;
  const playersOn = online.length > 0;
  useEffect(() => {
    if (!hasMap || !playersOn) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(100, now - last);
      last = now;
      const tr = meId ? tracks.current.get(meId) : undefined;
      const mp = tr ? displayPos(tr, now) : null;
      const cur = vRef.current;
      const ease = (tau: number) => 1 - Math.exp(-dt / tau);
      if (auto && cur && !drag.current && !pinch.current) {
        if (anim.current) {
          cancelAnimationFrame(anim.current);
          anim.current = null;
        }
        const all = [...tracks.current].map(([id, t]) => ({ id, ...displayPos(t, now) }));
        const ref = all.find((p) => p.id === meId) ?? all[0];
        if (ref) {
          const near = framedPlayers(ref, all, framed.current, prefs.autoKm ? prefs.autoKm * 100_000 : Infinity);
          framed.current = new Set(near.map((p) => p.id));
          const t = autoFrame(near, aspect, Math.min(0.3, 64 / Math.max(200, svgW)));
          const a = ease(450);
          setView({ x: cur.x + (t.x - cur.x) * a, y: cur.y + (t.y - cur.y) * a, w: cur.w + (t.w - cur.w) * a, h: cur.h + (t.h - cur.h) * a });
        }
        raf = requestAnimationFrame(step);
        return;
      }
      if (cur && mp && !drag.current && !pinch.current && (lock || (focus && follow))) {
        if (anim.current) {
          cancelAnimationFrame(anim.current);
          anim.current = null;
        }
        if (lock) {
          const wt = lockW.current ?? cur.w;
          const w = Math.abs(wt - cur.w) < 1 ? wt : cur.w + (wt - cur.w) * ease(250);
          const h = (w * cur.h) / cur.w;
          setView({ x: mp.x - w / 2, y: mp.y - h / 2, w, h });
        } else if (focus) {
          const t = guideView(mp, focus, aspect);
          const a = ease(400);
          setView({ x: cur.x + (t.x - cur.x) * a, y: cur.y + (t.y - cur.y) * a, w: cur.w + (t.w - cur.w) * a, h: cur.h + (t.h - cur.h) * a });
        }
      } else {
        // Caméra libre : on ne redessine que pendant qu'un joueur se déplace.
        let moving = false;
        for (const t of tracks.current.values()) if (isMoving(t, now)) moving = true;
        if (moving) setFrame(now);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [hasMap, playersOn, meId, lock, auto, follow, focus, aspect, svgW, prefs.autoKm]);
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const onWheel = (e: globalThis.WheelEvent) => {
      e.preventDefault();
      const cur = vRef.current;
      if (!cur) return;
      const rect = el.getBoundingClientRect();
      const cx = cur.x + ((e.clientX - rect.left) / rect.width) * cur.w;
      const cy = cur.y + ((e.clientY - rect.top) / rect.height) * cur.h;
      const factor = Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? 0.012 : 0.004));
      if (anim.current) cancelAnimationFrame(anim.current);
      setFollow(false);
      setAuto(false);
      const nv = zoomView(cur, factor, cx, cy, aspect);
      if (lockW.current !== null) lockW.current = nv.w;
      setView(nv);
    };
    const block = (e: Event) => e.preventDefault();
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('gesturestart', block);
    el.addEventListener('gesturechange', block);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('gesturestart', block);
      el.removeEventListener('gesturechange', block);
    };
  }, [aspect, hasMap]);

  useEffect(() => {
    const el = svg.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => {
      if (!e || e.contentRect.width <= 0) return;
      setSvgW(e.contentRect.width);
      setSvgH(e.contentRect.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasMap]);

  useEffect(() => {
    if (!hasMap || typeof EventSource === 'undefined') return;
    const es = new EventSource('/api/live/players');
    es.addEventListener('players', (e) => {
      try {
        setLive((JSON.parse((e as MessageEvent<string>).data) as { players: LivePlayer[] }).players);
      } catch {
        /* message illisible ignoré */
      }
    });
    return () => es.close();
  }, [hasMap]);

  const focusAction = focus ? actions.find((a) => a.short === focus.label || a.title === focus.label) : undefined;
  const go = (delta: number) => {
    if (!actions.length) return;
    const i = (Math.min(pi, actions.length - 1) + delta + actions.length) % actions.length;
    setPi(i);
    const href = mapLink(actions[i]!);
    if (href) setParams(new URLSearchParams(href.split('?')[1]), { replace: true });
  };

  // De près, plan relu chaque minute ; de loin, seulement si un réseau est affiché, et toutes les 5 minutes.
  const close = (view?.w ?? Infinity) / Math.max(200, svgW) <= DETAIL_PX;
  const planQ = useFactoryView<PlanResponse>('plan', 60_000, close);
  const netsOn = planOn.has('belts') || planOn.has('cables');
  const farQ = useFactoryView<PlanResponse>('plan?far=1', 300_000, !close && netsOn);
  const plan = (close ? planQ.data : undefined) ?? farQ.data ?? planQ.data;
  // Réseaux électriques : numéros présents, coupés, et masqués pour cette visite (le jeu peut les renuméroter).
  const netIds = useMemo(() => [...new Set((plan?.cables ?? []).flatMap((c) => (c.g === null ? [] : [c.g])))].sort((a, b) => a - b), [plan]);
  const [hiddenNets, setHiddenNets] = useState<ReadonlySet<number>>(() => new Set());
  const deadKey = [...new Set((q.data?.points ?? []).flatMap((p) => (p.pr?.includes('no_power') && p.g !== undefined && p.g >= 0 ? [p.g] : [])))].sort((a, b) => a - b).join(',');
  const deadNets = useMemo(() => new Set(deadKey ? deadKey.split(',').map(Number) : []), [deadKey]);
  const boxes = useMemo(() => new Map((plan?.boxes ?? []).map((b) => [b.id, b])), [plan]);
  const closeBelt = useCallback(() => setBeltSel(null), []);
  const openBelt = useCallback((b: PlanBelt) => {
    if (!drag.current?.moved) setBeltSel(b);
  }, []);

  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBanner error={q.error} />;
  const v = view ?? (focus ? viewAround(focus, aspect) : world ? fit(points, world, aspect) : { x: 0, y: 0, w: 1, h: 1 });
  const bgBounds = bg.data?.url ? bg.data.bounds : null;
  const bgOn = showBg && Boolean(bgBounds);
  vRef.current = v;
  // Taille des repères fixe à l'écran : rayon d'un point ≈ 5 px, unité des repères (joueurs, cible) ≈ 8 px.
  const px = v.w / Math.max(200, svgW);
  const r = 5 * px * mapScale;
  const fr = 8 * px * mapScale;
  // Trois niveaux selon le zoom : près, chaque bâtiment ; moyen, un repère par type et par voisinage ;
  // loin, une bulle par zone d'usine. Les gisements restent toujours à part, dessous.
  const level: 'near' | 'mid' | 'far' = !groupOn || px <= DETAIL_PX ? 'near' : px <= ZONE_PX ? 'mid' : 'far';
  const markSize = (p: Drawn) => (p.k === 'player' || p.k === 'hub' ? r * 6 : r * 4.6) * (p.count > 1 && !p.zone ? 1.15 : 1);
  /** De près, un bâtiment est dessiné à sa vraie taille (s'il en a une et qu'elle reste visible à l'écran). */
  const atScale = px <= DETAIL_PX && Boolean(plan);
  const boxOf = (p: Drawn): PlanBox | null => {
    const b = atScale && p.count === 1 && p.k !== 'hub' ? boxes.get(p.id) : undefined;
    return b && Math.max(b.w, b.h) >= px * 6 ? b : null;
  };
  /** Demi-hauteur à l'écran d'un repère (rectangle orienté compris) : place du titre. */
  const halfOf = (p: Drawn) => {
    const b = boxOf(p);
    if (!b) return markSize(p) / 2;
    const t = (b.a * Math.PI) / 180;
    return b.y - p.y + (Math.abs(b.w * Math.sin(t)) + Math.abs(b.h * Math.cos(t))) / 2;
  };
  const drawn: Drawn[] = (() => {
    const one = (p: MapPoint): Drawn => ({ ...p, count: 1, members: [p] });
    const nodes = shown.filter((p) => p.k === 'node').map(one);
    const rest = shown.filter((p) => p.k !== 'node');
    // Vue rapprochée : le bâtiment le plus haut par-dessus.
    if (level === 'near') return [...nodes, ...(atScale ? [...rest].sort((a, b) => (boxes.get(a.id)?.z ?? Infinity) - (boxes.get(b.id)?.z ?? Infinity) || 0) : rest).map(one)];
    const cell = (level === 'mid' ? 48 : 90) * px;
    const groups = new Map<string, Drawn>();
    const out: Drawn[] = [];
    for (const p of rest) {
      if (!p.b || !GROUPABLE.has(p.k)) {
        out.push(one(p));
        continue;
      }
      const at = `${Math.floor(p.x / cell)}|${Math.floor(p.y / cell)}`;
      const key = level === 'mid' ? `${p.b}|${at}` : at;
      const g = groups.get(key);
      if (!g) {
        const d: Drawn = { ...one(p), ...(level === 'far' ? { zone: true } : {}) };
        groups.set(key, d);
        out.push(d);
        continue;
      }
      g.members.push(p);
      g.count++;
      g.x = g.members.reduce((n, m) => n + m.x, 0) / g.count;
      g.y = g.members.reduce((n, m) => n + m.y, 0) / g.count;
      if (STATE_RANK[p.s] > STATE_RANK[g.s]) g.s = p.s;
      g.id = `grp-${key}`;
    }
    // Bulle de zone : les 3 types de bâtiments les plus nombreux.
    for (const g of out) {
      if (!g.zone) continue;
      const n = new Map<string, number>();
      for (const m of g.members) if (m.b) n.set(m.b, (n.get(m.b) ?? 0) + 1);
      g.kinds = [...n.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k]) => k);
    }
    return [...nodes, ...out];
  })();
  /** Titre d'un repère selon le réglage et le niveau de zoom. */
  const labelOf = (p: Drawn): string | null => {
    if (p.k === 'hub') return p.n;
    if (labelMode === 'off' || p.k === 'node' || p.zone || level === 'far') return null;
    if (level === 'mid' && p.s !== 'bad' && p.s !== 'warn') return null; // au niveau moyen : seulement ce qui demande d'agir
    if (p.k === 'storage' && p.s !== 'warn') return null; // conteneur : seulement presque plein
    // Groupe de machines qui ne font pas toutes la même chose : on parle du type.
    const prod = p.members.every((m) => m.p === p.p) ? (p.p ?? null) : null;
    const head = p.count > 1 ? `${p.count} × ` : '';
    const t = labelMode === 'type' || !prod ? p.n : labelMode === 'product' ? prod : `${p.n} · ${prod}`;
    return `${head}${t.length > 34 ? `${t.slice(0, 33)}…` : t}`;
  };
  // Titres sans chevauchement : les plus importants d'abord (HUB, pannes, à surveiller, machines…), les autres s'effacent.
  const titles = (() => {
    const out = new Map<string, string>();
    const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
    const prio = (p: Drawn) => (p.k === 'hub' ? 0 : p.s === 'bad' ? 1 : p.s === 'warn' ? 2 : p.k === 'machine' ? 3 : p.k === 'generator' ? 4 : p.k === 'extractor' ? 5 : 6);
    const cands = drawn.filter((p) => p.k !== 'node').map((p) => ({ p, t: labelOf(p) })).filter((c): c is { p: Drawn; t: string } => Boolean(c.t)).sort((x, y) => prio(x.p) - prio(y.p));
    for (const { p, t } of cands) {
      const fs = r * (p.k === 'hub' ? 2.4 : 2);
      const w = t.length * fs * 0.56;
      const cy = p.y + halfOf(p) + r * 2.1 - fs * 0.35;
      const box = { x0: p.x - w / 2, x1: p.x + w / 2, y0: cy - fs * 0.6, y1: cy + fs * 0.6 };
      if (placed.some((b) => b.x0 < box.x1 && box.x0 < b.x1 && b.y0 < box.y1 && box.y0 < b.y1)) continue;
      placed.push(box);
      out.set(`${p.k}-${p.id}`, t);
    }
    return out;
  })();

  const zoom = (factor: number) => {
    stopFollow();
    const c = lock && meX !== undefined && meY !== undefined ? { x: meX, y: meY } : { x: v.x + v.w / 2, y: v.y + v.h / 2 };
    const nv = zoomView(v, factor, c.x, c.y, aspect);
    if (lockW.current !== null) lockW.current = nv.w;
    setView(nv);
  };
  const saveAuto = (on: boolean) => {
    try {
      localStorage.setItem(AUTO_KEY, on ? 'on' : 'off');
    } catch {
      /* pour cette visite */
    }
  };
  const toggleAuto = () => {
    const on = !auto;
    saveAuto(on);
    setAuto(on);
    if (!on) return;
    setLock(false);
    lockW.current = null;
    setFollow(false);
    if (focus) setParams({}, { replace: true });
  };
  const toggleLock = () => {
    saveAuto(false);
    setAuto(false);
    if (lock) {
      lockW.current = null;
      return setLock(false);
    }
    // Vue trop large pour suivre quelqu'un : on se rapproche (≈ 250 m) ; ensuite le zoom reste libre.
    lockW.current = v.w > 60_000 ? 25_000 : v.w;
    setLock(true);
  };
  // Un doigt : déplacer (la capture ne démarre qu'au premier vrai déplacement, un toucher reste un clic).
  // Deux doigts : pincer pour zoomer autour du milieu des doigts, et déplacer en même temps.
  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    // Glisser ou appui long sur la carte : ni sélection de texte de la page, ni menu contextuel.
    window.getSelection?.()?.removeAllRanges();
    if (e.pointerType === 'mouse') e.preventDefault();
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [p1, p2] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      pinch.current = { d0: Math.hypot(p1.x - p2.x, p1.y - p2.y) || 1, mid0: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }, v0: v };
      drag.current = null;
      for (const id of pointers.current.keys()) {
        try {
          e.currentTarget.setPointerCapture(id);
        } catch {
          /* pointeur déjà relâché */
        }
      }
      stopFollow();
    } else if (pointers.current.size === 1) {
      drag.current = { px: e.clientX, py: e.clientY, v, moved: false, id: e.pointerId };
    }
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const rect = svg.current!.getBoundingClientRect();
    const pz = pinch.current;
    if (pz && pointers.current.size >= 2) {
      const [p1, p2] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const d = Math.hypot(p1.x - p2.x, p1.y - p2.y) || 1;
      const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      const w = Math.min(MAX_W, Math.max(MIN_W, (pz.v0.w * pz.d0) / d));
      const h = w / aspect;
      if (lockW.current !== null) lockW.current = w;
      // Le point du monde qui était sous le milieu des doigts y reste.
      const wx = pz.v0.x + ((pz.mid0.x - rect.left) / rect.width) * pz.v0.w;
      const wy = pz.v0.y + ((pz.mid0.y - rect.top) / rect.height) * pz.v0.h;
      setView({ x: wx - ((mid.x - rect.left) / rect.width) * w, y: wy - ((mid.y - rect.top) / rect.height) * h, w, h });
      return;
    }
    const dr = drag.current;
    if (!dr) return;
    const dx = ((e.clientX - dr.px) / rect.width) * dr.v.w;
    const dy = ((e.clientY - dr.py) / rect.height) * dr.v.h;
    if (!dr.moved && Math.abs(e.clientX - dr.px) + Math.abs(e.clientY - dr.py) > 6) {
      dr.moved = true;
      stopFollow();
      setLock(false); // déplacer la carte à la main libère le suivi
      lockW.current = null;
      e.currentTarget.setPointerCapture(dr.id);
    }
    if (dr.moved) setView({ ...dr.v, x: dr.v.x - dx, y: dr.v.y - dy });
  };
  const onUp = (e: PointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 1) {
      // Fin du pincement : le doigt restant continue de déplacer la carte, sans déclencher de clic.
      const [[id, pt]] = [...pointers.current.entries()] as [[number, { x: number; y: number }]];
      drag.current = { px: pt.x, py: pt.y, v: vRef.current ?? v, moved: true, id };
    } else if (pointers.current.size === 0) {
      // Laisse passer le clic qui suit un toucher, puis oublie le geste.
      setTimeout(() => (drag.current = null), 0);
    }
  };

  /** « Voir » d'une panne : cadre toutes ses machines (au moins 150 m de large) ; une seule machine : sa fiche s'ouvre. */
  const showNotif = (n: Notif) => {
    const spots = n.spots ?? [];
    if (!spots.length) return;
    setBellOpen(false);
    stopFollow();
    setLock(false);
    lockW.current = null;
    const xs = spots.map((i) => i.x);
    const ys = spots.map((i) => i.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    let w = Math.max(15_000, (Math.max(...xs) - Math.min(...xs)) * 1.8);
    const hNeed = Math.max(15_000 / aspect, (Math.max(...ys) - Math.min(...ys)) * 1.8);
    if (w / hNeed < aspect) w = hNeed * aspect;
    animateTo({ x: cx - w / 2, y: cy - w / aspect / 2, w, h: w / aspect });
    const only = spots.length === 1 ? points.find((p) => `${p.k}:${p.id}` === spots[0]!.id) : undefined;
    if (only) setSelected(only);
  };

  const iconBtn = (on: boolean) => `inline-flex size-11 items-center justify-center rounded-xl ${on ? 'bg-zinc-800 text-accent' : 'text-zinc-300 hover:bg-zinc-800'}`;
  /** Rangée d'icônes au-dessus de la carte : panneaux et cadrages (une seule ligne, même sur téléphone). */
  const toolbar = (
    <div className="flex items-center gap-0.5">
      <BellButton open={bellOpen} onClick={() => { if (!bellOpen && panel === 'prefs') setPanel(null); setBellOpen(!bellOpen); }} className={iconBtn(bellOpen)} />
      <button type="button" className={iconBtn(panel === 'layers')} onClick={() => togglePanel('layers')} aria-pressed={panel === 'layers'} aria-label={tx('Layers')} title={tx('Layers')}>
        <Layers className="size-5" />
      </button>
      <button type="button" className={iconBtn(panel === 'legend')} onClick={() => togglePanel('legend')} aria-pressed={panel === 'legend'} aria-label={tx('Display and legend')} title={tx('Display and legend')}>
        <Info className="size-5" />
      </button>
      <button type="button" className={iconBtn(false)} onClick={() => { stopFollow(); setLock(false); lockW.current = null; if (world) setView(fit(points, world, aspect)); }} aria-label={tx('Center on the factory')} title={tx('Center on the factory')}>
        <Crosshair className="size-5" />
      </button>
      <button type="button" className={iconBtn(false)} onClick={() => { stopFollow(); setLock(false); lockW.current = null; if (world) setView({ x: world.minX, y: world.minY, w: world.maxX - world.minX, h: (world.maxX - world.minX) / aspect }); }} aria-label={tx('Whole world')} title={tx('Whole world')}>
        <Globe className="size-5" />
      </button>
      <button type="button" className={iconBtn(placing)} onClick={() => setPlacing(!placing)} aria-pressed={placing} aria-label={tx('Place a marker')} title={tx('Place a marker')}>
        <StickyNote className="size-5" />
      </button>
      <button type="button" className={iconBtn(panel === 'prefs')} onClick={() => togglePanel('prefs')} aria-expanded={panel === 'prefs'} aria-label={tx('Map preferences')} title={tx('Map preferences')}>
        <SlidersHorizontal className="size-5" />
      </button>
      {isAdmin && bg.data && !expanded && (
        <button type="button" className={iconBtn(panel === 'bg')} onClick={() => togglePanel('bg')} aria-pressed={panel === 'bg'} aria-label={tx('Map background')} title={tx('Map background')}>
          <ImageIcon className="size-5" />
        </button>
      )}
    </div>
  );
  /** Commandes flottantes sur la carte (comme une appli de cartes) : suivre, zoomer, agrandir. */
  const floatBtn = (on: boolean) => `inline-flex size-11 items-center justify-center rounded-xl border shadow-lg ${on ? 'border-accent bg-accent text-zinc-950' : 'border-zinc-700 bg-zinc-950/90 text-zinc-100 hover:bg-zinc-800'}`;
  const floating = (
    <div className="absolute right-2 top-2 flex flex-col gap-2">
      <button type="button" className={floatBtn(lock)} onClick={toggleLock} aria-pressed={lock} aria-label={lock ? tx('Stop following the player') : tx('Follow the player')} title={lock ? tx('Stop following the player') : tx('Follow the player')}>
        <LocateFixed className="size-5" />
      </button>
      <button type="button" className={floatBtn(auto)} onClick={toggleAuto} aria-pressed={auto} aria-label={auto ? tx('Stop automatic framing') : tx('Automatic framing: keep all players on screen')} title={auto ? tx('Stop automatic framing') : tx('Auto: keep all players on screen')}>
        <span className="flex flex-col items-center leading-none">
          <Users className="size-4" />
          <span className="mt-0.5 text-[10px] font-bold">Auto</span>
        </span>
      </button>
      <button type="button" className={floatBtn(false)} onClick={() => zoom(1 / 1.5)} aria-label={tx('Zoom in')} title={tx('Zoom in')}>
        <Plus className="size-5" />
      </button>
      <button type="button" className={floatBtn(false)} onClick={() => zoom(1.5)} aria-label={tx('Zoom out')} title={tx('Zoom out')}>
        <Minus className="size-5" />
      </button>
      <button type="button" className={floatBtn(expanded)} onClick={() => setExpanded(!expanded)} aria-pressed={expanded} aria-label={expanded ? tx('Shrink the map') : tx('Enlarge the map')} title={expanded ? tx('Shrink the map') : tx('Enlarge the map')}>
        {expanded ? <Minimize2 className="size-5" /> : <Maximize className="size-5" />}
      </button>
    </div>
  );
  /** Réseaux, en bas à gauche de la carte : convoyeurs, électricité, puis un bouton par réseau électrique. */
  const networks = (
    <div className="pointer-events-none absolute bottom-2 left-2 right-16 flex flex-wrap items-end gap-2">
      {([['belts', tx('conveyors'), Waypoints], ['cables', tx('power grids'), Zap]] as const).map(([id, label, Icon]) => {
        const on = planOn.has(id);
        const text = on ? tx('Hide the {0}', label) : tx('Show the {0}', label);
        return (
          <button key={id} type="button" className={`pointer-events-auto ${floatBtn(on)}`} onClick={() => set({ hidePlan: toggleIn(prefs.hidePlan, id) })} aria-pressed={on} aria-label={text} title={text}>
            <Icon className="size-5" />
          </button>
        );
      })}
      {planOn.has('cables') && netIds.length > 1 && (
        <div role="group" aria-label={tx('Power grids shown')} className="pointer-events-auto flex max-w-full gap-1 overflow-x-auto rounded-xl border border-zinc-700 bg-zinc-950/90 p-1 shadow-lg">
          {netIds.map((g) => {
            const on = !hiddenNets.has(g);
            const off = deadNets.has(g);
            const text = tx('{0} grid {1}{2}', on ? tx('Hide') : tx('Show#2'), g, off ? tx(' (no power)') : '');
            return (
              <button
                key={g}
                type="button"
                onClick={() => setHiddenNets((cur) => { const next = new Set(cur); if (!next.delete(g)) next.add(g); return next; })}
                aria-pressed={on}
                aria-label={text}
                title={text}
                className={`inline-flex h-9 min-w-9 shrink-0 items-center justify-center gap-1 rounded-lg px-2 text-sm font-bold ${on ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500 line-through'}`}
              >
                <span className="size-2.5 rounded-full" style={{ background: off ? NET_DEAD : netColor(g), opacity: on ? 1 : 0.35 }} aria-hidden /> {g}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
  const sizePicker = (
    <div className="flex items-center gap-2">
      <span className="text-zinc-300">{tx('Icons')}</span>
      <div className="flex items-center gap-0.5 rounded-lg border border-zinc-800 p-0.5" role="group" aria-label={tx('Icon size#2')}>
        {SCALES.map((sc, i) => (
          <button
            key={sc.v}
            type="button"
            onClick={() => set({ mapScale: sc.v })}
            aria-pressed={mapScale === sc.v}
            aria-label={tx('Icons: {0}', sc.label.toLowerCase())}
            title={tx('Icons: {0}', sc.label.toLowerCase())}
            className={`inline-flex min-h-10 min-w-10 items-center justify-center rounded-md font-bold ${mapScale === sc.v ? 'bg-accent/15 text-accent' : 'text-zinc-400 hover:bg-zinc-800'}`}
            style={{ fontSize: `${11 + i * 3}px` }}
          >
            A
          </button>
        ))}
      </div>
    </div>
  );

  // Secteur du plan à dessiner : la vue élargie, arrondie, pour ne pas tout recalculer à chaque image.
  const SECTOR = 20_000;
  const sector = {
    x0: (Math.floor(v.x / SECTOR) - 1) * SECTOR,
    y0: (Math.floor(v.y / SECTOR) - 1) * SECTOR,
    x1: (Math.ceil((v.x + v.w) / SECTOR) + 1) * SECTOR,
    y1: (Math.ceil((v.y + v.h) / SECTOR) + 1) * SECTOR,
  };
  const planPx = Math.ceil(px / 8) * 8;
  const gridStep = v.w > 300_000 ? 100_000 : v.w > 80_000 ? 20_000 : 5_000;
  const grid: number[] = [];
  for (let g = Math.ceil(v.x / gridStep) * gridStep; g < v.x + v.w; g += gridStep) grid.push(g);
  const gridY: number[] = [];
  for (let g = Math.ceil(v.y / gridStep) * gridStep; g < v.y + v.h; g += gridStep) gridY.push(g);
  const counts = (s: MapState) => shown.filter((p) => p.s === s && p.k !== 'node').length;

  const layersPanel = panel === 'layers' && (
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={tx('Layers')}>
        {LAYERS.map((l) => (
          <button
            key={l.id}
            onClick={() => {
              set({ hideLayers: toggleIn(prefs.hideLayers, l.id) });
            }}
            aria-pressed={layers.has(l.id)}
            className={`rounded-full border px-3 py-1 text-sm ${layers.has(l.id) ? 'border-accent text-accent' : 'border-zinc-700 text-zinc-500'}`}
          >
            {l.label}
          </button>
        ))}
        {([['belts', tx('Conveyors'), true], ['pipes', tx('Pipes and rails'), Boolean(plan && plan.pipes.length + plan.rails.length)], ['cables', tx('Power grids'), true]] as [string, string, boolean][]).filter(([, , ok]) => ok).map(([id, label]) => (
          <button
            key={id}
            onClick={() => {
              set({ hidePlan: toggleIn(prefs.hidePlan, id) });
            }}
            aria-pressed={planOn.has(id)}
            title={id === 'pipes' ? tx('Visible when zoomed in') : undefined}
            className={`rounded-full border px-3 py-1 text-sm ${planOn.has(id) ? 'border-accent text-accent' : 'border-zinc-700 text-zinc-500'}`}
          >
            {label}
          </button>
        ))}
        {layers.has('nodes') && nodeTypes.length > 0 && (
          <div className="mt-1 flex w-full flex-wrap items-center gap-1.5" role="group" aria-label={tx('Filter resource nodes')}>
            <span className="text-sm text-zinc-400">{tx('Nodes:')}</span>
            {(['Pure', 'Normal', 'Impure'] as const).map((pu) => (
              <button
                key={pu}
                onClick={() => {
                  set({ hidePurity: toggleIn(prefs.hidePurity, pu) });
                }}
                aria-pressed={purities.has(pu)}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm ${purities.has(pu) ? 'border-accent text-zinc-100' : 'border-zinc-700 text-zinc-500'}`}
              >
                <span className="size-2.5 rounded-full" style={{ background: PURITY_COLOR[pu] }} aria-hidden />
                {pu === 'Pure' ? tx('Pure') : pu === 'Normal' ? tx('Normal#2') : tx('Impure')}
              </button>
            ))}
            <button onClick={() => setNodeRes(null)} aria-pressed={!nodeRes} className={`rounded-full border px-3 py-1 text-sm ${!nodeRes ? 'border-accent text-accent' : 'border-zinc-700 text-zinc-500'}`}>{tx('All#2')}</button>
            {nodeTypes.map((t) => (
              <button
                key={t.c}
                onClick={() => setNodeRes(nodeRes === t.c ? null : t.c)}
                aria-pressed={nodeRes === t.c}
                title={t.n}
                className={`flex items-center gap-1 rounded-full border py-0.5 pl-1 pr-2.5 text-sm ${nodeRes === t.c ? 'border-accent text-zinc-100' : 'border-zinc-700 text-zinc-400'}`}
              >
                {iconSet.has(t.c) && <img src={`/api/factory/icons/${t.c}`} alt="" className="size-6" />}
                {t.n} <span className="text-zinc-500">{t.count}</span>
              </button>
            ))}
          </div>
        )}
        <button onClick={() => set({ mapNotes: !showNotes })} aria-pressed={showNotes} className={`rounded-full border px-3 py-1 text-sm ${showNotes ? 'border-accent text-accent' : 'border-zinc-700 text-zinc-500'}`}>{tx('Shared markers')}{' '}{notesQ.data?.notes.length ? <span className="text-zinc-500">{notesQ.data.notes.length}</span> : null}
        </button>
        <div className="mt-1 flex w-full flex-wrap items-center gap-1.5" role="group" aria-label={tx('Collectibles')}>
          <span className="text-sm text-zinc-400">{tx('To collect:')}</span>
          {COLLECT.map((c) => {
            const n = c.kinds.reduce((a, k) => {
              const x = collectQ.data?.counts[k];
              return { known: a.known + (x?.known ?? 0), collected: a.collected + (x?.collected ?? 0) };
            }, { known: 0, collected: 0 });
            return (
              <button
                key={c.id}
                onClick={() => {
                  set({ hideCollect: toggleIn(prefs.hideCollect, c.id) });
                }}
                aria-pressed={collect.has(c.id)}
                title={tx('{0} left of {1} spotted', n.known - n.collected, n.known)}
                className={`flex items-center gap-1 rounded-full border py-0.5 pl-1 pr-2.5 text-sm ${collect.has(c.id) ? 'border-accent text-zinc-100' : 'border-zinc-700 text-zinc-500'}`}
              >
                <img src={`/api/factory/icons/${c.icon}`} alt="" className="size-6" />
                {c.label} <span className="text-zinc-500">{n.known - n.collected}</span>
              </button>
            );
          })}
          <button onClick={() => set({ mapTaken: !showTaken })} aria-pressed={showTaken} className={`rounded-full border px-3 py-1 text-sm ${showTaken ? 'border-accent text-accent' : 'border-zinc-700 text-zinc-500'}`}>{tx('Also show collected ones')}</button>
        </div>
        {bg.data?.url && (
          <button
            onClick={() => set({ mapBg: !showBg })}
            aria-pressed={showBg}
            className={`rounded-full border px-3 py-1 text-sm ${showBg ? 'border-accent text-accent' : 'border-zinc-700 text-zinc-500'}`}
          >{tx('Map background')}</button>
        )}
      </div>
  );

  const legendPanel = panel === 'legend' && (
        <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
          <div className="flex w-full flex-wrap items-center gap-1.5" role="radiogroup" aria-label={tx('Labels on the map')}>
            <span className="text-sm text-zinc-400">{tx('Labels:')}</span>
            {([['off', tx('None#2')], ['type', 'Type'], ['product', tx('Product')], ['both', tx('Both')]] as [LabelMode, string][]).map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={labelMode === k} onClick={() => set({ mapLabels: k })} className={`rounded-full border px-3 py-1 text-sm ${labelMode === k ? 'border-accent text-accent' : 'border-zinc-700 text-zinc-400'}`}>
                {l}
              </button>
            ))}
          </div>
          <div className="flex w-full flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => set({ mapGroup: !groupOn })} aria-pressed={groupOn} className={`rounded-full border px-3 py-1 text-sm ${groupOn ? 'border-accent text-accent' : 'border-zinc-700 text-zinc-400'}`}>{tx('Group by zoom level')}</button>
            <span className="text-zinc-500">{groupOn ? (level === 'near' ? tx('detailed view') : level === 'mid' ? tx('view by type') : tx('view by area')) : tx('everything is shown one by one')}</span>
          </div>
          <div className="flex w-full flex-wrap items-center justify-between gap-2">{sizePicker}<span className="font-semibold text-zinc-300">{tx('{0} items', shown.filter((p) => p.k !== 'node').length)}</span></div>
          {(['ok', 'warn', 'bad', 'idle'] as MapState[]).map((s) => (
            <span key={s} className="inline-flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-full" style={{ background: STATE_FILL[s] }} /> {STATE_LABEL[s]} · {counts(s)}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5"><span className="inline-block size-2.5 rounded-full" style={{ background: STATE_FILL.info }} />{' '}{tx('logistics and storage')}</span>
          <span className="inline-flex items-center gap-1.5"><span className="inline-block size-2.5 rounded-full bg-accent" /> {tx('players')}</span>
          {visibleKinds.has('node') && iconSet.size > 0 && (
            <span className="inline-flex items-center gap-2">{tx('nodes:')}{(['Pure', 'Normal', 'Impure'] as const).map((k) => (
                <span key={k} className="inline-flex items-center gap-1">
                  <span className="inline-block size-2.5 rounded-full border-2" style={{ borderColor: PURITY_COLOR[k] }} /> {PURITY_LABEL[k]}
                </span>
              ))}
            </span>
          )}
          <span className="w-full text-zinc-500">{tx('Drag to move, pinch or scroll to zoom. {0} Updated {1}.', bg.data?.source === 'frm' ? tx('Background: map from the FRM mod installed on the server.') : bg.data?.source === 'upload' ? tx('Background: imported image.') : tx('No map background.'), formatTime(q.data?.at ?? null))}</span>
        </div>
  );

  return (
    <div className="space-y-4">
      {!expanded && layersPanel}

      {lock && !me && online.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-accent/50 bg-accent/10 p-3 text-sm">
          <LocateFixed className="size-5 shrink-0 text-accent" aria-hidden />
          {online.length === 0 ? (
            <span className="text-zinc-300">{tx('No player online to follow right now.')}</span>
          ) : (
            <>
              <span className="text-zinc-300">{tx('Player to follow:')}</span>
              {online.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setMeName(p.name);
                  }}
                  className="min-h-9 rounded-full border border-zinc-700 px-3 font-semibold text-zinc-200"
                >
                  {p.name}
                </button>
              ))}
            </>
          )}
        </div>
      )}
      {placing && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-2xl border border-accent/60 bg-accent/10 p-3">
          <StickyNote className="size-5 shrink-0 text-accent" aria-hidden />
          <span className="min-w-0 flex-1 font-semibold">{tx('Tap the map where the marker should go')}</span>
          {(() => {
            const mine = online.find((p) => p.name === linked);
            return mine ? (
              <Button
                variant="primary"
                onClick={() => {
                  setPlacing(false);
                  setDraft({ x: mine.location.x, y: mine.location.y, z: mine.location.z ?? null });
                }}
              >{tx('At my position')}</Button>
            ) : null;
          })()}
          <Button variant="ghost" onClick={() => setPlacing(false)}>{tx('Cancel')}</Button>
        </div>
      )}
      {focus && (
        <GuidanceBar
          label={focusAction ? null : focus.label}
          target={focus}
          me={me && me.location ? { name: me.name, x: me.location.x, y: me.location.y } : null}
          players={online.map((p) => p.name)}
          onPickPlayer={(n) => {
            setMeName(n);
            setFollow(true);
          }}
          follow={follow}
          onFollow={() => setFollow(true)}
          onClear={() => setParams({}, { replace: true })}
        />
      )}

      <Card
        actions={expanded ? undefined : toolbar}
        className="p-3"
      >
        {!expanded && legendPanel}
        <div
          className={expanded ? 'fixed inset-0 z-[55] flex flex-col gap-2 bg-zinc-950 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-[max(0.5rem,env(safe-area-inset-top))]' : ''}
          role={expanded ? 'dialog' : undefined}
          aria-modal={expanded || undefined}
          aria-label={expanded ? tx('Enlarged map') : undefined}
        >
        {expanded && <div className="flex flex-wrap items-center justify-between gap-2 px-1">{toolbar}<span className="text-sm text-zinc-400">{tx('{0} items', shown.filter((p) => p.k !== 'node').length)}</span></div>}
        {expanded && (layersPanel || legendPanel) && <div className="max-h-[33dvh] shrink-0 overflow-y-auto px-1">{layersPanel}{legendPanel}</div>}
        <div className={`map-surface relative select-none ${expanded ? 'flex min-h-0 flex-1' : ''}`} onContextMenu={(e) => e.preventDefault()}>
        <svg
          ref={svg}
          viewBox={`${v.x} ${v.y} ${v.w} ${v.h}`}
          className={`w-full touch-none cursor-grab rounded-lg bg-zinc-950 active:cursor-grabbing ${expanded ? 'min-h-0 flex-1' : 'h-[48dvh] min-h-[260px] md:h-[calc(100dvh-21rem)] md:min-h-[340px]'}`}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onClick={(e) => {
            if (!placing || drag.current?.moved || !svg.current) return;
            const m = svg.current.getScreenCTM();
            if (!m) return;
            const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
            setPlacing(false);
            setDraft({ x: pt.x, y: pt.y, z: null });
          }}
          role="img"
          aria-label={tx('Factory map')}
        >
          {bgOn && bgBounds && (
            <image
              href={bg.data!.url!}
              x={bgBounds.minX}
              y={bgBounds.minY}
              width={bgBounds.maxX - bgBounds.minX}
              height={bgBounds.maxY - bgBounds.minY}
              preserveAspectRatio="none"
              opacity={0.8}
              className="pointer-events-none"
            />
          )}
          {grid.map((g) => <line key={`x${g}`} x1={g} x2={g} y1={v.y} y2={v.y + v.h} stroke={bgOn ? "rgba(255,255,255,0.08)" : "#27272a"} strokeWidth={v.w / 900} />)}
          {gridY.map((g) => <line key={`y${g}`} y1={g} y2={g} x1={v.x} x2={v.x + v.w} stroke={bgOn ? "rgba(255,255,255,0.08)" : "#27272a"} strokeWidth={v.w / 900} />)}
          {[...drawn.filter((p) => p.k === 'node'), null, ...drawn.filter((p) => p.k !== 'node' && !worstFault(p.members)), ...drawn.filter((p) => p.k !== 'node' && worstFault(p.members))].map((p) => {
            // Bâtiments en défaut dessinés en dernier, pour que leur pastille ne soit jamais cachée.
            // Entre les gisements (dessous) et les bâtiments (dessus) : le plan au sol.
            if (!p) return plan ? (
              <g key="plan">
                {atScale ? (
                  <PlanLayer plan={plan} belts={planOn.has('belts')} pipes={planOn.has('pipes')} {...sector} px={planPx} selected={beltSel?.id ?? null} onBelt={openBelt} />
                ) : (
                  planOn.has('belts') && <FarBelts belts={plan.belts} />
                )}
                {planOn.has('cables') && <CableLayer cables={plan.cables} hidden={hiddenNets} dead={deadNets} px={px} />}
              </g>
            ) : null;
            const isNode = p.k === 'node';
            // Le type de défaut donne la couleur et la pastille ; sinon la couleur de l'état.
            const fault = worstFault(p.members);
            const fill = fault ? FAULT_COLOR[fault] : STATE_FILL[p.s];
            const group = p.count > 1;
            const onClick = (e: { stopPropagation: () => void }) => {
              e.stopPropagation();
              if (drag.current?.moved) return;
              if (!group) return setSelected(p);
              // Groupe : on zoome dessus pour les distinguer.
              stopFollow();
              setLock(false);
              lockW.current = null;
              const xs = p.members.map((m) => m.x);
              const ys = p.members.map((m) => m.y);
              const w = Math.max(DETAIL_W * 0.8, (Math.max(...xs) - Math.min(...xs)) * 1.6);
              const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
              const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
              animateTo({ x: cx - w / 2, y: cy - w / aspect / 2, w, h: w / aspect });
            };
            // Arrêt complet : halo et clignotement.
            const starving = Boolean(prefs.blink && fault && STOPS.has(fault));
            if (isNode) {
              // Gisement libre : discret, sous les bâtiments ; cercle de la couleur de la pureté et abréviation.
              return (
                <g key={`node-${p.id}`} onClick={onClick} className="cursor-pointer" opacity={0.8}>
                  <NodeGlyph x={p.x} y={p.y} u={r * 1.5} color={PURITY_COLOR[p.pu ?? 'Normal']} code={level === 'far' ? '' : resourceCode(p.c)} />
                  <title>{`${p.n}${p.d ? ` — ${p.d}` : ''}`}</title>
                </g>
              );
            }
            const big = p.k === 'player' || p.k === 'hub';
            const size = markSize(p);
            const box = boxOf(p);
            const half = size / 2;
            // Place de la pastille de défaut : coin le plus haut du bâtiment, ou coin haut gauche du repère.
            const corner = box ? topCorner(box) : { x: p.x - half, y: p.y - half };
            const below = halfOf(p);
            const sel = selected?.id === p.id;
            const title = titles.get(`${p.k}-${p.id}`);
            if (p.zone) {
              // Bulle de zone : nombre de bâtiments, bordure de la couleur de l'état le plus grave, lettres des types dominants.
              const letters = (p.kinds ?? []).map((k) => letterOf('machine', k, undefined, '?')).join(' ');
              const h = r * 4.6;
              const w = Math.max(h, (String(p.count).length + letters.length * 0.62) * r * 1.6 + r * 3);
              return (
                <g key={`zone-${p.id}`} onClick={onClick} className={`cursor-pointer ${starving ? 'map-blink' : ''}`}>
                  <rect x={p.x - w / 2} y={p.y - h / 2} width={w} height={h} rx={h / 2} fill="#09090b" fillOpacity={0.9} stroke={fill} strokeWidth={r * 0.7} />
                  <text x={p.x} y={p.y} fontSize={r * 2} fontWeight={800} fill="#fafafa" textAnchor="middle" dominantBaseline="central" className="pointer-events-none select-none">
                    {p.count}
                    <tspan fill="#a1a1aa" fontWeight={700}>{letters ? ` ${letters}` : ''}</tspan>
                  </text>
                  <title>{tx('Area: {0} buildings{1}', p.count, p.s === 'bad' ? tx(' — at least one stopped') : p.s === 'warn' ? tx(' — at least one needs attention') : '')}</title>
                </g>
              );
            }
            return (
              <g key={`${p.k}-${p.id}`} onClick={onClick} className={`cursor-pointer ${starving ? 'map-blink' : ''}`}>
                {!box && <circle cx={p.x} cy={p.y} r={Math.max(half * 1.25, v.w / 70)} fill="transparent" />}
                {starving && (
                  <>
                    <circle cx={p.x} cy={p.y} r={half * 1.35} fill="#ef4444" fillOpacity={0.18} className="pointer-events-none" />
                    <circle cx={p.x} cy={p.y} r={half * 1.8} fill="none" stroke="#f87171" strokeWidth={r * 0.45} className="map-halo pointer-events-none" />
                  </>
                )}
                {box ? (
                  <BuildingGlyph box={box} color={fill} letter={letterOf(p.k, p.b, p.c, p.n)} size={Math.min(r * 3, Math.min(box.w, box.h) * 0.6)} line={Math.max(30, px * 1.5)} selected={sel} />
                ) : (
                <Glyph shape={shapeOf(p.k)} x={p.x} y={p.y} u={p.k === 'hub' ? half * 0.62 : half * 0.78} color={fill} letter={level === 'far' && p.k !== 'hub' ? '' : letterOf(p.k, p.b, p.c, p.n)} selected={sel} />
                )}
                {group && (
                  <g className="pointer-events-none">
                    <circle cx={p.x + half} cy={p.y - half} r={r * 1.5} fill="#fa9549" stroke="#09090b" strokeWidth={r * 0.25} />
                    <text x={p.x + half} y={p.y - half} fontSize={r * 1.6} fontWeight={800} fill="#09090b" textAnchor="middle" dominantBaseline="central">
                      {p.count}
                    </text>
                  </g>
                )}
                {fault && fault !== 'derailed' && (
                  <FaultBadge fault={fault} x={corner.x} y={corner.y} u={r * 1.5} pct={fault === 'slow' ? Math.min(...p.members.filter((m) => faultOf(m) === 'slow').map((m) => m.e ?? 100)) : undefined} />
                )}
                {title && (
                  <text x={p.x} y={p.y + below + r * 2.1} fill="#e4e4e7" fontSize={r * (big ? 2.4 : 2)} fontWeight={600} textAnchor="middle" stroke="#09090b" strokeWidth={r * 0.55} paintOrder="stroke" className="pointer-events-none select-none">
                    {title}
                  </text>
                )}
                <title>{group ? `${p.count} × ${p.n}${p.p ? ` — ${p.p}` : ''}` : `${p.n}${p.d ? ` — ${p.d}` : ''}${fault ? ` — ${FAULT_LABEL[fault]}` : ''}`}</title>
              </g>
            );
          })}
          {showNotes &&
            (notesQ.data?.notes ?? []).map((n) => {
              const st = NOTE_STYLE[n.kind];
              return (
                <g
                  key={`note-${n.id}`}
                  className="cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!drag.current?.moved) setNoteSel(n);
                  }}
                >
                  <path d={`M${n.x} ${n.y} l${-fr * 0.9} ${-fr * 1.6} a${fr * 1.1} ${fr * 1.1} 0 1 1 ${fr * 1.8} 0 z`} fill={st.color} stroke="#09090b" strokeWidth={fr * 0.2} />
                  <text x={n.x} y={n.y - fr * 2.05} fontSize={fr * 1.1} textAnchor="middle" dominantBaseline="central" className="pointer-events-none select-none">
                    {st.glyph}
                  </text>
                  <text x={n.x + fr * 1.4} y={n.y - fr * 1.9} fontSize={fr * 1.15} fontWeight={700} fill="#fafafa" stroke="#09090b" strokeWidth={fr * 0.3} paintOrder="stroke" className="pointer-events-none select-none">
                    {n.text.length > 28 ? `${n.text.slice(0, 27)}…` : n.text}
                  </text>
                  <title>{tx('{0} — {1} (by {2})', st.label, n.text, n.authorName)}</title>
                </g>
              );
            })}
          {collectShown.map((c) => {
            const ready = Boolean(c.pod?.verdict?.ready || (c.pod && !c.pod.item && !c.pod.power));
            return (
              <g
                key={`col-${c.id}`}
                className="cursor-pointer"
                opacity={c.collected ? 0.35 : 1}
                onClick={() => {
                  if (!drag.current?.moved) setCollectSel(c);
                }}
              >
                <circle cx={c.x} cy={c.y} r={fr * 1.6} fill="transparent" />
                <CollectGlyph kind={c.kind} x={c.x} y={c.y} u={fr * 1.1} ring={c.collected ? '#52525b' : c.kind === 'pod' ? (ready ? '#34d399' : '#38bdf8') : '#09090b'} />
                <title>{`${c.label}${c.collected ? tx(' — collected') : c.pod?.item ? ` — ${c.pod.item.amount} × ${c.pod.item.name}` : c.pod?.power ? ` — ${c.pod.power} MW` : ''}`}</title>
              </g>
            );
          })}
          {fresh.map((p) => {
            // Panne récente : halo autour de la machine (à sa vraie taille de près) ; le détail est dans la cloche.
            const b = atScale ? boxes.get(p.id) : undefined;
            const c = b ?? p;
            const rad = Math.max(fr * 2.2, b ? Math.hypot(b.w, b.h) * 0.56 : 0);
            return (
              <g key={`fresh-${p.k}-${p.id}`} className="pointer-events-none" aria-hidden>
                <circle cx={c.x} cy={c.y} r={rad} fill="#f97316" fillOpacity={0.12} stroke="#fb923c" strokeWidth={fr * 0.28} />
                {prefs.blink && <circle cx={c.x} cy={c.y} r={rad} fill="none" stroke="#fdba74" strokeWidth={fr * 0.35} className="map-halo" />}
              </g>
            );
          })}
          {visibleKinds.has('player') &&
            [...online]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((p, i) => (
                <PlayerMarker
                  key={p.id}
                  name={p.name}
                  {...(() => {
                    const t = tracks.current.get(p.id);
                    return t ? displayPos(t, performance.now()) : { x: p.location.x, y: p.location.y };
                  })()}
                  heading={p.heading}
                  unit={fr}
                  color={p.name === linked ? '#fa9549' : PLAYER_COLORS[i % PLAYER_COLORS.length]!}
                  mine={p.name === linked}
                  onSelect={() => {
                    if (!drag.current?.moved) setSelected({ id: p.id, k: 'player', s: 'info', n: p.name, d: `${Math.round(p.hp)} PV`, x: p.location.x, y: p.location.y });
                  }}
                />
              ))}
          {visibleKinds.has('player') &&
            (() => {
              // Joueurs et HUB hors champ, quel que soit le mode : flèche au bord de la carte, avec nom et distance
              // (depuis le joueur suivi ; depuis le centre de la carte pour lui-même ou si on ne sait pas qui il est).
              const placed: { x: number; y: number }[] = [];
              const marks = (prefs.arrowPlayers ? [...online] : [])
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((p, i) => ({
                  id: p.id,
                  at: tracks.current.get(p.id)?.disp ?? p.location,
                  color: p.name === linked ? '#fa9549' : PLAYER_COLORS[i % PLAYER_COLORS.length]!,
                  label: `${p.name}${p.name === linked ? ` ${tx('(you)')}` : ''}`,
                  hub: false,
                }));
              // Le HUB aussi, pour retrouver la base d'un coup d'œil.
              const hub = prefs.arrowHub && points.find((p) => p.k === 'hub' && p.b !== 'Build_SpaceElevator_C');
              if (hub) marks.unshift({ id: 'hub', at: { x: hub.x, y: hub.y, z: 0 }, color: '#fafafa', label: 'HUB', hub: true });
              return marks.map((p) => {
                const at = p.at;
                const e = edgePoint(at, v, { side: 26 * px, right: 74 * px });
                if (!e) return null;
                const left = e.x < v.x + v.w / 2;
                const top = e.y < v.y + v.h / 2;
                // Deux joueurs dans la même direction : les flèches s'empilent vers le centre.
                while (placed.some((o) => Math.abs(o.x - e.x) < 150 * px && Math.abs(o.y - e.y) < 40 * px)) e.y += (top ? 44 : -44) * px;
                placed.push(e);
                const from = me && me.id !== p.id ? me.location : { x: v.x + v.w / 2, y: v.y + v.h / 2 };
                const m = Math.hypot(at.x - from.x, at.y - from.y) / 100;
                return (
                  <g key={`edge-${p.id}`} className="pointer-events-none">
                    <path d={`M${12 * px} 0 L${-8 * px} ${-9 * px} L${-3 * px} 0 L${-8 * px} ${9 * px} Z`} transform={`translate(${e.x} ${e.y}) rotate(${e.angle})`} fill={p.color} stroke="#09090b" strokeWidth={2 * px} />
                    <text x={e.x} y={e.y + (top ? 26 : -18) * px} fontSize={13 * px} fontWeight={p.hub ? 800 : 700} fill={p.hub ? '#fa9549' : '#fafafa'} stroke="#09090b" strokeWidth={3 * px} paintOrder="stroke" textAnchor={left ? 'start' : 'end'} className="select-none">
                      {p.label} · {m >= 1000 ? `${(m / 1000).toLocaleString(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km` : `${Math.round(m)} m`}
                    </text>
                  </g>
                );
              });
            })()}
          {focus && me?.location && (
            <g className="pointer-events-none" aria-hidden>
              <line x1={me.location.x} y1={me.location.y} x2={focus.x} y2={focus.y} stroke="#fa9549" strokeWidth={fr / 5} strokeDasharray={`${fr * 0.8} ${fr * 0.6}`} opacity={0.9} />
            </g>
          )}
          {focus && (
            <g className="pointer-events-none" aria-hidden>
              {/* unité du repère : taille constante à l'écran, quel que soit le zoom */}
              {focus.spots.map((s, i) => (
                <circle key={i} cx={s.x} cy={s.y} r={fr * 0.9} fill="none" stroke="#fafafa" strokeWidth={fr / 6} opacity={0.9} />
              ))}
              <line x1={focus.x - fr * 3.2} x2={focus.x - fr * 1.4} y1={focus.y} y2={focus.y} stroke="#fa9549" strokeWidth={fr / 4} />
              <line x1={focus.x + fr * 1.4} x2={focus.x + fr * 3.2} y1={focus.y} y2={focus.y} stroke="#fa9549" strokeWidth={fr / 4} />
              <line y1={focus.y - fr * 3.2} y2={focus.y - fr * 1.4} x1={focus.x} x2={focus.x} stroke="#fa9549" strokeWidth={fr / 4} />
              <line y1={focus.y + fr * 1.4} y2={focus.y + fr * 3.2} x1={focus.x} x2={focus.x} stroke="#fa9549" strokeWidth={fr / 4} />
              <circle cx={focus.x} cy={focus.y} r={fr * 1.6} fill="none" stroke="#fa9549" strokeWidth={fr / 4}>
                <animate attributeName="r" values={`${fr * 1.3};${fr * 2.4};${fr * 1.3}`} dur="1.6s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="1;0.3;1" dur="1.6s" repeatCount="indefinite" />
              </circle>
              <text x={focus.x + fr * 3.6} y={focus.y - fr * 0.6} fill="#fdba74" fontSize={fr * 1.7} fontWeight={600} stroke="#09090b" strokeWidth={fr / 4} paintOrder="stroke">{tx('Act here')}</text>
            </g>
          )}
        </svg>
        {floating}
        {networks}
        {panel === 'prefs' && <MapPrefsPanel onClose={closePrefs} />}
        {bellOpen && <NotifPanel onClose={closeBell} onShow={showNotif} />}
        </div>
        {/* Carte agrandie : légende repliée au départ et limitée en hauteur, la carte garde la place. */}
        <div className={expanded ? 'max-h-[33dvh] shrink-0 overflow-y-auto' : ''}>
          <MapLegend open={expanded ? bigLegend : legendOpen} onToggle={expanded ? () => setBigLegend(!bigLegend) : toggleLegend} purity={PURITY_COLOR} />
        </div>
        </div>
      </Card>

      {panel === 'bg' && isAdmin && bg.data && <MapBackgroundSettings meta={bg.data} />}

      {actions.length > 0 && (
        <ActionPager
          item={actions[Math.min(pi, actions.length - 1)]!}
          index={Math.min(pi, actions.length - 1)}
          total={actions.length}
          onGo={go}
          onOpen={setSheet}
        />
      )}
      <ActionSheet it={sheet} onClose={() => setSheet(null)} />



      <DeviceSheet point={selected} onClose={() => setSelected(null)} />
      <BeltSheet belt={beltSel} onClose={closeBelt} />
      <NoteForm at={draft} onClose={() => setDraft(null)} />
      <NoteSheet
        note={noteSel}
        onClose={() => setNoteSel(null)}
        onGuide={(n) => {
          setNoteSel(null);
          const href = mapLink({ location: { x: n.x, y: n.y }, title: n.text, spots: [] });
          if (href) setParams(new URLSearchParams(href.split('?')[1]), { replace: true });
          setFollow(true);
          setLock(false);
        }}
      />
      <CollectibleSheet
        item={collectSel}
        onClose={() => setCollectSel(null)}
        onGuide={(c) => {
          setCollectSel(null);
          const href = mapLink({ location: { x: c.x, y: c.y }, title: c.label, spots: [] });
          if (href) setParams(new URLSearchParams(href.split('?')[1]), { replace: true });
          setFollow(true);
          setLock(false);
        }}
      />
    </div>
  );
}

/** C · Sélecteur d'actions sous la carte, sur une seule ligne : ‹ action › (toucher l'action ouvre le détail). */
function ActionPager({ item, index, total, onGo, onOpen }: { item: TodoItem; index: number; total: number; onGo: (d: number) => void; onOpen: (it: TodoItem) => void }) {
  const p = PRIO[item.priority];
  return (
    <div className={`flex items-center gap-2 rounded-2xl border p-1.5 ${p.card}`}>
      <Button variant="ghost" className="min-h-11 min-w-11 shrink-0 px-2" onClick={() => onGo(-1)} aria-label={tx('Previous action')}>
        <ChevronLeft className="size-5" />
      </Button>
      <button type="button" onClick={() => onOpen(item)} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left">
        <span className={`inline-flex size-8 shrink-0 items-center justify-center rounded-lg ${p.icon}`}>
          <ActionIcon it={item} className="size-4" />
        </span>
        <span className="min-w-0 flex-1 truncate font-semibold">{item.short}</span>
        <Bearing it={item} />
        <span className="shrink-0 text-xs tabular-nums text-zinc-400">
          {index + 1}/{total}
        </span>
      </button>
      <Button variant="primary" className="min-h-11 min-w-11 shrink-0 px-2" onClick={() => onGo(1)} aria-label={tx('Next action')}>
        <ChevronRight className="size-5" />
      </Button>
    </div>
  );
}

const DIRS = [tx('north'), tx('northeast'), tx('east'), tx('southeast'), tx('south'), tx('southwest'), tx('west'), tx('northwest')];

/** Bandeau de guidage : distance et direction du joueur vers la cible, choix du joueur suivi. */
function GuidanceBar({
  label,
  target,
  me,
  players,
  onPickPlayer,
  follow,
  onFollow,
  onClear,
}: {
  label: string | null;
  target: { x: number; y: number };
  me: { name: string; x: number; y: number } | null;
  players: string[];
  onPickPlayer: (name: string) => void;
  follow: boolean;
  onFollow: () => void;
  onClear: () => void;
}) {
  const dx = me ? target.x - me.x : 0;
  const dy = me ? target.y - me.y : 0;
  const dist = Math.round(Math.hypot(dx, dy) / 100);
  const bearing = Math.round(((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360);
  const arrived = me !== null && dist < 15;
  return (
    <div className="space-y-2 rounded-2xl border border-accent/50 bg-accent/10 p-3">
      <div className="flex items-center gap-3">
        <MapPin className="size-5 shrink-0 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          {label && <div className="truncate font-semibold text-zinc-100">{label}</div>}
          {me ? (
            arrived ? (
              <div className="font-semibold text-emerald-300">{tx('{0}: right here', me.name)}</div>
            ) : (
              <div className="flex flex-wrap items-center gap-x-2 text-sm text-zinc-200" aria-live="polite">
                <span className="font-semibold">{me.name}</span>
                <span className="inline-flex items-center gap-1 font-bold tabular-nums text-accent">
                  <ArrowUp className="size-4" style={{ transform: `rotate(${bearing}deg)` }} aria-hidden />
                  {dist >= 1000 ? `${(dist / 1000).toFixed(1)} km` : `${dist} m`}
                </span>
                <span className="text-zinc-400">{tx('to the {0}', DIRS[Math.round(bearing / 45) % 8])}</span>
              </div>
            )
          ) : (
            <div className="text-sm text-zinc-400">{players.length ? tx('Choose the player to guide') : tx('No player online: the map stays centered on the target')}</div>
          )}
        </div>
        {!follow && (
          <Button variant="ghost" className="min-h-10 shrink-0 gap-1.5 border border-accent/50 px-3 text-accent" onClick={onFollow} aria-label={tx('Resume guidance')}>
            <Navigation className="size-4" aria-hidden /> <span className="hidden sm:inline">{tx('Guide')}</span>
          </Button>
        )}
        <Button variant="ghost" className="min-h-10 shrink-0 px-2" onClick={onClear} aria-label={tx('Clear the marker')}>
          <X className="size-4" />
        </Button>
      </div>
      {players.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={tx('Player to guide')}>
          {players.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={me?.name === n}
              onClick={() => onPickPlayer(n)}
              className={`min-h-9 rounded-full border px-3 text-sm font-semibold ${me?.name === n ? 'border-accent bg-accent/15 text-accent' : 'border-zinc-700 text-zinc-300'}`}
            >
              {n}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
