import { AlertTriangle } from 'lucide-react';
import { describeError } from '../api/client';

export function ErrorBanner({ error, title }: { error: unknown; title?: string }) {
  if (!error) return null;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-2 text-sm text-red-100">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <div>
        {title && <div className="font-medium">{title}</div>}
        <div className="break-words">{describeError(error)}</div>
      </div>
    </div>
  );
}
