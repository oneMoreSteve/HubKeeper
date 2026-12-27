/**
 * Mémorise qu'un chargement de save est en cours : l'API du jeu devient
 * injoignable pendant quelques dizaines de secondes, et on veut afficher
 * « Chargement » plutôt que « Hors ligne » tant que le délai de grâce court.
 */
export class StatusTracker {
  private deadline = 0;
  private target: string | null = null;

  constructor(
    private readonly graceMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  markLoading(targetSaveName?: string): void {
    this.deadline = this.now() + this.graceMs;
    this.target = targetSaveName ?? null;
  }

  isLoading(): boolean {
    return this.deadline > this.now();
  }

  loadingTarget(): string | null {
    return this.isLoading() ? this.target : null;
  }

  clear(): void {
    this.deadline = 0;
    this.target = null;
  }
}
