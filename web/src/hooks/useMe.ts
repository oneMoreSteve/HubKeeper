import { useAuthStatus } from '../api/queries';
import type { Role, User } from '../api/types';

export function useMe(): User | null {
  return useAuthStatus().data?.user ?? null;
}

export function useIsAdmin(): boolean {
  return useMe()?.role === 'admin';
}

export const ROLE_LABEL: Record<Role, string> = { admin: 'Administrateur', viewer: 'Lecteur' };

/** Nom du portail selon le profil : « Admin » pour piloter, « Suivi » pour regarder la partie. */
export function portalName(role: Role | undefined): string {
  return role === 'admin' ? 'Admin' : role === 'viewer' ? 'Suivi' : '';
}
