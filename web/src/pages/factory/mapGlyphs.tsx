import { FAULT_COLOR, FAULT_LABEL, type Fault } from '../../lib/faults';
import { BELT_COLOR, netColor } from './PlanLayer';
import type { ReactNode } from 'react';
import type { CollectibleKind, MapKind } from '../../api/types';
import { LANG, tx } from '../../i18n';

/**
 * Repères de la carte, famille « formes + lettre » : la forme dit la catégorie, la couleur l'état,
 * la lettre le type exact (C = constructeur, A = assembleuse…). Le HUB est une pastille « HUB ».
 * Aucune image : tout est dessiné, lisible à toutes les tailles.
 */

export type Shape = 'square' | 'triangle' | 'diamond' | 'hollow' | 'pentagon' | 'dot' | 'hub' | 'circle';

export function shapeOf(k: MapKind): Shape {
  switch (k) {
    case 'machine':
      return 'square';
    case 'extractor':
      return 'triangle';
    case 'generator':
      return 'diamond';
    case 'storage':
      return 'hollow';
    case 'station':
      return 'pentagon';
    case 'hub':
      return 'hub';
    case 'train':
    case 'vehicle':
    case 'drone':
      return 'dot';
    default:
      return 'circle';
  }
}

/** Abréviation d'une ressource, d'après sa classe (gisements et foreuses). */
const code = (en: string, fr: string) => (LANG === 'fr' ? fr : en);
const RESOURCE: [RegExp, string][] = [
  [/OreIron/i, 'Fe'],
  [/OreCopper/i, 'Cu'],
  [/Stone/i, code('Li', 'Ca')],
  [/Coal/i, code('Co', 'Ch')],
  [/OreGold/i, 'Ct'],
  [/RawQuartz/i, 'Q'],
  [/Sulfur/i, 'S'],
  [/OreBauxite/i, 'Bx'],
  [/OreUranium/i, 'U'],
  [/LiquidOil|Oil/i, code('Oi', 'Pé')],
  [/Water/i, code('Wa', 'Ea')],
  [/NitrogenGas/i, 'N'],
  [/SAM/i, 'Sm'],
  [/Geyser/i, 'Gy'],
];
export function resourceCode(cls: string | undefined): string {
  if (!cls) return '';
  return RESOURCE.find(([re]) => re.test(cls))?.[1] ?? '';
}

/** Lettre d'un bâtiment d'après sa classe. */
const BUILDING: [RegExp, string][] = [
  [/Constructor/i, 'C'],
  [/Assembler/i, 'A'],
  [/Manufacturer/i, 'M'],
  [/Foundry/i, code('Fo', 'FA')],
  [/Smelter/i, code('Sm', 'F')],
  [/OilRefinery|Refinery/i, 'R'],
  [/Packager/i, code('Pk', 'Cd')],
  [/Blender/i, code('Bl', 'Mé')],
  [/HadronCollider/i, code('PA', 'Ac')],
  [/QuantumEncoder/i, 'Q'],
  [/Converter/i, 'Cv'],
  [/Biomass/i, 'B'],
  [/GeneratorCoal/i, code('Co', 'Ch')],
  [/GeneratorFuel/i, code('Fu', 'Ca')],
  [/Nuclear/i, 'N'],
  [/GeoThermal/i, code('Ge', 'Gé')],
  [/AlienPower/i, 'Al'],
  [/PipeStorage|IndustrialTank/i, 'Fl'],
  [/Storage|Container/i, 'S'],
  [/TrainStation|TrainDocking/i, code('Tr', 'Ga')],
  [/DroneStation/i, 'D'],
  [/TruckStation/i, code('Tk', 'V')],
];
export function letterOf(k: MapKind, b: string | undefined, c: string | undefined, name: string): string {
  if (k === 'extractor') return resourceCode(c) || 'X';
  if (k === 'hub') return /ascenseur|elevator/i.test(name) || /SpaceElevator/i.test(b ?? '') ? code('SE', 'AS') : 'HUB';
  if (k === 'train' || k === 'vehicle' || k === 'drone') return '';
  const hit = b ? BUILDING.find(([re]) => re.test(b))?.[1] : undefined;
  return hit ?? name.slice(0, 1).toUpperCase();
}

const poly = (cx: number, cy: number, r: number, n: number, rot = -90) =>
  Array.from({ length: n }, (_, i) => {
    const a = ((rot + (i * 360) / n) * Math.PI) / 180;
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(' ');

/** Pastille de défaut, centrée en (x, y) : éclair, bidon, caisse vide, caisse pleine, ou cadence en % si sous-alimentée. */
export function FaultBadge({ fault, x, y, u, pct }: { fault: Fault; x: number; y: number; u: number; pct?: number }) {
  const color = FAULT_COLOR[fault];
  if (fault === 'slow') {
    const t = pct === undefined ? '…' : `${pct}%`;
    const w = u * (0.9 + t.length * 0.62);
    return (
      <g className="pointer-events-none">
        <rect x={x - w / 2} y={y - u * 0.85} width={w} height={u * 1.7} rx={u * 0.85} fill="#09090b" stroke={color} strokeWidth={u * 0.22} />
        <text x={x} y={y} fontSize={u * 1.1} fontWeight={800} fill={color} textAnchor="middle" dominantBaseline="central">{t}</text>
      </g>
    );
  }
  const ink = { fill: 'none', stroke: '#fafafa', strokeWidth: 0.24, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
  return (
    <g className="pointer-events-none" transform={`translate(${x} ${y}) scale(${u})`}>
      <circle r={1.05} fill={color} stroke="#09090b" strokeWidth={0.22} />
      {fault === 'no_power' && <path d="M0.18 -0.72 L-0.42 0.1 L-0.02 0.1 L-0.18 0.72 L0.42 -0.12 L0.02 -0.12 Z" fill="#fafafa" />}
      {fault === 'no_fuel' && <path d="M0 -0.65 C0.25 -0.25 0.45 0 0.45 0.22 A0.45 0.42 0 0 1 -0.45 0.22 C-0.45 0 -0.25 -0.25 0 -0.65 Z M-0.55 0.6 L0.55 -0.5" {...ink} />}
      {fault === 'no_input' && <path d="M-0.5 -0.3 V0.45 H0.5 V-0.3" {...ink} />}
      {fault === 'output_full' && <path d="M-0.5 -0.45 H0.5 V0.45 H-0.5 Z M-0.5 -0.15 H0.5 M-0.5 0.15 H0.5" {...ink} />}
      {fault === 'derailed' && <path d="M0 -0.55 V0.12 M0 0.5 V0.52" {...ink} />}
    </g>
  );
}

/** Bâtiment à sa vraie taille : rectangle orienté, lettre droite au centre. */
export function BuildingGlyph({ box, color, letter, size, line, selected = false }: { box: { x: number; y: number; w: number; h: number; a: number }; color: string; letter: string; size: number; line: number; selected?: boolean }) {
  return (
    <>
      <g transform={`rotate(${box.a} ${box.x} ${box.y})`}>
        <rect x={box.x - box.w / 2} y={box.y - box.h / 2} width={box.w} height={box.h} rx={Math.min(box.w, box.h) * 0.08} fill="#09090b" fillOpacity={0.55} />
        <rect x={box.x - box.w / 2} y={box.y - box.h / 2} width={box.w} height={box.h} rx={Math.min(box.w, box.h) * 0.08} fill={color} fillOpacity={0.45} stroke={selected ? '#fafafa' : color} strokeWidth={line} />
      </g>
      {letter && (
        <text x={box.x} y={box.y} fontSize={size} fontWeight={800} fill="#fafafa" stroke="#09090b" strokeWidth={size * 0.2} paintOrder="stroke" textAnchor="middle" dominantBaseline="central" className="pointer-events-none select-none">
          {letter}
        </text>
      )}
    </>
  );
}

/** Dessine un repère centré en (x, y) ; `u` = demi-taille. */
export function Glyph({ shape, x, y, u, color, letter, selected = false }: { shape: Shape; x: number; y: number; u: number; color: string; letter: string; selected?: boolean }) {
  const stroke = selected ? '#fafafa' : '#09090b';
  const sw = u * (selected ? 0.28 : 0.18);
  const text = (fill: string, dy = 0, size = letter.length > 1 ? 0.95 : 1.15) =>
    letter ? (
      <text x={x} y={y + dy} fontSize={u * size} fontWeight={800} fill={fill} textAnchor="middle" dominantBaseline="central" className="pointer-events-none select-none">
        {letter}
      </text>
    ) : null;
  switch (shape) {
    case 'square':
      return (
        <>
          <rect x={x - u} y={y - u} width={u * 2} height={u * 2} rx={u * 0.25} fill={color} stroke={stroke} strokeWidth={sw} />
          {text('#09090b')}
        </>
      );
    case 'triangle':
      return (
        <>
          <polygon points={poly(x, y + u * 0.2, u * 1.3, 3)} fill={color} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" />
          {text('#09090b', u * 0.35, letter.length > 1 ? 0.8 : 1)}
        </>
      );
    case 'diamond':
      return (
        <>
          <polygon points={poly(x, y, u * 1.3, 4)} fill={color} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" />
          {text('#09090b', 0, letter.length > 1 ? 0.85 : 1.05)}
        </>
      );
    case 'hollow':
      return (
        <>
          <rect x={x - u * 0.9} y={y - u * 0.9} width={u * 1.8} height={u * 1.8} rx={u * 0.25} fill="#09090b" stroke={selected ? '#fafafa' : color} strokeWidth={u * 0.36} />
          {text('#fafafa', 0, 0.95)}
        </>
      );
    case 'pentagon':
      return (
        <>
          <polygon points={poly(x, y, u * 1.2, 5)} fill={color} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" />
          {text('#09090b', u * 0.08, 0.9)}
        </>
      );
    case 'hub':
      return (
        <>
          <rect x={x - u * 1.7} y={y - u * 1.05} width={u * 3.4} height={u * 2.1} rx={u * 1.05} fill="#fa9549" stroke={stroke} strokeWidth={sw} />
          <text x={x} y={y} fontSize={u * 1.05} fontWeight={800} fill="#09090b" textAnchor="middle" dominantBaseline="central" className="pointer-events-none select-none">
            {letter || 'HUB'}
          </text>
        </>
      );
    case 'dot':
      return <circle cx={x} cy={y} r={u * 0.55} fill={color} stroke={stroke} strokeWidth={sw} />;
    default:
      return (
        <>
          <circle cx={x} cy={y} r={u} fill={color} stroke={stroke} strokeWidth={sw} />
          {text('#09090b')}
        </>
      );
  }
}

/** Gisement libre : cercle de la couleur de sa pureté, abréviation de la ressource. */
export function NodeGlyph({ x, y, u, color, code }: { x: number; y: number; u: number; color: string; code: string }) {
  return (
    <>
      <circle cx={x} cy={y} r={u} fill="#09090b" fillOpacity={0.6} stroke={color} strokeWidth={u * 0.22} strokeDasharray={`${u * 0.5} ${u * 0.3}`} />
      {code && (
        <text x={x} y={y} fontSize={u * (code.length > 1 ? 0.85 : 1)} fontWeight={700} fill={color} textAnchor="middle" dominantBaseline="central" className="pointer-events-none select-none">
          {code}
        </text>
      )}
    </>
  );
}

/** Objets à collecter : limace (sa couleur), Somersloop (croix), sphère de Mercer (double cercle), module de largage (carré pointé). */
export const SLUG_COLOR: Record<string, string> = { slug1: '#60a5fa', slug2: '#facc15', slug3: '#c084fc' };
export function CollectGlyph({ kind, x, y, u, ring }: { kind: CollectibleKind; x: number; y: number; u: number; ring: string }) {
  if (kind === 'slug1' || kind === 'slug2' || kind === 'slug3')
    return <circle cx={x} cy={y} r={u * 0.7} fill={SLUG_COLOR[kind]} stroke={ring} strokeWidth={u * 0.25} />;
  if (kind === 'somersloop') {
    const a = u * 0.9;
    const t = u * 0.32;
    return <path d={`M${x - t} ${y - a}h${t * 2}v${a - t}h${a - t}v${t * 2}h${-(a - t)}v${a - t}h${-t * 2}v${-(a - t)}h${-(a - t)}v${-t * 2}h${a - t}z`} fill="#f87171" stroke={ring} strokeWidth={u * 0.15} />;
  }
  if (kind === 'mercer')
    return (
      <>
        <circle cx={x} cy={y} r={u * 0.85} fill="none" stroke="#a78bfa" strokeWidth={u * 0.22} />
        <circle cx={x} cy={y} r={u * 0.35} fill="#a78bfa" stroke={ring} strokeWidth={u * 0.12} />
      </>
    );
  return (
    <>
      <rect x={x - u * 0.85} y={y - u * 0.85} width={u * 1.7} height={u * 1.7} rx={u * 0.2} fill="#09090b" stroke={ring} strokeWidth={u * 0.25} />
      <circle cx={x} cy={y} r={u * 0.3} fill={ring} />
    </>
  );
}

const LEGEND: { shape: Shape; letter: string; label: string }[] = [
  { shape: 'square', letter: 'C', label: tx('Production (C constructor, A assembler, Sm smelter, M manufacturer, R refinery…)') },
  { shape: 'triangle', letter: 'Fe', label: tx('Miner (extracted resource)') },
  { shape: 'diamond', letter: 'B', label: tx('Generator (B biomass, Co coal, Fu fuel, N nuclear)') },
  { shape: 'hollow', letter: 'S', label: tx('Storage') },
  { shape: 'pentagon', letter: code('Tr', 'Ga'), label: tx('Train station, drone port (D), truck station (Tk)') },
  { shape: 'dot', letter: '', label: tx('Train, vehicle or drone on the move') },
  { shape: 'hub', letter: 'HUB', label: tx('HUB (SE: Space Elevator)') },
];
const STATES: [string, string][] = [
  ['#10b981', tx('running')],
  ['#fbbf24', tx('needs attention')],
  [FAULT_COLOR.no_input, tx('stopped')],
  ['#71717a', tx('idle')],
  ['#38bdf8', tx('logistics, storage')],
];

/** Légende compacte sous la carte : formes, états, gisements, objets à collecter. */
export function MapLegend({ open, onToggle, purity }: { open: boolean; onToggle: () => void; purity: Record<'Pure' | 'Normal' | 'Impure', string> }) {
  const sw = (children: ReactNode, w = 30) => (
    <svg width={w} height={26} viewBox={`${-w / 2} -13 ${w} 26`} aria-hidden="true" className="shrink-0">
      {children}
    </svg>
  );
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-sm text-zinc-300">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-9 w-full items-center justify-between gap-2 font-semibold text-zinc-200">{tx('Legend')}<span className="text-xs font-normal text-zinc-500">{open ? tx('hide') : tx('show')}</span>
      </button>
      {open && (
        <div className="mt-1 flex flex-col gap-2 pb-1">
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {LEGEND.map((l) => (
              <span key={l.label} className="inline-flex items-center gap-1.5">
                {sw(<Glyph shape={l.shape} x={0} y={0} u={l.shape === 'hub' ? 7 : 9} color="#a1a1aa" letter={l.letter} />, l.shape === 'hub' ? 30 : 26)}
                {l.label}
              </span>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="text-zinc-500">{tx('Color = status:')}</span>
            {STATES.map(([c, l]) => (
              <span key={l} className="inline-flex items-center gap-1.5">
                <span className="size-3 rounded-sm" style={{ background: c }} aria-hidden /> {l}
              </span>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="text-zinc-500">{tx('Faults:')}</span>
            {(['no_power', 'no_fuel', 'no_input', 'slow', 'output_full'] as Fault[]).map((f) => (
              <span key={f} className="inline-flex items-center gap-1.5">
                {sw(<FaultBadge fault={f} x={0} y={0} u={f === 'slow' ? 8 : 9} pct={67} />, f === 'slow' ? 30 : 24)} {FAULT_LABEL[f]}
              </span>
            ))}
            <span>{tx('A full stop blinks.')}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="text-zinc-500">{tx('Up close, real size:')}</span>
            <span className="inline-flex items-center gap-1.5">{sw(<BuildingGlyph box={{ x: 0, y: 0, w: 20, h: 14, a: 0 }} color="#10b981" letter="C" size={9} line={1.5} />, 26)} {tx('machine')}</span>
            {BELT_COLOR.map((c, i) => (
              <span key={c} className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-5 rounded-full" style={{ background: c }} aria-hidden /> {i === 0 ? tx('Mk.1 conveyor') : `Mk.${i + 1}`}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-red-500" aria-hidden />{' '}{tx('unconnected end')}</span>
            <span>{tx('Sp splitter · Me merger · ↕ lift')}</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-5" style={{ background: netColor(0) }} aria-hidden />{' '}{tx('cable ⚡ (one color per grid)')}</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-5 border-t-2 border-dashed border-red-500" aria-hidden />{' '}{tx('grid without power')}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              {sw(<NodeGlyph x={0} y={0} u={10} color={purity.Pure} code="Fe" />, 26)}{' '}{tx('free resource node (green pure, yellow normal, red impure)')}</span>
            <span className="inline-flex items-center gap-1.5">{sw(<CollectGlyph kind="slug1" x={0} y={0} u={9} ring="#09090b" />, 22)} {tx('slug')}</span>
            <span className="inline-flex items-center gap-1.5">{sw(<CollectGlyph kind="somersloop" x={0} y={0} u={9} ring="#09090b" />, 22)} Somersloop</span>
            <span className="inline-flex items-center gap-1.5">{sw(<CollectGlyph kind="mercer" x={0} y={0} u={9} ring="#09090b" />, 22)}{' '}{tx('Mercer Sphere')}</span>
            <span className="inline-flex items-center gap-1.5">{sw(<CollectGlyph kind="pod" x={0} y={0} u={9} ring="#38bdf8" />, 22)}{' '}{tx('drop pod (green: can be opened)')}</span>
          </div>
        </div>
      )}
    </div>
  );
}
