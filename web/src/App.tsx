import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { UNAUTHENTICATED_EVENT, postJson } from './api/client';
import { useAuthStatus } from './api/queries';
import type { MeResponse } from './api/types';
import { AdminOnly } from './components/AdminOnly';
import { Layout } from './components/Layout';
import { Spinner } from './components/ui';
import { portalName } from './hooks/useMe';
import { PrefsProvider } from './hooks/usePrefs';
import { AccountPage } from './pages/Account';
import { BackupsPage } from './pages/Backups';
import { ConsolePage } from './pages/Console';
import { DashboardPage } from './pages/Dashboard';
import { DockerPage } from './pages/Docker';
import { GuidePage } from './pages/Guide';
import { InvitePage, SetupPage } from './pages/Welcome';
import { FactoryPage } from './pages/Factory';
import { LoginPage } from './pages/Login';
import { ModsPage } from './pages/Mods';
import { PreferencesPage } from './pages/Preferences';
import { SavesPage } from './pages/Saves';
import { SettingsPage } from './pages/Settings';
import { tx } from './i18n';

export default function App() {
  const auth = useAuthStatus();
  const qc = useQueryClient();
  const role = auth.data?.user?.role;
  const invited = useLocation().pathname === '/invite';

  useEffect(() => {
    const onUnauth = () => {
      qc.setQueryData<MeResponse>(['auth'], { authenticated: false, user: null });
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
    };
    window.addEventListener(UNAUTHENTICATED_EVENT, onUnauth);
    return () => window.removeEventListener(UNAUTHENTICATED_EVENT, onUnauth);
  }, [qc]);

  useEffect(() => {
    document.title = role ? `HubKeeper ${portalName(role)}` : tx('HubKeeper — Sign in');
  }, [role]);

  if (auth.isLoading) {
    return (
      <div className="flex min-h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  const enter = (me: MeResponse) => qc.setQueryData(['auth'], me);
  if (invited) return <InvitePage me={auth.data?.user ?? null} onDone={enter} />;
  if (auth.data?.setup) return <SetupPage onDone={enter} />;
  if (!auth.data?.authenticated) {
    return <LoginPage onLoggedIn={enter} />;
  }

  const logout = async () => {
    try {
      await postJson('/api/auth/logout', {});
    } finally {
      qc.clear();
      qc.setQueryData<MeResponse>(['auth'], { authenticated: false, user: null });
    }
  };

  // Pendant le guide, ni menu, ni bandeau, ni flux d'alertes : rien ne vient l'interrompre.
  const guided = auth.data.user?.prefs?.welcome === true;
  return (
    <Routes>
      <Route element={<PrefsProvider>{guided ? <GuidePage /> : <Layout onLogout={() => void logout()} />}</PrefsProvider>}>
        <Route index element={<DashboardPage />} />
        <Route path="factory/:view?" element={<FactoryPage />} />
        <Route path="saves" element={<SavesPage />} />
        <Route path="settings" element={<AdminOnly><SettingsPage /></AdminOnly>} />
        <Route path="mods" element={<ModsPage />} />
        <Route path="backups" element={<BackupsPage />} />
        <Route path="docker" element={<AdminOnly><DockerPage /></AdminOnly>} />
        <Route path="console" element={<AdminOnly><ConsolePage /></AdminOnly>} />
        <Route path="preferences" element={<PreferencesPage />} />
        <Route path="account" element={<AccountPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
