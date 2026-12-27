/**
 * Trajectoire lissée d'un joueur sur la carte, par interpolation différée (comme dans les jeux en réseau).
 *
 * Les positions arrivent à un rythme irrégulier (≈ 0,5 à 1 s). On garde les derniers relevés, horodatés à leur
 * arrivée, et on affiche la position d'il y a « delay » ms, interpolée entre les deux relevés qui l'encadrent :
 * le joueur avance à vitesse constante, sans à-coup, au prix d'un retard d'environ un relevé.
 */
export type Track = { samples: { t: number; x: number; y: number }[]; gap: number; delay: number; disp?: { t: number; x: number; y: number } };

/** Retard d'affichage visé : un peu plus d'un intervalle entre relevés. */
const targetDelay = (gap: number) => Math.min(2500, Math.max(300, gap * 1.3));
/** Le retard ne bouge que par petits pas : un changement brusque ferait sauter le joueur à l'écran. */
const stepDelay = (d: number, gap: number) => d + Math.max(-8, Math.min(8, targetDelay(gap) - d));
const delayOf = (tr: Track) => tr.delay;

export function trackPos(tr: Track, now: number): { x: number; y: number } {
  const s = tr.samples;
  const last = s[s.length - 1]!;
  const rt = now - delayOf(tr);
  if (rt >= last.t) return { x: last.x, y: last.y };
  for (let i = s.length - 1; i > 0; i--) {
    const a = s[i - 1]!;
    const b = s[i]!;
    if (rt >= a.t) {
      const k = (rt - a.t) / Math.max(1, b.t - a.t);
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
    }
  }
  return { x: s[0]!.x, y: s[0]!.y };
}

/** Le joueur est-il encore en mouvement à l'écran (dernier relevé pas encore rejoint) ? */
export function isMoving(tr: Track, now: number): boolean {
  return tr.samples.length > 1 && now - tr.samples[tr.samples.length - 1]!.t < delayOf(tr) + 100;
}

/** Ajoute un relevé (positions des joueurs en ligne) aux trajectoires ; les joueurs partis sont oubliés. */
export function updateTracks(prev: Map<string, Track>, players: { id: string; x: number; y: number }[], now: number): Map<string, Track> {
  const next = new Map<string, Track>();
  for (const p of players) {
    const tr = prev.get(p.id);
    const pt = { t: now, x: p.x, y: p.y };
    if (!tr) {
      next.set(p.id, { samples: [pt], gap: 1000, delay: targetDelay(1000) });
      continue;
    }
    const last = tr.samples[tr.samples.length - 1]!;
    if (last.x === pt.x && last.y === pt.y) {
      next.set(p.id, tr);
      continue;
    }
    // Saut lointain (téléportation, reconnexion) : on repart de la nouvelle position.
    if (Math.hypot(pt.x - last.x, pt.y - last.y) > 50_000) {
      next.set(p.id, { samples: [pt], gap: tr.gap, delay: tr.delay });
      continue;
    }
    // Joueur resté immobile un moment : il repart d'où il était un relevé plus tôt, pas d'il y a longtemps.
    const idle = now - last.t > tr.gap * 2;
    const gap = idle ? tr.gap : tr.gap * 0.7 + Math.min(3000, now - last.t) * 0.3;
    const keep = idle ? [...tr.samples.slice(-7), { t: now - tr.gap, x: last.x, y: last.y }] : tr.samples.slice(-8);
    next.set(p.id, { samples: [...keep, pt], gap, delay: stepDelay(tr.delay, gap), ...(tr.disp ? { disp: tr.disp } : {}) });
  }
  return next;
}

/** Amortissement final (≈ 120 ms) : gomme le petit tremblement dû au rythme irrégulier du réseau. */
const SMOOTH_MS = 120;

/**
 * Position affichée : la trajectoire différée, légèrement amortie. Se met à jour à chaque appel
 * (carte et repère l'appellent à chaque image) ; l'amortissement dépend du temps écoulé, pas du nombre d'appels.
 */
export function displayPos(tr: Track, now: number): { x: number; y: number } {
  const p = trackPos(tr, now);
  const d = tr.disp;
  if (!d || now - d.t > 1000 || Math.hypot(p.x - d.x, p.y - d.y) > 50_000) {
    tr.disp = { t: now, ...p };
    return p;
  }
  if (now <= d.t) return { x: d.x, y: d.y };
  const a = 1 - Math.exp(-(now - d.t) / SMOOTH_MS);
  tr.disp = { t: now, x: d.x + (p.x - d.x) * a, y: d.y + (p.y - d.y) * a };
  return { x: tr.disp.x, y: tr.disp.y };
}
