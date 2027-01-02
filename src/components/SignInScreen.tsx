import { useState } from 'react';
import { Calendar, CheckCircle2, FileSpreadsheet, Moon, ShieldCheck, Sun } from 'lucide-react';

interface SignInScreenProps {
  onSignIn: () => Promise<void>;
  onSignInRedirect: () => Promise<void>;
  isSigningIn: boolean;
  notice: string | null;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

const HERO_IMAGE = '/src/assets/images/sabali_stage_hero_1798617081285.jpg';

export function SignInScreen({
  onSignIn,
  onSignInRedirect,
  isSigningIn,
  notice,
  theme,
  onToggleTheme,
}: SignInScreenProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Left editorial concert stage panel */}
      <div className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-slate-900">
        {!imgFailed ? (
          <img
            src={HERO_IMAGE}
            alt="Sabali live fusion and hip-hop band performing on stage"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-amber-950/60 to-slate-950" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/35" />

        <div className="relative z-10 p-10">
          <div className="font-display text-2xl font-bold tracking-tight text-white">
            Sabali
          </div>
          <p className="mt-1 text-sm text-slate-300">
            Pune, India · Fusion &amp; Hip-Hop Live Band · 2,000+ Performances
          </p>
        </div>

        <div className="relative z-10 p-10 max-w-xl">
          <h1 className="font-display text-4xl font-semibold tracking-tight text-white leading-tight [text-wrap:balance]">
            WhatsApp booking sales desk, built for Sabali.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-200">
            Reply naturally in English, Hindi, and Hinglish, check real calendar availability,
            share relevant performance clips, and sync every lead straight to Google Sheets.
          </p>
          <div className="mt-8 grid grid-cols-3 gap-6 border-t border-white/15 pt-6 text-sm text-slate-200">
            <div>
              <div className="font-mono text-lg font-semibold text-white tabular-nums">
                2,000+
              </div>
              <div className="mt-0.5 text-xs text-slate-300">Live shows delivered</div>
            </div>
            <div>
              <div className="font-mono text-lg font-semibold text-white tabular-nums">
                2015–16
              </div>
              <div className="mt-0.5 text-xs text-slate-300">Established in Pune</div>
            </div>
            <div>
              <div className="font-mono text-lg font-semibold text-white tabular-nums">
                2019
              </div>
              <div className="mt-0.5 text-xs text-slate-300">TOI Best Band</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right sign-in panel */}
      <div className="flex flex-col justify-between p-6 sm:p-10 lg:p-16">
        <div className="flex items-center justify-between">
          <div className="lg:hidden font-display text-xl font-bold tracking-tight">Sabali</div>
          <div className="hidden lg:block" />
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
          </button>
        </div>

        <div className="mx-auto w-full max-w-md py-10">
          <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
            Sabali Sales Assistant
          </p>
          <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
            Sign in to your booking workspace
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Connecting your Google account unlocks your Sabali CRM spreadsheet and read-only
            calendar availability checks, strictly with your permission.
          </p>

          <div className="mt-8 space-y-4 border-y border-slate-200 dark:border-slate-800 py-6">
            <div className="flex items-start gap-3">
              <FileSpreadsheet className="h-5 w-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-white">
                  Google Sheets CRM storage
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Create and sync tabs for leads, conversations, packages, portfolio links, and
                  follow-up rules.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Calendar className="h-5 w-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-white">
                  Google Calendar (read-only)
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Check real event availability with travel and setup buffers. Never creates or
                  modifies bookings without human approval.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="h-5 w-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-white">
                  Protected admin controls
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Access tokens stay strictly in memory during your session; Meta credentials stay
                  encrypted on the server.
                </p>
              </div>
            </div>
          </div>

          {notice && (
            <div
              role="alert"
              className="mt-6 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-300"
            >
              {notice}
            </div>
          )}

          <div className="mt-6">
            <button
              type="button"
              onClick={onSignIn}
              disabled={isSigningIn}
              className="gsi-material-button w-full"
            >
              <svg
                version="1.1"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 48 48"
                className="h-5 w-5 shrink-0"
                aria-hidden="true"
              >
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
              <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>
            <button
              type="button"
              onClick={onSignInRedirect}
              disabled={isSigningIn}
              className="mt-3 w-full text-center text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-amber-700 dark:hover:text-amber-400 transition-colors disabled:opacity-50"
            >
              Pop-up blocked? Sign in with full-page redirect instead
            </button>
          </div>

          <div className="mt-6 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>First Google account to sign in automatically becomes the workspace admin.</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-500">
          <span>Sabali Booking Automation · Pune, India</span>
          <span>© {new Date().getFullYear()} Nachiket Deodikar. All rights reserved.</span>
        </div>
      </div>
    </div>
  );
}
