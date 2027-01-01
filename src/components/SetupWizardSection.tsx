import { ArrowRight, CheckCircle2, Clock, XCircle } from 'lucide-react';
import type { DashboardSection, SetupStepStatus } from '../types/sabali';

interface SetupWizardSectionProps {
  steps: SetupStepStatus[];
  onNavigate: (section: DashboardSection) => void;
}

export function SetupWizardSection({ steps, onNavigate }: SetupWizardSectionProps) {
  const completed = steps.filter((s) => s.status === 'completed').length;
  const failed = steps.filter((s) => s.status === 'failed').length;
  const pct = Math.round((completed / steps.length) * 100);

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
          12-Step Onboarding Wizard
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Each step only marks completed after real configuration or live API verification.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
        <div className="flex items-center justify-between text-sm">
          <span className="font-semibold text-slate-900 dark:text-white">
            {completed} of {steps.length} completed
            {failed > 0 ? ` · ${failed} failed` : ''}
          </span>
          <span className="font-mono text-xs text-slate-500 tabular-nums">{pct}%</span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div className="h-full bg-amber-700 transition-all duration-300" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
        {steps.map((step) => (
          <div
            key={step.id}
            className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3.5">
              <div className="mt-0.5 shrink-0">
                {step.status === 'completed' ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                ) : step.status === 'failed' ? (
                  <XCircle className="h-5 w-5 text-red-600 dark:text-red-400" />
                ) : (
                  <Clock className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                )}
              </div>
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                    {String(step.stepNumber).padStart(2, '0')}
                  </span>
                  <span>{step.title}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {step.description}
                </p>
                <p
                  className={`text-xs mt-1 font-medium ${
                    step.status === 'completed'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : step.status === 'failed'
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {step.status === 'completed'
                    ? 'Completed'
                    : step.status === 'failed'
                      ? 'Failed'
                      : 'Pending'}{' '}
                  · {step.detail}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate(step.targetSection as DashboardSection)}
              className="self-start sm:self-center inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <span>{step.status === 'completed' ? 'Review' : 'Configure'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
