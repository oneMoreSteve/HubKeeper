import { fetch as undiciFetch } from 'undici';

export type NotifyLevel = 'info' | 'warning' | 'critical';
export interface Notification {
  title: string;
  message: string;
  level: NotifyLevel;
  at: string;
  key?: string;
}

export type NotifyFormat = 'auto' | 'discord' | 'ntfy' | 'json';

export interface NotifierOptions {
  webhookUrl?: string;
  format?: NotifyFormat;
  fetchImpl?: typeof undiciFetch;
  log?: { warn: (o: unknown, m?: string) => void };
}

const EMOJI: Record<NotifyLevel, string> = { info: 'ℹ️', warning: '⚠️', critical: '🚨' };

export function detectFormat(url: string, format: NotifyFormat = 'auto'): Exclude<NotifyFormat, 'auto'> {
  if (format !== 'auto') return format;
  if (/discord(app)?\.com\/api\/webhooks\//.test(url)) return 'discord';
  if (/ntfy\.sh\//.test(url) || /\/ntfy\//.test(url)) return 'ntfy';
  return 'json';
}

/** Envoie une notification vers un webhook (Discord, ntfy, ou JSON générique). */
export class Notifier {
  readonly enabled: boolean;
  private readonly url: string;
  private readonly format: Exclude<NotifyFormat, 'auto'>;
  private readonly fetchImpl: typeof undiciFetch;
  private readonly log: NonNullable<NotifierOptions['log']>;

  constructor(opts: NotifierOptions = {}) {
    this.url = opts.webhookUrl ?? '';
    this.enabled = this.url.length > 0;
    this.format = detectFormat(this.url, opts.format);
    this.fetchImpl = opts.fetchImpl ?? undiciFetch;
    this.log = opts.log ?? { warn: () => {} };
  }

  buildRequest(n: Notification): { headers: Record<string, string>; body: string } {
    switch (this.format) {
      case 'discord':
        return {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: `${EMOJI[n.level]} **${n.title}**\n${n.message}`, username: 'Satisfactory Admin' }),
        };
      case 'ntfy':
        return {
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            Title: n.title,
            Priority: n.level === 'critical' ? '5' : n.level === 'warning' ? '4' : '3',
            Tags: n.level === 'critical' ? 'rotating_light' : n.level === 'warning' ? 'warning' : 'information_source',
          },
          body: n.message,
        };
      default:
        return { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source: 'satisfactory-admin', ...n }) };
    }
  }

  async send(n: Notification): Promise<boolean> {
    if (!this.enabled) return false;
    const req = this.buildRequest(n);
    try {
      const res = await this.fetchImpl(this.url, { method: 'POST', headers: req.headers, body: req.body, signal: AbortSignal.timeout(10_000) });
      if (res.status >= 400) {
        this.log.warn({ status: res.status }, 'Webhook de notification refusé');
        return false;
      }
      return true;
    } catch (err) {
      this.log.warn({ err: err instanceof Error ? err.message : String(err) }, 'Webhook de notification injoignable');
      return false;
    }
  }
}
