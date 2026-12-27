import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, postJson } from './client';
import type { ConsoleRunResponse, SessionsResponse, StatusResponse } from './types';

export const STATUS_REFRESH_MS = 10_000;

export function useAuthStatus() {
  return useQuery({
    queryKey: ['auth'],
    queryFn: () => api<import('./types').MeResponse>('/api/auth/me'),
    staleTime: Infinity,
    retry: false,
  });
}

export function useServerStatus(enabled = true) {
  return useQuery({
    queryKey: ['status'],
    queryFn: () => api<StatusResponse>('/api/server/status'),
    enabled,
    refetchInterval: (q) => (q.state.data?.status === 'loading' ? 5_000 : STATUS_REFRESH_MS),
    refetchIntervalInBackground: false,
    retry: false,
  });
}

export function useSessions() {
  return useQuery({
    queryKey: ['sessions'],
    queryFn: () => api<SessionsResponse>('/api/saves/sessions'),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
}

export function useSaveGame() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (saveName: string) => postJson<{ ok: boolean }>('/api/saves/save', { saveName }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['sessions'] }),
  });
}

export function useLoadGame() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { saveName: string; enableAdvancedGameSettings?: boolean }) => postJson<{ ok: boolean }>('/api/saves/load', input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['status'] });
      void qc.invalidateQueries({ queryKey: ['sessions'] });
    },
  });
}

export function useUploadSave() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { file: File; saveName: string; load: boolean; advanced: boolean }) => {
      const form = new FormData();
      form.append('saveName', input.saveName);
      form.append('load', String(input.load));
      form.append('advanced', String(input.advanced));
      form.append('file', input.file, input.file.name);
      return api<{ ok: boolean; saveName: string; loading: boolean }>('/api/saves/upload', { method: 'POST', body: form });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['sessions'] });
      void qc.invalidateQueries({ queryKey: ['status'] });
    },
  });
}

export function useRunCommand() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (command: string) => postJson<ConsoleRunResponse>('/api/console/run', { command }),
    onSuccess: (_r, command) => {
      if (/^(quit|stop|exit)$/i.test(command.trim())) void qc.invalidateQueries({ queryKey: ['status'] });
    },
  });
}

export function useShutdown() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => postJson<{ ok: boolean }>('/api/server/shutdown', {}),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['status'] }),
  });
}

export function useServerOptions() {
  return useQuery({
    queryKey: ['options'],
    queryFn: () => api<import('./types').OptionsResponse>('/api/settings/options'),
  });
}

export function useApplyOptions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (options: Record<string, string | number | boolean>) =>
      api<import('./types').OptionsResponse>('/api/settings/options', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ options }),
      }),
    onSuccess: (data) => qc.setQueryData(['options'], data),
  });
}

export function useRenameServer() {
  return useMutation({ mutationFn: (serverName: string) => postJson<{ ok: boolean }>('/api/settings/rename', { serverName }) });
}

export function useSetClientPassword() {
  return useMutation({ mutationFn: (password: string) => postJson<{ ok: boolean; removed: boolean }>('/api/settings/client-password', { password }) });
}

export function useMods() {
  return useQuery({ queryKey: ['mods'], queryFn: () => api<import('./types').ModsListing>('/api/mods'), staleTime: 60_000 });
}

export function useBackups() {
  return useQuery({ queryKey: ['backups'], queryFn: () => api<import('./types').BackupsListing>('/api/backups'), staleTime: 30_000 });
}

export function useDockerState() {
  return useQuery({
    queryKey: ['docker-state'],
    queryFn: () => api<import('./types').DockerStateResponse>('/api/docker/state'),
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
    retry: false,
  });
}

export function useDockerRestart() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => postJson<{ ok: boolean }>('/api/docker/restart', {}),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['status'] });
      void qc.invalidateQueries({ queryKey: ['docker-state'] });
    },
  });
}

export function useIdlePause() {
  return useQuery({ queryKey: ['idle-pause'], queryFn: () => api<import('./types').IdlePauseStatus>('/api/settings/idle-pause'), refetchInterval: 60_000 });
}

export function useSetIdlePause() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { days?: number; inactivity?: Partial<import('./types').InactivityConfig> }) =>
      api<import('./types').IdlePauseStatus>('/api/settings/idle-pause', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    onSuccess: (data) => {
      qc.setQueryData(['idle-pause'], data);
      void qc.invalidateQueries({ queryKey: ['status'] });
      void qc.invalidateQueries({ queryKey: ['options'] });
    },
  });
}

// ---- V3 Usine
export function useFactoryOverview() {
  return useQuery({
    queryKey: ['factory-overview'],
    queryFn: () => api<import('./types').FactoryOverview>('/api/factory/overview'),
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });
}

export function useFactoryMachines(enabled: boolean) {
  return useQuery({
    queryKey: ['factory-machines'],
    queryFn: () => api<{ at: string | null; machines: import('./types').MachineView[] }>('/api/factory/machines'),
    enabled,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
}

export function useFactorySwitches(enabled: boolean) {
  return useQuery({
    queryKey: ['factory-switches'],
    queryFn: () => api<{ at: string | null; switches: import('./types').SwitchView[] }>('/api/factory/switches'),
    enabled,
    refetchInterval: 30_000,
  });
}

function invalidateFactory(qc: ReturnType<typeof useQueryClient>) {
  window.setTimeout(() => {
    void qc.invalidateQueries({ queryKey: ['factory-overview'] });
    void qc.invalidateQueries({ queryKey: ['factory-machines'] });
    void qc.invalidateQueries({ queryKey: ['factory-switches'] });
  }, 1500);
}

export function useFactoryRefresh() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => postJson<import('./types').FactoryOverview>('/api/factory/refresh', {}),
    onSuccess: (data) => {
      qc.setQueryData(['factory-overview'], data);
      void qc.invalidateQueries({ queryKey: ['factory-machines'] });
      void qc.invalidateQueries({ queryKey: ['factory-switches'] });
    },
  });
}

export function useSetMachineEnabled() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; enabled: boolean }) => postJson<{ ok: boolean }>(`/api/factory/machines/${encodeURIComponent(input.id)}/enabled`, { enabled: input.enabled }),
    onSuccess: () => invalidateFactory(qc),
  });
}

export function useSetSwitch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; status?: boolean; priority?: number; name?: string }) => {
      const { id, ...patch } = input;
      return postJson<{ ok: boolean }>(`/api/factory/switches/${encodeURIComponent(id)}`, patch);
    },
    onSuccess: () => invalidateFactory(qc),
  });
}

// ---- Comptes
type UserT = import('./types').User;

export function useUsers(enabled: boolean) {
  return useQuery({ queryKey: ['users'], queryFn: () => api<{ users: UserT[] }>('/api/auth/users'), enabled });
}

function jsonInit(method: string, body: unknown): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { username: string; displayName?: string; role: 'admin' | 'viewer'; password: string }) => api<{ user: UserT }>('/api/auth/users', jsonInit('POST', input)),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useUpdateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; displayName?: string; role?: 'admin' | 'viewer'; password?: string; playerName?: string | null }) => {
      const { id, ...patch } = input;
      return api<{ user: UserT }>(`/api/auth/users/${encodeURIComponent(id)}`, jsonInit('PATCH', patch));
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['users'] });
      void qc.invalidateQueries({ queryKey: ['auth'] });
    },
  });
}

export function useDeleteUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ ok: boolean }>(`/api/auth/users/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useInvites() {
  return useQuery({ queryKey: ['invites'], queryFn: () => api<{ invites: import('./types').Invite[] }>('/api/auth/invites') });
}

export function useCreateInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; playerName: string | null }) => postJson<{ invite: import('./types').Invite; token: string; baseUrl: string | null }>('/api/auth/invites', input),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['invites'] }),
  });
}

export function useCancelInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ ok: boolean }>(`/api/auth/invites/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ['invites'] }),
  });
}

export function useUpdateMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (displayName: string) => api<import('./types').MeResponse>('/api/auth/me', jsonInit('PATCH', { displayName })),
    onSuccess: (data) => {
      qc.setQueryData(['auth'], data);
      void qc.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) => postJson<{ ok: boolean }>('/api/auth/password', input),
  });
}

export function useHistory(range: '24h' | '7d') {
  return useQuery({
    queryKey: ['history', range],
    queryFn: () => api<import('./types').HistoryResponse>(`/api/factory/history?range=${range}`),
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
}

export function useJournal(opts: { kinds?: string[]; limit?: number } = {}) {
  const kinds = (opts.kinds ?? []).join(',');
  const limit = opts.limit ?? 200;
  return useQuery({
    queryKey: ['journal', kinds, limit],
    queryFn: () => api<{ events: import('./types').JournalEvent[] }>(`/api/journal?limit=${limit}${kinds ? `&kinds=${kinds}` : ''}`),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
}

/** Vues Usine lues à la demande (cache côté serveur). */
export function useFactoryView<T>(view: string, refetchMs = 30_000, enabled = true) {
  return useQuery({
    queryKey: ['factory-view', view],
    enabled,
    queryFn: () => api<T>(`/api/factory/${view}`),
    refetchInterval: refetchMs,
    refetchIntervalInBackground: false,
  });
}
