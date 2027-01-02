import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Bot,
  Calendar,
  Check,
  CheckSquare,
  ChevronDown,
  FileSpreadsheet,
  Film,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Music2,
  Package,
  Plus,
  Repeat,
  Smartphone,
  Sun,
  TestTube2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { AddClientModal } from './components/AddClientModal';
import { AlertsDrawer } from './components/AlertsDrawer';
import { BusinessSection } from './components/BusinessSection';
import { CalendarSection } from './components/CalendarSection';
import { FollowUpsSection } from './components/FollowUpsSection';
import { InboxSection } from './components/InboxSection';
import { LeadsSection } from './components/LeadsSection';
import { MediaSection } from './components/MediaSection';
import { OverviewSection } from './components/OverviewSection';
import { PackagesSection } from './components/PackagesSection';
import { PersonalitySection } from './components/PersonalitySection';
import { SetupWizardSection } from './components/SetupWizardSection';
import { SheetsTeamSection } from './components/SheetsTeamSection';
import { SignInScreen } from './components/SignInScreen';
import { SimulatorSection } from './components/SimulatorSection';
import { WhatsAppSection } from './components/WhatsAppSection';
import {
  DEFAULT_CLIENT_ID,
  apiFetch,
  completeRedirectSignIn,
  getActiveClientId,
  getGoogleAccessToken,
  googleSignIn,
  googleSignInRedirect,
  initAuth,
  logout,
  setActiveClientId,
} from './lib/firebase';
import {
  deleteClientFromFirestore,
  deleteLeadFromFirestore,
  hydrateServerWorkspaceFromFirestore,
  persistAlertToFirestore,
  persistBootstrapSnapshotToFirestore,
  persistClientSection,
  persistClientWorkspaceMeta,
  persistLeadToFirestore,
  persistMembersToFirestore,
  saveAlertSettingsToFirestore,
  testFirestoreConnection,
} from './lib/firestoreSync';
import type {
  BootstrapResponse,
  ClientSummary,
  DashboardSection,
  Lead,
} from './types/sabali';

interface NavGroup {
  label: string;
  items: Array<{ id: DashboardSection; label: string; icon: typeof LayoutDashboard }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'inbox', label: 'Inbox', icon: MessageSquare },
      { id: 'leads', label: 'Leads CRM', icon: Users },
      { id: 'simulator', label: 'Simulator', icon: TestTube2 },
    ],
  },
  {
    label: 'Brand & AI',
    items: [
      { id: 'business', label: 'Business Info', icon: Music2 },
      { id: 'packages', label: 'Packages', icon: Package },
      { id: 'media', label: 'Media Library', icon: Film },
      { id: 'personality', label: 'AI Personality', icon: Bot },
      { id: 'followups', label: 'Follow-Ups', icon: Repeat },
    ],
  },
  {
    label: 'Connections',
    items: [
      { id: 'whatsapp', label: 'WhatsApp Setup', icon: Smartphone },
      { id: 'calendar', label: 'Google Calendar', icon: Calendar },
      { id: 'sheets', label: 'Sheets & Team', icon: FileSpreadsheet },
      { id: 'wizard', label: 'Setup Wizard', icon: CheckSquare },
    ],
  },
];

const SECTION_LABELS: Record<DashboardSection, string> = {
  overview: 'Overview',
  inbox: 'Inbox & Human Takeover',
  leads: 'Leads CRM',
  simulator: 'Simulated WhatsApp Tester',
  business: 'Business Information',
  packages: 'Packages & Pricing',
  media: 'Media & Portfolio Library',
  personality: 'AI Personality',
  followups: 'Follow-Up Automation',
  whatsapp: 'WhatsApp Setup',
  calendar: 'Google Calendar',
  sheets: 'Google Sheets & Team',
  wizard: 'Setup Wizard',
};

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = window.localStorage.getItem('sabali-theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [hasGoogleToken, setHasGoogleToken] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [data, setData] = useState<BootstrapResponse | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [section, setSection] = useState<DashboardSection>('overview');
  const [inboxLeadId, setInboxLeadId] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [clientMenuOpen, setClientMenuOpen] = useState(false);
  const [addClientOpen, setAddClientOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [confirmDeleteClient, setConfirmDeleteClient] = useState<ClientSummary | null>(null);
  const [deletingClient, setDeletingClient] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const hydratedClientsRef = useRef<Set<string>>(new Set());
  const seededClientsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    window.localStorage.setItem('sabali-theme', theme);
  }, [theme]);

  const notify = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
  };

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const fetchBootstrap = async (explicitClientId?: string) => {
    const targetClientId = explicitClientId ?? getActiveClientId();
    setLoadingData(true);
    setLoadError(null);
    try {
      if (!hydratedClientsRef.current.has(targetClientId)) {
        hydratedClientsRef.current.add(targetClientId);
        await hydrateServerWorkspaceFromFirestore(targetClientId);
      }
      const payload = await apiFetch<BootstrapResponse>('/api/bootstrap', {}, {
        clientId: targetClientId,
      });
      setActiveClientId(payload.client.id);
      setData(payload);
      if (!seededClientsRef.current.has(payload.client.id)) {
        seededClientsRef.current.add(payload.client.id);
        void persistBootstrapSnapshotToFirestore(payload);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load workspace';
      // Fall back to default Sabali client if a previously saved client ID no longer exists
      if (
        targetClientId !== DEFAULT_CLIENT_ID &&
        (msg.includes('not found') || msg.includes('(404)'))
      ) {
        setActiveClientId(DEFAULT_CLIENT_ID);
        try {
          if (!hydratedClientsRef.current.has(DEFAULT_CLIENT_ID)) {
            hydratedClientsRef.current.add(DEFAULT_CLIENT_ID);
            await hydrateServerWorkspaceFromFirestore(DEFAULT_CLIENT_ID);
          }
          const fallback = await apiFetch<BootstrapResponse>('/api/bootstrap', {}, {
            clientId: DEFAULT_CLIENT_ID,
          });
          setData(fallback);
          if (!seededClientsRef.current.has(fallback.client.id)) {
            seededClientsRef.current.add(fallback.client.id);
            void persistBootstrapSnapshotToFirestore(fallback);
          }
          notify('Previous client workspace was unavailable — switched back to Sabali.', 'error');
          return;
        } catch (fallbackErr) {
          setLoadError(
            fallbackErr instanceof Error ? fallbackErr.message : 'Unable to load workspace',
          );
          return;
        }
      }
      setLoadError(msg);
    } finally {
      setLoadingData(false);
    }
  };

  const handleSwitchClient = async (clientId: string) => {
    setClientMenuOpen(false);
    if (clientId === data?.client.id) return;
    setActiveClientId(clientId);
    setInboxLeadId(null);
    setData(null);
    await fetchBootstrap(clientId);
    setSection('overview');
  };

  const handleClientCreated = async (created: ClientSummary) => {
    setAddClientOpen(false);
    setClientMenuOpen(false);
    setActiveClientId(created.id);
    setInboxLeadId(null);
    setData(null);
    await fetchBootstrap(created.id);
    setSection('business');
    notify(`Created "${created.name}" workspace. Configure its details and WhatsApp next.`, 'success');
  };

  const handleConfirmDeleteClient = async () => {
    if (!confirmDeleteClient) return;
    setDeletingClient(true);
    try {
      await apiFetch(`/api/clients/${confirmDeleteClient.id}`, { method: 'DELETE' });
      const deletedId = confirmDeleteClient.id;
      const deletedName = confirmDeleteClient.name;
      void deleteClientFromFirestore(deletedId).catch((err) =>
        console.warn('Firestore client delete skipped:', err),
      );
      hydratedClientsRef.current.delete(deletedId);
      seededClientsRef.current.delete(deletedId);
      setConfirmDeleteClient(null);
      if (getActiveClientId() === deletedId) {
        setActiveClientId(DEFAULT_CLIENT_ID);
        setInboxLeadId(null);
        setData(null);
        await fetchBootstrap(DEFAULT_CLIENT_ID);
        setSection('overview');
      } else {
        await fetchBootstrap();
      }
      notify(`Deleted "${deletedName}" workspace.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete client workspace.', 'error');
    } finally {
      setDeletingClient(false);
    }
  };

  useEffect(() => {
    let active = true;
    void testFirestoreConnection();
    void completeRedirectSignIn()
      .then((res) => {
        if (!active || !res) return;
        setUser(res.user);
        setHasGoogleToken(Boolean(res.googleAccessToken));
        setIsCheckingAuth(false);
        void fetchBootstrap();
      })
      .catch((err) => {
        if (!active) return;
        console.error('Redirect sign in failed:', err);
        setAuthNotice(formatAuthError(err));
      });

    const unsub = initAuth(
      (signedInUser, hasToken) => {
        setUser(signedInUser);
        setHasGoogleToken(hasToken || Boolean(getGoogleAccessToken()));
        setIsCheckingAuth(false);
        void fetchBootstrap();
      },
      () => {
        setUser(null);
        setHasGoogleToken(false);
        setData(null);
        setAlertsOpen(false);
        hydratedClientsRef.current.clear();
        seededClientsRef.current.clear();
        setIsCheckingAuth(false);
      },
    );
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const formatAuthError = (err: unknown): string => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    if (code === 'auth/unauthorized-domain') {
      const host = window.location.hostname;
      return `Domain "${host}" is not authorized in Firebase Auth. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains.`;
    }
    if (code === 'auth/popup-blocked') {
      return 'Your browser blocked the Google sign-in pop-up. Allow pop-ups for this site and try again.';
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return 'Sign-in pop-up was closed before finishing. Please try again.';
    }
    if (code === 'auth/operation-not-allowed') {
      return 'Google sign-in is not enabled yet. Enable Google under Firebase Console → Authentication → Sign-in method.';
    }
    if (code === 'auth/api-key-not-valid.-please-pass-a-valid-api-key.' || code === 'auth/invalid-api-key') {
      return 'Firebase API key restriction blocked this domain. Check your API key referrer rules in Google Cloud Console.';
    }
    return code
      ? `Sign-in failed (${code}). Check Firebase authorized domains and pop-up settings.`
      : 'Sign-in was cancelled or blocked. Please allow pop-ups and try again.';
  };

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setHasGoogleToken(Boolean(result.googleAccessToken));
      await fetchBootstrap();
    } catch (err) {
      console.error('Sign in failed:', err);
      setAuthNotice(formatAuthError(err));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignInRedirect = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      await googleSignInRedirect();
    } catch (err) {
      console.error('Redirect sign in failed:', err);
      setAuthNotice(formatAuthError(err));
      setIsSigningIn(false);
    }
  };

  const handleReconnectGoogle = async () => {
    try {
      const result = await googleSignIn();
      const gotToken = Boolean(result.googleAccessToken);
      setHasGoogleToken(gotToken);
      if (gotToken) {
        notify('Google Sheets & Calendar access refreshed for this session.', 'success');
      } else {
        notify(
          'Google signed you in, but did not return a Workspace access token. Try "Redirect instead" or add 24/7 server credentials.',
          'error',
        );
      }
    } catch (err) {
      notify(formatAuthError(err), 'error');
    }
  };

  const handleSignOut = async () => {
    await logout();
    setData(null);
    setUser(null);
    setHasGoogleToken(false);
  };

  const navigate = (next: DashboardSection, leadId?: string) => {
    if (leadId) setInboxLeadId(leadId);
    setSection(next);
    setMobileNavOpen(false);
  };

  const upsertLeadInState = (updated: Lead) => {
    setData((prev) => {
      if (!prev) return prev;
      const exists = prev.leads.some((l) => l.id === updated.id);
      const nextLeads = exists
        ? prev.leads.map((l) => (l.id === updated.id ? updated : l))
        : [updated, ...prev.leads];
      return {
        ...prev,
        leads: [...nextLeads].sort((a, b) =>
          b.lastConversationAt.localeCompare(a.lastConversationAt),
        ),
      };
    });
  };

  const handleQuickSyncSheet = async () => {
    try {
      const res = await apiFetch<{
        sheetSync: BootstrapResponse['sheetSync'];
        rowsWritten: number;
      }>('/api/sheets/sync-push', { method: 'POST' }, { includeGoogleToken: true });
      setData((prev) => (prev ? { ...prev, sheetSync: res.sheetSync } : prev));
      notify(`Synced ${res.rowsWritten} rows to Google Sheets.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Google Sheet sync failed', 'error');
    }
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 text-sm">
        Loading workspace...
      </div>
    );
  }

  if (!user) {
    return (
      <SignInScreen
        onSignIn={handleSignIn}
        onSignInRedirect={handleSignInRedirect}
        isSigningIn={isSigningIn}
        notice={authNotice}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      />
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Mobile backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-[248px] shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col transition-transform duration-200 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 relative">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setClientMenuOpen((v) => !v)}
              className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-left"
              aria-expanded={clientMenuOpen}
              aria-haspopup="listbox"
            >
              <div className="min-w-0">
                <div className="font-display text-sm font-bold tracking-tight text-slate-900 dark:text-white truncate">
                  {data?.client.name || 'Sabali'}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  {data?.clients.length
                    ? `${data.clients.length} client${data.clients.length === 1 ? '' : 's'} · Switch`
                    : 'Client workspace'}
                </div>
              </div>
              <ChevronDown
                className={`h-4 w-4 text-slate-500 shrink-0 transition-transform ${
                  clientMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="lg:hidden p-1.5 text-slate-500 shrink-0"
              aria-label="Close navigation"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {clientMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setClientMenuOpen(false)}
              />
              <div
                role="listbox"
                className="absolute left-3 right-3 top-[calc(100%-4px)] z-50 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1.5 max-h-80 overflow-y-auto"
              >
                <div className="px-3 py-1 text-[10px] font-medium text-slate-400 dark:text-slate-500">
                  Client workspaces
                </div>
                {(data?.clients ?? []).map((client) => {
                  const selected = client.id === data?.client.id;
                  return (
                    <div
                      key={client.id}
                      className={`group flex items-center gap-1 px-2 py-1 mx-1 rounded-lg ${
                        selected
                          ? 'bg-amber-50 dark:bg-amber-950/40'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <button
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => void handleSwitchClient(client.id)}
                        className="flex-1 min-w-0 flex items-center gap-2 py-1 px-1 text-left"
                      >
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-xs font-medium truncate ${
                              selected
                                ? 'text-amber-800 dark:text-amber-300'
                                : 'text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {client.name}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {[client.baseCity, `${client.leadCount ?? 0} leads`]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </div>
                        {selected && (
                          <Check className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                        )}
                      </button>
                      {!client.isDefault && data?.isPlatformAdmin && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setClientMenuOpen(false);
                            setConfirmDeleteClient(client);
                          }}
                          title={`Delete ${client.name}`}
                          aria-label={`Delete ${client.name}`}
                          className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 opacity-70 hover:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
                {data?.isPlatformAdmin && (
                  <div className="mt-1 pt-1 border-t border-slate-200 dark:border-slate-800 px-2">
                    <button
                      type="button"
                      onClick={() => {
                        setClientMenuOpen(false);
                        setAddClientOpen(true);
                      }}
                      className="w-full flex items-center gap-2 px-2 py-2 text-xs font-medium rounded-lg text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add new client</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="px-3 mb-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {group.label}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = section === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="text-xs font-medium text-slate-900 dark:text-white truncate">
            {data?.currentUser.name || user.displayName || user.email}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {data?.currentUser.role || 'member'} · {user.email}
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-1.5 mt-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-8 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {data?.client.name || 'Sabali'} /{' '}
              <span className="text-slate-900 dark:text-white font-medium">
                {SECTION_LABELS[section]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {data && (
              <button
                type="button"
                onClick={() => setAlertsOpen(true)}
                className="relative inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                aria-label="Open lead alerts"
              >
                <Bell className="h-3.5 w-3.5" />
                {(() => {
                  const openCount = data.alerts.filter((a) => !a.resolved).length;
                  return openCount > 0 ? (
                    <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-semibold rounded-full bg-amber-600 text-white">
                      {openCount > 99 ? '99+' : openCount}
                    </span>
                  ) : null;
                })()}
              </button>
            )}
            {data?.isPlatformAdmin && (
              <button
                type="button"
                onClick={() => setAddClientOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-amber-700 hover:bg-amber-800 text-white whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Add client</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              aria-label="Toggle dark mode"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto">
          {loadingData && !data ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-28 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
                />
              ))}
            </div>
          ) : loadError ? (
            <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-6 space-y-3 max-w-lg">
              <h2 className="font-display text-base font-semibold text-red-900 dark:text-red-200">
                Could not load workspace
              </h2>
              <p className="text-sm text-red-800 dark:text-red-300">{loadError}</p>
              <button
                type="button"
                onClick={() => fetchBootstrap()}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-red-700 text-white hover:bg-red-800"
              >
                Retry
              </button>
            </div>
          ) : data ? (
            <div key={data.client.id}>
              {section === 'overview' && (
                <OverviewSection
                  stats={data.stats}
                  leads={data.leads}
                  setupSteps={data.setupSteps}
                  sheetSync={data.sheetSync}
                  whatsappConfig={data.whatsappConfig}
                  hasGoogleToken={hasGoogleToken}
                  onNavigate={navigate}
                  onQuickSyncSheet={handleQuickSyncSheet}
                />
              )}
              {section === 'inbox' && (
                <InboxSection
                  leads={data.leads}
                  initialLeadId={inboxLeadId}
                  packages={data.packages}
                  media={data.media}
                  team={data.team}
                  onLeadUpdated={(lead) => {
                    upsertLeadInState(lead);
                    void persistLeadToFirestore(data.client.id, lead).catch(() => {});
                  }}
                  onNotify={notify}
                />
              )}
              {section === 'leads' && (
                <LeadsSection
                  leads={data.leads}
                  packages={data.packages}
                  team={data.team}
                  currentUserRole={data.currentUser.role}
                  onLeadCreated={(lead) => {
                    upsertLeadInState(lead);
                    void persistLeadToFirestore(data.client.id, lead).catch(() => {});
                    void fetchBootstrap();
                  }}
                  onLeadUpdated={(lead) => {
                    upsertLeadInState(lead);
                    void persistLeadToFirestore(data.client.id, lead).catch(() => {});
                    void fetchBootstrap();
                  }}
                  onLeadDeleted={(leadId) => {
                    setData((prev) =>
                      prev ? { ...prev, leads: prev.leads.filter((l) => l.id !== leadId) } : prev,
                    );
                    void deleteLeadFromFirestore(data.client.id, leadId).catch(() => {});
                    void fetchBootstrap();
                  }}
                  onOpenInbox={(leadId) => navigate('inbox', leadId)}
                  onNotify={notify}
                />
              )}
              {section === 'simulator' && (
                <SimulatorSection
                  onSimulationRan={({ lead, stats, setupSteps }) => {
                    upsertLeadInState(lead);
                    setData((prev) => (prev ? { ...prev, stats, setupSteps } : prev));
                    void persistLeadToFirestore(data.client.id, lead).catch(() => {});
                  }}
                  onNotify={notify}
                />
              )}
              {section === 'business' && (
                <BusinessSection
                  profile={data.businessProfile}
                  onUpdated={(businessProfile, setupSteps) => {
                    const updatedClient = {
                      ...data.client,
                      name: businessProfile.bandName || data.client.name,
                      baseCity: businessProfile.baseCity || data.client.baseCity,
                    };
                    setData((prev) => {
                      if (!prev) return prev;
                      return {
                        ...prev,
                        businessProfile,
                        setupSteps,
                        client: updatedClient,
                        clients: prev.clients.map((c) =>
                          c.id === updatedClient.id ? updatedClient : c,
                        ),
                      };
                    });
                    void persistClientSection(data.client.id, 'businessProfile', businessProfile).catch(() => {});
                    if (user?.uid) {
                      void persistClientWorkspaceMeta(updatedClient, user.uid, true).catch(() => {});
                    }
                  }}
                  onNotify={notify}
                />
              )}
              {section === 'packages' && (
                <PackagesSection
                  packages={data.packages}
                  onUpdated={(packages, setupSteps) => {
                    setData((prev) => (prev ? { ...prev, packages, setupSteps } : prev));
                    void persistClientSection(data.client.id, 'packages', packages).catch(() => {});
                  }}
                  onNotify={notify}
                />
              )}
              {section === 'media' && (
                <MediaSection
                  media={data.media}
                  onUpdated={(media, setupSteps) => {
                    setData((prev) => (prev ? { ...prev, media, setupSteps } : prev));
                    void persistClientSection(data.client.id, 'media', media).catch(() => {});
                  }}
                  onNotify={notify}
                />
              )}
              {section === 'personality' && (
                <PersonalitySection
                  personality={data.aiPersonality}
                  onUpdated={(aiPersonality, setupSteps) => {
                    setData((prev) => (prev ? { ...prev, aiPersonality, setupSteps } : prev));
                    void persistClientSection(data.client.id, 'aiPersonality', aiPersonality).catch(() => {});
                  }}
                  onNotify={notify}
                />
              )}
              {section === 'followups' && (
                <FollowUpsSection
                  config={data.followUpConfig}
                  isAdmin={data.currentUser.role === 'admin'}
                  onUpdated={(followUpConfig, setupSteps) => {
                    setData((prev) => (prev ? { ...prev, followUpConfig, setupSteps } : prev));
                    void persistClientSection(data.client.id, 'followUpConfig', followUpConfig).catch(() => {});
                  }}
                  onNotify={notify}
                />
              )}
              {section === 'whatsapp' && (
                <WhatsAppSection
                  config={data.whatsappConfig}
                  currentUserRole={data.currentUser.role}
                  onUpdated={(whatsappConfig, setupSteps) =>
                    setData((prev) => (prev ? { ...prev, whatsappConfig, setupSteps } : prev))
                  }
                  onNotify={notify}
                />
              )}
              {section === 'calendar' && (
                <CalendarSection
                  settings={data.calendarSettings}
                  isAdmin={data.currentUser.role === 'admin'}
                  hasGoogleToken={hasGoogleToken}
                  onReconnectGoogle={handleReconnectGoogle}
                  onReconnectGoogleRedirect={handleSignInRedirect}
                  onUpdated={(calendarSettings, setupSteps) => {
                    setData((prev) => (prev ? { ...prev, calendarSettings, setupSteps } : prev));
                    void persistClientSection(data.client.id, 'calendarSettings', calendarSettings).catch(() => {});
                  }}
                  onNotify={notify}
                />
              )}
              {section === 'sheets' && (
                <SheetsTeamSection
                  sheetSync={data.sheetSync}
                  team={data.team}
                  logs={data.logs}
                  currentUserRole={data.currentUser.role}
                  currentUserEmail={data.currentUser.email}
                  hasGoogleToken={hasGoogleToken}
                  onReconnectGoogle={handleReconnectGoogle}
                  onSheetUpdated={(sheetSync) => {
                    setData((prev) => (prev ? { ...prev, sheetSync } : prev));
                    void persistClientSection(data.client.id, 'sheetSync', sheetSync).catch(() => {});
                  }}
                  onPullSynced={(payload) => {
                    setData((prev) =>
                      prev
                        ? {
                            ...prev,
                            sheetSync: payload.sheetSync,
                            leads: payload.leads,
                            packages: payload.packages,
                            media: payload.media,
                          }
                        : prev,
                    );
                    void persistClientSection(data.client.id, 'sheetSync', payload.sheetSync).catch(() => {});
                    void persistClientSection(data.client.id, 'packages', payload.packages).catch(() => {});
                    void persistClientSection(data.client.id, 'media', payload.media).catch(() => {});
                    void fetchBootstrap();
                  }}
                  onTeamUpdated={(team) => {
                    setData((prev) => (prev ? { ...prev, team } : prev));
                    void persistMembersToFirestore(data.client.id, team, data.isPlatformAdmin).catch(() => {});
                  }}
                  onNotify={notify}
                />
              )}
              {section === 'wizard' && (
                <SetupWizardSection steps={data.setupSteps} onNavigate={navigate} />
              )}
            </div>
          ) : null}
        </main>
        <footer className="px-4 sm:px-8 py-4 border-t border-slate-200/80 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400">
          <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2">
            <span>{data?.client.name || 'Sabali'} Sales Assistant</span>
            <span>© {new Date().getFullYear()} Nachiket Deodikar. All rights reserved.</span>
          </div>
        </footer>
      </div>

      {/* Alerts Drawer */}
      {data && (
        <AlertsDrawer
          open={alertsOpen}
          onClose={() => setAlertsOpen(false)}
          alerts={data.alerts}
          alertSettings={data.alertSettings}
          isAdmin={data.currentUser.role === 'admin'}
          onAlertsUpdated={(alerts) => {
            setData((prev) => (prev ? { ...prev, alerts } : prev));
            for (const alert of alerts.slice(0, 20)) {
              void persistAlertToFirestore(data.client.id, alert).catch(() => {});
            }
          }}
          onSettingsUpdated={(alertSettings) => {
            setData((prev) => (prev ? { ...prev, alertSettings } : prev));
            void saveAlertSettingsToFirestore(data.client.id, alertSettings).catch(() => {});
          }}
          onOpenLead={(leadId) => navigate('inbox', leadId)}
          onNotify={notify}
        />
      )}

      {/* Add Client Modal */}
      <AddClientModal
        open={addClientOpen}
        onClose={() => setAddClientOpen(false)}
        onCreated={handleClientCreated}
        onNotify={notify}
      />

      {/* Delete Client Confirmation Modal */}
      {confirmDeleteClient && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Delete "{confirmDeleteClient.name}"?
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              This permanently removes this client workspace, its saved leads, conversations,
              packages, media links, and WhatsApp configuration from the server. Any synced Google
              Sheet will remain untouched.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteClient(null)}
                disabled={deletingClient}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteClient()}
                disabled={deletingClient}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-red-700 hover:bg-red-800 text-white disabled:opacity-60"
              >
                {deletingClient ? 'Deleting...' : 'Delete workspace'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-lg border px-4 py-3 text-xs font-medium shadow-lg ${
            toast.type === 'error'
              ? 'bg-red-950 border-red-800 text-red-100'
              : 'bg-slate-900 border-slate-700 text-white'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
