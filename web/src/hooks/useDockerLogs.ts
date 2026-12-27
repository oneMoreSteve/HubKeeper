import { useCallback, useEffect, useRef, useState } from 'react';
import type { LogLine } from '../api/types';
import { tx } from '../i18n';

export type LogsConnection = 'connecting' | 'live' | 'ended' | 'error' | 'paused';

const MAX_LINES = 2000;

/** Suivi des logs du conteneur via Server-Sent Events. */
export function useDockerLogs(enabled: boolean, tail = 200) {
  const [lines, setLines] = useState<LogLine[]>([]);
  const [connection, setConnection] = useState<LogsConnection>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const pending = useRef<LogLine[]>([]);
  const sourceRef = useRef<EventSource | null>(null);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const es = new EventSource(`/api/docker/logs?tail=${tail}`);
    sourceRef.current = es;
    setConnection('connecting');
    setError(null);
    pending.current = [];
    setLines([]);

    const flush = () => {
      if (pending.current.length === 0) return;
      const batch = pending.current;
      pending.current = [];
      setLines((prev) => [...prev, ...batch].slice(-MAX_LINES));
    };
    const timer = window.setInterval(flush, 250);

    es.onopen = () => setConnection('live');
    es.addEventListener('log', (e) => {
      try {
        pending.current.push(JSON.parse((e as MessageEvent).data) as LogLine);
      } catch {
        /* ligne illisible */
      }
    });
    es.addEventListener('end', () => {
      flush();
      setConnection('ended');
      es.close();
    });
    es.addEventListener('error', (e) => {
      const data = (e as MessageEvent).data;
      if (typeof data === 'string') {
        try {
          setError((JSON.parse(data) as { message: string }).message);
        } catch {
          setError(data);
        }
      }
    });
    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) {
        setConnection('error');
        setError((prev) => prev ?? tx('Connection to the logs lost'));
      }
    };
    return () => {
      window.clearInterval(timer);
      es.close();
      sourceRef.current = null;
    };
  }, [enabled, tail, generation]);

  const reconnect = useCallback(() => setGeneration((g) => g + 1), []);
  const clear = useCallback(() => setLines([]), []);

  return { lines, connection: paused ? ('paused' as const) : connection, error, paused, setPaused, reconnect, clear };
}
