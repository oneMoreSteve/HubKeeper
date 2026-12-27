import type { QueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { api } from '../api/client';
import type { MeResponse } from '../api/types';

/** Shows (true) or closes (false) the first-start guide of the signed-in account. */
export async function setWelcome(qc: QueryClient, on: boolean): Promise<void> {
  const r = await api<{ prefs: Record<string, unknown> }>('/api/auth/prefs', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ welcome: on || null }),
  });
  qc.setQueryData<MeResponse>(['auth'], (cur) => (cur?.user ? { ...cur, user: { ...cur.user, prefs: r.prefs } } : cur));
}

type Source = 'alerts' | 'todo';
const key = (s: Source) => `sfadmin.hushed.${s}`;
function read(s: Source): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key(s)) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
/** Problems already there when the guide ends: listed where they belong, but without a banner. */
export function hush(s: Source, ids: string[]): void {
  try {
    if (ids.length) localStorage.setItem(key(s), JSON.stringify(ids));
    else localStorage.removeItem(key(s));
  } catch {
    /* the banners will show */
  }
}
/** Ids to keep quiet. One that is solved is forgotten: if it comes back, it is announced normally. */
export function stillHushed(known: string[], present: string[]): string[] {
  return known.filter((k) => present.includes(k));
}
export function useHushed(s: Source, present: string[] | undefined): Set<string> {
  const ids = present?.join('\n');
  const known = useMemo(() => (ids === undefined ? [] : stillHushed(read(s), ids.split('\n'))), [s, ids]);
  useEffect(() => {
    if (ids !== undefined && known.length !== read(s).length) hush(s, known);
  }, [s, ids, known]);
  return useMemo(() => new Set(known), [known]);
}

const CALM = 'sfadmin.calmUntil';
const CALM_MS = 10 * 60_000;
/** The first minutes after the guide stay calm: only critical alerts show up, the rest waits in the bell. */
export function startCalm(): void {
  try {
    localStorage.setItem(CALM, String(Date.now() + CALM_MS));
  } catch {
    /* alerts show as usual */
  }
}
export function isCalm(now = Date.now()): boolean {
  try {
    const until = Number(localStorage.getItem(CALM));
    // A clock set back must not silence the portal for long.
    return now < until && until - now <= CALM_MS;
  } catch {
    return false;
  }
}

/** Username proposed from a name: "Léa B." gives "lea.b". */
export function usernameFrom(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 32)
    .replace(/\.+$/, '');
}

/** This address only means something on the computer it is typed on. */
export const isLocalOnly = (url: string): boolean => /^https?:\/\/(localhost|127\.|\[::1\])/.test(url);
/** After "#", the secret never reaches a server log. */
export const inviteLink = (base: string, token: string): string => `${base}/invite#${token}`;
