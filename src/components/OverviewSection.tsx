import { useState } from 'react';
import {
  BarChart,
  Bar,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  AreaChart,
  Area,
} from 'recharts';
import { ArrowRight, ExternalLink, MessageSquare, RefreshCw, Sparkles } from 'lucide-react';
import type {
  DashboardSection,
  DashboardStats,
  Lead,
  SetupStepStatus,
  SheetSyncState,
  WhatsAppPublicConfig,
} from '../types/sabali';

interface OverviewSectionProps {
  stats: DashboardStats;
  leads: Lead[];
  setupSteps: SetupStepStatus[];
  sheetSync: SheetSyncState;
  whatsappConfig: WhatsAppPublicConfig;
  hasGoogleToken: boolean;
  onNavigate: (section: DashboardSection, leadId?: string) => void;
  onQuickSyncSheet: () => Promise<void>;
}

const STATUS_LABEL: Record<Lead['status'], string> = {
  new: 'New',
  active: 'Active',
  interested: 'Interested',
  qualified: 'Qualified',
  negotiating: 'Negotiating',
  booked: 'Booked',
  lost: 'Lost',
};

export function OverviewSection({
  stats,
  leads,
  setupSteps,
  sheetSync,
  whatsappConfig,
  hasGoogleToken,
  onNavigate,
  onQuickSyncSheet,
}: OverviewSectionProps) {
  const [chartView, setChartView] = useState<'daily' | 'monthly'>('daily');
  const [syncing, setSyncing] = useState(false);

  const completedSteps = setupSteps.filter((s) => s.status === 'completed').length;
  const recentLeads = leads.slice(0, 6);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await onQuickSyncSheet();
    } finally {
      setSyncing(false);
    }
  };

  const kpis = [
    { label: 'Total inquiries', value: stats.totalInquiries, sub: 'All WhatsApp & test leads' },
    { label: 'New leads', value: stats.newLeads, sub: 'Awaiting qualification' },
    { label: 'Active conversations', value: stats.activeConversations, sub: 'Interested or negotiating' },
    { label: 'Qualified leads', value: stats.qualifiedLeads, sub: 'Event details collected' },
    { label: 'Bookings confirmed', value: stats.bookingsConfirmed, sub: 'Human-approved bookings' },
    { label: 'Follow-ups pending', value: stats.followUpsPending, sub: 'Within policy limits' },
    { label: 'Conversion rate', value: `${stats.conversionRate}%`, sub: 'Booked / total inquiries' },
    { label: 'Human takeover', value: stats.humanTakeoverCount, sub: 'AI paused conversations' },
  ];

  return (
    <div className="space-y-8">
      {/* Header row with single primary action */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Sabali booking pipeline ·{' '}
            {whatsappConfig.aiActive && whatsappConfig.verified
              ? 'WhatsApp AI live'
              : 'WhatsApp AI paused (setup required)'}{' '}
            · {completedSteps} of {setupSteps.length} setup steps complete
          </p>
        </div>

        <div className="flex items-center gap-3">
          {sheetSync.spreadsheetId ? (
            <>
              <button
                type="button"
                onClick={handleSync}
                disabled={syncing || !hasGoogleToken}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span>{syncing ? 'Syncing...' : 'Sync Sheet'}</span>
              </button>
              {sheetSync.spreadsheetUrl && (
                <a
                  href={sheetSync.spreadsheetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <span>Open Sheet</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('sheets')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <span>Connect Google Sheet</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('simulator')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-amber-700 hover:bg-amber-800 text-white transition-colors whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Test AI chat</span>
          </button>
        </div>
      </div>

      {/* KPI Grid (flat single-elevation hairline cards) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
          >
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {kpi.label}
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
              {kpi.value}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-500">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Inquiry Charts + Setup Checklist */}
      <div className="grid lg:grid-cols-3 gap-6 items-stretch">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-6">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Inquiry trends
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {chartView === 'daily'
                  ? 'Daily incoming leads across the last 14 days'
                  : 'Monthly inquiries, qualified leads, and bookings (6 months)'}
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setChartView('daily')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  chartView === 'daily'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Daily
              </button>
              <button
                type="button"
                onClick={() => setChartView('monthly')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  chartView === 'monthly'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Monthly
              </button>
            </div>
          </div>

          <div className="h-64 w-full">
            {chartView === 'daily' ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={stats.dailyStats} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.18} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: 8,
                      fontSize: 12,
                      color: '#f8fafc',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="inquiries"
                    name="Inquiries"
                    stroke="#b45309"
                    strokeWidth={2}
                    fill="#d97706"
                    fillOpacity={0.15}
                  />
                  <Area
                    type="monotone"
                    dataKey="booked"
                    name="Booked"
                    stroke="#16a34a"
                    strokeWidth={2}
                    fill="#16a34a"
                    fillOpacity={0.12}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.monthlyStats} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.18} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: 8,
                      fontSize: 12,
                      color: '#f8fafc',
                    }}
                  />
                  <Bar dataKey="inquiries" name="Inquiries" fill="#b45309" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="qualified" name="Qualified" fill="#64748b" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="booked" name="Booked" fill="#16a34a" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Setup Progress Card */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Setup checklist
              </h2>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {completedSteps}/{setupSteps.length}
              </span>
            </div>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full bg-amber-700 transition-all duration-300"
                style={{ width: `${Math.round((completedSteps / setupSteps.length) * 100)}%` }}
              />
            </div>

            <div className="mt-5 space-y-3">
              {setupSteps.slice(0, 6).map((step) => (
                <div key={step.id} className="flex items-start justify-between gap-2 text-xs">
                  <span className="text-slate-700 dark:text-slate-300 leading-snug">
                    {step.stepNumber}. {step.title}
                  </span>
                  <span
                    className={`shrink-0 font-medium ${
                      step.status === 'completed'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : step.status === 'failed'
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {step.status === 'completed'
                      ? 'Done'
                      : step.status === 'failed'
                        ? 'Failed'
                        : 'Pending'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('wizard')}
            className="mt-6 w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <span>Open 12-step setup wizard</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Recent WhatsApp Conversations */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Recent WhatsApp conversations
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Latest customer threads across live webhooks and simulated tests
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('inbox')}
            className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap"
          >
            View all inbox
          </button>
        </div>

        {recentLeads.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <MessageSquare className="h-8 w-8 mx-auto text-slate-400 dark:text-slate-600" />
            <h3 className="mt-3 text-sm font-medium text-slate-900 dark:text-white">
              No conversations yet
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Run a simulated English, Hindi, or Hinglish inquiry right now to test Gemini,
              lead extraction, calendar checks, and human takeover — or connect your Meta webhook.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('simulator')}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-amber-700 hover:bg-amber-800 text-white transition-colors"
            >
              <span>Run simulated inquiry</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="px-6 py-3">Customer</th>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Last message</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-6 py-3 text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {recentLeads.map((lead) => (
                  <tr
                    key={lead.id}
                    onClick={() => onNavigate('inbox', lead.id)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <td className="px-6 py-3.5">
                      <div className="font-medium text-slate-900 dark:text-white">
                        {lead.name || 'Unnamed inquiry'}
                      </div>
                      <div className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        +{lead.phone} · {lead.source === 'simulator' ? 'Simulated' : 'WhatsApp'}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                      <div>{lead.eventType || 'Not specified'}</div>
                      <div className="text-slate-500 dark:text-slate-500">
                        {[lead.eventDate, lead.city].filter(Boolean).join(' · ') || '—'}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300 max-w-xs truncate">
                      {lead.lastMessagePreview || 'No messages yet'}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium text-slate-800 dark:text-slate-200">
                      {STATUS_LABEL[lead.status]}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-400">
                      {lead.aiPaused ? 'Human takeover' : lead.optOut ? 'Opted out' : 'AI active'}
                    </td>
                    <td className="px-6 py-3.5 text-right font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {new Date(lead.lastConversationAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
