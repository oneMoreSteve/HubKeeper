/**
 * Compte les démarrages du serveur de jeu, pour que les écrans ouverts relancent la carte.
 * La date de démarrage du conteneur fait foi : un simple chargement de sauvegarde ou une coupure
 * réseau n'est pas un démarrage. Sans accès à Docker, un retour après une panne en tient lieu.
 */
export class GameStarts {
  private startedAt: string | null = null;
  private down = false;
  private subs = new Set<() => void>();
  count = 0;

  constructor(private readonly opts: { startedAt: () => Promise<string | null>; isLoading?: () => boolean }) {}

  /** À appeler à chaque relevé du jeu ; l'annonce n'a lieu qu'une fois le jeu joignable. */
  async observe(reachable: boolean): Promise<void> {
    if (!reachable) {
      if (!this.opts.isLoading?.()) this.down = true;
      return;
    }
    const wasDown = this.down;
    this.down = false;
    const prev = this.startedAt;
    this.startedAt = await this.opts.startedAt().catch(() => null);
    if (this.startedAt && prev ? this.startedAt !== prev : !this.startedAt && wasDown) {
      this.count++;
      for (const f of this.subs) f();
    }
  }

  subscribe(f: () => void): () => void {
    this.subs.add(f);
    return () => void this.subs.delete(f);
  }
}
