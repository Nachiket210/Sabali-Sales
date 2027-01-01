import { useEffect, useState } from 'react';
import {
  Bot,
  Calendar,
  CheckSquare,
  FileSpreadsheet,
  Film,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Music2,
  Package,
  Repeat,
  Smartphone,
  Sun,
  TestTube2,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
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
  apiFetch,
  completeRedirectSignIn,
  getGoogleAccessToken,
  googleSignIn,
  googleSignInRedirect,
  initAuth,
  logout,
} from './lib/firebase';
import type { BootstrapResponse, DashboardSection, Lead } from './types/sabali';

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
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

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

  const fetchBootstrap = async () => {
    setLoadingData(true);
    setLoadError(null);
    try {
      const payload = await apiFetch<BootstrapResponse>('/api/bootstrap');
      setData(payload);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load workspace');
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    let active = true;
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
      setHasGoogleToken(Boolean(result.googleAccessToken));
      notify('Google Sheets & Calendar access refreshed for this session.', 'success');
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
        Loading Sabali workspace...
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
        <div className="h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate('overview')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap"
          >
            Sabali
          </button>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1 text-slate-500"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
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
              Sabali / <span className="text-slate-900 dark:text-white font-medium">{SECTION_LABELS[section]}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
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
                Could not load Sabali workspace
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
            <>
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
                  onLeadUpdated={upsertLeadInState}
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
                    void fetchBootstrap();
                  }}
                  onLeadUpdated={(lead) => {
                    upsertLeadInState(lead);
                    void fetchBootstrap();
                  }}
                  onLeadDeleted={(leadId) => {
                    setData((prev) =>
                      prev ? { ...prev, leads: prev.leads.filter((l) => l.id !== leadId) } : prev,
                    );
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
                  }}
                  onNotify={notify}
                />
              )}
              {section === 'business' && (
                <BusinessSection
                  profile={data.businessProfile}
                  onUpdated={(businessProfile, setupSteps) =>
                    setData((prev) => (prev ? { ...prev, businessProfile, setupSteps } : prev))
                  }
                  onNotify={notify}
                />
              )}
              {section === 'packages' && (
                <PackagesSection
                  packages={data.packages}
                  onUpdated={(packages, setupSteps) =>
                    setData((prev) => (prev ? { ...prev, packages, setupSteps } : prev))
                  }
                  onNotify={notify}
                />
              )}
              {section === 'media' && (
                <MediaSection
                  media={data.media}
                  onUpdated={(media, setupSteps) =>
                    setData((prev) => (prev ? { ...prev, media, setupSteps } : prev))
                  }
                  onNotify={notify}
                />
              )}
              {section === 'personality' && (
                <PersonalitySection
                  personality={data.aiPersonality}
                  onUpdated={(aiPersonality, setupSteps) =>
                    setData((prev) => (prev ? { ...prev, aiPersonality, setupSteps } : prev))
                  }
                  onNotify={notify}
                />
              )}
              {section === 'followups' && (
                <FollowUpsSection
                  config={data.followUpConfig}
                  onUpdated={(followUpConfig, setupSteps) =>
                    setData((prev) => (prev ? { ...prev, followUpConfig, setupSteps } : prev))
                  }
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
                  hasGoogleToken={hasGoogleToken}
                  onReconnectGoogle={handleReconnectGoogle}
                  onUpdated={(calendarSettings, setupSteps) =>
                    setData((prev) => (prev ? { ...prev, calendarSettings, setupSteps } : prev))
                  }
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
                  onSheetUpdated={(sheetSync) =>
                    setData((prev) => (prev ? { ...prev, sheetSync } : prev))
                  }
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
                    void fetchBootstrap();
                  }}
                  onTeamUpdated={(team) =>
                    setData((prev) => (prev ? { ...prev, team } : prev))
                  }
                  onNotify={notify}
                />
              )}
              {section === 'wizard' && (
                <SetupWizardSection steps={data.setupSteps} onNavigate={navigate} />
              )}
            </>
          ) : null}
        </main>
      </div>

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
