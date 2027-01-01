import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  PauseCircle,
  PlayCircle,
  Search,
  Send,
  UserCheck,
  Video,
} from 'lucide-react';
import { apiFetch } from '../lib/firebase';
import type {
  ConversationMessage,
  Lead,
  LeadStatus,
  MediaAsset,
  PackageItem,
  TeamMember,
} from '../types/sabali';

interface InboxSectionProps {
  leads: Lead[];
  initialLeadId?: string | null;
  packages: PackageItem[];
  media: MediaAsset[];
  team: TeamMember[];
  onLeadUpdated: (lead: Lead) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

const LEAD_STATUSES: Array<{ value: LeadStatus; label: string }> = [
  { value: 'new', label: 'New' },
  { value: 'active', label: 'Active' },
  { value: 'interested', label: 'Interested' },
  { value: 'qualified', label: 'Qualified' },
  { value: 'negotiating', label: 'Negotiating' },
  { value: 'booked', label: 'Booked' },
  { value: 'lost', label: 'Lost' },
];

export function InboxSection({
  leads,
  initialLeadId,
  packages,
  media,
  team,
  onLeadUpdated,
  onNotify,
}: InboxSectionProps) {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(
    initialLeadId || leads[0]?.id || null,
  );
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);

  const selectedLead = leads.find((l) => l.id === selectedId) ?? null;

  useEffect(() => {
    if (initialLeadId) setSelectedId(initialLeadId);
  }, [initialLeadId]);

  useEffect(() => {
    if (!selectedId && leads.length > 0) {
      setSelectedId(leads[0].id);
    }
  }, [leads, selectedId]);

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    setLoadingMsgs(true);
    apiFetch<{ lead: Lead; messages: ConversationMessage[] }>(
      `/api/conversations/${selectedId}`,
    )
      .then((res) => {
        if (!cancelled) {
          setMessages(res.messages);
          setNotesDraft(res.lead.internalNotes || '');
        }
      })
      .catch((err) => {
        if (!cancelled) onNotify(err instanceof Error ? err.message : 'Failed to load chat', 'error');
      })
      .finally(() => {
        if (!cancelled) setLoadingMsgs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const filteredLeads = leads.filter((l) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      l.name.toLowerCase().includes(q) ||
      l.phone.includes(q) ||
      l.city.toLowerCase().includes(q) ||
      l.eventType.toLowerCase().includes(q)
    );
  });

  const handleToggleAi = async (paused: boolean) => {
    if (!selectedLead) return;
    try {
      const res = await apiFetch<{ lead: Lead }>(
        `/api/conversations/${selectedLead.id}/toggle-ai`,
        {
          method: 'POST',
          body: JSON.stringify({ aiPaused: paused }),
        },
      );
      onLeadUpdated(res.lead);
      onNotify(
        paused
          ? 'AI paused — you have taken over this conversation.'
          : 'AI resumed for this conversation.',
        'success',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to toggle AI', 'error');
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLead || !replyText.trim()) return;
    setSending(true);
    try {
      const res = await apiFetch<{
        message: ConversationMessage;
        lead: Lead;
        error?: string;
      }>(`/api/conversations/${selectedLead.id}/reply`, {
        method: 'POST',
        body: JSON.stringify({ text: replyText.trim() }),
      });
      setMessages((prev) => [...prev, res.message]);
      onLeadUpdated(res.lead);
      setReplyText('');
      if (res.error) {
        onNotify(`Saved locally, but Meta delivery failed: ${res.error}`, 'error');
      } else {
        onNotify(
          res.message.simulated
            ? 'Manual reply saved in simulated thread (AI auto-paused).'
            : 'Reply sent via WhatsApp Cloud API (AI auto-paused).',
          'success',
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to send reply', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleUpdateLead = async (patch: Partial<Lead>) => {
    if (!selectedLead) return;
    try {
      const res = await apiFetch<{ lead: Lead }>(`/api/leads/${selectedLead.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      onLeadUpdated(res.lead);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update lead', 'error');
    }
  };

  const handleSaveNotes = async () => {
    if (!selectedLead) return;
    setSavingNotes(true);
    try {
      await handleUpdateLead({ internalNotes: notesDraft });
      onNotify('Internal notes saved.', 'success');
    } finally {
      setSavingNotes(false);
    }
  };

  const insertMedia = (asset: MediaAsset) => {
    setReplyText((prev) =>
      `${prev ? prev + '\n' : ''}${asset.title}: ${asset.url}`.trim(),
    );
  };

  const insertPackage = (pkg: PackageItem) => {
    const price =
      pkg.approved && pkg.price !== null
        ? `${pkg.currency} ${pkg.price.toLocaleString('en-IN')}`
        : 'quote shared by our team';
    setReplyText((prev) =>
      `${prev ? prev + '\n' : ''}${pkg.name} (${pkg.configuration}, ${pkg.durationMinutes} min): ${price}.`.trim(),
    );
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Inbox &amp; Human Takeover
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Review live WhatsApp threads, pause AI to reply manually, assign salespeople, and keep internal notes.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden grid lg:grid-cols-12 min-h-[640px]">
        {/* Left thread list */}
        <div className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer or phone"
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-600"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70 max-h-[580px]">
            {filteredLeads.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No conversations match your search.
              </div>
            ) : (
              filteredLeads.map((lead) => {
                const active = lead.id === selectedId;
                return (
                  <button
                    key={lead.id}
                    type="button"
                    onClick={() => setSelectedId(lead.id)}
                    className={`w-full text-left px-4 py-3 transition-colors ${
                      active
                        ? 'bg-amber-50 dark:bg-amber-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {lead.name || `+${lead.phone}`}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400 shrink-0 tabular-nums">
                        {new Date(lead.lastConversationAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                      {lead.lastMessagePreview || 'No messages yet'}
                    </p>
                    <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="capitalize">{lead.status}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {lead.aiPaused ? 'Human' : lead.optOut ? 'Opt-out' : 'AI'}
                      </span>
                      {lead.escalationFlag && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-700 dark:text-amber-400 font-medium">
                            Needs team
                          </span>
                        </>
                      )}
                      {lead.source === 'simulator' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Sim</span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Center message thread */}
        <div className="lg:col-span-6 flex flex-col border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800">
          {!selectedLead ? (
            <div className="flex-1 flex items-center justify-center p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Select a conversation to view full WhatsApp history.
            </div>
          ) : (
            <>
              {/* Thread header */}
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {selectedLead.name || 'Unnamed inquiry'}
                  </div>
                  <div className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    +{selectedLead.phone} · Lang: {selectedLead.language} ·{' '}
                    {selectedLead.source === 'simulator' ? 'Simulated test' : 'Live WhatsApp'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleAi(!selectedLead.aiPaused)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    selectedLead.aiPaused
                      ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                      : 'border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100'
                  }`}
                >
                  {selectedLead.aiPaused ? (
                    <>
                      <PlayCircle className="h-3.5 w-3.5" />
                      <span>Resume AI</span>
                    </>
                  ) : (
                    <>
                      <PauseCircle className="h-3.5 w-3.5" />
                      <span>Take over (pause AI)</span>
                    </>
                  )}
                </button>
              </div>

              {selectedLead.escalationFlag && (
                <div className="px-5 py-2.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900/60 flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    Escalated for human review:{' '}
                    <strong>{selectedLead.escalationFlag.replace(/_/g, ' ')}</strong>. The AI did
                    not confirm bookings, discounts, or payments.
                  </span>
                </div>
              )}

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50/70 dark:bg-slate-950/60 max-h-[440px]">
                {loadingMsgs ? (
                  <div className="text-xs text-slate-500">Loading conversation...</div>
                ) : messages.length === 0 ? (
                  <div className="text-xs text-slate-500 text-center py-8">
                    No messages recorded for this lead yet.
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isOut = msg.direction === 'out';
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-xl px-4 py-2.5 text-sm leading-relaxed border ${
                            !isOut
                              ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'
                              : msg.sender === 'human'
                                ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                                : 'bg-amber-700 border-amber-700 text-white'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 text-[11px] opacity-80 mb-1">
                            {msg.sender === 'ai' && <Bot className="h-3 w-3" />}
                            {msg.sender === 'human' && <UserCheck className="h-3 w-3" />}
                            <span>
                              {msg.sender === 'customer'
                                ? 'Customer'
                                : msg.sender === 'ai'
                                  ? 'Sabali AI'
                                  : 'Team member'}
                            </span>
                            {msg.type !== 'text' && <span>· {msg.type}</span>}
                            {msg.simulated && <span>· Simulated</span>}
                          </div>
                          {msg.transcript && (
                            <p className="text-xs italic opacity-85 mb-1">
                              Transcript: {msg.transcript}
                            </p>
                          )}
                          <p className="whitespace-pre-wrap">{msg.text}</p>
                          <div className="mt-1.5 flex items-center justify-end gap-2 text-[10px] opacity-75 font-mono tabular-nums">
                            <span>
                              {new Date(msg.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {isOut && <span>· {msg.status}</span>}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Quick insert + manual reply box */}
              <div className="border-t border-slate-200 dark:border-slate-800 p-4 space-y-2.5 bg-white dark:bg-slate-900">
                {(media.length > 0 || packages.length > 0) && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {media.slice(0, 3).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => insertMedia(m)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Video className="h-3 w-3" />
                        <span className="truncate max-w-[120px]">{m.title}</span>
                      </button>
                    ))}
                    {packages.slice(0, 2).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => insertPackage(p)}
                        className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        + {p.configuration}
                      </button>
                    ))}
                  </div>
                )}

                <form onSubmit={handleSendReply} className="flex items-end gap-2">
                  <textarea
                    rows={2}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Send a manual reply (automatically pauses AI for this lead)..."
                    className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-600 resize-none"
                  />
                  <button
                    type="submit"
                    disabled={sending || !replyText.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-amber-700 hover:bg-slate-800 dark:hover:bg-amber-800 text-white text-xs font-medium disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{sending ? 'Sending...' : 'Send'}</span>
                  </button>
                </form>
              </div>
            </>
          )}
        </div>

        {/* Right lead summary & internal notes */}
        <div className="lg:col-span-3 p-5 space-y-5 overflow-y-auto max-h-[640px]">
          {!selectedLead ? (
            <p className="text-xs text-slate-500">Lead details appear here.</p>
          ) : (
            <>
              <div className="space-y-3">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Lead controls
                </h3>
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Lead status
                  </label>
                  <select
                    value={selectedLead.status}
                    onChange={(e) => handleUpdateLead({ status: e.target.value as LeadStatus })}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    {LEAD_STATUSES.map((st) => (
                      <option key={st.value} value={st.value}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Assigned salesperson
                  </label>
                  <select
                    value={selectedLead.assignedTo}
                    onChange={(e) => handleUpdateLead({ assignedTo: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="">Unassigned</option>
                    {team.map((m) => (
                      <option key={m.id} value={m.name || m.email}>
                        {m.name || m.email} ({m.role})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2 text-xs">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-2">
                  Collected event details
                </h3>
                {[
                  ['Event type', selectedLead.eventType],
                  ['Event date', selectedLead.eventDate],
                  ['City', selectedLead.city],
                  ['Venue', selectedLead.venue],
                  ['Audience size', selectedLead.audienceSize],
                  ['Duration', selectedLead.duration],
                  ['Band size', selectedLead.requiredBandConfig],
                  ['Budget', selectedLead.budget],
                  ['Special notes', selectedLead.specialRequirements],
                ].map(([label, val]) => (
                  <div key={label} className="flex justify-between gap-3 py-1 border-b border-slate-100 dark:border-slate-800/60">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">{label}</span>
                    <span className="text-slate-900 dark:text-slate-100 text-right">
                      {val || '—'}
                    </span>
                  </div>
                ))}
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2">
                <label className="block font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Internal notes
                </label>
                <textarea
                  rows={4}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="Private team notes (never sent to customer)..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-600"
                />
                <button
                  type="button"
                  onClick={handleSaveNotes}
                  disabled={savingNotes}
                  className="w-full py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  {savingNotes ? 'Saving...' : 'Save internal notes'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
