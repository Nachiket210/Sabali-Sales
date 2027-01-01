import { useState } from 'react';
import { CheckCircle2, Copy, Power, Send, ShieldCheck, Smartphone } from 'lucide-react';
import { apiFetch } from '../lib/firebase';
import type { SetupStepStatus, UserRole, WhatsAppPublicConfig } from '../types/sabali';

interface WhatsAppSectionProps {
  config: WhatsAppPublicConfig;
  currentUserRole: UserRole;
  onUpdated: (cfg: WhatsAppPublicConfig, steps: SetupStepStatus[]) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function WhatsAppSection({
  config,
  currentUserRole,
  onUpdated,
  onNotify,
}: WhatsAppSectionProps) {
  const isAdmin = currentUserRole === 'admin';
  const [form, setForm] = useState({
    businessPhoneNumber: config.businessPhoneNumber,
    metaBusinessAccountId: config.metaBusinessAccountId,
    whatsappBusinessAccountId: config.whatsappBusinessAccountId,
    phoneNumberId: config.phoneNumberId,
    accessToken: '',
    appSecret: '',
    verifyToken: '',
    coexistenceMode: config.coexistenceMode,
  });
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [testTo, setTestTo] = useState('');
  const [testBody, setTestBody] = useState(
    'Hi from Sabali! This is a live verification test from your WhatsApp Sales Assistant.',
  );
  const [sendingTest, setSendingTest] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{
        whatsappConfig: WhatsAppPublicConfig;
        setupSteps: SetupStepStatus[];
      }>('/api/whatsapp/config', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      onUpdated(res.whatsappConfig, res.setupSteps);
      setForm((prev) => ({
        ...prev,
        accessToken: '',
        appSecret: '',
        verifyToken: '',
      }));
      onNotify('WhatsApp settings saved securely on server.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleVerify = async () => {
    setVerifying(true);
    try {
      const res = await apiFetch<{
        result: { verified: boolean; error?: string; verifiedName?: string | null };
        whatsappConfig: WhatsAppPublicConfig;
        setupSteps: SetupStepStatus[];
      }>('/api/whatsapp/verify', { method: 'POST' });
      onUpdated(res.whatsappConfig, res.setupSteps);
      if (res.result.verified) {
        onNotify(
          `Verified with Meta: ${res.result.verifiedName || res.whatsappConfig.businessPhoneNumber}`,
          'success',
        );
      } else {
        onNotify(res.result.error || 'Meta verification failed.', 'error');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Verification failed', 'error');
    } finally {
      setVerifying(false);
    }
  };

  const handleToggleActive = async () => {
    try {
      const res = await apiFetch<{
        whatsappConfig: WhatsAppPublicConfig;
        setupSteps: SetupStepStatus[];
      }>('/api/whatsapp/toggle-active', {
        method: 'PUT',
        body: JSON.stringify({ aiActive: !config.aiActive }),
      });
      onUpdated(res.whatsappConfig, res.setupSteps);
      onNotify(
        res.whatsappConfig.aiActive
          ? 'Live AI WhatsApp assistant activated.'
          : 'Live AI auto-replies paused.',
        'success',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Toggle failed', 'error');
    }
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingTest(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        error?: string;
        whatsappConfig: WhatsAppPublicConfig;
        setupSteps: SetupStepStatus[];
      }>('/api/whatsapp/test-message', {
        method: 'POST',
        body: JSON.stringify({ toPhone: testTo, message: testBody }),
      });
      onUpdated(res.whatsappConfig, res.setupSteps);
      if (res.ok) onNotify('Live Meta test message submitted successfully.', 'success');
      else onNotify(res.error || 'Test message failed.', 'error');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Test message failed', 'error');
    } finally {
      setSendingTest(false);
    }
  };

  const copyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(config.webhookUrl);
      onNotify('Webhook URL copied.', 'success');
    } catch {
      onNotify('Copy manually from the box.', 'error');
    }
  };

  const inputCls =
    'w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-600 disabled:opacity-60';

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
            WhatsApp Business Connection
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Official Meta Cloud API integration · Status:{' '}
            <strong
              className={
                config.verified
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-amber-700 dark:text-amber-400'
              }
            >
              {config.verified ? 'Verified with Meta' : 'Not verified yet'}
            </strong>
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={handleToggleActive}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              config.aiActive && config.verified
                ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Power className="h-3.5 w-3.5" />
            <span>
              {config.aiActive && config.verified
                ? 'Live AI Active (click to pause)'
                : 'Activate Live AI'}
            </span>
          </button>
        )}
      </div>

      {/* Webhook Callback URL */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
        <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
          Meta webhook callback URL (paste into Meta App Dashboard &rarr; WhatsApp &rarr; Configuration)
        </div>
        <div className="flex items-center gap-2">
          <code className="flex-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2 font-mono text-xs text-slate-800 dark:text-slate-200 overflow-x-auto">
            {config.webhookUrl}
          </code>
          <button
            type="button"
            onClick={copyWebhook}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>Copy</span>
          </button>
        </div>
        {config.lastError && (
          <p className="text-xs text-red-700 dark:text-red-400">
            Last Meta error: {config.lastError}
          </p>
        )}
      </div>

      {/* Meta Credentials Form */}
      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <ShieldCheck className="h-4 w-4 text-amber-700 dark:text-amber-400" />
          <span>Meta Cloud API credentials (encrypted on server)</span>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Entering a phone number alone does not complete Meta onboarding. Tokens entered below are
          encrypted server-side and never sent back to your browser.
        </p>

        <div className="grid sm:grid-cols-2 gap-4 text-xs">
          <label className="space-y-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              WhatsApp Business phone number
            </span>
            <input
              disabled={!isAdmin}
              placeholder="+91 98XXXXXXXX"
              value={form.businessPhoneNumber}
              onChange={(e) => setForm({ ...form, businessPhoneNumber: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Phone Number ID
            </span>
            <input
              disabled={!isAdmin}
              placeholder="From Meta WhatsApp API Setup"
              value={form.phoneNumberId}
              onChange={(e) => setForm({ ...form, phoneNumberId: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Meta Business Account ID
            </span>
            <input
              disabled={!isAdmin}
              value={form.metaBusinessAccountId}
              onChange={(e) => setForm({ ...form, metaBusinessAccountId: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              WhatsApp Business Account ID (WABA ID)
            </span>
            <input
              disabled={!isAdmin}
              value={form.whatsappBusinessAccountId}
              onChange={(e) => setForm({ ...form, whatsappBusinessAccountId: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Permanent access token{' '}
              <span className="text-slate-400">
                ({config.hasAccessToken ? 'Saved' : 'Not set'})
              </span>
            </span>
            <input
              type="password"
              disabled={!isAdmin}
              placeholder={config.hasAccessToken ? 'Leave blank to keep existing' : 'EAAG...'}
              value={form.accessToken}
              onChange={(e) => setForm({ ...form, accessToken: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Meta App Secret{' '}
              <span className="text-slate-400">
                ({config.hasAppSecret ? 'Saved' : 'Recommended for HMAC'})
              </span>
            </span>
            <input
              type="password"
              disabled={!isAdmin}
              placeholder={config.hasAppSecret ? 'Leave blank to keep existing' : 'App Secret'}
              value={form.appSecret}
              onChange={(e) => setForm({ ...form, appSecret: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Webhook verify token{' '}
              <span className="text-slate-400">
                ({config.hasVerifyToken ? `Saved (${config.verifyTokenHint})` : 'Not set'})
              </span>
            </span>
            <input
              type="password"
              disabled={!isAdmin}
              placeholder={
                config.hasVerifyToken
                  ? 'Leave blank to keep existing'
                  : 'Create any secret verification phrase'
              }
              value={form.verifyToken}
              onChange={(e) => setForm({ ...form, verifyToken: e.target.value })}
              className={inputCls}
            />
          </label>
        </div>

        <label className="flex items-start gap-2.5 text-xs pt-1 cursor-pointer">
          <input
            type="checkbox"
            disabled={!isAdmin}
            checked={form.coexistenceMode}
            onChange={(e) => setForm({ ...form, coexistenceMode: e.target.checked })}
            className="mt-0.5"
          />
          <span className="text-slate-600 dark:text-slate-400">
            <strong className="text-slate-900 dark:text-white">
              WhatsApp Business App Coexistence mode
            </strong>{' '}
            — Check if onboarding an existing WhatsApp Business App number through Meta Embedded
            Signup where eligible. This app never auto-migrates, disconnects, or deletes an
            existing number.
          </span>
        </label>

        {isAdmin && (
          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={handleVerify}
              disabled={verifying}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{verifying ? 'Verifying...' : 'Verify with Meta'}</span>
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-medium rounded-lg bg-amber-700 hover:bg-amber-800 text-white disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save credentials'}
            </button>
          </div>
        )}
      </form>

      {/* Live Test Message Sender */}
      {isAdmin && (
        <form
          onSubmit={handleSendTest}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Smartphone className="h-4 w-4 text-amber-700 dark:text-amber-400" />
            <span>Send live Meta test message</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Sends a real message via Meta Graph API v21.0 (requires verified credentials). For
            testing without Meta credentials, use the <strong>Simulator</strong>.
          </p>
          <div className="grid sm:grid-cols-3 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">Recipient number</span>
              <input
                required
                placeholder="9198XXXXXXXX"
                value={testTo}
                onChange={(e) => setTestTo(e.target.value)}
                className={inputCls}
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="font-medium text-slate-700 dark:text-slate-300">Message</span>
              <input
                required
                value={testBody}
                onChange={(e) => setTestBody(e.target.value)}
                className={inputCls}
              />
            </label>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={sendingTest || !config.hasAccessToken}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{sendingTest ? 'Sending...' : 'Send live test'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Guided Meta Setup Steps */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3 text-xs text-slate-600 dark:text-slate-400">
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
          Step-by-step Meta Cloud API onboarding checklist
        </h2>
        <ol className="list-decimal pl-5 space-y-1.5 leading-relaxed">
          <li>Create a Meta Developer App (type: Business) and attach the WhatsApp product.</li>
          <li>Complete Business Verification inside Meta Business Suite for Sabali.</li>
          <li>
            Generate a System User <strong>Permanent Access Token</strong> with{' '}
            <code>whatsapp_business_messaging</code> and <code>whatsapp_business_management</code>{' '}
            permissions.
          </li>
          <li>Copy your Phone Number ID, WABA ID, and Meta App Secret into the fields above.</li>
          <li>
            Paste the webhook callback URL above into Meta Webhooks, subscribe to{' '}
            <code>messages</code>, and enter your verify token.
          </li>
          <li>
            Click <strong>Verify with Meta</strong> above, then send a live test message to your own
            number before activating auto-replies.
          </li>
          <li>
            For follow-ups sent more than 24 hours after a customer&apos;s last reply, submit and
            get Meta approval for your message templates first.
          </li>
        </ol>
      </div>
    </div>
  );
}
