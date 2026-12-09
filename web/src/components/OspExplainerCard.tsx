import React, { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Cpu, Filter, Layers, Terminal } from 'lucide-react';
import { LIVE_RUN_DATE } from '../data/fixtures';
import { APPROACH_DESCRIPTIONS, APPROACH_LABELS } from '../lib/labels';
import type { ArmAggregateSummary, ArmId, DatasetMode } from '../types';

interface OspExplainerCardProps {
  armSummaries: ArmAggregateSummary[];
  datasetMode: DatasetMode;
  totalTokens: number;
  totalCost: number;
  avgProvMs: number | null;
}

const ARM_ICONS: Record<ArmId, React.ReactNode> = {
  plain_none: <Terminal className="h-4 w-4 text-slate-600" />,
  filter_none: <Filter className="h-4 w-4 text-amber-600" />,
  plain_selector: <Cpu className="h-4 w-4 text-emerald-600" />,
  filter_selector: <Layers className="h-4 w-4 text-indigo-600" />,
};

export const OspExplainerCard: React.FC<OspExplainerCardProps> = ({
  armSummaries,
  datasetMode,
  totalTokens,
  totalCost,
  avgProvMs,
}) => {
  const isLive = datasetMode === 'live';

  const exactQuotes = useMemo(() => {
    const plain = armSummaries.find((a) => a.arm === 'plain_selector');
    const filtered = armSummaries.find((a) => a.arm === 'filter_selector');
    return {
      valid: (plain?.valid_span_count ?? 0) + (filtered?.valid_span_count ?? 0),
      cited: (plain?.cited_case_count ?? 0) + (filtered?.cited_case_count ?? 0),
    };
  }, [armSummaries]);

  return (
    <section
      aria-label="What this demo is testing and what we are comparing"
      className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
    >
      {/* What this demo is testing */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-4xl">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
            What this demo is testing
          </div>
          <p className="mt-1 text-sm leading-relaxed text-slate-800">
            AI coding tools often paste huge terminal outputs (
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs text-slate-900">git status</code>,{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs text-slate-900">rg</code>,{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs text-slate-900">pytest</code>) into context. We test 4 setups across 6 transcripts to see whether filtering logs and using{' '}
            <code className="rounded bg-emerald-50 px-1 py-0.5 font-mono text-xs font-semibold text-emerald-800">osp-gen1</code>{' '}
            to pull just the key lines stack—or when aggressive filtering accidentally deletes the warning you needed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {isLive ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-emerald-950">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              <span className="font-semibold">Live run ({LIVE_RUN_DATE}):</span>
              <span className="font-mono text-[11px]">
                12 calls · {exactQuotes.valid}/{exactQuotes.cited} exact quotes · {totalTokens.toLocaleString()} tok · ${totalCost.toFixed(6)}
                {avgProvMs !== null ? ` · ${avgProvMs.toFixed(0)} ms avg` : ''}
              </span>
            </div>
          ) : (
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-1.5 font-mono text-[11px] text-amber-950">
              Offline sample data · {exactQuotes.valid}/{exactQuotes.cited} exact quotes · live tokens/cost: null
            </div>
          )}
        </div>
      </div>

      {/* What we're comparing */}
      <div className="mt-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            What we&apos;re comparing (4 setups across 6 CLI transcripts)
          </h2>
          <span className="text-[11px] text-slate-500">
            Note: character counts are not billed downstream LLM tokens (main coding-agent LLM was not run).
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {armSummaries.map((arm) => {
            const hasLoss =
              arm.overfiltered_loss_count > 0 ||
              arm.wrong_evidence_valid_span_count > 0 ||
              arm.false_abstention_count > 0;
            const totalPassed = arm.uses_selector
              ? arm.right_evidence_count + arm.correct_abstention_count
              : arm.right_evidence_count;
            const totalDenom = arm.uses_selector
              ? arm.expected_answerable + arm.expected_abstain
              : arm.expected_answerable;
            const scoreLabel = arm.uses_selector
              ? `${totalPassed}/${totalDenom} right`
              : `${totalPassed}/${totalDenom} kept`;

            return (
              <div
                key={arm.arm}
                className={`flex flex-col justify-between rounded-xl border bg-white p-3.5 ${
                  arm.arm === 'plain_selector'
                    ? 'border-emerald-300 bg-emerald-50/30'
                    : hasLoss
                      ? 'border-amber-200 bg-amber-50/20'
                      : 'border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="shrink-0">{ARM_ICONS[arm.arm]}</span>
                      <h3 className="text-[13px] font-semibold leading-snug text-slate-900">
                        {APPROACH_LABELS[arm.arm].replace('osp-gen1', 'osp\u2011gen1')}
                      </h3>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        hasLoss
                          ? 'bg-rose-50 text-rose-800'
                          : 'bg-emerald-50 text-emerald-800'
                      }`}
                    >
                      {hasLoss ? (
                        <AlertTriangle className="h-3 w-3" />
                      ) : (
                        <CheckCircle2 className="h-3 w-3" />
                      )}
                      {scoreLabel}
                    </span>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-slate-600">
                    {APPROACH_DESCRIPTIONS[arm.arm]}
                  </p>
                </div>

                <div className="mt-3 space-y-1 border-t border-slate-200/70 pt-2.5 text-[11px]">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-slate-500">Text passed to LLM</span>
                    <span className="font-mono font-bold text-slate-950 tabular-nums">
                      {arm.sum_downstream_context_chars.toLocaleString()} ch
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-slate-500">Text sent to osp-gen1</span>
                    <span className="font-mono text-slate-700 tabular-nums">
                      {arm.uses_selector
                        ? `${arm.sum_selector_input_chars.toLocaleString()} ch`
                        : '0 (not used)'}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-slate-500">osp-gen1 usage</span>
                    <span
                      className={`font-mono tabular-nums whitespace-nowrap ${
                        arm.sum_selector_tokens !== null
                          ? 'font-semibold text-emerald-700'
                          : 'text-slate-400'
                      }`}
                    >
                      {arm.sum_selector_tokens !== null
                        ? `${arm.sum_selector_tokens.toLocaleString()} tok · $${(arm.sum_measured_cost_usd ?? 0).toFixed(6)}`
                        : 'null'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
