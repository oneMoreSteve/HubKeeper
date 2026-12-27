import { useAuthStatus } from '../api/queries';
import type { Role, User } from '../api/types';
import { tx } from '../i18n';

export function useMe(): User | null {
  return useAuthStatus().data?.user ?? null;
}

export function useIsAdmin(): boolean {
  return useMe()?.role === 'admin';
}

export const ROLE_LABEL: Record<Role, string> = { admin: tx('Administrator'), viewer: tx('Viewer') };

/** Nom du portail selon le profil : « Admin » pour piloter, « Suivi » pour regarder la partie. */
export function portalName(role: Role | undefined): string {
  return role === 'admin' ? 'Admin' : role === 'viewer' ? tx('Companion view') : '';
}
