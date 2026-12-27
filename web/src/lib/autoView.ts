/** Cadrage automatique de la carte : garde les joueurs en ligne à l'écran, zoom compris. */
export type Pt = { x: number; y: number };
export type Frame = { x: number; y: number; w: number; h: number };

/** Au-delà de cette distance (1 km), la carte reste sur le joueur de référence ; l'autre est indiqué par une flèche. */
export const AUTO_NEAR = 100_000;
/** Marge avant de lâcher un joueur déjà cadré : évite d'alterner entre deux cadrages autour de la limite. */
const LEAVE = 1.1;
/** Largeur de vue sur un joueur seul, et largeur minimale à plusieurs (≈ 120 m). */
const SOLO_W = 25_000;
const MIN_FRAME_W = 12_000;
/** Marge autour des joueurs (noms compris). */
const MARGIN = 1.45;

/** Joueurs à cadrer autour de `ref` ; `prev` contient ceux qui l'étaient à l'image précédente. */
export function framedPlayers<T extends Pt & { id: string }>(ref: T, all: T[], prev: ReadonlySet<string>, near = AUTO_NEAR): T[] {
  return all.filter((p) => p.id === ref.id || Math.hypot(p.x - ref.x, p.y - ref.y) <= (prev.has(p.id) ? near * LEAVE : near));
}

/** Vue qui contient tous les points, à la forme de la carte ; `right` : part de la largeur couverte par les boutons flottants. */
export function autoFrame(pts: Pt[], aspect: number, right = 0): Frame {
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const w = pts.length < 2 ? SOLO_W : Math.max(MIN_FRAME_W, ((x1 - x0) * MARGIN) / (1 - right), (y1 - y0) * MARGIN * aspect);
  const h = w / aspect;
  const shift = pts.length < 2 ? 0 : (w * right) / 2;
  return { x: (x0 + x1) / 2 - w / 2 + shift, y: (y0 + y1) / 2 - h / 2, w, h };
}

/** Point du bord de la vue (moins une marge) dans la direction d'un joueur hors champ ; null s'il est visible. */
export function edgePoint(p: Pt, v: Frame, inset: { side: number; right: number }): (Pt & { angle: number }) | null {
  if (p.x >= v.x && p.x <= v.x + v.w && p.y >= v.y && p.y <= v.y + v.h) return null;
  const cx = v.x + v.w / 2;
  const cy = v.y + v.h / 2;
  const dx = p.x - cx;
  const dy = p.y - cy;
  const rx = v.w / 2 - (dx > 0 ? inset.right : inset.side);
  const ry = v.h / 2 - inset.side;
  const k = Math.min(dx ? rx / Math.abs(dx) : Infinity, dy ? ry / Math.abs(dy) : Infinity);
  return { x: cx + dx * k, y: cy + dy * k, angle: (Math.atan2(dy, dx) * 180) / Math.PI };
}
